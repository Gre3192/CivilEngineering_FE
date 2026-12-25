// src/lib/structure/beamAnalysis.js
//
// Struttura (travi dell'edificio), comune a calcestruzzo e acciaio: schema statico
// composto (campate, vincoli, continuità sugli appoggi), carichi distribuiti e
// concentrati per campata, soluzione col metodo degli spostamenti (elementi trave
// di Eulero-Bernoulli, EI costante), inviluppi SLU con alternanza dei carichi
// variabili, combinazioni SLE e (calcestruzzo) traslazione del diagramma del
// momento (NTC 2018 §4.1.2.3.5.4, EC2 §9.2.1.3).
//
// Convenzioni: x [m] dal nodo sinistro; carichi verso il basso positivi [kN/m, kN];
// M > 0 tende le fibre inferiori (momento "positivo" in campata), V = dM/dx.
// La trave in acciaio ha kind = "steel" e la sezione { profilo, acciaio }.

import { USE_CATEGORIES } from "../actions/loadData.js";
import { steelSectionOf } from "../steel/sections.js";

export const SUPPORT_TYPES = [
    { id: "fixed", label: "Incastro" },
    { id: "pin", label: "Appoggio" },
    { id: "free", label: "Libero" },
];

export const GAMMA_DEFAULT = { g1: 1.3, g2: 1.5, q: 1.5 };

const nz = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// peso proprio [kN/m]: c.a. 25 kN/m³·b·h; acciaio dal profilo (o dalla sezione personalizzata)
export function selfWeightOf(beam) {
    if (!beam.selfWeight) return 0;
    if (beam.kind === "steel") return steelSectionOf(beam.section)?.g ?? 0;
    return (25 * nz(beam.section.b) * nz(beam.section.h)) / 1e6;
}
// carichi concentrati di una campata: [{ a [m dal nodo sinistro], g1, g2, q [kN], cat }]
export const spanPoints = (sp) => (Array.isArray(sp.pts) ? sp.pts.filter((p) => nz(p.a) >= 0 && nz(p.a) <= nz(sp.L)) : []);
const pointsOf = (beam, key) => beam.spans.flatMap((sp, j) => spanPoints(sp).filter((p) => Math.abs(nz(p[key])) > 1e-12).map((p) => ({ j, a: nz(p.a), P: nz(p[key]) })));
// valore di una voce di carico: kN/m; kN/m² × b; kN/m³ × b × h
export const itemValue = (it) => (it.mode === "area" ? nz(it.value) * nz(it.width)
    : it.mode === "volume" ? nz(it.value) * nz(it.width) * nz(it.height ?? 1)
        : nz(it.value));

// Carico variabile di una campata. Le voci di q_k possono avere categorie
// diverse (NTC Tab. 2.5.I): ogni categoria è un'azione variabile; si combinano
// con un'azione principale e le altre ridotte (NTC §2.5.3):
//   u  (SLU / rara)     = max_i [Q_i + Σ_j≠i ψ0j·Q_j]
//   f  (frequente)      = max_i [ψ1i·Q_i + Σ_j≠i ψ2j·Q_j]
//   qp (quasi perm.)    = Σ_j ψ2j·Q_j
export function spanVariable(sp, beam) {
    const cat0 = USE_CATEGORIES.find((c) => c.id === beam.category) ?? USE_CATEGORIES[0];
    const items = sp.items?.q;
    const byCat = new Map();
    if (items?.length) {
        for (const it of items) {
            const c = USE_CATEGORIES.find((u) => u.id === (it.cat ?? beam.category)) ?? cat0;
            byCat.set(c.id, { c, Q: (byCat.get(c.id)?.Q ?? 0) + itemValue(it) });
        }
    } else byCat.set(cat0.id, { c: cat0, Q: nz(sp.q) });
    const gs = [...byCat.values()].filter((x) => Math.abs(x.Q) > 1e-12);
    if (!gs.length) return { u: 0, f: 0, qp: 0, groups: [], multi: false };
    const comb = (lead, other) => Math.max(...gs.map((gi) => gs.reduce((t, gj) => t + (gj === gi ? lead(gj) : other(gj)), 0)));
    return {
        u: comb((g) => g.Q, (g) => g.c.psi0 * g.Q),
        f: comb((g) => g.c.psi1 * g.Q, (g) => g.c.psi2 * g.Q),
        qp: gs.reduce((t, g) => t + g.c.psi2 * g.Q, 0),
        groups: gs,
        multi: gs.length > 1,
    };
}

// ---------------------------------------------------------------------------
// COMBINAZIONI DI CARICO (NTC 2018 §2.5.3)
// ---------------------------------------------------------------------------
// Azioni variabili della trave: ogni categoria d'uso presente nelle voci di q_k è
// un'azione Q_i, con il proprio valore su ciascuna campata.
const catOf = (id, beam) => USE_CATEGORIES.find((c) => c.id === id)
    ?? USE_CATEGORIES.find((c) => c.id === beam.category) ?? USE_CATEGORIES[0];
