// ---------------- Crowding Analysis panel: the table on the left side of the 3D view ----------------
// Select Tooth (3-3 / 5-5 / 6-6), then for the upper (Maxillary) and lower (Mandibular) jaw:
//   current length of the dental arch (room there is), required length (room the teeth need),
//   crowding amount (required - current) and the conclusion, plus the Reference range box (math in crowding.js).

import { CROWDING_RANGES, CROWDING_CLASSES } from "./crowding.js";

const fmt = (v) => (v == null ? "--" : v.toFixed(2));

// crowding: result of computeCrowding (crowding.js) or null; range: "3-3" / "5-5" / "6-6"
// top: where the panel starts (App passes minus the third bar height, so it starts at the third top bar)
export default function CrowdingPanel({ crowding, range, onRangeChange, onClose, top = 16, bottom = 16 }) {
  const up = crowding ? crowding.upper[range] : null;
  const low = crowding ? crowding.lower[range] : null;
  const row = (label, key, format = fmt) => (
    <div style={styles.row}>
      <span style={styles.rowLabel}>{label}</span>
      <span style={styles.cell}>{up ? format(up[key]) : "--"}</span>
      <span style={styles.cell}>{low ? format(low[key]) : "--"}</span>
    </div>
  );
  // a missing end tooth (e.g. no 26) means that jaw cannot be measured for this range
  const missingNote = [
    ["Maxillary", up],
    ["Mandibular", low],
  ]
    .filter(([, r]) => r && r.current == null && r.missing.length)
    .map(([name, r]) => `${name}: tooth ${r.missing.join(", ")} not found`);

  return (
    <div style={{ ...styles.panel, top, bottom }} onPointerDown={(e) => e.stopPropagation()}>
      <div style={styles.titleRow}>
        <span style={styles.title}>Crowding Analysis</span>
        <button style={styles.close} onClick={onClose} title="Close">
          ✕
        </button>
      </div>

      <div style={styles.scroll}>
        <div style={styles.sectionTitle}>Select Tooth</div>
        {CROWDING_RANGES.map((r) => (
          <button
            key={r}
            style={{ ...styles.rangeButton, ...(r === range ? styles.rangeButtonOn : null) }}
            onClick={() => onRangeChange(r)}
          >
            {r}
          </button>
        ))}

        <div style={{ ...styles.sectionTitle, marginTop: 18 }}>Dental arch length analysis</div>
        <div style={styles.head}>
          <span style={styles.rowLabel}>Type</span>
          <span style={styles.cell}>
            Maxillary
            <br />
            (mm)
          </span>
          <span style={styles.cell}>
            Mandibular
            <br />
            (mm)
          </span>
        </div>
        <div style={styles.subTitle}>Actual measured data of model</div>
        {row("Current length of dental arch", "current")}
        {row("Required length of dental arch", "required")}
        {row("Crowding amount", "crowding")}
        {row("Conclusion", "conclusion", (v) => v || "--")}
        {missingNote.length > 0 && <div style={styles.note}>{missingNote.join(". ")}</div>}

        <div style={styles.reference}>
          <div style={styles.refHead}>
            <span>Reference range</span>
            <span style={styles.unit}>Unit: mm</span>
          </div>
          {CROWDING_CLASSES.map((c) => (
            <div key={c.name} style={styles.refRow}>
              <span style={styles.refName}>{c.name}</span>
              <span style={styles.refRange}>{c.range}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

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

  // 3-3 / 5-5 / 6-6
  rangeButton: {
    display: "block",
    width: "100%",
    padding: "7px 0",
    marginBottom: 8,
    border: "1px solid transparent",
    borderRadius: 4,
    background: "#f2f3f5",
    color: "#444",
    fontSize: 12,
    cursor: "pointer",
  },
  rangeButtonOn: { background: "#fff", border: "1px solid #6a55c9", color: "#6a55c9" },

  // the table
  head: { display: "flex", alignItems: "flex-start", padding: "6px 0", fontSize: 12, color: "#666", lineHeight: 1.5 },
  subTitle: { fontSize: 12, color: "#333", padding: "8px 0 4px" },
  row: { display: "flex", alignItems: "flex-start", padding: "6px 0", fontSize: 12 },
  rowLabel: { width: 96, flexShrink: 0, color: "#444", lineHeight: 1.5 },
  cell: { flex: 1, textAlign: "center", lineHeight: 1.5 },
  note: { fontSize: 11, color: "#b25b00", padding: "4px 0" },

  // the Reference range box
  reference: { marginTop: 14, paddingTop: 12, borderTop: "1px solid #e8e8e8", fontSize: 12 },
  refHead: { display: "flex", justifyContent: "space-between", marginBottom: 8, color: "#333" },
  unit: { color: "#888" },
  refRow: { display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0", color: "#555" },
  refName: { flex: 1 },
  refRange: { textAlign: "right", maxWidth: 140 },
};
