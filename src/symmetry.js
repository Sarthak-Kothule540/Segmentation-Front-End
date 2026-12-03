// ---------------- Symmetry analysis: are the left and right teeth mirror images of each other? ----------------
//
// Simple idea: in a nice arch, every tooth on the patient's left has a "twin" on the right (31 and 41, 32 and 42, ...).
// The twins should sit at the same distance from the middle of the arch, at the same front-back spot, and at the
// same height. This file measures how far off each twin pair is, in three directions (like the reference app):
//
//   Coronal direction  (side to side, as if you look at the patient's face)
//       For each tooth: how far is it from the middle line of the arch (mm)? Two numbers per pair, left and right.
//       Equal numbers = the pair is symmetric; for example 7.8 / 8.2 means the right tooth is 0.4 mm further out.
//   Sagittal direction (front to back, as if you look at the patient from the side)
//       One number per pair: how much further forward the left tooth is than the right tooth (mm).
//       0 = side by side. Positive = the left tooth is further forward, negative = the right tooth is.
//   Vertical direction (up and down)
//       One number per pair: how much higher (closer to the bite) the left tooth's tip is than the right one (mm).
//       0 = same height. Positive = the left tooth reaches higher, negative = the right tooth does.
//
// The middle line (midline) of the arch: the line that runs front to back between the two halves of the arch.
// It is found from the teeth themselves: it goes through the average middle point of all the twin pairs, and runs
// at right angles to the average "right tooth -> left tooth" direction. So it is the best mirror line for this arch.
//
// Each tooth is represented by one point: the centre of its crown seen from straight above (the middle of its outline),
// on the chewing surface right there (a fixed spot on the tooth, marked with a dot on the model).
// The Vertical numbers use the height of its highest tip (cusp tip / biting edge).
// Side names are the patient's: Left = 2x (upper) and 3x (lower) teeth, Right = 1x (upper) and 4x (lower).
// The Compass moves on Final Position are used (edits), so the numbers change live while a tooth is dragged.

import * as THREE from "three";

// twin pairs, front to back: 1 = central incisors ... 7 = second molars
const PAIRS = {
  lower: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, left: `3${n}`, right: `4${n}` })),
  upper: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, left: `2${n}`, right: `1${n}` })),
};
export const PAIR_NAMES = {
  1: "Central incisors",
  2: "Lateral incisors",
  3: "Canines",
  4: "1st premolars",
  5: "2nd premolars",
  6: "1st molars",
  7: "2nd molars",
};

const LIFT_MM = 0.1; // lines are drawn this little bit above the crown surface (so they sit on the tooth)
const TICK_MM = 0.6; // half length of the small marks at the line ends and at the midline
const LABEL_BACK_MM = 1.1; // labels sit this far behind (toward the back teeth) their line, so they do not cover it

const toothId = (name) => {
  const m = String(name || "").match(/(?:^|[^0-9])([1-4][1-8])(?:[^0-9]|$)/);
  return m ? m[1] : null;
};

// triangles (9 numbers each) of the biggest connected piece of a crown (loose bits are ignored), kept per geometry
const pieceCache = new WeakMap();
function mainPiece(geo) {
  if (pieceCache.has(geo)) return pieceCache.get(geo);
  const pos = geo.attributes.position.array;
  const n = pos.length / 3;
  const idx = geo.index ? geo.index.array : null;
  let out;
  if (!idx) {
    out = pos; // already a list of triangles
  } else {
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
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) if (find(idx[t]) === best) keep.push(t);
    out = new Float32Array(keep.length * 9);
    let k = 0;
    for (const t of keep) {
      for (let j = 0; j < 3; j++) {
        const v = idx[t + j];
        out[k++] = pos[3 * v];
        out[k++] = pos[3 * v + 1];
        out[k++] = pos[3 * v + 2];
      }
    }
  }
  pieceCache.set(geo, out);
  return out;
}

