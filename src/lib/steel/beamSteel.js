// src/lib/steel/beamSteel.js
//
// Travi in acciaio nella Struttura: dall'analisi della trave (lib/structure/
// beamAnalysis.js) alle verifiche della sezione e della membratura:
//   - frecce elastiche (EI costante) con le combinazioni rare, δ_max e δ_2 (variabili);
//   - tratti fra i ritegni torsionali per lo svergolamento, con C1 dal diagramma;
//   - verifica completa di una sezione (classe, flessione, taglio, M-V, svergolamento).

import { E_STEEL, GAMMA_M0 } from "./steelData.js";
import { profileProps, profilesOf, steelSectionOf } from "./sections.js";
import { fykOf, classify, bendingResistance, shearResistance, mvResistance, ltbResistance, c1FromDiagram, DEFLECTION_LIMITS } from "./memberDesign.js";
import { Wx, valuesAt } from "../structure/beamAnalysis.js";

export const STEEL_BEAM_DEFAULTS = {
    ltb: { mode: "supports", s: 2, load: "top" },       // ritegni: agli appoggi | a passo s | continuo
    defl: { use: "floor", precamber: 0 },
};
export const ltbOf = (beam) => ({ ...STEEL_BEAM_DEFAULTS.ltb, ...(beam.ltb ?? {}) });
export const deflOf = (beam) => ({ ...STEEL_BEAM_DEFAULTS.defl, ...(beam.defl ?? {}) });

// campata con un estremo libero (mensola): luce di riferimento 2L
const isCantilever = (beam, j) => beam.nodes[j].type === "free" || beam.nodes[j + 1].type === "free";

/* ------------------------------ frecce ----------------------------- */
export function steelBeamDeflection(beam, an) {
    const p = steelSectionOf(beam.section);
    if (!p || !an?.ok) return null;
    const EI = E_STEEL * 1e3 * p.Iy * 1e-12;              // kN·m² (E in kN/m², I in m⁴)
    const toMm = (w) => (w / EI) * 1000;
    const rare = an.combos.filter((c) => c.state === "R");
    const lim = DEFLECTION_LIMITS.find((d) => d.id === deflOf(beam).use) ?? DEFLECTION_LIMITS[2];
    const pre = Number(deflOf(beam).precamber) || 0;
    const env = [];                                       // inviluppo lungo la trave (per il disegno)
    const spans = beam.spans.map((sp, j) => {
        const L = sp.L, n = 60;
        let best = { tot: 0, x: 0 }, bestVar = { v: 0, x: 0 }, up = 0;
        for (let i = 0; i <= n; i++) {
            const xl = (L * i) / n;
            const wG1 = Wx(an.ends.G1[j], xl), wG2 = Wx(an.ends.G2[j], xl);
            const wA = an.ends.A.map((row) => row.map((ends) => (ends ? Wx(ends[j], xl) : 0)));
            let tMax = -Infinity, tMin = Infinity, vMax = 0;
            for (const c of rare) {
                const wg = c.cG1 * wG1 + c.cG2 * wG2;
                const wk = beam.spans.map((_, k) => an.acts.reduce((t, a, ii) => t + c.coef[ii] * wA[ii][k], 0));
                const vP = wk.reduce((t, w) => t + Math.max(0, w), 0), vN = wk.reduce((t, w) => t + Math.min(0, w), 0);
                tMax = Math.max(tMax, wg + vP); tMin = Math.min(tMin, wg + vN); vMax = Math.max(vMax, vP);
            }
            const tot = toMm(tMax), v = toMm(vMax);
            env.push({ span: j, x: an.xs0[j] + xl, wMax: tot, wMin: toMm(tMin) });
            if (Math.abs(tot) > Math.abs(best.tot)) best = { tot, x: an.xs0[j] + xl };
            if (v > bestVar.v) bestVar = { v, x: an.xs0[j] + xl };
            up = Math.min(up, toMm(tMin));
        }
        const Lref = (isCantilever(beam, j) ? 2 : 1) * L * 1000;      // mm
        const dMax = best.tot - pre;
        const limMax = Lref / lim.max, limVar = lim.var ? Lref / lim.var : null;
        return {
            j, L, Lref, cantilever: isCantilever(beam, j), x: best.x, dTot: best.tot, dMax, d2: bestVar.v, x2: bestVar.x, up,
            limMax, limVar, okMax: Math.abs(dMax) <= limMax + 1e-9, okVar: limVar === null || bestVar.v <= limVar + 1e-9,
        };
    });
    return { EI, p, lim, pre, spans, env, ok: spans.every((s) => s.okMax && s.okVar) };
}

