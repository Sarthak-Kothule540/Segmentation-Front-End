// ---------------- Occlusion Sliding: a cutting wall that slides along the dental arch ----------------
// The slider at the bottom moves a straight up-down wall along the arch, from the patient's left back
// teeth (0) to the right back teeth (100). The wall always stands across the arch.
// - teeth behind the wall are hidden, teeth the wall goes through are cut open (the cut face is
//   pink for the upper jaw and green for the lower jaw, with a red outline)
// - the gum is hidden, only teeth are shown
// - top left: the numbers of the teeth the wall goes through ("MAX" = upper, "MAND" = lower);
//   empty when the wall is in a gap between teeth
// - right side: the upper (maxillary) and lower (mandibular) arch seen from the biting side,
//   with a red line where the wall is
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";

const TOOTH_COLOR = "#EEDBD8"; // same as the teeth in the main view
const UPPER_CUT_COLOR = "#e040d8"; // cut face of an upper tooth (pink, like the reference)
const LOWER_CUT_COLOR = "#5cbf4a"; // cut face of a lower tooth (green, like the reference)
const OUTLINE_COLOR = "#e02020"; // red outline of the cut and red line in the side panel
const PURPLE = "#6a55c9";

const END_EXTRA_MM = 7; // the slider starts / ends this far past the last tooth, so 0 and 100 cut nothing
const NEAR_MM = 10; // teeth whose middle is this close to the wall (along the arch) can be cut
const PANEL_LINE_HALF_MM = 9; // half length of the red line in the side panel
const CAMERA_FIT = 1.35; // bigger = camera further from the cut
const PANEL_SPACE_PX = 300; // the side panel covers this much of the 3D view on the right, so the cut is centered left of it

// "11_final.stl" -> "11"
export const sliceToothId = (name) => {
  const m = String(name).match(/([1-4][1-8])/);
  return m ? m[1] : null;
};

// ---------------- math ----------------

// every vertex of a tooth where it is shown (Compass / Staging move a tooth with p.matrix)
function worldPositions(p) {
  const src = p.geo.attributes.position.array;
  if (!p.matrix) return src;
  const out = new Float32Array(src.length);
  const v = new THREE.Vector3();
  for (let i = 0; i < src.length; i += 3) {
    v.set(src[i], src[i + 1], src[i + 2]).applyMatrix4(p.matrix);
    out[i] = v.x;
    out[i + 1] = v.y;
    out[i + 2] = v.z;
  }
  return out;
}

function boxOf(pos) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) box.expandByPoint(v.set(pos[i], pos[i + 1], pos[i + 2]));
  return box;
}

