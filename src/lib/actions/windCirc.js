// src/lib/actions/windCirc.js
//
// Coefficienti aerodinamici della Circolare 2019 (§C3.3.8 – C3.3.11) per l'azione
// del vento NTC 2018: edifici a pianta rettangolare (pareti e coperture),
// tettoie, edifici a pianta circolare e cupole, pressioni interne, travi,
// torri a traliccio, azione tangenziale, distacco di vortici.
//
// Convenzioni: b = dimensione ortogonale al vento, d = dimensione parallela,
// h = altezza. Θ = 0° vento ortogonale al colmo, 90° parallelo, 180° (falda
// singola) vento sul lato alto. α > 0 quando il vento investe la gronda bassa.

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// interpolazione lineare in una spezzata [[x, y], …], costante fuori dagli estremi
export function piecewise(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
        if (x <= pts[i][0]) {
            const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
            return lerp(y0, y1, (x - x0) / (x1 - x0));
        }
    }
    return pts[pts.length - 1][1];
}
// coefficiente locale per area caricata A [m²]: cpe,1 fino a 1 m², cpe,10 da 10 m²
export const cpeArea = (c10, c1, A) => (A <= 1 ? c1 : A >= 10 ? c10 : c1 - (c1 - c10) * Math.log10(A));

/* ------------------------------------------------------------------ */
/* tabelle locali: cella "c10/c1|pos" (prima la depressione, poi la    */
/* pressione). Un solo valore positivo (con +) = solo pressione.       */
/* ------------------------------------------------------------------ */
function parseCell(s) {
    const parts = String(s).split("|").map((p) => {
        const [a, b] = p.split("/").map(Number);
        return { c10: a, c1: b ?? a };
    });
    if (parts.length === 2) return { neg: parts[0], pos: parts[1] };
    const only = parts[0], positive = String(s).trim().startsWith("+");
    return positive ? { neg: null, pos: only } : { neg: only, pos: null };
}
const T = (rows) => rows.map(([a, ...cells]) => [a, cells.map(parseCell)]);
// interpolazione fra righe solo fra valori dello stesso segno (un valore
// mancante vale 0 ai fini dell'interpolazione, come gli 0,0 delle tabelle)
function interpAlt(p, q, t) {
    if (!p && !q) return null;
    const P = p ?? { c10: 0, c1: 0 }, Q = q ?? { c10: 0, c1: 0 };
    return { c10: lerp(P.c10, Q.c10, t), c1: lerp(P.c1, Q.c1, t) };
}
function tableAt(table, x) {
    const xs = table.map((r) => r[0]);
    const xc = clamp(x, xs[0], xs[xs.length - 1]);
    let i = 1;
    while (i < xs.length - 1 && xc > xs[i]) i++;
    const [x0, r0] = table[i - 1], [x1, r1] = table[i];
    const t = x1 === x0 ? 0 : (xc - x0) / (x1 - x0);
    return r0.map((c, k) => ({ neg: interpAlt(c.neg, r1[k].neg, t), pos: interpAlt(c.pos, r1[k].pos, t) }));
}

/* ------------------------------ pareti ----------------------------- */
// Tab. C3.3.I – coefficienti globali
export function wallGlobal(h, d) {
    const r = h / d;
    return {
        D: r <= 1 ? 0.7 + 0.1 * r : 0.8,
        C: r <= 0.5 ? -0.5 - 0.8 * r : -0.9,
        E: r <= 1 ? -0.3 - 0.2 * r : -0.5 - 0.05 * (Math.min(r, 5) - 1),
    };
}
// Tab. C3.3.II – coefficienti locali (zone A, B, C laterali, D sopravento, E sottovento)
const WALL_LOCAL = T([
    [0.25, "-1.2/-1.4", "-0.8/-1.1", "-0.5", "+0.7/+1.0", "-0.3"],
    [1, "-1.2/-1.4", "-0.8/-1.1", "-0.5", "+0.8/+1.0", "-0.5"],
    [5, "-1.2/-1.4", "-0.8/-1.1", "-0.5", "+0.8/+1.0", "-0.7"],
]);
export function walls({ b, d, h, A }) {
    const e = Math.min(b, 2 * h);
    const g = wallGlobal(h, d);
    const loc = tableAt(WALL_LOCAL, h / d);
    // estensione delle zone laterali (misurate dallo spigolo sopravento)
    const lat = e < d ? [["A", e / 5], ["B", (4 * e) / 5], ["C", d - e]] : e < 5 * d ? [["A", e / 5], ["B", d - e / 5]] : [["A", d]];
    const names = { A: "Laterale, spigolo sopravento", B: "Laterale, intermedia", C: "Laterale, verso sottovento", D: "Sopravento", E: "Sottovento" };
    const ids = ["A", "B", "C", "D", "E"];
    const local = ids.map((id, k) => {
        const c = loc[k].neg ?? loc[k].pos;
        const width = id === "D" || id === "E" ? b : lat.find((l) => l[0] === id)?.[1] ?? 0;
        return { id, name: names[id], c10: c.c10, c1: c.c1, cA: cpeArea(c.c10, c.c1, A), width, present: width > 1e-9 };
    }).filter((z) => z.present);
    // quote di riferimento della faccia sopravento (§C3.3.8.1.1.1)
    const windward = h <= b ? [{ from: 0, to: h, ze: h }] : [{ from: 0, to: b, ze: b }, { from: b, to: h, ze: h }];
    return {
        e, hd: h / d, slender: h / d > 5,
        global: [
            { id: "D", name: "Sopravento", cpe: [g.D], ze: windward },
            { id: "C", name: "Laterali", cpe: [g.C], ze: [{ from: 0, to: h, ze: h }] },
            { id: "E", name: "Sottovento", cpe: [g.E], ze: [{ from: 0, to: h, ze: h }] },
        ],
        local, lat,
    };
}

