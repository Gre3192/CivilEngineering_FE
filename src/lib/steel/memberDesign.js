// src/lib/steel/memberDesign.js
//
// Verifiche delle membrature in acciaio (NTC 2018 §4.2.4.1, EC3-1-1, EC3-1-5):
// classificazione (Tab. 4.2.III–V), flessione, taglio con imbozzamento dell'anima,
// interazione M-V, instabilità flesso-torsionale (svergolamento), frecce (Tab.
// 4.2.XII), pilastri a presso-flessione con instabilità (metodo A, §4.2.4.1.3.3).
// Unità: N, mm (ingresso/uscita in kN, kNm, m dove indicato).

import { E_STEEL, GAMMA_M0, GAMMA_M1, STEEL_GRADES } from "./steelData.js";

export const G_STEEL = E_STEEL / (2 * (1 + 0.3));        // 80 769 MPa
export const ETA_SHEAR = 1.0;                              // η per l'imbozzamento (NTC: cautelativamente 1)
const PI = Math.PI;

// f_yk in funzione dello spessore massimo (NTC Tab. 11.3.IX: t ≤ 40 mm / 40 < t ≤ 80 mm)
const FY_THICK = { S235: 215, S275: 255, S355: 335, S420: 390, S460: 430 };
export function fykOf(grade, tmax = 0) {
    const g = STEEL_GRADES.find((s) => s.id === grade) ?? STEEL_GRADES[1];
    return tmax > 40 ? FY_THICK[g.id] ?? g.fyk : g.fyk;
}
export const epsOf = (fy) => Math.sqrt(235 / fy);

/* ------------------------------ classi ----------------------------- */
// classe di una parte dal rapporto c/t e dai tre limiti (classe 1, 2, 3)
const partClass = (ct, lim) => (ct <= lim[0] ? 1 : ct <= lim[1] ? 2 : ct <= lim[2] ? 3 : 4);
// anima (parte interna) a presso-flessione: α posizione dell'asse neutro plastico,
// ψ rapporto delle tensioni elastiche (EC3 Tab. 5.2, foglio 1)
function webLimits(eps, alpha, psi) {
    const c1 = alpha > 0.5 ? (396 * eps) / (13 * alpha - 1) : (36 * eps) / alpha;
    const c2 = alpha > 0.5 ? (456 * eps) / (13 * alpha - 1) : (41.5 * eps) / alpha;
    const c3 = psi > -1 ? (42 * eps) / (0.67 + 0.33 * psi) : 62 * eps * (1 - psi) * Math.sqrt(-psi);
    return [c1, c2, c3];
}
// p: proprietà della sezione; NEd [kN] di compressione (0 per le travi);
// pureN: compressione semplice (senza momenti) → ψ = 1
export function classify(p, fy, NEd = 0, pureN = false) {
    const eps = epsOf(fy);
    const parts = [];
    if (p.family === "custom") return { cls: Number(p.cls) || 3, eps, parts: [{ part: "Dichiarata", ct: null, lim: null, cls: Number(p.cls) || 3 }], declared: true };
    if (p.family === "CHS") {
        const ct = p.D / p.t, lim = [50 * eps * eps, 70 * eps * eps, 90 * eps * eps];
        parts.push({ part: "Parete (d/t)", ct, lim, cls: partClass(ct, lim) });
    } else if (p.family === "L") {
        // h/t ≤ 15ε e (b + h)/2t ≤ 11,5ε: per i lati uguali governa il secondo
        const ct = p.a / p.t, lim3 = 11.5 * eps;
        parts.push({ part: "Lati ((b + h)/2t)", ct, lim: [lim3, lim3, lim3], cls: ct <= lim3 ? 3 : 4, note: "gli angolari compressi sono al più di classe 3" });
    } else {
        const N = NEd * 1000;
        const tweb = p.family === "RHS" ? 2 * p.t : p.tw;
        const cw = p.cWeb;
        // compressione semplice: anima tutta compressa (α = 1); presso-flessione: α dall'asse neutro plastico
        const alpha = pureN ? 1 : Math.min(1, 0.5 * (1 + N / (fy * tweb * cw)));
        // ψ con la fibra estrema allo snervamento (presso-flessione); 1 in compressione semplice
        const psi = pureN ? 1 : Math.max(-1, (2 * N) / (p.A * fy) - 1);
        const lw = N > 1e-6 ? webLimits(eps, alpha, psi) : [72 * eps, 83 * eps, 124 * eps];
        const tw = p.family === "RHS" ? p.t : p.tw;
        parts.push({ part: N > 1e-6 ? (pureN ? "Anima (compressione)" : `Anima (presso-flessione, α = ${alpha.toFixed(2)}, ψ = ${psi.toFixed(2)})`) : "Anima (flessione)", ct: cw / tw, lim: lw, cls: partClass(cw / tw, lw) });
        if (p.family === "RHS") {
            const lf = [33 * eps, 38 * eps, 42 * eps];
            parts.push({ part: "Ala compressa (parte interna)", ct: p.cFlange / p.t, lim: lf, cls: partClass(p.cFlange / p.t, lf) });
        } else {
            const lf = [9 * eps, 10 * eps, 14 * eps];
            parts.push({ part: "Ala compressa (sbalzo)", ct: p.cFlange / p.tf, lim: lf, cls: partClass(p.cFlange / p.tf, lf) });
        }
    }
    return { cls: Math.max(...parts.map((q) => q.cls)), eps, parts };
}

