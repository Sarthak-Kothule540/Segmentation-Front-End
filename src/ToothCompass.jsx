// ---------------- Compass: move one tooth by hand on Final Position (used by Viewer.jsx) ----------------
// ToothPicker: a click on a tooth selects it (a click on the gum or on the empty background unselects).
// ToothCompass: drawn on the selected tooth, in the tooth's own directions:
//   - 3 pairs of arrows: drag one to slide the tooth along that direction (mesial/distal, buccal/lingual, up/down)
//   - 3 rings: drag one to turn the tooth around that direction (torque, angulation, rotation)
// Every drag gives a small move (a THREE.Matrix4 in world space) to onMove; App adds it to the tooth.

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { Line, Html } from "@react-three/drei";

// one color per axis: X = mesial/distal (red), Y = buccal/lingual (green), Z = up/down (blue)
// a ring has the color of the axis it turns around
const AXIS_COLORS = ["#e53935", "#43a047", "#1e6fe8"];
const COMPASS_ACTIVE_COLOR = "#ffd400"; // the arrow / ring under the mouse or being dragged (yellow)
const COMPASS_OPACITY = 0.9;
const RING_RADIUS_MM = 6.5; // size of the rings (mm)
const RING_TUBE_MM = 0.16; // thickness of a ring line (mm)
const RING_GRAB_MM = 0.9; // invisible thicker ring around it, so it is easy to grab (mm)
const ARROW_DIST_MM = 9; // the arrow heads sit this far from the crown center (mm)
const ARROW_LENGTH_MM = 2.6; // length of one arrow head (mm)
const ARROW_RADIUS_MM = 0.9; // half width of one arrow head (mm)
const VALUE_GAP_MM = 3.5; // the value label sits this far past an arrow head / outside a ring (mm)
// which number of the Movement table each handle shows (movement.js readMovement order:
// 0 up/down, 1 mesial/distal, 2 buccal/lingual, 3 rotation, 4 torque, 5 angulation)
const ARROW_VALUE = [1, 2, 0]; // X arrows -> mesial/distal, Y arrows -> buccal/lingual, Z arrows -> up/down
const RING_VALUE = [4, 5, 3]; // X ring -> torque, Y ring -> angulation, Z ring -> rotation
const CLICK_PX = 5; // a mouse press that moves more than this is a turn of the model, not a click

// a press on the compass must not also select / unselect a tooth (ToothPicker reads this)
const compassPress = { active: false };

const noRaycast = () => null;
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

// mouse position -> ray from the camera
function rayFromMouse(e, el, camera, raycaster) {
  const r = el.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray;
}

// arrows: the point on the line (c + t * a) closest to the mouse ray -> t, or null when looking straight along the line
function lineParam(ray, c, a) {
  const w0 = c.clone().sub(ray.origin);
  const b = a.dot(ray.direction);
  const denom = 1 - b * b;
  if (denom < 1e-4) return null;
  return (b * ray.direction.dot(w0) - a.dot(w0)) / denom;
}

// rings: where the mouse ray meets the ring's plane, as a vector from the center (null when the ring is seen edge-on)
function planeVector(ray, c, a) {
  const denom = ray.direction.dot(a);
  if (Math.abs(denom) < 1e-4) return null;
  const s = c.clone().sub(ray.origin).dot(a) / denom;
  if (s < 0) return null;
  return ray.origin.clone().addScaledVector(ray.direction, s).sub(c);
}

// signed angle from u to v around axis a (radians)
const angleAround = (u, v, a) => Math.atan2(u.clone().cross(v).dot(a), u.dot(v));

// ---------- selecting a tooth ----------

function isShown(obj) {
  for (let o = obj; o; o = o.parent) if (!o.visible) return false;
  return true;
}

// active: Final Position view; onPick(partName) for a tooth, onPick(null) for the gum or the background
export function ToothPicker({ modelRef, active, onPick }) {
  const { gl, camera } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);

  useEffect(() => {
    if (!active) return;
    const el = gl.domElement;
    let down = null;
    const onDown = (e) => {
      down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
    };
    const onUp = (e) => {
      if (!down || e.button !== 0) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > CLICK_PX || compassPress.active) return;
      if (!modelRef.current) return;
      rayFromMouse(e, el, camera, raycaster);
      const hits = raycaster.intersectObject(modelRef.current, true);
      const hit = hits.find((h) => h.object.userData && h.object.userData.measure && isShown(h.object));
      const part = hit ? hit.object.userData.part : null;
      const gum = !part || /gum|modelwithbase/i.test(part);
      if (onPick) onPick(gum ? null : part);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
    };
  }, [active, gl, camera, raycaster, modelRef, onPick]);

  return null;
}

