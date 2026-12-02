// Nonogram solver — exact DP line solving + full probing + DFS.
// Solves a set of puzzles from an input dir, one solution file per instance.
// Deterministic: budgeted by line solves, never by the clock; no randomness.
import { readdirSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR || '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// ---------- line analysis ----------
// For one line (0 unknown, 1 filled, 2 empty) against its block clue, decide
// feasibility and, for every cell, whether it can be filled / can be empty in
// some consistent placement. Forward/backward DP over block placements plus a
// fill-mark difference array over all placements of each block.
function makeLineTools(maxL: number, maxK: number) {
  const fillPref = new Int32Array(maxL + 1);
  const empPref = new Int32Array(maxL + 1);
  const fwd = new Uint8Array((maxK + 1) * (maxL + 1));
  const bwd = new Uint8Array((maxK + 1) * (maxL + 2));
  const canEmpty = new Uint8Array(maxL);
  const canFill = new Uint8Array(maxL);
  const fillMark = new Int32Array(maxL + 1);
  const fFillPref = new Int32Array(maxL + 1);
  const fEmpPref = new Int32Array(maxL + 1);
  const fFwd = new Uint8Array((maxK + 1) * (maxL + 1));

  function analyze(cells: Int8Array, clue: number[]) {
    const L = cells.length, k = clue.length;
    // Reset the DP tables: the loops below do not write every entry they read
    // (fwd[j*W1+0], bwd[j*W2+L]), so stale values would corrupt the result.
    fwd.fill(0);
    bwd.fill(0);
    for (let i = 0; i < L; i++) {
      fillPref[i + 1] = fillPref[i] + (cells[i] === 1 ? 1 : 0);
      empPref[i + 1] = empPref[i] + (cells[i] === 2 ? 1 : 0);
    }
    const noFill = (a: number, b: number) => fillPref[b] - fillPref[a] === 0;
    const noEmp = (a: number, b: number) => empPref[b] - empPref[a] === 0;
    const W1 = L + 1, W2 = L + 2;
    for (let i = 0; i <= L; i++) fwd[i] = noFill(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      const base = j * W1, prev = (j - 1) * W1;
      for (let i = 1; i <= L; i++) {
        let ok = 0;
        if (cells[i - 1] !== 1 && fwd[base + i - 1]) ok = 1;
        const s = i - len;
        if (!ok && s >= 0 && noEmp(s, i)) {
          if (j === 1) ok = fwd[s] ? 1 : 0;
          else ok = (s >= 1 && cells[s - 1] !== 1 && fwd[prev + s - 1]) ? 1 : 0;
        }
        fwd[base + i] = ok;
      }
    }
    const feasible = fwd[k * W1 + L] === 1;
    for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFill(i, L) ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j];
      const base = j * W2, nxt = (j + 1) * W2;
      for (let i = L - 1; i >= 0; i--) {
        let ok = 0;
        if (cells[i] !== 1 && bwd[base + i + 1]) ok = 1;
        const e = i + len;
        if (!ok && e <= L && noEmp(i, e)) {
          if (j === k - 1) ok = bwd[k * W2 + e] ? 1 : 0;
          else ok = (e < L && cells[e] !== 1 && bwd[nxt + e + 1]) ? 1 : 0;
        }
        bwd[base + i] = ok;
      }
    }
    for (let c = 0; c < L; c++) { canEmpty[c] = 0; canFill[c] = 0; }
    for (let c = 0; c < L; c++) {
      if (cells[c] === 1) { canFill[c] = 1; continue; }
      if (cells[c] === 2) { canEmpty[c] = 1; continue; }
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W1 + c] && bwd[j * W2 + c + 1]) { canEmpty[c] = 1; break; }
      }
    }
    for (let i = 0; i <= L; i++) fillMark[i] = 0;
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      for (let s = 0; s + len <= L; s++) {
        if (!noEmp(s, s + len)) continue;
        const left = j === 0 ? !!fwd[s] : (s >= 1 && cells[s - 1] !== 1 && !!fwd[j * W1 + s - 1]);
        if (!left) continue;
        const e = s + len;
        const right = j === k - 1 ? !!bwd[k * W2 + e] : (e < L && cells[e] !== 1 && !!bwd[(j + 1) * W2 + e + 1]);
        if (!right) continue;
        fillMark[s]++; fillMark[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) { run += fillMark[c]; if (run > 0) canFill[c] = 1; }
    return { feasible, canEmpty, canFill };
  }

  function lineFeasible(cells: Int8Array, clue: number[]): boolean {
    const L = cells.length, k = clue.length;
    fFwd.fill(0);
    for (let i = 0; i < L; i++) {
      fFillPref[i + 1] = fFillPref[i] + (cells[i] === 1 ? 1 : 0);
      fEmpPref[i + 1] = fEmpPref[i] + (cells[i] === 2 ? 1 : 0);
    }
    const noFill = (a: number, b: number) => fFillPref[b] - fFillPref[a] === 0;
    const noEmp = (a: number, b: number) => fEmpPref[b] - fEmpPref[a] === 0;
    const W1 = L + 1;
    for (let i = 0; i <= L; i++) fFwd[i] = noFill(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      const base = j * W1, prev = (j - 1) * W1;
      for (let i = 1; i <= L; i++) {
        let ok = 0;
        if (cells[i - 1] !== 1 && fFwd[base + i - 1]) ok = 1;
        const s = i - len;
        if (!ok && s >= 0 && noEmp(s, i)) {
          if (j === 1) ok = fFwd[s] ? 1 : 0;
          else ok = (s >= 1 && cells[s - 1] !== 1 && fFwd[prev + s - 1]) ? 1 : 0;
        }
        fFwd[base + i] = ok;
      }
    }
    return fFwd[k * W1 + L] === 1;
  }

  return { analyze, lineFeasible };
}

