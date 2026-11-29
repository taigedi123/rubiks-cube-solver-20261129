// Rubik's Cube solver — original two-phase (Kociemba-style) implementation,
// written from scratch in this session. Reads $MAKEFUN_INPUT_DIR/<id>/cube.txt
// (54 facelets, Kociemba order U,R,F,D,L,B) and writes
// $MAKEFUN_OUTPUT_DIR/<id>/solution.txt for i001..i010.
// Deterministic: search is budgeted by fixed node counts, never by wall clock;
// no Date, no Math.random anywhere in the solution path. Node 22, no deps.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---- Cube model: face-turn definitions (notation/move data, as in the kit's
// generator/subject/cube.mjs header). Corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB;
// edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR. A move number is face*3+power
// (power 0 = quarter turn, 1 = half, 2 = counter-quarter). ----
const FACES = 'URFDLB';
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];
const F = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [F('U', 9), F('R', 1), F('F', 3)], [F('U', 7), F('F', 1), F('L', 3)],
  [F('U', 1), F('L', 1), F('B', 3)], [F('U', 3), F('B', 1), F('R', 3)],
  [F('D', 3), F('F', 9), F('R', 7)], [F('D', 1), F('L', 9), F('F', 7)],
  [F('D', 7), F('B', 9), F('L', 7)], [F('D', 9), F('R', 9), F('B', 7)],
];
const EDGE_FACELET = [
  [F('U', 6), F('R', 2)], [F('U', 8), F('F', 2)], [F('U', 4), F('L', 2)], [F('U', 2), F('B', 2)],
  [F('D', 6), F('R', 8)], [F('D', 2), F('F', 8)], [F('D', 4), F('L', 8)], [F('D', 8), F('B', 8)],
  [F('F', 6), F('R', 4)], [F('F', 4), F('L', 6)], [F('B', 6), F('L', 4)], [F('B', 4), F('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// Apply one basic face turn (face 0..5) `times` times to cubie arrays in place.
function applyBasic(cp, co, ep, eo, face, times) {
  const m = BASIC[face];
  for (let k = 0; k < times; k++) {
    const ncp = new Array(8); const nco = new Array(8);
    for (let to = 0; to < 8; to++) { const fr = m.cp[to]; ncp[to] = cp[fr]; nco[to] = (co[fr] + m.co[to]) % 3; }
    const nep = new Array(12); const neo = new Array(12);
    for (let to = 0; to < 12; to++) { const fr = m.ep[to]; nep[to] = ep[fr]; neo[to] = (eo[fr] + m.eo[to]) % 2; }
    for (let i = 0; i < 8; i++) { cp[i] = ncp[i]; co[i] = nco[i]; }
    for (let i = 0; i < 12; i++) { ep[i] = nep[i]; eo[i] = neo[i]; }
  }
}
function applyMove(cp, co, ep, eo, m) { applyBasic(cp, co, ep, eo, (m / 3) | 0, (m % 3) + 1); }

// Facelet string -> cubie arrays (null when invalid).
function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8); const co = new Array(8);
  const ep = new Array(12); const eo = new Array(12);
  const seenC = new Set(); const seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === s[CORNER_FACELET[i][(ori + 1) % 3]] && cc[2] === s[CORNER_FACELET[i][(ori + 2) % 3]]);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]]; const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}
function isSolved(cp, co, ep, eo) {
  for (let i = 0; i < 8; i++) if (cp[i] !== i || co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (ep[i] !== i || eo[i] !== 0) return false;
  return true;
}

// Cubie arrays -> facelet string (centres + corner/edge facelets).
function toFacelets(cp, co, ep, eo) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + co[i]) % 3]] = CORNER_COLOR[cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + eo[i]) % 2]] = EDGE_COLOR[ep[i]][n];
  return out.join('');
}