/* ------------------------- curve di instabilità --------------------- */
export const CURVES = { a0: 0.13, a: 0.21, b: 0.34, c: 0.49, d: 0.76 };
export function chiOf(lam, alpha) {
    if (lam <= 0.2) return 1;
    const Phi = 0.5 * (1 + alpha * (lam - 0.2) + lam * lam);
    return Math.min(1, 1 / (Phi + Math.sqrt(Math.max(Phi * Phi - lam * lam, 0))));
}
// curve per l'instabilità a compressione (NTC Tab. 4.2.VI / EC3 Tab. 6.2)
export function bucklingCurves(p) {
    if (p.family === "I") {
        if (p.h / p.b > 1.2) return p.tf <= 40 ? { y: "a", z: "b" } : { y: "b", z: "c" };
        return p.tf <= 100 ? { y: "b", z: "c" } : { y: "d", z: "d" };
    }
    if (p.family === "RHS" || p.family === "CHS") return { y: "a", z: "a" };     // formati a caldo
    if (p.family === "L") return { y: "b", z: "b" };
    return { y: "c", z: "c" };
}

/* --------------------------- taglio ------------------------------- */
export function shearResistance(p, fy) {
    const eps = epsOf(fy);
    const VcRd = (p.Avz * fy) / (Math.sqrt(3) * GAMMA_M0);
    let hw = null, tw = null, slender = false, chiW = 1, VbRd = null, lamW = null;
    if (p.family === "I" || p.family === "RHS") {
        hw = p.family === "I" ? p.h - 2 * p.tf : p.h - 2 * p.t;
        tw = p.family === "I" ? p.tw : 2 * p.t;
        const tOne = p.family === "I" ? p.tw : p.t;
        slender = hw / tOne > (72 * eps) / ETA_SHEAR;
        if (slender) {
            // EC3-1-5 §5: solo irrigidimenti d'appoggio, k_τ = 5,34; contributo delle ali trascurato
            lamW = hw / (86.4 * tOne * eps);
            chiW = lamW < 0.83 / ETA_SHEAR ? ETA_SHEAR : 0.83 / lamW;
            VbRd = (chiW * fy * hw * tw) / (Math.sqrt(3) * GAMMA_M1);
        }
    }
    const VRd = VbRd !== null ? Math.min(VcRd, VbRd) : VcRd;
    return { VcRd: VcRd / 1000, VbRd: VbRd === null ? null : VbRd / 1000, VRd: VRd / 1000, slender, hw, tw, lamW, chiW, limit: (72 * eps) / ETA_SHEAR };
}

