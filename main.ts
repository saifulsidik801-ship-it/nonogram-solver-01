// Nonogram solver: exact DP line solving (scratch buffers reused) +
// propagation + full probing at every search node + single-cell DFS for
// small/mid puzzles; deterministic simulated-annealing local search for
// large puzzles (rows always satisfy their clues, column cost annealed).
// Deterministic: budgets counted in work (line solves / moves), never clock.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const IN = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const UNK = 0, FIL = 1, EMP = 2;

type Clue = number[][];
interface Puzzle { w: number; h: number; rows: Clue; cols: Clue; }

// ---- exact line solver with reused scratch ----
class LineSolver {
  pf: Int32Array; pe: Int32Array;
  fwd: Uint8Array; bwd: Uint8Array; canE: Uint8Array; fill: Int32Array;
  constructor(maxL: number, maxK: number) {
    this.pf = new Int32Array(maxL + 1); this.pe = new Int32Array(maxL + 1);
    this.fwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.bwd = new Uint8Array((maxK + 1) * (maxL + 2));
    this.canE = new Uint8Array(maxL);
    this.fill = new Int32Array(maxL + 1);
  }
  // Writes the intersection of all consistent placements into out; false if none fit.
  solve(line: Uint8Array, clue: number[], out: Uint8Array): boolean {
    const L = line.length, k = clue.length;
    const { pf, pe, fwd, bwd, canE, fill } = this;
    for (let i = 0; i < L; i++) {
      pf[i + 1] = pf[i] + (line[i] === FIL ? 1 : 0);
      pe[i + 1] = pe[i] + (line[i] === EMP ? 1 : 0);
    }
    const noF = (a: number, b: number) => pf[b] - pf[a] === 0;
    const noE = (a: number, b: number) => pe[b] - pe[a] === 0;
    const W = L + 1;
    for (let i = 0; i <= L; i++) fwd[i] = noF(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) fwd[j * W] = 0; // j blocks cannot fit in zero cells
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1]!;
      const base = j * W, prev = (j - 1) * W;
      for (let i = 1; i <= L; i++) {
        let ok = fwd[base + i - 1] === 1 && line[i - 1] !== FIL;
        if (!ok) {
          const s = i - len;
          if (s >= 0 && noE(s, i)) {
            if (j === 1) ok = fwd[s] === 1;
            else ok = s >= 1 && line[s - 1] !== FIL && fwd[prev + s - 1] === 1;
          }
        }
        fwd[base + i] = ok ? 1 : 0;
      }
    }
    if (fwd[k * W + L] !== 1) return false;
    const W2 = L + 2;
    for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noF(i, L) ? 1 : 0;
    for (let j = 0; j < k; j++) bwd[j * W2 + L] = 0; // blocks remain, no cells left
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j]!;
      const base = j * W2, next = (j + 1) * W2;
      for (let i = L - 1; i >= 0; i--) {
        let ok = line[i] !== FIL && bwd[base + i + 1] === 1;
        if (!ok) {
          const e = i + len;
          if (e <= L && noE(i, e)) {
            if (j === k - 1) ok = bwd[k * W2 + e] === 1;
            else ok = e < L && line[e] !== FIL && bwd[next + e + 1] === 1;
          }
        }
        bwd[base + i] = ok ? 1 : 0;
      }
    }
    for (let c = 0; c < L; c++) canE[c] = 0;
    for (let c = 0; c < L; c++) {
      if (line[c] === FIL) continue;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W + c] === 1 && bwd[j * W2 + c + 1] === 1) { canE[c] = 1; break; }
      }
    }
    for (let c = 0; c <= L; c++) fill[c] = 0;
    for (let j = 0; j < k; j++) {
      const len = clue[j]!;
      for (let s = 0; s + len <= L; s++) {
        if (!noE(s, s + len)) continue;
        const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FIL && fwd[j * W + s - 1] === 1;
        if (!left) continue;
        const e = s + len;
        const right = j === k - 1 ? bwd[k * W2 + e] === 1 : e < L && line[e] !== FIL && bwd[(j + 1) * W2 + e + 1] === 1;
        if (!right) continue;
        fill[s]++; fill[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += fill[c];
      const f = run > 0, e = canE[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? UNK : f ? FIL : EMP;
    }
    return true;
  }
}

function clueOf(cells: Uint8Array, n: number): number[] {
  const out: number[] = [];
  let r = 0;
  for (let i = 0; i < n; i++) {
    if (cells[i] === FIL) r++;
    else if (r > 0) { out.push(r); r = 0; }
  }
  if (r > 0) out.push(r);
  return out;
}

function verifyGrid(p: Puzzle, g: Uint8Array): boolean {
  const { w, h } = p;
  const tmp = new Uint8Array(Math.max(w, h));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) tmp[x] = g[y * w + x];
    const c = clueOf(tmp, w);
    if (c.length !== p.rows[y]!.length || c.some((v, i) => v !== p.rows[y]![i])) return false;
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) tmp[y] = g[y * w + x];
    const c = clueOf(tmp, h);
    if (c.length !== p.cols[x]!.length || c.some((v, i) => v !== p.cols[x]![i])) return false;
  }
  return true;
}

