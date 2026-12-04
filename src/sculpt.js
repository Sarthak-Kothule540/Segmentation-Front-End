// ---------------- Smoothing (Carving Knife): change the shape of one tooth with a round brush ----------------
// Used by SmoothingTool.jsx (the brush on the model) and App.jsx (Undo / Redo / Reset / Save).
// Three tools, like the reference:
//   - Pull:    lifts the surface under the brush outward (adds a little material)
//   - Intrude: pushes the surface under the brush inward (takes a little material away)
//   - Smooth:  evens out bumps, dents and sharp steps under the brush
// Size = brush radius (mm). Strength: Pull / Intrude = how far the surface moves per frame while the
// mouse is held (µm, 1 µm = 0.001 mm); Smooth = how strongly it evens out (0.1 = gentle, 2.0 = strong).
// Only the vertices move: no triangles are added or removed, so the tooth keeps the same mesh.

export const SCULPT_TOOLS = ["pull", "intrude", "smooth"];

// start values (from the reference video) and slider limits for each tool
export const SCULPT_DEFAULTS = {
  pull: { size: 0.7, strength: 3.0 },
  intrude: { size: 0.7, strength: 2.0 },
  smooth: { size: 0.68, strength: 2.0 },
};
export const SCULPT_LIMITS = {
  size: { min: 0.2, max: 5, step: 0.01 }, // mm
  push: { min: 0.5, max: 10, step: 0.1 }, // µm per frame (Pull / Intrude)
  smooth: { min: 0.1, max: 2, step: 0.01 }, // Smooth amount
};

// Smooth: true = the jagged crown border is smoothed too (along the border line only)
const SMOOTH_BORDER = true;
// Smooth: the border's step back out is this much bigger than its step in (keeps the border from shrinking)
const BORDER_BACK = 1.05;
// Smooth: small smoothing passes per frame while the mouse is held (more = stronger, flattens wider bumps)
const SMOOTH_PASSES = 6;

// ---------- neighbours of every vertex (made once per geometry) ----------
const dataCache = new WeakMap();

function sculptData(geo) {
  let d = dataCache.get(geo);
  if (d && d.count === geo.attributes.position.count) return d;

  const pos = geo.attributes.position;
  const n = pos.count;
  const p = pos.array;

  // vertices at the same place are one "point" (in case the STL was not merged)
  const group = new Int32Array(n);
  if (geo.index) {
    for (let i = 0; i < n; i++) group[i] = i;
  } else {
    const map = new Map();
    for (let i = 0; i < n; i++) {
      const key = `${Math.round(p[3 * i] * 1e4)},${Math.round(p[3 * i + 1] * 1e4)},${Math.round(p[3 * i + 2] * 1e4)}`;
      const g = map.get(key);
      if (g === undefined) {
        map.set(key, i);
        group[i] = i;
      } else group[i] = g;
    }
  }

  // the points (one vertex per place) and the other vertices that copy each point
  const reps = [];
  const copies = new Map(); // point -> [other vertex indices]
  for (let i = 0; i < n; i++) {
    if (group[i] === i) reps.push(i);
    else {
      const list = copies.get(group[i]);
      if (list) list.push(i);
      else copies.set(group[i], [i]);
    }
  }

  // triangle corners as points
  const idx = geo.index ? geo.index.array : null;
  const triCount = idx ? idx.length / 3 : n / 3;
  const corner = (t, k) => group[idx ? idx[3 * t + k] : 3 * t + k];

  // neighbours (each triangle edge both ways) + edges used by only one triangle = the open crown border
  const degree = new Int32Array(n);
  const edgeUse = new Map();
  for (let t = 0; t < triCount; t++) {
    const a = corner(t, 0), b = corner(t, 1), c = corner(t, 2);
    degree[a] += 2;
    degree[b] += 2;
    degree[c] += 2;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? u * n + v : v * n + u;
      edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
    }
  }
  const start = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + degree[i];
  const fill = start.slice(0, n);
  const nbr = new Int32Array(start[n]);
  for (let t = 0; t < triCount; t++) {
    const a = corner(t, 0), b = corner(t, 1), c = corner(t, 2);
    nbr[fill[a]++] = b; nbr[fill[a]++] = c;
    nbr[fill[b]++] = a; nbr[fill[b]++] = c;
    nbr[fill[c]++] = a; nbr[fill[c]++] = b;
  }
  const edge = new Uint8Array(n);
  const edgeNbr = new Map(); // crown border point -> its neighbours along the border
  for (const [key, uses] of edgeUse) {
    if (uses !== 1) continue;
    const a = Math.floor(key / n), b = key % n;
    edge[a] = 1;
    edge[b] = 1;
    if (!edgeNbr.has(a)) edgeNbr.set(a, []);
    if (!edgeNbr.has(b)) edgeNbr.set(b, []);
    edgeNbr.get(a).push(b);
    edgeNbr.get(b).push(a);
  }

  d = { count: n, reps: Int32Array.from(reps), copies, start, nbr, edge, edgeNbr };
  dataCache.set(geo, d);
  return d;
}