// middle of the open edge of a crown (where it was cut from the gum), in the crown's own coordinates, or null when
// the crown is closed. The biting side is the side away from this edge, whichever way the scan is turned.
const rimCache = new WeakMap();
function rimCentre(geo) {
  if (rimCache.has(geo)) return rimCache.get(geo);
  const tris = mainPiece(geo);
  const key = (i) => `${Math.round(tris[i] * 1e4)},${Math.round(tris[i + 1] * 1e4)},${Math.round(tris[i + 2] * 1e4)}`;
  const edges = new Map();
  for (let t = 0; t < tris.length; t += 9) {
    const k = [key(t), key(t + 3), key(t + 6)];
    for (let j = 0; j < 3; j++) {
      const a = k[j], b = k[(j + 1) % 3];
      const e = a < b ? a + "|" + b : b + "|" + a;
      const c = edges.get(e);
      if (c) c.n++;
      else edges.set(e, { n: 1, i: t + 3 * j });
    }
  }
  const c = new THREE.Vector3();
  let n = 0;
  for (const e of edges.values()) {
    if (e.n !== 1) continue;
    c.x += tris[e.i]; c.y += tris[e.i + 1]; c.z += tris[e.i + 2];
    n++;
  }
  const out = n >= 6 ? c.divideScalar(n) : null;
  rimCache.set(geo, out);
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

function topOf(pos, up) {
  let best = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const h = pos[i] * up.x + pos[i + 1] * up.y + pos[i + 2] * up.z;
    if (h > best) best = h;
  }
  return best;
}

// the centre of the crown as you see it from straight above (the middle of its outline), and the spot on the
// crown surface right there (so the line end sits exactly on the tooth and stays on it when the model is turned)
function centreFromAbove(tris, up) {
  const e1 = Math.abs(up.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  e1.addScaledVector(up, -e1.dot(up)).normalize();
  const e2 = new THREE.Vector3().crossVectors(up, e1);
  const A = [], B = [], H = [];
  for (let i = 0; i < tris.length; i += 3) {
    const x = tris[i], y = tris[i + 1], z = tris[i + 2];
    A.push(x * e1.x + y * e1.y + z * e1.z);
    B.push(x * e2.x + y * e2.y + z * e2.z);
    H.push(x * up.x + y * up.y + z * up.z);
  }
  // 1. middle of the outline: area-weighted centre of the triangles that face up, flattened (= the shadow seen from above)
  // (the sign of a triangle's flat area says if it faces up or down; the biting side is by far the bigger one, so the
  // side with more area is used, whichever way round the file stores its triangles)
  const sum = [{ s: 0, a: 0, b: 0 }, { s: 0, a: 0, b: 0 }];
  for (let t = 0; t < A.length; t += 3) {
    const area = 0.5 * ((A[t + 1] - A[t]) * (B[t + 2] - B[t]) - (A[t + 2] - A[t]) * (B[t + 1] - B[t]));
    const g = sum[area > 0 ? 0 : 1], face = Math.abs(area);
    g.s += face;
    g.a += face * (A[t] + A[t + 1] + A[t + 2]) / 3;
    g.b += face * (B[t] + B[t + 1] + B[t + 2]) / 3;
  }
  const upSign = sum[0].s >= sum[1].s ? 1 : -1;
  const g = upSign > 0 ? sum[0] : sum[1];
  if (!g.s) return null;
  const a0 = g.a / g.s, b0 = g.b / g.s;
  // 2. the highest crown surface right at that spot (a straight-down look from above)
  let h = -Infinity;
  for (let t = 0; t < A.length; t += 3) {
    const ax = A[t], ay = B[t], bx = A[t + 1], by = B[t + 1], cx = A[t + 2], cy = B[t + 2];
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-12) continue;
    const w1 = ((by - cy) * (a0 - cx) + (cx - bx) * (b0 - cy)) / d;
    const w2 = ((cy - ay) * (a0 - cx) + (ax - cx) * (b0 - cy)) / d;
    const w3 = 1 - w1 - w2;
    if (w1 < -1e-6 || w2 < -1e-6 || w3 < -1e-6) continue;
    const ht = w1 * H[t] + w2 * H[t + 1] + w3 * H[t + 2];
    if (ht > h) h = ht;
  }
  // 3. the middle height of the crown (area-weighted average height of its whole surface)
  let ms = 0, mh = 0;
  for (let t = 0; t < A.length; t += 3) {
    const ux = A[t + 1] - A[t], uy = B[t + 1] - B[t], uz = H[t + 1] - H[t];
    const vx = A[t + 2] - A[t], vy = B[t + 2] - B[t], vz = H[t + 2] - H[t];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const full = Math.sqrt(cx * cx + cy * cy + cz * cz);
    ms += full;
    mh += full * (H[t] + H[t + 1] + H[t + 2]) / 3;
  }
  const flatCentre = e1.clone().multiplyScalar(a0).addScaledVector(e2, b0);
  return { flat: flatCentre, surface: Number.isFinite(h) ? h : null, middle: ms ? mh / ms : null };
}

