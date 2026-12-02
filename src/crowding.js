// ---------------- Crowding analysis: is there enough room in the jaw for the teeth? ----------------
//
// Simple idea: the teeth stand in a row along a curved line (the dental arch).
//   Current length of dental arch  = how much room there is: the length of a smooth curve along the teeth,
//                                    from the back side of the last tooth on the right to the back side of the
//                                    last tooth on the left ("available" space).
//   Required length of dental arch = how much room the teeth need: all their widths added up.
//   Crowding amount                = required - current.
//                                    more than 0.5 mm  -> the teeth need more room than there is: they push each
//                                                         other out of line (crowding)
//                                    less than -0.5 mm -> there is more room than the teeth need: gaps (space)
//                                    in between        -> normal
//
// Ranges ("Select Tooth"): 3-3 = canine to canine (6 front teeth), 5-5 = second premolar to second premolar
// (10 teeth), 6-6 = first molar to first molar (12 teeth).
//
// Tooth width (mesiodistal width) = the same number as in Bolton (bolton.js): the crown's shortest end-to-end
// length within 25 degrees of the arch direction.
// Contact points = the two ends of every crown found that way (where it touches its neighbours).
// Arch curve = a smooth curve (cubic Bezier, the same 4-dot shape as the reference app) that fits the contact
// points best: from the back side of the first tooth, through the contacts, to the back side of the last tooth.
// Because the curve is smooth, a tooth pushed in or out of line hardly makes it longer, so it shows the room the
// jaw really has; a gap between teeth (or a missing tooth inside the range) is part of it.
//
// The Compass moves on Final Position are used (edits), so the numbers change live while a tooth is dragged.

import * as THREE from "three";

export const CROWDING_RANGES = ["3-3", "5-5", "6-6"];
const RANGE_COUNT = { "3-3": 3, "5-5": 5, "6-6": 6 }; // teeth per side

const SIDES = {
  upper: { right: ["11", "12", "13", "14", "15", "16"], left: ["21", "22", "23", "24", "25", "26"] },
  lower: { right: ["41", "42", "43", "44", "45", "46"], left: ["31", "32", "33", "34", "35", "36"] },
};
const ALL_ORDER = {
  upper: ["18", "17", "16", "15", "14", "13", "12", "11", "21", "22", "23", "24", "25", "26", "27", "28"],
  lower: ["48", "47", "46", "45", "44", "43", "42", "41", "31", "32", "33", "34", "35", "36", "37", "38"],
};

const SEARCH_DEG = 25; // same as Bolton
const CURVE_LIFT_MM = 0.4; // the curve is drawn a little toward the biting side of the contact points
const LABEL_LIFT_MM = 1.5; // width labels sit this far toward the biting edge, so they are on the tooth
const LABEL_IN_MM = 1.5; // ... and this far inside the curve (toward the tongue)
const TOTAL_OUT_MM = 3; // the total label sits this far outside the curve (toward the lips)

// the Reference range box (same text as the reference app)
export const CROWDING_CLASSES = [
  { name: "Space", range: "Crowding amount < -0.5", test: (v) => v < -0.5 },
  { name: "Normal", range: "-0.5 ≤ Crowding amount ≤ 0.5", test: (v) => v <= 0.5 },
  { name: "Mild crowding", range: "0.5 < Crowding amount ≤ 4", test: (v) => v <= 4 },
  { name: "Moderate crowding", range: "4 < Crowding amount ≤ 8", test: (v) => v <= 8 },
  { name: "Severe crowding", range: "Crowding amount > 8", test: () => true },
];
export const crowdingConclusion = (v) => (v == null ? "--" : CROWDING_CLASSES.find((c) => c.test(v)).name);

const toothId = (name) => {
  const m = String(name || "").match(/(?:^|[^0-9])([1-4][1-8])(?:[^0-9]|$)/);
  return m ? m[1] : null;
};

// teeth of one range, in arch order (right back tooth ... middle ... left back tooth)
const rangeOrder = (jaw, range) => {
  const n = RANGE_COUNT[range];
  return [...SIDES[jaw].right.slice(0, n)].reverse().concat(SIDES[jaw].left.slice(0, n));
};