export function variableActions(beam) {
    const map = new Map();
    const get = (c) => {
        if (!map.has(c.id)) map.set(c.id, { c, Q: beam.spans.map(() => 0), P: beam.spans.map(() => []) });
        return map.get(c.id);
    };
    beam.spans.forEach((sp, j) => {
        const items = sp.items?.q;
        if (items?.length) items.forEach((it) => { get(catOf(it.cat ?? beam.category, beam)).Q[j] += itemValue(it); });
        else get(catOf(beam.category, beam)).Q[j] += nz(sp.q);
        // carichi concentrati variabili: ciascuno con la sua categoria
        spanPoints(sp).forEach((p) => { if (Math.abs(nz(p.q)) > 1e-12) get(catOf(p.cat ?? beam.category, beam)).P[j].push({ a: nz(p.a), P: nz(p.q) }); });
    });
    return [...map.values()].filter((a) => a.Q.some((q) => Math.abs(q) > 1e-12) || a.P.some((l) => l.length));
}

export const COMBO_STATES = [
    { id: "U", label: "SLU", long: "SLU (STR)" },
    { id: "R", label: "SLE rara", long: "SLE rara (caratteristica)" },
    { id: "F", label: "SLE frequente", long: "SLE frequente" },
    { id: "Q", label: "SLE quasi permanente", long: "SLE quasi permanente" },
];

// Elenco delle combinazioni secondo lo schema della norma:
//   ciclo sull'azione variabile dominante k = 1…n
//     SLU       γG1·G1 + γG2·G2 + γQ·Q_k + Σ_j≠k γQ·ψ0j·Q_j
//     rara      G1 + G2 + Q_k + Σ_j≠k ψ0j·Q_j
//     frequente G1 + G2 + ψ1k·Q_k + Σ_j≠k ψ2j·Q_j
//   senza variabile dominante
//     quasi permanente  G1 + G2 + Σ_j ψ2j·Q_j
// Per ogni combinazione: coefficienti di G1, G2 e di ciascuna Q_i, carichi
// risultanti per campata (parte permanente qG e variabile qQ, totale q).
export function loadCombinations(beam) {
    const gm = beam.gamma ?? GAMMA_DEFAULT;
    const gSelf = selfWeightOf(beam);
    const G1 = beam.spans.map((s) => nz(s.g1) + gSelf), G2 = beam.spans.map((s) => nz(s.g2));
    const acts = variableActions(beam);
    const n = acts.length;
    const combos = [];
    const make = (state, k, cG1, cG2, coef) => {
        const qG = beam.spans.map((_, j) => cG1 * G1[j] + cG2 * G2[j]);
        const qQ = beam.spans.map((_, j) => acts.reduce((t, a, i) => t + coef[i] * a.Q[j], 0));
        // carichi concentrati di combinazione per campata (permanenti e variabili)
        const pG = beam.spans.map((sp) => spanPoints(sp).map((p) => ({ a: nz(p.a), P: cG1 * nz(p.g1) + cG2 * nz(p.g2) })).filter((p) => Math.abs(p.P) > 1e-12));
        const pQ = beam.spans.map((_, j) => acts.flatMap((a, i) => a.P[j].map((p) => ({ a: p.a, P: coef[i] * p.P }))).filter((p) => Math.abs(p.P) > 1e-12));
        const nIn = combos.filter((c) => c.state === state).length + 1;
        combos.push({
            id: `${state}${k ?? ""}`, state, index: nIn, lead: k ?? null, cG1, cG2, coef,
            qG, qQ, q: qG.map((g, j) => g + qQ[j]), pG, pQ,
        });
    };
    const cyc = n ? acts.map((_, k) => k) : [null];
    cyc.forEach((k) => make("U", k, gm.g1, gm.g2, acts.map((a, i) => (i === k ? gm.q : gm.q * a.c.psi0))));
    cyc.forEach((k) => make("R", k, 1, 1, acts.map((a, i) => (i === k ? 1 : a.c.psi0))));
    cyc.forEach((k) => make("F", k, 1, 1, acts.map((a, i) => (i === k ? a.c.psi1 : a.c.psi2))));
    make("Q", null, 1, 1, acts.map((a) => a.c.psi2));
    return { acts, combos, G1, G2, gSelf, gamma: gm };
}

let uid = 0;
export const newId = (p = "id") => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

export function newBeam(name = "T1") {
    return {
        id: newId("b"),
        name,
        section: { b: 300, h: 500, c: 40, fck: 25, fyk: 450 },
        selfWeight: true,                 // peso proprio 25 kN/m³·b·h aggiunto a g₁
        nodes: [{ type: "pin", continuous: true }, { type: "pin", continuous: true }, { type: "pin", continuous: true }],
        spans: [{ L: 5, g1: 10, g2: 8, q: 6 }, { L: 4, g1: 10, g2: 8, q: 6 }],
        category: "A",
        gamma: { ...GAMMA_DEFAULT },
        cotTheta: 2.5,                    // traslazione: a_l = 0,9 d (cot θ − cot α)/2
        alphaDeg: 90,
        sections: [],
    };
}