// Whole-cube rotations, derived from 3D facelet coordinates (see notes): the
// same cube read with a different pair of faces as the phase axis, so the
// two-phase search explores a different subgroup decomposition.
// pos[j] = old facelet index whose sticker moves to new index j;
// letters[oldFace] = new face index of that centre; inv[newFace] = old face.
// Mz (90 deg about F): new U/D = old R/L. Mx (90 deg about R): new U/D = old B/F.
const ROTS = [
  { pos: Array.from({ length: 54 }, (_, i) => i), letters: [0, 1, 2, 3, 4, 5], inv: [0, 1, 2, 3, 4, 5] },
  { pos: [11, 14, 17, 10, 13, 16, 9, 12, 15, 29, 32, 35, 28, 31, 34, 27, 30, 33, 20, 23, 26, 19, 22, 25, 18, 21, 24, 38, 41, 44, 37, 40, 43, 36, 39, 42, 2, 5, 8, 1, 4, 7, 0, 3, 6, 51, 48, 45, 52, 49, 46, 53, 50, 47], letters: [4, 0, 2, 1, 3, 5], inv: [1, 3, 2, 4, 0, 5] },
  { pos: [53, 52, 51, 50, 49, 48, 47, 46, 45, 11, 14, 17, 10, 13, 16, 9, 12, 15, 0, 1, 2, 3, 4, 5, 6, 7, 8, 18, 19, 20, 21, 22, 23, 24, 25, 26, 42, 39, 36, 43, 40, 37, 44, 41, 38, 35, 34, 33, 32, 31, 30, 29, 28, 27], letters: [2, 1, 3, 5, 4, 0], inv: [5, 1, 0, 2, 4, 3] },
];
// Facelet string of the cube read in the rotated frame.
function rotStr(S, rot) {
  const out = new Array(54);
  for (let j = 0; j < 54; j++) out[j] = FACES[rot.letters[FACES.indexOf(S[rot.pos[j]])]];
  return out.join('');
}
// A move number between frames: dir +1 old -> rotated, -1 rotated -> old.
// The power (quarter/half/counter) is preserved by a rotation.
function mapMove(m, rot, dir) {
  const face = (m / 3) | 0;
  const nf = dir > 0 ? rot.letters[face] : rot.inv[face];
  return nf * 3 + (m % 3);
}

// ---- Coordinates ----
// twist: co[0..6] base 3 (2187). flip: eo[0..10] base 2 (2048).
// slice: positions of the 4 UD-slice edges (FR,FL,BL,BR = 8..11) among the 12
//   edge slots, combinadic index (495).
// corner perm: Lehmer code of cp (40320). UD-edge perm: Lehmer code of the 8
//   U/D edges in slots 0..7 (40320). slice perm: Lehmer code of the 4 slice
//   edges in slots 8..11 (24).
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function Cnk(n, k) {
  if (k < 0 || k > n || n < 0) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
function twistEnc(co) { let v = 0; for (let i = 6; i >= 0; i--) v = v * 3 + co[i]; return v; }
function twistDec(t) {
  const co = new Array(8); let s = 0;
  for (let i = 0; i < 7; i++) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3; return co;
}
function flipEnc(eo) { let v = 0; for (let i = 10; i >= 0; i--) v = v * 2 + eo[i]; return v; }
function flipDec(f) {
  const eo = new Array(12); let s = 0;
  for (let i = 0; i < 11; i++) { eo[i] = f % 2; s += eo[i]; f = (f / 2) | 0; }
  eo[11] = s % 2; return eo;
}
function sliceEnc(ep) {
  const p = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) p.push(i);
  // Reversed-complement combinadic index, so the solved positions
  // {8,9,10,11} map to 0 (the BFS origin / search target).
  return Cnk(11 - p[3], 1) + Cnk(11 - p[2], 2) + Cnk(11 - p[1], 3) + Cnk(11 - p[0], 4);
}
function sliceDec(idx) {
  const r = new Array(4);
  for (let i = 3; i >= 0; i--) {
    let hi = i === 3 ? 11 : r[i + 1] - 1;
    let v = i;
    while (v < hi && Cnk(v + 1, i + 1) <= idx) v++;
    r[i] = v; idx -= Cnk(v, i + 1);
  }
  return [11 - r[3], 11 - r[2], 11 - r[1], 11 - r[0]];
}
function permEnc(a, n) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (a[j] < a[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}
function permDec(idx, n) {
  const pool = []; for (let i = 0; i < n; i++) pool.push(i);
  const a = new Array(n);
  for (let i = 0; i < n; i++) { const f = FACT[n - 1 - i]; const q = (idx / f) | 0; a[i] = pool.splice(q, 1)[0]; idx -= q * f; }
  return a;
}
const ID8 = [0, 1, 2, 3, 4, 5, 6, 7];
const ID12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const Z8 = [0, 0, 0, 0, 0, 0, 0, 0];
const Z12 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

// Phase-2 moves (G1): U,U2,U',D,D2,D',R2,L2,F2,B2, as 18-move numbers.
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2FACE = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];