/* ---------------------------- coperture ---------------------------- */
// Tab. C3.3.IV – coperture piane (zone F, G, H, I)
export const FLAT_EDGES = [
    { id: "sharp", label: "Spigoli vivi", cells: ["-1.8/-2.5", "-1.2/-2.0", "-0.7/-1.2", "-0.2|+0.2"] },
    { id: "p025", label: "Parapetti, h_p/h = 0,025", cells: ["-1.6/-2.2", "-1.1/-1.8", "-0.7/-1.2", "-0.2|+0.2"] },
    { id: "p05", label: "Parapetti, h_p/h = 0,05", cells: ["-1.4/-2.0", "-0.9/-1.6", "-0.7/-1.2", "-0.2|+0.2"] },
    { id: "p10", label: "Parapetti, h_p/h = 0,10", cells: ["-1.2/-1.8", "-0.8/-1.4", "-0.7/-1.2", "-0.2|+0.2"] },
    { id: "r05", label: "Raccordi curvi, r/h = 0,05", cells: ["-1.0/-1.5", "-1.2/-1.8", "-0.4", "-0.2|+0.2"] },
    { id: "r10", label: "Raccordi curvi, r/h = 0,10", cells: ["-0.7/-1.2", "-0.8/-1.4", "-0.3", "-0.2|+0.2"] },
    { id: "r20", label: "Raccordi curvi, r/h = 0,20", cells: ["-0.5/-0.8", "-0.5/-0.8", "-0.3", "-0.2|+0.2"] },
    { id: "m30", label: "Raccordi piani (mansarda), α = 30°", cells: ["-1.0/-1.5", "-1.0/-1.5", "-0.3", "-0.2|+0.2"] },
    { id: "m45", label: "Raccordi piani (mansarda), α = 45°", cells: ["-1.2/-1.8", "-1.3/-1.9", "-0.4", "-0.2|+0.2"] },
    { id: "m60", label: "Raccordi piani (mansarda), α = 60°", cells: ["-1.3/-1.9", "-1.3/-1.9", "-0.5", "-0.2|+0.2"] },
];
// Tab. C3.3.V – falda singola, vento ortogonale al colmo (α con segno)
export function monoGlobalPerp(a) {
    const neg = a <= -60 ? -0.5 : a <= -15 ? -0.5 - (a + 60) / 90 : a <= 30 ? -1.0 + (a + 15) / 75 : a <= 45 ? -0.4 + (a - 30) / 37.5 : null;
    const pos = a < 0 ? null : a <= 45 ? a / 75 : 0.6 + (Math.min(a, 75) - 45) / 150;
    // per 5° ≤ α ≤ 45° si considerano entrambi i segni; oltre 45° solo pressione
    if (a > 45) return [pos];
    if (a >= 5) return [neg, pos];
    return [neg];
}
// Tab. C3.3.VI – falda singola, vento parallelo al colmo
export function monoGlobalPar(a) {
    a = Math.abs(a);
    const strip = a <= 15 ? -0.8 - a / 50 : -1.1;
    const rest = a <= 15 ? -0.2 - a / 30 : a <= 45 ? -0.7 - (a - 15) / 150 : -0.9 + (Math.min(a, 75) - 45) / 75;
    return { strip, rest };
}
// Tab. C3.3.IX – doppia falda, falda sottovento
export function duoGlobalLee(a) {
    if (a <= -15) return -0.85 + (Math.max(a, -75) + 60) / 180;
    if (a <= 15) return -0.6;
    if (a <= 45) return -0.6 + (a - 15) / 100;
    return -0.3;
}
// Tab. C3.3.X – doppia falda, vento parallelo al colmo
export function duoGlobalPar(a) {
    const strip = a <= -30 ? -1.0 : a <= 0 ? -0.8 + a / 150 : a <= 30 ? -0.8 - a / 150 : -1.0;
    const rest = a <= -30 ? -0.9 : a <= 10 ? -0.9 + (a + 30) / 100 : -0.5;
    return { strip, rest };
}
// Tab. C3.3.XIII – padiglione, falde laterali
export function hipGlobalSide(a) {
    a = Math.abs(a);
    return a <= 30 ? -0.6 - a / 75 : a <= 45 ? -1.0 : a <= 60 ? -1.0 + (a - 45) / 37.5 : -0.6;
}