// ---------------------------------------------------------------------------
// SOLUTORE: metodo degli spostamenti, un elemento per campata
// ---------------------------------------------------------------------------
// gradi di libertà: abbassamento v per nodo; rotazione θ per nodo, sdoppiata
// (sinistra/destra) sui nodi interni "sconnessi" (cerniera)
function dofMap(beam) {
    const n = beam.nodes.length;
    let k = 0;
    const v = [], thL = [], thR = [];
    for (let i = 0; i < n; i++) {
        v[i] = k++;
        const internal = i > 0 && i < n - 1;
        const hinge = internal && beam.nodes[i].continuous === false;
        thL[i] = k++;
        thR[i] = hinge ? k++ : thL[i];
    }
    return { v, thL, thR, ndof: k };
}

// risolve per carichi distribuiti uniformi qs[j] (uno per campata) e forze
// concentrate point = { j, a, P } o un elenco di esse (campata, ascissa dal nodo
// sinistro, verso il basso) → forze di estremità di ogni campata {V0, M0} (forza
// verso l'alto, momento antiorario) e spostamenti nodali (EI = 1)
function solve(beam, qs, point = null) {
    const plist = Array.isArray(point) ? point : point ? [point] : [];
    const { v, thL, thR, ndof } = dofMap(beam);
    const K = Array.from({ length: ndof }, () => new Float64Array(ndof));
    const P = new Float64Array(ndof);
    const elDofs = [];
    beam.spans.forEach((sp, j) => {
        const L = sp.L, q = qs[j];
        const d = [v[j], thR[j], v[j + 1], thL[j + 1]];
        elDofs.push(d);
        const k = [
            [12 / L ** 3, 6 / L ** 2, -12 / L ** 3, 6 / L ** 2],
            [6 / L ** 2, 4 / L, -6 / L ** 2, 2 / L],
            [-12 / L ** 3, -6 / L ** 2, 12 / L ** 3, -6 / L ** 2],
            [6 / L ** 2, 2 / L, -6 / L ** 2, 4 / L],
        ];
        for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) K[d[a]][d[b]] += k[a][b];
        // forze nodali equivalenti (carico verso il basso)
        const fe = [-q * L / 2, -q * L * L / 12, -q * L / 2, q * L * L / 12];
        const fp = pointFE(plist, j, L);
        for (let a = 0; a < 4; a++) P[d[a]] += fe[a] - fp[a];
    });
    // vincoli
    const fixedDof = new Set();
    beam.nodes.forEach((nd, i) => {
        if (nd.type === "fixed") { fixedDof.add(v[i]); fixedDof.add(thL[i]); fixedDof.add(thR[i]); }
        else if (nd.type === "pin") fixedDof.add(v[i]);
    });
    const free = [...Array(ndof).keys()].filter((i) => !fixedDof.has(i));
    const m = free.length;
    const A = free.map((i) => free.map((j) => K[i][j]));
    const bvec = free.map((i) => P[i]);
    // eliminazione di Gauss con pivot: matrice singolare → schema labile
    for (let c = 0; c < m; c++) {
        let piv = c;
        for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
        const scale = Math.max(1, ...A[c].map(Math.abs));
        if (Math.abs(A[piv][c]) < 1e-10 * scale) return { ok: false };
        [A[c], A[piv]] = [A[piv], A[c]]; [bvec[c], bvec[piv]] = [bvec[piv], bvec[c]];
        for (let r = c + 1; r < m; r++) {
            const f = A[r][c] / A[c][c];
            if (!f) continue;
            for (let k = c; k < m; k++) A[r][k] -= f * A[c][k];
            bvec[r] -= f * bvec[c];
        }
    }
    const xf = new Float64Array(m);
    for (let r = m - 1; r >= 0; r--) {
        let s = bvec[r];
        for (let k = r + 1; k < m; k++) s -= A[r][k] * xf[k];
        xf[r] = s / A[r][r];
    }
    const U = new Float64Array(ndof);
    free.forEach((i, k) => { U[i] = xf[k]; });
    // forze di estremità dell'elemento (sinistra): f = k·u − fe
    const ends = beam.spans.map((sp, j) => {
        const L = sp.L, q = qs[j], d = elDofs[j].map((i) => U[i]);
        const fp = pointFE(plist, j, L);
        const V0 = (12 * d[0] + 6 * L * d[1] - 12 * d[2] + 6 * L * d[3]) / L ** 3 + q * L / 2 + fp[0];
        const M0 = (6 * L * d[0] + 4 * L * L * d[1] - 6 * L * d[2] + 2 * L * L * d[3]) / L ** 3 + q * L * L / 12 + fp[1];
        const pts = plist.filter((p) => p.j === j).map((p) => ({ a: p.a, P: p.P }));
        // d: abbassamento (verso l'alto) e rotazione dei due nodi, con EI = 1
        return { V0, M0, q, pts, d, L };
    });
    return { ok: true, ends };
}

