// src/components/structure/shared.js
//
// Costanti e funzioni comuni della Struttura (calcestruzzo e acciaio): colori dei
// diagrammi, scala orizzontale dei disegni, formattazione, valori di una sezione.
import { createPortal } from "react-dom";
import { charPosition, charRef, valuesAt } from "../../lib/structure/beamAnalysis";

export const C_POS = "#0284c7", C_NEG = "#dc2626", C_TRASL = "#7c3aed", C_SLE = "#16a34a", C_V = "#ca8a04", C_SEC = "#64748b";   // sezioni: grigio ardesia sobrio
export const C_CUR = "#0ea5e9";

export const fmt = (v, dec = 1) => (v === null || v === undefined || Number.isNaN(v) ? "–" : Number(v).toLocaleString("it-IT", { minimumFractionDigits: dec, maximumFractionDigits: dec }));
export const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// tutti i modal e i pannelli sovrapposti si aprono su #modal-root (index.html),
// come gli altri modal dell'hub; in mancanza, su document.body
export const toModalRoot = (node) => createPortal(node, document.getElementById("modal-root") ?? document.body);

// scala orizzontale comune dei disegni della trave
export const W = 1100, ML = 56, MR = 40;
export const useX = (L) => (x) => ML + (x / (L || 1)) * (W - ML - MR);
// ascissa del puntatore → x [m]
export function pickX(e, svg, L) {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: ((loc.x - ML) / (W - ML - MR)) * L, sx: loc.x, sy: loc.y };
}


// valori di calcolo di una sezione: inviluppo (traslato o no) con le eventuali sovrascritture
// trave con le sezioni caratteristiche nella posizione data dall'analisi
export function withCharPositions(b, an) {
    if (!b || !an?.ok) return b;
    let changed = false;
    const secs = b.sections.map((q) => {
        const x = charPosition(b, an, charRef(q));
        if (x === null) return q;
        const xr = Math.round(x * 1000) / 1000;
        if (Math.abs(xr - q.x) < 1e-9) return q;
        changed = true;
        return { ...q, x: xr };
    });
    return changed ? { ...b, sections: secs.sort((p, q) => p.x - q.x) } : b;
}

// chiave dei dati che entrano nell'analisi (senza sezioni, frecce e nome)
export const structKey = (b) => JSON.stringify({ ...b, sections: undefined, defl: undefined, name: undefined, floorId: undefined });

export function sectionValues(beam, an, sec) {
    const v = an?.ok ? valuesAt(an, sec.x) : null;
    const useT = beam.useTranslated !== false;
    const o = sec.over ?? {};
    // valori arrotondati a 0,01 (kN, kNm): passano così negli strumenti della cascata
    const r2 = (x) => Math.round(x * 100) / 100 + 0;
    const pick = (k, auto) => (o[k] !== undefined && o[k] !== null && o[k] !== "" ? Number(o[k]) : r2(auto));
    const gov = (mx, mn) => (Math.abs(mn) > Math.abs(mx) ? mn : mx);
    return {
        Mpos: pick("Mpos", v ? Math.max(0, useT ? v.MmaxT : v.MmaxU) : 0),
        Mneg: pick("Mneg", v ? Math.min(0, useT ? v.MminT : v.MminU) : 0),
        V: pick("V", v ? v.VabsU : 0),
        Mrara: pick("Mrara", v ? gov(v.MmaxR, v.MminR) : 0),
        Mqp: pick("Mqp", v ? gov(v.MmaxQ, v.MminQ) : 0),
        raw: v,
    };
}
