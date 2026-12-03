// ---------------- Landmarks: the important points on every tooth ----------------
//
// Simple idea: orthodontic software marks a few fixed "landmark" points on each crown, and many measurements
// (and later the bracket / attachment positions) are based on them. This file finds them on each tooth:
//
//   Cusp tips (red)      the pointed tops of the tooth that touch the opposite teeth when you bite.
//                        Incisors (1, 2): 1 point, the middle of the biting edge ("Incisal point").
//                        Canines (3): 1 point, the tip ("Cusp tip").
//                        Premolars (4, 5): 2 points, the cheek-side cusp and the tongue-side cusp.
//                        Molars (6, 7, 8): 4 points: front-cheek (Mesiobuccal), back-cheek (Distobuccal),
//                        front-tongue (Mesiolingual), back-tongue (Distolingual).
//   Contact points (green) where the tooth touches the tooth in front of it (Mesial, toward the middle of the
//                        arch) and the tooth behind it (Distal, toward the back).
//   FACC point (blue)    "Facial Axis of the Clinical Crown" point: the middle of the cheek/lip side of the crown
//                        (half way between the gum line and the biting edge, half way between the two contacts).
//                        Brackets and attachments are usually placed around this point.
//   FACC line (blue)     the line on the cheek/lip side of the crown, from the gum line up to the biting edge,
//                        through the FACC point. It shows the tooth's long axis as seen from the front.
//
// Words: mesial = toward the middle of the arch, distal = toward the back, buccal = cheek side,
// labial = lip side (front teeth), lingual = tongue side, occlusal = the biting side.
//
// How the directions of a tooth are found (no tooth-axis data is needed):
//   up      = toward the biting side of the jaw (checked on each crown from its open gum edge, like symmetry.js)
//   mesial  = from this tooth toward the neighbour in front of it (and away from the one behind it)
//   buccal  = at right angles to both, pointing away from the middle of the arch (to the cheek / lip)
// The Compass moves on Final Position are used (edits), so the points follow a tooth while it is dragged.

import * as THREE from "three";

const LOCAL_MAX_MM = 1.2; // a cusp tip is higher than every point of the crown within this distance (seen from above)
const CONTACT_SEARCH_MM = 2.5; // a neighbour closer than this is used to find the real touching spot
const FACC_STEP_MM = 0.2; // the FACC line is traced every this many mm of height
const LIFT_MM = 0.08; // points sit this little bit outside the surface, so they are not hidden inside it

export const LANDMARK_COLORS = { cusp: "#e0343f", contact: "#2fb84a", facc: "#4b5fe0" };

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
    out = pos;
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

// the corner points of a crown without repeats (each triangle list repeats every corner several times)
const vertCache = new WeakMap();
function uniquePoints(tris) {
  if (vertCache.has(tris)) return vertCache.get(tris);
  const seen = new Map();
  const out = [];
  for (let i = 0; i < tris.length; i += 3) {
    const k = `${Math.round(tris[i] * 1e4)},${Math.round(tris[i + 1] * 1e4)},${Math.round(tris[i + 2] * 1e4)}`;
    if (seen.has(k)) continue;
    seen.set(k, 1);
    out.push(tris[i], tris[i + 1], tris[i + 2]);
  }
  const arr = new Float32Array(out);
  vertCache.set(tris, arr);
  return arr;
}

// middle of the open edge of a crown (where it was cut from the gum), or null when the crown is closed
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