// ---- Move tables (built once at startup) ----
function buildMoveTables() {
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  const cpMove = new Uint16Array(40320 * 10);
  const epMove = new Uint16Array(40320 * 10);
  const spMove = new Uint16Array(24 * 10);
  for (let t = 0; t < 2187; t++) {
    const co = twistDec(t);
    for (let m = 0; m < 18; m++) {
      const cp = ID8.slice(); const c2 = co.slice(); const ep = ID12.slice(); const eo = Z12.slice();
      applyMove(cp, c2, ep, eo, m);
      twistMove[t * 18 + m] = twistEnc(c2);
    }
  }
  for (let f = 0; f < 2048; f++) {
    const eo = flipDec(f);
    for (let m = 0; m < 18; m++) {
      const cp = ID8.slice(); const co = Z8.slice(); const ep = ID12.slice(); const e2 = eo.slice();
      applyMove(cp, co, ep, e2, m);
      flipMove[f * 18 + m] = flipEnc(e2);
    }
  }
  for (let s = 0; s < 495; s++) {
    const p = sliceDec(s);
    const ep = new Array(12); let u = 0;
    for (let i = 0; i < 12; i++) ep[i] = -1;
    for (let k = 0; k < 4; k++) ep[p[k]] = 8 + k;
    for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = u++;
    for (let m = 0; m < 18; m++) {
      const cp = ID8.slice(); const co = Z8.slice(); const e2 = ep.slice(); const eo = Z12.slice();
      applyMove(cp, co, e2, eo, m);
      sliceMove[s * 18 + m] = sliceEnc(e2);
    }
  }
  for (let c = 0; c < 40320; c++) {
    const cp = permDec(c, 8);
    for (let pi = 0; pi < 10; pi++) {
      const c2 = cp.slice(); const co = Z8.slice(); const ep = ID12.slice(); const eo = Z12.slice();
      applyMove(c2, co, ep, eo, P2MOVES[pi]);
      cpMove[c * 10 + pi] = permEnc(c2, 8);
    }
  }
  for (let e = 0; e < 40320; e++) {
    const ud = permDec(e, 8);
    const ep = ud.concat([8, 9, 10, 11]);
    for (let pi = 0; pi < 10; pi++) {
      const cp = ID8.slice(); const co = Z8.slice(); const e2 = ep.slice(); const eo = Z12.slice();
      applyMove(cp, co, e2, eo, P2MOVES[pi]);
      epMove[e * 10 + pi] = permEnc(e2.slice(0, 8), 8);
    }
  }
  for (let s = 0; s < 24; s++) {
    const sp = permDec(s, 4).map((v) => v + 8);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(sp);
    for (let pi = 0; pi < 10; pi++) {
      const cp = ID8.slice(); const co = Z8.slice(); const e2 = ep.slice(); const eo = Z12.slice();
      applyMove(cp, co, e2, eo, P2MOVES[pi]);
      spMove[s * 10 + pi] = permEnc(e2.slice(8, 12).map((v) => v - 8), 4);
    }
  }
  return { twistMove, flipMove, sliceMove, cpMove, epMove, spMove };
}

// BFS distances from the solved coordinate (move graph is undirected: every
// move's inverse is in the set, so forward BFS gives true distances).
function bfs(tab, nMoves, size) {
  const dist = new Uint8Array(size); dist.fill(255);
  const q = new Int32Array(size);
  let h = 0; let t = 0;
  dist[0] = 0; q[t++] = 0;
  while (h < t) {
    const s = q[h++]; const d = dist[s]; const base = s * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = tab[base + m];
      if (dist[ns] === 255) { dist[ns] = d + 1; q[t++] = ns; }
    }
  }
  return dist;
}
function bfsPair(tabA, tabB, nA, nB, nMoves) {
  const size = nA * nB;
  const dist = new Uint8Array(size); dist.fill(255);
  const q = new Int32Array(size);
  let h = 0; let t = 0;
  dist[0] = 0; q[t++] = 0;
  while (h < t) {
    const s = q[h++]; const d = dist[s];
    const a = (s / nB) | 0; const b = s % nB;
    const ba = a * nMoves; const bb = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = tabA[ba + m] * nB + tabB[bb + m];
      if (dist[ns] === 255) { dist[ns] = d + 1; q[t++] = ns; }
    }
  }
  return dist;
}

// ---- Pruning tables + search (built once, shared by all 10 cubes) ----
let T; // move tables
let twistDist; let flipDist; let sliceDist;
let sliceTwistPrun; let sliceFlipPrun; let twistFlipPrun;
let cpDist; let epDist; let spDist;
let sliceCornPrun; let sliceEdgePrun;