// rounds the corners of the arch line a little (the first and last points stay)
function smooth(points, rounds) {
  let pts = points;
  for (let r = 0; r < rounds; r++) {
    if (pts.length < 3) return pts;
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      next.push(a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.75));
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

// distance along the arch line of the point on it nearest to p (all in the flat XY view)
function archPosition(arch, p) {
  let best = Infinity;
  let bestS = 0;
  const ab = new THREE.Vector2();
  const ap = new THREE.Vector2();
  for (let i = 0; i < arch.points.length - 1; i++) {
    const a = arch.points[i];
    const b = arch.points[i + 1];
    ab.subVectors(b, a);
    ap.subVectors(p, a);
    const len2 = ab.lengthSq() || 1e-9;
    const t = Math.max(0, Math.min(1, ap.dot(ab) / len2));
    const d = ap.clone().addScaledVector(ab, -t).lengthSq();
    if (d < best) {
      best = d;
      bestS = arch.cum[i] + t * Math.sqrt(len2);
    }
  }
  return bestS;
}

// point on the arch line at distance s
function archPoint(arch, s) {
  const { points, cum } = arch;
  const c = Math.max(0, Math.min(arch.length, s));
  for (let i = 0; i < points.length - 1; i++) {
    if (c <= cum[i + 1] || i === points.length - 2) {
      const seg = cum[i + 1] - cum[i] || 1e-9;
      return points[i].clone().lerp(points[i + 1], (c - cum[i]) / seg);
    }
  }
  return points[points.length - 1].clone();
}

// Everything the slider needs, made once per result:
// the teeth (with their place on the arch) and the arch line through the middle of both jaws
export function buildSliceData(parts) {
  const teeth = [];
  for (const jaw of ["upper", "lower"]) {
    for (const p of parts[jaw] || []) {
      const id = sliceToothId(p.name);
      if (!id || !p.geo || !p.geo.attributes.position) continue;
      const pos = worldPositions(p);
      const box = boxOf(pos);
      teeth.push({ name: p.name, id, jaw, geo: p.geo, matrix: p.matrix || null, pos, box, center: box.getCenter(new THREE.Vector3()) });
    }
  }
  if (!teeth.length) return null;

  // arch line: patient's left back teeth (quadrants 2 / 3) -> front -> right back teeth (quadrants 1 / 4).
  // At every tooth place the upper and lower tooth are averaged, so one wall cuts both jaws at the same place.
  const order = [];
  for (let k = 8; k >= 1; k--) order.push({ up: "2" + k, low: "3" + k });
  for (let k = 1; k <= 8; k++) order.push({ up: "1" + k, low: "4" + k });
  let raw = [];
  for (const o of order) {
    const found = teeth.filter((t) => t.id === o.up || t.id === o.low);
    if (!found.length) continue;
    const c = new THREE.Vector2();
    found.forEach((t) => c.add(new THREE.Vector2(t.center.x, t.center.y)));
    raw.push(c.divideScalar(found.length));
  }
  if (raw.length === 1) raw = [raw[0].clone().add(new THREE.Vector2(-3, 0)), raw[0].clone().add(new THREE.Vector2(3, 0))];

  // a little past both ends, so the wall starts and stops outside the teeth
  const first = raw[0].clone().sub(raw[1]).normalize();
  const last = raw[raw.length - 1].clone().sub(raw[raw.length - 2]).normalize();
  raw = [raw[0].clone().addScaledVector(first, END_EXTRA_MM), ...raw, raw[raw.length - 1].clone().addScaledVector(last, END_EXTRA_MM)];

  const points = smooth(raw, 3);
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i].distanceTo(points[i - 1]));
  const arch = { points, cum, length: cum[cum.length - 1] };

  for (const t of teeth) t.s = archPosition(arch, new THREE.Vector2(t.center.x, t.center.y));

  const all = new THREE.Box3();
  teeth.forEach((t) => all.union(t.box));
  const jawBox = (jaw) => {
    const b = new THREE.Box3();
    teeth.filter((t) => t.jaw === jaw).forEach((t) => b.union(t.box));
    return b;
  };
  return { teeth, arch, box: all, boxes: { upper: jawBox("upper"), lower: jawBox("lower") } };
}

// The wall at slider value 0..100: a point on the arch, the direction along the arch (the wall faces it)
// and the direction across the arch (along the wall)
export function slicePlaneAt(data, value) {
  const { arch } = data;
  const s = (Math.max(0, Math.min(100, value)) / 100) * arch.length;
  const a = archPoint(arch, s - 2);
  const b = archPoint(arch, s + 2);
  const p = archPoint(arch, s);
  const along = new THREE.Vector3(b.x - a.x, b.y - a.y, 0);
  if (along.lengthSq() < 1e-12) along.set(1, 0, 0);
  along.normalize();
  const across = new THREE.Vector3(-along.y, along.x, 0);
  const zMid = (data.box.min.z + data.box.max.z) / 2;
  return { s, point: new THREE.Vector3(p.x, p.y, zMid), along, across };
}

