// ---------------- Smoothing panel ("Crown Repair"): the box on the right side of the 3D view ----------------
// Carving Knife tab only (Remove Attachment is left out on purpose).
// 1. Click a tooth on the model (it turns yellow).  2. Choose Pull, Intrude or Smooth.
// 3. Set Size (brush circle radius) and Strength.  4. Press and drag on the tooth.
// Bottom icons: reset the selected tooth, Undo, Redo.  Save keeps the changes, Cancel throws them away.
// The brush is SmoothingTool.jsx, the shape change is sculpt.js.

import { useState } from "react";
import { SCULPT_LIMITS } from "./sculpt.js";

const ACCENT = "#6a4fd8"; // purple, like the reference

const TOOLS = [
  {
    key: "pull",
    label: "Pull",
    help: "Drag the mouse to pull a local area of the model outward, for example to make the gingival line clearer.",
  },
  {
    key: "intrude",
    label: "intrude",
    help: "Drag the mouse to push a local area of the model inward, for example to remove a bump.",
  },
  {
    key: "smooth",
    label: "Smooth",
    help: "Drag the mouse to smooth a local area of the model: bumps, dents and sharp steps are evened out.",
  },
];

function ToolIcon({ kind, on }) {
  const c = on ? ACCENT : "#5b4bb7";
  if (kind === "smooth") {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20">
        <rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="none" stroke={c} strokeWidth="1.6" />
        <path d="M2.5 11 C6 8.5 9 13 12 10.5 S16 9.5 17.5 10.5 V14.5 a2 2 0 0 1 -2 2 H4.5 a2 2 0 0 1 -2 -2 Z" fill={c} />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 20 20">
      <path d="M3 15.5 L11.5 7 L14 9.5 L5.5 18 H3 Z" fill={c} />
      <path d="M12.5 6 L14 4.5 L16.5 7 L15 8.5 Z" fill={c} />
      {kind === "pull" ? (
        <path d="M14.5 13.5 h5 M17 11 v5" stroke={c} strokeWidth="1.6" />
      ) : (
        <path d="M14.5 13.5 h5" stroke={c} strokeWidth="1.6" />
      )}
    </svg>
  );
}

const ResetIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <path d="M13 6.5A5.2 5.2 0 0 0 3.6 5" />
    <path d="M3.3 2.2V5.2H6.3" />
    <path d="M3 9.5A5.2 5.2 0 0 0 12.4 11" />
    <path d="M12.7 13.8V10.8H9.7" />
  </svg>
);
const UndoIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <path d="M3.5 3V6.5H7" />
    <path d="M3.8 6.3A5.2 5.2 0 1 1 3.3 10" />
  </svg>
);
const RedoIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <path d="M12.5 3V6.5H9" />
    <path d="M12.2 6.3A5.2 5.2 0 1 0 12.7 10" />
  </svg>
);