class Solver {
  p: Puzzle;
  ls: LineSolver;
  work = 0; nodes = 0;
  nodeBudget: number; workBudget: number;
  rowBuf: Uint8Array; rowOut: Uint8Array; colBuf: Uint8Array; colOut: Uint8Array;
  constructor(p: Puzzle, workBudget: number) {
    this.p = p;
    let maxK = 0;
    for (const c of [...p.rows, ...p.cols]) if (c.length > maxK) maxK = c.length;
    this.ls = new LineSolver(Math.max(p.w, p.h), maxK);
    this.nodeBudget = 20000;
    this.workBudget = workBudget;
    this.rowBuf = new Uint8Array(p.w); this.rowOut = new Uint8Array(p.w);
    this.colBuf = new Uint8Array(p.h); this.colOut = new Uint8Array(p.h);
  }
  propagate(g: Uint8Array, seedY = -1, seedX = -1): string {
    const { w, h, rows, cols } = this.p;
    const rd = new Uint8Array(h), cd = new Uint8Array(w);
    if (seedY < 0) { rd.fill(1); cd.fill(1); }
    else { rd[seedY] = 1; cd[seedX] = 1; }
    for (let more = true; more;) {
      more = false;
      for (let y = 0; y < h; y++) {
        if (!rd[y]) continue;
        rd[y] = 0;
        let unk = 0;
        for (let x = 0; x < w; x++) { this.rowBuf[x] = g[y * w + x]; if (this.rowBuf[x] === UNK) unk++; }
        if (unk === 0) continue;
        if (++this.work > this.workBudget) return 'stuck';
        if (!this.ls.solve(this.rowBuf, rows[y]!, this.rowOut)) return 'contra';
        for (let x = 0; x < w; x++) {
          if (this.rowOut[x] !== this.rowBuf[x]) { g[y * w + x] = this.rowOut[x]; cd[x] = 1; more = true; }
        }
      }
      for (let x = 0; x < w; x++) {
        if (!cd[x]) continue;
        cd[x] = 0;
        let unk = 0;
        for (let y = 0; y < h; y++) { this.colBuf[y] = g[y * w + x]; if (this.colBuf[y] === UNK) unk++; }
        if (unk === 0) continue;
        if (++this.work > this.workBudget) return 'stuck';
        if (!this.ls.solve(this.colBuf, cols[x]!, this.colOut)) return 'contra';
        for (let y = 0; y < h; y++) {
          if (this.colOut[y] !== this.colBuf[y]) { g[y * w + x] = this.colOut[y]; rd[y] = 1; more = true; }
        }
      }
    }
    for (let i = 0; i < g.length; i++) if (g[i] === UNK) return 'stuck';
    return verifyGrid(this.p, g) ? 'solved' : 'contra';
  }
  trial(g: Uint8Array, cell: number, v: number): { g: Uint8Array; st: string } {
    const g2 = g.slice();
    g2[cell] = v;
    const st = this.propagate(g2, (cell / this.p.w) | 0, cell % this.p.w);
    return { g: g2, st };
  }
  probe(g: Uint8Array): string {
    let st = this.propagate(g);
    if (st !== 'stuck') return st;
    for (let moved = true; moved;) {
      moved = false;
      for (let cell = 0; cell < g.length; cell++) {
        if (g[cell] !== UNK) continue;
        if (this.work > this.workBudget) return 'stuck';
        const a = this.trial(g, cell, FIL);
        if (a.st === 'solved') { g.set(a.g); return 'solved'; }
        const b = this.trial(g, cell, EMP);
        if (a.st === 'contra' && b.st === 'contra') return 'contra';
        if (b.st === 'solved' && a.st === 'contra') { g.set(b.g); return 'solved'; }
        let changed = false;
        if (a.st === 'contra') { g.set(b.g); changed = true; }
        else if (b.st === 'contra') { g.set(a.g); changed = true; }
        else {
          for (let i = 0; i < g.length; i++) {
            if (g[i] === UNK && a.g[i] !== UNK && a.g[i] === b.g[i]) { g[i] = a.g[i]; changed = true; }
          }
          if (changed) {
            st = this.propagate(g);
            if (st !== 'stuck') return st;
          }
        }
        if (changed) moved = true;
        if (this.work > this.workBudget) return 'stuck';
      }
    }
    return 'stuck';
  }
  branchCell(g: Uint8Array): number {
    const { w, h } = this.p;
    let best = -1, bestN = Infinity;
    for (let y = 0; y < h; y++) {
      let n = 0, first = -1;
      for (let x = 0; x < w; x++) if (g[y * w + x] === UNK) { n++; if (first < 0) first = y * w + x; }
      if (n > 0 && n < bestN) { bestN = n; best = first; }
    }
    for (let x = 0; x < w; x++) {
      let n = 0, first = -1;
      for (let y = 0; y < h; y++) if (g[y * w + x] === UNK) { n++; if (first < 0) first = y * w + x; }
      if (n > 0 && n < bestN) { bestN = n; best = first; }
    }
    return best;
  }
}