function buildPruning() {
  twistDist = bfs(T.twistMove, 18, 2187);
  flipDist = bfs(T.flipMove, 18, 2048);
  sliceDist = bfs(T.sliceMove, 18, 495);
  sliceTwistPrun = bfsPair(T.sliceMove, T.twistMove, 495, 2187, 18);
  sliceFlipPrun = bfsPair(T.sliceMove, T.flipMove, 495, 2048, 18);
  twistFlipPrun = bfsPair(T.twistMove, T.flipMove, 2187, 2048, 18);
  cpDist = bfs(T.cpMove, 10, 40320);
  epDist = bfs(T.epMove, 10, 40320);
  spDist = bfs(T.spMove, 10, 24);
  sliceCornPrun = bfsPair(T.spMove, T.cpMove, 24, 40320, 10);
  sliceEdgePrun = bfsPair(T.spMove, T.epMove, 24, 40320, 10);
}

function h1(tw, fl, sl) {
  let h = sliceTwistPrun[sl * 2187 + tw];
  const b = sliceFlipPrun[sl * 2048 + fl];
  if (b > h) h = b;
  const c = twistFlipPrun[tw * 2048 + fl];
  if (c > h) h = c;
  if (twistDist[tw] > h) h = twistDist[tw];
  if (flipDist[fl] > h) h = flipDist[fl];
  if (sliceDist[sl] > h) h = sliceDist[sl];
  return h;
}
function h2(cp, ep, sp) {
  let h = sliceCornPrun[sp * 40320 + cp];
  const b = sliceEdgePrun[sp * 40320 + ep];
  if (b > h) h = b;
  if (cpDist[cp] > h) h = cpDist[cp];
  if (epDist[ep] > h) h = epDist[ep];
  if (spDist[sp] > h) h = spDist[sp];
  return h;
}

// ---- Search state (per run, deterministic) ----
const ABORT = {};
const S = { nodes: 0, limit: 0 }; // node budget for the current search
let initCube = null; // {cp,co,ep,eo} of the cube being solved
let p1path = new Int8Array(13);
let p2path = new Int8Array(19);
let foundLen1 = 0; let foundLen2 = 0;
const found1 = new Int8Array(13);
const found2 = new Int8Array(19);

function tick() {
  S.nodes++;
  if ((S.nodes & 1023) === 0 && S.nodes > S.limit) throw ABORT;
}

// Phase-2 DFS: exact `rem` moves left, coordinates (cp,ep,sp), depth placed.
// Returns true when a solution is recorded in found1/found2. A per-call node
// deadline (p2deadline) stops one fruitless phase-2 search from eating the
// cube's whole budget; the shared counter still enforces the global limit.
let p2deadline = 0;
function dfs2(rem, cp, ep, sp, prevFace, depth) {
  tick();
  if ((S.nodes & 1023) === 0 && S.nodes > p2deadline) return false;
  if (cp === 0 && ep === 0 && sp === 0) { foundLen2 = depth; return true; }
  if (rem === 0) return false;
  if (h2(cp, ep, sp) > rem) return false;
  for (let pi = 0; pi < 10; pi++) {
    const face = P2FACE[pi];
    if (face === prevFace) continue;
    if (face === (prevFace + 3) % 6 && face < prevFace) continue; // commuting opposite faces: one order only
    p2path[depth] = pi;
    if (dfs2(rem - 1, T.cpMove[cp * 10 + pi], T.epMove[ep * 10 + pi], T.spMove[sp * 10 + pi], face, depth + 1)) return true;
  }
  return false;
}

// Best solution found so far for the current cube (anytime search).
let bestLen = Infinity;
let bestMoves = null;

// Try phase 2 from the G1 state reached after the first `used` phase-1 moves.
// Only accepts a total strictly shorter than bestLen. Records into bestMoves.
function tryPhase2(used) {
  const lim = (bestLen - 1 < 22 ? bestLen - 1 : 22) - used;
  if (lim < 0) return false;
  const cp = initCube.cp.slice(); const co = initCube.co.slice();
  const ep = initCube.ep.slice(); const eo = initCube.eo.slice();
  for (let i = 0; i < used; i++) applyMove(cp, co, ep, eo, p1path[i]);
  const c = permEnc(cp, 8);
  const e = permEnc(ep.slice(0, 8), 8);
  const s = permEnc(ep.slice(8, 12).map((v) => v - 8), 4);
  p2deadline = S.nodes + 100000;
  if (p2deadline > S.limit) p2deadline = S.limit;
  if (!dfs2(lim, c, e, s, -1, 0)) return false;
  // Polish: the dive-first phase-2 search returns the first solution it meets,
  // not the shortest for this G1 state. Iteratively try one move shorter
  // (bounded per attempt) and keep the best phase-2 path found.
  let d2 = foundLen2;
  for (let i = 0; i < d2; i++) found2[i] = p2path[i];
  const h2state = h2(c, e, s);
  for (let round = 0; round < 8 && d2 - 1 >= h2state; round++) {
    p2deadline = S.nodes + 100000;
    if (p2deadline > S.limit) p2deadline = S.limit;
    if (dfs2(d2 - 1, c, e, s, -1, 0)) {
      d2 = foundLen2;
      for (let i = 0; i < d2; i++) found2[i] = p2path[i];
    } else break;
  }
  foundLen1 = used;
  foundLen2 = d2;
  for (let i = 0; i < used; i++) found1[i] = p1path[i];
  bestLen = used + d2;
  bestMoves = [];
  for (let i = 0; i < foundLen1; i++) bestMoves.push(found1[i]);
  for (let i = 0; i < foundLen2; i++) bestMoves.push(P2MOVES[found2[i]]);
  return true;
}