/* -------------------------- svergolamento -------------------------- */
// tratti fra i ritegni torsionali: appoggi (nodi vincolati) ed eventuali ritegni intermedi
export function ltbSegments(beam, an) {
    if (!an?.ok) return [];
    const L = ltbOf(beam);
    if (L.mode === "continuous") return [];
    const segs = [];
    beam.spans.forEach((sp, j) => {
        const x0 = an.xs0[j];
        const n = L.mode === "spacing" && L.s > 0 ? Math.max(1, Math.ceil(sp.L / L.s - 1e-9)) : 1;
        for (let i = 0; i < n; i++) segs.push({ span: j, a: x0 + (sp.L * i) / n, b: x0 + (sp.L * (i + 1)) / n, cantilever: isCantilever(beam, j) });
    });
    return segs.map((s, k) => {
        // |M| dell'inviluppo SLU nel tratto: massimo e valori a 1/4, 1/2, 3/4
        const absM = (x) => { const v = valuesAt(an, x); return v ? Math.max(Math.abs(v.MmaxU), Math.abs(v.MminU)) : 0; };
        let Mmax = 0, xm = s.a;
        for (let i = 0; i <= 40; i++) { const x = s.a + ((s.b - s.a) * i) / 40; const m = absM(x); if (m > Mmax) { Mmax = m; xm = x; } }
        const q = (t) => absM(s.a + (s.b - s.a) * t);
        const C1 = c1FromDiagram({ Mmax, MA: q(0.25), MB: q(0.5), MC: q(0.75) });
        return { ...s, id: k, Lseg: s.b - s.a, Mmax, xm, C1 };
    });
}
export const segmentAt = (segs, x) => segs.find((s) => x >= s.a - 1e-9 && x <= s.b + 1e-9) ?? null;

/* --------------------- verifica di una sezione --------------------- */
// v: { Mpos, Mneg, V } della sezione (kNm, kN)
export function steelSectionCheck(beam, an, x, v) {
    const p = steelSectionOf(beam.section);
    if (!p) return null;
    const fy = fykOf(beam.section.grade, p.tmax);
    const C = classify(p, fy, 0);
    const out = { p, fy, C, x };
    if (C.cls === 4) return { ...out, class4: true, ok: false, util: Infinity };
    const MEd = Math.max(Math.abs(v.Mpos), Math.abs(v.Mneg));
    const B = bendingResistance(p, fy, C.cls);
    const S = shearResistance(p, fy);
    const MV = mvResistance(p, fy, C.cls, Math.abs(v.V), S.VRd);
    // svergolamento del tratto che contiene la sezione
    const L = ltbOf(beam);
    const segs = ltbSegments(beam, an);
    const seg = segmentAt(segs, x);
    let ltb = null;
    if (seg) {
        const top = L.load === "top";
        ltb = ltbResistance(p, fy, C.cls, { L: seg.Lseg, C1: seg.C1, C2: top ? 0.45 : 0, zg: top ? p.h / 2 : 0 });
        ltb.seg = seg;
        ltb.u = ltb.MbRd > 0 ? seg.Mmax / ltb.MbRd : Infinity;
    }
    const uM = MEd / B.McRd, uV = Math.abs(v.V) / S.VRd, uMV = MV.active ? MEd / MV.MVRd : 0;
    const util = Math.max(uM, uV, uMV, ltb?.applicable ? ltb.u : 0);
    return { ...out, MEd, VEd: Math.abs(v.V), B, S, MV, ltb, segs, uM, uV, uMV, util, ok: util <= 1 };
}