// Tab. C3.3.VII – falda singola, Θ = 0° (F, G, H) e Θ = 180°
const MONO_0 = T([
    [5, "-1.7/-2.5|0", "-1.2/-2.0|0", "-0.6/-1.2|0"],
    [15, "-0.9/-2.0|+0.2", "-0.8/-1.5|+0.2", "-0.3|+0.2"],
    [30, "-0.5/-1.5|+0.7", "-0.5/-1.5|+0.7", "-0.2|+0.4"],
    [45, "0|+0.7", "0|+0.7", "0|+0.6"],
    [60, "+0.7", "+0.7", "+0.7"],
    [75, "+0.8", "+0.8", "+0.8"],
]);
const MONO_180 = T([
    [5, "-2.3/-2.5", "-1.3/-2.0", "-0.8/-1.2"],
    [15, "-2.5/-2.8", "-1.3/-2.0", "-0.9/-1.2"],
    [30, "-1.1/-2.3", "-0.8/-1.5", "-0.8"],
    [45, "-0.6/-1.3", "-0.5", "-0.7"],
    [60, "-0.5/-1.0", "-0.5", "-0.5"],
    [75, "-0.5/-1.0", "-0.5", "-0.5"],
]);
// Tab. C3.3.VIII – falda singola, Θ = 90° (Fup, Flow, G, H, I)
const MONO_90 = T([
    [5, "-2.1/-2.6", "-2.1/-2.4", "-1.8/-2.0", "-0.6/-1.2", "-0.5"],
    [15, "-2.4/-2.9", "-1.6/-2.4", "-1.9/-2.5", "-0.8/-1.2", "-0.7/-1.2"],
    [30, "-2.1/-2.9", "-1.3/-2.0", "-1.5/-2.0", "-1.0/-1.3", "-0.8/-1.2"],
    [45, "-1.5/-2.4", "-1.3/-2.0", "-1.4/-2.0", "-1.0/-1.3", "-0.9/-1.2"],
    [60, "-1.2/-2.0", "-1.2/-2.0", "-1.2/-2.0", "-1.0/-1.3", "-0.7/-1.2"],
    [75, "-1.2/-2.0", "-1.2/-2.0", "-1.2/-2.0", "-1.0/-1.3", "-0.5"],
]);
// Tab. C3.3.XI – doppia falda, Θ = 0° (F, G, H, I, J)
const DUO_0 = T([
    [-45, "-0.6", "-0.6", "-0.8", "-0.7", "-1.0/-1.5"],
    [-30, "-1.1/-2.0", "-0.8/-1.5", "-0.8", "-0.6", "-0.8/-1.4"],
    [-15, "-2.5/-2.8", "-1.3/-2.0", "-0.9/-1.2", "-0.5", "-0.7/-1.2"],
    [-5, "-2.3/-2.5", "-1.2/-2.0", "-0.8/-1.2", "-0.6|+0.2", "-0.6|+0.2"],
    [5, "-1.7/-2.5|0", "-1.2/-2.0|0", "-0.6/-1.2|0", "-0.6", "-0.6|+0.2"],
    [15, "-0.9/-2.0|+0.2", "-0.8/-1.5|+0.2", "-0.3|+0.2", "-0.4|0", "-1.0/-1.5|0"],
    [30, "-0.5/-1.5|+0.7", "-0.5/-1.5|+0.7", "-0.2|+0.4", "-0.4|0", "-0.5|0"],
    [45, "0|+0.7", "0|+0.7", "0|+0.6", "-0.2|0", "-0.3|0"],
    [60, "+0.7", "+0.7", "+0.7", "-0.2", "-0.3"],
    [75, "+0.8", "+0.8", "+0.8", "-0.2", "-0.3"],
]);
// Tab. C3.3.XII – doppia falda, Θ = 90° (F, G, H, I)
const DUO_90 = T([
    [-45, "-1.4/-2.0", "-1.2/-2.0", "-1.0/-1.3", "-0.9/-1.2"],
    [-30, "-1.5/-2.1", "-1.2/-2.0", "-1.0/-1.3", "-0.9/-1.2"],
    [-15, "-1.9/-2.5", "-1.2/-2.0", "-0.8/-1.2", "-0.8/-1.2"],
    [-5, "-1.8/-2.5", "-1.2/-2.0", "-0.7/-1.2", "-0.6/-1.2"],
    [5, "-1.6/-2.2", "-1.3/-2.0", "-0.7/-1.2", "-0.6"],
    [15, "-1.3/-2.0", "-1.3/-2.0", "-0.6/-1.2", "-0.5"],
    [30, "-1.1/-1.5", "-1.4/-2.0", "-0.8/-1.2", "-0.5"],
    [45, "-1.1/-1.5", "-1.4/-2.0", "-0.9/-1.2", "-0.5"],
    [60, "-1.1/-1.5", "-1.2/-2.0", "-0.8/-1.0", "-0.5"],
    [75, "-1.1/-1.5", "-1.2/-2.0", "-0.8/-1.0", "-0.5"],
]);
// Tab. C3.3.XIV – padiglione (F … N), α della falda sopravento
const HIP = T([
    [5, "-1.7/-2.5|0", "-1.2/-2.0|0", "-0.6/-1.2|0", "-0.3", "-0.6", "-0.6", "-1.2/-2.0", "-0.6/-1.2", "-0.4"],
    [15, "-0.9/-2.0|+0.2", "-0.8/-1.5|+0.2", "-0.3|+0.2", "-0.5", "-1.0/-1.5", "-1.2/-2.0", "-1.4/-2.0", "-0.6/-1.2", "-0.3"],
    [30, "-0.5/-1.5|+0.5", "-0.5/-1.5|+0.7", "-0.2|+0.4", "-0.4", "-0.7/-1.2", "-0.5", "-1.4/-2.0", "-0.8/-1.2", "-0.2"],
    [45, "0|+0.7", "0|+0.7", "0|+0.6", "-0.3", "-0.6", "-0.3", "-1.3/-2.0", "-0.8/-1.2", "-0.2"],
    [60, "+0.7", "+0.7", "+0.7", "-0.3", "-0.6", "-0.3", "-1.2/-2.0", "-0.4", "-0.2"],
    [75, "+0.8", "+0.8", "+0.8", "-0.3", "-0.6", "-0.3", "-1.2/-2.0", "-0.4", "-0.2"],
]);