// Which teeth the wall goes through and the red outline of each cut (line pieces, two points each)
export function sliceCut(data, value) {
  const plane = slicePlaneAt(data, value);
  const { point, along } = plane;
  const result = { plane, upper: [], lower: [], outline: { upper: [], lower: [] }, state: {} };
  for (const t of data.teeth) {
    if (t.s < plane.s - NEAR_MM) {
      result.state[t.name] = "hidden"; // behind the wall
      continue;
    }
    if (t.s > plane.s + NEAR_MM) {
      result.state[t.name] = "whole"; // in front of the wall
      continue;
    }
    // near the wall: cut it, and find where the wall goes through its surface
    const pos = t.pos;
    const n = pos.length / 3;
    const d = new Float32Array(n);
    let neg = 0;
    let posCount = 0;
    for (let i = 0; i < n; i++) {
      d[i] = along.x * (pos[i * 3] - point.x) + along.y * (pos[i * 3 + 1] - point.y);
      if (d[i] < 0) neg++;
      else posCount++;
    }
    if (!neg) {
      result.state[t.name] = "whole";
      continue;
    }
    if (!posCount) {
      result.state[t.name] = "hidden";
      continue;
    }
    result.state[t.name] = "cut";
    const idx = t.geo.index ? t.geo.index.array : null;
    const triCount = idx ? idx.length / 3 : n / 3;
    const out = result.outline[t.jaw];
    const cross = (i, j) => {
      const f = d[i] / (d[i] - d[j]);
      return new THREE.Vector3(
        pos[i * 3] + (pos[j * 3] - pos[i * 3]) * f,
        pos[i * 3 + 1] + (pos[j * 3 + 1] - pos[i * 3 + 1]) * f,
        pos[i * 3 + 2] + (pos[j * 3 + 2] - pos[i * 3 + 2]) * f
      );
    };
    let pieces = 0;
    for (let k = 0; k < triCount; k++) {
      const a = idx ? idx[k * 3] : k * 3;
      const b = idx ? idx[k * 3 + 1] : k * 3 + 1;
      const c = idx ? idx[k * 3 + 2] : k * 3 + 2;
      const sa = d[a] >= 0;
      const sb = d[b] >= 0;
      const sc = d[c] >= 0;
      if (sa === sb && sb === sc) continue;
      const pts = [];
      if (sa !== sb) pts.push(cross(a, b));
      if (sb !== sc) pts.push(cross(b, c));
      if (sc !== sa) pts.push(cross(c, a));
      if (pts.length === 2) {
        out.push(pts[0], pts[1]);
        pieces++;
      }
    }
    if (pieces > 0) result[t.jaw].push(t.id);
  }
  // tooth numbers in arch order (same order as the slider)
  for (const jaw of ["upper", "lower"]) {
    const sOf = (id) => data.teeth.find((t) => t.id === id && t.jaw === jaw).s;
    result[jaw] = [...new Set(result[jaw])].sort((x, y) => sOf(x) - sOf(y));
  }
  return result;
}

// ---------------- main 3D view (inside the Viewer's Canvas) ----------------

// puts the camera on the hidden side of the wall, looking straight at the cut; puts it back on exit
function SliceCamera({ data, plane }) {
  const { camera, controls, size } = useThree();

  // center the picture in the part of the view that the side panel does not cover
  useLayoutEffect(() => {
    if (!camera.setViewOffset || size.width <= PANEL_SPACE_PX * 2) return;
    camera.setViewOffset(size.width, size.height, PANEL_SPACE_PX / 2, 0, size.width, size.height);
    return () => {
      camera.clearViewOffset();
    };
  }, [camera, size]);
  const saved = useRef(null);

  useLayoutEffect(() => {
    saved.current = {
      position: camera.position.clone(),
      up: camera.up.clone(),
      near: camera.near,
      far: camera.far,
      target: controls ? controls.target.clone() : null,
    };
    return () => {
      const s = saved.current;
      if (!s) return;
      camera.position.copy(s.position);
      camera.up.copy(s.up);
      camera.near = s.near;
      camera.far = s.far;
      camera.updateProjectionMatrix();
      if (controls && s.target) {
        controls.target.copy(s.target);
        controls.update();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const height = data.box.max.z - data.box.min.z;
    const fov = ((camera.fov || 45) * Math.PI) / 180;
    const distance = Math.max(20, ((height / 2) * CAMERA_FIT) / Math.tan(fov / 2));
    camera.up.set(0, 0, 1);
    camera.position.copy(plane.point).addScaledVector(plane.along, -distance);
    camera.near = 0.5;
    camera.far = 2000;
    camera.updateProjectionMatrix();
    camera.lookAt(plane.point);
    if (controls) {
      controls.target.copy(plane.point);
      controls.update();
    }
  }, [camera, controls, data, plane]);

  return null;
}

export function SliceScene({ slice, showUpper = true, showLower = true }) {
  const { data, cut } = slice;
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const before = gl.localClippingEnabled;
    gl.localClippingEnabled = true;
    return () => {
      gl.localClippingEnabled = before;
    };
  }, [gl]);

  // one wall shared by all cut teeth; it keeps the part in front of it
  const clip = useMemo(() => new THREE.Plane(), []);
  clip.normal.copy(cut.plane.along);
  clip.constant = -cut.plane.along.dot(cut.plane.point);

  const materials = useMemo(() => {
    const whole = new THREE.MeshStandardMaterial({ color: TOOTH_COLOR, side: THREE.DoubleSide });
    const front = new THREE.MeshStandardMaterial({ color: TOOTH_COLOR, side: THREE.FrontSide, clippingPlanes: [clip] });
    const inside = (color) =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: color, // the cut face is lit from inside, so it stays bright
        emissiveIntensity: 0.35,
        side: THREE.BackSide,
        clippingPlanes: [clip],
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
    return { whole, front, upper: inside(UPPER_CUT_COLOR), lower: inside(LOWER_CUT_COLOR) };
  }, [clip]);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  const shown = (jaw) => (jaw === "upper" ? showUpper : showLower);

  return (
    <group>
      <SliceCamera data={data} plane={cut.plane} />
      {data.teeth.map((t) => {
        const state = cut.state[t.name];
        if (state === "hidden" || !shown(t.jaw)) return null;
        const matrixProps = t.matrix ? { matrix: t.matrix, matrixAutoUpdate: false } : {};
        if (state !== "cut") {
          return <mesh key={t.jaw + t.name} geometry={t.geo} material={materials.whole} {...matrixProps} />;
        }
        return (
          <group key={t.jaw + t.name}>
            <mesh geometry={t.geo} material={materials.front} {...matrixProps} />
            <mesh geometry={t.geo} material={materials[t.jaw]} {...matrixProps} />
          </group>
        );
      })}
      {["upper", "lower"].map((jaw) =>
        shown(jaw) && cut.outline[jaw].length >= 2 ? (
          <Line
            key={jaw + "-outline"}
            points={cut.outline[jaw]}
            segments
            color={OUTLINE_COLOR}
            lineWidth={2}
            depthTest={false}
            renderOrder={10}
          />
        ) : null
      )}
    </group>
  );
}