function ValueRow({ label, info, value, limits, unit, decimals, onChange }) {
  const [text, setText] = useState(null); // what is typed in the box (null = show the value)
  const clamp = (v) => Math.min(limits.max, Math.max(limits.min, v));
  const commit = () => {
    const v = parseFloat(text);
    if (!Number.isNaN(v)) onChange(clamp(v));
    setText(null);
  };
  return (
    <div style={styles.valueRow}>
      <span style={styles.valueLabel}>{label}</span>
      <span style={styles.info} title={info}>i</span>
      <input
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={styles.slider}
      />
      <input
        type="text"
        value={text !== null ? text : value.toFixed(decimals)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
        style={styles.number}
      />
      <span style={styles.unit}>{unit}</span>
    </div>
  );
}

// tool: null | "pull" | "intrude" | "smooth"; settings: { size, strength } of that tool
// tooth: number of the selected tooth ("11") or null; message: short warning shown at the top, or null
export default function SmoothingPanel({
  tool,
  onToolChange,
  settings,
  onSettingsChange,
  tooth,
  message,
  canReset,
  canUndo,
  canRedo,
  onReset,
  onUndo,
  onRedo,
  onSave,
  onCancel,
  top = 16,
}) {
  const [tip, setTip] = useState(null); // tool under the mouse (shows its help)
  const isSmooth = tool === "smooth";
  const iconButton = (enabled) => ({ ...styles.iconButton, color: enabled ? "#444" : "#c8c8c8", cursor: enabled ? "pointer" : "default" });

  return (
    <div style={{ ...styles.panel, top }} onPointerDown={(e) => e.stopPropagation()}>
      {message && <div style={styles.toast}>⚠ {message}</div>}

      <div style={styles.titleRow}>
        <span style={styles.title}>Crown Repair</span>
        <button style={styles.cancel} onClick={onCancel}>
          Cancel
        </button>
        <button style={styles.save} onClick={onSave}>
          Save
        </button>
      </div>

      <div style={styles.tabs}>
        <span style={styles.tab}>Carving Knife</span>
      </div>

      <div style={styles.body}>
        <div style={styles.hint}>
          <span style={{ color: ACCENT }}>●</span> Select a tooth and use the Sculpting Tool to restore the crown.
        </div>
        <div style={styles.selected}>Selected tooth: {tooth ? <b>{tooth}</b> : <span style={{ color: "#999" }}>none (click a tooth)</span>}</div>

        <div style={styles.toolRow}>
          {TOOLS.map((t) => (
            <div
              key={t.key}
              style={styles.toolCell}
              onClick={() => onToolChange(tool === t.key ? null : t.key)} // the icon or the name: both choose the tool
              onMouseEnter={() => setTip(t.key)}
              onMouseLeave={() => setTip(null)}
            >
              <button style={{ ...styles.toolButton, borderColor: tool === t.key ? ACCENT : "#e2e2e2", background: tool === t.key ? "#f1edff" : "#fff" }}>
                <ToolIcon kind={t.key} on={tool === t.key} />
              </button>
              <span style={{ ...styles.toolLabel, color: tool === t.key ? ACCENT : "#333" }}>{t.label}</span>
              {tip === t.key && <div style={styles.tooltip}>{t.help}</div>}
            </div>
          ))}
        </div>

        {tool && settings && (
          <div style={styles.values}>
            <ValueRow
              label="Size"
              info="Radius of the brush circle (mm)."
              value={settings.size}
              limits={SCULPT_LIMITS.size}
              unit="mm"
              decimals={2}
              onChange={(v) => onSettingsChange({ ...settings, size: v })}
            />
            <ValueRow
              label="Strength"
              info={
                isSmooth
                  ? "How strongly bumps are evened out (0.10 gentle ... 2.00 strong)."
                  : "How far the surface moves every moment the mouse is held (µm, 1000 µm = 1 mm)."
              }
              value={settings.strength}
              limits={isSmooth ? SCULPT_LIMITS.smooth : SCULPT_LIMITS.push}
              unit={isSmooth ? "" : "µm"}
              decimals={isSmooth ? 2 : 1}
              onChange={(v) => onSettingsChange({ ...settings, strength: v })}
            />
          </div>
        )}

        <div style={styles.bottomRow}>
          <button style={iconButton(canReset)} disabled={!canReset} onClick={onReset} title="Reset the selected tooth to how it was">
            <ResetIcon />
          </button>
          <button style={iconButton(canUndo)} disabled={!canUndo} onClick={onUndo} title="Undo (Ctrl+Z)">
            <UndoIcon />
          </button>
          <button style={iconButton(canRedo)} disabled={!canRedo} onClick={onRedo} title="Redo (Ctrl+Y)">
            <RedoIcon />
          </button>
        </div>
      </div>
    </div>
  );
}

const styles = {
  panel: {
    position: "absolute",
    right: 190, // left of the Upper / Lower buttons
    width: 270,
    maxWidth: "calc(100% - 32px)",
    background: "#fff",
    borderRadius: 4,
    boxShadow: "0 4px 18px rgba(0, 0, 0, 0.18)",
    fontFamily: "Roboto, Arial, sans-serif",
    color: "#222",
    zIndex: 11,
  },
  toast: {
    position: "absolute",
    top: "100%", // just under the panel
    marginTop: 8,
    left: 0,
    right: 0,
    padding: "7px 10px",
    background: "#fff",
    border: "1px solid #f3c2c2",
    borderRadius: 4,
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.15)",
    color: "#c62828",
    fontSize: 12,
  },
  titleRow: { display: "flex", alignItems: "center", gap: 8, padding: "12px 12px 10px" },
  title: { flex: 1, fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  cancel: { padding: "5px 12px", fontSize: 12, background: "#fff", border: "1px solid #ddd", borderRadius: 4, cursor: "pointer" },
  save: { padding: "5px 14px", fontSize: 12, background: ACCENT, color: "#fff", border: "none", borderRadius: 4, cursor: "pointer" },
  tabs: { display: "flex", borderBottom: "1px solid #eee", padding: "0 12px" },
  tab: { padding: "6px 4px 7px", fontSize: 12, color: ACCENT, borderBottom: `2px solid ${ACCENT}` },
  body: { padding: "10px 12px 10px" },
  hint: { background: "#f1edff", color: "#5b4bb7", fontSize: 11, lineHeight: 1.45, padding: "6px 8px", borderRadius: 4 },
  selected: { fontSize: 12, color: "#444", margin: "8px 0 2px" },
  toolRow: { display: "flex", justifyContent: "space-around", padding: "10px 0 4px" },
  toolCell: { cursor: "pointer", position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, width: 64 },
  toolButton: {
    width: 32,
    height: 32,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "1px solid #e2e2e2",
    borderRadius: 4,
    cursor: "pointer",
    padding: 0,
  },
  toolLabel: { fontSize: 11 },
  tooltip: {
    position: "absolute",
    bottom: "100%",
    right: 0,
    marginBottom: 6,
    width: 220,
    padding: "6px 8px",
    background: "rgba(40, 40, 46, 0.92)",
    color: "#fff",
    fontSize: 11,
    lineHeight: 1.4,
    borderRadius: 4,
    zIndex: 2,
    pointerEvents: "none",
  },
  values: { background: "#f7f7f9", borderRadius: 4, padding: "8px 8px 4px", marginTop: 8 },
  valueRow: { display: "flex", alignItems: "center", gap: 5, marginBottom: 6 },
  valueLabel: { width: 50, fontSize: 11, color: "#333" },
  info: {
    width: 11,
    height: 11,
    lineHeight: "11px",
    textAlign: "center",
    fontSize: 8,
    color: "#aaa",
    border: "1px solid #ccc",
    borderRadius: "50%",
    cursor: "help",
    flex: "0 0 auto",
  },
  slider: { flex: 1, minWidth: 0, accentColor: ACCENT },
  number: { width: 38, fontSize: 11, padding: "2px 4px", border: "1px solid #ddd", borderRadius: 3, textAlign: "right" },
  unit: { width: 18, fontSize: 11, color: "#555" },
  bottomRow: { display: "flex", justifyContent: "space-around", marginTop: 10, paddingTop: 8, borderTop: "1px solid #f0f0f0" },
  iconButton: { border: "none", background: "transparent", padding: 4, display: "flex" },
};
