// ---------------- Arch: the arch form curve of each jaw ----------------
//
// Simple idea: the teeth of a jaw stand in a "U" shape called the dental arch. The arch form is one smooth curve
// that follows this U along the outside (cheek / lip side) of the teeth, about half way up the crowns, the way a
// straight orthodontic wire would run through the brackets. It shows at a glance:
//   - the shape of the arch (narrow, wide, square or round front),
//   - teeth that stand out of line: a tooth in front of the curve covers it, a tooth behind it leaves a gap,
//   - whether the left and right sides are alike, and whether the upper curve fits around the lower one.
//
// How it is made (no extra data is needed):
//   1. on every tooth the FACC point is found (the middle of the cheek / lip side of the crown, see landmarks.js),
//   2. the points are put in arch order (last right molar -> front teeth -> last left molar),
//   3. one smooth curve is fitted through them (least squares B-spline with a smoothness penalty), so it follows
//      the arch but does not bend in and out for every single tooth,
//   4. the curve is pushed a little outward, so it lies on the tooth surfaces instead of inside them.
// The Compass moves on Final Position are used (edits), so the curve follows while a tooth is dragged.

import * as THREE from "three";
import { computeLandmarks } from "./landmarks.js";

const CONTROL_POINTS = 7; // more = the curve follows single teeth more closely, fewer = a smoother, more ideal arch
const SMOOTHNESS = 0.0005; // how strongly sharp bends are avoided (0 = none)
const LIFT_MM = 0.25; // the curve sits this far outside the FACC points, so it is not hidden inside the crowns
const MAX_PUSH_MM = 0.6; // a tooth standing out more than this is not followed: it simply covers the curve
const END_MM = 1.5; // the curve goes this far past the last tooth on each side
const SAMPLES = 160; // points along the drawn curve

// tooth number -> its place along the arch (right last molar ... front ... left last molar)
function archOrder(id) {
  const q = Number(id[0]), k = Number(id[1]);
  if (q === 1 || q === 4) return -k; // patient's right side
  return k; // 2, 3: patient's left side
}

// cubic B-spline basis of n control points (clamped ends) at t in [0, 1]
function basis(n, t) {
  const p = 3;
  const m = n + p + 1;
  const knots = [];
  for (let i = 0; i < m; i++) {
    if (i <= p) knots.push(0);
    else if (i >= m - p - 1) knots.push(1);
    else knots.push((i - p) / (n - p));
  }
  const tt = Math.min(Math.max(t, 0), 1 - 1e-9);
  let N = new Array(m - 1).fill(0);
  for (let i = 0; i < m - 1; i++) N[i] = tt >= knots[i] && tt < knots[i + 1] ? 1 : 0;
  for (let d = 1; d <= p; d++) {
    const next = new Array(m - 1 - d).fill(0);
    for (let i = 0; i < m - 1 - d; i++) {
      const a = knots[i + d] - knots[i];
      const b = knots[i + d + 1] - knots[i + 1];
      next[i] = (a > 0 ? ((tt - knots[i]) / a) * N[i] : 0) + (b > 0 ? ((knots[i + d + 1] - tt) / b) * N[i + 1] : 0);
    }
    N = next;
  }
  return N; // n values
}

// solves A x = b (A small, n x n) by Gauss elimination
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[best][c])) best = r;
    [M[c], M[best]] = [M[best], M[c]];
    const piv = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / piv;
      if (!f) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-12));
}

// least squares B-spline through the points (in order); returns a function t -> Vector3
function fitCurve(points) {
  const n = Math.min(CONTROL_POINTS, Math.max(4, points.length));
  const lens = [0];
  for (let i = 1; i < points.length; i++) lens.push(lens[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = lens[lens.length - 1] || 1;
  const ts = lens.map((l) => l / total);
  const rows = ts.map((t) => basis(n, t));
  // normal equations with a penalty on the second differences of the control points (keeps the curve calm)
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const r of rows) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) A[i][j] += r[i] * r[j];
  const lam = SMOOTHNESS * points.length;
  for (let i = 1; i < n - 1; i++) {
    const idx = [i - 1, i, i + 1], w = [1, -2, 1];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) A[idx[a]][idx[b]] += lam * w[a] * w[b];
  }
  const ctrl = ["x", "y", "z"].map((ax) => {
    const b = new Array(n).fill(0);
    rows.forEach((r, k) => { for (let i = 0; i < n; i++) b[i] += r[i] * points[k][ax]; });
    return solve(A, b);
  });
  return (t) => {
    const r = basis(n, t);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) v.x += r[i] * ctrl[0][i], v.y += r[i] * ctrl[1][i], v.z += r[i] * ctrl[2][i];
    return v;
  };
}

