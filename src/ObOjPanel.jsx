// ---------------- OB/OJ Analysis panel: the table on the left side of the 3D view ----------------
// Overbite and Overjet of the upper front teeth 12, 11, 21, 22 (+ their average), on Initial Position
// and on Final Position. The Final position row follows the Compass moves live (math in obOj.js).

import { OBOJ_TEETH, OVERJET_CLASSES } from "./obOj.js";

const fmt = (v) => (v == null ? "--" : v.toFixed(2));

// one table: header 12 11 21 22 Average, then the Initial position and Final position rows
function ObOjTable({ title, initial, final }) {
  const cols = [...OBOJ_TEETH, "average"];
  const row = (label, values) => (
    <div style={styles.row}>
      <span style={styles.rowLabel}>{label}</span>
      {cols.map((c) => (
        <span key={c} style={c === "average" ? styles.avgCell : styles.cell}>
          {fmt(values ? values[c] : null)}
        </span>
      ))}
    </div>
  );
  return (
    <div style={styles.section}>
      <div style={styles.sectionTitle}>{title}</div>
      <div style={styles.head}>
        <span style={styles.rowLabel} />
        {cols.map((c) => (
          <span key={c} style={c === "average" ? styles.avgCell : styles.cell}>
            {c === "average" ? "Average" : c}
          </span>
        ))}
      </div>
      {row(
        <>
          Initial
          <br />
          position
        </>,
        initial
      )}
      {row(
        <>
          Final
          <br />
          position
        </>,
        final
      )}
    </div>
  );
}

// initial / final: results of computeObOj (obOj.js), or null when that position is not there
// top: where the panel starts (App passes minus the third bar height, so it starts at the third top bar)
export default function ObOjPanel({ initial, final, onClose, top = 16, bottom = 16 }) {
  return (
    <div style={{ ...styles.panel, top, bottom }} onPointerDown={(e) => e.stopPropagation()}>
      <div style={styles.titleRow}>
        <span style={styles.title}>OB/OJ Analysis</span>
        <button style={styles.close} onClick={onClose} title="Close">
          ✕
        </button>
      </div>

      <div style={styles.scroll}>
        <ObOjTable title="Overbite" initial={initial && initial.overbite} final={final && final.overbite} />
        <ObOjTable title="Overjet" initial={initial && initial.overjet} final={final && final.overjet} />
      </div>

      <div style={styles.reference}>
        <div style={styles.refTitle}>Reference</div>
        {OVERJET_CLASSES.map((c) => (
          <div key={c.name} style={styles.refRow}>
            <span style={styles.refName}>{c.name}</span>
            <span style={styles.refRange}>{c.range}</span>
          </div>
        ))}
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
  close: {
    border: "none",
    background: "transparent",
    color: "#999",
    fontSize: 15,
    cursor: "pointer",
    padding: 2,
  },
  scroll: { flex: 1, overflowY: "auto", padding: "14px 14px 12px" },

  // the two tables
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 14, marginBottom: 12 },
  head: {
    display: "flex",
    alignItems: "center",
    background: "#eceef1",
    borderRadius: 2,
    padding: "8px 0",
    fontSize: 12,
    color: "#444",
  },
  row: { display: "flex", alignItems: "center", padding: "7px 0", fontSize: 12 },
  rowLabel: { width: 54, flexShrink: 0, color: "#555", lineHeight: 1.5 },
  cell: { flex: 1, textAlign: "center" },
  avgCell: { flex: 1.5, textAlign: "center" },

  // the overjet classes at the bottom
  reference: {
    margin: "0 14px 14px",
    padding: "12px 14px",
    background: "#f6f7f9",
    borderRadius: 6,
    fontSize: 12,
  },
  refTitle: { marginBottom: 10, color: "#333" },
  refRow: { display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0", color: "#666" },
  refName: { flex: 1 },
  refRange: { whiteSpace: "nowrap" },
};