function dfsSolve(p: Puzzle, workBudget: number): { g: Uint8Array | null; work: number } {
  const s = new Solver(p, workBudget);
  const g0 = new Uint8Array(p.w * p.h);
  const dfs = (g: Uint8Array): Uint8Array | null => {
    if (s.nodes > s.nodeBudget || s.work > s.workBudget) return null;
    s.nodes++;
    const st = s.probe(g);
    if (st === 'contra') return null;
    if (st === 'solved') return g;
    const cell = s.branchCell(g);
    if (cell < 0) return null;
    for (const v of [FIL, EMP]) {
      const g2 = g.slice();
      g2[cell] = v;
      const r = dfs(g2);
      if (r) return r;
      if (s.nodes > s.nodeBudget || s.work > s.workBudget) return null;
    }
    return null;
  };
  const solved = dfs(g0);
  return { g: solved, work: s.work };
}

// ---- deterministic RNG (mulberry32) ----
function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Column cost: sum of |block length - target length| over aligned blocks
// (missing blocks count as 0). Zero iff the column satisfies its clue.
function colCost(p: Puzzle, g: Uint8Array, x: number, scratch: number[]): number {
  const { h } = p;
  let m = 0, run = 0;
  for (let y = 0; y < h; y++) {
    if (g[y * p.w + x] === FIL) run++;
    else if (run > 0) { scratch[m++] = run; run = 0; }
  }
  if (run > 0) scratch[m++] = run;
  const t = p.cols[x]!;
  let cost = 0;
  const n = Math.max(m, t.length);
  for (let i = 0; i < n; i++) cost += Math.abs((i < m ? scratch[i]! : 0) - (i < t.length ? t[i]! : 0));
  return cost;
}

