// src/lib/steel/sections.js
//
// Proprietà statiche delle sezioni in acciaio:
//   - profili del sagomario (profileData.js): I/H laminati con raccordi (formule
//     chiuse dei sagomari), tubolari circolari, quadri e rettangolari (EN 10210-2:
//     r_o = 1,5 t, r_i = t), angolari a lati uguali;
//   - sezioni personalizzate: unione di figure (rettangoli, cerchi, poligoni, anche
//     vuote) di cui si calcola la geometria delle masse con le formule dei poligoni.
// Unità: mm, mm², mm³, mm⁴, mm⁶; peso g in kN/m (78,5 kN/m³).
// Assi: y orizzontale (asse forte per le travi), z verticale verso l'alto.

import { PROFILE_DATA } from "./profileData.js";

export const GAMMA_STEEL = 78.5;                 // peso specifico [kN/m³]
const PI = Math.PI;

export const PROFILE_SERIES = [
    { id: "IPE", label: "IPE", family: "I" },
    { id: "HEA", label: "HEA", family: "I" },
    { id: "HEAA", label: "HEAA", family: "I" },
    { id: "HEB", label: "HEB", family: "I" },
    { id: "HEM", label: "HEM", family: "I" },
    { id: "RHS", label: "Tubolari rettangolari (RHS)", family: "RHS" },
    { id: "SHS", label: "Tubolari quadri (SHS)", family: "RHS" },
    { id: "CHS", label: "Tubolari circolari (CHS)", family: "CHS" },
    { id: "L", label: "Angolari a lati uguali (L)", family: "L" },
];
export const seriesOf = (name) => PROFILE_SERIES.find((s) => PROFILE_DATA[s.id].some((r) => r[0] === name)) ?? null;
export const profilesOf = (series) => (PROFILE_DATA[series] ?? []).map((r) => r[0]);

/* ------------------------------------------------------------------ */
/* motore dei poligoni                                                 */
/* ------------------------------------------------------------------ */
// poligono = [[y, z], …]; hole = true per le parti vuote
function polyRaw(pts) {
    let A = 0, Sy = 0, Sz = 0, Iyy = 0, Izz = 0, Iyz = 0;   // Sy = ∫z dA, Sz = ∫y dA, Iyy = ∫z², Izz = ∫y², Iyz = ∫yz
    for (let i = 0; i < pts.length; i++) {
        const [y0, z0] = pts[i], [y1, z1] = pts[(i + 1) % pts.length];
        const c = y0 * z1 - y1 * z0;
        A += c / 2;
        Sz += ((y0 + y1) * c) / 6;
        Sy += ((z0 + z1) * c) / 6;
        Izz += ((y0 * y0 + y0 * y1 + y1 * y1) * c) / 12;
        Iyy += ((z0 * z0 + z0 * z1 + z1 * z1) * c) / 12;
        Iyz += ((y0 * z1 + 2 * y0 * z0 + 2 * y1 * z1 + y1 * z0) * c) / 24;
    }
    return { A, Sy, Sz, Iyy, Izz, Iyz };
}
// contributo con segno: + piena, − vuota (indipendente dal verso dei vertici)
function partRaw(p) {
    const r = polyRaw(p.pts);
    const k = (r.A < 0 ? -1 : 1) * (p.hole ? -1 : 1);
    return { A: k * r.A, Sy: k * r.Sy, Sz: k * r.Sz, Iyy: k * r.Iyy, Izz: k * r.Izz, Iyz: k * r.Iyz };
}
// taglio di un poligono col semipiano s·(coord − c) ≥ 0 (Sutherland–Hodgman)
function clip(pts, axis, c, s) {
    const inside = (p) => s * (p[axis] - c) >= 0;
    const out = [];
    for (let i = 0; i < pts.length; i++) {
        const P = pts[i], Q = pts[(i + 1) % pts.length];
        const pin = inside(P), qin = inside(Q);
        if (pin) out.push(P);
        if (pin !== qin) {
            const t = (c - P[axis]) / (Q[axis] - P[axis]);
            out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]);
        }
    }
    return out;
}
// area e momento statico (rispetto a coord = c) della parte con s·(coord − c) ≥ 0
function sideOf(parts, axis, c, s) {
    let A = 0, S = 0;
    for (const p of parts) {
        const q = clip(p.pts, axis, c, s);
        if (q.length < 3) continue;
        const r = partRaw({ pts: q, hole: p.hole });
        A += r.A;
        S += (axis === 1 ? r.Sy : r.Sz) - c * r.A;
    }
    return { A, S };
}
// modulo plastico rispetto all'asse (axis = 1: asse y orizzontale, fibre z; 0: asse z)
function plasticModulus(parts, axis, lo, hi, Atot) {
    let a = lo, b = hi;
    for (let it = 0; it < 80; it++) {
        const m = (a + b) / 2;
        const up = sideOf(parts, axis, m, 1).A;
        if (up > Atot / 2) a = m; else b = m;
    }
    const c = (a + b) / 2;
    const up = sideOf(parts, axis, c, 1), dn = sideOf(parts, axis, c, -1);
    return { W: up.S - dn.S, c };
}

