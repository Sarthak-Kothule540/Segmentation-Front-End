
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useThree, useFrame} from "@react-three/fiber";
// import { TrackballControls } from "@react-three/drei";
import { TrackballControls, Line, Html } from "@react-three/drei";
import { removeTeeth } from "./gumUtils.js";
import { makeOcclusionGeometry, makeContactPatch } from "./occlusion.js";
import { MeasureOverlay, MeasurePicker } from "./MeasureView.jsx";
import { ToothCompass, ToothPicker } from "./ToothCompass.jsx";
import { SliceScene } from "./OcclusionSlice.jsx";

import { SmoothingTool } from "./SmoothingTool.jsx";


// ---- Colors and sizes ----
const JAW_COLOR = "#F7E0C5"; //  raw scan
const GUM_COLOR = "#D47575"; // gum after Segment
const TEETH_COLOR = "#EEDBD8"; // teeth after Segment
const SELECTED_TOOTH_COLOR = "#F5D49A"; // Compass: the tooth that was clicked on Final Position
const FADE_OPACITY = 0.6; // Smoothing: how see-through the other teeth and the gum are (0 = invisible, 1 = solid)
const LINE_COLOR = "green"; // LAT spline
const HANDLE_COLOR = "#4a5cff"; // editable points

const TRIMLINE_COLOR = "green"; // trimline (Generate Trimline)
const TRIMLINE_RADIUS = 0.15; // thickness of the trimline (mm)

const TRIMLINE_HANDLE_COLOR = "#800080"; 
const TRIMLINE_HANDLE_RADIUS = 0.35; // size of those points (mm)

const TRIM_MODEL_COLOR = "#F7E0C5"; // Trim Model result
const BASE_MODEL_COLOR = "#F7E0C5"; // Add Base result

const MODEL_WITH_BASE_COLOR = GUM_COLOR; // the whole model with base (Segment view)

const LABEL_COLOR = "#705bd1"; // line and bubble of the tooth numbers

// one color for each tooth position (1 to 8); the other side of the jaw is a bit darker
const TOOTH_PALETTE = ["#5b8be0", "#a37be0", "#e875b4", "#6cc04a", "#35a7a3", "#e8845f", "#4a4fb5", "#9a8a5a"];

// color of one tooth from its file name, e.g. "11.stl"
function toothColor(fileName) {
  const m = fileName.match(/(\d)(\d)/);
  if (!m) return TEETH_COLOR;
  const quadrant = Number(m[1]);
  const position = Number(m[2]);
  const color = new THREE.Color(TOOTH_PALETTE[(position + 7) % 8]);
  if (quadrant === 2 || quadrant === 3) color.multiplyScalar(0.8);
  return color;
}




const TUBE_RADIUS = 0.08; // thickness of the spline line (mm)
const HANDLE_RADIUS = 0.3; // size of the editable points (mm)
const SPLINE_SAMPLES = 200; // smoothness of the spline

// ---- Start view settings ----
const FRONT_DIRECTION = -1; // -1 = camera on the -Y side, 1 = camera on the +Y side
const CAMERA_UP = [0, 0, 1]; // Z is up in your scans
const FIT_MARGIN = 1.1; // smaller = closer
const LINES_ALWAYS_VISIBLE = false; // true = lines and points are drawn even where they are inside the surface

const noRaycast = () => null; // makes an object "invisible" for mouse picking
const meshRaycast = THREE.Mesh.prototype.raycast; // normal picking

// Gum.stl is gum, every other file (11.stl, 12.stl, ...) is a tooth
// const isGum = (fileName) => fileName.toLowerCase().includes("gum");
// const isGum = (fileName) => /gum|modelwithbase/i.test(fileName);

const isGum = (fileName) => fileName.toLowerCase().includes("gum");
const isModelWithBase = (fileName) => /modelwithbase/i.test(fileName);
const IDENTITY_MATRIX = new THREE.Matrix4(); // tooth not moved (all views except Staging)
// ---------------- One jaw: the raw scan, or the separated gum and teeth ----------------
// function Jaw({ geo, parts, colored, showTeeth, showGum, active, dragging, onMoveDrag }) {
//   // after Segment: gum and every tooth with their own color and their own visibility
//   if (parts && parts.length > 0) {
//     return (
//       <>
//         {parts.map((p) => (
//           <mesh
//             key={p.name}
//             geometry={p.geo}
//             visible={isGum(p.name) ? showGum : showTeeth}
//           >
//             {/* <meshStandardMaterial color={isGum(p.name) ? GUM_COLOR : TEETH_COLOR} /> */}
//               {/* <meshStandardMaterial
//               color={isGum(p.name) ? GUM_COLOR : colored ? toothColor(p.name) : TEETH_COLOR}
//             /> */}
//             <meshStandardMaterial color={isGum(p.name) ? GUM_COLOR : TEETH_COLOR} />
//           </mesh>
//         ))}
//       </>
//     );
//   }

//   if (!geo) return null;

//   // before Segment: the raw scan
//   return (
//     <mesh
//       geometry={geo}
//       // the scan blocks clicks on points that are behind it
//       onPointerDown={(e) => e.stopPropagation()}
//       // while a point is dragged, it follows the surface under the mouse
//       onPointerMove={
//         dragging && active
//           ? (e) => {
//               e.stopPropagation();
//               onMoveDrag(e.point);
//             }
//           : undefined
//       }
//     >
//       <meshStandardMaterial
//         color={JAW_COLOR}
//         polygonOffset
//         polygonOffsetFactor={1}
//         polygonOffsetUnits={1}
//       />
//     </mesh>
//   );
// }



// Makes a gum-only copy of the model with base by removing the triangles
// whose 3 corners are all corners of a tooth mesh.


// function Jaw({ geo, parts, showTeeth, showGum, active, dragging, onMoveDrag }) {
//   // while a point is dragged, it follows the surface under the mouse
//   const moveHandler =
//     dragging && active
//       ? (e) => {
//           e.stopPropagation();
//           onMoveDrag(e.point);
//         }
//       : undefined;

//   // after Segment: gum and every tooth with their own visibility
//   if (parts && parts.length > 0) {
//     // true when the model with base is among the parts
// const hasWhole = parts.some((p) => isModelWithBase(p.name));
//     return (
//       <>
//         {parts.map((p) => {
//           // const gum = isGum(p.name);
//           // const visible = gum ? showGum : showTeeth;
//          const gum = isGum(p.name);
// const whole = isModelWithBase(p.name);
// // the whole model has both gum and teeth, so it is hidden only when both buttons are off
// // const visible = whole ? showGum || showTeeth : gum ? showGum : showTeeth;
// // const visible = whole ? showGum : gum ? showGum : showTeeth;

// // the model with base shows only while the teeth are on; with the teeth off, the plain gum is shown instead
// const visible = whole
//   ? showGum && showTeeth
//   : gum
//   ? hasWhole
//     ? showGum && !showTeeth
//     : showGum
//   : showTeeth;
// const color = whole ? MODEL_WITH_BASE_COLOR : gum ? GUM_COLOR : TEETH_COLOR;

//           return (
//             <mesh
//               key={p.name}
//               geometry={p.geo}
//               visible={visible}
//               onPointerMove={visible ? moveHandler : undefined}
//             >
//               {/* <meshStandardMaterial color={gum ? GUM_COLOR : TEETH_COLOR} /> */}

//               {/* <meshStandardMaterial color={gum ? GUM_COLOR : TEETH_COLOR} side={THREE.DoubleSide} /> */}
//               <meshStandardMaterial
//             //  color={gum ? GUM_COLOR : TEETH_COLOR}
//              color={color}
//              side={THREE.DoubleSide}
//              polygonOffset
//             //  polygonOffsetFactor={8}
//             //  polygonOffsetUnits={8}
           
//           polygonOffsetFactor={whole ? 20 : 8}
//           polygonOffsetUnits={whole ? 20 : 8}
//            />

//             </mesh>
//           );
//         })}
//       </>
//     );
//   }

//   if (!geo) return null;

//   // before Segment: the raw scan
//   return (
//     <mesh
//       geometry={geo}
//       // the scan blocks clicks on points that are behind it
//       onPointerDown={(e) => e.stopPropagation()}
//       onPointerMove={moveHandler}
//     >
//       <meshStandardMaterial
//         color={JAW_COLOR}
//         side={THREE.DoubleSide}
//         polygonOffset
//         polygonOffsetFactor={25}
//         polygonOffsetUnits={25}
//       />
//     </mesh>
//   );
// }


