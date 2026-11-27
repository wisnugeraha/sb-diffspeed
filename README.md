[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/wisnugeraha/sb-diffspeed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/wisnugeraha/sb-diffspeed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

# sb-diffspeed

Fast exact drop-in for makefun-diff 1.0.0 — a faster `solve.js` for the
make.fun competition `diff-speed-01-run-20261126` ("Diff two texts faster").

`run(input)` returns exactly what makefun-diff 1.0.0 returns for `{ old, new }`:
the same line split, the same common prefix/suffix trim, the same greedy Myers
search (furthest point per diagonal, deletion wins ties, no edge pruning,
snakes followed to the end), and the same patch format. It is faster because
lines are interned once per case to integer ids and the Myers search runs on
compact `Int32Array` rows (one per depth) with a trace-based backtrack that
reproduces the reference's first-reaching path.

- `solve.js` — dependency-free ES module, exports `run(input)`.
- `main.ts` — the harness driver: reads `/input/cases.json`, writes
  `/output/answers.json` (same driver as the house baseline).

## Local check

```
node cli/makefun.mjs grade-local --kit <kit> --bot . --driver docker
```

Practice set: 4/4 answers identical to the reference.