// geometria delle masse di un insieme di figure
export function polygonProps(parts) {
    const raw = parts.map(partRaw);
    const sum = (k) => raw.reduce((t, r) => t + r[k], 0);
    const A = sum("A");
    if (!(A > 1e-9)) return null;
    const yG = sum("Sz") / A, zG = sum("Sy") / A;
    const Iy = sum("Iyy") - A * zG * zG;           // ∫(z − zG)² dA
    const Iz = sum("Izz") - A * yG * yG;
    const Iyz = sum("Iyz") - A * yG * zG;
    // assi principali: θ dall'asse y
    const th = 0.5 * Math.atan2(-2 * Iyz, Iy - Iz);
    const Im = (Iy + Iz) / 2, Ir = Math.sqrt(((Iy - Iz) / 2) ** 2 + Iyz * Iyz);
    const all = parts.filter((p) => !p.hole).flatMap((p) => p.pts);
    const ys = all.map((p) => p[0]), zs = all.map((p) => p[1]);
    const ymin = Math.min(...ys), ymax = Math.max(...ys), zmin = Math.min(...zs), zmax = Math.max(...zs);
    const wy = plasticModulus(parts, 1, zmin, zmax, A), wz = plasticModulus(parts, 0, ymin, ymax, A);
    return {
        A, yG, zG, Iy, Iz, Iyz, I1: Im + Ir, I2: Im - Ir, theta: th,
        Wely: Iy / Math.max(zmax - zG, zG - zmin), Welz: Iz / Math.max(ymax - yG, yG - ymin),
        Wply: wy.W, Wplz: wz.W, zPl: wy.c, yPl: wz.c,
        iy: Math.sqrt(Iy / A), iz: Math.sqrt(Iz / A),
        bbox: { ymin, ymax, zmin, zmax },
    };
}

// archi e figure elementari (poligoni)
export function arcPts(cy, cz, r, a0, a1, n = 8) {
    return Array.from({ length: n + 1 }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / n;
        return [cy + r * Math.cos(a), cz + r * Math.sin(a)];
    });
}
export const rectPts = (y, z, b, h) => [[y - b / 2, z - h / 2], [y + b / 2, z - h / 2], [y + b / 2, z + h / 2], [y - b / 2, z + h / 2]];
export const circlePts = (y, z, r, n = 48) => arcPts(y, z, r, 0, 2 * PI, n).slice(0, n);
// rettangolo con gli spigoli arrotondati (raggio rr) centrato in (y, z)
export function roundRectPts(y, z, b, h, rr, n = 6) {
    if (rr <= 0) return rectPts(y, z, b, h);
    const hb = b / 2 - rr, hh = h / 2 - rr;
    return [
        ...arcPts(y + hb, z - hh, rr, -PI / 2, 0, n),
        ...arcPts(y + hb, z + hh, rr, 0, PI / 2, n),
        ...arcPts(y - hb, z + hh, rr, PI / 2, PI, n),
        ...arcPts(y - hb, z - hh, rr, PI, 1.5 * PI, n),
    ];
}

