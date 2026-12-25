// src/components/concrete/ConcreteStructure.jsx
//
// Parti della Struttura proprie del calcestruzzo armato: dati della sezione e
// traslazione del momento nel pannello della trave, fessurazione, deformabilità,
// cascata della sezione (progetto → flessione → taglio → fessurazione → frecce),
// pagina del pilastro.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { sub } from "../Sym";
import Tex from "../Tex";
import { CONCRETE_CLASSES, STEEL_GRADES } from "../../lib/concrete/sectionDesign";
import { DEFL_DEFAULT, beamDeflection } from "../../lib/concrete/deflection";
import { valuesAt } from "../../lib/structure/beamAnalysis";
import { verifySection } from "../../lib/concrete/verifySection";
import { crackCheck } from "../../lib/concrete/crackCheck";
import { C_CUR, C_NEG, C_POS, C_SEC, C_SLE, ML, MR, W, fmt, num, pickX, sectionValues, useX } from "../structure/shared";
import { Card, CursorMark, Legend, NumField, SelField, Status, TextField } from "../structure/ui";
import SectionDesignTool from "./SectionDesignTool";
import VerifySectionTool from "./VerifySectionTool";
import VerifyShearTool from "./VerifyShearTool";
import VerifyCrackTool from "./VerifyCrackTool";