// function Jaw({ geo, parts, showTeeth, showGum, active, dragging, onMoveDrag, occlusion }) {
// function Jaw({ geo, parts, showTeeth, showGum, active, dragging, onMoveDrag, occlusion, selectedPart = null }) {
 function Jaw({ geo, parts, showTeeth, showGum, active, dragging, onMoveDrag, occlusion, selectedPart = null, fadeOthers = false }) {
  // Occlusion on: a vertex-colored copy of every tooth that comes close to the other jaw
  const occlusionGeos = useMemo(() => {
    if (!occlusion || !parts) return null;
    const map = {};
    for (const p of parts) {
      const d = occlusion.distances[p.name];
      if (d && d.length === p.geo.attributes.position.count) {
        map[p.name] = {
          geo: makeOcclusionGeometry(p.geo, d, TEETH_COLOR),
          patch: makeContactPatch(p.geo, d, occlusion.nearest && occlusion.nearest[p.name]), // contact areas lifted so the other jaw does not hide them
        };
      }
    }
    return map;
  }, [occlusion, parts]);

  const moveHandler =
    dragging && active
      ? (e) => {
          e.stopPropagation();
          onMoveDrag(e.point);
        }
      : undefined;

  const whole = parts ? parts.find((p) => isModelWithBase(p.name)) : null;

  // gum + base without the teeth (built once per result)
  const gumOnlyGeo = useMemo(() => {
    if (!whole || !parts) return null;
    const teeth = parts.filter((p) => !isGum(p.name) && !isModelWithBase(p.name)).map((p) => p.geo);
    return removeTeeth(whole.geo, teeth);
  }, [whole, parts]);

  if (parts && parts.length > 0) {
    return (
      <>
        {/* gum with base, no teeth */}
        {whole && gumOnlyGeo && (
          <mesh
            geometry={gumOnlyGeo}
            visible={showGum && !fadeOthers}
            userData={{ measure: true, part: "gum" }} // Measurement can click on it
            onPointerMove={showGum && !fadeOthers ? moveHandler : undefined}
          >
            {/* <meshStandardMaterial
              color={GUM_COLOR}
              side={THREE.DoubleSide}
              polygonOffset
              polygonOffsetFactor={8} */}
              <meshStandardMaterial
              key={fadeOthers ? "fade" : "solid"} // Smoothing: the gum is see-through
              transparent={fadeOthers}
              opacity={fadeOthers ? FADE_OPACITY : 1}
              depthWrite={!fadeOthers}
              color={GUM_COLOR}
              side={THREE.DoubleSide}
              polygonOffset
              polygonOffsetFactor={8}
              polygonOffsetUnits={8}
            />
          </mesh>
        )}

        {parts.map((p) => {
          if (isModelWithBase(p.name)) {
            // fallback only: if the teeth could not be removed, show the whole model
            // when both buttons are on (old behaviour)
            if (gumOnlyGeo) return null;
            return (
              <mesh key={p.name} geometry={p.geo} visible={showGum && showTeeth} userData={{ measure: true, part: p.name }}>
                <meshStandardMaterial
                  color={GUM_COLOR}
                  side={THREE.DoubleSide}
                  polygonOffset
                  polygonOffsetFactor={20}
                  polygonOffsetUnits={20}
                />
              </mesh>
            );
          }

          const gum = isGum(p.name);
          // the plain Gum.stl is replaced by the gum with base
          const visible = gum ? showGum && !whole && !fadeOthers : showTeeth;
          const occ = !gum && occlusionGeos ? occlusionGeos[p.name] : null;
          const occGeo = occ ? occ.geo : null;

          return (
            <group key={p.name}>
            <mesh
              key={occGeo ? p.name + "-occlusion" : p.name}
              geometry={occGeo || p.geo}
              // Staging: the tooth is moved by its matrix (p.matrix), the geometry itself stays the same
              matrix={p.matrix || IDENTITY_MATRIX}
              matrixAutoUpdate={!p.matrix}
              visible={visible}
              onPointerMove={visible ? moveHandler : undefined}
              userData={{ measure: true, part: p.name }} // Measurement can click on it
            >
           
                 <meshStandardMaterial
                key={fadeOthers && selectedPart && p.name !== selectedPart ? "fade" : "solid"} // Smoothing: after a tooth is picked, the others are see-through
                transparent={!!(fadeOthers && selectedPart && p.name !== selectedPart)}
                opacity={fadeOthers && selectedPart && p.name !== selectedPart ? FADE_OPACITY : 1}
                depthWrite={!(fadeOthers && selectedPart && p.name !== selectedPart)}
                color={occGeo ? "#ffffff" : gum ? GUM_COLOR : p.name === selectedPart ? SELECTED_TOOTH_COLOR : TEETH_COLOR}
                vertexColors={!!occGeo}
                side={THREE.DoubleSide}
                polygonOffset
                polygonOffsetFactor={8}
                polygonOffsetUnits={8}
              />
            </mesh>
            {occ && occ.patch && (
              <mesh geometry={occ.patch} visible={visible} raycast={noRaycast} renderOrder={2}>
                <meshStandardMaterial
                  vertexColors
                  side={THREE.DoubleSide}
                  polygonOffset
                  polygonOffsetFactor={-4}
                  polygonOffsetUnits={-4}
                />
              </mesh>
            )}
            </group>
          );
        })}
      </>
    );
  }

  if (!geo) return null;

  return (
    <mesh geometry={geo} onPointerDown={(e) => e.stopPropagation()} onPointerMove={moveHandler}>
      <meshStandardMaterial
        color={JAW_COLOR}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={25}
        polygonOffsetUnits={25}
      />
    </mesh>
  );
}


// ---------------- The spline of one tooth ----------------
function LatSpline({ jaw, curve, dragging, onStartDrag }) {
  const controls = useThree((state) => state.controls);

  // smooth closed spline through the editable points, drawn as a thin tube
  const tubeGeometry = useMemo(() => {
    if (curve.points.length < 3) return null;
    const spline = new THREE.CatmullRomCurve3(curve.points, true, "centripetal");
    return new THREE.TubeGeometry(spline, SPLINE_SAMPLES, TUBE_RADIUS, 6, true);
  }, [curve.points]);

  return (
    <>
      {tubeGeometry && (
        <mesh geometry={tubeGeometry} renderOrder={10} raycast={noRaycast}>
          {/* <meshBasicMaterial color={LINE_COLOR} /> */}
          <meshBasicMaterial
         color={LINE_COLOR}
         depthTest={!LINES_ALWAYS_VISIBLE}
         />
        </mesh>
      )}

      {curve.points.map((p, i) => (
        <mesh
          key={i}
          position={p}
          renderOrder={11}
          // while dragging, the points must not block the mouse
          raycast={dragging ? noRaycast : meshRaycast}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (controls) controls.enabled = false; // stop rotating the model
            onStartDrag(jaw, curve.id, i);
          }}
          onPointerOver={() => (document.body.style.cursor = "pointer")}
          onPointerOut={() => (document.body.style.cursor = "default")}
        >
          <sphereGeometry args={[HANDLE_RADIUS, 12, 12]} />
          {/* <meshBasicMaterial color={HANDLE_COLOR} /> */}
          <meshBasicMaterial
         color={HANDLE_COLOR}
        depthTest={!LINES_ALWAYS_VISIBLE}
        />
        </mesh>
      ))}
    </>
  );
}

function LatCurves({ jaw, curves, dragging, onStartDrag }) {
  return (
    <>
      {curves.map((c) => (
        <LatSpline
          key={c.id}
          jaw={jaw}
          curve={c}
          dragging={dragging}
          onStartDrag={onStartDrag}
        />
      ))}
    </>
  );
}

// ---------------- The trimline: a curve along the gum ----------------
// function Trimline({ points }) {
//   const geometry = useMemo(() => {
//     if (!points || points.length < 2) return null;

//     // thin out very long lists, so the tube stays light (the last point is kept)
//     const step = Math.max(1, Math.ceil(points.length / 600));
//     const pts = points.filter((_, i) => i % step === 0);
//     const last = points[points.length - 1];
//     if (pts[pts.length - 1] !== last) pts.push(last);
//     if (pts.length < 2) return null;

//     // closed if the curve ends where it starts
//     const closed = pts.length > 3 && pts[0].distanceTo(last) < 0.5;
//     const curve = new THREE.CatmullRomCurve3(pts, closed, "centripetal");
//     return new THREE.TubeGeometry(curve, pts.length * 2, TRIMLINE_RADIUS, 6, closed);
//   }, [points]);

//   if (!geometry) return null;

//   return (
//     <mesh geometry={geometry} renderOrder={12} raycast={noRaycast}>
//       <meshBasicMaterial color={TRIMLINE_COLOR} />
//     </mesh>
//   );
// }