/* ------------------------------------------------------------------ */
/* profili del sagomario                                               */
/* ------------------------------------------------------------------ */
// contorno di un doppio T con raccordi (per il disegno), centro in (0, 0)
function iOutline(h, b, tw, tf, r) {
    const yh = h / 2, yi = h / 2 - tf, bw = tw / 2, bf = b / 2;
    const right = [
        [bf, -yh], [bf, -yi],
        ...arcPts(bw + r, -yi + r, r, -PI / 2, -PI, 6),
        ...arcPts(bw + r, yi - r, r, PI, PI / 2, 6),
        [bf, yi], [bf, yh],
    ];
    const left = right.map(([y, z]) => [-y, z]).reverse();
    return [...right, ...left];
}

function iProps([id, h, b, tw, tf, r], series) {
    const A = 2 * b * tf + (h - 2 * tf) * tw + (4 - PI) * r * r;
    const Iy = (b * h ** 3 - (b - tw) * (h - 2 * tf) ** 3) / 12 + 0.03 * r ** 4 + 0.2146 * r * r * (h - 2 * tf - 0.4468 * r) ** 2;
    const Iz = (2 * tf * b ** 3 + (h - 2 * tf) * tw ** 3) / 12 + 0.03 * r ** 4 + 0.2146 * r * r * (tw + 0.4468 * r) ** 2;
    const Wply = (tw * h * h) / 4 + (b - tw) * (h - tf) * tf + ((4 - PI) / 2) * r * r * (h - 2 * tf) + ((3 * PI - 10) / 3) * r ** 3;
    const Wplz = (b * b * tf) / 2 + ((h - 2 * tf) * tw * tw) / 4 + r ** 3 * (10 / 3 - PI) + (2 - PI / 2) * r * r * tw;
    const D = ((tf + r) ** 2 + tw * (r + tw / 4)) / (2 * r + tf);
    const It = (2 / 3) * (b - 0.63 * tf) * tf ** 3 + ((h - 2 * tf) * tw ** 3) / 3 + 2 * (tw / tf) * (0.145 + 0.1 * (r / tf)) * D ** 4;
    const Iw = (Iz * (h - tf) ** 2) / 4;
    const hw = h - 2 * tf;
    const Avz = Math.max(A - 2 * b * tf + (tw + 2 * r) * tf, hw * tw);   // EC3 §6.2.6(3)a (η = 1)
    const Avy = 2 * b * tf;
    return {
        id, series, family: "I", h, b, tw, tf, r, hw, tmax: Math.max(tw, tf),
        A, Iy, Iz, Wely: (2 * Iy) / h, Welz: (2 * Iz) / b, Wply, Wplz, iy: Math.sqrt(Iy / A), iz: Math.sqrt(Iz / A),
        It, Iw, Avz, Avy,
        cWeb: h - 2 * tf - 2 * r, cFlange: (b - tw - 2 * r) / 2,
        outline: [{ pts: iOutline(h, b, tw, tf, r) }],
    };
}

function chsProps([id, D, t]) {
    const d = D - 2 * t;
    const A = (PI * (D * D - d * d)) / 4, I = (PI * (D ** 4 - d ** 4)) / 64;
    return {
        id, series: "CHS", family: "CHS", D, t, h: D, b: D, tmax: t,
        A, Iy: I, Iz: I, Wely: (2 * I) / D, Welz: (2 * I) / D, Wply: (D ** 3 - d ** 3) / 6, Wplz: (D ** 3 - d ** 3) / 6,
        iy: Math.sqrt(I / A), iz: Math.sqrt(I / A), It: 2 * I, Iw: 0, Avz: (2 * A) / PI, Avy: (2 * A) / PI,
        outline: [{ pts: circlePts(0, 0, D / 2) }, { pts: circlePts(0, 0, d / 2), hole: true }],
    };
}

function rhsProps(id, h, b, t, series) {
    const ro = 1.5 * t, ri = t;                                   // EN 10210-2
    const parts = [{ pts: roundRectPts(0, 0, b, h, ro) }, { pts: roundRectPts(0, 0, b - 2 * t, h - 2 * t, ri), hole: true }];
    const P = polygonProps(parts);
    const Rc = (ro + ri) / 2, hp = h - t, bp = b - t;
    const Ah = bp * hp - Rc * Rc * (4 - PI), per = 2 * (bp + hp) - 2 * Rc * (4 - PI);
    const It = (4 * Ah * Ah * t) / per + (t ** 3 * per) / 3;
    return {
        id, series, family: "RHS", h, b, t, tmax: t,
        A: P.A, Iy: P.Iy, Iz: P.Iz, Wely: P.Wely, Welz: P.Welz, Wply: P.Wply, Wplz: P.Wplz, iy: P.iy, iz: P.iz,
        It, Iw: 0, Avz: (P.A * h) / (b + h), Avy: (P.A * b) / (b + h), hw: h - 2 * t,
        cWeb: h - 3 * t, cFlange: b - 3 * t,
        outline: parts,
    };
}