// pagina del pilastro: dati e sezione (progetto e verifica a pressoflessione: prossimo passo)
export function ConcretePillarPage({ col, floors, floorId, onUpdate }) {
    const set = (k) => (v) => onUpdate({ [k]: v });
    const b = num(col.b), h = num(col.h), c = num(col.c ?? 40);
    const S = 150 / Math.max(b, h, 1), W2 = 300, H2 = 260, x0 = W2 / 2 - (b * S) / 2, y0 = H2 / 2 - (h * S) / 2 - 10;
    return (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="Pilastro">
                <div className="grid grid-cols-2 gap-3">
                    <TextField label="Nome" value={col.name} onChange={set("name")} />
                    <SelField label="Piano" value={floorId} onChange={set("floorId")} options={floors.map((f) => ({ value: f.id, label: f.name }))} />
                    <NumField label="Base b" unit="mm" value={col.b} onChange={set("b")} />
                    <NumField label="Altezza h" unit="mm" value={col.h} onChange={set("h")} />
                    <NumField label="Altezza di interpiano H" unit="m" value={col.H} onChange={set("H")} />
                    <NumField label="Copriferro (asse barre)" unit="mm" value={col.c ?? 40} onChange={set("c")} />
                    <SelField label="Calcestruzzo" value={col.fck ?? 25} onChange={(v) => onUpdate({ fck: num(v) })} options={CONCRETE_CLASSES.map((k) => ({ value: k.fck, label: k.id }))} />
                    <SelField label="Acciaio" value={col.fyk ?? 450} onChange={(v) => onUpdate({ fyk: num(v) })} options={STEEL_GRADES.filter((g, i, a) => a.findIndex((t) => t.fyk === g.fyk) === i).map((g) => ({ value: g.fyk, label: g.id }))} />
                </div>
            </Card>
            <Card title="Sezione">
                <svg viewBox={`0 0 ${W2} ${H2}`} width="100%" className="mx-auto max-w-[360px]" role="img" aria-label={`Sezione del pilastro ${col.name}`}>
                    <rect x={x0} y={y0} width={b * S} height={h * S} fill="#f1f5f9" stroke="#334155" strokeWidth="1.6" />
                    <rect x={x0 + c * S} y={y0 + c * S} width={Math.max(0, (b - 2 * c) * S)} height={Math.max(0, (h - 2 * c) * S)} fill="none" stroke="#94a3b8" strokeDasharray="4 3" />
                    {[[x0 + c * S, y0 + c * S], [x0 + (b - c) * S, y0 + c * S], [x0 + c * S, y0 + (h - c) * S], [x0 + (b - c) * S, y0 + (h - c) * S]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4" fill="#0f172a" />)}
                    <line x1={x0} x2={x0 + b * S} y1={y0 + h * S + 18} y2={y0 + h * S + 18} stroke="#64748b" />
                    <text x={W2 / 2} y={y0 + h * S + 32} fontSize="12" textAnchor="middle" fill="#334155" fontWeight="600">b = {fmt(b, 0)} mm</text>
                    <line x1={x0 + b * S + 18} x2={x0 + b * S + 18} y1={y0} y2={y0 + h * S} stroke="#64748b" />
                    <text x={x0 + b * S + 26} y={y0 + (h * S) / 2} fontSize="12" fill="#334155" fontWeight="600" transform={`rotate(90 ${x0 + b * S + 26} ${y0 + (h * S) / 2})`} textAnchor="middle">h = {fmt(h, 0)} mm</text>
                </svg>
                <p className="mt-2 text-center text-[11px] text-slate-400">Barre d'angolo indicative; l'armatura verrà dal progetto.</p>
            </Card>
            <div className="lg:col-span-2">
                <Card title="Progetto e verifica">
                    <p className="text-sm text-slate-600">Il progetto e la verifica a pressoflessione del pilastro (con il dominio M-N per campi della Verifica sezione) e i carichi dalle reazioni delle travi del piano superiore sono il prossimo passo.</p>
                </Card>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// FESSURAZIONE: momento SLE lungo la trave, momento di prima fessurazione,
// zone fessurate e w_k nelle sezioni già progettate
// ---------------------------------------------------------------------------
const CRACK_COMBOS = [
    { id: "Q", label: "Quasi permanente", long: true },
    { id: "F", label: "Frequente", long: false },
    { id: "R", label: "Rara", long: false },
];
const C_CR = "#64748b", C_CRZONE = "#f97316";

function CrackCard({ beam, an, onPick, onSelect = null, onOpen, cursor = null, bar = null, showSections = true }) {
    const [combo, setCombo] = useState("Q");
    const [wLim, setWLim] = useState(0.3);
    const { b, h, c, fck } = beam.section;
    const fctm = 0.3 * fck ** (2 / 3);                         // fck ≤ 50
    const Mcr = ((fctm / 1.2) * b * h * h) / 6 / 1e6;          // σ_t = f_ctm/1,2 sulla sezione interamente reagente [kNm]
    const cb = CRACK_COMBOS.find((q) => q.id === combo);
    // w_k nelle sezioni con armatura adottata (dalla cascata)
    const marks = beam.sections.map((sec) => {
        const v = valuesAt(an, sec.x);
        if (!v) return null;
        const mx = v[`Mmax${combo}`], mn = v[`Mmin${combo}`];
        const M = Math.abs(mn) > Math.abs(mx) ? mn : mx;
        if (Math.abs(M) <= Mcr) return { sec, M, state: "uncracked" };
        const ad = sec.adopted?.[M >= 0 ? "pos" : "neg"] ?? sec.adopted?.pos ?? sec.adopted?.neg;
        if (!ad) return { sec, M, state: "todo" };
        const bot = ad.tensionTop ? ad.AC : ad.AT, top = ad.tensionTop ? ad.AT : ad.AC;
        const r = crackCheck({ b, h: ad.h ?? h, c, cPrime: c, As: M >= 0 ? bot : top, AsPrime: M >= 0 ? top : bot, phi: ad.phiT, MSer: Math.abs(M), fck, longTerm: cb.long, wLim });
        return r.ok ? { sec, M, state: r.verified ? "ok" : "ko", wk: r.wk } : { sec, M, state: "todo" };
    }).filter(Boolean);
    return (
        <Card title="Fessurazione (SLE) – momento e zone fessurate [kNm]" right={
            <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                    {CRACK_COMBOS.map((q) => (
                        <button key={q.id} type="button" onClick={() => setCombo(q.id)}
                            className={`rounded-md px-2 py-1 text-[11px] font-semibold ${combo === q.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{q.label}</button>
                    ))}
                </div>
                <select value={wLim} onChange={(e) => setWLim(num(e.target.value))} aria-label="Ampiezza limite delle fessure"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600">
                    {[0.2, 0.3, 0.4].map((w) => <option key={w} value={w}>w_lim = {fmt(w, 1)} mm</option>)}
                </select>
            </div>}>
            <CrackSVG an={an} combo={combo} Mcr={Mcr} marks={showSections ? marks : []} onPick={onPick} onSelect={onSelect} onOpen={onOpen} cursor={cursor} />
            <Legend items={[[C_SLE, `M ${cb.label.toLowerCase()} (max / min)`], [C_CR, `±M_cr = ${fmt(Mcr, 1)} kNm (f_ctm/1,2 su b·h²/6)`, true], [C_CRZONE, "zona fessurata (|M| > M_cr)"]]} />
            {bar}
            {/* <p className="mt-2 text-[11px] leading-4 text-slate-500">
                {sub("Nelle sezioni progettate (cascata) w_k è calcolato con l'armatura adottata e la combinazione scelta (quasi permanente: carichi di lunga durata, k_t = 0,4); nelle sezioni non ancora progettate e fessurate compare «da progettare».")}
            </p> */}
        </Card>
    );
}

function CrackSVG({ an, combo, Mcr, marks, onPick, onSelect = null, onOpen, cursor = null }) {
    const ref = useRef(null);
    const [hov, setHov] = useState(null);
    const [hovPt, setHovPt] = useState(null);           // estremo di zona fessurata sotto il mouse
    const L = an.Ltot, X = useX(L), H = 230, top = 22, bot = H - 30;
    const kMax = `Mmax${combo}`, kMin = `Mmin${combo}`;
    const all = an.pts.flatMap((p) => [p[kMax], p[kMin]]);
    const hi = Math.max(Mcr * 1.15, ...all), lo = Math.min(-Mcr * 1.15, ...all);
    const k = (bot - top) / (hi - lo || 1);
    const Y = (v) => top + (v - lo) * k;                       // M positivo verso il basso
    const y0 = Y(0);
    const path = (key) => an.pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p[key]).toFixed(1)}`).join(" ");
    // zone fessurate: tratti dove la curva supera ±M_cr, riempiti fino alla retta di M_cr
    const zones = [];
    // estremi di ogni zona: dove |M| = M_cr, interpolando fra i due punti a cavallo
    const cross = (a, b, key, sgn) => {
        const va = sgn * a[key], vb = sgn * b[key];
        const t = vb !== va ? (Mcr - va) / (vb - va) : 0;
        return a.x + Math.min(1, Math.max(0, t)) * (b.x - a.x);
    };
    const collect = (key, sgn) => {
        let run = [], xa = null;
        const flush = (xb = null) => {
            // basta un solo punto oltre M_cr: gli estremi interpolati danno la larghezza reale
            // (es. picco sull'appoggio che supera M_cr di poco: un punto per campata)
            if (run.length) {
                const za = xa ?? run[0].x, zb = xb ?? run[run.length - 1].x;
                if (zb - za > 1e-9) zones.push({ run, sgn, xa: za, xb: zb });
            }
            run = []; xa = null;
        };
        an.pts.forEach((p, i) => {
            const m = p[key];
            const prev = i > 0 && an.pts[i - 1].span === p.span ? an.pts[i - 1] : null;
            if (sgn * m > Mcr) {
                if (!run.length) xa = prev ? cross(prev, p, key, sgn) : p.x;
                run.push(p);
            } else if (run.length) flush(prev ? cross(prev, p, key, sgn) : null);
            if (i < an.pts.length - 1 && an.pts[i + 1].span !== p.span) flush();
        });
        flush();
    };
    collect(kMax, 1); collect(kMin, -1);
    // barre arancioni: zone contigue (a cavallo di un appoggio) unite in una sola barra
    const bars = [];
    [1, -1].forEach((sgn) => {
        zones.filter((z) => z.sgn === sgn).sort((a, b) => a.xa - b.xa).forEach((z) => {
            const last = bars[bars.length - 1];
            if (last && last.sgn === sgn && Math.abs(z.xa - last.xb) < 1e-6) last.xb = z.xb;
            else bars.push({ sgn, xa: z.xa, xb: z.xb });
        });
    });
    const key = (sgn) => (sgn > 0 ? kMax : kMin);
    const move = (e) => { const p = pickX(e, ref.current, L); if (p.x < 0 || p.x > L) { setHov(null); return; } setHov({ x: p.x, v: valuesAt(an, p.x) }); };
    const click = (e) => { const p = pickX(e, ref.current, L); if (p.x >= -0.02 && p.x <= L + 0.02) onPick(p.x); };
    return (
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Diagramma per la fessurazione"
            onMouseMove={move} onMouseLeave={() => setHov(null)} onClick={click} style={{ cursor: "crosshair" }}>
            {[0, ...an.xs0.slice(1), L].map((x, i) => <line key={i} x1={X(x)} x2={X(x)} y1={top - 8} y2={bot + 8} stroke="#e2e8f0" />)}
            {/* zone fessurate */}
            {zones.map((z, i) => {
                const yc = Y(z.sgn * Mcr), kk = key(z.sgn);
                const d = `M${X(z.xa).toFixed(1)},${yc} ${z.run.map((p) => `L${X(p.x).toFixed(1)},${Y(p[kk]).toFixed(1)}`).join(" ")} L${X(z.xb).toFixed(1)},${yc} Z`;
                return <path key={i} d={d} fill={C_CRZONE} fillOpacity="0.22" />;
            })}
            {bars.map((z, i) => {
                const y = z.sgn > 0 ? bot + 6 : top - 6, x1 = X(z.xa), x2 = X(z.xb);
                // posizione degli estremi: punto sulla barra ed etichetta all'esterno (all'interno se vicina al bordo)
                return (
                    <g key={`b${i}`}>
                        <line x1={x1} x2={x2} y1={y} y2={y} stroke={C_CRZONE} strokeWidth="3" strokeLinecap="round" />
                        {[[x1, z.xa, true], [x2, z.xb, false]].map(([xp, xv, left]) => {
                            const id = `${i}${left ? "a" : "b"}`, on = hovPt?.id === id;
                            return (
                                // la posizione compare in un box passando il mouse sul punto (il clic non aggiunge sezioni)
                                <g key={id} style={{ cursor: "default" }} onMouseEnter={() => setHovPt({ id, xp, y, xv, sgn: z.sgn })} onMouseLeave={() => setHovPt(null)} onClick={(e) => e.stopPropagation()}>
                                    <circle cx={xp} cy={y} r="10" fill="transparent" />
                                    <circle className={`svg-dot ${on ? "is-on" : ""}`} cx={xp} cy={y} r="4" fill={on ? C_CRZONE : "#fff"} stroke={C_CRZONE} strokeWidth="2" />
                                </g>
                            );
                        })}
                    </g>
                );
            })}
            <line x1={X(0)} x2={X(L)} y1={y0} y2={y0} stroke="#334155" strokeWidth="1.2" />
            {[Mcr, -Mcr].map((m) => <line key={m} x1={X(0)} x2={X(L)} y1={Y(m)} y2={Y(m)} stroke={C_CR} strokeWidth="1" strokeDasharray="6 4" />)}
            {/* ±M_cr: simbolo a sinistra, valore [kNm] a destra del grafico */}
            {[[Mcr, "+"], [-Mcr, "−"]].map(([m, sg]) => (
                <g key={sg}>
                    <text x={X(0) - 4} y={Y(m) + 3} fontSize="9.5" textAnchor="end" fill={C_CR}>{`${sg}M`}<tspan baselineShift="-0.12em" fontSize="70%">cr</tspan></text>
                    <text x={X(L) + 4} y={Y(m) + 3} fontSize="9.5" textAnchor="start" fill={C_CR} fontWeight="bold">{sg}{fmt(Mcr, 1)}</text>
                </g>
            ))}
            <path d={path(kMax)} fill="none" stroke={C_SLE} strokeWidth="1.8" />
            <path d={path(kMin)} fill="none" stroke={C_SLE} strokeWidth="1.8" strokeDasharray="5 3" />
            {/* sezioni con w_k */}
            {marks.map(({ sec, M, state, wk }) => {
                const xs = X(sec.x), col = state === "ok" ? "#059669" : state === "ko" ? "#dc2626" : "#94a3b8";
                const txt = state === "uncracked" ? "non fessurata" : state === "todo" ? "da progettare"
                    : <>w<tspan baselineShift="-0.12em" fontSize="70%">k</tspan> = {fmt(wk, 3)} mm</>;
                const below = M < 0;                            // etichetta verso l'asse, lontana dalle barre delle zone
                return (
                    <g key={sec.id} onClick={(e) => { e.stopPropagation(); onSelect?.(sec.id); }} onDoubleClick={(e) => { e.stopPropagation(); onOpen(sec.id); }} style={{ cursor: "pointer" }}>
                        <line x1={xs} x2={xs} y1={top - 10} y2={bot + 10} stroke={C_SEC} strokeWidth="1.1" strokeDasharray="3 2" />
                        <circle cx={xs} cy={Y(M)} r="4" fill={col} stroke="#fff" strokeWidth="1.5" />
                        <text x={xs} y={top - 12} fontSize="9" textAnchor="middle" fill={C_SEC} fontWeight="bold">{sec.label.length > 6 ? sec.label.slice(0, 6) : sec.label}</text>
                        <text x={xs + 6} y={below ? Y(M) + 14 : Y(M) - 8} fontSize="9.5" fill={col} fontWeight="bold" stroke="#fff" strokeWidth="3" paintOrder="stroke">{txt}</text>
                        <rect x={xs - 6} y={top - 12} width="12" height={bot - top + 24} fill="transparent" />
                    </g>
                );
            })}
            {cursor && <CursorMark X={X} {...cursor} y1={top - 6} y2={bot + 10} />}
            {hovPt && (() => {
                // box piccolo come quello della posizione nei diagrammi, verso l'interno del grafico
                const val = `${fmt(hovPt.xv, 3)} m`, w = (val.length + 4) * 5.8 + 14, h = 19;
                const bx = Math.min(W - MR - w, Math.max(ML, hovPt.xp - w / 2));
                const below = hovPt.sgn < 0;                 // barra in alto: box sotto; barra in basso: box sopra
                const by = below ? hovPt.y + 10 : hovPt.y - 10 - h;
                return (
                    <g key={hovPt.id} className="svg-pop" style={{ transformOrigin: below ? "center top" : "center bottom" }} pointerEvents="none">
                        <rect x={bx} y={by} width={w} height={h} rx="6" fill="#fff" fillOpacity="0.97" stroke="#cbd5e1" />
                        <text x={bx + w / 2} y={by + 13} fontSize="10" textAnchor="middle">
                            <tspan fill="#64748b">x = </tspan><tspan fill="#c2410c" fontWeight="bold">{val}</tspan>
                        </text>
                    </g>
                );
            })()}
            {hov && hov.v && !hovPt && (() => {
                const xs = X(hov.x), right = xs > W - 190, bx = right ? xs - 150 : xs + 10;
                const rows = [["x", `${fmt(hov.x, 2)} m`, "#334155"], ["M max", fmt(hov.v[kMax], 1), C_SLE], ["M min", fmt(hov.v[kMin], 1), C_SLE]];
                return (
                    <g pointerEvents="none">
                        <line x1={xs} x2={xs} y1={top - 6} y2={bot + 6} stroke="#64748b" strokeWidth="0.8" />
                        <rect x={bx} y={top} width="140" height={rows.length * 14 + 8} rx="6" fill="#fff" fillOpacity="0.95" stroke="#cbd5e1" />
                        {rows.map(([a, b2, c2], i) => <g key={a}><text x={bx + 8} y={top + 15 + i * 14} fontSize="10" fill="#64748b">{a}</text><text x={bx + 132} y={top + 15 + i * 14} fontSize="10" textAnchor="end" fill={c2} fontWeight="600">{b2}</text></g>)}
                    </g>
                );
            })()}
        </svg>
    );
}

// ---------------------------------------------------------------------------
// DEFORMABILITÀ (SLE): frecce per integrazione delle curvature (lib/concrete/deflection)
// ---------------------------------------------------------------------------
const C_DEF = "#0891b2", C_DINC = "#a855f7", C_DLIM = "#dc2626";

// armatura per le frecce: dalla cascata (sezioni progettate) o inserita a mano.
// pos[j]: tesa inferiore della campata j (+ compressa superiore); neg[i]: tesa
// superiore sull'appoggio i (+ compressa inferiore)
function deflReinf(beam, an) {
    const o = beam.defl ?? {};
    const near = (x, x0, tol) => Math.abs(x - x0) <= tol;
    const pos = beam.spans.map((sp, j) => {
        const x0 = an.xs0[j], x1 = x0 + sp.L;
        const cands = beam.sections.filter((s) => s.x > x0 + 1e-6 && s.x < x1 - 1e-6 && s.adopted?.pos)
            .map((s) => ({ s, M: valuesAt(an, s.x)?.MmaxU ?? 0 })).sort((a, b) => b.M - a.M);
        const ad = cands[0]?.s.adopted.pos;
        const auto = ad ? { As: ad.tensionTop ? ad.AC : ad.AT, As2: ad.tensionTop ? ad.AT : ad.AC } : null;
        const man = o.pos?.[j];
        return { auto, val: man !== undefined && man !== null && man !== "" ? { As: num(man), As2: auto?.As2 ?? 0 } : auto, manual: man !== undefined && man !== null && man !== "" };
    });
    const neg = beam.nodes.map((nd, i) => {
        const x0 = an.xs0[i] ?? an.Ltot;
        const Lmin = Math.min(beam.spans[i - 1]?.L ?? Infinity, beam.spans[i]?.L ?? Infinity);
        const s = beam.sections.find((q) => near(q.x, x0, 0.1 * Lmin) && q.adopted?.neg);
        const ad = s?.adopted.neg;
        const auto = ad ? { As: ad.tensionTop ? ad.AT : ad.AC, As2: ad.tensionTop ? ad.AC : ad.AT } : null;
        const man = o.neg?.[i];
        return { auto, val: man !== undefined && man !== null && man !== "" ? { As: num(man), As2: auto?.As2 ?? 0 } : auto, manual: man !== undefined && man !== null && man !== "" };
    });
    return { pos, neg, reinf: { pos: pos.map((r) => r.val), neg: neg.map((r) => r.val) } };
}

function useDeflection(beam, an) {
    const opts = { ...DEFL_DEFAULT, ...(beam.defl ?? {}) };
    const R = an.ok ? deflReinf(beam, an) : null;
    const res = R ? beamDeflection(beam, an, R.reinf, { phi: num(opts.phi), partitions: !!opts.partitions }) : { ok: false };
    return { opts, R, res };
}

function DeflectionCard({ beam, an, upd, focusX = null, onPick = null, onSelect = null, onOpen = null, cursor = null, bar = null, showSections = true }) {
    const { opts, R, res } = useDeflection(beam, an);
    // amplificazione della deformata disegnata (solo visualizzazione, non entra nei calcoli)
    const [amp, setAmp] = useState(60);
    if (!res.ok) return null;
    const setD = (patch) => upd((b) => ({ ...b, defl: { ...DEFL_DEFAULT, ...(b.defl ?? {}), ...patch } }));
    const setAs = (kind, i, v) => upd((b) => {
        const d = { ...DEFL_DEFAULT, ...(b.defl ?? {}) };
        return { ...b, defl: { ...d, [kind]: { ...(d[kind] ?? {}), [i]: v === "" ? undefined : v } } };
    });
    const cell = "px-2 py-1.5 text-right tabular-nums";
    const unit = (u) => <span className="font-normal text-slate-400">[{u}]</span>;
    const asInput = (kind, i, r) => (
        <input type="number" min="0" step="any" value={r.manual ? (beam.defl?.[kind]?.[i] ?? "") : ""} placeholder={r.auto ? fmt(r.auto.As, 0) : "–"}
            onChange={(e) => setAs(kind, i, e.target.value)} title={r.auto ? `Dalla cascata: ${fmt(r.auto.As, 0)} mm² (lascia vuoto per usarla)` : "Nessuna sezione progettata: inserisci l'armatura tesa"}
            aria-label={`${kind === "pos" ? "Armatura inferiore campata" : "Armatura superiore appoggio"} ${i + 1}`}
            className={`w-20 rounded-md border px-1.5 py-0.5 text-right text-xs tabular-nums outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100 ${r.manual ? "border-sky-300 bg-sky-50" : r.auto ? "border-slate-200" : "border-amber-300 bg-amber-50"}`} />
    );
    const status = (ok, missing) => (missing ? <span className="rounded bg-amber-50 px-1.5 text-[10px] font-semibold text-amber-700">armatura mancante</span>
        : ok ? <CheckCircle2 size={15} className="ml-auto text-emerald-600" /> : <XCircle size={15} className="ml-auto text-red-600" />);
    return (
        <Card title="Deformabilità (SLE) – frecce [mm]" subtitle={sub("Combinazione quasi permanente, lungo termine: integrazione delle curvature con ζ fra stato non fessurato e fessurato (NTC 2018 §4.1.2.2.2, EC2 §7.4.3).")} right={
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                <label className="inline-flex items-center gap-1" title="Coefficiente di viscosità φ(∞, t0)">
                    φ(∞,t₀)
                    <input type="number" step="0.1" min="0" value={opts.phi} onChange={(e) => setD({ phi: e.target.value })} aria-label="Coefficiente di viscosità"
                        className="w-14 rounded-md border border-slate-200 px-1.5 py-0.5 text-right text-xs tabular-nums outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100" />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5" title="Verifica anche l'incremento di freccia dopo la costruzione dei tramezzi (L/500)">
                    <input type="checkbox" checked={!!opts.partitions} onChange={(e) => setD({ partitions: e.target.checked })} className="accent-violet-600" /> Tramezzi fragili
                </label>
            </div>}>
            {/* deformata amplificata: lo slider cambia solo il disegno */}
            <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3 pb-1 pt-2">
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                    <span>Deformata della trave</span>
                    <input type="range" min="0" max="100" step="1" value={amp} onChange={(e) => setAmp(Number(e.target.value))} aria-label="Amplificazione della deformata"
                        className="h-1.5 min-w-[160px] flex-1 cursor-pointer accent-cyan-600" />
                </div>
                <DeformedBeamSVG beam={beam} an={an} res={res} amp={amp} />
                {/* amplificazione in basso a sinistra */}
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-1">
                    <span className="text-[11px] font-semibold tabular-nums text-slate-600">{amp === 0 ? "Indeformata" : `Amplificazione ×${fmt(deformedFactor(an, res, amp), 0)}`}</span>
                    <p className="text-[10px] text-slate-400">Solo per visualizzare la deformazione (f∞, combinazione quasi permanente): lo slider amplifica il disegno e non modifica i calcoli.</p>
                </div>
            </div>
            <DeflectionSVG beam={beam} an={an} res={res} focusX={focusX} onPick={onPick} onSelect={onSelect} onOpen={onOpen} cursor={cursor} showSections={showSections} />
            <Legend items={[[C_DEF, "freccia a lungo termine f∞ (q.p.)"], ...(opts.partitions ? [[C_DINC, "incremento f∞ − f₀(G₁)", true]] : []), [C_DLIM, "limite L/250", true]]} />
            {bar}
            <div className="scroll-thin-x mt-3 pb-1">
                <table className="w-full min-w-[980px] text-xs">
                    <thead>
                        <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                            <th className="px-2 py-1.5 text-left font-semibold">Campata</th>
                            <th className="px-2 py-1.5 text-left font-semibold">Schema</th>
                            <th className={cell} title="Armatura tesa inferiore di campata">{sub("A_s inf")} {unit("mm²")}</th>
                            <th className={cell} title="Armatura tesa superiore sugli appoggi">{sub("A_s sup sx / dx")} {unit("mm²")}</th>
                            <th className={cell}>λ = L/h</th>
                            <th className={cell}>{sub("λ_lim")}</th>
                            <th className={cell}>{sub("f_∞")} {unit("mm")}</th>
                            <th className={cell}>L/250</th>
                            {opts.partitions && <th className={cell}>{sub("Δf")} {unit("mm")}</th>}
                            {opts.partitions && <th className={cell}>L/500</th>}
                            <th className="px-2 py-1.5 text-right font-semibold">Esito</th>
                        </tr>
                    </thead>
                    <tbody>
                        {res.spans.map((s) => (
                            <tr key={s.j} className="border-b border-slate-100">
                                <td className="px-2 py-1.5 font-semibold text-slate-700">{s.j + 1} <span className="font-normal text-slate-400">· L = {fmt(s.L, 2)} m</span></td>
                                <td className="px-2 py-1.5 text-slate-600">{s.kind} <span className="text-slate-400">(K = {fmt(s.K, 1)})</span></td>
                                <td className={cell}>{s.cant ? <span className="text-slate-400">–</span> : asInput("pos", s.j, R.pos[s.j])}</td>
                                <td className={cell}>
                                    <span className="inline-flex gap-1">
                                        {beam.nodes[s.j].type !== "free" ? asInput("neg", s.j, R.neg[s.j]) : <span className="w-20 text-slate-400">–</span>}
                                        {beam.nodes[s.j + 1].type !== "free" ? asInput("neg", s.j + 1, R.neg[s.j + 1]) : <span className="w-20 text-slate-400">–</span>}
                                    </span>
                                </td>
                                <td className={cell}>{fmt(s.lam, 1)}</td>
                                <td className={cell}>
                                    {s.lamLim !== null ? <span className={s.simpleOk ? "text-emerald-700" : "text-slate-700"} title={s.simpleOk ? "Snellezza entro il limite: il calcolo della freccia si può omettere" : "Snellezza oltre il limite: serve il calcolo della freccia"}>{fmt(s.lamLim, 1)}{s.simpleOk ? " ✓" : ""}</span> : "–"}
                                </td>
                                <td className={`${cell} font-semibold text-slate-800`}>{fmt(Math.abs(s.f), 2)}<span className="block text-[10px] font-normal text-slate-400">L/{fmt((s.Leff * 1000) / Math.max(Math.abs(s.f), 1e-9), 0)}</span></td>
                                <td className={cell}>{fmt(s.fLim, 1)}</td>
                                {opts.partitions && <td className={`${cell} font-semibold text-slate-800`}>{fmt(Math.abs(s.fIncr), 2)}</td>}
                                {opts.partitions && <td className={cell}>{fmt(s.fIncrLim, 1)}</td>}
                                <td className="px-2 py-1.5"><span className="flex justify-end">{status(s.ok && (!opts.partitions || s.okIncr), s.missing)}</span></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="mt-2 text-[11px] leading-4 text-slate-500">
                {sub(`E_cm = ${fmt(res.Ecm, 0)} MPa, E_c,eff = E_cm/(1 + φ) = ${fmt(res.Eeff, 0)} MPa, α_e = ${fmt(res.alphaE, 1)}, f_ctm = ${fmt(res.fctm, 2)} MPa. `)}
                {sub("Armature: dalla cascata (sezione di campata con il massimo M⁺, sezioni sugli appoggi con M⁻) oppure inserite a mano (campo azzurro); campo giallo = nessuna sezione progettata. ")}
                {sub("Variabili ψ_2·Q disposti, per ogni campata, sulle campate che ne aumentano la freccia. Mensole: L = 2·luce. λ_lim con A_s,eff/A_s,calc = 1.")}
            </p>
        </Card>
    );
}

// deformata amplificata: a slider = 100 la freccia massima vale DEF_PX px nel disegno
const DEF_PX = 60;
const deflMax = (res) => Math.max(1e-9, ...res.spans.flatMap((s) => s.w.map(Math.abs)));
// fattore di amplificazione = spostamento disegnato / spostamento reale (nella scala delle lunghezze)
function deformedFactor(an, res, amp) {
    const pxPerM = (W - ML - MR) / (an.Ltot || 1);
    return ((amp / 100) * DEF_PX) / ((deflMax(res) / 1000) * pxPerM);
}
function DeformedBeamSVG({ beam, an, res, amp }) {
    const L = an.Ltot, X = useX(L), H = 180, y0 = 82;
    const pxPerM = (W - ML - MR) / (L || 1);
    const t = Math.min(24, Math.max(8, (beam.section.h / 1000) * pxPerM));   // spessore disegnato della trave
    const k = ((amp / 100) * DEF_PX) / deflMax(res);                           // px per mm di freccia
    // ogni campata con la sua disposizione dei variabili (quella della sua freccia massima)
    const pts = res.spans.flatMap((s) => s.xs.map((xl, i) => ({ x: an.xs0[s.j] + xl, w: s.w[i] })));
    const top = pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${(y0 - t / 2 + k * p.w).toFixed(1)}`).join(" ");
    const botR = [...pts].reverse().map((p) => `L${X(p.x).toFixed(1)},${(y0 + t / 2 + k * p.w).toFixed(1)}`).join(" ");
    const axis = pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${(y0 + k * p.w).toFixed(1)}`).join(" ");
    return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Deformata amplificata della trave">
            {/* trave indeformata */}
            <rect x={X(0)} y={y0 - t / 2} width={X(L) - X(0)} height={t} fill="none" stroke="#94a3b8" strokeWidth="1" strokeDasharray="5 4" />
            {/* trave deformata */}
            <path d={`${top} ${botR} Z`} fill={C_DEF} fillOpacity="0.18" stroke={C_DEF} strokeWidth="1.4" strokeLinejoin="round" />
            <path d={axis} fill="none" stroke={C_DEF} strokeWidth="0.8" strokeDasharray="2 3" />
            {beam.nodes.map((nd, i) => {
                const x = X(an.xs0[i] ?? L), yb = y0 + t / 2;
                if (nd.type === "free") return null;
                if (nd.type === "fixed") return <g key={i}><rect x={i === 0 ? x - 8 : x} y={y0 - t / 2 - 14} width="8" height={t + 28} fill="#cbd5e1" stroke="#334155" strokeWidth="1" /></g>;
                return <path key={i} d={`M${x},${yb} l-8,13 h16 Z`} fill="#fff" stroke="#334155" strokeWidth="1.2" />;
            })}
            {/* freccia massima di ogni campata */}
            {amp > 0 && res.spans.map((s) => {
                const xs = X(an.xs0[s.j] + s.xf), yv = y0 + k * s.f + (s.f >= 0 ? t / 2 + 14 : -t / 2 - 6);
                return (
                    <text key={s.j} x={xs} y={yv} fontSize="10" textAnchor="middle" fill={C_DEF} fontWeight="bold" stroke="#fff" strokeWidth="3" paintOrder="stroke">
                        {fmt(Math.abs(s.f), 1)} mm
                    </text>
                );
            })}
        </svg>
    );
}

function DeflectionSVG({ beam, an, res, focusX, onPick = null, onSelect = null, onOpen = null, cursor = null, showSections = true }) {
    const ref = useRef(null);
    // in basso lo spazio per le quote delle campate
    const L = an.Ltot, X = useX(L), H = 238, top = 26, bot = H - 54;
    // freccia nel punto x (curva della campata che lo contiene)
    const wAt = (x) => {
        const j = Math.max(0, an.xs0.findLastIndex((x0) => x >= x0 - 1e-9));
        const sp = res.spans[Math.min(j, res.spans.length - 1)];
        const i = Math.max(0, Math.min(sp.xs.length - 1, Math.round(((x - an.xs0[sp.j]) / sp.L) * (sp.xs.length - 1))));
        return sp.w[i];
    };
    const click = (e) => { if (!onPick) return; const p = pickX(e, ref.current, L); if (p.x >= -0.02 && p.x <= L + 0.02) onPick(p.x); };
    const part = !!res.partitions;
    const vals = res.spans.flatMap((s) => [...s.w, s.fLim, ...(part ? s.dw : [])]);
    // limite dal lato della freccia (verso il basso o, per le mensole, anche verso l'alto)
    const lim = (s) => (s.f >= 0 ? s.fLim : -s.fLim);
    const hi = Math.max(1e-6, ...vals), lo = Math.min(0, ...res.spans.flatMap((s) => [...s.w, lim(s)]));
    const k = (bot - top) / (hi - lo || 1), Y = (v) => top + (v - lo) * k, y0 = Y(0);
    const xAt = (s, i) => X(an.xs0[s.j] + s.xs[i]);
    return (
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Frecce della trave" onClick={click} style={onPick ? { cursor: "crosshair" } : undefined}>
            {[0, ...an.xs0.slice(1), L].map((x, i) => <line key={i} x1={X(x)} x2={X(x)} y1={top - 10} y2={bot + 6} stroke="#e2e8f0" />)}
            <line x1={X(0)} x2={X(L)} y1={y0} y2={y0} stroke="#334155" strokeWidth="1.4" />
            {beam.nodes.map((nd, i) => nd.type !== "free" && (
                <path key={i} d={`M${X(an.xs0[i] ?? L)},${y0} l-6,10 h12 Z`} fill={nd.type === "fixed" ? "#334155" : "#fff"} stroke="#334155" strokeWidth="1" />
            ))}
            {res.spans.map((s) => {
                const x0 = X(an.xs0[s.j]), x1 = X(an.xs0[s.j] + s.L);
                const d = s.w.map((v, i) => `${i ? "L" : "M"}${xAt(s, i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
                const dInc = part ? s.dw.map((v, i) => `${i ? "L" : "M"}${xAt(s, i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ") : null;
                const xm = X(an.xs0[s.j] + s.xf), ym = Y(s.f);
                const col = s.missing ? "#d97706" : s.ok ? "#059669" : "#dc2626";
                return (
                    <g key={s.j}>
                        <line x1={x0} x2={x1} y1={Y(lim(s))} y2={Y(lim(s))} stroke={C_DLIM} strokeWidth="1" strokeDasharray="6 4" />
                        <text x={x1 - 4} y={Y(lim(s)) + (s.f >= 0 ? -4 : 11)} fontSize="9" textAnchor="end" fill={C_DLIM}>{s.f >= 0 ? "" : "−"}{s.cant ? "2L" : "L"}/250 = {fmt(s.fLim, 1)} mm</text>
                        <path d={`${d} L${x1},${y0} L${x0},${y0} Z`} fill={C_DEF} fillOpacity="0.08" />
                        <path d={d} fill="none" stroke={C_DEF} strokeWidth="2" />
                        {dInc && <path d={dInc} fill="none" stroke={C_DINC} strokeWidth="1.4" strokeDasharray="5 3" />}
                        <circle cx={xm} cy={ym} r="4" fill={col} stroke="#fff" strokeWidth="1.5" />
                        <text x={xm > W - 170 ? xm - 6 : xm < 170 ? xm + 6 : xm} y={s.f >= 0 ? ym + 16 : ym - 8} fontSize="10" textAnchor={xm > W - 170 ? "end" : xm < 170 ? "start" : "middle"} fill={col} fontWeight="bold" stroke="#fff" strokeWidth="3" paintOrder="stroke">
                            {fmt(Math.abs(s.f), 2)} mm
                        </text>
                    </g>
                );
            })}
            {/* quote delle campate (come nello schema statico) */}
            {beam.spans.map((sp, j) => {
                const x0 = X(an.xs0[j]), x1 = X(an.xs0[j] + sp.L);
                return (
                    <g key={`q${j}`}>
                        <line x1={x0} x2={x1} y1={H - 18} y2={H - 18} stroke="#94a3b8" strokeWidth="0.8" />
                        <line x1={x0} x2={x0} y1={H - 23} y2={H - 13} stroke="#94a3b8" strokeWidth="0.8" />
                        <line x1={x1} x2={x1} y1={H - 23} y2={H - 13} stroke="#94a3b8" strokeWidth="0.8" />
                        <text x={(x0 + x1) / 2} y={H - 22} fontSize="10.5" textAnchor="middle" fill="#334155" fontWeight="600">L = {fmt(num(sp.L), 2)} m</text>
                    </g>
                );
            })}
            {focusX !== null && <line x1={X(focusX)} x2={X(focusX)} y1={top - 12} y2={bot + 8} stroke={C_SEC} strokeWidth="1.1" strokeDasharray="3 2" />}
            {/* sezioni (clic: apre la sezione sulla verifica di deformabilità) */}
            {onOpen && showSections && beam.sections.map((q) => (
                <g key={q.id} onClick={(e) => { e.stopPropagation(); onSelect?.(q.id); }} onDoubleClick={(e) => { e.stopPropagation(); onOpen(q.id); }} style={{ cursor: "pointer" }}>
                    <line x1={X(q.x)} x2={X(q.x)} y1={top - 10} y2={bot + 8} stroke={C_SEC} strokeWidth="1.1" strokeDasharray="3 2" />
                    <rect x={X(q.x) - 6} y={top - 12} width="12" height={bot - top + 22} fill="transparent" />
                    <text x={X(q.x)} y={top - 12} fontSize="9" textAnchor="middle" fill={C_SEC} fontWeight="bold">{q.label.length > 6 ? q.label.slice(0, 6) : q.label}</text>
                </g>
            ))}
            {cursor && (() => {
                const w = wAt(cursor.x), xs = X(cursor.x), right = xs > W - 150;
                return (
                    <>
                        <CursorMark X={X} {...cursor} y1={top - 4} y2={bot + 8} />
                        <circle cx={xs} cy={Y(w)} r="3.5" fill={C_CUR} stroke="#fff" strokeWidth="1.2" pointerEvents="none" />
                        <text x={xs + (right ? -8 : 8)} y={Y(w) + (w >= 0 ? -7 : 14)} fontSize="10" textAnchor={right ? "end" : "start"} fill="#0369a1" fontWeight="bold" stroke="#fff" strokeWidth="3" paintOrder="stroke" pointerEvents="none">
                            w = {fmt(Math.abs(w), 2)} mm
                        </text>
                    </>
                );
            })()}
        </svg>
    );
}

// passo 5 della cascata: la freccia della campata che contiene la sezione e le
// grandezze della sezione (rigidezze, M_cr, ζ, curvatura)
function DeflectionStep({ beam, an, section, updateBeam }) {
    const { res } = useDeflection(beam, an);
    if (!res.ok) return <Card><p className="text-sm text-slate-500">Analisi non disponibile.</p></Card>;
    const j = Math.max(0, an.xs0.findLastIndex((x0) => section.x >= x0 - 1e-9));
    const s = res.spans[Math.min(j, res.spans.length - 1)];
    const xl = section.x - an.xs0[s.j];
    const i = Math.max(0, Math.min(s.xs.length - 1, Math.round((xl / s.L) * (s.xs.length - 1))));
    const q = s.cv[i];
    const row = (lab, val) => <div className="flex justify-between gap-3 border-b border-slate-100 py-1 text-xs"><span className="text-slate-500">{lab}</span><span className="font-semibold tabular-nums text-slate-800">{val}</span></div>;
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                <Status ok={!s.missing && s.ok} text={s.missing ? `Campata ${s.j + 1}: armatura mancante in una zona fessurata` : `Campata ${s.j + 1}: f∞ = ${fmt(Math.abs(s.f), 2)} mm ${s.ok ? "≤" : ">"} L/250 = ${fmt(s.fLim, 1)} mm`} />
                {res.partitions && !s.missing && <Status ok={s.okIncr} text={`Δf = ${fmt(Math.abs(s.fIncr), 2)} mm ${s.okIncr ? "≤" : ">"} L/500 = ${fmt(s.fIncrLim, 1)} mm`} />}
                {s.lamLim !== null && <Status ok={s.simpleOk} text={`Snellezza λ = ${fmt(s.lam, 1)} ${s.simpleOk ? "≤" : ">"} λ_lim = ${fmt(s.lamLim, 1)}${s.simpleOk ? " (calcolo omissibile)" : ""}`} />}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
                <Card title={`Sezione ${section.label} – x = ${fmt(section.x, 3)} m`}>
                    {row(sub("M_qp (disposizione della campata)"), `${fmt(q.M, 2)} kNm`)}
                    {row(sub("Lato teso"), q.M >= 0 ? "inferiore" : "superiore")}
                    {row(sub("I_I (omogeneizzata, α_e − 1)"), `${fmt(q.I1 / 1e6, 0)} ·10⁶ mm⁴`)}
                    {row(sub("I_II (fessurata, α_e)"), q.I2 ? `${fmt(q.I2 / 1e6, 0)} ·10⁶ mm⁴` : "–")}
                    {row(sub("x_II asse neutro fessurato"), q.x ? `${fmt(q.x, 1)} mm` : "–")}
                    {row(sub("M_cr = f_ctm·I_I/(h − y_G)"), `${fmt(q.Mcr, 2)} kNm`)}
                    {row("ζ", q.zeta === null ? "–" : fmt(q.zeta, 3))}
                    {row("1/r", `${fmt(q.kap * 1000, 4)} ·10⁻³ 1/m`)}
                </Card>
                <Card title="Formule">
                    <div className="space-y-2 text-sm">
                        <Tex display>{String.raw`\frac{1}{r}=\zeta\,\frac{M}{E_{c,eff}\,I_{II}}+(1-\zeta)\,\frac{M}{E_{c,eff}\,I_{I}}`}</Tex>
                        <Tex display>{String.raw`\zeta=1-\beta\left(\frac{M_{cr}}{M}\right)^2\quad(\beta=0{,}5),\qquad E_{c,eff}=\frac{E_{cm}}{1+\varphi}`}</Tex>
                        <Tex display>{String.raw`f=\iint -\frac{1}{r}\,dx\,dx,\quad f_\infty\le\frac{L}{250}`}</Tex>
                        <Tex display>{String.raw`\lambda=\frac{l}{h}\le K\left[11+\frac{0{,}0015\,f_{ck}}{\rho+\rho'}\right]\frac{500\,A_{s,eff}}{f_{yk}\,A_{s,calc}}`}</Tex>
                    </div>
                </Card>
            </div>
            <DeflectionCard beam={beam} an={an} upd={updateBeam} focusX={section.x} />
        </div>
    );
}

// pedice nei testi SVG (R_A, M_A)

// ---------------------------------------------------------------------------
// CASCATA DI UNA SEZIONE: progetto → verifica a flessione → taglio → fessurazione
// ---------------------------------------------------------------------------
const STEPS = [
    { id: "design", label: "1. Progetto" },
    { id: "bending", label: "2. Verifica a flessione" },
    { id: "shear", label: "3. Verifica a taglio" },
    { id: "crack", label: "4. Fessurazione (SLE)" },
    { id: "defl", label: "5. Deformabilità (SLE)" },
];

export function ConcreteSectionWorkspace({ beam, an, section, initialStep = null, onBack, updateBeam }) {
    const v = sectionValues(beam, an, section);
    const { b, h, c, fck, fyk } = beam.section;
    // momento di progetto: il più gravoso fra M⁺ e M⁻ (selezionabile)
    const signs = [v.Mpos > 1e-6 ? 1 : null, v.Mneg < -1e-6 ? -1 : null].filter(Boolean);
    const [sign, setSign] = useState(() => (Math.abs(v.Mneg) > Math.abs(v.Mpos) ? -1 : 1));
    const [step, setStep] = useState(() => (STEPS.some((q) => q.id === initialStep) ? initialStep : "design"));
    // atterrando sulla pagina della sezione lo scroll riparte dall'alto
    useLayoutEffect(() => {
        const main = document.querySelector("main.page-scroll");
        if (main) main.scrollTop = 0; else window.scrollTo(0, 0);
    }, []);
    const MEd = sign > 0 ? v.Mpos : v.Mneg;
    const adopted = section.adopted?.[sign > 0 ? "pos" : "neg"] ?? null;

    const onAdopted = useCallback((a) => {
        const k = sign > 0 ? "pos" : "neg";
        updateBeam((bm) => {
            const cur = bm.sections.find((s) => s.id === section.id);
            if (!cur || JSON.stringify(cur.adopted?.[k] ?? null) === JSON.stringify(a)) return bm;
            return { ...bm, sections: bm.sections.map((s) => (s.id === section.id ? { ...s, adopted: { ...(s.adopted ?? {}), [k]: a } } : s)) };
        });
    }, [updateBeam, section.id, sign]);

    // armature inferiore/superiore della sezione adottata
    const r1 = (x) => Math.round(x * 10) / 10;      // aree arrotondate a 0,1 mm²
    const bars = adopted ? (adopted.tensionTop ? { top: r1(adopted.AT), bot: r1(adopted.AC), phiT: adopted.phiT } : { bot: r1(adopted.AT), top: r1(adopted.AC), phiT: adopted.phiT }) : null;
    const hA = adopted?.h ?? h;
    // verifica a flessione per M⁺ e M⁻ con la stessa armatura (riepilogo)
    const checks = bars ? [v.Mpos, v.Mneg].filter((m) => Math.abs(m) > 1e-6).map((m) => {
        const r = verifySection({ b, h: hA, c, cPrime: c, As: bars.bot, AsPrime: bars.top, fck, fyk, alphaCc: 0.85, gammaC: 1.5, gammaS: 1.15, NEd: 0, MEd: m, concreteModel: "rectangular", steelModel: "ep", ks: 1.15 });
        return { m, ok: r.ok && r.verified, util: r.ok ? r.utilization : Infinity, MRd: r.ok ? r.MRdAtN : null };
    }) : [];

    // stato riassuntivo salvato nella sezione (per la tabella)
    const summary = checks.length ? { ok: checks.every((q) => q.ok), text: checks.map((q) => `${q.m > 0 ? "M⁺" : "M⁻"} ${fmt(q.util * 100, 0)}%`).join(" · ") } : null;
    const summaryKey = JSON.stringify(summary);
    useEffect(() => {
        updateBeam((bm) => {
            const cur = bm.sections.find((s) => s.id === section.id);
            if (!cur || JSON.stringify(cur.check ?? null) === summaryKey) return bm;
            return { ...bm, sections: bm.sections.map((s) => (s.id === section.id ? { ...s, check: summary } : s)) };
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [summaryKey]);

    const designInput = { mode: "fixBH", B: b, h, MEd, NEd: 0, dInf: c, dSup: c, fck, fyk, beta: 0, steelGrade: STEEL_GRADES.find((g) => g.fyk === fyk)?.id ?? "B450C" };
    const tensionA = bars ? (MEd >= 0 ? bars.bot : bars.top) : 0;
    const verifyInput = bars ? { b, h: hA, c, cPrime: c, As: bars.bot, AsPrime: bars.top, MEd, NEd: 0, fck, fyk } : null;
    const shearInput = bars ? { bw: b, h: hA, c, VEd: v.V, NEd: 0, Asl: tensionA, fck, fyk, cotgTheta: beam.cotTheta, alpha: beam.alphaDeg, phiSw: adopted.phiStirrup ?? 8 } : null;
    const Mser = v.Mqp;                               // fessurazione: combinazione quasi permanente
    const crackInput = bars ? { b, h: hA, c, cPrime: c, As: Mser >= 0 ? bars.bot : bars.top, AsPrime: Mser >= 0 ? bars.top : bars.bot, phi: bars.phiT, MSer: Math.abs(Mser), fck, longTerm: true } : null;
    const key = (o) => JSON.stringify(o);
    // verifica mostrata: quelle che richiedono l'armatura partono dal progetto
    // finché la sezione non ne ha una adottata
    const shown = step !== "design" && step !== "defl" && !bars ? "design" : step;

    return (
        <div className="space-y-4">
            {/* intestazione della sezione: sticky sotto il titolo della pagina */}
            <div className="sticky z-20 bg-slate-100 pb-1" style={{ top: "var(--tool-header-h, 0px)" }}>
                <Card>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"><ArrowLeft size={14} /> {beam.name}</button>
                            <div>
                                <p className="text-sm font-bold text-slate-800">{beam.name} › {section.label}</p>
                                <p className="text-xs text-slate-500">x = {fmt(section.x, 3)} m · sezione {b}×{h} mm · copriferro {c} mm</p>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                            {STEPS.map((s) => (
                                <button key={s.id} type="button" onClick={() => setStep(s.id)} disabled={s.id !== "design" && s.id !== "defl" && !bars}
                                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${shown === s.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{s.label}</button>
                            ))}
                        </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                        {/* {bars
                            ? <span className="text-[11px] text-slate-400">Armatura adottata: inferiore {fmt(bars.bot, 0)} mm², superiore {fmt(bars.top, 0)} mm²</span>
                            : <span className="text-[11px] text-slate-500">Completa il progetto: l'armatura adottata passa automaticamente alle verifiche.</span>
                        } */}
                        {signs.length > 1 && (
                            <div className="flex items-center gap-2 text-xs text-slate-600">
                                Momento di progetto:
                                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                                    {signs.map((sg) => (
                                        <button key={sg} type="button" onClick={() => setSign(sg)} className={`rounded-md px-2 py-1 font-semibold ${sign === sg ? "bg-white shadow-sm" : "text-slate-500"}`} style={{ color: sign === sg ? (sg > 0 ? C_POS : C_NEG) : undefined }}>
                                            {sg > 0 ? `M⁺ = ${fmt(v.Mpos, 1)}` : `M⁻ = ${fmt(v.Mneg, 1)}`}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </Card>
            </div>

            {shown === "design" && <SectionDesignTool key={`d${sign}${key(designInput)}`} initialInput={designInput} onAdopted={onAdopted} />}
            {shown === "bending" && verifyInput && <VerifySectionTool key={`v${key(verifyInput)}`} initialInput={verifyInput} />}
            {shown === "shear" && shearInput && <VerifyShearTool key={`s${key(shearInput)}`} initialInput={shearInput} />}
            {shown === "crack" && crackInput && (
                <>
                    <p className="text-xs text-slate-500">{sub(`Fessurazione con la combinazione quasi permanente: M_qp = ${fmt(Mser, 1)} kNm (rara: ${fmt(v.Mrara, 1)} kNm). Armatura tesa dal lato ${Mser >= 0 ? "inferiore" : "superiore"}.`)}</p>
                    <VerifyCrackTool key={`c${key(crackInput)}`} initialInput={crackInput} />
                </>
            )}
            {shown === "defl" && <DeflectionStep beam={beam} an={an} section={section} updateBeam={updateBeam} />}
        </div>
    );
}

// dati della sezione nel pannello della trave
export function ConcreteSectionFields({ beam, upd }) {
    const setSec = (k, v) => upd((b) => ({ ...b, section: { ...b.section, [k]: v } }));
    return (
        <Card title="Sezione e materiali">
            <div className="grid grid-cols-2 gap-3">
                <NumField label="Base b" unit="mm" value={beam.section.b} onChange={(v) => setSec("b", v)} />
                <NumField label="Altezza h" unit="mm" value={beam.section.h} onChange={(v) => setSec("h", v)} />
                <NumField label="Copriferro (asse barre)" unit="mm" value={beam.section.c} onChange={(v) => setSec("c", v)} />
                <div />
                <SelField label="Calcestruzzo" value={beam.section.fck} onChange={(v) => setSec("fck", num(v))} options={CONCRETE_CLASSES.map((c) => ({ value: c.fck, label: c.id }))} />
                <SelField label="Acciaio" value={beam.section.fyk} onChange={(v) => setSec("fyk", num(v))} options={STEEL_GRADES.filter((s, i, a) => a.findIndex((t) => t.fyk === s.fyk) === i).map((s) => ({ value: s.fyk, label: s.id }))} />
            </div>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                <input type="checkbox" checked={beam.selfWeight} onChange={(e) => upd((b) => ({ ...b, selfWeight: e.target.checked }))} className="h-4 w-4 accent-sky-600" />
                Peso proprio in g₁ (25 kN/m³ · b · h = {fmt((25 * beam.section.b * beam.section.h) / 1e6, 2)} kN/m)
            </label>
        </Card>
    );
}

// traslazione del momento (in fondo al pannello della trave)
export function ConcreteExtraFields({ beam, upd, an }) {
    return (
        <Card title="Traslazione del momento">
            <div className="grid grid-cols-2 gap-2">
                <NumField small label="cot θ (bielle)" value={beam.cotTheta} onChange={(v) => upd((b) => ({ ...b, cotTheta: Math.min(2.5, Math.max(1, v)) }))} />
                <NumField small label="α staffe" unit="°" value={beam.alphaDeg} onChange={(v) => upd((b) => ({ ...b, alphaDeg: Math.min(90, Math.max(45, v)) }))} />
            </div>
            <p className="mt-2 text-xs text-slate-600">{sub("a_l = 0,9·d·(cot θ − cot α)/2")} = <b>{an.ok ? fmt(an.aL * 100, 1) : "–"} cm</b> (d = {an.ok ? fmt(an.d * 1000, 0) : "–"} mm)</p>
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                <input type="checkbox" checked={beam.useTranslated !== false} onChange={(e) => upd((b) => ({ ...b, useTranslated: e.target.checked }))} className="h-4 w-4 accent-sky-600" />
                Usa il diagramma traslato per il progetto delle sezioni
            </label>
        </Card>
    );
}

// schede della pagina della trave dopo le linee di influenza: fessurazione e frecce
export function ConcreteExtraCards({ beam, an, upd, showSections, onPick, onSelect, openAt, cursor, barFor }) {
    return (
        <>
            <CrackCard beam={beam} an={an} showSections={showSections} onPick={onPick} onSelect={onSelect} onOpen={openAt("crack")} cursor={cursor} bar={barFor("crack")} />
            <DeflectionCard beam={beam} an={an} upd={upd} showSections={showSections} onPick={onPick} onSelect={onSelect} onOpen={openAt("defl")} cursor={cursor} bar={barFor("defl")} />
        </>
    );
}

// miniatura della sezione del pilastro nell'elenco (in scala)
export function ConcreteColIcon({ col: c }) {
    const k = 18 / Math.max(c.b, c.h, 1);
    return (
        <svg viewBox="0 0 22 22" width="22" height="22" className="shrink-0" aria-hidden="true">
            <rect x={11 - (c.b * k) / 2} y={11 - (c.h * k) / 2} width={c.b * k} height={c.h * k} fill="#e2e8f0" stroke="#334155" strokeWidth="1.2" />
        </svg>
    );
}