const ZONE_TXT = {
    flat: { F: "Spigoli sopravento (e/4 × e/10)", G: "Bordo sopravento (e/10)", H: "Fascia da e/10 a e/2", I: "Parte restante" },
    mono0: { F: "Spigoli sulla gronda sopravento (e/4 × e/10)", G: "Bordo sopravento (e/10)", H: "Parte restante" },
    mono90: { Fup: "Spigolo sopravento, lato alto (e/4 × e/10)", Flow: "Spigolo sopravento, lato basso (e/4 × e/10)", G: "Bordo sopravento (e/10)", H: "Fascia da e/10 a e/2", I: "Parte restante" },
    duo0: { F: "Spigoli sulla gronda sopravento (e/4 × e/10)", G: "Bordo sopravento (e/10)", H: "Falda sopravento, resto", I: "Falda sottovento, resto", J: "Falda sottovento, fascia e/10 al colmo" },
    duo90: { F: "Spigoli sopravento (e/4 × e/10)", G: "Bordo sopravento (e/10)", H: "Fascia da e/10 a e/2", I: "Parte restante" },
    hip: { F: "Spigoli sulla gronda sopravento", G: "Bordo sopravento (e/10)", H: "Falda sopravento, resto", I: "Falda sottovento", J: "Fascia sottovento (e/10)", K: "Falda laterale, resto", L: "Displuvio laterale, sopravento", M: "Falda laterale, bordo sopravento", N: "Falda laterale, sottovento" },
};
function localRows(cells, ids, txt, A) {
    return ids.map((id, k) => {
        const c = cells[k];
        const alts = [c.neg, c.pos].filter(Boolean).map((v) => ({ c10: v.c10, c1: v.c1, cA: cpeArea(v.c10, v.c1, A) }));
        return { id, name: txt[id], alts };
    });
}

export const ROOF_TYPES = [
    { id: "flat", label: "Piana (−5° ≤ α ≤ 5°)" },
    { id: "mono", label: "A falda singola" },
    { id: "duo", label: "A doppia falda" },
    { id: "hip", label: "A padiglione" },
    { id: "multi", label: "A falde multiple" },
    { id: "vault", label: "A volta cilindrica" },
];
export const MULTI_TYPES = [
    { id: "a", label: "(a) falde singole, inclinazione negativa" },
    { id: "b", label: "(b) falde singole, inclinazione positiva" },
    { id: "c", label: "(c) prima falda singola positiva, poi doppie negative" },
    { id: "d", label: "(d) doppie falde, inclinazione negativa" },
];

