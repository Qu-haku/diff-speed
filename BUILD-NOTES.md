# Build notes

`solve.js` exports a dependency-free `run(input)`. It scans for LF to split lines, keeps their original strings for patch output, and interns the trimmed middle by exact JavaScript string equality. The identical-text fast path counts lines without tokenizing. An empty or disjoint middle forms one change run because it has no kept lines. The supplied `main.ts` and its V8 flag are byte-for-byte intact.

## Why the patch matches

The implementation keeps the longest common prefix first, then the longest common suffix of the remainder. In the middle, let `d` be the edit count, `j` the deletion count, and `k = 2j - d` the diagonal. The `Int32Array` frontier stores the number of old lines consumed. At each layer, ascending `j` visits diagonals in the reference's order. The bounds `max(0, d - newLength)` and `min(d, oldLength)` omit only states requiring more insertions or deletions than the respective text contains. Every reachable edge state is evaluated.

The insertion predecessor is the previous layer's slot `j`, and the deletion predecessor is slot `j - 1`. The loop preserves that overwritten slot in a local variable. Each candidate is eligible exactly when its predecessor exists and the move stays within its text. The search chooses the larger old coordinate, takes the deletion on a tie, follows the full snake, and stops on the first state that consumes both texts. Starting from the same origin, these rules give the same winning predecessor and endpoint at every reachable state by induction.

A trace bit records each winning predecessor. Backtracking yields the edit directions, and replaying those directions from the origin recovers each full snake. The trace retains up to 8,192 rows and about 16 MiB of bit payload, with room for one wider row if needed. Longer searches recompute the same frontiers in bounded windows for backtracking. This bounds trace memory independently of the number of searched states, at the cost of extra search time on long edit paths.

The formatter groups adjacent edits and emits deletions before insertions within each run. It merges runs separated by at most six kept lines, limits outer context to three lines, and emits the missing-newline marker after each emitted line that lacks LF.

## Validation

- **Practice identical: yes.** All four driver outputs matched the corresponding `cases[].output` strings in the kit's `expected.json` as parsed values and as raw UTF-8 patch bytes. The kit stores metadata around the expected patches, so the driver file was also compared byte-for-byte with the compact JSON serialization of the extracted array and with the baseline driver's output.
- **Differential fuzzing: 37,407 cases, zero mismatches.** This included exhaustive pairs of short binary-line texts, seeded random inputs with heavy repetition, empty and single-line texts, identical and disjoint texts, optional final LF, CRLF, Unicode and lone surrogates, and 24 scattered-edit cases of 10,000–16,000 old lines. Two more cases crossed the production trace row cap in opposite directions. A reduced trace budget was used for 37,381 additional comparisons to exercise replay repeatedly, also with zero mismatches. The throwaway tester is at `/tmp/makefun-diff-fuzz.mjs`.
- The entry uses built-in JavaScript features on the Node 22 target. The only local Node executable found was v24.22.1, which was used for validation and timings.

## End-to-end practice benchmark

Five trials per variant on an AMD EPYC 9D25 using Bash `time node main.ts`, fresh processes, alternating which entry went first, and separate identical input copies and output directories. Both drivers used their supplied V8 flags. CPU is user plus system time per process. Times include JSON input and output.

| Trial | Baseline wall (s) | Entry wall (s) | Baseline CPU (s) | Entry CPU (s) |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1.678 | 0.628 | 1.795 | 0.682 |
| 2 | 1.681 | 0.564 | 1.793 | 0.653 |
| 3 | 1.631 | 0.682 | 1.826 | 0.704 |
| 4 | 1.824 | 0.611 | 1.957 | 0.721 |
| 5 | 1.661 | 0.842 | 1.843 | 0.811 |
| **Median** | **1.678** | **0.628** | **1.826** | **0.704** |

Median speedup was **2.67× wall** and **2.59× CPU**.