// reazioni di incastro perfetto (verso l'alto, antiorarie a sinistra) delle forze
// concentrate P alla distanza a dal nodo sinistro: P·b²(3a+b)/L³, P·a·b²/L², …
function pointFE(plist, j, L) {
    const out = [0, 0, 0, 0];
    for (const p of plist) {
        if (p.j !== j) continue;
        const a = p.a, b = L - a, P = p.P;
        out[0] += P * b * b * (3 * a + b) / L ** 3;
        out[1] += P * a * b * b / L ** 2;
        out[2] += P * a * a * (a + 3 * b) / L ** 3;
        out[3] += -P * a * a * b / L ** 2;
    }
    return out;
}

// M(x), V(x) di una campata dalle forze di estremità
// momento nella campata (estremità e carico dell'elemento), x dal nodo sinistro;
// le forze concentrate contano per x > a (taglio subito a destra della forza)
const ptsM = (e, x) => (e.pts ? e.pts.reduce((t, p) => t + (x > p.a ? p.P * (x - p.a) : 0), 0) : 0);
const ptsV = (e, x) => (e.pts ? e.pts.reduce((t, p) => t + (x > p.a ? p.P : 0), 0) : 0);
export const Mx = (e, x) => -e.M0 + e.V0 * x - (e.q * x * x) / 2 - ptsM(e, x);
export const Vx = (e, x) => e.V0 - e.q * x - ptsV(e, x);
// abbassamento (verso il basso positivo) per EI = 1: spostamenti nodali
// interpolati (Hermite) più la soluzione della campata incastrata con i suoi carichi
export function Wx(e, x) {
    const L = e.L, t = x / L;
    const [v0, r0, v1, r1] = e.d;
    const v = (1 - 3 * t * t + 2 * t ** 3) * v0 + L * (t - 2 * t * t + t ** 3) * r0 + (3 * t * t - 2 * t ** 3) * v1 + L * (-t * t + t ** 3) * r1;
    let w = (e.q * x * x * (L - x) ** 2) / 24;
    for (const p of e.pts ?? []) {
        const a = p.a, b = L - a;
        w += x <= a ? (p.P * b * b * x * x * (3 * a * L - 3 * a * x - b * x)) / (6 * L ** 3)
            : (p.P * a * a * (L - x) ** 2 * (3 * b * L - 3 * b * (L - x) - a * (L - x))) / (6 * L ** 3);
    }
    return w - v;
}

// ---------------------------------------------------------------------------
// LINEE DI INFLUENZA (forza unitaria viaggiante verso il basso) di M o V nella
// sezione x0. Sugli appoggi interni il taglio è quello a destra (a sinistra
// sull'ultimo nodo). L'area della linea sulla campata k è l'effetto in x0 di un
// carico unitario distribuito sulla sola campata k.
// ---------------------------------------------------------------------------
export function locate(beam, x0, side = "dx") {
    let acc = 0;
    for (let j = 0; j < beam.spans.length; j++) {
        const L = beam.spans[j].L;
        // su un nodo interno, «sx» = estremità destra della campata a sinistra
        if (side === "sx" && j > 0 && Math.abs(x0 - acc) < 1e-9) return { j: j - 1, xl: beam.spans[j - 1].L, x0: acc - beam.spans[j - 1].L };
        if (x0 < acc + L - 1e-9 || j === beam.spans.length - 1) return { j, xl: Math.min(L, Math.max(0, x0 - acc)), x0: acc };
        acc += L;
    }
    return { j: 0, xl: 0, x0: 0 };
}
export function influenceLine(beam, x0, kind = "M", side = "dx", nPer = 48) {
    if (validateBeam(beam).length) return { ok: false };
    const { j: j0, xl: xl0 } = locate(beam, x0, side);
    const at = (r) => (kind === "M" ? Mx(r.ends[j0], xl0) : Vx(r.ends[j0], xl0));
    const zero = beam.spans.map(() => 0);
    const pts = [];
    let acc = 0;
    for (let k = 0; k < beam.spans.length; k++) {
        const L = beam.spans[k].L;
        const as = Array.from({ length: nPer + 1 }, (_, i) => (L * i) / nPer);
        if (k === j0) as.push(...(kind === "M" ? [xl0] : [Math.max(0, xl0 - 1e-7 * L), Math.min(L, xl0 + 1e-7 * L)]));
        const sorted = [...new Set(as)].sort((p, q) => p - q);
        for (const a of sorted) {
            const r = solve(beam, zero, { j: k, a, P: 1 });
            if (!r.ok) return { ok: false };
            pts.push({ span: k, a, x: acc + a, eta: at(r) });
        }
        acc += L;
    }
    // aree esatte: carico unitario distribuito sulla campata k
    let areas = beam.spans.map((_, k) => at(solve(beam, beam.spans.map((__, j) => (j === k ? 1 : 0)))));
    // grandezza identicamente nulla in x0 (es. M su un appoggio di estremità o
    // all'estremo libero di una mensola): restano solo residui numerici (~1e-16),
    // che si azzerano; altrimenti si tolgono i residui sotto la tolleranza relativa
    const Ltot = beam.spans.reduce((t, sp) => t + sp.L, 0);
    const etaMax = Math.max(...pts.map((p) => Math.abs(p.eta)), ...areas.map(Math.abs));
    const isNull = etaMax < 1e-9 * (kind === "M" ? Math.max(1, Ltot) : 1);
    const tol = isNull ? Infinity : 1e-9 * etaMax;
    pts.forEach((p) => { if (Math.abs(p.eta) < tol) p.eta = 0; });
    areas = areas.map((A) => (Math.abs(A) < tol ? 0 : A));
    return { ok: true, kind, x0, side, j0, xl0, pts, areas, isNull };
}