/* -------------------- flessione e interazione M-V ------------------ */
export function bendingResistance(p, fy, cls) {
    const W = cls <= 2 ? p.Wply : p.Wely;
    return { W, McRd: (W * fy) / GAMMA_M0 / 1e6, plastic: cls <= 2 };
}
// M_V,Rd: per le sezioni a I e i tubolari rettangolari riduzione nell'anima
// (EC3 §6.2.8(5)); per le altre riduzione di tutta la resistenza (a favore di sicurezza)
export function mvResistance(p, fy, cls, VEd, VRd) {
    const { W, McRd } = bendingResistance(p, fy, cls);
    if (!(VEd > 0.5 * VRd)) return { rho: 0, MVRd: McRd, active: false };
    const rho = (2 * VEd / VRd - 1) ** 2;
    let MVRd;
    if ((p.family === "I" || p.family === "RHS") && cls <= 2) {
        const tw = p.family === "I" ? p.tw : 2 * p.t, hw = p.family === "I" ? p.h - 2 * p.tf : p.h - 2 * p.t;
        const Aw = hw * tw;
        MVRd = Math.min(McRd, ((W - (rho * Aw * Aw) / (4 * tw)) * fy) / GAMMA_M0 / 1e6);
    } else MVRd = McRd * (1 - rho);
    return { rho, MVRd, active: true };
}

/* ------------------- instabilità flesso-torsionale ----------------- */
// C1 dal diagramma del momento nel tratto (valori assoluti all'estremo, a 1/4, 1/2,
// 3/4 e massimo): formula di Kirby–Nethercot (AISC), al più 2,7
export function c1FromDiagram({ Mmax, MA, MB, MC }) {
    if (!(Mmax > 1e-9)) return 1;
    return Math.min(2.7, (12.5 * Mmax) / (2.5 * Mmax + 3 * MA + 4 * MB + 3 * MC));
}
// C1 per momento lineare (ψ = M_min/M_max con segno): 1,88 − 1,40ψ + 0,52ψ² ≤ 2,70
export const c1Linear = (psi) => Math.min(2.7, 1.88 - 1.4 * psi + 0.52 * psi * psi);

export function ltbResistance(p, fy, cls, { L, C1 = 1, C2 = 0, zg = 0, k = 1, kw = 1 }) {
    const { W } = bendingResistance(p, fy, cls);
    if (p.family === "RHS" || p.family === "CHS") return { applicable: false, chi: 1, MbRd: (W * fy) / GAMMA_M1 / 1e6, reason: "sezione chiusa: non soggetta a svergolamento" };
    if (p.family === "L") return { applicable: false, chi: 1, MbRd: (W * fy) / GAMMA_M1 / 1e6, reason: "angolare: svergolamento non trattato" };
    const Lmm = L * 1000;
    if (!(Lmm > 0)) return { applicable: false, chi: 1, MbRd: (W * fy) / GAMMA_M1 / 1e6, reason: "ritegno torsionale continuo" };
    const { Iz, It, Iw } = p;
    const kL = k * Lmm;
    const base = (PI * PI * E_STEEL * Iz) / (kL * kL);
    const root = Math.sqrt((k / kw) ** 2 * (Iw / Iz) + (kL * kL * G_STEEL * It) / (PI * PI * E_STEEL * Iz) + (C2 * zg) ** 2);
    const Mcr = C1 * base * (root - C2 * zg);                              // N·mm
    const lam = Math.sqrt((W * fy) / Mcr);
    // curva: laminati h/b ≤ 2 → b, > 2 → c; saldati/personalizzati c / d (Tab. 4.2.VII / EC3 Tab. 6.5)
    const rolled = p.family === "I";
    const curve = rolled ? (p.h / p.b <= 2 ? "b" : "c") : (p.h / p.b <= 2 ? "c" : "d");
    const aLT = CURVES[curve], lam0 = 0.4, beta = 0.75;
    let chi = 1, Phi = null, f = 1, chiMod = 1;
    if (lam > lam0) {
        Phi = 0.5 * (1 + aLT * (lam - lam0) + beta * lam * lam);
        chi = Math.min(1, 1 / (lam * lam), 1 / (Phi + Math.sqrt(Math.max(Phi * Phi - beta * lam * lam, 0))));
        // f: distribuzione del momento (k_c = 1/√C1)
        const kc = Math.min(1, 1 / Math.sqrt(C1));
        f = Math.min(1, 1 - 0.5 * (1 - kc) * (1 - 2 * (lam - 0.8) ** 2));
        chiMod = Math.min(1, 1 / (lam * lam), chi / f);
    }
    return { applicable: true, Mcr: Mcr / 1e6, lam, curve, aLT, Phi, chi, f, chiMod, MbRd: (chiMod * W * fy) / GAMMA_M1 / 1e6, C1, C2, zg, L };
}

