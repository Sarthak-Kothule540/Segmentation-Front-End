// ---------------- Overbite / Overjet: how the upper front teeth cover the lower front teeth ----------------
//
// Overbite (OB) = up-down overlap. How far the biting edge of an upper front tooth comes down
//                 past the biting edge of the lower front tooth under it (Z is up).
//                 positive = upper edge is lower than the lower edge (normal, they overlap)
//                 negative = there is a gap up-down between them (open bite)
// Overjet (OJ)  = front-back gap. How far the biting edge of an upper front tooth sits in front of
//                 the front face of the lower front tooth, measured flat (parallel to the bite plane).
//                 positive = upper tooth in front (normal), negative = lower tooth in front (reverse bite)
//
// Pairs (upper tooth -> the lower tooth it bites over): 12-42, 11-41, 21-31, 22-32.
// Every number is in mm. A pair with a missing tooth gives null ("--" in the table).
//
// How it is measured on a mesh (no tooth axes are stored, so we read the shape itself):
//   forward  = flat direction from the middle of the arch to the upper tooth (out of the mouth at that tooth)
//   side     = flat direction across it (along the arch)
//   Only the middle part of each tooth (BAND_MM either side of its centre, along "side") is used,
//   so a slanted corner of the edge does not decide the number.
//   upper edge height = lowest point of that middle part; lower edge height = highest point of it.
//   OB = lower edge height - upper edge height.
//   upper edge front  = most forward point near the upper edge height.
//   lower face front  = most forward point of the lower tooth at the height where the upper edge sits
//                       (if the teeth do not overlap, at the lower edge itself).
//   OJ = upper edge front - lower face front (along "forward").

import * as THREE from "three";

export const OBOJ_TEETH = ["12", "11", "21", "22"];
const PAIRS = { 12: "42", 11: "41", 21: "31", 22: "32" };
const BAND_MM = 1.5; // half width of the middle part of a tooth that is used
const HEIGHT_STEPS = [0.3, 0.6, 1.0, 1.5]; // height windows tried, smallest first (coarse meshes need bigger)

// tooth number from a file name: "11_final.stl" -> "11", "Tooth_21.stl" -> "21"
const idOf = (name) => {
  const m = String(name || "").match(/(?:^|[^0-9])([1-4][1-8])(?:[^0-9]|$)/);
  return m ? m[1] : null;
};

// all points of a tooth where it is now (its own matrix, e.g. a Compass move, applied)
function pointsOf(part, edit) {
  const pos = part.geo.attributes.position;
  const m = edit || part.matrix || null;
  const out = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (m) v.applyMatrix4(m);
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  return out;
}

function centerOf(pts) {
  const c = new THREE.Vector3();
  const n = pts.length / 3;
  for (let i = 0; i < pts.length; i += 3) c.set(c.x + pts[i], c.y + pts[i + 1], c.z + pts[i + 2]);
  return c.divideScalar(n || 1);
}

// indices of the points in the middle part of a tooth (within BAND_MM of its centre along "side")
function middleBand(pts, center, side) {
  const idx = [];
  for (let band = BAND_MM; band <= BAND_MM * 4 && idx.length < 10; band *= 2) {
    idx.length = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const s = (pts[i] - center.x) * side.x + (pts[i + 1] - center.y) * side.y;
      if (Math.abs(s) <= band) idx.push(i);
    }
  }
  return idx;
}

// the most forward value of the points in "idx" whose height is near h (window grows if none are found)
function frontAt(pts, idx, h, origin, fwd) {
  for (const win of HEIGHT_STEPS) {
    let best = -Infinity;
    for (const i of idx) {
      if (Math.abs(pts[i + 2] - h) > win) continue;
      const f = (pts[i] - origin.x) * fwd.x + (pts[i + 1] - origin.y) * fwd.y;
      if (f > best) best = f;
    }
    if (best > -Infinity) return best;
  }
  return null;
}

// one pair: overbite and overjet in mm (or nulls)
function measurePair(up, low, archCenter) {
  const fwd = new THREE.Vector2(up.center.x - archCenter.x, up.center.y - archCenter.y);
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 1);
  fwd.normalize();
  const side = new THREE.Vector2(-fwd.y, fwd.x);

  const upIdx = middleBand(up.pts, up.center, side);
  const lowIdx = middleBand(low.pts, low.center, side);
  if (!upIdx.length || !lowIdx.length) return { ob: null, oj: null };

  let upEdge = Infinity; // biting edge of the upper tooth = its lowest point
  for (const i of upIdx) upEdge = Math.min(upEdge, up.pts[i + 2]);
  let lowEdge = -Infinity; // biting edge of the lower tooth = its highest point
  for (const i of lowIdx) lowEdge = Math.max(lowEdge, low.pts[i + 2]);

  const ob = lowEdge - upEdge;

  const origin = archCenter;
  const upFront = frontAt(up.pts, upIdx, upEdge, origin, fwd);
  const lowFront = frontAt(low.pts, lowIdx, ob > 0 ? upEdge : lowEdge, origin, fwd);
  const oj = upFront != null && lowFront != null ? upFront - lowFront : null;

  return { ob, oj };
}

const average = (vals) => {
  const ok = vals.filter((v) => v != null && Number.isFinite(v));
  return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
};

// parts: { upper: [teeth], lower: [teeth] } (gum left out), edits: { "11": Matrix4 } Compass moves (optional)
// returns { overbite: { 12, 11, 21, 22, average }, overjet: { ... } }, values in mm or null
export function computeObOj(parts, edits = {}) {
  const teeth = {};
  for (const jaw of ["upper", "lower"]) {
    for (const p of parts[jaw] || []) {
      const id = idOf(p.name);
      if (!id || !p.geo || !p.geo.attributes || !p.geo.attributes.position) continue;
      const pts = pointsOf(p, edits[id]);
      teeth[id] = { id, pts, center: centerOf(pts) };
    }
  }

  // middle of the arch (flat): average of all tooth centres of both jaws
  const all = Object.values(teeth);
  const archCenter = new THREE.Vector2();
  all.forEach((t) => archCenter.add(new THREE.Vector2(t.center.x, t.center.y)));
  if (all.length) archCenter.divideScalar(all.length);

  const overbite = {};
  const overjet = {};
  for (const id of OBOJ_TEETH) {
    const up = teeth[id];
    const low = teeth[PAIRS[id]];
    const r = up && low ? measurePair(up, low, archCenter) : { ob: null, oj: null };
    overbite[id] = r.ob;
    overjet[id] = r.oj;
  }
  overbite.average = average(OBOJ_TEETH.map((id) => overbite[id]));
  overjet.average = average(OBOJ_TEETH.map((id) => overjet[id]));
  return { overbite, overjet };
}

// the Reference box: overjet classes (same text as the reference app)
export const OVERJET_CLASSES = [
  { name: "Class I Deep Overjet", range: "3mm<Overjet≤5mm" },
  { name: "Class II Deep Overjet", range: "5mm<Overjet≤8mm" },
  { name: "Class III Deep Overjet", range: "Overjet>8mm" },
];