// ---------- the compass ----------

// frame: { center: Vector3, axes: [mesial, buccal, occlusal] } (compassFrame in movement.js)
// onMove(deltaMatrix): one small step of the drag, in world space
// onDragStart(): an arrow or ring was pressed (App starts a new Undo step there)
export function ToothCompass({ frame, show = true, onMove, onDragStart }) {
  const { gl, camera, controls } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const [hover, setHover] = useState(null); // "a0+" / "r1" ... the handle under the mouse
  const [dragKey, setDragKey] = useState(null); // the handle being dragged
  const [drag, setDrag] = useState(null); // { kind, i, start, dir }: for the value label and the line while dragging
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const coneGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(ARROW_RADIUS_MM, ARROW_LENGTH_MM, 20);
    g.translate(0, ARROW_LENGTH_MM / 2, 0); // the base at 0, the tip at +Y
    return g;
  }, []);
  const coneGrabGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(ARROW_RADIUS_MM * 1.8, ARROW_LENGTH_MM * 1.5, 8);
    g.translate(0, (ARROW_LENGTH_MM * 1.5) / 2 - ARROW_LENGTH_MM * 0.25, 0);
    return g;
  }, []);
  const ringGeo = useMemo(() => new THREE.TorusGeometry(RING_RADIUS_MM, RING_TUBE_MM, 8, 96), []);
  const ringGrabGeo = useMemo(() => new THREE.TorusGeometry(RING_RADIUS_MM, RING_GRAB_MM, 6, 64), []);
  useEffect(
    () => () => [coneGeo, coneGrabGeo, ringGeo, ringGrabGeo].forEach((g) => g.dispose()),
    [coneGeo, coneGrabGeo, ringGeo, ringGrabGeo]
  );

  // stop the drag if the compass goes away in the middle of it
  const stopRef = useRef(null);
  useEffect(() => () => stopRef.current && stopRef.current(), []);

  if (!frame) return null;
  const { center, axes, reading } = frame;

  const startDrag = (e, kind, i, key, sign = 1) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();
    if (controls) controls.enabled = false; // the model does not turn while the tooth is dragged
    compassPress.active = true;
    if (onDragStart) onDragStart();
    setDragKey(key);

    const el = gl.domElement;
    const c0 = center.clone();
    const a0 = axes[i].clone();
    let last =
      kind === "move"
        ? lineParam(rayFromMouse(e.nativeEvent, el, camera, raycaster), c0, a0)
        : planeVector(rayFromMouse(e.nativeEvent, el, camera, raycaster), c0, a0);
    // arrows: the label goes past the grabbed arrow head; rings: next to the point where the ring was grabbed
    const dir = kind === "move" ? a0.clone().multiplyScalar(sign) : last && last.lengthSq() > 1e-6 ? last.clone().normalize() : null;
    setDrag({ kind, i, start: c0, dir });

    const onPointerMove = (ev) => {
      const ray = rayFromMouse(ev, el, camera, raycaster);
      if (kind === "move") {
        const t = lineParam(ray, c0, a0);
        if (t === null) return;
        if (last === null) {
          last = t;
          return;
        }
        const dt = t - last;
        last = t;
        if (dt !== 0) onMoveRef.current(new THREE.Matrix4().makeTranslation(a0.x * dt, a0.y * dt, a0.z * dt));
      } else {
        const v = planeVector(ray, c0, a0);
        if (!v || v.lengthSq() < 1e-6) return;
        if (!last) {
          last = v;
          return;
        }
        const ang = angleAround(last, v, a0);
        last = v;
        if (ang !== 0) {
          // turn around the axis through the crown center
          const m = new THREE.Matrix4()
            .makeTranslation(c0.x, c0.y, c0.z)
            .multiply(new THREE.Matrix4().makeRotationAxis(a0, ang))
            .multiply(new THREE.Matrix4().makeTranslation(-c0.x, -c0.y, -c0.z));
          onMoveRef.current(m);
        }
      }
    };
    const stop = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stop);
      if (controls) controls.enabled = true;
      compassPress.active = false;
      stopRef.current = null;
      setDragKey(null);
      setDrag(null);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", stop);
    stopRef.current = stop;
  };

  const handlers = (kind, i, key, sign) => ({
    onPointerDown: (e) => startDrag(e, kind, i, key, sign),
    onPointerOver: (e) => {
      e.stopPropagation();
      setHover(key);
      gl.domElement.style.cursor = "grab";
    },
    onPointerOut: () => {
      setHover((h) => (h === key ? null : h));
      gl.domElement.style.cursor = "";
    },
  });

  const material = (key, i) => (
    <meshBasicMaterial
      color={dragKey === key || (!dragKey && hover === key) ? COMPASS_ACTIVE_COLOR : AXIS_COLORS[i]}
      transparent
      opacity={COMPASS_OPACITY}
      depthTest={false} // always on top, so it can be grabbed even behind other teeth
      depthWrite={false}
    />
  );
  const grabMaterial = <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />;

  return (
    <group visible={show}>
      {axes.map((a, i) => {
        const ringQ = new THREE.Quaternion().setFromUnitVectors(Z, a);
        const rKey = "r" + i;
        return (
          <group key={i}>
            {/* ring: turn around this axis */}
            <group position={center} quaternion={ringQ}>
              <mesh geometry={ringGeo} renderOrder={30} raycast={noRaycast}>
                {material(rKey, i)}
              </mesh>
              {show && <mesh geometry={ringGrabGeo} renderOrder={30} {...handlers("turn", i, rKey)}>{grabMaterial}</mesh>}
            </group>

            {/* two arrow heads: slide along this axis */}
            {[1, -1].map((sign) => {
              const dir = a.clone().multiplyScalar(sign);
              const pos = center.clone().addScaledVector(dir, ARROW_DIST_MM);
              const q = new THREE.Quaternion().setFromUnitVectors(Y, dir);
              const aKey = "a" + i;
              return (
                <group key={sign} position={pos} quaternion={q}>
                  <mesh geometry={coneGeo} renderOrder={31} raycast={noRaycast}>
                    {material(aKey, i)}
                  </mesh>
                  {show && <mesh geometry={coneGrabGeo} renderOrder={31} {...handlers("move", i, aKey, sign)}>{grabMaterial}</mesh>}
                </group>
              );
            })}
          </group>
        );
      })}

      {/* while dragging: the value from Initial Position (mm or degrees) next to the handle,
          and for an arrow a dashed line from where the crown center was when the drag started */}
      {show && drag && reading && <DragValue drag={drag} center={center} reading={reading} />}
    </group>
  );
}

