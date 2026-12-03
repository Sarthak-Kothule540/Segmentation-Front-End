// ---------------- Landmarks panel: the small box on the left side of the 3D view ----------------
// Shows what each colour on the model means, with a switch per kind so you can show only some of them.
// Move the mouse over a point (or the blue line) on the model to see its name, e.g. "46 Mesiobuccal cusp".
// The points are found in landmarks.js and drawn in Viewer.jsx (LandmarkOverlay).

import { LANDMARK_COLORS } from "./landmarks.js";

export const LANDMARK_KINDS = [
  {
    key: "cusp",
    label: "Cusp tips",
    color: LANDMARK_COLORS.cusp,
    help: "The pointed tops of the tooth that touch the other jaw when biting. Front teeth: 1, premolars: 2, molars: 4.",
  },
  {
    key: "contact",
    label: "Contact points",
    color: LANDMARK_COLORS.contact,
    help: "Where the tooth touches its neighbours: Mesial = toward the middle of the arch, Distal = toward the back.",
  },
  {
    key: "facc",
    label: "FACC points",
    color: LANDMARK_COLORS.facc,
    help: "The middle of the cheek / lip side of the crown. Brackets and attachments are placed around this point.",
  },
  {
    key: "line",
    label: "FACC lines",
    color: LANDMARK_COLORS.facc,
    line: true,
    help: "The line on the cheek / lip side from the gum to the biting edge, through the FACC point (the tooth's long axis from the front).",
  },
];

// landmarks: result of computeLandmarks (landmarks.js) or null
// kinds: { cusp, contact, facc, line } true/false, onKindsChange: called with the new object
// top: where the panel starts (App passes minus the third bar height, so it starts at the third top bar)
export default function LandmarkPanel({ landmarks, kinds, onKindsChange, onClose, top = 16 }) {
  const count = (jaw) => (landmarks && landmarks[jaw] ? landmarks[jaw].teeth.length : 0);

  return (
    <div style={{ ...styles.panel, top }} onPointerDown={(e) => e.stopPropagation()}>
      <div style={styles.titleRow}>
        <span style={styles.title}>Landmarks</span>
        <button style={styles.close} onClick={onClose} title="Close">
          ✕
        </button>
      </div>

      <div style={styles.body}>
        {LANDMARK_KINDS.map((k) => (
          <label key={k.key} style={styles.row}>
            <input
              type="checkbox"
              checked={!!kinds[k.key]}
              onChange={() => onKindsChange({ ...kinds, [k.key]: !kinds[k.key] })}
              style={styles.check}
            />
            <span style={k.line ? { ...styles.lineMark, background: k.color } : { ...styles.dot, background: k.color }} />
            <span>
              <div style={styles.name}>{k.label}</div>
              <div style={styles.help}>{k.help}</div>
            </span>
          </label>
        ))}

        <div style={styles.note}>
          Move the mouse over a point or a blue line on the model to see its name.
          <br />
          Teeth found: upper {count("upper")}, lower {count("lower")}.
        </div>
      </div>
    </div>
  );
}

const styles = {
  panel: {
    position: "absolute",
    left: 16,
    width: 290,
    maxWidth: "calc(100% - 32px)",
    maxHeight: "calc(100% - 32px)",
    overflowY: "auto",
    background: "#fff",
    borderRadius: 4,
    boxShadow: "0 4px 18px rgba(0, 0, 0, 0.25)",
    fontFamily: "Roboto, Arial, sans-serif",
    color: "#222",
    zIndex: 5,
  },
  titleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 14px 10px",
    borderBottom: "1px solid #e8e8e8",
  },
  title: { fontSize: 15, fontWeight: 700 },
  close: { border: "none", background: "transparent", color: "#999", fontSize: 15, cursor: "pointer", padding: 2 },
  body: { padding: "10px 14px 12px" },
  row: { display: "flex", alignItems: "flex-start", gap: 8, padding: "7px 0", cursor: "pointer" },
  check: { marginTop: 2, cursor: "pointer" },
  dot: { flex: "0 0 auto", width: 10, height: 10, borderRadius: "50%", marginTop: 4 },
  lineMark: { flex: "0 0 auto", width: 3, height: 14, borderRadius: 1, margin: "2px 3px 0" },
  name: { fontSize: 13, color: "#222" },
  help: { fontSize: 11, color: "#888", lineHeight: 1.4, marginTop: 2 },
  note: { marginTop: 8, paddingTop: 10, borderTop: "1px solid #e8e8e8", fontSize: 12, color: "#555", lineHeight: 1.5 },
};