// ---------------- The trimline: a curve along the gum, with editable points ----------------
function EditableTrimline({ jaw, trimline, dragging, onStartTrimDrag }) {
  const controls = useThree((state) => state.controls);

  // smooth line through the editable points, drawn as a thin tube
  const geometry = useMemo(() => {
    if (!trimline || trimline.points.length < 3) return null;
    const curve = new THREE.CatmullRomCurve3(trimline.points, trimline.closed, "centripetal");
    return new THREE.TubeGeometry(curve, 400, TRIMLINE_RADIUS, 6, trimline.closed);
  }, [trimline]);

  if (!trimline || !geometry) return null;

  return (
    <>
      <mesh geometry={geometry} renderOrder={12} raycast={noRaycast}>
        {/* <meshBasicMaterial color={TRIMLINE_COLOR} /> */}
        <meshBasicMaterial
      color={TRIMLINE_COLOR}
     depthTest={!LINES_ALWAYS_VISIBLE}
      />
      </mesh>

      {trimline.points.map((p, i) => (
        <mesh
          key={i}
          position={p}
          renderOrder={13}
          // while dragging, the points must not block the mouse
          raycast={dragging ? noRaycast : meshRaycast}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (controls) controls.enabled = false; // stop rotating the model
            onStartTrimDrag(jaw, i);
          }}
          onPointerOver={() => (document.body.style.cursor = "pointer")}
          onPointerOut={() => (document.body.style.cursor = "default")}
        >
          <sphereGeometry args={[TRIMLINE_HANDLE_RADIUS, 12, 12]} />
          {/* <meshBasicMaterial color={TRIMLINE_HANDLE_COLOR} /> */}
          <meshBasicMaterial
         color={TRIMLINE_HANDLE_COLOR}
         depthTest={!LINES_ALWAYS_VISIBLE}
         />
        </mesh>
      ))}
    </>
  );
}


// ---------------- Result of Trim Model or Add Base: a surface drawn on top ----------------
function ResultMesh({ result }) {
  if (!result) return null;

  const color = result.kind === "trimModel" ? TRIM_MODEL_COLOR : BASE_MODEL_COLOR;

  return (
    <mesh geometry={result.geo}>
      {/* <meshStandardMaterial
        color={color}
        // pulled a little towards the camera, so it wins over the surface below it
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      /> */}

      <meshStandardMaterial
    color={color}
    side={THREE.DoubleSide}
  // pulled a little towards the camera, so it wins over the surface below it
   polygonOffset
   polygonOffsetFactor={-2}
   polygonOffsetUnits={-2}
/>
    </mesh>
  );
}

// ---------------- Tooth number labels: a line from the tooth to a round bubble ----------------
function ToothLabels({ labels, parts, show }) {
  if (!show || !labels || labels.length === 0) return null;

  return (
    <>
      {labels.map((l) => {
        // the point nearer to the center of the tooth is the tooth end; the other gets the bubble
        let tooth = l.a;
        let bubble = l.b;
        const part = parts ? parts.find((p) => p.name.replace(/\.stl$/i, "") === l.id) : null;
        if (part && part.geo && part.geo.boundingBox) {
          const center = part.geo.boundingBox.getCenter(new THREE.Vector3());
          if (l.b.distanceTo(center) < l.a.distanceTo(center)) {
            tooth = l.b;
            bubble = l.a;
          }
        }

        return (
          <group key={l.id}>
            <Line points={[tooth, bubble]} color={LABEL_COLOR} lineWidth={2} />
            <Html position={bubble} center style={{ pointerEvents: "none" }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  background: LABEL_COLOR,
                  color: "white",
                  fontWeight: "bold",
                  fontSize: 15,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  userSelect: "none",
                }}
              >
                {l.id}
              </div>
            </Html>
          </group>
        );
      })}
    </>
  );
}