function placed(arr, m) {
  if (!m) return arr;
  const out = new Float32Array(arr.length);
  const v = new THREE.Vector3();
  for (let i = 0; i < arr.length; i += 3) {
    v.set(arr[i], arr[i + 1], arr[i + 2]).applyMatrix4(m);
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

// a simple 3D grid of points, to find the nearest point quickly
function makeGrid(pts, cell) {
  const map = new Map();
  for (let i = 0; i < pts.length; i += 3) {
    const k = `${Math.floor(pts[i] / cell)},${Math.floor(pts[i + 1] / cell)},${Math.floor(pts[i + 2] / cell)}`;
    let list = map.get(k);
    if (!list) map.set(k, (list = []));
    list.push(i);
  }
  return { map, cell, pts };
}
function nearestDist(grid, x, y, z) {
  const { map, cell, pts } = grid;
  const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
  let best = Infinity;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (let c = -1; c <= 1; c++) {
        const list = map.get(`${cx + a},${cy + b},${cz + c}`);
        if (!list) continue;
        for (const i of list) {
          const dx = pts[i] - x, dy = pts[i + 1] - y, dz = pts[i + 2] - z;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < best) best = d;
        }
      }
  return Math.sqrt(best);
}

const kindOf = (n) => (n <= 2 ? "incisor" : n === 3 ? "canine" : n <= 5 ? "premolar" : "molar");

// all the landmark numbers of one tooth, in its own directions.
// t = { id, tris, pts }, frame = { O, M, B, U } (O = flat centre, M = mesial, B = buccal, U = up)
function toothLandmarks(t, frame, nbs) {
  const { O, M, B, U } = frame;
  const P = t.pts;
  const n = P.length / 3;
  const m = new Float32Array(n), b = new Float32Array(n), h = new Float32Array(n);
  let hMin = Infinity, hMax = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = P[3 * i] - O.x, y = P[3 * i + 1] - O.y, z = P[3 * i + 2] - O.z;
    m[i] = x * M.x + y * M.y + z * M.z;
    b[i] = x * B.x + y * B.y + z * B.z;
    h[i] = P[3 * i] * U.x + P[3 * i + 1] * U.y + P[3 * i + 2] * U.z;
    if (h[i] < hMin) hMin = h[i];
    if (h[i] > hMax) hMax = h[i];
  }
  const H = hMax - hMin;
  const at = (mm, bb, hh) => O.clone().addScaledVector(M, mm).addScaledVector(B, bb).addScaledVector(U, hh);
  const vtx = (i) => at(m[i], b[i], h[i]);

  // size of the crown in its upper half (the part above the gum bulge)
  let mMin = Infinity, mMax = -Infinity, bMin = Infinity, bMax = -Infinity;
  for (let i = 0; i < n; i++) {
    if (h[i] < hMin + 0.4 * H) continue;
    if (m[i] < mMin) mMin = m[i];
    if (m[i] > mMax) mMax = m[i];
    if (b[i] < bMin) bMin = b[i];
    if (b[i] > bMax) bMax = b[i];
  }
  const mMid = (mMin + mMax) / 2, bMid = (bMin + bMax) / 2, width = mMax - mMin;

  const points = [];
  const add = (kind, name, p, dir) => points.push({ kind, name, label: `${t.id} ${name}`, position: p.addScaledVector(dir, LIFT_MM) });

  // ---- cusp tips ----
  // local tops: points higher than everything around them (within the given distance seen from above), in the top half
  const topsWithin = (cell) => {
    const flatGrid = new Map();
    for (let i = 0; i < n; i++) {
      const k = `${Math.floor(m[i] / cell)},${Math.floor(b[i] / cell)}`;
      let l = flatGrid.get(k);
      if (!l) flatGrid.set(k, (l = []));
      l.push(i);
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      if (h[i] < hMin + 0.5 * H) continue;
      const cm = Math.floor(m[i] / cell), cb = Math.floor(b[i] / cell);
      let isTop = true;
      for (let a = -1; a <= 1 && isTop; a++)
        for (let c = -1; c <= 1 && isTop; c++) {
          const l = flatGrid.get(`${cm + a},${cb + c}`);
          if (!l) continue;
          for (const j of l) {
            if (h[j] <= h[i] || j === i) continue;
            const dm = m[j] - m[i], db = b[j] - b[i];
            if (dm * dm + db * db < cell * cell) { isTop = false; break; }
          }
        }
      if (isTop) out.push(i);
    }
    return out;
  };
  const tops = topsWithin(LOCAL_MAX_MM);
  let smallTops = null; // smaller bumps, only looked for when a molar corner has no clear top
  const chosen = [];
  const farFromChosen = (j) => chosen.every((c) => (m[j] - m[c]) ** 2 + (b[j] - b[c]) ** 2 > 1.5 * 1.5);
  const highest = (list) => list.reduce((best, i) => (best < 0 || h[i] > h[best] ? i : best), -1);
  const highestWhere = (test) => {
    let i = highest(tops.filter((j) => test(j) && farFromChosen(j)));
    if (i < 0) {
      if (!smallTops) smallTops = topsWithin(0.6);
      i = highest(smallTops.filter((j) => test(j) && farFromChosen(j)));
    }
    if (i < 0) {
      const all = [];
      for (let j = 0; j < n; j++) if (h[j] > hMin + 0.5 * H && test(j) && farFromChosen(j)) all.push(j);
      i = highest(all);
    }
    if (i >= 0) chosen.push(i);
    return i;
  };
  const kind = kindOf(Number(t.id[1]));
  if (kind === "incisor") {
    // the middle of the biting edge: the highest point in the middle strip of the tooth
    const i = highestWhere((j) => Math.abs(m[j] - mMid) < Math.max(0.5, 0.12 * width));
    if (i >= 0) add("cusp", "Incisal point", vtx(i), U);
  } else if (kind === "canine") {
    const i = highestWhere((j) => Math.abs(m[j] - mMid) < 0.3 * width);
    if (i >= 0) add("cusp", "Cusp tip", vtx(i), U);
  } else if (kind === "premolar") {
    const iB = highestWhere((j) => b[j] >= bMid);
    const iL = highestWhere((j) => b[j] < bMid);
    if (iB >= 0) add("cusp", "Buccal cusp", vtx(iB), U);
    if (iL >= 0) add("cusp", "Lingual cusp", vtx(iL), U);
  } else {
    const quads = [
      ["Mesiobuccal cusp", (j) => m[j] >= mMid && b[j] >= bMid],
      ["Distobuccal cusp", (j) => m[j] < mMid && b[j] >= bMid],
      ["Mesiolingual cusp", (j) => m[j] >= mMid && b[j] < bMid],
      ["Distolingual cusp", (j) => m[j] < mMid && b[j] < bMid],
    ];
    for (const [name, test] of quads) {
      const i = highestWhere(test);
      if (i >= 0) add("cusp", name, vtx(i), U);
    }
  }

  // ---- contact points ----
  // with a neighbour close by: the spot of this crown nearest to the neighbour (where they touch);
  // otherwise (last tooth, or a gap): the point of the crown that sticks out furthest on that side
  const contact = (sign, nb) => {
    const ok = (i) => sign * (m[i] - mMid) > 0 && h[i] > hMin + 0.3 * H;
    let pick = -1;
    if (nb) {
      const d = new Float32Array(n).fill(Infinity);
      let dMin = Infinity;
      for (let i = 0; i < n; i++) {
        if (!ok(i)) continue;
        d[i] = nearestDist(nb.grid, P[3 * i], P[3 * i + 1], P[3 * i + 2]);
        if (d[i] < dMin) dMin = d[i];
      }
      if (dMin < CONTACT_SEARCH_MM) {
        // all spots about as near as the nearest one (teeth that overlap have many): the middle one of them
        const near = [];
        const c = new THREE.Vector3();
        for (let i = 0; i < n; i++) if (d[i] <= dMin + 0.08) { near.push(i); c.add(vtx(i)); }
        c.divideScalar(near.length);
        let best = Infinity;
        for (const i of near) {
          const e = vtx(i).distanceToSquared(c);
          if (e < best) { best = e; pick = i; }
        }
      }
    }
    if (pick < 0) {
      let best = -Infinity;
      for (let i = 0; i < n; i++) if (ok(i) && sign * m[i] > best) { best = sign * m[i]; pick = i; }
    }
    return pick;
  };
  const iM = contact(1, nbs.mesial), iD = contact(-1, nbs.distal);
  if (iM >= 0) add("contact", "Mesial contact point", vtx(iM), M);
  if (iD >= 0) add("contact", "Distal contact point", vtx(iD), M.clone().negate());

  // ---- FACC line and FACC point ----
  // cut the crown with an upright plane half way between the two contact points (going cheek to tongue), and follow
  // the outer (cheek / lip side) edge of that cut from the gum line up to the biting edge
  const m0 = iM >= 0 && iD >= 0 ? (m[iM] + m[iD]) / 2 : mMid;
  const T = t.tris;
  const segs = []; // [b1, h1, b2, h2] pieces of the cut
  for (let k = 0; k < T.length; k += 9) {
    const q = [];
    for (let j = 0; j < 3; j++) {
      const x = T[k + 3 * j] - O.x, y = T[k + 3 * j + 1] - O.y, z = T[k + 3 * j + 2] - O.z;
      q.push([x * M.x + y * M.y + z * M.z - m0, x * B.x + y * B.y + z * B.z, T[k + 3 * j] * U.x + T[k + 3 * j + 1] * U.y + T[k + 3 * j + 2] * U.z]);
    }
    const cut = [];
    for (let j = 0; j < 3; j++) {
      const a = q[j], c = q[(j + 1) % 3];
      if ((a[0] < 0) !== (c[0] < 0)) {
        const s = a[0] / (a[0] - c[0]);
        cut.push(a[1] + s * (c[1] - a[1]), a[2] + s * (c[2] - a[2]));
      }
    }
    if (cut.length === 4) segs.push(cut);
  }
  const outerAt = (hh) => {
    let best = -Infinity;
    for (const s of segs) {
      if ((s[1] < hh) === (s[3] < hh)) continue;
      const k = (hh - s[1]) / (s[3] - s[1]);
      const bb = s[0] + k * (s[2] - s[0]);
      if (bb > best) best = bb;
    }
    return best;
  };
  const profile = [];
  for (let hh = hMin + 0.05; hh <= hMax; hh += FACC_STEP_MM) {
    const bb = outerAt(hh);
    if (!Number.isFinite(bb)) continue;
    if (!profile.length) {
      // the gum line is not level: near the bottom the cut may only reach the tongue side; start on the cheek side
      if (bb >= bMid) profile.push([bb, hh]);
      continue;
    }
    const prev = profile[profile.length - 1];
    // stop at the biting edge: the edge jumps inward (to the tongue-side cusps) or crosses to the tongue half
    if (bb < prev[0] - 0.6 || bb < bMid) break;
    profile.push([bb, hh]);
  }
  let faccLine = null;
  if (profile.length >= 4) {
    const h0 = profile[0][1], h1 = profile[profile.length - 1][1];
    const hm = (h0 + h1) / 2;
    let fa = profile[0];
    for (let k = 1; k < profile.length; k++) {
      const [b1, y1] = profile[k - 1], [b2, y2] = profile[k];
      if (y1 <= hm && y2 >= hm) { const s = (hm - y1) / (y2 - y1 || 1); fa = [b1 + s * (b2 - b1), hm]; break; }
    }
    faccLine = profile.map(([bb, hh]) => at(m0, bb + LIFT_MM, hh));
    add("facc", "FACC point", at(m0, fa[0], fa[1]), B);
  }

  return { id: t.id, points, faccLine, frame: { mesial: M, buccal: B, up: U } };
}