// ---------------- top-left tooth numbers + slider at the bottom (on top of the 3D view) ----------------

export function SliceControls({ value, onChange, onExit, cut }) {
  const upper = cut ? cut.upper.join(", ") : "";
  const lower = cut ? cut.lower.join(", ") : "";
  return (
    <>
      <div style={styles.numbers}>
        <div title="Upper jaw (maxillary): tooth number the wall goes through">
          MAX : <b style={styles.number}>{upper}</b>
        </div>
        <div title="Lower jaw (mandibular): tooth number the wall goes through">
          MAND : <b style={styles.number}>{lower}</b>
        </div>
      </div>

      <div style={styles.sliderBox} onPointerDown={(e) => e.stopPropagation()}>
        <div style={styles.sliderRow}>
          <div style={styles.track}>
            <div style={{ ...styles.valueBubble, left: `calc(${value}% + ${8 - value * 0.16}px)` }}>
              {value.toFixed(1)}
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={value}
              onChange={(e) => onChange(Number(e.target.value))}
              style={styles.range}
            />
          </div>
          <button style={styles.exit} onClick={onExit}>
            Exit
          </button>
        </div>
        <div style={styles.hint}>Drag the slider to move the cutting wall along the teeth (left back teeth → front → right back teeth)</div>
      </div>
    </>
  );
}

// ---------------- right side panel: upper and lower arch seen from the biting side ----------------

// fits an orthographic camera to one jaw, looking at its biting side
function TopFit({ box, upper }) {
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    // upper jaw: seen from below, front teeth at the top; lower jaw: seen from above, front teeth at the bottom
    // (the front of the mouth is on the -Y side)
    camera.up.set(0, upper ? -1 : 1, 0);
    camera.position.set(c.x, c.y, c.z + (upper ? -200 : 200));
    camera.near = 1;
    camera.far = 1000;
    camera.zoom = Math.min(size.width / (s.x * 1.15), size.height / (s.y * 1.15));
    camera.lookAt(c);
    camera.updateProjectionMatrix();
  }, [camera, size, box, upper]);
  return null;
}