// Turns the model rotation off while a point is dragged, and ends the drag
// when the mouse button is released
function DragController({ dragging, onEndDrag }) {
  const controls = useThree((state) => state.controls);

  useEffect(() => {
    if (controls) controls.enabled = !dragging;
    if (!dragging) return;

    const up = () => onEndDrag();
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, [dragging, controls, onEndDrag]);

  return null;
}

// Puts the camera in front of the model whenever fitKey changes
function FrontView({ targetRef, fitKey }) {
  const { camera, controls, size } = useThree();

  useEffect(() => {
    const group = targetRef.current;
    if (!group) return;

    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const boxSize = box.getSize(new THREE.Vector3());

    const fov = (camera.fov * Math.PI) / 180;
    const aspect = size.width / size.height;
    const distForHeight = boxSize.z / 2 / Math.tan(fov / 2);
    const distForWidth = boxSize.x / 2 / (Math.tan(fov / 2) * aspect);
    const distance = Math.max(distForHeight, distForWidth) * FIT_MARGIN + boxSize.y / 2;

    camera.up.set(...CAMERA_UP);
    camera.position.set(center.x, center.y + FRONT_DIRECTION * distance, center.z);
    camera.near = distance / 100;
    camera.far = distance * 100;
    camera.updateProjectionMatrix();
    camera.lookAt(center);

    if (controls) {
      controls.target.copy(center);
      controls.update();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  return null;
}


// Moves the camera to Front / Back / Top / Bottom / Left / Right when a view button is clicked
const VIEW_SETTINGS = {
  "Front View":  { dir: [0, -1, -0.1], up: [0, 0, 1], w: "x", h: "z", d: "y" },
  // "Back View":   { dir: [0, 1, -0.25],  up: [0, 0, 1], w: "x", h: "z", d: "y" },
  "Back View":   { dir: [0, 1, -0.12],  up: [0, 0, 1], w: "x", h: "z", d: "y", shiftX: 0.05, shiftZ: 0.05 },
  // "Top View":    { dir: [0, 0, 1],  up: [0, -1, 0], w: "x", h: "y", d: "z",shiftY: -0.04},
  // "Bottom View": { dir: [0, 0, -1], up: [0.001, 1, 0.1], w: "x", h: "y", d: "z",shiftX: 0.1, shiftY: -0.07 },
  "Top View":    { dir: [0, 0, 1],  up: [0, 1, 0], w: "x", h: "y", d: "z", shiftY: -0.04 },
"Bottom View": { dir: [0, 0, -1], up: [0.001, -1, 0], w: "x", h: "y", d: "z", shiftX: 0.1, shiftY: -0.07 },

  "Left View": { dir: [-1, -0.2, -0.001], up: [0, -0.05, 1], w: "y", h: "z", d: "x",shiftZ: -0.05 },
 "Right View": { dir: [1, -0.2, -0.001], up: [0, -0.15, 1], w: "y", h: "z", d: "x" },
};

// the Left and Right buttons use each other's camera
const VIEW_SWAP = {
  "Left View": "Right View",
  "Right View": "Left View",
};

// function ViewController({ targetRef, viewRequest }) {
//   const { camera, controls, size } = useThree();

//   useEffect(() => {
//     if (!viewRequest) return;
//     const cfg = VIEW_SETTINGS[viewRequest.name];
//     const group = targetRef.current;
//     if (!cfg || !group) return;

//     const box = new THREE.Box3().setFromObject(group);
//     if (box.isEmpty()) return;

//     const center = box.getCenter(new THREE.Vector3());
//     const s = box.getSize(new THREE.Vector3());

//     const fov = (camera.fov * Math.PI) / 180;
//     const aspect = size.width / size.height;
//     const distForHeight = s[cfg.h] / 2 / Math.tan(fov / 2);
//     const distForWidth = s[cfg.w] / 2 / (Math.tan(fov / 2) * aspect);
//     const distance = Math.max(distForHeight, distForWidth) * FIT_MARGIN + s[cfg.d] / 2;

//     camera.up.set(...cfg.up);
//     camera.position.set(
//       center.x + cfg.dir[0] * distance,
//       center.y + cfg.dir[1] * distance,
//       center.z + cfg.dir[2] * distance
//     );
//     camera.near = distance / 100;
//     camera.far = distance * 100;
//     camera.updateProjectionMatrix();
//     camera.lookAt(center);

//     if (controls) {
//       controls.target.copy(center);
//       controls.update();
//     }
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, [viewRequest]);

//   return null;
// }



function ViewController({ targetRef, viewRequest }) {
  const { camera, controls, size } = useThree();

  useEffect(() => {
    if (!viewRequest) return;
    // const cfg = VIEW_SETTINGS[viewRequest.name];
    const cfg = VIEW_SETTINGS[VIEW_SWAP[viewRequest.name] || viewRequest.name];
    const group = targetRef.current;
    if (!cfg || !group) return;

    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());

    const fov = (camera.fov * Math.PI) / 180;
    const aspect = size.width / size.height;
    const distForHeight = s[cfg.h] / 2 / Math.tan(fov / 2);
    const distForWidth = s[cfg.w] / 2 / (Math.tan(fov / 2) * aspect);
    const distance = Math.max(distForHeight, distForWidth) * FIT_MARGIN + s[cfg.d] / 2;

    // move the look-at point by a fraction of the model size
    const target = center.clone();
    target.x += s.x * (cfg.shiftX || 0);
    target.y += s.y * (cfg.shiftY || 0);
    target.z += s.z * (cfg.shiftZ || 0);

    camera.up.set(...cfg.up);
    camera.position.set(
      target.x + cfg.dir[0] * distance,
      target.y + cfg.dir[1] * distance,
      target.z + cfg.dir[2] * distance
    );
    camera.near = distance / 100;
    camera.far = distance * 100;
    camera.updateProjectionMatrix();
    camera.lookAt(target);

    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewRequest]);

  return null;
}

// A light that always shines from the camera towards the model

function Headlight() {
  const { camera, controls } = useThree();
  const light = useRef();

  useFrame(() => {
    if (!light.current) return;

    // slightly above and to the left of the camera
    const up = camera.up.clone().normalize();
    const right = new THREE.Vector3().crossVectors(camera.getWorldDirection(new THREE.Vector3()), up).normalize();
    const dist = controls ? camera.position.distanceTo(controls.target) : 100;

    light.current.position
      .copy(camera.position)
      .addScaledVector(up, dist * 0.5)
      .addScaledVector(right, -dist * 0.3);

    if (controls) light.current.target.position.copy(controls.target);
    light.current.target.updateMatrixWorld();
  });

  return <directionalLight ref={light} intensity={1.3} />;
}


// ---------------- Grid: a measuring backdrop behind the model ----------------
// const GRID_COLOR = "#5a5a5a"; // normal lines
// const GRID_CENTER_COLOR = "#9a9a9a"; // the two middle lines

// // the grid lies in the plane that faces the last view button (Front is the start view)
// const GRID_PLANE = {
//   "Front View": "xz",
//   "Back View": "xz",
//   "Top View": "xy",
//   "Bottom View": "xy",
//   "Left View": "yz",
//   "Right View": "yz",
// };

// function MeasureGrid({ targetRef, spacing, plane, fitKey }) {
//   const [area, setArea] = useState(null); // { center, extent } of the model

//   useEffect(() => {
//     const group = targetRef.current;
//     if (!group) return;
//     const box = new THREE.Box3().setFromObject(group);
//     if (box.isEmpty()) return;
//     const s = box.getSize(new THREE.Vector3());
//     setArea({ center: box.getCenter(new THREE.Vector3()), extent: Math.max(s.x, s.y, s.z) });
//   }, [targetRef, fitKey]);

//   const grid = useMemo(() => {
//     if (!area) return null;
//     // an even number of divisions (max 400), so there is a line in the middle
//     const divisions = Math.min(400, Math.ceil((area.extent * 1.6) / spacing / 2) * 2);
//     const helper = new THREE.GridHelper(divisions * spacing, divisions, GRID_CENTER_COLOR, GRID_COLOR);
//     helper.material.depthTest = false; // drawn first, the model covers it
//     helper.material.depthWrite = false;
//     helper.raycast = () => null; // the grid never blocks the mouse
//     helper.renderOrder = -1;
//     return helper;
//   }, [area, spacing]);

//   if (!grid) return null;

//   // lines sit on whole millimeters, the plane goes through the middle of the model
//   const snap = (v) => Math.round(v / spacing) * spacing;
//   const c = area.center;
//   let position = [snap(c.x), c.y, snap(c.z)]; // front / back: plane X-Z
//   let rotation = [0, 0, 0];
//   if (plane === "xy") {
//     position = [snap(c.x), snap(c.y), c.z]; // top / bottom: plane X-Y
//     rotation = [Math.PI / 2, 0, 0];
//   } else if (plane === "yz") {
//     position = [c.x, snap(c.y), snap(c.z)]; // left / right: plane Y-Z
//     rotation = [0, 0, Math.PI / 2];
//   }

//   return <primitive object={grid} position={position} rotation={rotation} />;
// }

const MAJOR_EVERY = 5; // a strong line after every 5 small squares

// ---------------- Grid: sets the size of the grid layer so that it matches mm ----------------
// function GridScaler({ gridRef, spacing, active }) {
//   const { camera, controls, size, gl } = useThree();
//   const last = useRef("");

//   useFrame(() => {
//     const el = gridRef.current;
//     if (!el || !active) return;

//     // the middle of the model (where the camera looks at)
//     const target = controls ? controls.target : new THREE.Vector3();

//     // how many screen pixels are 1 mm at the depth of the model
//     const distance = camera.position.distanceTo(target);
//     const pxPerMm = size.height / (2 * distance * Math.tan((camera.fov * Math.PI) / 360));
//     const cell = pxPerMm * spacing;

//     // where the middle of the model is on the screen, measured from the corner of the grid layer
//     const p = target.clone().project(camera);
//     const canvasRect = gl.domElement.getBoundingClientRect();
//     const layerRect = el.getBoundingClientRect();
//     const x = canvasRect.left - layerRect.left + (p.x * 0.5 + 0.5) * size.width;
//     const y = canvasRect.top - layerRect.top + (-p.y * 0.5 + 0.5) * size.height;

//     // only touch the page when something changed
//     const key = `${cell.toFixed(2)}|${x.toFixed(1)}|${y.toFixed(1)}`;
//     if (key === last.current) return;
//     last.current = key;

//     // zoomed out so far that the lines would blur together: hide them
//     if (cell < 3) {
//       el.style.backgroundSize = "0 0";
//       return;
//     }
//     el.style.backgroundSize = `${cell}px ${cell}px`;
//     el.style.backgroundPosition = `${x}px ${y}px`;
//   });

//   return null;
// }


function GridScaler({ gridRef, spacing, active }) {
  const { camera, controls, size, gl } = useThree();
  const last = useRef("");

  useFrame(() => {
    const el = gridRef.current;
    if (!el || !active) return;

    // the middle of the model (where the camera looks at)
    const target = controls ? controls.target : new THREE.Vector3();

    // how many screen pixels are 1 mm at the depth of the model
    const distance = camera.position.distanceTo(target);
    const pxPerMm = size.height / (2 * distance * Math.tan((camera.fov * Math.PI) / 360));
    const cell = pxPerMm * spacing; // one small square
    const major = cell * MAJOR_EVERY; // one big square

    // where the middle of the model is on the screen, measured from the corner of the grid layer
    const p = target.clone().project(camera);
    const canvasRect = gl.domElement.getBoundingClientRect();
    const layerRect = el.getBoundingClientRect();
    const x = canvasRect.left - layerRect.left + (p.x * 0.5 + 0.5) * size.width;
    const y = canvasRect.top - layerRect.top + (-p.y * 0.5 + 0.5) * size.height;

    // only touch the page when something changed
    const key = `${cell.toFixed(2)}|${x.toFixed(1)}|${y.toFixed(1)}`;
    if (key === last.current) return;
    last.current = key;

    // zoomed out so far that lines would blur together: hide the small ones first, then the strong ones
    const minorSize = cell >= 4 ? `${cell}px ${cell}px` : "0 0";
    const majorSize = major >= 8 ? `${major}px ${major}px` : "0 0";

    el.style.backgroundSize = `${majorSize}, ${majorSize}, ${minorSize}, ${minorSize}`;
    el.style.backgroundPosition = `${x}px ${y}px`; // the same start for all four layers
  });

  return null;
}

// ---------------- Occlusion: smallest distance of each tooth to the other jaw ----------------
const OCCLUSION_LABEL_COLOR = "#6a55c9"; // text and line of the distance labels
const OCCLUSION_LABEL_BG = "#e4e0f7"; // light purple bubble

function OcclusionLabels({ labels, show }) {
  if (!show || !labels || labels.length === 0) return null;

  return (
    <>
      {labels.map((l) => (
        <group key={l.name}>
          <Line points={[l.point, l.bubble]} color={OCCLUSION_LABEL_COLOR} lineWidth={1} />
          <Html position={l.bubble} center style={{ pointerEvents: "none" }}>
            <div
              style={{
                padding: "3px 9px",
                borderRadius: 4,
                background: OCCLUSION_LABEL_BG,
                color: OCCLUSION_LABEL_COLOR,
                fontSize: 13,
                fontWeight: 500,
                whiteSpace: "nowrap",
                userSelect: "none",
              }}
            >
              {l.min.toFixed(2)}
            </div>
          </Html>
        </group>
      ))}
    </>
  );
}

// ---------------- Superimpose: the initial position of the teeth as a green ghost ----------------
const GHOST_COLOR = "#68f8c1"; // color of the initial position
const GHOST_OPACITY = 0.55; // 1 = solid, lower = more see-through

function GhostTeeth({ parts, show }) {
  if (!show || !parts || parts.length === 0) return null;

  return (
    <>
      {parts.map((p) => (
        <mesh key={p.name} geometry={p.geo} renderOrder={5} raycast={noRaycast}>
          <meshStandardMaterial
            color={GHOST_COLOR}
            transparent
            opacity={GHOST_OPACITY}
            side={THREE.DoubleSide}
            depthWrite={false}
            // pulled a little towards the camera, so it wins where it lies on the final tooth
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>
      ))}
    </>
  );
}

// ---------------- Root: an approximate root under every crown (made in roots.js) ----------------
const ROOT_COLOR = "#C9C3A6"; // beige root
const ROOT_OPACITY = 1; // 1 = solid (like the reference), lower = more see-through

function RootMeshes({ parts, show }) {
  if (!show || !parts || parts.length === 0) return null;

  return (
    <>
      {parts.map((p) => (
        <mesh key={p.name} geometry={p.geo} renderOrder={4} raycast={noRaycast}>
          <meshStandardMaterial
            color={ROOT_COLOR}
            transparent={ROOT_OPACITY < 1}
            opacity={ROOT_OPACITY}
            roughness={0.75}
            side={THREE.DoubleSide}
            depthWrite={ROOT_OPACITY >= 1} // solid roots hide what is behind them
          />
        </mesh>
      ))}
    </>
  );
}



// ---------------- Bolton: a line along the arch, a mark at both ends of every tooth, its width above ----------------
const BOLTON_LINE_COLOR = "#777777"; // grey line and marks
const BOLTON_LABEL_BORDER = "#6a55c9"; // purple frame of the width labels
const BOLTON_LABEL_HEIGHT_MM = 1.5; // label size in the 3D view (mm): it grows and shrinks with zoom, like the teeth
const BOLTON_LABEL_LIFT = 0.35; // gap between the line and the label, as a part of the label height
const BOLTON_UPPER_SHIFT_Z = 0.7;  // upper jaw line: positive = up
const BOLTON_LOWER_SHIFT_Z = -1.2; // lower jaw line: negative = down

// the label is drawn into a small picture once, and shown as a sprite (always facing the camera).
// Being part of the 3D scene, it is hidden by teeth that are in front of it.
function makeBoltonLabelTexture(text) {
  const px = 4; // drawing resolution (pixels per CSS pixel), keeps the text sharp when zoomed in
  const fontSize = 13 * px;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `${fontSize}px Roboto, Arial, sans-serif`;
  ctx.font = font;
  const padX = 7 * px, padY = 2 * px, border = 1 * px;
  const w = Math.ceil(ctx.measureText(text).width + 2 * padX + 2 * border);
  const h = Math.ceil(fontSize * 1.25 + 2 * padY + 2 * border);
  canvas.width = w;
  canvas.height = h;
  // white box with a purple frame and rounded corners
  const r = 3 * px;
  ctx.beginPath();
  ctx.moveTo(r, border / 2);
  ctx.arcTo(w - border / 2, border / 2, w - border / 2, h - border / 2, r);
  ctx.arcTo(w - border / 2, h - border / 2, border / 2, h - border / 2, r);
  ctx.arcTo(border / 2, h - border / 2, border / 2, border / 2, r);
  ctx.arcTo(border / 2, border / 2, w - border / 2, border / 2, r);
  ctx.closePath();
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.lineWidth = border;
  ctx.strokeStyle = BOLTON_LABEL_BORDER;
  ctx.stroke();
  // the number
  ctx.font = font;
  ctx.fillStyle = "#222";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + px);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: w / h };
}

