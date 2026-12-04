// ---------------- Smoothing (Carving Knife): the brush on the model (used by Viewer.jsx) ----------------
// While the Smoothing panel is open:
//   - a click on a tooth selects it (it turns yellow, the other teeth are see-through)
//   - with a tool chosen (Pull / Intrude / Smooth), a round circle follows the mouse on the selected tooth
//     (purple); press and drag to work on the surface (the circle turns red). The model does not turn meanwhile.
//   - dragging anywhere else still turns / moves the model as usual
// The shape change itself is in sculpt.js. App keeps the copies of the changed teeth, Undo / Redo, Save / Cancel.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useThree, useFrame } from "@react-three/fiber";
import { sculptStamp, sculptRefresh } from "./sculpt.js";

const BRUSH_COLOR = "#6a4fd8"; // circle over the tooth (purple)
const BRUSH_ACTIVE_COLOR = "#e0343f"; // circle while the mouse is pressed (red)
const CLICK_PX = 5; // a press that moves more than this is a turn of the model, not a click

const isTooth = (part) => !!part && !/gum|modelwithbase/i.test(part);

function isShown(obj) {
  for (let o = obj; o; o = o.parent) if (!o.visible) return false;
  return true;
}

// sculpt: { tool, size, strength, part, onSelect(part), onStrokeStart(part), onStrokeEnd(part), onNeedTooth() }
export function SmoothingTool({ modelRef, sculpt }) {
  const { gl, camera, controls } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ring = useRef();
  const state = useRef({ stroking: false, mouse: null, down: null });
  const sculptRef = useRef(sculpt);
  sculptRef.current = sculpt;

  // the circle: a thin ring of radius 1, scaled to the brush size
  const ringGeo = useMemo(() => new THREE.RingGeometry(0.9, 1, 64), []);
  useEffect(() => () => ringGeo.dispose(), [ringGeo]);

  const active = !!sculpt;

  // the mesh of the selected tooth (the copy that is being changed)
  const selectedMesh = () => {
    const s = sculptRef.current;
    if (!s || !s.part || !modelRef.current) return null;
    let found = null;
    modelRef.current.traverse((o) => {
      if (!found && o.isMesh && o.userData && o.userData.part === s.part && isShown(o)) found = o;
    });
    return found;
  };

  const setRay = (clientX, clientY) => {
    const r = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  };

  // where the mouse ray meets the selected tooth: { mesh, point (world), normal (world), local, localNormal }
  const toothHit = (clientX, clientY) => {
    const mesh = selectedMesh();
    if (!mesh) return null;
    setRay(clientX, clientY);
    const hit = raycaster.intersectObject(mesh, false)[0];
    if (!hit || !hit.face) return null;
    const localNormal = hit.face.normal.clone();
    // make the normal face the camera (the teeth are drawn from both sides)
    const worldNormal = localNormal.clone().transformDirection(mesh.matrixWorld);
    if (worldNormal.dot(raycaster.ray.direction) > 0) {
      worldNormal.negate();
      localNormal.negate();
    }
    return { mesh, point: hit.point, normal: worldNormal, local: mesh.worldToLocal(hit.point.clone()), localNormal };
  };

  const placeRing = (hit) => {
    const m = ring.current;
    if (!m) return;
    const s = sculptRef.current;
    if (!hit || !s || !s.tool) {
      m.visible = false;
      return;
    }
    m.visible = true;
    m.position.copy(hit.point).addScaledVector(hit.normal, 0.02);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.normal);
    m.scale.setScalar(s.size);
    m.material.color.set(state.current.stroking ? BRUSH_ACTIVE_COLOR : BRUSH_COLOR);
  };

  useEffect(() => {
    if (!active) return;
    const el = gl.domElement;
    const st = state.current;

    const onDown = (e) => {
      if (e.button !== 0 || e.target !== el) return;
      const s = sculptRef.current;
      st.down = { x: e.clientX, y: e.clientY };
      if (!s || !s.tool || !s.part) return;
      const hit = toothHit(e.clientX, e.clientY);
      if (!hit) return; // not on the selected tooth: turn the model as usual
      st.stroking = true;
      st.mouse = { x: e.clientX, y: e.clientY };
      if (controls) controls.enabled = false; // the model does not turn while the brush works
      if (s.onStrokeStart) s.onStrokeStart(s.part);
      placeRing(hit);
    };
    const onMove = (e) => {
      if (st.stroking) st.mouse = { x: e.clientX, y: e.clientY };
      const s = sculptRef.current;
      if (!s || !s.tool || e.target !== el) {
        if (!st.stroking) placeRing(null);
        return;
      }
      placeRing(toothHit(e.clientX, e.clientY));
    };
    const onUp = (e) => {
      if (e.button !== 0) return;
      const s = sculptRef.current;
      if (st.stroking) {
        st.stroking = false;
        st.mouse = null;
        st.down = null;
        if (controls) controls.enabled = true;
        const mesh = selectedMesh();
        if (mesh) sculptRefresh(mesh.geometry, true);
        if (s && s.onStrokeEnd) s.onStrokeEnd(s.part);
        placeRing(e.target === el ? toothHit(e.clientX, e.clientY) : null);
        return;
      }
      // a click (no drag) on a tooth selects it
      const down = st.down;
      st.down = null;
      if (!down || e.target !== el || !s || !modelRef.current) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_PX) return;
      setRay(e.clientX, e.clientY);
      const hits = raycaster.intersectObject(modelRef.current, true);
      const h = hits.find((x) => x.object.userData && isTooth(x.object.userData.part) && isShown(x.object));
      if (h && h.object.userData.part !== s.part && s.onSelect) s.onSelect(h.object.userData.part);
    };
    const onLeave = () => {
      if (!st.stroking) placeRing(null);
    };

    window.addEventListener("pointerdown", onDown, true); // capture: runs before the camera controls
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointerleave", onLeave);
      if (st.stroking && controls) controls.enabled = true;
      st.stroking = false;
      if (ring.current) ring.current.visible = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, gl, camera, controls, raycaster, modelRef]);

  // hide the circle when the tool is switched off / another tooth is chosen
  useEffect(() => {
    if (ring.current && (!sculpt || !sculpt.tool)) ring.current.visible = false;
  }, [sculpt]);

  // while the mouse is held: one brush dab every frame where the mouse ray meets the tooth now
  useFrame(() => {
    const st = state.current;
    const s = sculptRef.current;
    if (!st.stroking || !st.mouse || !s || !s.tool) return;
    const hit = toothHit(st.mouse.x, st.mouse.y);
    if (!hit) return;
    if (sculptStamp(hit.mesh.geometry, hit.local, hit.localNormal, s.tool, s.size, s.strength)) {
      sculptRefresh(hit.mesh.geometry, false);
    }
    placeRing(hit);
  });

  if (!active) return null;
  return (
    <mesh ref={ring} geometry={ringGeo} visible={false} renderOrder={20} raycast={() => null}>
      <meshBasicMaterial color={BRUSH_COLOR} side={THREE.DoubleSide} depthTest={false} depthWrite={false} transparent toneMapped={false} />
    </mesh>
  );
}