// campo delle ordinate della linea di influenza al variare della sezione lungo la
// trave (13 posizioni per campata, entrambi i lati degli appoggi per V): serve a
// fissare la scala del disegno, che così non cambia spostando la sezione
export function influenceRange(beam, kind = "M") {
    if (validateBeam(beam).length) return null;
    let pos = 0, neg = 0, acc = 0;
    const xs = [];
    beam.spans.forEach((sp) => { for (let i = 0; i <= 12; i++) xs.push(acc + (sp.L * i) / 12); acc += sp.L; });
    for (const x of xs) {
        for (const side of kind === "V" ? ["sx", "dx"] : ["dx"]) {
            const il = influenceLine(beam, x, kind, side, 24);
            if (!il.ok) return null;
            for (const q of il.pts) { if (q.eta > pos) pos = q.eta; if (-q.eta > neg) neg = -q.eta; }
        }
    }
    return { pos, neg };
}

// ordinata della linea di influenza nel punto a della campata k (interpolazione)
function etaAt(il, k, a) {
    const pts = il.pts.filter((p) => p.span === k);
    for (let i = 1; i < pts.length; i++) {
        if (a <= pts[i].a + 1e-12) {
            const p0 = pts[i - 1], p1 = pts[i];
            return p1.a === p0.a ? p1.eta : p0.eta + ((a - p0.a) / (p1.a - p0.a)) * (p1.eta - p0.eta);
        }
    }
    return pts.length ? pts[pts.length - 1].eta : 0;
}
// procedimento per una combinazione: con le aree A_k della linea di influenza
// (e le ordinate η sotto le forze concentrate),
//   S_max = Σ_k (q_G,k·A_k + ΣP_G·η) + Σ_k max(0, q_Q,k·A_k + ΣP_Q·η)
//   S_min = Σ_k (q_G,k·A_k + ΣP_G·η) + Σ_k min(0, q_Q,k·A_k + ΣP_Q·η)
export function influenceProcedure(il, combo) {
    const rows = il.areas.map((A, k) => {
        const pg = (combo.pG?.[k] ?? []).reduce((t, p) => t + p.P * etaAt(il, k, p.a), 0);
        const pq = (combo.pQ?.[k] ?? []).reduce((t, p) => t + p.P * etaAt(il, k, p.a), 0);
        const g = combo.qG[k] * A + pg, qv = combo.qQ[k] * A + pq;
        return { k, A, qG: combo.qG[k], qQ: combo.qQ[k], g, qv, max: qv > 1e-12, min: qv < -1e-12 };
    });
    const G = rows.reduce((t, r) => t + r.g, 0);
    const Smax = G + rows.reduce((t, r) => t + Math.max(0, r.qv), 0);
    const Smin = G + rows.reduce((t, r) => t + Math.min(0, r.qv), 0);
    return { rows, G, Smax, Smin };
}

// diagramma di M o V lungo la trave per una disposizione di carico q[k] (kN/m) ed
// eventuali forze concentrate [{ j, a, P }]
export function diagramFor(beam, qs, kind = "M", nPer = 80, points = null) {
    const r = solve(beam, qs, points);
    if (!r.ok) return [];
    const out = [];
    let acc = 0;
    beam.spans.forEach((sp, j) => {
        for (let i = 0; i <= nPer; i++) {
            const xl = (sp.L * i) / nPer;
            out.push({ span: j, x: acc + xl, v: kind === "M" ? Mx(r.ends[j], xl) : Vx(r.ends[j], xl) });
        }
        acc += sp.L;
    });
    return out;
}