// one jaw: { pairs: [...], midline } (pairs with a missing tooth have null numbers and no overlay)
function analyseJaw(pairs, teeth, up) {
  const flat = (v) => v.clone().addScaledVector(up, -v.dot(up));

  // the point of each tooth: the centre of the crown seen from straight above, on the crown surface;
  // top = height of its highest tip (used for the Vertical numbers)
  const point = {};
  for (const t of Object.values(teeth)) {
    const top = topOf(t.pos, up);
    // the middle of the tooth seen from straight above, on the chewing surface right there
    const c = centreFromAbove(t.pos, up);
    let p3;
    // height: on the chewing surface itself, so the point is a fixed spot on the tooth (marked with a dot) that turns
    // with the tooth when the model is rotated
    if (c && c.surface != null) p3 = c.flat.clone().addScaledVector(up, c.surface);
    else p3 = flat(t.center).addScaledVector(up, top);
    // the tooth's inner centre (middle height): the 3D view puts the line end where your line of sight through this
    // inner centre meets the tooth surface, so the end always shows at the tooth's centre and touches the tooth
    const mid = c && c.middle != null ? c.flat.clone().addScaledVector(up, c.middle) : p3.clone();
    point[t.id] = { flat: flat(p3), top, p: p3, mid, tris: t.pos };
  }

  const full = pairs.filter((pr) => point[pr.left] && point[pr.right]);
  if (!full.length) {
    return { pairs: pairs.map((pr) => ({ ...pr, missing: [pr.left, pr.right].filter((id) => !point[id]) })), midline: null };
  }

  // midline: through the average middle of the pairs, at right angles to the average right->left direction
  const side = new THREE.Vector3(); // points to the patient's left
  const origin = new THREE.Vector3();
  for (const pr of full) {
    side.add(point[pr.left].flat.clone().sub(point[pr.right].flat).normalize());
    origin.add(point[pr.left].flat.clone().add(point[pr.right].flat).multiplyScalar(0.5));
  }
  side.normalize();
  origin.divideScalar(full.length);
  // forward = toward the front teeth (lower pair numbers sit in front of higher ones)
  const forward = new THREE.Vector3().crossVectors(up, side).normalize();
  // (uses every tooth found, even one without its twin: the average of the most-front kind vs the most-back kind)
  const ns = Object.keys(point).map((id) => Number(id[1]));
  const avgOfKind = (n) => {
    const list = Object.keys(point).filter((id) => Number(id[1]) === n).map((id) => point[id].flat);
    return list.reduce((c, v) => c.add(v), new THREE.Vector3()).divideScalar(list.length);
  };
  const nFront = Math.min(...ns), nBack = Math.max(...ns);
  if (nFront !== nBack && avgOfKind(nFront).sub(avgOfKind(nBack)).dot(forward) < 0) forward.negate();

  const lift = (v) => v.clone().addScaledVector(up, LIFT_MM);
  const tick = (c, dir) => [lift(c.clone().addScaledVector(dir, -TICK_MM)), lift(c.clone().addScaledVector(dir, TICK_MM))];
  const foot = (P) => P.clone().addScaledVector(side, -P.clone().sub(origin).dot(side)); // the spot on the midline next to P

  const out = pairs.map((pr) => {
    const L = point[pr.left], R = point[pr.right];
    if (!L || !R) return { ...pr, leftDist: null, rightDist: null, sagittal: null, vertical: null, overlay: null, missing: [pr.left, pr.right].filter((id) => !point[id]) };

    const leftDist = L.flat.clone().sub(origin).dot(side); // positive when the left tooth is on the left (normal)
    const rightDist = -R.flat.clone().sub(origin).dot(side);
    const sagittal = L.flat.clone().sub(R.flat).dot(forward);
    const vertical = L.top - R.top;

    // drawing
    const footL = foot(L.p), footR = foot(R.p); // midline spots at each tooth's height and front-back place
    const centre = footL.clone().add(footR).multiplyScalar(0.5);
    // labels go behind the line (toward the back teeth); for the front incisors they go in front, where there is room
    const back = pr.n === 1 ? forward.clone() : forward.clone().negate();
    // one straight line from tooth to tooth; the small mark shows where it crosses the midline
    const dl = L.p.clone().sub(origin).dot(side), dr = R.p.clone().sub(origin).dot(side);
    const k = dl - dr !== 0 ? dl / (dl - dr) : 0.5; // how far along the line (0 = left tooth, 1 = right tooth)
    const cross = L.p.clone().lerp(R.p, k);
    const coronal = {
      lines: [
        [lift(L.p), lift(R.p)],
        tick(L.p, forward),
        tick(R.p, forward),
        tick(cross, forward),
      ],
      ends: [lift(L.p), lift(R.p)],
      labels: [
        { position: lift(L.p.clone().lerp(cross, 0.5).addScaledVector(back, LABEL_BACK_MM)), value: leftDist },
        { position: lift(R.p.clone().lerp(cross, 0.5).addScaledVector(back, LABEL_BACK_MM)), value: rightDist },
      ],
    };
    const single = (value) => ({
      lines: [[lift(L.p), lift(R.p)], tick(L.p, forward), tick(R.p, forward), tick(centre, forward)],
      ends: [lift(L.p), lift(R.p)],
      labels: [{ position: lift(centre.clone().addScaledVector(back, LABEL_BACK_MM)), value }],
    });
    // for the 3D view: lets it place the line ends on the tooth surface facing the camera (see Viewer SymmetryOverlay)
    const live = { left: { centre: L.mid, tris: L.tris }, right: { centre: R.mid, tris: R.tris }, origin, side, lift: LIFT_MM };
    coronal.live = live;
    const sag = single(sagittal), vert = single(vertical);
    sag.live = live;
    vert.live = live;
    return {
      ...pr,
      leftDist,
      rightDist,
      sagittal,
      vertical,
      overlay: { coronal, sagittal: sag, vertical: vert },
      missing: [],
    };
  });
  return { pairs: out, midline: { origin, forward, side } };
}