// below = true for the upper jaw: its teeth point down, so the label goes under the line (away from the teeth)
function BoltonLabel({ position, text, below }) {
  const label = useMemo(() => makeBoltonLabelTexture(text), [text]);
  useEffect(() => () => label.texture.dispose(), [label]);
  return (
    <sprite
      position={position}
      scale={[BOLTON_LABEL_HEIGHT_MM * label.aspect, BOLTON_LABEL_HEIGHT_MM, 1]}
      center={[0.5, below ? 1 + BOLTON_LABEL_LIFT : -BOLTON_LABEL_LIFT]} // label just above (lower jaw) or just below (upper jaw) the line
      renderOrder={6}
      raycast={noRaycast}
    >
      <spriteMaterial map={label.texture} transparent depthTest depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

// function BoltonLine({ line, show, below = false }) {
//   if (!show || !line || line.points.length < 2) return null;

//   return (
//     <group>
//       <Line points={line.points} color={BOLTON_LINE_COLOR} lineWidth={2} />
//       {line.ticks.map((t, i) => (
//         <Line key={i} points={t} color={BOLTON_LINE_COLOR} lineWidth={1} />
//       ))}
//       {line.labels.map((l) => (
//         <BoltonLabel key={l.id} position={l.position} text={l.width.toFixed(1)} below={below} />
//       ))}
//     </group>
//   );
// }

function BoltonLine({ line, show, below = false, shiftZ = 0 }) {
  if (!show || !line || line.points.length < 2) return null;

  return (
    <group position={[0, 0, shiftZ]}>
      <Line points={line.points} color={BOLTON_LINE_COLOR} lineWidth={2} />
      {line.ticks.map((t, i) => (
        <Line key={i} points={t} color={BOLTON_LINE_COLOR} lineWidth={1} />
      ))}
      {line.labels.map((l) => (
        <BoltonLabel key={l.id} position={l.position} text={l.width.toFixed(1)} below={below} />
      ))}
    </group>
  );
}

// ---------------- Crowding: the arch curve with its length, and the width of every tooth (crowding.js) ----------------
const CROWDING_COLOR = "#6a55c9"; // purple curve and the purple total label
const CROWDING_DOT_COLOR = "#d6457f"; // pink dots on the curve
const CROWDING_TICK_COLOR = "#777777"; // grey marks at the contact points
const CROWDING_LABEL_HEIGHT_MM = 1.8; // label size in the 3D view (mm): grows and shrinks with zoom, like the teeth

// filled = purple box with white text (the total), otherwise white box with a purple frame (a tooth width)
function makeCrowdingLabelTexture(text, filled) {
  const px = 4;
  const fontSize = 13 * px;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `${fontSize}px Roboto, Arial, sans-serif`;
  ctx.font = font;
  const padX = 6 * px, padY = 2 * px, border = 1 * px;
  const w = Math.ceil(ctx.measureText(text).width + 2 * padX + 2 * border);
  const h = Math.ceil(fontSize * 1.25 + 2 * padY + 2 * border);
  canvas.width = w;
  canvas.height = h;
  const r = 3 * px;
  ctx.beginPath();
  ctx.moveTo(r, border / 2);
  ctx.arcTo(w - border / 2, border / 2, w - border / 2, h - border / 2, r);
  ctx.arcTo(w - border / 2, h - border / 2, border / 2, h - border / 2, r);
  ctx.arcTo(border / 2, h - border / 2, border / 2, border / 2, r);
  ctx.arcTo(border / 2, border / 2, w - border / 2, border / 2, r);
  ctx.closePath();
  ctx.fillStyle = filled ? CROWDING_COLOR : "#fff";
  ctx.fill();
  ctx.lineWidth = border;
  ctx.strokeStyle = CROWDING_COLOR;
  ctx.stroke();
  ctx.font = font;
  ctx.fillStyle = filled ? "#fff" : "#222";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + px);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: w / h };
}