/* ------------------------------ frecce ----------------------------- */
// NTC Tab. 4.2.XII: limiti di δ_max (totale) e δ_2 (variabili) come frazioni della luce
export const DEFLECTION_LIMITS = [
    { id: "roof", label: "Coperture in generale", max: 200, var: 250 },
    { id: "roofwalk", label: "Coperture praticabili", max: 250, var: 300 },
    { id: "floor", label: "Solai in generale", max: 250, var: 300 },
    { id: "brittle", label: "Solai o coperture con intonaco o finiture fragili, tramezzi non flessibili", max: 250, var: 350 },
    { id: "columns", label: "Solai che supportano colonne", max: 400, var: 500 },
    { id: "aspect", label: "Spostamento che compromette l'aspetto dell'edificio", max: 250, var: null },
];

/* ------------------------- pilastri ------------------------------- */
// M_eq,Ed per momento lineare: (0,6 + 0,4ψ)·M_a ≥ 0,4·M_a (ψ = M_b/M_a, +1 curvatura semplice)
export function mEq(Ma, Mb) {
    const A = Math.max(Math.abs(Ma), Math.abs(Mb));
    if (A < 1e-12) return 0;
    const big = Math.abs(Ma) >= Math.abs(Mb) ? Ma : Mb, small = big === Ma ? Mb : Ma;
    const psi = small / big;
    return Math.max(0.4, 0.6 + 0.4 * psi) * A;
}