function ArchView({ data, jaw, cut }) {
  const teeth = data.teeth.filter((t) => t.jaw === jaw);
  const box = data.boxes[jaw];
  const upper = jaw === "upper";

  // red line where the wall is, shown while the wall is over this jaw's teeth (or a gap between them)
  let line = null;
  if (cut && teeth.length) {
    const ss = teeth.map((t) => t.s);
    const from = Math.min(...ss) - 5;
    const to = Math.max(...ss) + 5;
    if (cut.plane.s >= from && cut.plane.s <= to) {
      const z = upper ? box.min.z - 2 : box.max.z + 2; // on the side the camera looks from
      const p = cut.plane.point.clone().setZ(z);
      line = [p.clone().addScaledVector(cut.plane.across, -PANEL_LINE_HALF_MM), p.clone().addScaledVector(cut.plane.across, PANEL_LINE_HALF_MM)];
    }
  }

  return (
    <Canvas orthographic camera={{ position: [0, 0, 200], zoom: 5 }} style={{ background: "#f7f7f8" }}>
      <ambientLight intensity={0.55} />
      <directionalLight position={[0, 0, upper ? -100 : 100]} intensity={1.1} />
      <hemisphereLight args={["#ffeedd", "#888888", 0.25]} />
      <TopFit box={box} upper={upper} />
      {teeth.map((t) => (
        <mesh key={t.name} geometry={t.geo} {...(t.matrix ? { matrix: t.matrix, matrixAutoUpdate: false } : {})}>
          <meshStandardMaterial color={TOOTH_COLOR} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {line && <Line points={line} color={OUTLINE_COLOR} lineWidth={2.5} depthTest={false} renderOrder={10} />}
    </Canvas>
  );
}

export function SlicePanel({ data, cut, top = 16 }) {
  const hasUpper = data.teeth.some((t) => t.jaw === "upper");
  const hasLower = data.teeth.some((t) => t.jaw === "lower");
  return (
    <div style={{ ...styles.panel, top }} onPointerDown={(e) => e.stopPropagation()}>
      {hasUpper && (
        <div style={styles.card}>
          <div style={styles.cardTitle}>
            Maxillary <span style={styles.cardSub}>(upper jaw)</span>
          </div>
          <div style={styles.cardView}>
            <ArchView data={data} jaw="upper" cut={cut} />
          </div>
        </div>
      )}
      {hasLower && (
        <div style={styles.card}>
          <div style={styles.cardTitle}>
            Mandibular <span style={styles.cardSub}>(lower jaw)</span>
          </div>
          <div style={styles.cardView}>
            <ArchView data={data} jaw="lower" cut={cut} />
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  numbers: {
    position: "absolute",
    // top: 16,
    // left: 20,
    top: 4,
    right: 16,
    width: 280,
    fontSize: 15,
    lineHeight: 1.7,
    color: "#ffffff",
    fontFamily: "Roboto, Arial, sans-serif",
    pointerEvents: "none",
    userSelect: "none",
    zIndex: 5,
  },
  number: { color: PURPLE, fontSize: 16 },
  sliderBox: {
    position: "absolute",
    left: "calc((100% - 300px) / 2)", // middle of the space left of the side panel
    bottom: 20,
    width: "min(640px, calc(100% - 360px))",
    transform: "translateX(-50%)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 8,
    zIndex: 6,
    fontFamily: "Roboto, Arial, sans-serif",
  },
  sliderRow: { display: "flex", alignItems: "center", gap: 12, width: "100%" },
  track: {
    position: "relative",
    flex: 1,
    padding: "6px 10px",
    background: "#fff",
    border: "1px solid #ddd",
    borderRadius: 20,
  },
  range: { width: "100%", margin: 0, accentColor: PURPLE, cursor: "pointer", display: "block" },
  valueBubble: {
    position: "absolute",
    top: -22,
    transform: "translateX(-50%)",
    fontSize: 12,
    color: "#ffffff",
    pointerEvents: "none",
    whiteSpace: "nowrap",
  },
  exit: {
    padding: "6px 18px",
    fontSize: 13,
    background: "#fff",
    color: "#222",
    border: "1px solid #d0d0d0",
    borderRadius: 4,
    cursor: "pointer",
  },
  hint: { fontSize: 12, color: "#888", textAlign: "center" },
  panel: {
    position: "absolute",
    right: 16,
    bottom: 16,
    width: 280,
    display: "flex",
    flexDirection: "column",
    gap: 12,
    zIndex: 7,
    fontFamily: "Roboto, Arial, sans-serif",
  },
  card: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    background: "#fff",
    borderRadius: 6,
    boxShadow: "0 2px 10px rgba(0, 0, 0, 0.15)",
    overflow: "hidden",
  },
  cardTitle: { padding: "10px 14px", fontSize: 14, fontWeight: 600, color: "#222", borderBottom: "1px solid #eee" },
  cardSub: { fontWeight: 400, color: "#888", fontSize: 12 },
  cardView: { flex: 1, minHeight: 0, position: "relative" },
};