// drawn on top of the teeth (like the reference), so the curve and numbers are never hidden
function CrowdingLabel({ position, text, filled = false }) {
  const label = useMemo(() => makeCrowdingLabelTexture(text, filled), [text, filled]);
  useEffect(() => () => label.texture.dispose(), [label]);
  return (
    <sprite
      position={position}
      scale={[CROWDING_LABEL_HEIGHT_MM * label.aspect, CROWDING_LABEL_HEIGHT_MM, 1]}
      renderOrder={12}
      raycast={noRaycast}
    >
      <spriteMaterial map={label.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

function CrowdingDot({ position }) {
  return (
    <mesh position={position} renderOrder={11} raycast={noRaycast}>
      <sphereGeometry args={[0.45, 16, 12]} />
      <meshBasicMaterial color={CROWDING_DOT_COLOR} depthTest={false} depthWrite={false} transparent />
    </mesh>
  );
}

// overlay: { curve, dots, total, ticks, labels } from computeCrowding (crowding.js), for the chosen range
function CrowdingOverlay({ overlay, show }) {
  if (!show || !overlay || overlay.curve.length < 2) return null;
  const onTop = { depthTest: false, depthWrite: false, transparent: true };
  return (
    <group>
      <Line points={overlay.curve} color={CROWDING_COLOR} lineWidth={3} renderOrder={10} {...onTop} />
      {overlay.ticks.map((t, i) => (
        <Line key={i} points={t} color={CROWDING_TICK_COLOR} lineWidth={1.5} renderOrder={10} {...onTop} />
      ))}
      {overlay.dots.map((d, i) => (
        <CrowdingDot key={i} position={d} />
      ))}
      {overlay.labels.map((l) => (
        <CrowdingLabel key={l.id} position={l.position} text={l.width.toFixed(1)} />
      ))}
      <CrowdingLabel position={overlay.total.position} text={overlay.total.value.toFixed(1)} filled />
    </group>
  );
}

// ---------------- Spee Curve: pink curve front tooth -> canine -> last molar, and a mark at the deepest tooth (speeCurve.js) ----------------
const SPEE_LINE_COLOR = "#e0559b"; // pink curve and its three dots
const SPEE_MARK_COLOR = "#3b3fb8"; // dark blue up/down mark at the deepest tooth

// overlay: { line, dots, mark, tip } from computeSpeeCurve (speeCurve.js), one side of one jaw
// drawn on top of the teeth (depthTest off), so the line is never hidden
function SpeeOverlay({ overlay, show }) {
  if (!show || !overlay) return null;
  const onTop = { depthTest: false, depthWrite: false, transparent: true };
  return (
    <group>
      <Line points={overlay.line} color={SPEE_LINE_COLOR} lineWidth={2.5} renderOrder={10} {...onTop} />
      <Line points={overlay.mark} color={SPEE_MARK_COLOR} lineWidth={2} renderOrder={10} {...onTop} />
      {overlay.dots.map((d, i) => (
        <mesh key={i} position={d} renderOrder={11} raycast={noRaycast}>
          <sphereGeometry args={[0.4, 16, 12]} />
          <meshBasicMaterial color={SPEE_LINE_COLOR} {...onTop} />
        </mesh>
      ))}
      <mesh position={overlay.tip} renderOrder={11} raycast={noRaycast}>
        <sphereGeometry args={[0.25, 12, 10]} />
        <meshBasicMaterial color={SPEE_MARK_COLOR} {...onTop} />
      </mesh>
    </group>
  );
}


// ---------------- Symmetry: a purple line across the arch for each left/right tooth pair, with numbers (symmetry.js) ----------------
const SYMMETRY_COLOR = "#6a55c9"; // purple lines and the purple number labels
const SYMMETRY_LINE_WIDTH = 4; // thickness of the line that carries the distance (pixels)
const SYMMETRY_TICK_MM = 0.7; // half length of the small upright marks (mm)
const SYMMETRY_LABEL_HEIGHT_MM = 1.6; // label size in the 3D view (mm): grows and shrinks with zoom, like the teeth

// purple rounded label with white text, like the reference
function makeSymmetryLabelTexture(text) {
  const px = 4;
  const fontSize = 13 * px;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `${fontSize}px Roboto, Arial, sans-serif`;
  ctx.font = font;
  const padX = 5 * px, padY = 1.5 * px;
  const w = Math.ceil(ctx.measureText(text).width + 2 * padX);
  const h = Math.ceil(fontSize * 1.25 + 2 * padY);
  canvas.width = w;
  canvas.height = h;
  const r = 3 * px;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(w, 0, w, h, r);
  ctx.arcTo(w, h, 0, h, r);
  ctx.arcTo(0, h, 0, 0, r);
  ctx.arcTo(0, 0, w, 0, r);
  ctx.closePath();
  ctx.fillStyle = SYMMETRY_COLOR;
  ctx.fill();
  ctx.font = font;
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + px);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: w / h };
}

function SymmetryLabel({ position, text }) {
  const label = useMemo(() => makeSymmetryLabelTexture(text), [text]);
  useEffect(() => () => label.texture.dispose(), [label]);
  return (
    <sprite
      position={position}
      scale={[SYMMETRY_LABEL_HEIGHT_MM * label.aspect, SYMMETRY_LABEL_HEIGHT_MM, 1]}
      renderOrder={12}
      raycast={noRaycast}
    >
      <spriteMaterial map={label.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

// where the line of sight from the camera through point c first meets the tooth (tris: its triangles, 9 numbers each).
// Returns null when it does not hit. The bounding ball of the tooth is kept so far-away rays are skipped quickly.
const symBall = new WeakMap();
function symFirstHit(tris, c, eye) {
  let ball = symBall.get(tris);
  if (!ball) {
    const m = new THREE.Vector3();
    for (let i = 0; i < tris.length; i += 3) m.set(m.x + tris[i], m.y + tris[i + 1], m.z + tris[i + 2]);
    m.divideScalar(tris.length / 3);
    let r2 = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const dx = tris[i] - m.x, dy = tris[i + 1] - m.y, dz = tris[i + 2] - m.z;
      r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
    }
    ball = { m, r2 };
    symBall.set(tris, ball);
  }
  const ox = eye.x, oy = eye.y, oz = eye.z;
  let dx = c.x - ox, dy = c.y - oy, dz = c.z - oz;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  let best = Infinity;
  for (let i = 0; i < tris.length; i += 9) {
    const ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
    const e1x = tris[i + 3] - ax, e1y = tris[i + 4] - ay, e1z = tris[i + 5] - az;
    const e2x = tris[i + 6] - ax, e2y = tris[i + 7] - ay, e2z = tris[i + 8] - az;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const tx = ox - ax, ty = oy - ay, tz = oz - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 0 && t < best) best = t;
  }
  return best < Infinity ? new THREE.Vector3(ox + dx * best, oy + dy * best, oz + dz * best) : null;
}

// one tooth pair, for the chosen direction. Every frame (only when the camera moved) the two line ends are put where
// your line of sight through each tooth's centre meets the tooth surface: so from every angle the end shows at the
// centre of the tooth and touches it. The small marks stand straight across the line on screen.
function SymmetryLive({ overlay }) {
  const main = useRef();
  const ticks = [useRef(), useRef(), useRef()];
  const last = useMemo(() => new THREE.Matrix4(), []);
  const pts0 = useMemo(() => overlay.lines[0].map((p) => p.clone()), [overlay]);
  const tickPts = useMemo(() => [new THREE.Vector3(), new THREE.Vector3()], []);
  useEffect(() => { last.elements[0] = NaN; }, [overlay, last]); // recompute after new numbers
  useFrame(({ camera }) => {
    const line = main.current;
    if (!line || !line.parent) return;
    const parentInv = new THREE.Matrix4().copy(line.parent.matrixWorld).invert();
    const key = new THREE.Matrix4().multiplyMatrices(parentInv, camera.matrixWorld);
    if (key.equals(last)) return;
    last.copy(key);
    const live = overlay.live;
    const camLocal = new THREE.Vector3().setFromMatrixPosition(key);
    const viewDir = new THREE.Vector3(0, 0, -1).transformDirection(key); // camera looks along this
    const eyeFor = (c) => (camera.isOrthographicCamera ? c.clone().addScaledVector(viewDir, -500) : camLocal);
    const endOf = (s) => {
      const eye = eyeFor(s.centre);
      const hit = symFirstHit(s.tris, s.centre, eye) || s.centre.clone();
      return hit.addScaledVector(hit.clone().sub(eye).normalize(), -live.lift); // a hair toward the camera
    };
    const L = endOf(live.left), R = endOf(live.right);
    line.geometry.setPositions([L.x, L.y, L.z, R.x, R.y, R.z]);
    const dl = L.clone().sub(live.origin).dot(live.side), dr = R.clone().sub(live.origin).dot(live.side);
    const k = dl - dr !== 0 ? Math.min(1, Math.max(0, dl / (dl - dr))) : 0.5;
    const along = R.clone().sub(L).normalize();
    [L, R, L.clone().lerp(R, k)].forEach((c, i) => {
      const tk = ticks[i].current;
      if (!tk) return;
      const view = camera.isOrthographicCamera ? viewDir : camLocal.clone().sub(c);
      const dir = new THREE.Vector3().crossVectors(along, view).normalize();
      if (!Number.isFinite(dir.x)) return;
      const a = c.clone().addScaledVector(dir, -SYMMETRY_TICK_MM), b = c.clone().addScaledVector(dir, SYMMETRY_TICK_MM);
      tk.geometry.setPositions([a.x, a.y, a.z, b.x, b.y, b.z]);
    });
  });
  const onTop = { depthTest: false, depthWrite: false, transparent: true };
  return (
    <group>
      <Line ref={main} points={pts0} color={SYMMETRY_COLOR} lineWidth={SYMMETRY_LINE_WIDTH} renderOrder={10} {...onTop} />
      {ticks.map((r, i) => (
        <Line key={i} ref={r} points={tickPts} color={SYMMETRY_COLOR} lineWidth={2} renderOrder={10} {...onTop} />
      ))}
      {overlay.labels.map((l, i) => (
        <SymmetryLabel key={i} position={l.position} text={(Math.round(l.value * 10) / 10).toFixed(1)} />
      ))}
    </group>
  );
}

// overlay: { lines, labels, live } of one tooth pair, for the chosen direction (symmetry.js)
// drawn on top of the teeth (depthTest off), so the lines and numbers are never hidden
function SymmetryOverlay({ overlay, show }) {
  if (!show || !overlay) return null;
  return <SymmetryLive overlay={overlay} />;
}

// ---------------- Arch: the grey arch form curve along the outside of the teeth of one jaw (arch.js) ----------------
// Hidden behind teeth like the teeth themselves; the mouse goes through it (tooth clicks still work).
const ARCH_COLOR = "#8a8a8a";
const ARCH_LINE_WIDTH = 2.5; // pixels

// arch: one jaw of computeArch ({ points: [Vector3] })
function ArchLine({ arch, show }) {
  if (!show || !arch || !arch.points || arch.points.length < 2) return null;
  return <Line points={arch.points} color={ARCH_COLOR} lineWidth={ARCH_LINE_WIDTH} raycast={noRaycast} />;
}

// ---------------- Landmarks: coloured points on every tooth and the blue FACC line; hover shows the name (landmarks.js) ----------------

// ---------------- Landmarks: coloured points on every tooth and the blue FACC line; hover shows the name (landmarks.js) ----------------
// red = cusp tips, green = contact points, blue = FACC point and FACC line. The points are hidden behind other teeth
// like the teeth themselves. Moving the mouse over a point (or a line) shows a small dark label, e.g. "46 Mesiobuccal cusp".
const LANDMARK_COLOR = { cusp: "#e0343f", contact: "#2fb84a", facc: "#4b5fe0" };
const LANDMARK_DOT_MM = 0.3; // radius of the coloured dots (mm): they grow and shrink with zoom, like the teeth
const LANDMARK_HOVER_MM = 0.7; // the mouse "catches" a dot within this distance (mm), so small dots are easy to point at
const LANDMARK_LINE_WIDTH = 1.5; // FACC line thickness (pixels)
const landmarkRay = new THREE.Raycaster();

// true when a tooth or the gum is in front of the pointed spot (then that landmark is hidden and gets no label)
function landmarkHidden(e) {
  let root = e.object;
  while (root.parent) root = root.parent;
  const targets = [];
  root.traverseVisible((o) => {
    if (o.isMesh && o.userData && o.userData.measure) targets.push(o);
  });
  landmarkRay.set(e.ray.origin, e.ray.direction);
  const hit = landmarkRay.intersectObjects(targets, false)[0];
  return !!hit && hit.distance < e.distance - 0.5;
}

// landmarks: one jaw of computeLandmarks ({ teeth: [{ id, points, faccLine }] }); kinds: { cusp, contact, facc, line }
function LandmarkOverlay({ landmarks, kinds, show }) {
  const group = useRef();
  const [hover, setHover] = useState(null); // { label, position } of the landmark under the mouse
  useEffect(() => {
    if (!show) setHover(null);
  }, [show]);
  useEffect(() => () => { document.body.style.cursor = ""; }, []);
  if (!show || !landmarks) return null;

  const over = (label, position) => (e) => {
    e.stopPropagation();
    if (landmarkHidden(e)) return;
    const at = position || (group.current ? group.current.worldToLocal(e.point.clone()) : e.point);
    setHover({ label, position: at });
    document.body.style.cursor = "pointer";
  };
  const out = () => {
    setHover(null);
    document.body.style.cursor = "";
  };

  return (
    <group ref={group}>
      {landmarks.teeth.map((t) => (
        <group key={t.id}>
          {kinds.line && t.faccLine && (
            <Line
              points={t.faccLine}
              color={LANDMARK_COLOR.facc}
              lineWidth={hover && hover.label === `${t.id} FACC line` ? LANDMARK_LINE_WIDTH * 2 : LANDMARK_LINE_WIDTH}
              onPointerOver={over(`${t.id} FACC line`, null)}
              onPointerOut={out}
            />
          )}
          {t.points
            .filter((p) => kinds[p.kind])
            .map((p) => (
              <group key={p.label} position={p.position}>
                <mesh raycast={noRaycast} scale={hover && hover.label === p.label ? 1.6 : 1} renderOrder={3}>
                  <sphereGeometry args={[LANDMARK_DOT_MM, 16, 12]} />
                  <meshBasicMaterial color={LANDMARK_COLOR[p.kind]} toneMapped={false} />
                </mesh>
                {/* invisible bigger ball that catches the mouse */}
                <mesh onPointerOver={over(p.label, p.position)} onPointerOut={out}>
                  <sphereGeometry args={[LANDMARK_HOVER_MM, 8, 6]} />
                  <meshBasicMaterial visible={false} />
                </mesh>
              </group>
            ))}
        </group>
      ))}
      {hover && (
        <Html position={hover.position} zIndexRange={[20, 10]} style={{ pointerEvents: "none" }}>
          <div
            style={{
              transform: "translate(12px, -50%)",
              background: "rgba(34, 34, 42, 0.92)",
              color: "#fff",
              padding: "3px 8px",
              borderRadius: 4,
              fontSize: 12,
              fontFamily: "Roboto, Arial, sans-serif",
              whiteSpace: "nowrap",
              boxShadow: "0 2px 6px rgba(0, 0, 0, 0.3)",
            }}
          >
            {hover.label}
          </div>
        </Html>
      )}
    </group>
  );
}








export default function Viewer({
  upperGeo,
  lowerGeo,
  upperParts,
  lowerParts,
  showUpper,
  showLower,
  segVisible,
  trimlines,
  resultMeshes,
  toothLabels,
  showNumbers,
  viewRequest,
  latCurves,
  dragging,
  onStartDrag,
  onStartTrimDrag,
  onMoveDrag,
  onEndDrag,
  showGrid,
  gridSize,
  gridRef,
  ghostParts,
  occlusion, // null, or the result of computeOcclusion (occlusion.js)
  rootParts = { upper: null, lower: null }, // Root view: { upper: [{ name, geo }], lower: [...] }
  boltonLines = null, // Bolton: { upper: { points, ticks, labels }, lower: ... } from computeBolton (bolton.js)
    crowdingLines = null, // Crowding: { upper: overlay, lower: overlay } of the chosen range (crowding.js)
      speeLines = null, // Spee Curve: { upper: [left, right], lower: [left, right] } overlays (speeCurve.js)
        symmetryLines = null, // Symmetry: { upper: [pair overlays], lower: [pair overlays] } for the chosen direction (symmetry.js)
          landmarks = null, // Landmarks: { upper: { teeth }, lower: { teeth } } from computeLandmarks (landmarks.js)
  landmarkKinds = null, // Landmarks: which kinds are shown { cusp, contact, facc, line }
   archLines = null, // Arch: { upper: { points }, lower: { points } } from computeArch (arch.js)
  measurePicking = false, // Measurement: a tool is on, so a click on the model adds a point
  onMeasurePick, // called with { point, name, jaw, gum } for every clicked point
  measureRecords = null, // Measurement: the finished measurements of this view (measurement.js)
  measurePending = null, // Measurement: the points already clicked for the measurement being made
    toothPicking = false, // Compass: Final Position is shown, so a click on a tooth selects it
  onToothPick, // Compass: called with the clicked tooth's file name, or null (gum / background)
  selectedPart = null, // Compass: file name of the selected tooth (drawn in yellow)
  compass = null, // Compass: { center, axes, jaw } of the selected tooth (compassFrame in movement.js)
  showCompass = true, // Compass: false while the selected tooth's jaw or teeth are hidden
  onCompassMove, // Compass: called with a small move (THREE.Matrix4) while an arrow or ring is dragged
  // onCompassDragStart, // Compass: called when an arrow or ring is pressed (for Undo / Redo)
    onCompassDragStart, // Compass: called when an arrow or ring is pressed (for Undo / Redo)
    slice = null, // Occlusion Sliding: { data, cut } (OcclusionSlice.jsx); while on, only the cut teeth are drawn
      sculpt = null, // Smoothing: { tool, size, strength, part, onSelect, onStrokeStart } while the panel is open

}) {
  const modelRef = useRef();

  const fitKey = [upperGeo?.uuid, lowerGeo?.uuid].join("-");

  return (
    <Canvas camera={{ position: [0, -150, 0], up: CAMERA_UP, fov: 45, near: 0.1, far: 5000 }}>
       
      {/* <ambientLight intensity={0.6} />
      <directionalLight position={[50, 50, 50]} intensity={1} />
      <directionalLight position={[-50, -50, -50]} intensity={0.5} /> 
            */}

      <ambientLight intensity={0.5} />
      <Headlight />
      <hemisphereLight args={["#ffeedd", "#888888", 0.2]} />

      {/* the scans (the camera fits to this group) */}
      {/* <group ref={modelRef}> */}
            <group ref={modelRef} visible={!slice}>
        <group visible={showUpper} userData={{ jaw: "upper" }}>
           <group visible={!resultMeshes.upper}> 
          
          <Jaw
            geo={upperGeo}
            colored={toothLabels.upper.length > 0}
            parts={upperParts}
            showTeeth={segVisible.upperTeeth}
            showGum={segVisible.upperGum}
            occlusion={occlusion ? occlusion.upper : null}
            selectedPart={selectedPart}
             fadeOthers={!!sculpt}
            active={showUpper}
            dragging={dragging}
            onMoveDrag={onMoveDrag}
          />
          </group>

          {/* <Trimline points={trimlines.upper} /> */}
            {/* <EditableTrimline jaw="upper" trimline={trimlines.upper} dragging={dragging} onStartTrimDrag={onStartTrimDrag} /> */}
            <EditableTrimline jaw="upper" trimline={resultMeshes.upper ? null : trimlines.upper} dragging={dragging} onStartTrimDrag={onStartTrimDrag} />
          <ResultMesh result={resultMeshes.upper} />
          <ToothLabels
         labels={toothLabels.upper}
         parts={upperParts}
        //  show={showUpper && segVisible.upperTeeth}
        show={showUpper && segVisible.upperTeeth && showNumbers && !occlusion}

         />
         <OcclusionLabels labels={occlusion?.upper.labels} show={showUpper && segVisible.upperTeeth} />
         <GhostTeeth parts={ghostParts.upper} show={segVisible.upperTeeth} />
         <RootMeshes parts={rootParts.upper} show={segVisible.upperTeeth} />
         {/* <BoltonLine line={boltonLines?.upper} show={showUpper && segVisible.upperTeeth && !(showLower && segVisible.lowerTeeth)} below /> */}
         <BoltonLine line={boltonLines?.upper} show={showUpper && segVisible.upperTeeth && !(showLower && segVisible.lowerTeeth)} below shiftZ={BOLTON_UPPER_SHIFT_Z} />
                  <CrowdingOverlay overlay={crowdingLines?.upper} show={showUpper && segVisible.upperTeeth && !(showLower && segVisible.lowerTeeth)} />
                       {speeLines?.upper.map((o, i) => <SpeeOverlay key={i} overlay={o} show={showUpper && segVisible.upperTeeth && !(showLower && segVisible.lowerTeeth)} />)}
                         {symmetryLines?.upper.map((o, i) => <SymmetryOverlay key={i} overlay={o} show={showUpper && segVisible.upperTeeth && !(showLower && segVisible.lowerTeeth)} />)}
                                  <LandmarkOverlay landmarks={landmarks?.upper} kinds={landmarkKinds} show={!!landmarks && showUpper && segVisible.upperTeeth} />
                                  <ArchLine arch={archLines?.upper} show={!!archLines && showUpper && segVisible.upperTeeth} />

        </group>
        <group visible={showLower} userData={{ jaw: "lower" }}>
         <group visible={!resultMeshes.lower}> 
       
          <Jaw
            geo={lowerGeo}
            colored={toothLabels.lower.length > 0}
            parts={lowerParts}
            showTeeth={segVisible.lowerTeeth}
            showGum={segVisible.lowerGum}
            occlusion={occlusion ? occlusion.lower : null}
            selectedPart={selectedPart}
            fadeOthers={!!sculpt}
            active={showLower}
            dragging={dragging}
            onMoveDrag={onMoveDrag}
          />
          </group>
         
          {/* <Trimline points={trimlines.lower} /> */}
            {/* <EditableTrimline jaw="lower" trimline={trimlines.lower} dragging={dragging} onStartTrimDrag={onStartTrimDrag} /> */}
            <EditableTrimline jaw="lower" trimline={resultMeshes.lower ? null : trimlines.lower} dragging={dragging} onStartTrimDrag={onStartTrimDrag} />
          <ResultMesh result={resultMeshes.lower} />
           <ToothLabels
         labels={toothLabels.lower}
         parts={lowerParts}
        show={showLower && segVisible.lowerTeeth && showNumbers && !occlusion}
        />
        <OcclusionLabels labels={occlusion?.lower.labels} show={showLower && segVisible.lowerTeeth} />

        <GhostTeeth parts={ghostParts.lower} show={segVisible.lowerTeeth} />
        <RootMeshes parts={rootParts.lower} show={segVisible.lowerTeeth} />
        {/* <BoltonLine line={boltonLines?.lower} show={showLower && segVisible.lowerTeeth && !(showUpper && segVisible.upperTeeth)} /> */}
        <BoltonLine line={boltonLines?.lower} show={showLower && segVisible.lowerTeeth && !(showUpper && segVisible.upperTeeth)} shiftZ={BOLTON_LOWER_SHIFT_Z} />
         <CrowdingOverlay overlay={crowdingLines?.lower} show={showLower && segVisible.lowerTeeth && !(showUpper && segVisible.upperTeeth)} />
                 {speeLines?.lower.map((o, i) => <SpeeOverlay key={i} overlay={o} show={showLower && segVisible.lowerTeeth && !(showUpper && segVisible.upperTeeth)} />)}
                         {symmetryLines?.lower.map((o, i) => <SymmetryOverlay key={i} overlay={o} show={showLower && segVisible.lowerTeeth && !(showUpper && segVisible.upperTeeth)} />)}
                                 <LandmarkOverlay landmarks={landmarks?.lower} kinds={landmarkKinds} show={!!landmarks && showLower && segVisible.lowerTeeth} />
                                 <ArchLine arch={archLines?.lower} show={!!archLines && showLower && segVisible.lowerTeeth} />

        </group>
      </group>


      {/* {showGrid && (
  <MeasureGrid
    targetRef={modelRef}
    spacing={gridSize}
    plane={(viewRequest && GRID_PLANE[viewRequest.name]) || "xz"}
    fitKey={fitKey}
  />
)} */}

      {/* Occlusion Sliding: teeth only (no gum), cut by the wall the slider moves */}
      {slice && <SliceScene slice={slice} showUpper={showUpper} showLower={showLower} />}



      {/* Measurement: dashed lines, X marks and values (outside the model group, so the camera fit ignores them) */}
      {measureRecords && (
        <MeasureOverlay
          modelRef={modelRef}
          records={measureRecords}
          pending={measurePending}
          shown={(w) => (w.jaw === "upper" ? showUpper : showLower) && segVisible[w.jaw + (w.gum ? "Gum" : "Teeth")]}
        />
      )}
      {/* <MeasurePicker modelRef={modelRef} active={measurePicking} onPick={onMeasurePick} /> */}
            <MeasurePicker modelRef={modelRef} active={measurePicking} onPick={onMeasurePick} />
     
      {/* Compass: click a tooth on Final Position, then drag the arrows (slide) or rings (turn) */}
      <ToothPicker modelRef={modelRef} active={toothPicking} onPick={onToothPick} />
            {/* Smoothing: click a tooth, then press and drag the brush circle on it (SmoothingTool.jsx) */}
      <SmoothingTool modelRef={modelRef} sculpt={sculpt} />
      {/* {compass && <ToothCompass frame={compass} show={showCompass} onMove={onCompassMove} />}       */}
            {compass && <ToothCompass frame={compass} show={showCompass} onMove={onCompassMove} onDragStart={onCompassDragStart} />}

      {/* the LAT splines, hidden together with their jaw */}
      <group visible={showUpper }>
        <LatCurves jaw="upper" curves={latCurves.upper} dragging={dragging} onStartDrag={onStartDrag} />
      </group>
      <group visible={showLower}>
        <LatCurves jaw="lower" curves={latCurves.lower} dragging={dragging} onStartDrag={onStartDrag} />
      </group>

      <FrontView targetRef={modelRef} fitKey={fitKey} />
      <ViewController targetRef={modelRef} viewRequest={viewRequest} />
      <DragController dragging={dragging} onEndDrag={onEndDrag} />
      <GridScaler gridRef={gridRef} spacing={gridSize} active={showGrid} />

      <TrackballControls
        makeDefault
        rotateSpeed={6}
        zoomSpeed={1.5}
        panSpeed={1.2}
        staticMoving
      />
    </Canvas>
  );
}