// Coperture dell'edificio rettangolare.
//   dir: "0" ortogonale al colmo, "90" parallelo, "180" falda singola dal lato alto
export function roof({ type, b, d, h, hTop, alpha, alpha2 = alpha, dir, edge = "sharp", A = 10, f = 0, spans = 3, multi = "a" }) {
    const e = Math.min(b, 2 * h);
    const strip = Math.min(b / 2, h);
    const out = { type, e, ze: hTop, global: [], local: [], notes: [] };
    const flatLike = type === "flat" || (type === "vault" && (dir === "90" || f / d <= 0.05)) || ((type === "mono" || type === "duo" || type === "hip") && Math.abs(alpha) < 5 && !(type === "duo" && alpha <= -5));
    if (flatLike) {
        if (type !== "flat") out.notes.push(type === "vault" ? (dir === "90" ? "Vento parallelo alle generatrici: coefficienti delle coperture piane (§C3.3.8.1.7)." : "f/d ≤ 0,05: la volta si tratta come copertura piana.") : "Inclinazione inferiore a 5°: copertura piana.");
        out.global = [
            { id: "S", name: `Fascia sopravento (profondità ${fmtM(strip)})`, cpe: [-0.8], depth: strip },
            { id: "R", name: "Parte restante", cpe: [-0.2, 0.2] },
        ];
        const ed = FLAT_EDGES.find((x) => x.id === edge) ?? FLAT_EDGES[0];
        out.local = localRows(ed.cells.map(parseCell), ["F", "G", "H", "I"], ZONE_TXT.flat, A);
        out.zones = "flat";
        return out;
    }
    if (type === "mono") {
        const a = Math.abs(alpha);
        if (dir === "90") {
            const g = monoGlobalPar(a);
            out.global = [
                { id: "S", name: `Fascia sopravento (profondità ${fmtM(strip)})`, cpe: [g.strip], depth: strip },
                { id: "R", name: "Parte restante", cpe: [g.rest] },
            ];
            out.local = localRows(tableAt(MONO_90, a), ["Fup", "Flow", "G", "H", "I"], ZONE_TXT.mono90, A);
            out.zones = "mono90";
        } else {
            const sa = dir === "180" ? -a : a;
            out.global = [{ id: "P", name: dir === "180" ? "Falda (vento sul lato alto, α < 0)" : "Falda (vento sulla gronda bassa, α > 0)", cpe: monoGlobalPerp(sa) }];
            out.local = localRows(tableAt(dir === "180" ? MONO_180 : MONO_0, a), ["F", "G", "H"], ZONE_TXT.mono0, A);
            out.zones = "mono0";
        }
        return out;
    }
    if (type === "duo") {
        if (dir === "90") {
            const g = duoGlobalPar(alpha);
            out.global = [
                { id: "S", name: `Fascia sopravento (profondità ${fmtM(strip)})`, cpe: [g.strip], depth: strip },
                { id: "R", name: "Parte restante", cpe: [g.rest] },
            ];
            out.local = localRows(tableAt(DUO_90, alpha), ["F", "G", "H", "I"], ZONE_TXT.duo90, A);
            out.zones = "duo90";
        } else {
            out.global = [
                { id: "W", name: "Falda sopravento", cpe: monoGlobalPerp(alpha) },
                { id: "L", name: "Falda sottovento", cpe: [duoGlobalLee(alpha)] },
            ];
            out.local = localRows(tableAt(DUO_0, alpha), ["F", "G", "H", "I", "J"], ZONE_TXT.duo0, A);
            out.zones = "duo0";
        }
        return out;
    }
    if (type === "hip") {
        // Θ = 90°: le falde di testata diventano sopravento/sottovento
        const aw = dir === "90" ? alpha2 : alpha, as = dir === "90" ? alpha : alpha2;
        out.global = [
            { id: "W", name: "Falda sopravento", cpe: monoGlobalPerp(aw) },
            { id: "L", name: "Falda sottovento", cpe: [duoGlobalLee(aw)] },
            { id: "S", name: "Falde laterali", cpe: [hipGlobalSide(as)] },
        ];
        out.local = localRows(tableAt(HIP, Math.abs(aw)), ["F", "G", "H", "I", "J", "K", "L", "M", "N"], ZONE_TXT.hip, A);
        out.notes.push("Per 5° ≤ α ≤ 45° con Θ = 0° si considerano due casi: tutte le zone con il valore positivo, oppure tutte con quello negativo.");
        out.zones = "hip";
        return out;
    }
    if (type === "multi") {
        if (dir === "90") {
            out.notes.push("Vento parallelo ai colmi: si usano i coefficienti della doppia falda (Θ = 90°) senza fattori riduttivi.");
            const g = duoGlobalPar(Math.abs(alpha));
            out.global = [
                { id: "S", name: `Fascia sopravento (profondità ${fmtM(strip)})`, cpe: [g.strip], depth: strip },
                { id: "R", name: "Parte restante", cpe: [g.rest] },
            ];
            out.local = localRows(tableAt(DUO_90, Math.abs(alpha)), ["F", "G", "H", "I"], ZONE_TXT.duo90, A);
            out.zones = "duo90";
            return out;
        }
        const a = Math.abs(alpha);
        const n = Math.max(2, Math.round(spans));
        const rows = [];
        for (let i = 1; i <= n; i++) {
            const red = i === 1 ? 1 : i === 2 ? 0.8 : 0.6;
            if (multi === "a") {
                rows.push({ id: `T${i}`, name: `Tratto ${i}`, cpe: monoGlobalPerp(-a).map((c) => c * red), factor: red });
            } else if (multi === "b") {
                rows.push({ id: `T${i}`, name: `Tratto ${i}`, cpe: monoGlobalPerp(a).map((c) => (i === 1 ? c : c > 0 ? -0.4 : c * red)), factor: i === 1 ? 1 : red, rule: i > 1 ? "cpe > 0 → −0,4" : null });
            } else if (multi === "c") {
                if (i === 1) rows.push({ id: "T1", name: "Tratto 1 (falda singola, α > 0)", cpe: monoGlobalPerp(a), factor: 1 });
                else {
                    const f2 = i >= 3 ? 0.6 : 1;
                    rows.push({ id: `T${i}a`, name: `Tratto ${i}, falda sopravento (α < 0)`, cpe: monoGlobalPerp(-a).map((c) => c * f2), factor: f2 });
                    rows.push({ id: `T${i}b`, name: `Tratto ${i}, falda sottovento (α < 0)`, cpe: [duoGlobalLee(-a) * f2], factor: f2 });
                }
            } else {
                rows.push({ id: `T${i}a`, name: `Tratto ${i}, falda sopravento (α < 0)`, cpe: monoGlobalPerp(-a).map((c) => c * red), factor: red });
                rows.push({ id: `T${i}b`, name: `Tratto ${i}, falda sottovento (α < 0)`, cpe: [duoGlobalLee(-a) * red], factor: red });
            }
        }
        out.global = rows;
        out.notes.push("Fattori riduttivi di Fig. C3.3.18 (solo vento ortogonale ai colmi).");
        out.zones = "multi";
        return out;
    }
    if (type === "vault") {
        const v = vaultCoeffs(h / d, f / d);
        out.ze = h + f / 2;
        out.global = [
            { id: "A", name: "Zona A, sopravento (primo quarto)", cpe: v.A },
            { id: "B", name: "Zone B, intermedie (due quarti centrali)", cpe: [v.B] },
            { id: "C", name: "Zona C, sottovento (ultimo quarto)", cpe: [v.C] },
        ];
        out.zones = "vault";
        return out;
    }
    return out;
}
const fmtM = (v) => `${v.toFixed(2).replace(".", ",")} m`;

