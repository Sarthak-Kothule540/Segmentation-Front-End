// ---------------- Spee Curve Analysis panel: the table on the left side of the 3D view ----------------
// Spee Curve Depth of the lower teeth, Left Side and Right Side, in mm (math in speeCurve.js).
// Depth = how far the deepest back-tooth tip sits below the straight line from the canine tip to the last molar tip.

const fmt = (v) => (v == null ? "--" : (Math.round(v * 100) / 100).toString());

// spee: result of computeSpeeCurve (speeCurve.js) or null; jaw: "lower" (default) or "upper"
// top: where the panel starts (App passes minus the third bar height, so it starts at the third top bar)
export default function SpeeCurvePanel({ spee, jaw = "lower", onClose, top = 16, bottom = 16 }) {
  const sides = spee ? spee[jaw] : null;
  const cell = (s) => (
    <div style={styles.valueCell}>
      <span style={styles.value}>{s ? fmt(s.depth) : "--"}</span>
      {s && s.depth != null && <span style={styles.unit}> mm</span>}
    </div>
  );
  const info = (name, s) => {
    if (!s) return null;
    if (s.depth == null) return `${name}: tooth ${s.missing.join(", ")} not found`;
    return `${name}: line ${s.ends[0]} → ${s.ends[1]}, deepest tooth ${s.deepestTooth}`;
  };
  const left = sides ? sides.left : null;
  const right = sides ? sides.right : null;

  return (
    <div style={{ ...styles.panel, top, bottom }} onPointerDown={(e) => e.stopPropagation()}>
      <div style={styles.titleRow}>
        <span style={styles.title}>Spee Curve Analysis</span>
        <button style={styles.close} onClick={onClose} title="Close">
          ✕
        </button>
      </div>

      <div style={styles.scroll}>
        <div style={styles.sectionTitle}>Spee Curve Depth</div>
        <div style={styles.headRow}>
          <span style={styles.head}>Left Side</span>
          <span style={styles.head}>Right Side</span>
        </div>
        <div style={styles.valueRow}>
          {cell(left)}
          {cell(right)}
        </div>

        <div style={styles.notes}>
          {[info("Left", left), info("Right", right)].filter(Boolean).map((t) => (
            <div key={t}>{t}</div>
          ))}
        </div>

        <div style={styles.reference}>
          <div style={styles.refHead}>What the number means</div>
          <div style={styles.refRow}>A pink line joins the canine tip and the last molar tip on each side.</div>
          <div style={styles.refRow}>Depth = how far the deepest tooth tip in between sits below that line.</div>
          <div style={styles.refRow}>About 0 to 2 mm: normal, fairly flat curve.</div>
          <div style={styles.refRow}>More than 2 mm: deep curve.</div>
          <div style={styles.refRow}>Below 0: the tips stand above the line (reverse curve).</div>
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

  // Left Side / Right Side grey boxes, and the big numbers under them
  headRow: { display: "flex", gap: 8 },
  head: { flex: 1, textAlign: "center", padding: "6px 0", background: "#f2f3f5", color: "#444", fontSize: 12, borderRadius: 2 },
  valueRow: { display: "flex", gap: 8, marginTop: 8 },
  valueCell: { flex: 1, textAlign: "center", padding: "4px 0" },
  value: { fontSize: 22, fontWeight: 500 },
  unit: { fontSize: 14, fontWeight: 500 },

  notes: { fontSize: 11, color: "#888", marginTop: 10, lineHeight: 1.6 },

  reference: { marginTop: 14, paddingTop: 12, borderTop: "1px solid #e8e8e8", fontSize: 12 },
  refHead: { marginBottom: 8, color: "#333" },
  refRow: { padding: "3px 0", color: "#555", lineHeight: 1.5 },
};
