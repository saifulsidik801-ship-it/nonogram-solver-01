# Nonogram Solver

![competition](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)
![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/saifulsidik801-ship-it/nonogram-solver-01/rank.svg)
![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/saifulsidik801-ship-it/nonogram-solver-01/reward.svg)

A nonogram (paint-by-numbers) solver built for the [make.fun bounty](https://make.fun/bounty/nonogram-solver-01-run-20261202) "Build the best nonogram solver, 2 December 2026" ($150).

## How it works

`main.ts` (Node 22, no dependencies) answers all 10 puzzles of a set in one run:

1. **Exact DP line solver** — forward/backward dynamic programming over block
   placements, intersecting all consistent placements; scratch buffers reused.
2. **Propagation** to a fixed point over rows and columns.
3. **Full probing** at every search node — each unknown cell tried both ways
   (trials seed only the changed row/column dirty), contradictions fix cells.
4. **DFS backtracking** on the first unknown cell of the most-constrained
   line, with deterministic work budgets (line solves / nodes, never the clock).
5. **Simulated annealing** for large (60–70) puzzles, where propagation
   settles almost nothing: rows always satisfy their clues, the column
   block-difference cost is annealed with a seeded RNG and a fixed move budget.
6. Every instance always gets a valid grid written, even if search exhausts
   its budget.

## Practice set results

- Score **600,000** (i001–i006 solved, 1,000 each; i007–i010 unsolved — the
  60–70 tier is nearly unconstrained at the root and resists probing).
- Wall time ~3.4 s on 1 CPU (budget 60 s); two runs byte-identical.

## Usage

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