// Phase-1 DFS, anytime style: dive to depth limit d1max (`rem` moves left).
// At every G1 node try phase 2; whether it succeeds or not, keep exploring
// siblings so the search keeps improving bestLen until the node budget ends.
// Prunes branches whose lower bound (used + h1) cannot beat bestLen.
function dfs1(rem, tw, fl, sl, prevFace, d1max) {
  tick();
  const used = d1max - rem;
  const h = h1(tw, fl, sl);
  if (used + h >= bestLen) return false;
  if (tw === 0 && fl === 0 && sl === 0) {
    tryPhase2(used);
    return false;
  }
  if (rem === 0) return false;
  if (h > rem) return false;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (face === (prevFace + 3) % 6 && face < prevFace) continue;
    p1path[used] = m;
    dfs1(rem - 1, T.twistMove[tw * 18 + m], T.flipMove[fl * 18 + m], T.sliceMove[sl * 18 + m], face, d1max);
  }
  return false;
}

const TOTAL_NODE_BUDGET = 300000000;
let nodePool = TOTAL_NODE_BUDGET;

function solveOne(cube, budget, initMoves) {
  initCube = cube;
  const tw0 = twistEnc(cube.co);
  const fl0 = flipEnc(cube.eo);
  const sl0 = sliceEnc(cube.ep);
  if (initMoves) {
    bestLen = initMoves.length;
    bestMoves = initMoves.slice();
  } else {
    bestLen = Infinity;
    bestMoves = null;
  }
  S.limit = S.nodes + budget;
  try {
    dfs1(12, tw0, fl0, sl0, -1, 12);
  } catch (e) {
    if (e !== ABORT) throw e;
  }
  return bestMoves;
}

// ---- Main: solve every instance, verify by replay, write solutions ----
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

T = buildMoveTables();
buildPruning();

const ids = readdirSync(I).sort();
let cubesLeft = ids.length;
for (const id of ids) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(text);
  let moves = [];
  if (cube) {
    // Solve in three phase-axis frames (U/D, R/L, B/F), warm-starting each
    // later frame with the best solution so far (mapped into that frame),
    // so later searches only accept strictly shorter solutions. The cube's
    // node budget is split across frames, unused budget rolling forward.
    const nodesBeforeCube = S.nodes;
    let cubeBudget = Math.floor(nodePool / cubesLeft);
    const S0 = toFacelets(cube.cp, cube.co, cube.ep, cube.eo);
    let best = null; // moves in the original frame
    let rem = cubeBudget;
    for (let a = 0; a < 3; a++) {
      const rot = ROTS[a];
      let share;
      if (a === 0) share = Math.floor(rem / 2);
      else if (a === 1) share = Math.floor(rem * 0.7);
      else share = rem;
      if (share <= 0) break;
      const S2 = a === 0 ? S0 : rotStr(S0, rot);
      const cube2 = a === 0 ? cube : fromFacelets(S2);
      if (!cube2) break; // rotation produced an invalid cube; keep axis-0 result
      const init = best ? best.map((m) => mapMove(m, rot, 1)) : null;
      const before = S.nodes;
      const sol2 = solveOne(cube2, share, init);
      rem -= (S.nodes - before);
      if (sol2) {
        const back = sol2.map((m) => mapMove(m, rot, -1));
        // Verify the mapped-back solution by replay on the original cube
        // before accepting it, so a rotation error can never poison the result.
        const cp = cube.cp.slice(); const co = cube.co.slice();
        const ep = cube.ep.slice(); const eo = cube.eo.slice();
        for (const m of back) applyMove(cp, co, ep, eo, m);
        if (isSolved(cp, co, ep, eo) && (!best || back.length < best.length)) best = back;
      }
    }
    nodePool -= (S.nodes - nodesBeforeCube);
    if (best) moves = best;
  }
  cubesLeft--;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