// Fig. C3.3.19 – volta cilindrica, in funzione di h/d e f/d (letture del grafico)
export function vaultCoeffs(hd, fd) {
    const t = clamp(hd / 0.5, 0, 1);
    const a0 = piecewise([[0, 0], [0.5, 0.8]], fd);
    const pos = fd >= 0.2 ? piecewise([[0.2, 0], [0.5, 0.8]], fd) : null;
    const neg = fd <= 0.3 ? piecewise([[0, -0.7], [0.1, -1.2], [0.2, -1.2], [0.3, -0.3]], fd) : null;
    const A = [];
    if (neg !== null) A.push(lerp(a0, neg, t));
    if (pos !== null) A.push(lerp(a0, pos, t));
    const B = piecewise([[0, -0.7], [0.5, -1.2]], fd);
    const C = piecewise([[0, -0.7], [0.1, -0.4]], fd);
    return { A: [...new Set(A.map((x) => Math.round(x * 1000) / 1000))], B, C };
}

// Fig. C3.3.20 – cupola sferica (letture del grafico), zone A sopravento, B colmo, C sottovento
export function domeCoeffs(hd, fd) {
    const A0 = piecewise([[0, 0], [0.5, 0.8]], fd);
    const A25 = piecewise([[0, -1.65], [0.5, 0.8]], fd);
    const A1 = piecewise([[0, -1.1], [0.1, -1.7], [0.35, -1.4], [0.5, 0.8]], fd);
    const A = hd <= 0.25 ? lerp(A0, A25, hd / 0.25) : lerp(A25, A1, clamp((hd - 0.25) / 0.75, 0, 1));
    const B0 = piecewise([[0, -0.1], [0.1, -0.25], [0.2, -0.45], [0.3, -0.7], [0.4, -0.95], [0.5, -1.2]], fd);
    const B5 = piecewise([[0, -0.1], [0.05, -0.5], [0.1, -0.8], [0.26, -1.2], [0.5, -1.3]], fd);
    const tb = clamp(hd / 0.5, 0, 1);
    return { A, B: lerp(B0, B5, tb), C: lerp(0, -0.5, tb) };
}