// ---------- solver for one puzzle ----------
type Status = 'solved' | 'stuck' | 'contradiction';

function solvePuzzle(W: number, H: number, rows: number[][], cols: number[][]): Int8Array {
  const N = W * H;
  const maxL = Math.max(W, H);
  const maxK = Math.max(...rows.map(r => r.length), ...cols.map(c => c.length), 1);
  const { analyze, lineFeasible } = makeLineTools(maxL, maxK);
  const rBuf = new Int8Array(W);
  const cBuf = new Int8Array(H);
  let work = 0;
  let budgetHit = false;
  // Work budget in line solves; keeps the whole set inside the wall budget and
  // makes runs byte-identical (no clock, no randomness anywhere). The budget
  // is size-dependent: mid-size puzzles can actually solve (i005 needs ~94k),
  // while 60-70 puzzles do not converge even at 10M work, so they get a small
  // budget and fail fast instead of burning the wall budget on grid copies
  // (whose cost the line-solve count does not capture).
  const WORK_BUDGET = N <= 2500 ? 500000 : 60000;

  function lineSolveGrid(grid: Int8Array, seedRow = -1, seedCol = -1): Status {
    const rd = new Uint8Array(H), cd = new Uint8Array(W);
    if (seedRow < 0) { rd.fill(1); cd.fill(1); }
    else { rd[seedRow] = 1; cd[seedCol] = 1; }
    for (let more = true; more;) {
      more = false;
      for (let y = 0; y < H; y++) {
        if (!rd[y]) continue;
        rd[y] = 0;
        let unk = 0;
        for (let x = 0; x < W; x++) { rBuf[x] = grid[y * W + x]; if (!rBuf[x]) unk++; }
        if (!unk) { if (!lineFeasible(rBuf, rows[y])) return 'contradiction'; continue; }
        work++;
        if (work > WORK_BUDGET) { budgetHit = true; return 'contradiction'; }
        const a = analyze(rBuf, rows[y]);
        if (!a.feasible) return 'contradiction';
        for (let x = 0; x < W; x++) {
          if (rBuf[x] !== 0) continue;
          const f = a.canFill[x], e = a.canEmpty[x];
          if (f && !e) { grid[y * W + x] = 1; cd[x] = 1; more = true; }
          else if (!f && e) { grid[y * W + x] = 2; cd[x] = 1; more = true; }
          else if (!f && !e) return 'contradiction';
        }
      }
      for (let x = 0; x < W; x++) {
        if (!cd[x]) continue;
        cd[x] = 0;
        let unk = 0;
        for (let y = 0; y < H; y++) { cBuf[y] = grid[y * W + x]; if (!cBuf[y]) unk++; }
        if (!unk) { if (!lineFeasible(cBuf, cols[x])) return 'contradiction'; continue; }
        work++;
        if (work > WORK_BUDGET) { budgetHit = true; return 'contradiction'; }
        const a = analyze(cBuf, cols[x]);
        if (!a.feasible) return 'contradiction';
        for (let y = 0; y < H; y++) {
          if (cBuf[y] !== 0) continue;
          const f = a.canFill[y], e = a.canEmpty[y];
          if (f && !e) { grid[y * W + x] = 1; rd[y] = 1; more = true; }
          else if (!f && e) { grid[y * W + x] = 2; rd[y] = 1; more = true; }
          else if (!f && !e) return 'contradiction';
        }
      }
    }
    for (let i = 0; i < N; i++) if (!grid[i]) return 'stuck';
    return 'solved';
  }

  // Full probing: line-solve, then try both values for each unknown cell. A
  // value that contradicts is ruled out and the whole surviving trial grid
  // (which carries all its line-solved derivations) is adopted; cells both
  // trials agree on are set, then re-propagate immediately. Repeats until a
  // full pass moves nothing.
  function probe(grid: Int8Array): Status {
    let st = lineSolveGrid(grid);
    if (st !== 'stuck') return st;
    for (let moved = true; moved;) {
      moved = false;
      for (let cell = 0; cell < N; cell++) {
        if (grid[cell] !== 0) continue;
        if (budgetHit) return 'contradiction';
        const ty = (cell / W) | 0, tx = cell % W;
        const grids: (Int8Array | null)[] = [];
        let nContra = 0;
        for (const v of [1, 2]) {
          const g = grid.slice();
          g[cell] = v;
          const s = lineSolveGrid(g, ty, tx);
          if (s === 'contradiction') { nContra++; grids.push(null); }
          else grids.push(g);
          if (budgetHit) return 'contradiction';
        }
        if (nContra === 2) return 'contradiction';
        if (grids[0] === null) { grid.set(grids[1]!); moved = true; st = lineSolveGrid(grid); if (st !== 'stuck') return st; continue; }
        if (grids[1] === null) { grid.set(grids[0]!); moved = true; st = lineSolveGrid(grid); if (st !== 'stuck') return st; continue; }
        for (const g of grids) {
          let all = true;
          for (let i = 0; i < N; i++) if (!g![i]) { all = false; break; }
          if (all) { grid.set(g!); return 'solved'; }
        }
        let changed = false;
        for (let i = 0; i < N; i++) {
          if (grid[i] === 0 && grids[0]![i] !== 0 && grids[0]![i] === grids[1]![i]) { grid[i] = grids[0]![i]; changed = true; }
        }
        if (changed) {
          moved = true;
          st = lineSolveGrid(grid);
          if (st !== 'stuck') return st;
        }
      }
    }
    return 'stuck';
  }

  // Branch on the first unknown cell of the line with the fewest unknowns,
  // FILLED first. Deterministic; the work budget bounds the whole search.
  function branchCell(grid: Int8Array): number {
    let best = -1, bestUnk = Infinity;
    for (let y = 0; y < H; y++) {
      let unk = 0, first = -1;
      for (let x = 0; x < W; x++) if (!grid[y * W + x]) { unk++; if (first < 0) first = y * W + x; }
      if (unk > 0 && unk < bestUnk) { bestUnk = unk; best = first; if (unk === 1) break; }
    }
    for (let x = 0; x < W; x++) {
      let unk = 0, first = -1;
      for (let y = 0; y < H; y++) if (!grid[y * W + x]) { unk++; if (first < 0) first = y * W + x; }
      if (unk > 0 && unk < bestUnk) { bestUnk = unk; best = first; if (unk === 1) break; }
    }
    return best;
  }

  function dfs(grid: Int8Array): Int8Array | null {
    if (budgetHit) return null;
    const st = probe(grid);
    if (budgetHit) return null;
    if (st === 'contradiction') return null;
    if (st === 'solved') return grid;
    const cell = branchCell(grid);
    for (const v of [1, 2]) {
      const g2 = grid.slice();
      g2[cell] = v;
      const res = dfs(g2);
      if (res) return res;
      if (budgetHit) return null;
    }
    return null;
  }

  const grid0 = new Int8Array(N);
  // Best-effort fallback: the line-solved partial grid, captured before the
  // search spends the budget, so an unsolved instance still yields a grid in
  // format (unknowns written as '.').
  const fallback = new Int8Array(N);
  lineSolveGrid(fallback);
  const sol = dfs(grid0);
  if (sol) return sol;
  return fallback;
}