// input: { p, grade, H [m], betaY, betaZ, betaLT, NEd [kN, compressione +], MyTop, MyBot, MzTop, MzBot [kNm], curveY?, curveZ? }
export function columnCheck(input) {
    const { p, grade } = input;
    const fy = fykOf(grade, p.tmax);
    const NEd = Math.max(0, Number(input.NEd) || 0);
    const N = NEd * 1000;
    const pureN = ![input.MyTop, input.MyBot, input.MzTop, input.MzBot].some((m) => Math.abs(Number(m) || 0) > 1e-9);
    const C = classify(p, fy, NEd, pureN);
    const cls = C.cls;
    const out = { fy, cls: C, ok: true, notes: [] };
    if (cls === 4) { out.ok = false; out.class4 = true; return out; }
    const Wy = cls <= 2 ? p.Wply : p.Wely, Wz = cls <= 2 ? p.Wplz : p.Welz;
    const NplRd = (p.A * fy) / GAMMA_M0;
    const My = [Number(input.MyTop) || 0, Number(input.MyBot) || 0], Mz = [Number(input.MzTop) || 0, Number(input.MzBot) || 0];
    const MyMax = Math.max(...My.map(Math.abs)), MzMax = Math.max(...Mz.map(Math.abs));
    // resistenza della sezione (estremità più sollecitata)
    const n = N / NplRd;
    let uSec;
    if (cls <= 2 && p.family === "I") {
        const a = Math.min(0.5, (p.A - 2 * p.b * p.tf) / p.A);
        const MplY = (p.Wply * fy) / GAMMA_M0, MplZ = (p.Wplz * fy) / GAMMA_M0;
        const MNy = Math.min(MplY, (MplY * (1 - n)) / (1 - 0.5 * a));
        const MNz = n <= a ? MplZ : MplZ * (1 - ((n - a) / (1 - a)) ** 2);
        const bexp = Math.max(1, 5 * n);
        uSec = n >= 1 ? Infinity : ((MyMax * 1e6) / MNy) ** 2 + ((MzMax * 1e6) / MNz) ** bexp;
        out.section = { method: "EC3 §6.2.9.1 (sezioni a I, classe 1-2)", MNy: MNy / 1e6, MNz: MNz / 1e6, a, n, u: uSec };
    } else {
        uSec = N / NplRd + (MyMax * 1e6) / ((Wy * fy) / GAMMA_M0) + (MzMax * 1e6) / ((Wz * fy) / GAMMA_M0);
        out.section = { method: "somma lineare N/N_Rd + M_y/M_y,Rd + M_z/M_z,Rd", n, u: uSec };
    }
    // instabilità per compressione
    const H = (Number(input.H) || 0) * 1000;
    const curves = bucklingCurves(p);
    const cy = input.curveY || curves.y, cz = input.curveZ || curves.z;
    const lam1 = PI * Math.sqrt(E_STEEL / fy);
    const LcrY = H * (Number(input.betaY) || 1), LcrZ = H * (Number(input.betaZ) || 1);
    const iz = p.family === "L" ? p.iv : p.iz, IzB = p.family === "L" ? p.Iv : p.Iz;
    const lamY = LcrY / p.iy / lam1, lamZ = LcrZ / iz / lam1;
    const chiY = chiOf(lamY, CURVES[cy]), chiZ = chiOf(lamZ, CURVES[cz]);
    const NcrY = (PI * PI * E_STEEL * p.Iy) / (LcrY * LcrY), NcrZ = (PI * PI * E_STEEL * IzB) / (LcrZ * LcrZ);
    const chiMin = Math.min(chiY, chiZ);
    const NbRd = (chiMin * p.A * fy) / GAMMA_M1;
    out.buckling = { lam1, LcrY: LcrY / 1000, LcrZ: LcrZ / 1000, lamY, lamZ, curveY: cy, curveZ: cz, chiY, chiZ, NcrY: NcrY / 1000, NcrZ: NcrZ / 1000, NbRd: NbRd / 1000, u: N / NbRd, slenderY: LcrY / p.iy, slenderZ: LcrZ / iz };
    if (LcrY / p.iy > 200 || LcrZ / iz > 200) out.notes.push("Snellezza λ > 200: oltre il limite raccomandato per le membrature principali (NTC §4.2.4.1.3.1).");
    // svergolamento per M_y (sezioni a I)
    let chiLT = 1, ltb = null;
    if (MyMax > 1e-9 && p.family === "I") {
        const big = Math.abs(My[0]) >= Math.abs(My[1]) ? My[0] : My[1], small = big === My[0] ? My[1] : My[0];
        const psi = Math.abs(big) > 1e-12 ? small / big : 1;
        ltb = ltbResistance(p, fy, cls, { L: (H * (Number(input.betaLT) || 1)) / 1000, C1: c1Linear(psi) });
        chiLT = ltb.chiMod;
    }
    out.ltb = ltb;
    // interazione (NTC 2018 §4.2.4.1.3.3, metodo A)
    const Meqy = mEq(My[0], My[1]) * 1e6, Meqz = mEq(Mz[0], Mz[1]) * 1e6;
    const t1 = N / ((chiMin * fy * p.A) / GAMMA_M1);
    const t2 = Meqy > 0 ? Meqy / ((chiLT * fy * Wy) / GAMMA_M1 * (1 - N / NcrY)) : 0;
    const t3 = Meqz > 0 ? Meqz / ((fy * Wz) / GAMMA_M1 * (1 - N / NcrZ)) : 0;
    const uInt = N >= NcrY || N >= NcrZ ? Infinity : t1 + t2 + t3;
    out.interaction = { Meqy: Meqy / 1e6, Meqz: Meqz / 1e6, t1, t2, t3, u: uInt, chiLT };
    out.u = Math.max(uSec, out.buckling.u, uInt);
    out.ok = out.u <= 1;
    return out;
}