/* ------------------------- pressione interna ---------------------- */
export const INTERNAL_CASES = [
    { id: "closed", label: "Aperture distribuite / edificio stagno (c_pi = +0,2 e −0,3)" },
    { id: "dominant", label: "Una parete con aperture dominanti" },
    { id: "open", label: "Aperture ≥ 30% su almeno due pareti (tettoia)" },
];
// cpi per il caso scelto; cpeDom = cpe globale della parete dominante
export function internalPressure({ case: c, ratio = 2, cpeDom = 0 }) {
    if (c === "dominant") {
        const k = ratio >= 3 ? 0.9 : ratio >= 2 ? 0.75 : null;
        if (k === null) return { cpi: [0.2, -0.3], k: null, note: "Rapporto fra le aperture < 2: si assume il caso delle aperture distribuite." };
        return { cpi: [k * cpeDom], k };
    }
    if (c === "open") return { cpi: [], note: "Edificio aperto: si calcola come tettoia (§C3.3.8.2)." };
    return { cpi: [0.2, -0.3] };
}

/* ------------------------------ tettoie ---------------------------- */
// Tab. C3.3.XV / XVI – coefficienti di forza (α in gradi, φ grado di bloccaggio)
export function canopy({ kind, alpha, phi, dir }) {
    const a = dir === "90" ? 0 : alpha;
    const ph = clamp(phi, 0, 1);
    if (kind === "mono") {
        const aa = Math.abs(a);
        const pos = 0.2 + aa / 30;
        const neg = lerp(-0.5 - (1.3 * aa) / 30, -1.4, ph);
        return { pos, neg };
    }
    const pos = 0.2 + (0.7 * Math.abs(a)) / 30;
    const neg0 = a <= 0 ? -0.5 + (0.1 * a) / 10 : -0.5 - (0.2 * a) / 10;
    return { pos, neg: lerp(neg0, -1.4, ph) };
}
// Tab. C3.3.XVII – fattori per tettoie multiple (posizione 1, 2, ≥3)
export const canopyMultiFactor = (i, sign) => (i === 1 ? (sign > 0 ? 1.0 : 0.8) : i === 2 ? (sign > 0 ? 0.9 : 0.7) : 0.7);

/* ------------------------- edifici circolari ---------------------- */
// Tab. C3.3.XVIII, per k/b ≤ 0,5·10⁻³ (interpolazione su log10 Re)
const CIRC_TAB = [
    [5e5, -2.2, -0.4, 85, 135],
    [2e6, -1.9, -0.7, 80, 120],
    [1e7, -1.5, -0.8, 75, 105],
];
export function circularParams(Re) {
    const x = Math.log10(clamp(Re, 5e5, 1e7));
    const xs = CIRC_TAB.map((r) => Math.log10(r[0]));
    const i = x <= xs[1] ? 1 : 2;
    const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    const [, m0, b0, am0, ab0] = CIRC_TAB[i - 1], [, m1, b1, am1, ab1] = CIRC_TAB[i];
    return { cpm: lerp(m0, m1, t), cpb: lerp(b0, b1, t), am: lerp(am0, am1, t), ab: lerp(ab0, ab1, t), clamped: Re < 5e5 || Re > 1e7 };
}
// cpe(αp) = cpe0 · ψλα, con ψλ = 2/3 (h/b ≤ 5)
export function circularCpe(ap, P, psiL = 2 / 3) {
    const { cpm, cpb, am, ab } = P;
    const a = Math.abs(((ap + 180) % 360) - 180);
    let c0, psi;
    if (a <= am) { c0 = 1 - (1 - cpm) * Math.sin((Math.PI * a) / (2 * am)) ** 2; psi = 1; }
    else if (a <= ab) {
        const u = (Math.PI / 2) * ((a - am) / (ab - am));
        c0 = cpb - (cpb - cpm) * Math.cos(u) ** 2;
        psi = psiL + (1 - psiL) * Math.cos(u);
    } else { c0 = cpb; psi = psiL; }
    return { c0, psi, cpe: c0 * psi };
}

