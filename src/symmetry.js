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
// Each tooth is represented by one point: the centre of its crown seen from above (flat position), and the height of
// its highest tip (cusp tip / biting edge).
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

const LIFT_MM = 0.4; // lines are drawn this little bit above the tooth tips
const TICK_MM = 0.6; // half length of the small marks at the line ends and at the midline
const LABEL_BACK_MM = 1.1; // labels sit this far behind (toward the back teeth) their line, so they do not cover it

const toothId = (name) => {
  const m = String(name || "").match(/(?:^|[^0-9])([1-4][1-8])(?:[^0-9]|$)/);
  return m ? m[1] : null;
};

// vertex positions of the biggest connected piece of a crown (loose bits are ignored), kept per geometry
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

function topOf(pos, up) {
  let best = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const h = pos[i] * up.x + pos[i + 1] * up.y + pos[i + 2] * up.z;
    if (h > best) best = h;
  }
  return best;
}

// one jaw: { pairs: [...], midline } (pairs with a missing tooth have null numbers and no overlay)
function analyseJaw(pairs, teeth, up) {
  const flat = (v) => v.clone().addScaledVector(up, -v.dot(up));

  // the point of each tooth: crown centre seen from above, at the height of its highest tip
  const point = {};
  for (const t of Object.values(teeth)) {
    const top = topOf(t.pos, up);
    point[t.id] = { flat: flat(t.center), top, p: flat(t.center).addScaledVector(up, top) };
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
    const coronal = {
      lines: [
        [lift(L.p), lift(footL)],
        [lift(footR), lift(R.p)],
        tick(L.p, forward),
        tick(R.p, forward),
        // the midline mark joins the two halves (they can sit at different heights / front-back places)
        [lift(footL.clone().addScaledVector(forward, TICK_MM)), lift(footL), lift(footR), lift(footR.clone().addScaledVector(forward, -TICK_MM))],
      ],
      labels: [
        { position: lift(L.p.clone().add(footL).multiplyScalar(0.5).addScaledVector(back, LABEL_BACK_MM)), value: leftDist },
        { position: lift(R.p.clone().add(footR).multiplyScalar(0.5).addScaledVector(back, LABEL_BACK_MM)), value: rightDist },
      ],
    };
    const single = (value) => ({
      lines: [[lift(L.p), lift(R.p)], tick(L.p, forward), tick(R.p, forward), tick(centre, forward)],
      labels: [{ position: lift(centre.clone().addScaledVector(back, LABEL_BACK_MM)), value }],
    });
    return {
      ...pr,
      leftDist,
      rightDist,
      sagittal,
      vertical,
      overlay: { coronal, sagittal: single(sagittal), vertical: single(vertical) },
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
  // which way the crowns point (Z is up, so the lower crowns normally point +Z), as in speeCurve.js
  let lowerUp = new THREE.Vector3(0, 0, 1);
  if (upperList.length && lowerList.length) {
    const avg = (list) =>
      list.reduce((c, p) => c.add(centerOf(mainPiece(p.geo))), new THREE.Vector3()).divideScalar(list.length);
    const dz = avg(upperList).sub(avg(lowerList));
    if (Math.abs(dz.z) > 1) lowerUp = new THREE.Vector3(0, 0, Math.sign(dz.z));
  }
  const ups = { lower: lowerUp, upper: lowerUp.clone().negate() };

  const result = {};
  for (const jaw of ["lower", "upper"]) {
    const list = jaw === "upper" ? upperList : lowerList;
    const teeth = {};
    for (const p of list) {
      const id = toothId(p.name);
      if (!id || teeth[id] || !p.geo || !p.geo.attributes || !p.geo.attributes.position) continue;
      const pos = placed(mainPiece(p.geo), edits[id] || p.matrix || null);
      teeth[id] = { id, pos, center: centerOf(pos) };
    }
    result[jaw] = analyseJaw(PAIRS[jaw], teeth, ups[jaw]);
  }
  return result;
}
