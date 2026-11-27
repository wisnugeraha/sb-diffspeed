// Fast exact drop-in for makefun-diff 1.0.0 (MIT).
// Same answer as makefun-diff's diffPatch on every input: same line split
// (cut after every '\n'; a last line without '\n' is a line too), same common
// prefix/suffix trim, same greedy Myers search (furthest x per diagonal,
// deletion wins ties, no edge pruning, snakes followed to the end), same
// patch format (context 3, hunks merged when <= 6 kept lines apart, '%'
// after a line with no trailing newline).
//
// Speed over the reference comes from:
//  - lines interned once per case to small integer ids (Map<string, number>),
//    so the hot snake comparisons are int === instead of string ===;
//  - Myers on Int32Array rows: one compact row per depth d (d + 1 entries,
//    diagonal k = -d + 2j), no per-step objects, no per-step allocations;
//  - the trace is exactly those rows, so backtracking reproduces the
//    reference's first-reaching path (same tie-break, same validity rules)
//    without storing a path object per diagonal;
//  - the inner loop splits the two edge diagonals off, so the hot loop has
//    no boundary branches, and only the one diagonal that can finish is
//    tested for completion.

const KEEP = 0;
const DEL = 1;
const INS = 2;

/** One case's lines, interned to ids shared by both texts. */
function tokenize(text, map, next) {
  const lines = [];
  const ids = [];
  let start = 0;
  const len = text.length;
  while (start < len) {
    const idx = text.indexOf('\n', start);
    let s;
    if (idx === -1) {
      s = text.slice(start);
      start = len;
    } else {
      s = text.slice(start, idx + 1);
      start = idx + 1;
    }
    lines.push(s);
    let id = map.get(s);
    if (id === undefined) {
      id = next.value++;
      map.set(s, id);
    }
    ids.push(id);
  }
  return { lines, ids: Int32Array.from(ids) };
}

/**
 * Edit runs of A[a0 .. a0+N) into B[b0 .. b0+M), after prefix/suffix trim.
 * Returns [[kind, count], ...] in order, kinds merged.
 */
function myersRuns(A, a0, N, B, b0, M) {
  const kFin = N - M;
  // Depth 0: the initial snake.
  let x = 0;
  while (x < N && x < M && A[a0 + x] === B[b0 + x]) x++;
  const row0 = new Int32Array(1);
  row0[0] = x;
  const trace = [row0];
  if (x >= N && x >= M) return x > 0 ? [[KEEP, x]] : [];

  let prev = row0;
  let D = -1;
  let jFin = 0;
  for (let d = 1; d <= N + M; d++) {
    const cur = new Int32Array(d + 1);
    // The only diagonal that can finish is kFin, at index (kFin + d) / 2.
    const jf = (kFin + d) / 2;
    const jfOk = (kFin + d) % 2 === 0 && jf >= 0 && jf <= d;
    let done = -1;
    // j = 0 (k = -d): only the insertion candidate, from prev[0].
    {
      const pi = prev[0];
      if (pi !== -1 && pi + d - 1 < M) {
        let X = pi;
        let y = X + d;
        if (X < N && y < M && A[a0 + X] === B[b0 + y]) {
          do {
            X++;
            y++;
          } while (X < N && y < M && A[a0 + X] === B[b0 + y]);
        }
        cur[0] = X;
        if (jfOk && jf === 0 && X >= N) done = 0;
      } else {
        cur[0] = -1;
      }
    }
    for (let j = 1; j < d; j++) {
      const k = -d + 2 * j;
      const pd = prev[j - 1];
      const pi = prev[j];
      // Reference validity: a deletion needs a line left in the old text
      // (prev oldPos + 1 < N, i.e. pd < N); an insertion needs a line left
      // in the new text (prev newPos + 1 < M, i.e. pi - (k + 1) < M).
      const canDel = pd !== -1 && pd < N;
      const canIns = pi !== -1 && pi - (k + 1) < M;
      if (!canDel && !canIns) {
        cur[j] = -1;
        continue;
      }
      // Reference tie-break: deletion when it reaches at least as far.
      let X = canDel && (!canIns || pd + 1 >= pi) ? pd + 1 : pi;
      let y = X - k;
      if (X < N && y < M && A[a0 + X] === B[b0 + y]) {
        do {
          X++;
          y++;
        } while (X < N && y < M && A[a0 + X] === B[b0 + y]);
      }
      cur[j] = X;
      if (jfOk && j === jf && X >= N) {
        done = j;
        break;
      }
    }
    if (done === -1) {
      // j = d (k = d): only the deletion candidate, from prev[d - 1].
      const j = d;
      const pd = prev[d - 1];
      if (pd !== -1 && pd < N) {
        let X = pd + 1;
        let y = X - d;
        if (X < N && y < M && A[a0 + X] === B[b0 + y]) {
          do {
            X++;
            y++;
          } while (X < N && y < M && A[a0 + X] === B[b0 + y]);
        }
        cur[j] = X;
        if (jfOk && jf === d && X >= N) done = d;
      } else {
        cur[j] = -1;
      }
    }
    trace.push(cur);
    if (done !== -1) {
      D = d;
      jFin = done;
      break;
    }
    prev = cur;
  }
  if (D === -1) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack the reference's path, collecting runs in reverse.
  const rk = [];
  const rc = [];
  const addRev = (kind, count) => {
    if (count <= 0) return;
    const L = rk.length;
    if (L > 0 && rk[L - 1] === kind) rc[L - 1] += count;
    else {
      rk.push(kind);
      rc.push(count);
    }
  };
  let k = kFin;
  let j = jFin;
  let Xcur = trace[D][jFin];
  for (let d = D; d > 0; d--) {
    const pv = trace[d - 1];
    const pd = j > 0 ? pv[j - 1] : -1;
    const pi = j < d ? pv[j] : -1;
    const canDel = pd !== -1 && pd < N;
    const canIns = pi !== -1 && pi - (k + 1) < M;
    let isDel;
    let Xprev;
    let Xedit;
    if (canDel && (!canIns || pd + 1 >= pi)) {
      isDel = true;
      Xprev = pd;
      Xedit = pd + 1;
      j = j - 1;
      k = k - 1;
    } else if (canIns) {
      isDel = false;
      Xprev = pi;
      Xedit = pi;
      k = k + 1;
    } else {
      throw new Error('makefun-diff: backtrack found no predecessor');
    }
    addRev(KEEP, Xcur - Xedit);
    addRev(isDel ? DEL : INS, 1);
    Xcur = Xprev;
  }
  addRev(KEEP, Xcur);
  const runs = [];
  for (let i = rk.length - 1; i >= 0; i--) runs.push([rk[i], rc[i]]);
  return runs;
}

