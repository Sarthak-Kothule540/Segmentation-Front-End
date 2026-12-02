// ---------------- Spee Curve analysis: how deep the lower teeth "dip" when seen from the side ----------------
//
// Simple idea: look at the lower teeth from the side. The biting tips (cusp tips) of the back teeth are usually not
// on a straight line: they make a small smile-shaped dip. That dip is called the "curve of Spee".
//   1. On each side, three dots are put on the biting tips: the front tooth (31 on the left, 41 on the right),
//      the canine (33 / 43) and the back tip of the last molar (37/47, or 36/46 when the second molar is not there).
//      The pink curve on the model runs through these three dots (like the reference app).
//   2. A straight line from the front tooth dot to the last molar dot is the "flat" reference. Every tip of the teeth
//      in between (canine, premolars 34/35, 44/45, and the first molar when it is not the last one)
//      is checked: how far below that straight line is it?
//   3. Spee Curve Depth = the biggest of those distances (the deepest tooth), in mm.
//      Positive = the tips dip below the line (normal curve; deeper means a deeper bite).
//      Negative = all tips stand above the line (an upside-down curve).
//      Roughly 0 to 2 mm is the usual flat-ish curve; much more is a deep curve.
// Distances are measured straight up/down (in the plane of the line and the "up" direction), so a tooth that is a
// little toward the cheek or tongue does not change the number.
//
// Side names are the patient's: Left = 3x teeth (31..37), Right = 4x teeth (41..47).
// The Compass moves on Final Position are used (edits), so the numbers change live while a tooth is dragged.

import * as THREE from "three";

const SIDES = {
  lower: {
    left: { front: "31", canine: "33", between: ["33", "34", "35", "36"], molars: ["37", "36"] },
    right: { front: "41", canine: "43", between: ["43", "44", "45", "46"], molars: ["47", "46"] },
  },
  upper: {
    left: { front: "21", canine: "23", between: ["23", "24", "25", "26"], molars: ["27", "26"] },
    right: { front: "11", canine: "13", between: ["13", "14", "15", "16"], molars: ["17", "16"] },
  },
};

const LIFT_MM = 0.2; // the line is drawn this little bit above the tips, so it sits on the tooth surface
const MARK_MM = 0.8; // the deepest-tooth mark sticks out at least this far above and below the line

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

// highest point of a tooth (along up) among the points that pass the test (null = all points)
function highest(pos, up, test = null) {
  let best = -Infinity, bi = -1;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) {
    v.set(pos[i], pos[i + 1], pos[i + 2]);
    if (test && !test(v)) continue;
    const h = v.dot(up);
    if (h > best) { best = h; bi = i; }
  }
  return bi < 0 ? null : new THREE.Vector3(pos[bi], pos[bi + 1], pos[bi + 2]);
}

// one side of one jaw: { depth, deepestTooth, overlay } or { depth: null, missing } when an end tooth is missing
function analyseSide(side, teeth, up, archMiddle) {
  const flat = (v) => v.clone().addScaledVector(up, -v.dot(up));
  const front = teeth[side.front];
  const canine = teeth[side.canine];
  const molarId = side.molars.find((id) => teeth[id]);
  if (!front || !canine || !molarId) {
    const missing = [];
    if (!front) missing.push(side.front);
    if (!canine) missing.push(side.canine);
    if (!molarId) missing.push(side.molars.join("/"));
    return { depth: null, deepestTooth: null, overlay: null, missing };
  }
  const molar = teeth[molarId];

  // directions on this side: "back" = from the canine toward the molar, "cheek" = away from the arch middle
  const back = flat(molar.center.clone().sub(canine.center)).normalize();
  const cheek = new THREE.Vector3().crossVectors(up, back).normalize();
  if (cheek.dot(flat(molar.center.clone().add(canine.center).multiplyScalar(0.5).sub(archMiddle))) < 0) cheek.negate();

  // part of a tooth: cheek half, and the front (mesial) or back (distal) half if asked
  const part = (t, half) => (v) => {
    const d = v.clone().sub(t.center);
    if (d.dot(cheek) < 0) return false;
    if (half === "back") return d.dot(back) > 0;
    if (half === "front") return d.dot(back) <= 0;
    return true;
  };

  // the three dots: front tooth tip, canine tip, back cheek-side tip of the last molar
  const A = highest(front.pos, up);
  const C = highest(canine.pos, up);
  const B = highest(molar.pos, up, part(molar, "back")) || highest(molar.pos, up);

  // the line A-B and the "straight up" direction that is at right angles to it
  const along = B.clone().sub(A).normalize();
  const n = up.clone().addScaledVector(along, -up.dot(along)).normalize();
  const depthOf = (P) => -P.clone().sub(A).dot(n); // how far below the line (mm); negative = above it

  // tips of the teeth in between: canine and premolars have one tip, a molar has two (front and back cheek-side)
  let deepest = null;
  for (const id of side.between) {
    if (id === molarId || !teeth[id]) continue;
    const t = teeth[id];
    const tips = id.endsWith("6") || id.endsWith("7")
      ? [highest(t.pos, up, part(t, "front")), highest(t.pos, up, part(t, "back"))]
      : id === side.canine
        ? [C]
        : [highest(t.pos, up, part(t, "all"))];
    for (const P of tips) {
      if (!P) continue;
      const d = depthOf(P);
      if (!deepest || d > deepest.depth) deepest = { depth: d, tooth: id, point: P };
    }
  }
  if (!deepest) return { depth: null, deepestTooth: null, overlay: null, missing: side.between.filter((id) => !teeth[id]) };

  // drawing: a smooth pink curve through the three dots, and a short up/down mark at the deepest tip
  // (from the tip up to the straight front-to-molar line)
  const lift = (v) => v.clone().addScaledVector(up, LIFT_MM);
  const P = deepest.point;
  const foot = P.clone().addScaledVector(n, deepest.depth); // the point on the line right above (or below) the tip
  const lo = Math.min(-deepest.depth, -MARK_MM), hi = Math.max(-deepest.depth, MARK_MM);
  const overlay = {
    line: new THREE.CatmullRomCurve3([A, C, B], false, "centripetal").getPoints(60).map(lift),
    dots: [lift(A), lift(C), lift(B)],
    mark: [lift(foot.clone().addScaledVector(n, lo)), lift(foot.clone().addScaledVector(n, hi))],
    tip: lift(P),
  };
  return { depth: deepest.depth, deepestTooth: deepest.tooth, ends: [side.front, molarId], overlay, missing: [] };
}

// parts: { upper: [teeth], lower: [teeth] } (gum left out), edits: { "33": Matrix4 } Compass moves (optional)
// returns { lower: { left, right }, upper: { left, right } }, each { depth, deepestTooth, ends, overlay, missing }
export function computeSpeeCurve(parts, edits = {}) {
  const upperList = parts.upper || [];
  const lowerList = parts.lower || [];
  // which way the crowns point (Z is up, so the lower crowns normally point +Z), as in crowding.js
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
    const all = Object.values(teeth);
    const up = ups[jaw];
    const archMiddle = all.length
      ? all.reduce((c, t) => c.add(t.center.clone().addScaledVector(up, -t.center.dot(up))), new THREE.Vector3()).divideScalar(all.length)
      : new THREE.Vector3();
    result[jaw] = {
      left: analyseSide(SIDES[jaw].left, teeth, up, archMiddle),
      right: analyseSide(SIDES[jaw].right, teeth, up, archMiddle),
    };
  }
  return result;
}