/* ------------------------- travi e tralicci ----------------------- */
// §C3.3.8.6.1 – travi isolate (φ = Sp/S)
export const beamCp = (phi) => (phi < 0.3 ? 2 - (4 / 3) * phi : phi <= 0.8 ? 1.6 : 2.4 - Math.min(phi, 1));
// travi multiple: μ = 1 − 1,2 φ (φ ≤ 2/3), 0,2 oltre (Circolare 2009 §C3.3.10.4.2);
// travi isolate per d/h ≥ 5, interpolazione per 2 < d/h < 5
export function beamMu(phi, dh) {
    const mu = phi <= 2 / 3 ? 1 - 1.2 * phi : 0.2;
    if (dh >= 5) return { mu: 1, mu0: mu };
    if (dh <= 2) return { mu, mu0: mu };
    return { mu: lerp(mu, 1, (dh - 2) / 3), mu0: mu };
}
// §C3.3.8.7 – torri e pali a traliccio
export const towerCp = ({ members, section, diagonal }) => (members === "tube" ? 2.4 : 2.8) * (section === "square" && diagonal ? 1.15 : 1);

/* ----------------------------- attrito ----------------------------- */
// Tab. C3.3.XIX
export const FRICTION = [
    { id: "smooth", label: "Liscia (acciaio, cemento a faccia liscia…)", cf: 0.01 },
    { id: "rough", label: "Scabra (cemento a faccia scabra, catrame…)", cf: 0.02 },
    { id: "veryrough", label: "Molto scabra (ondulata, costolata, piegata…)", cf: 0.04 },
];

/* ------------------------- distacco di vortici -------------------- */
// §C3.3.11: fs = St·vm/b; vcr = n·b/St; Sc = 4π·m·ξ/(ρ·b²)
export function vortex({ shape, b, n, m, xi, vm, vml, rho = 1.25 }) {
    const St = shape === "circle" ? 0.2 : 0.1;
    const fs = (St * vm) / b;
    const vcr = (n * b) / St;
    const Sc = (4 * Math.PI * m * xi) / (rho * b * b);
    const critical = vcr <= vml;
    const level = Sc > 30 ? "low" : Sc > 5 ? "mid" : "high";
    return { St, fs, vcr, Sc, critical, level };
}

/* --------------------- geometria dell'edificio --------------------- */
// Lx lungo il colmo, Ly ortogonale al colmo; h altezza in gronda; per la volta f
// è la freccia. Θ = 0°/180°: vento lungo y (b = Lx, d = Ly); Θ = 90°: b = Ly, d = Lx.
export function buildingGeometry({ Lx, Ly, h, roofType, alpha, alpha2, f, hp, dir, spans = 1, multi = "a" }) {
    const tan = (a) => Math.tan((Math.abs(a) * Math.PI) / 180);
    const perp = dir !== "90";
    // falde multiple: Ly è la larghezza di un tratto, la pianta è n·Ly
    const LyT = roofType === "multi" ? Ly * Math.max(2, Math.round(spans)) : Ly;
    const b = perp ? Lx : LyT, d = perp ? LyT : Lx;
    let rise = 0;
    if (roofType === "mono") rise = Ly * tan(alpha);
    else if (roofType === "duo") rise = alpha > 0 ? (Ly / 2) * tan(alpha) : 0;
    else if (roofType === "multi") rise = multi === "a" || multi === "b" ? Ly * tan(alpha) : (Ly / 2) * tan(alpha);
    else if (roofType === "hip") rise = Math.min((Ly / 2) * tan(alpha), (Lx / 2) * tan(alpha2));
    else if (roofType === "vault") rise = f;
    else if (roofType === "flat") rise = hp;
    return { b, d, h, hTop: h + rise, rise, LyT };
}

// direzioni del vento ammesse per la copertura
export const buildingDirs = (roofType) => (roofType === "mono" ? ["0", "90", "180"] : ["0", "90"]);

// calcolo completo dell'edificio: geometria, pareti, copertura, pressione interna
export function buildingAnalysis(input) {
    const dir = buildingDirs(input.roofType).includes(input.dir) ? input.dir : "0";
    const g = buildingGeometry({ ...input, dir });
    const W = walls({ b: g.b, d: g.d, h: g.hTop, A: input.A });
    const R = roof({ type: input.roofType, b: g.b, d: g.d, h: g.h, hTop: g.hTop, alpha: input.alpha, alpha2: input.alpha2, dir, edge: input.edge, A: input.A, f: input.f, spans: input.spans, multi: input.multi });
    const dom = W.global.find((w) => w.id === input.domFace) ?? W.global[0];
    const I = internalPressure({ case: input.intCase, ratio: input.domRatio, cpeDom: dom.cpe[0] });
    const zi = input.intCase === "dominant" && I.k ? Math.max(...dom.ze.map((s) => s.ze)) : g.hTop;
    return { g, W, R, I, zi, dir };
}