// Local search: rows always satisfy their clues; anneal the column cost.
// starts[y][j] = start cell of block j in row y. Deterministic, move-bounded.
function annealSolve(p: Puzzle, maxMoves: number): Uint8Array | null {
  const { w, h } = p;
  let seed = 2166136261;
  for (const c of [...p.rows, ...p.cols]) for (const v of c) { seed ^= v + 0x9e3779b9; seed = Math.imul(seed, 16777619); }
  seed ^= w * 131 + h * 17;
  const rnd = rng32(seed >>> 0);
  const starts: Int32Array[] = [];
  const g = new Uint8Array(w * h);
  const placeRow = (y: number) => {
    const clue = p.rows[y]!;
    const k = clue.length;
    const st = new Int32Array(k);
    let sum = 0;
    for (const v of clue) sum += v;
    let slack = w - sum - (k - 1);
    if (slack < 0) slack = 0;
    let pos = 0;
    for (let j = 0; j < k; j++) {
      const gap = j === k - 1 ? slack : Math.floor(rnd() * (slack + 1));
      slack -= gap;
      pos += gap;
      st[j] = pos;
      pos += clue[j]! + 1;
    }
    starts[y] = st;
  };
  const paintRow = (y: number) => {
    const base = y * w;
    for (let x = 0; x < w; x++) g[base + x] = EMP;
    const st = starts[y]!, clue = p.rows[y]!;
    for (let j = 0; j < clue.length; j++) {
      const s = st[j]!, len = clue[j]!;
      for (let x = s; x < s + len; x++) g[base + x] = FIL;
    }
  };
  const scratch = new Array(80).fill(0);
  const colCosts = new Int32Array(w);
  const randomizeAll = () => {
    for (let y = 0; y < h; y++) { placeRow(y); paintRow(y); }
    let total = 0;
    for (let x = 0; x < w; x++) { colCosts[x] = colCost(p, g, x, scratch); total += colCosts[x]; }
    return total;
  };
  let total = randomizeAll();
  let best = total;
  const bestG = g.slice();
  const bestStarts = starts.map((s) => s.slice());
  let lastImprove = 0;
  const T0 = 10.0, T1 = 0.02;
  for (let iter = 0; iter < maxMoves; iter++) {
    if (total === 0) break;
    if (iter - lastImprove > Math.max(20000, maxMoves / 5)) {
      // restart from the best state with a perturbation: re-randomize 30% of rows
      g.set(bestG);
      for (let y = 0; y < h; y++) starts[y]!.set(bestStarts[y]!);
      for (let r = 0; r < Math.ceil(h * 0.3); r++) {
        const y = Math.floor(rnd() * h);
        placeRow(y); paintRow(y);
      }
      total = 0;
      for (let x = 0; x < w; x++) { colCosts[x] = colCost(p, g, x, scratch); total += colCosts[x]; }
      lastImprove = iter;
      continue;
    }
    const y = Math.floor(rnd() * h);
    const clue = p.rows[y]!;
    if (clue.length === 0) continue;
    const j = Math.floor(rnd() * clue.length);
    const st = starts[y]!;
    const len = clue[j]!;
    const lo = j === 0 ? 0 : st[j - 1]! + clue[j - 1]! + 1;
    const hi = j === clue.length - 1 ? w - len : st[j + 1]! - len - 1;
    if (hi <= lo) continue;
    const jump = rnd() < 0.3;
    const ns = jump ? lo + Math.floor(rnd() * (hi - lo + 1)) : st[j]! + (rnd() < 0.5 ? -1 : 1);
    if (ns === st[j]! || ns < lo || ns > hi) continue;
    const os = st[j]!;
    const loX = Math.min(os, ns), hiX = Math.max(os + len, ns + len);
    let oldC = 0;
    for (let x = loX; x < hiX; x++) oldC += colCosts[x];
    st[j] = ns;
    paintRow(y);
    let newC = 0;
    for (let x = loX; x < hiX; x++) { colCosts[x] = colCost(p, g, x, scratch); newC += colCosts[x]; }
    const d = newC - oldC;
    const T = T0 * Math.pow(T1 / T0, iter / maxMoves);
    if (d <= 0 || rnd() < Math.exp(-d / T)) {
      total += d;
      if (total < best) {
        best = total;
        bestG.set(g);
        for (let yy = 0; yy < h; yy++) bestStarts[yy]!.set(starts[yy]!);
        lastImprove = iter;
      }
    } else {
      st[j] = os;
      paintRow(y);
      for (let x = loX; x < hiX; x++) colCosts[x] = colCost(p, g, x, scratch);
    }
  }
  if (best === 0) {
    g.set(bestG);
    return verifyGrid(p, g) ? g : null;
  }
  return null;
}