// soft round brush: 1 in the middle, 0 at the rim
const falloff = (t) => {
  const s = 1 - t * t;
  return s * s;
};

// One brush "dab" at center (THREE.Vector3, tooth's own coordinates). Returns true if the tooth changed.
// normal: surface direction under the brush (tooth's own coordinates), used when the tooth has no normals.
export function sculptStamp(geo, center, normal, tool, size, strength) {
  const d = sculptData(geo);
  const p = geo.attributes.position.array;
  const nrm = geo.attributes.normal ? geo.attributes.normal.array : null;
  const r = Math.max(size, 0.05);
  const r2 = r * r;

  // the points under the brush and how strongly each one is moved
  const hit = [];
  const weight = [];
  for (let k = 0; k < d.reps.length; k++) {
    const i = d.reps[k];
    const dx = p[3 * i] - center.x, dy = p[3 * i + 1] - center.y, dz = p[3 * i + 2] - center.z;
    const dd = dx * dx + dy * dy + dz * dz;
    if (dd < r2) {
      hit.push(i);
      weight.push(falloff(Math.sqrt(dd) / r));
    }
  }
  if (!hit.length) return false;

  if (tool === "pull" || tool === "intrude") {
    // one direction for the whole brush (the average surface direction), so the area rises / sinks evenly
    let nx = 0, ny = 0, nz = 0;
    if (nrm) {
      for (let k = 0; k < hit.length; k++) {
        const i = hit[k];
        nx += nrm[3 * i] * weight[k];
        ny += nrm[3 * i + 1] * weight[k];
        nz += nrm[3 * i + 2] * weight[k];
      }
    }
    let len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) {
      nx = normal.x; ny = normal.y; nz = normal.z;
      len = Math.hypot(nx, ny, nz) || 1;
    }
    const step = ((tool === "pull" ? 1 : -1) * strength) / 1000; // µm -> mm
    nx = (nx / len) * step; ny = (ny / len) * step; nz = (nz / len) * step;
    for (let k = 0; k < hit.length; k++) {
      const i = hit[k], w = weight[k];
      p[3 * i] += nx * w;
      p[3 * i + 1] += ny * w;
      p[3 * i + 2] += nz * w;
    }
  } else {
    // Smooth: move each point toward the middle of its direct neighbours, SMOOTH_PASSES times per frame.
    // Many small passes spread out, so a wide bump made by Pull flattens too, not only fine roughness.
    // (Earlier version: one pass with a step back out, which kept the crown round but left big bumps in place.)
    const amount = Math.min(0.5, Math.max(0, strength) * 0.25); // Strength 2.00 -> half way each pass
    const target = new Float32Array(hit.length * 3);
    for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
      for (let k = 0; k < hit.length; k++) {
        const i = hit[k];
        const s = d.start[i], e = d.start[i + 1];
        if (d.edge[i]) {
          // crown border (gum edge): smoothed only ALONG the border, toward the middle of its two border
          // neighbours, so a jagged edge becomes a smooth line but the border stays where the crown ends
          const list = SMOOTH_BORDER ? d.edgeNbr.get(i) : null;
          if (!list || !list.length) {
            target[3 * k] = p[3 * i]; target[3 * k + 1] = p[3 * i + 1]; target[3 * k + 2] = p[3 * i + 2];
            continue;
          }
          let x = 0, y = 0, z = 0;
          for (const q of list) {
            x += p[3 * q]; y += p[3 * q + 1]; z += p[3 * q + 2];
          }
          target[3 * k] = x / list.length; target[3 * k + 1] = y / list.length; target[3 * k + 2] = z / list.length;
          continue;
        }
        if (e === s) {
          target[3 * k] = p[3 * i]; target[3 * k + 1] = p[3 * i + 1]; target[3 * k + 2] = p[3 * i + 2];
          continue;
        }
        let x = 0, y = 0, z = 0;
        for (let j = s; j < e; j++) {
          const q = d.nbr[j];
          x += p[3 * q]; y += p[3 * q + 1]; z += p[3 * q + 2];
        }
        const c = e - s;
        target[3 * k] = x / c; target[3 * k + 1] = y / c; target[3 * k + 2] = z / c;
      }
      for (let k = 0; k < hit.length; k++) {
        const i = hit[k], a = amount * weight[k];
        p[3 * i] += (target[3 * k] - p[3 * i]) * a;
        p[3 * i + 1] += (target[3 * k + 1] - p[3 * i + 1]) * a;
        p[3 * i + 2] += (target[3 * k + 2] - p[3 * i + 2]) * a;
      }
      // crown border: a slightly bigger step back out along the border (Taubin), so the jagged teeth of the
      // edge go away but the border line itself does not pull in / get shorter
      if (SMOOTH_BORDER) {
        const moves = [];
        for (let k = 0; k < hit.length; k++) {
          const i = hit[k];
          const list = d.edge[i] ? d.edgeNbr.get(i) : null;
          if (!list || !list.length) continue;
          let x = 0, y = 0, z = 0;
          for (const q of list) {
            x += p[3 * q]; y += p[3 * q + 1]; z += p[3 * q + 2];
          }
          moves.push(i, x / list.length, y / list.length, z / list.length, amount * weight[k]);
        }
        for (let m = 0; m < moves.length; m += 5) {
          const i = moves[m], a = -moves[m + 4] * BORDER_BACK;
          p[3 * i] += (moves[m + 1] - p[3 * i]) * a;
          p[3 * i + 1] += (moves[m + 2] - p[3 * i + 1]) * a;
          p[3 * i + 2] += (moves[m + 3] - p[3 * i + 2]) * a;
        }
      }
    }
  }

  // vertices that sit at the same place follow their point
  if (d.copies.size) {
    for (const i of hit) {
      const list = d.copies.get(i);
      if (!list) continue;
      for (const j of list) {
        p[3 * j] = p[3 * i]; p[3 * j + 1] = p[3 * i + 1]; p[3 * j + 2] = p[3 * i + 2];
      }
    }
  }

  geo.attributes.position.needsUpdate = true;
  return true;
}

// after one or more dabs: new shading (normals); at the end of a stroke also the bounds (for mouse picking)
export function sculptRefresh(geo, bounds = false) {
  geo.computeVertexNormals();
  if (geo.attributes.normal) geo.attributes.normal.needsUpdate = true;
  if (bounds) {
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
}

// Undo / Redo / Reset: copy saved positions back into the tooth
export function setPositions(geo, positions) {
  geo.attributes.position.array.set(positions);
  geo.attributes.position.needsUpdate = true;
  sculptRefresh(geo, true);
}

export const copyPositions = (geo) => geo.attributes.position.array.slice();