// answers kept between calls, so dragging one tooth with the Compass only redoes that tooth and its two neighbours
const placedCache = new Map(), gridCache = new Map(), resultCache = new Map();
const cached = (map, key) => map.get(key);
const remember = (map, key, value) => {
  if (map.size > 300) map.delete(map.keys().next().value); // forget the oldest
  map.set(key, value);
  return value;
};

// parts: { upper: [teeth], lower: [teeth] } (gum left out), edits: { "33": Matrix4 } Compass moves (optional)
// returns { upper: { teeth: [...] }, lower: { teeth: [...] } }
//   teeth[i] = { id, points: [{ kind: "cusp" | "contact" | "facc", name, label: "46 Mesiobuccal cusp", position }], faccLine: [Vector3] }
export function computeLandmarks(parts, edits = {}) {
  const upperList = parts.upper || [];
  const lowerList = parts.lower || [];
  // which way the crowns point: first a guess from where the two jaws are, then a vote on the crowns themselves
  let lowerUp = new THREE.Vector3(0, 0, 1);
  if (upperList.length && lowerList.length) {
    const avg = (list) => list.reduce((c, p) => c.add(centerOf(mainPiece(p.geo))), new THREE.Vector3()).divideScalar(list.length);
    const dz = avg(upperList).sub(avg(lowerList));
    if (Math.abs(dz.z) > 1) lowerUp = new THREE.Vector3(0, 0, Math.sign(dz.z));
  }
  const ups = { lower: lowerUp, upper: lowerUp.clone().negate() };
  for (const jaw of ["lower", "upper"]) {
    const list = jaw === "upper" ? upperList : lowerList;
    let vote = 0;
    for (const p of list) {
      if (!p.geo || !p.geo.attributes || !p.geo.attributes.position) continue;
      const rim = rimCentre(p.geo);
      if (!rim) continue;
      const mtx = edits[toothId(p.name)] || p.matrix || null;
      const c = centerOf(mainPiece(p.geo));
      const r = rim.clone();
      if (mtx) { c.applyMatrix4(mtx); r.applyMatrix4(mtx); }
      const d = c.sub(r).z;
      if (Math.abs(d) > 0.3) vote += Math.sign(d);
    }
    if (vote !== 0) ups[jaw] = new THREE.Vector3(0, 0, Math.sign(vote));
  }

  const result = {};
  for (const jaw of ["lower", "upper"]) {
    const list = jaw === "upper" ? upperList : lowerList;
    const U = ups[jaw];
    const teeth = {};
    for (const p of list) {
      const id = toothId(p.name);
      if (!id || teeth[id] || !p.geo || !p.geo.attributes || !p.geo.attributes.position) continue;
      const mtx = edits[id] || p.matrix || null;
      const key = `${p.geo.uuid}|${mtx ? mtx.elements.map((v) => v.toFixed(5)).join(",") : "-"}`;
      let pl = cached(placedCache, key);
      if (!pl) {
        const base = mainPiece(p.geo);
        const pts = placed(uniquePoints(base), mtx);
        pl = remember(placedCache, key, { tris: placed(base, mtx), pts, center: centerOf(pts) });
      }
      const c = pl.center;
      teeth[id] = { id, key, tris: pl.tris, pts: pl.pts, flat: c.clone().addScaledVector(U, -c.dot(U)) };
    }
    const ids = Object.keys(teeth);
    if (!ids.length) { result[jaw] = { teeth: [] }; continue; }
    const archMid = ids.reduce((s, id) => s.add(teeth[id].flat), new THREE.Vector3()).divideScalar(ids.length);
    // neighbours: the next tooth toward the middle (mesial) and toward the back (distal); the two central incisors
    // are each other's mesial neighbour. A missing tooth is skipped over.
    const other = { 1: 2, 2: 1, 3: 4, 4: 3 };
    const nbOf = (id, dir) => {
      const q = Number(id[0]), k = Number(id[1]);
      if (dir < 0) {
        for (let j = k - 1; j >= 1; j--) if (teeth[`${q}${j}`]) return teeth[`${q}${j}`];
        return teeth[`${other[q]}1`] && k === 1 ? teeth[`${other[q]}1`] : null;
      }
      for (let j = k + 1; j <= 8; j++) if (teeth[`${q}${j}`]) return teeth[`${q}${j}`];
      return null;
    };
    const gridOf = (t) => cached(gridCache, t.key) || remember(gridCache, t.key, makeGrid(t.pts, 1));
    const out = [];
    for (const id of ids.sort()) {
      const t = teeth[id];
      const mes = nbOf(id, -1), dis = nbOf(id, 1);
      const M = new THREE.Vector3();
      if (mes) M.add(mes.flat.clone().sub(t.flat).normalize());
      if (dis) M.add(t.flat.clone().sub(dis.flat).normalize());
      if (M.lengthSq() < 1e-8) continue; // a lone tooth: no direction to go by
      M.normalize();
      const B = new THREE.Vector3().crossVectors(U, M).normalize();
      if (t.flat.clone().sub(archMid).dot(B) < 0) B.negate(); // cheek side = away from the middle of the arch
      const O = t.flat.clone();
      const near = (nb) => (nb && nb.flat.distanceTo(t.flat) < 16 ? { grid: gridOf(nb) } : null);
      const nbs = { mesial: near(mes), distal: near(dis) };
      // the same tooth, directions and neighbours as last time (only another tooth was dragged): reuse the answer
      const r4 = (v) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
      const key = [t.key, r4(M), r4(U), nbs.mesial ? mes.key : "-", nbs.distal ? dis.key : "-"].join("#");
      const known = cached(resultCache, key);
      if (known) { out.push(known); continue; }
      try {
        out.push(remember(resultCache, key, toothLandmarks(t, { O, M, B, U }, nbs)));
      } catch (err) {
        console.error("Landmarks failed for tooth", id, err);
      }
    }
    result[jaw] = { teeth: out };
  }
  return result;
}