// vertex positions of the biggest connected piece of a crown (loose bits would make it look wider), as in bolton.js.
// Kept per geometry, so a Compass drag does not redo it.
const pieceCache = new WeakMap();
function mainPiece(geo) {
  if (pieceCache.has(geo)) return pieceCache.get(geo);
  const pos = geo.attributes.position.array;
  const n = pos.length / 3;
  const idx = geo.index ? geo.index.array : null;
  let out = pos;
  if (idx) {
    const parent = new Int32Array(n);
    for (let i = 0; i < n; i++) parent[i] = i;
    const find = (x) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    for (let t = 0; t < idx.length; t += 3) {
      for (const k of [1, 2]) {
        const a = find(idx[t]), b = find(idx[t + k]);
        if (a !== b) parent[b] = a;
      }
    }
    const count = new Map();
    let best = -1, bestCount = 0;
    for (let i = 0; i < n; i++) {
      const r = find(i);
      const c = (count.get(r) || 0) + 1;
      count.set(r, c);
      if (c > bestCount) { bestCount = c; best = r; }
    }
    if (count.size > 1) {
      out = new Float32Array(bestCount * 3);
      let k = 0;
      for (let i = 0; i < n; i++) {
        if (find(i) !== best) continue;
        out[k++] = pos[3 * i];
        out[k++] = pos[3 * i + 1];
        out[k++] = pos[3 * i + 2];
      }
    }
  }
  pieceCache.set(geo, out);
  return out;
}

// the points of a tooth where it is now (the Compass move applied, if any)
function placed(pos, m) {
  if (!m) return pos;
  const out = new Float32Array(pos.length);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) {
    v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(m);
    out[i] = v.x;
    out[i + 1] = v.y;
    out[i + 2] = v.z;
  }
  return out;
}

function centerOf(pos) {
  const c = new THREE.Vector3();
  const n = pos.length / 3;
  for (let i = 0; i < pos.length; i += 3) c.set(c.x + pos[i], c.y + pos[i + 1], c.z + pos[i + 2]);
  return n ? c.divideScalar(n) : c;
}

// one jaw: every tooth's width and its two contact points (3D), in arch order
function measureTeeth(jaw, list, up, edits) {
  const teeth = [];
  for (const id of ALL_ORDER[jaw]) {
    const p = list.find((x) => toothId(x.name) === id && x.geo && x.geo.attributes && x.geo.attributes.position);
    if (!p) continue;
    const pos = placed(mainPiece(p.geo), edits[id] || p.matrix || null);
    teeth.push({ id, pos, center: centerOf(pos) });
  }
  const flat = (v) => v.clone().addScaledVector(up, -v.dot(up));
  const out = {};
  teeth.forEach((t, i) => {
    const prev = teeth[Math.max(0, i - 1)].center;
    const next = teeth[Math.min(teeth.length - 1, i + 1)].center;
    let dir = flat(next.clone().sub(prev));
    if (dir.lengthSq() < 1e-6) dir = flat(new THREE.Vector3(1, 0, 0));
    dir.normalize();
    const side = new THREE.Vector3().crossVectors(up, dir).normalize();

    const pos = t.pos;
    const n = pos.length / 3;
    const u = new Float32Array(n), w = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const x = pos[3 * k], y = pos[3 * k + 1], z = pos[3 * k + 2];
      u[k] = x * dir.x + y * dir.y + z * dir.z;
      w[k] = x * side.x + y * side.y + z * side.z;
    }
    // shortest end-to-end length within SEARCH_DEG of the arch direction = the tooth's own width
    let best = { width: Infinity, iMin: 0, iMax: 0 };
    for (let deg = -SEARCH_DEG; deg <= SEARCH_DEG; deg += 1) {
      const ca = Math.cos((deg * Math.PI) / 180), sa = Math.sin((deg * Math.PI) / 180);
      let min = Infinity, max = -Infinity, iMin = 0, iMax = 0;
      for (let k = 0; k < n; k++) {
        const s = u[k] * ca + w[k] * sa;
        if (s < min) { min = s; iMin = k; }
        if (s > max) { max = s; iMax = k; }
      }
      if (max - min < best.width) best = { width: max - min, iMin, iMax };
    }
    const pt = (k) => new THREE.Vector3(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]);
    // a = end point (contact side) toward the tooth before (right side of the arch), b = toward the tooth after
    out[t.id] = { id: t.id, width: best.width, a: pt(best.iMin), b: pt(best.iMax), center: t.center };
  });
  return out;
}

