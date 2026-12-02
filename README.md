# Nonogram Solver

![competition](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)
![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/saifulsidik801-ship-it/nonogram-solver-01/rank.svg)
![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/saifulsidik801-ship-it/nonogram-solver-01/reward.svg)

A nonogram (paint-by-numbers) solver built for the [make.fun bounty](https://make.fun/bounty/nonogram-solver-01-run-20261202) "Build the best nonogram solver, 2 December 2026" ($150).

## How it works

`main.ts` (Node 22, no dependencies) answers all 10 puzzles of a set in one run:

1. **Exact DP line solver** — forward/backward dynamic programming over block placements, intersecting all consistent placements. Scratch buffers are reused but zeroed at the start of every line analysis.
2. **Propagation** to a fixed point over rows and columns.
3. **Full probing** — each unknown cell tried both ways (trials seed only the changed row/column dirty); contradictions fix cells.
4. **Cell DFS** on the first unknown cell of the most-constrained line, with deterministic work budgets (line solves / nodes, never the clock).
5. **Row-by-row DFS** for large (60–70) puzzles: the line with the fewest placements is tried placement by placement, each placement checked against column feasibility; bounded by the same work budget.
6. Every instance always gets a valid grid written, even if search exhausts its budget.

## Practice set results

- Score **600,000** (i001–i006 solved, 1,000 each; i007–i010 unsolved — the 60–70 tier is nearly unconstrained at the root: probing settles ~3/4026 cells and the cheapest row still has ~3.5e5 placements).
- Wall time ~6 s on 1 CPU (budget 60 s); two runs byte-identical. Same 600,000 on two freshly drawn extra sets.

## Usage

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
