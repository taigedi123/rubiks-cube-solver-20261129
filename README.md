# Rubik's Cube solver

Original two-phase (Kociemba-style) solver for the make.fun
`rubiks-cube-solver-01-run-20261129` bounty. One program, `main.ts`
(Node 22, no dependencies), answers all 10 cubes in a single run.

## How it works

- Cubie model with coordinates: corner twist (2187), edge flip (2048),
  UD-slice positions (495), corner permutation (40320), UD-edge
  permutation (40320), slice permutation (24).
- Pruning tables built at startup by BFS: slice+twist, slice+flip,
  twist+flip, slice+corner, slice+edge, plus single-coordinate distances.
- Anytime two-phase search: phase 1 dives to depth 12 (G1 subgroup),
  phase 2 searches within G1; the best solution found is kept and the
  search keeps improving it until the fixed node budget is spent, with
  an iterative phase-2 polish on every improving state.
- The search runs in three phase-axis frames (U/D, R/L, B/F) via
  whole-cube rotations, warm-starting each later frame with the best
  solution so far; every accepted solution is verified by replay on
  the original cube before it is written.
- Deterministic: the search is budgeted by fixed node counts, never by
  wall clock; no clock or randomness is used anywhere.

## Practice-set result (kit `grade-local`)

Score **711,750** / 1,000,000 (all 10 instances answered), move lengths
16, 19, 16, 20, 17, 20, 20, 19, 20, 19. Runtime ~20 s per run, well
under the 60 s wall budget.
