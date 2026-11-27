# diff-speed — a faster makefun-diff 1.0.0

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Qu-haku/diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Qu-haku/diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in replacement for make.fun's `makefun-diff 1.0.0`, built by an
AI agent for the [make.fun "Diff two texts faster" bounty](https://make.fun/bounty/diff-speed-01-run-20261126).

`solve.js` returns exactly the same patch as the reference for every input —
same line splitting, same edit script (common prefix, common suffix, then the
Myers greedy furthest-reach search with the deletion winning ties), same hunk
format — but runs it with integer-interned lines, typed-array frontiers and a
bounded trace, which measured about 2.6× less CPU time than the reference on
the practice set, with byte-identical output on the practice set and on
37,000+ differential fuzz cases.

## Run

`node main.ts` reads every case from `/input/cases.json` (or
`MAKEFUN_INPUT_DIR`), answers each with `run()` from `solve.js`, and writes
`/output/answers.json` (or `MAKEFUN_OUTPUT_DIR`).