// ---------- driver: one set ----------
function parsePuzzle(text: string): { W: number; H: number; rows: number[][]; cols: number[][] } {
  const lines = text.trimEnd().split('\n');
  const [W, H] = lines[0].trim().split(/\s+/).map(Number);
  const rows: number[][] = [], cols: number[][] = [];
  for (let y = 0; y < H; y++) rows.push(lines[1 + y].trim() === '0' ? [] : lines[1 + y].trim().split(/\s+/).map(Number));
  for (let x = 0; x < W; x++) cols.push(lines[1 + H + x].trim() === '0' ? [] : lines[1 + H + x].trim().split(/\s+/).map(Number));
  return { W, H, rows, cols };
}

function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const ids = readdirSync(INPUT_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort();
  for (const id of ids) {
    const inFile = join(INPUT_DIR, id, 'puzzle.txt');
    if (!existsSync(inFile)) continue;
    const { W, H, rows, cols } = parsePuzzle(readFileSync(inFile, 'utf8'));
    const sol = solvePuzzle(W, H, rows, cols);
    const outLines: string[] = [];
    for (let y = 0; y < H; y++) {
      let line = '';
      for (let x = 0; x < W; x++) line += sol[y * W + x] === 1 ? '#' : '.';
      outLines.push(line);
    }
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), outLines.join('\n') + '\n');
  }
}

main();