/* ------------------------ verifica di tutta la trave ---------------- */
// utilizzi massimi lungo la trave: flessione, taglio, M-V, svergolamento, frecce
export function beamCheckAll(beam, an) {
    const p = steelSectionOf(beam.section);
    if (!p || !an?.ok) return null;
    const fy = fykOf(beam.section.grade, p.tmax);
    const C = classify(p, fy, 0);
    if (C.cls === 4) return { p, fy, cls: 4, util: Infinity, ok: false };
    const B = bendingResistance(p, fy, C.cls);
    const S = shearResistance(p, fy);
    let MEd = 0, VEd = 0, uMV = 0;
    for (const q of an.pts) {
        const M = Math.max(Math.abs(q.MmaxU), Math.abs(q.MminU)), V = Math.max(Math.abs(q.VmaxU), Math.abs(q.VminU));
        MEd = Math.max(MEd, M); VEd = Math.max(VEd, V);
        const mv = mvResistance(p, fy, C.cls, V, S.VRd);
        if (mv.active) uMV = Math.max(uMV, M / mv.MVRd);
    }
    const L = ltbOf(beam);
    const uLT = ltbSegments(beam, an).reduce((m, s) => {
        const top = L.load === "top";
        const r = ltbResistance(p, fy, C.cls, { L: s.Lseg, C1: s.C1, C2: top ? 0.45 : 0, zg: top ? p.h / 2 : 0 });
        return r.applicable ? Math.max(m, s.Mmax / r.MbRd) : m;
    }, 0);
    const D = steelBeamDeflection(beam, an);
    const uDefl = D ? Math.max(...D.spans.map((s) => Math.max(Math.abs(s.dMax) / s.limMax, s.limVar ? s.d2 / s.limVar : 0))) : 0;
    const uM = MEd / B.McRd, uV = VEd / S.VRd;
    const util = Math.max(uM, uV, uMV, uLT, uDefl);
    return { p, fy, cls: C.cls, MEd, VEd, McRd: B.McRd, VRd: S.VRd, uM, uV, uMV, uLT, uDefl, util, ok: util <= 1, slender: S.slender };
}

// progetto del profilo: per ogni profilo della serie (dal più leggero) analisi della
// trave con il suo peso proprio e verifica completa; il primo che verifica è il progetto.
// pre-dimensionamento: W_pl,req = M_Ed γM0/f_yk, A_v,req = √3 V_Ed γM0/f_yk,
// I_req ≈ I_y·max(δ/δ_lim) col profilo attuale (le frecce vanno come 1/I)
export function designBeamProfile(beam, an, series, analyze) {
    const cur = beamCheckAll(beam, an);
    const p0 = steelSectionOf(beam.section);
    const req = cur ? {
        MEd: cur.MEd, VEd: cur.VEd,
        Wreq: (cur.MEd * 1e6 * GAMMA_M0) / cur.fy, Avreq: (Math.sqrt(3) * cur.VEd * 1e3 * GAMMA_M0) / cur.fy,
        Ireq: p0 ? p0.Iy * cur.uDefl : 0, uDefl: cur.uDefl,
    } : null;
    const names = profilesOf(series).map((n) => profileProps(n)).sort((a, b) => a.mass - b.mass);
    const rows = [];
    let best = null, after = 0;
    for (const p of names) {
        // scarto rapido: molto sotto il modulo o l'inerzia necessari (senza rifare l'analisi)
        if (req && (p.Wply < 0.85 * req.Wreq || p.Iy < 0.85 * req.Ireq)) { rows.push({ p, skipped: true }); continue; }
        const b2 = { ...beam, section: { ...beam.section, profile: p.id, useCustom: false } };
        const r = beamCheckAll(b2, analyze(b2));
        rows.push({ p, ...r });
        if (r?.ok && !best) best = p.id;
        if (best && ++after > 4) break;
    }
    return { req, rows, best, fy: cur?.fy };
}

// progetto del profilo di un pilastro: il più leggero della serie che verifica
export function designColumnProfile(col, series, check) {
    const rows = [];
    let best = null, after = 0;
    for (const p of profilesOf(series).map((n) => profileProps(n)).sort((a, b) => a.mass - b.mass)) {
        const r = check(p);
        rows.push({ p, r });
        if (r.ok && !best) best = p.id;
        if (best && ++after > 4) break;
    }
    return { rows, best };
}
