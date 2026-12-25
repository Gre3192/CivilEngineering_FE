// src/components/actions/wind/format.js
//
// Formattazione dei coefficienti e delle pressioni del vento.
import { fmt } from "../kit";

// coefficiente con segno: +0,80 / −1,20
export const sg = (v, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), d)}`);
// pressione in kN/m² con segno
export const kn = (v) => sg(v / 1000, 3);

// colore di una zona: depressione in rosso, pressione in azzurro, intensità con |c|
export function cpeFill(c) {
    if (!Number.isFinite(c) || Math.abs(c) < 0.05) return "rgba(148,163,184,0.18)";
    const k = Math.min(Math.abs(c) / 2.2, 1) * 0.5 + 0.12;
    return c < 0 ? `rgba(239,68,68,${k})` : `rgba(14,165,233,${k})`;
}