function parsePuzzle(text: string): Puzzle {
  const lines = text.split('\n');
  const [w, h] = lines[0]!.trim().split(/\s+/).map(Number);
  const rows: Clue = [], cols: Clue = [];
  for (let y = 0; y < h!; y++) {
    const t = (lines[1 + y] ?? '').trim();
    rows.push(t === '0' || t === '' ? [] : t.split(/\s+/).map(Number));
  }
  for (let x = 0; x < w!; x++) {
    const t = (lines[1 + h! + x] ?? '').trim();
    cols.push(t === '0' || t === '' ? [] : t.split(/\s+/).map(Number));
  }
  return { w: w!, h: h!, rows, cols };
}

function gridToText(p: Puzzle, g: Uint8Array): string {
  const lines: string[] = [];
  for (let y = 0; y < p.h; y++) {
    let row = '';
    for (let x = 0; x < p.w; x++) row += g[y * p.w + x] === FIL ? '#' : '.';
    lines.push(row);
  }
  return lines.join('\n') + '\n';
}

// Global budgets shared across the set: DFS line solves and annealing moves.
let dfsBudgetLeft = 700000;
let annealBudgetLeft = 1200000;

for (const id of readdirSync(IN).sort()) {
  try {
    const p = parsePuzzle(readFileSync(join(IN, id, 'puzzle.txt'), 'utf8'));
    const cells = p.w * p.h;
    let g: Uint8Array | null = null;
    if (cells <= 3000) {
      const r = dfsSolve(p, Math.min(400000, dfsBudgetLeft));
      dfsBudgetLeft -= r.work;
      g = r.g;
    } else {
      // large: cheap propagation first, then annealing
      const s = new Solver(p, 200);
      const g0 = new Uint8Array(cells);
      if (s.propagate(g0) === 'solved') g = g0;
      else {
        const moves = Math.min(300000, annealBudgetLeft);
        g = annealSolve(p, moves);
        annealBudgetLeft -= moves;
      }
    }
    if (!g) {
      // best-effort fallback: propagated partial grid, unknowns empty
      const s = new Solver(p, 5000);
      const g0 = new Uint8Array(cells);
      s.propagate(g0);
      g = g0;
    }
    mkdirSync(join(OUT, id), { recursive: true });
    writeFileSync(join(OUT, id, 'solution.txt'), gridToText(p, g));
  } catch {
    try {
      const head = readFileSync(join(IN, id, 'puzzle.txt'), 'utf8').split('\n')[0]!.trim().split(/\s+/).map(Number);
      const w = head[0]!, h = head[1]!;
      mkdirSync(join(OUT, id), { recursive: true });
      writeFileSync(join(OUT, id, 'solution.txt'), Array.from({ length: h }, () => '.'.repeat(w)).join('\n') + '\n');
    } catch { /* nothing more we can do */ }
  }
}