// best plane through the points: returns its normal (smallest spread direction)
function planeNormal(points) {
  const c = points.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(points.length);
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) {
    const d = [p.x - c.x, p.y - c.y, p.z - c.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += d[i] * d[j];
  }
  // power iteration on (trace*I - m) gives the smallest eigenvector of m
  const tr = m[0][0] + m[1][1] + m[2][2];
  let v = new THREE.Vector3(0, 0, 1);
  for (let it = 0; it < 60; it++) {
    const x = (tr - m[0][0]) * v.x - m[0][1] * v.y - m[0][2] * v.z;
    const y = -m[1][0] * v.x + (tr - m[1][1]) * v.y - m[1][2] * v.z;
    const z = -m[2][0] * v.x - m[2][1] * v.y + (tr - m[2][2]) * v.z;
    v = new THREE.Vector3(x, y, z).normalize();
  }
  return { normal: v, center: c };
}

function jawArch(jaw) {
  if (!jaw || !jaw.teeth) return null;
  const pts = [];
  for (const t of jaw.teeth) {
    const f = t.points.find((p) => p.kind === "facc");
    if (f) pts.push({ id: t.id, order: archOrder(t.id), p: f.position.clone() });
  }
  if (pts.length < 4) return null;
  pts.sort((a, b) => a.order - b.order);
  const points = pts.map((q) => q.p);
  const curve = fitCurve(points);
  const { normal } = planeNormal(points);
  const middle = points.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(points.length);

  // the curve and, at each place, the outward direction (in the arch plane, away from the middle of the arch)
  const raw = [];
  for (let i = 0; i <= SAMPLES; i++) raw.push(curve(i / SAMPLES));
  const outward = raw.map((p, i) => {
    const a = raw[Math.max(0, i - 1)], b = raw[Math.min(SAMPLES, i + 1)];
    const tan = b.clone().sub(a).normalize();
    return new THREE.Vector3().crossVectors(normal, tan).normalize();
  });
  // one sign for the whole curve: the front of the arch (middle sample) must point away from the arch middle
  const mid = Math.floor(SAMPLES / 2);
  const flatAway = raw[mid].clone().sub(middle);
  flatAway.addScaledVector(normal, -flatAway.dot(normal));
  if (outward[mid].dot(flatAway) < 0) outward.forEach((o) => o.negate());

  // how far each FACC point stands outside the curve; the curve is pushed out to lie on the teeth
  let push = 0;
  for (const p of points) {
    let best = 0, bd = Infinity;
    raw.forEach((q, i) => { const d = q.distanceToSquared(p); if (d < bd) { bd = d; best = i; } });
    push = Math.max(push, p.clone().sub(raw[best]).dot(outward[best]));
  }
  push = Math.min(Math.max(push, 0), MAX_PUSH_MM) + LIFT_MM;
  const line = raw.map((p, i) => p.clone().addScaledVector(outward[i], push));

  // a short straight piece past the last tooth on each side
  const ext = (a, b) => a.clone().add(a.clone().sub(b).normalize().multiplyScalar(END_MM));
  line.unshift(ext(line[0], line[2]));
  line.push(ext(line[line.length - 1], line[line.length - 3]));
  return { points: line, teeth: pts.map((q) => q.id) };
}

// parts: { upper: [teeth], lower: [teeth] } (gum left out), edits: { "33": Matrix4 } Compass moves (optional)
// returns { upper: { points: [Vector3], teeth: ["17", ...] } | null, lower: ... }
export function computeArch(parts, edits = {}) {
  const lm = computeLandmarks(parts, edits);
  return { upper: jawArch(lm.upper), lower: jawArch(lm.lower) };
}