// parts: { upper: [teeth], lower: [teeth] } (gum left out), edits: { "33": Matrix4 } Compass moves (optional)
// returns { lower: { pairs, midline }, upper: { pairs, midline } }
//   pairs[i] = { n, left, right, leftDist, rightDist, sagittal, vertical, overlay: { coronal, sagittal, vertical }, missing }
export function computeSymmetry(parts, edits = {}) {
  const upperList = parts.upper || [];
  const lowerList = parts.lower || [];
  // which way the crowns point (Z is up, so the lower crowns normally point +Z): first guess from where the two jaws are
  let lowerUp = new THREE.Vector3(0, 0, 1);
  if (upperList.length && lowerList.length) {
    const avg = (list) =>
      list.reduce((c, p) => c.add(centerOf(mainPiece(p.geo))), new THREE.Vector3()).divideScalar(list.length);
    const dz = avg(upperList).sub(avg(lowerList));
    if (Math.abs(dz.z) > 1) lowerUp = new THREE.Vector3(0, 0, Math.sign(dz.z));
  }
  const ups = { lower: lowerUp, upper: lowerUp.clone().negate() };
  // then check it on the crowns themselves: the biting side is away from the open gum edge of each crown.
  // (If "up" were the wrong way, the line ends would sit at the bottom of the crowns and slide when the model is turned.)
  for (const jaw of ["lower", "upper"]) {
    const list = jaw === "upper" ? upperList : lowerList;
    let vote = 0;
    for (const p of list) {
      if (!p.geo || !p.geo.attributes || !p.geo.attributes.position) continue;
      const rim = rimCentre(p.geo);
      if (!rim) continue;
      const m = edits[toothId(p.name)] || p.matrix || null;
      const c = centerOf(mainPiece(p.geo));
      const r = rim.clone();
      if (m) { c.applyMatrix4(m); r.applyMatrix4(m); }
      const d = c.sub(r).z;
      if (Math.abs(d) > 0.3) vote += Math.sign(d);
    }
    if (vote !== 0) ups[jaw] = new THREE.Vector3(0, 0, Math.sign(vote));
  }

  const result = {};
  for (const jaw of ["lower", "upper"]) {
    const list = jaw === "upper" ? upperList : lowerList;
    const teeth = {};
    for (const p of list) {
      const id = toothId(p.name);
      if (!id || teeth[id] || !p.geo || !p.geo.attributes || !p.geo.attributes.position) continue;
      const m = edits[id] || p.matrix || null;
      const pos = placed(mainPiece(p.geo), m);
      teeth[id] = { id, pos, center: centerOf(pos) };
    }
    result[jaw] = analyseJaw(PAIRS[jaw], teeth, ups[jaw]);
  }
  return result;
}