// ---- smooth arch curve: cubic Bezier with fixed ends, fitted to the contact points (least squares) ----
const bez = (P, t) => {
  const s = 1 - t;
  return P[0].clone().multiplyScalar(s * s * s)
    .addScaledVector(P[1], 3 * s * s * t)
    .addScaledVector(P[2], 3 * s * t * t)
    .addScaledVector(P[3], t * t * t);
};

function fitBezier(pts) {
  const p0 = pts[0], p3 = pts[pts.length - 1];
  // start: chord-length parameters
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + pts[i].distanceTo(pts[i - 1]));
  let ts = d.map((x) => x / (d[d.length - 1] || 1));
  let P = [p0, p0.clone().lerp(p3, 1 / 3), p0.clone().lerp(p3, 2 / 3), p3];
  for (let iter = 0; iter < 8; iter++) {
    // solve the 2x2 system for the two middle control points
    let a11 = 0, a12 = 0, a22 = 0;
    const r1 = new THREE.Vector3(), r2 = new THREE.Vector3();
    pts.forEach((q, i) => {
      const t = ts[i], s = 1 - t;
      const b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t;
      const rest = q.clone().addScaledVector(p0, -b0).addScaledVector(p3, -b3);
      a11 += b1 * b1; a12 += b1 * b2; a22 += b2 * b2;
      r1.addScaledVector(rest, b1);
      r2.addScaledVector(rest, b2);
    });
    const det = a11 * a22 - a12 * a12;
    if (Math.abs(det) < 1e-9) break;
    const c1 = r1.clone().multiplyScalar(a22).addScaledVector(r2, -a12).divideScalar(det);
    const c2 = r2.clone().multiplyScalar(a11).addScaledVector(r1, -a12).divideScalar(det);
    P = [p0, c1, c2, p3];
    // move every parameter to the nearest point of the new curve (keeps the order)
    const samples = [];
    for (let k = 0; k <= 200; k++) samples.push(bez(P, k / 200));
    ts = pts.map((q, i) => {
      if (i === 0) return 0;
      if (i === pts.length - 1) return 1;
      let bi = 0, bd = Infinity;
      samples.forEach((s, k) => {
        const dd = s.distanceToSquared(q);
        if (dd < bd) { bd = dd; bi = k; }
      });
      return bi / 200;
    });
  }
  return P;
}