function lProps([id, a, t, r1, r2]) {
    // tallone nell'origine, lati lungo +y e +z
    const pts = [
        [0, 0], [a, 0],
        ...arcPts(a - r2, t - r2, r2, 0, PI / 2, 4),
        ...arcPts(t + r1, t + r1, r1, -PI / 2, -PI, 6),
        ...arcPts(t - r2, a - r2, r2, 0, PI / 2, 4),
        [0, a],
    ];
    const P = polygonProps([{ pts }]);
    const sh = pts.map(([y, z]) => [y - P.yG, z - P.zG]);
    return {
        id, series: "L", family: "L", a, t, h: a, b: a, tmax: t,
        A: P.A, Iy: P.Iy, Iz: P.Iz, Iu: P.I1, Iv: P.I2, iv: Math.sqrt(P.I2 / P.A), iu: Math.sqrt(P.I1 / P.A),
        Wely: P.Wely, Welz: P.Welz, Wply: P.Wply, Wplz: P.Wplz, iy: P.iy, iz: P.iz,
        It: (2 * a - t) * t ** 3 / 3, Iw: 0, Avz: a * t, Avy: a * t, yG: P.yG, zG: P.zG,
        cWeb: a, cFlange: a,
        outline: [{ pts: sh }],
    };
}

const cache = new Map();
export function profileProps(name) {
    if (cache.has(name)) return cache.get(name);
    const s = seriesOf(name);
    if (!s) return null;
    const row = PROFILE_DATA[s.id].find((r) => r[0] === name);
    let p;
    if (s.family === "I") p = iProps(row, s.id);
    else if (s.id === "CHS") p = chsProps(row);
    else if (s.id === "SHS") p = rhsProps(row[0], row[1], row[1], row[2], "SHS");
    else if (s.id === "RHS") p = rhsProps(row[0], row[1], row[2], row[3], "RHS");
    else p = lProps(row);
    p.g = (p.A * GAMMA_STEEL) / 1e6;                 // kN/m
    p.mass = (p.A * 7850) / 1e6;                     // kg/m
    cache.set(name, p);
    return p;
}

/* ------------------------------------------------------------------ */
/* sezione personalizzata                                              */
/* ------------------------------------------------------------------ */
// figure: { type: "rect", y, z, b, h } | { type: "circle", y, z, d } | { type: "poly", pts: "y,z; y,z; …" }
// con hole: true per i vuoti. Coordinate del centro in mm.
export function parsePoly(s) {
    return String(s ?? "").split(/[;\n]/).map((t) => t.trim()).filter(Boolean)
        .map((t) => t.split(/[\s,]+/).map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite)).map(([y, z]) => [y, z]);
}
export function shapePts(f) {
    const n = (v) => Number(v) || 0;
    if (f.type === "circle") return n(f.d) > 0 ? circlePts(n(f.y), n(f.z), n(f.d) / 2) : [];
    if (f.type === "poly") return parsePoly(f.pts);
    return n(f.b) > 0 && n(f.h) > 0 ? rectPts(n(f.y), n(f.z), n(f.b), n(f.h)) : [];
}
// modelli di partenza (figure in mm)
export const CUSTOM_TEMPLATES = [
    { id: "iweld", label: "Doppio T saldato", shapes: [{ type: "rect", y: 0, z: 290, b: 250, h: 20 }, { type: "rect", y: 0, z: 0, b: 10, h: 560 }, { type: "rect", y: 0, z: -290, b: 250, h: 20 }] },
    { id: "iasym", label: "Doppio T asimmetrico", shapes: [{ type: "rect", y: 0, z: 242.5, b: 200, h: 15 }, { type: "rect", y: 0, z: 0, b: 10, h: 470 }, { type: "rect", y: 0, z: -245, b: 300, h: 20 }] },
    { id: "box", label: "Cassone saldato", shapes: [{ type: "rect", y: 0, z: 0, b: 300, h: 500 }, { type: "rect", y: 0, z: 0, b: 260, h: 460, hole: true }] },
    { id: "tee", label: "Sezione a T", shapes: [{ type: "rect", y: 0, z: 140, b: 200, h: 20 }, { type: "rect", y: 0, z: 0, b: 12, h: 260 }] },
    { id: "channel", label: "Sezione a C", shapes: [{ type: "rect", y: -95, z: 0, b: 10, h: 280 }, { type: "rect", y: -45, z: 145, b: 110, h: 10 }, { type: "rect", y: -45, z: -145, b: 110, h: 10 }] },
    { id: "rect", label: "Piatto / barra piena", shapes: [{ type: "rect", y: 0, z: 0, b: 40, h: 200 }] },
    { id: "pipe", label: "Tubo", shapes: [{ type: "circle", y: 0, z: 0, d: 273 }, { type: "circle", y: 0, z: 0, d: 253, hole: true }] },
];