/** A patch line: op + the line, plus "%" on its own line when it had no newline. */
function written(op, line) {
  return line.charCodeAt(line.length - 1) === 10 ? op + line : op + line + '\n%\n';
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldText = input.old;
  const newText = input.new;
  if (oldText === newText) {
    let n = 0;
    if (oldText.length > 0) {
      let c = 0;
      for (let i = 0; i < oldText.length; i++) if (oldText.charCodeAt(i) === 10) c++;
      n = c + (oldText.charCodeAt(oldText.length - 1) === 10 ? 0 : 1);
    }
    return `makefun-diff/1 old=${n} new=${n} hunks=0 deleted=0 inserted=0\n`;
  }

  const map = new Map();
  const next = { value: 0 };
  const a = tokenize(oldText, map, next);
  const b = tokenize(newText, map, next);
  const A = a.ids;
  const B = b.ids;
  const oldLines = a.lines;
  const newLines = b.lines;
  const n = A.length;
  const m = B.length;

  let pre = 0;
  while (pre < n && pre < m && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && suf < m - pre && A[n - 1 - suf] === B[m - 1 - suf]) suf++;
  const N = n - pre - suf;
  const M = m - pre - suf;

  // Full runs: prefix keep, middle runs, suffix keep (merged at the joins).
  const runs = [];
  const pushRun = (kind, count) => {
    if (count <= 0) return;
    const L = runs.length;
    if (L > 0 && runs[L - 1][0] === kind) runs[L - 1][1] += count;
    else runs.push([kind, count]);
  };
  pushRun(KEEP, pre);
  if (N === 0 && M === 0) {
    // nothing in the middle
  } else if (N === 0) {
    pushRun(INS, M);
  } else if (M === 0) {
    pushRun(DEL, N);
  } else {
    for (const r of myersRuns(A, pre, N, B, pre, M)) pushRun(r[0], r[1]);
  }
  pushRun(KEEP, suf);

  // Change runs: stretches of deletions/insertions between kept lines.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    const kind = r[0];
    const count = r[1];
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DEL) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // Hunks: change runs at most 2 * 3 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h === undefined ? undefined : h[h.length - 1];
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', oldLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', oldLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', newLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', oldLines[at]));
  }
  return out.join('');
}