// one jaw, one range: { current, required, crowding, conclusion, overlay } or nulls when an end tooth is missing
function analyseRange(jaw, teeth, range, up) {
  const order = rangeOrder(jaw, range);
  const present = order.filter((id) => teeth[id]);
  const missing = order.filter((id) => !teeth[id]);
  // both end teeth are needed to know where the arch starts and ends
  if (!teeth[order[0]] || !teeth[order[order.length - 1]] || present.length < 2) {
    return { current: null, required: null, crowding: null, conclusion: "--", overlay: null, missing };
  }
  const list = present.map((id) => teeth[id]);
  const required = list.reduce((s, t) => s + t.width, 0);

  // contact points along the row: back side of the first tooth, half way between the facing ends of two
  // neighbours (a gap between them is then part of the curve), back side of the last
  const contacts = [list[0].a.clone()];
  for (let i = 0; i < list.length - 1; i++) contacts.push(list[i].b.clone().add(list[i + 1].a).multiplyScalar(0.5));
  contacts.push(list[list.length - 1].b.clone());

  const P = fitBezier(contacts);
  const flat = (v) => v.clone().addScaledVector(up, -v.dot(up));
  const STEPS = 400;
  const samples = [];
  const dist = [0];
  for (let k = 0; k <= STEPS; k++) {
    samples.push(bez(P, k / STEPS));
    // measured flat (seen from the biting side), like the widths
    if (k) dist.push(dist[k - 1] + flat(samples[k]).distanceTo(flat(samples[k - 1])));
  }
  const current = dist[STEPS];
  const crowding = required - current;

  // drawing: the curve, 4 dots (ends + 2 inside, like the reference), the total in the middle,
  // a small mark at every contact point and every tooth's width on the tooth
  const lift = (v, mm = CURVE_LIFT_MM) => v.clone().addScaledVector(up, mm);
  // the curve point nearest to q (for the marks and the labels, so they sit on the curve)
  const nearest = (q) => {
    let bi = 0, bd = Infinity;
    samples.forEach((s, k) => {
      const d = flat(s).distanceToSquared(flat(q));
      if (d < bd) { bd = d; bi = k; }
    });
    return bi;
  };
  const contactAt = contacts.map(nearest);
  // flat direction out of the mouth at curve point k (at right angles to the curve, away from the arch middle)
  const middle = contacts.reduce((m, c) => m.add(flat(c)), new THREE.Vector3()).divideScalar(contacts.length);
  const outward = (k) => {
    const tan = flat(samples[Math.min(STEPS, k + 1)].clone().sub(samples[Math.max(0, k - 1)])).normalize();
    const out = new THREE.Vector3().crossVectors(up, tan).normalize();
    if (out.dot(flat(samples[k]).sub(middle)) < 0) out.negate();
    return out;
  };
  const halfwayIndex = (k1, k2) => {
    const target = (dist[k1] + dist[k2]) / 2;
    let k = Math.min(k1, k2);
    while (k < STEPS && dist[k] < target) k++;
    return k;
  };
  const kMid = halfwayIndex(0, STEPS);
  const overlay = {
    curve: samples.map((q) => lift(q)),
    dots: [0, 1 / 3, 2 / 3, 1].map((t) => lift(bez(P, t))),
    // the total sits just outside the curve (toward the lips), the widths just inside it (on the teeth)
    total: { value: current, position: lift(samples[kMid]).addScaledVector(outward(kMid), TOTAL_OUT_MM) },
    ticks: contactAt.map((k) => [lift(samples[k], CURVE_LIFT_MM - 1.2), lift(samples[k], CURVE_LIFT_MM + 1.2)]),
    labels: list.map((t, i) => {
      const k = halfwayIndex(contactAt[i], contactAt[i + 1]);
      return { id: t.id, width: t.width, position: lift(samples[k], LABEL_LIFT_MM).addScaledVector(outward(k), -LABEL_IN_MM) };
    }),
  };
  return { current, required, crowding, conclusion: crowdingConclusion(crowding), overlay, missing };
}

// parts: { upper: [teeth], lower: [teeth] } (gum left out), edits: { "11": Matrix4 } Compass moves (optional)
// returns { upper: { "3-3": {...}, "5-5": {...}, "6-6": {...} }, lower: { ... } }
export function computeCrowding(parts, edits = {}) {
  const upperList = parts.upper || [];
  const lowerList = parts.lower || [];
  // the upper crowns point toward the lower crowns (Z is up, so normally down), as in bolton.js
  let upperUp = new THREE.Vector3(0, 0, -1);
  if (upperList.length && lowerList.length) {
    const avg = (list) =>
      list.reduce((c, p) => c.add(centerOf(mainPiece(p.geo))), new THREE.Vector3()).divideScalar(list.length);
    const dz = avg(lowerList).sub(avg(upperList));
    if (Math.abs(dz.z) > 1) upperUp = new THREE.Vector3(0, 0, Math.sign(dz.z));
  }
  const ups = { upper: upperUp, lower: upperUp.clone().negate() };
  const result = {};
  for (const jaw of ["upper", "lower"]) {
    const list = jaw === "upper" ? upperList : lowerList;
    const teeth = measureTeeth(jaw, list, ups[jaw], edits);
    result[jaw] = {};
    for (const r of CROWDING_RANGES) result[jaw][r] = analyseRange(jaw, teeth, r, ups[jaw]);
  }
  return result;
}