// ---------------------------------------------------------------------------
// ANALISI: risposte elementari, inviluppi, combinazioni
// ---------------------------------------------------------------------------
export function validateBeam(beam) {
    const err = [];
    if (beam.spans.length < 1) err.push("Serve almeno una campata.");
    if (beam.nodes.length !== beam.spans.length + 1) err.push("Numero di vincoli incoerente con le campate.");
    beam.spans.forEach((s, j) => { if (!(s.L > 0)) err.push(`Campata ${j + 1}: luce non valida.`); });
    beam.spans.forEach((s, j) => spanPoints(s).length < (s.pts?.length ?? 0) && err.push(`Campata ${j + 1}: un carico concentrato è fuori dalla campata.`));
    if (beam.kind === "steel") {
        if (!steelSectionOf(beam.section)) err.push("Profilo non valido.");
        return err;
    }
    const { b, h, c } = beam.section;
    if (!(b > 0 && h > 0)) err.push("Sezione non valida.");
    if (!(c > 0 && c < h / 2)) err.push("Copriferro non valido.");
    return err;
}

export function analyzeBeam(beam, nPerSpan = 80) {
    const errors = validateBeam(beam);
    if (errors.length) return { ok: false, errors };
    const gSelf = selfWeightOf(beam);                                 // kN/m
    const cat = USE_CATEGORIES.find((u) => u.id === beam.category) ?? USE_CATEGORIES[0];
    const gm = beam.gamma ?? GAMMA_DEFAULT;
    const LC = loadCombinations(beam);

    // risposte elementari: G1 (con peso proprio), G2 su tutte le campate; Q su ciascuna campata
    const rG1 = solve(beam, beam.spans.map((s) => nz(s.g1) + gSelf), pointsOf(beam, "g1"));
    if (!rG1.ok) return { ok: false, errors: ["Schema labile: aggiungi vincoli o rendi continua la trave (una cerniera interna richiede appoggi su entrambi i lati)."] };
    const rG2 = solve(beam, beam.spans.map((s) => nz(s.g2)), pointsOf(beam, "g2"));
    // risposte a carico unitario sulla sola campata k (coefficienti delle reazioni)
    const rU = beam.spans.map((_, k) => solve(beam, beam.spans.map((__, j) => (j === k ? 1 : 0))));
    // risposte di ciascuna azione variabile Q_i sulla sola campata k (distribuito e
    // concentrati): la parte variabile di ogni combinazione si alterna campata per
    // campata, sommando Σ_i ψ·Q_i,k dove aggrava
    const acts = LC.acts;
    const rA = acts.map((a) => beam.spans.map((_, k) => (Math.abs(a.Q[k]) > 1e-12 || a.P[k].length
        ? solve(beam, beam.spans.map((__, j) => (j === k ? a.Q[k] : 0)), a.P[k].map((p) => ({ j: k, a: p.a, P: p.P })))
        : null)));
    const combos = LC.combos;
    // estremi di ogni combinazione su tutta la trave, con le campate caricate dai variabili
    const ext = combos.map(() => ({ Mmax: { v: -Infinity }, Mmin: { v: Infinity }, Vabs: { v: -Infinity } }));
    const loaded = (u, sgn) => u.map((m, k) => (sgn * m > 1e-12 ? k : -1)).filter((k) => k >= 0);
    // contributo variabile della campata k in una combinazione: Σ_i coef_i · S(Q_i,k)
    const spanQ = (c, vals) => beam.spans.map((_, k) => acts.reduce((t, a, i) => t + (vals[i][k] ? c.coef[i] * vals[i][k] : 0), 0));

    // campionamento
    const xs0 = [];                      // ascissa di inizio di ogni campata
    let acc = 0;
    beam.spans.forEach((s) => { xs0.push(acc); acc += s.L; });
    const Ltot = acc;
    const pts = [];
    beam.spans.forEach((s, j) => {
        for (let i = 0; i <= nPerSpan; i++) {
            const xl = (s.L * i) / nPerSpan;
            const g1 = Mx(rG1.ends[j], xl), g2 = Mx(rG2.ends[j], xl);
            const vg1 = Vx(rG1.ends[j], xl), vg2 = Vx(rG2.ends[j], xl);
            const mA = rA.map((row) => row.map((r) => (r ? Mx(r.ends[j], xl) : 0)));
            const vA = rA.map((row) => row.map((r) => (r ? Vx(r.ends[j], xl) : 0)));
            const x = xs0[j] + xl;
            const p = { span: j, xl, x };
            // inviluppo di ogni stato = estremo sulle sue combinazioni; in ciascuna i
            // permanenti sono sempre presenti, i variabili alternati sulle campate
            for (const st of ["U", "R", "F", "Q"]) {
                p[`Mmax${st}`] = -Infinity; p[`Mmin${st}`] = Infinity; p[`Vmax${st}`] = -Infinity; p[`Vmin${st}`] = Infinity;
            }
            combos.forEach((c, ci) => {
                const MG = c.cG1 * g1 + c.cG2 * g2, VG = c.cG1 * vg1 + c.cG2 * vg2;
                let mP = MG, mN = MG, vP = VG, vN = VG;
                const mu = spanQ(c, mA), vu = spanQ(c, vA);
                mu.forEach((m) => { if (m > 0) mP += m; else mN += m; });
                vu.forEach((v) => { if (v > 0) vP += v; else vN += v; });
                const st = c.state;
                if (mP > p[`Mmax${st}`]) p[`Mmax${st}`] = mP;
                if (mN < p[`Mmin${st}`]) p[`Mmin${st}`] = mN;
                if (vP > p[`Vmax${st}`]) p[`Vmax${st}`] = vP;
                if (vN < p[`Vmin${st}`]) p[`Vmin${st}`] = vN;
                const e = ext[ci];
                if (mP > e.Mmax.v) e.Mmax = { v: mP, x, spans: loaded(mu, 1) };
                if (mN < e.Mmin.v) e.Mmin = { v: mN, x, spans: loaded(mu, -1) };
                const va = Math.max(vP, -vN);
                if (va > e.Vabs.v) e.Vabs = { v: va, x, spans: vP >= -vN ? loaded(vu, 1) : loaded(vu, -1) };
            });
            pts.push(p);
        }
    });

    // traslazione del diagramma del momento (solo c.a.): a_l = z (cot θ − cot α)/2, z = 0,9 d
    const steel = beam.kind === "steel";
    const d = steel ? 0 : (nz(beam.section.h) - nz(beam.section.c)) / 1000;     // m
    const cotA = steel || Math.abs(beam.alphaDeg - 90) < 1e-9 ? 0 : 1 / Math.tan((beam.alphaDeg * Math.PI) / 180);
    const aL = steel ? 0 : Math.max(0, (0.9 * d * (beam.cotTheta - cotA)) / 2);
    pts.forEach((p) => {
        let mx = p.MmaxU, mn = p.MminU;
        for (const q of pts) if (Math.abs(q.x - p.x) <= aL + 1e-9) { if (q.MmaxU > mx) mx = q.MmaxU; if (q.MminU < mn) mn = q.MminU; }
        p.MmaxT = mx; p.MminT = mn;
    });

    // reazioni vincolari SLU (inviluppo) agli appoggi: salto del taglio
    // reazioni vincolari: forza verticale (verso l'alto) e momento (antiorario) di
    // ogni nodo vincolato = somma delle forze di estremità delle campate che vi
    // concorrono (salto del taglio: R_i = V_i,dx − V_i,sx)
    const nodeReac = (r) => beam.nodes.map((_, i) => {
        let Rv = 0, Mr = 0;
        if (i > 0) {                                     // estremità destra della campata i−1
            const e = r.ends[i - 1], L = beam.spans[i - 1].L;
            const sP = (e.pts ?? []).reduce((t, p) => t + p.P, 0), mP = (e.pts ?? []).reduce((t, p) => t + p.P * (L - p.a), 0);
            Rv += e.q * L + sP - e.V0;
            Mr += -e.M0 + e.V0 * L - (e.q * L * L) / 2 - mP;
        }
        if (i < beam.spans.length) { const e = r.ends[i]; Rv += e.V0; Mr += e.M0; } // estremità sinistra della campata i
        return { R: Rv, M: Mr };
    });
    const RG1 = nodeReac(rG1), RG2 = nodeReac(rG2);
    // coefficienti delle formule: reazione per carico unitario sulla sola campata k,
    // R_i = Σ c_ik·q_k·L_k (forza) e M_i = Σ m_ik·q_k·L_k² (momento d'incastro)
    const RU = rU.map(nodeReac);
    const RA = rA.map((row) => row.map((r) => (r ? nodeReac(r) : null)));
    const sluC = combos.filter((c) => c.state === "U");
    // carico SLU per campata con tutte le campate caricate: il massimo sulle combinazioni SLU
    const qd = beam.spans.map((_, j) => Math.max(...sluC.map((c) => c.q[j])));
    const reac = beam.nodes.map((nd, i) => {
        const rq = (key) => RA.map((row) => row.map((r) => (r ? r[i][key] : 0)));
        // inviluppo SLU delle reazioni: estremo sulle combinazioni, variabili alternati
        const comb = (key, sgn) => {
            const vals = sluC.map((c) => c.cG1 * RG1[i][key] + c.cG2 * RG2[i][key]
                + spanQ(c, rq(key)).reduce((t, v) => t + (sgn > 0 ? Math.max(0, v) : Math.min(0, v)), 0));
            return sgn > 0 ? Math.max(...vals) : Math.min(...vals);
        };
        // tutte le campate caricate: la combinazione SLU che dà la reazione maggiore in valore assoluto
        const full = (key) => sluC.map((c) => c.cG1 * RG1[i][key] + c.cG2 * RG2[i][key] + spanQ(c, rq(key)).reduce((t, v) => t + v, 0))
            .reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
        return {
            node: i, type: nd.type,
            G1: RG1[i], G2: RG2[i],
            Rmax: comb("R", 1), Rmin: comb("R", -1),
            Mmax: comb("M", 1), Mmin: comb("M", -1),
            cR: RU.map((r, k) => r[i].R / beam.spans[k].L),
            cM: RU.map((r, k) => r[i].M / beam.spans[k].L ** 2),
            Rfull: full("R"),
            Mfull: full("M"),
        };
    });
    // combinazione più gravosa di ogni stato: quella col massimo |M| (a parità, il
    // taglio); per ogni effetto anche la combinazione che lo rende massimo
    const comboResults = combos.map((c, ci) => ({ ...c, ...ext[ci], Mabs: Math.max(ext[ci].Mmax.v, -ext[ci].Mmin.v) }));
    const governing = {};
    for (const st of COMBO_STATES) {
        const list = comboResults.filter((c) => c.state === st.id);
        const pick = (better) => list.reduce((b, c) => (better(c, b) ? c : b), list[0]).id;
        governing[st.id] = {
            id: pick((c, b) => c.Mabs > b.Mabs + 1e-9 || (Math.abs(c.Mabs - b.Mabs) <= 1e-9 && c.Vabs.v > b.Vabs.v + 1e-9)),
            Mmax: pick((c, b) => c.Mmax.v > b.Mmax.v + 1e-9),
            Mmin: pick((c, b) => c.Mmin.v < b.Mmin.v - 1e-9),
            Vabs: pick((c, b) => c.Vabs.v > b.Vabs.v + 1e-9),
        };
    }
    return { ok: true, errors: [], pts, Ltot, xs0, gSelf, cat, aL, d, reac, gamma: gm, qd, acts: LC.acts, combos: comboResults, governing,
        // risposte elementari (per le frecce): G1, G2, carico unitario su ciascuna campata
        // e azioni variabili Q_i su ciascuna campata (null se assenti)
        ends: { G1: rG1.ends, G2: rG2.ends, U: rU.map((r) => r.ends), A: rA.map((row) => row.map((r) => (r ? r.ends : null))) } };
}

