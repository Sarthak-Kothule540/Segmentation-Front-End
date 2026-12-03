// ---------------- Symmetry Analysis panel: the box on the left side of the 3D view ----------------
// "View Orientation" buttons pick which direction is measured and drawn on the model (math in symmetry.js):
//   Coronal  = how far each tooth is from the middle line of the arch (side to side), left and right number
//   Sagittal = how much further forward the left tooth is than its right twin (front to back)
//   Vertical = how much higher the left tooth's tip is than its right twin (up and down)
// Under the buttons a small table repeats the numbers drawn on the model, for the jaw that is shown.

import { PAIR_NAMES } from "./symmetry.js";

export const SYMMETRY_MODES = [
  { key: "coronal", label: "Coronal Direction" },
  { key: "sagittal", label: "Sagittal Direction" },
  { key: "vertical", label: "Vertical Direction" },
];

const fmt = (v) => (v == null ? "--" : (Math.round(v * 10) / 10).toFixed(1));

const HELP = {
  coronal: [
    "Coronal = side to side, as if you look at the patient's face.",
    "Each number is how far that tooth is from the middle line of the arch (mm).",
    "Left and right numbers equal = the pair is symmetric.",
  ],
  sagittal: [
    "Sagittal = front to back, as if you look at the patient from the side.",
    "Each number is how much further forward the left tooth is than its right twin (mm).",
    "0 = side by side. Below 0 = the right tooth is further forward.",
  ],
  vertical: [
    "Vertical = up and down.",
    "Each number is how much higher (closer to the bite) the left tooth's tip is than its right twin (mm).",
    "0 = same height. Below 0 = the right tooth is higher.",
  ],
};

// symmetry: result of computeSymmetry (symmetry.js) or null; mode: "coronal" | "sagittal" | "vertical"
// jaw: "lower" or "upper" (the jaw shown on the model)
// top: where the panel starts (App passes minus the third bar height, so it starts at the third top bar)
export default function SymmetryPanel({ symmetry, mode, onModeChange, jaw = "lower", onClose, top = 16, bottom = 16 }) {
  const pairs = symmetry ? symmetry[jaw].pairs : [];
  const twoNumbers = mode === "coronal";

  return (
    <div style={{ ...styles.panel, top, bottom }} onPointerDown={(e) => e.stopPropagation()}>
      <div style={styles.titleRow}>
        <span style={styles.title}>Symmetry Analysis</span>
        <button style={styles.close} onClick={onClose} title="Close">
          ✕
        </button>
      </div>

      <div style={styles.scroll}>
        <div style={styles.sectionTitle}>View Orientation</div>
        {SYMMETRY_MODES.map((m) => (
          <button
            key={m.key}
            style={mode === m.key ? { ...styles.modeButton, ...styles.modeButtonOn } : styles.modeButton}
            onClick={() => onModeChange(m.key)}
          >
            {m.label}
          </button>
        ))}

        <div style={styles.tableTitle}>{jaw === "upper" ? "Upper jaw" : "Lower jaw"} (mm)</div>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={{ ...styles.th, textAlign: "left" }}>Teeth</th>
              {twoNumbers ? (
                <>
                  <th style={styles.th}>Left</th>
                  <th style={styles.th}>Right</th>
                </>
              ) : (
                <th style={styles.th}>Difference</th>
              )}
            </tr>
          </thead>
          <tbody>
            {pairs.map((p) => (
              <tr key={p.n}>
                <td style={{ ...styles.td, textAlign: "left" }}>
                  {p.left} / {p.right}
                  <div style={styles.pairName}>{PAIR_NAMES[p.n]}</div>
                </td>
                {twoNumbers ? (
                  <>
                    <td style={styles.td}>{fmt(p.leftDist)}</td>
                    <td style={styles.td}>{fmt(p.rightDist)}</td>
                  </>
                ) : (
                  <td style={styles.td}>{fmt(mode === "sagittal" ? p.sagittal : p.vertical)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>

        <div style={styles.reference}>
          <div style={styles.refHead}>What the numbers mean</div>
          {HELP[mode].map((t) => (
            <div key={t} style={styles.refRow}>{t}</div>
          ))}
          <div style={styles.refRow}>"--" = one of the two teeth is not there.</div>
        </div>
      </div>
    </div>
  );
}

const PURPLE = "#6a55c9";

const styles = {
  panel: {
    position: "absolute",
    left: 16,
    top: 16,
    bottom: 16,
    width: 290,
    maxWidth: "calc(100% - 32px)",
    display: "flex",
    flexDirection: "column",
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
  scroll: { flex: 1, overflowY: "auto", padding: "14px 14px 12px" },

  sectionTitle: { fontSize: 14, marginBottom: 12 },

  // the three direction buttons: grey, the chosen one white with a purple border and purple text
  modeButton: {
    display: "block",
    width: "100%",
    padding: "8px 0",
    marginBottom: 8,
    border: "1px solid transparent",
    borderRadius: 4,
    background: "#f2f3f5",
    color: "#333",
    fontSize: 12,
    cursor: "pointer",
  },
  modeButtonOn: { background: "#fff", border: `1px solid ${PURPLE}`, color: PURPLE },

  tableTitle: { fontSize: 13, marginTop: 14, marginBottom: 6, color: "#333" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 12 },
  th: { background: "#f2f3f5", color: "#444", fontWeight: 500, padding: "6px 6px", textAlign: "center" },
  td: { padding: "5px 6px", borderBottom: "1px solid #f0f0f0", textAlign: "center" },
  pairName: { fontSize: 10, color: "#999" },

  reference: { marginTop: 14, paddingTop: 12, borderTop: "1px solid #e8e8e8", fontSize: 12 },
  refHead: { marginBottom: 8, color: "#333" },
  refRow: { padding: "3px 0", color: "#555", lineHeight: 1.5 },
};