export function customProps(custom) {
    const shapes = custom?.shapes ?? [];
    const parts = shapes.map((f) => ({ pts: shapePts(f), hole: !!f.hole })).filter((p) => p.pts.length >= 3);
    if (!parts.length) return null;
    const P = polygonProps(parts);
    if (!P) return null;
    const { ymin, ymax, zmin, zmax } = P.bbox;
    // stime (modificabili): area a taglio = figure "verticali" piene; I_t = Σ b·t³/3 dei rettangoli pieni
    const rects = shapes.filter((f) => f.type === "rect" && !f.hole && Number(f.b) > 0 && Number(f.h) > 0);
    const AvAuto = rects.filter((f) => Number(f.h) > Number(f.b)).reduce((t, f) => t + f.b * f.h, 0) || P.A / 2;
    const ItAuto = rects.reduce((t, f) => { const l = Math.max(f.b, f.h), s = Math.min(f.b, f.h); return t + (l * s ** 3) / 3 * (1 - 0.63 * s / l); }, 0);
    const num = (v) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
    // spessore massimo (per f_yk): il lato minore delle figure piene
    const tmax = Math.max(1, ...rects.map((f) => Math.min(f.b, f.h)));
    // rettangoli pieni che si sovrappongono: l'area comune si conterebbe due volte
    const box = (f) => [f.y - f.b / 2, f.y + f.b / 2, f.z - f.h / 2, f.z + f.h / 2];
    const overlaps = rects.some((f, i) => rects.slice(i + 1).some((g) => {
        const [a0, a1, b0, b1] = box(f), [c0, c1, d0, d1] = box(g);
        return Math.min(a1, c1) - Math.max(a0, c0) > 1e-6 && Math.min(b1, d1) - Math.max(b0, d0) > 1e-6;
    }));
    const Ix0 = P.Iy;
    return {
        overlaps,
        id: custom.name || "Personalizzata", series: "custom", family: "custom",
        h: zmax - zmin, b: ymax - ymin, tmax,
        A: P.A, Iy: Ix0, Iz: P.Iz, Iyz: P.Iyz, I1: P.I1, I2: P.I2, theta: P.theta,
        Wely: P.Wely, Welz: P.Welz, Wply: P.Wply, Wplz: P.Wplz, iy: P.iy, iz: P.iz,
        yG: P.yG, zG: P.zG, zPl: P.zPl, yPl: P.yPl, bbox: P.bbox,
        Avz: num(custom.Av) ?? AvAuto, AvAuto, It: num(custom.It) ?? ItAuto, ItAuto, Iw: num(custom.Iw) ?? 0,
        cls: custom.cls ?? "3", symmetric: Math.abs(P.Iyz) < 1e-6 * Math.max(P.Iy, P.Iz),
        outline: parts.map((p) => ({ pts: p.pts.map(([y, z]) => [y - P.yG, z - P.zG]), hole: p.hole })),
        g: (P.A * GAMMA_STEEL) / 1e6, mass: (P.A * 7850) / 1e6,
    };
}

// proprietà della sezione di una trave o di un pilastro: { profile } o { custom }
export function steelSectionOf(section) {
    if (!section) return null;
    if (section.useCustom && section.custom) return customProps(section.custom);
    return section.profile ? profileProps(section.profile) : null;
}