// the value label (and the line for arrows) shown while an arrow or ring is dragged
function DragValue({ drag, center, reading }) {
  const color = AXIS_COLORS[drag.i];
  const index = drag.kind === "move" ? ARROW_VALUE[drag.i] : RING_VALUE[drag.i];
  const value = reading.values[index];
  const text =
    drag.kind === "move" ? `${value.toFixed(2)} mm ${reading.letters[index]}` : `${value.toFixed(1)}° ${reading.letters[index]}`;
  const dist = drag.kind === "move" ? ARROW_DIST_MM + ARROW_LENGTH_MM + VALUE_GAP_MM : RING_RADIUS_MM + VALUE_GAP_MM;
  const labelPos = drag.dir ? center.clone().addScaledVector(drag.dir, dist) : center;
  const moved = drag.start.distanceTo(center) > 0.01;
  return (
    <>
      {drag.kind === "move" && moved && (
        <Line
          points={[drag.start, center]}
          color={color}
          lineWidth={2}
          dashed
          dashSize={0.5}
          gapSize={0.3}
          depthTest={false}
          renderOrder={32}
        />
      )}
      <Html position={labelPos} center style={{ pointerEvents: "none" }} zIndexRange={[20, 0]}>
        <div
          style={{
            padding: "3px 8px",
            background: "#fff",
            border: `2px solid ${color}`,
            borderRadius: 4,
            fontSize: 13,
            fontWeight: 700,
            fontFamily: "Roboto, Arial, sans-serif",
            color: "#222",
            whiteSpace: "nowrap",
            boxShadow: "0 1px 4px rgba(0, 0, 0, 0.25)",
            userSelect: "none",
          }}
        >
          {text}
        </div>
      </Html>
    </>
  );
}