// valori dell'inviluppo nella sezione di ascissa x (interpolazione; sugli
// appoggi interni si prende il valore più gravoso fra i due lati)
export function valuesAt(an, x) {
    const keys = ["MmaxU", "MminU", "VmaxU", "VminU", "MmaxR", "MminR", "MmaxF", "MminF", "MmaxQ", "MminQ", "MmaxT", "MminT", "VmaxR", "VminR"];
    const cand = [];
    for (let i = 1; i < an.pts.length; i++) {
        const a = an.pts[i - 1], b = an.pts[i];
        if (a.span !== b.span) continue;
        if (x >= a.x - 1e-9 && x <= b.x + 1e-9) {
            const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
            cand.push(Object.fromEntries(keys.map((k) => [k, a[k] + t * (b[k] - a[k])])));
        }
    }
    if (!cand.length) return null;
    const out = {};
    for (const k of keys) {
        const vals = cand.map((c) => c[k]);
        out[k] = k.includes("max") ? Math.max(...vals) : Math.min(...vals);
    }
    out.VabsU = Math.max(Math.abs(out.VmaxU), Math.abs(out.VminU));
    return out;
}

// sezioni caratteristiche: appoggi/incastri e massimo momento positivo di ogni campata.
// Nomi in progressione: vincoli A, B, C… (la stessa lettera delle reazioni R_A, R_B…
// dello schema statico), campate Cmp1, Cmp2…
export function characteristicSections(beam, an) {
    const out = [];
    beam.nodes.forEach((nd, i) => {
        if (nd.type === "free") return;
        const x = an.xs0[i] ?? an.Ltot;
        out.push({ x, label: String.fromCharCode(65 + i), ref: { node: i } });
    });
    beam.spans.forEach((s, j) => {
        const sp = an.pts.filter((p) => p.span === j);
        const best = sp.reduce((m, p) => (p.MmaxU > m.MmaxU ? p : m), sp[0]);
        if (best && best.MmaxU > 1e-6) out.push({ x: best.x, label: `Cmp${j + 1}`, ref: { span: j } });
    });
    return out;
}

// riferimento di una sezione caratteristica: { node: i } (vincolo) o { span: j }
// (massimo momento in campata). Le sezioni create prima del riferimento si
// riconoscono dal nome (A, B, …; Cmp1, Cmp2, …). null = sezione libera.
export function charRef(sec) {
    if (sec.char) return sec.char;
    if (sec.char === false) return null;
    if (/^[A-Z]$/.test(sec.label ?? "")) return { node: sec.label.charCodeAt(0) - 65 };
    const m = /^C(?:mp|pt)(\d+)$/.exec(sec.label ?? "");
    return m ? { span: Number(m[1]) - 1 } : null;
}

// posizione attuale di una sezione caratteristica (null se il riferimento non esiste più)
export function charPosition(beam, an, ref) {
    if (!an?.ok || !ref) return null;
    if (ref.node !== undefined) {
        const nd = beam.nodes[ref.node];
        if (!nd || nd.type === "free") return null;
        return an.xs0[ref.node] ?? an.Ltot;
    }
    const sp = an.pts.filter((p) => p.span === ref.span);
    if (!sp.length) return null;
    const best = sp.reduce((m, p) => (p.MmaxU > m.MmaxU ? p : m), sp[0]);
    return best.MmaxU > 1e-6 ? best.x : null;
}
