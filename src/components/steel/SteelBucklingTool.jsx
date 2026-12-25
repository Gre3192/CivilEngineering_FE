// src/components/steel/SteelBucklingTool.jsx
//
// Calcolatore: instabilità per compressione (carico di punta) di un'asta in acciaio
// nei due piani principali (NTC 2018 §4.2.4.1.3.1, EC3-1-1 §6.3.1). Per ogni piano
// i vincoli alle estremità (Tab. 4.2.VIII), lo schema statico della colonna con la
// deformata critica, la lunghezza libera L₀ = β·L e il calcolo di χ e N_b,Rd.

import { useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import Tex from "../Tex";
import { sub } from "../Sym";
import { E_STEEL, GAMMA_M1 } from "../../lib/steel/steelData";
import { steelSectionOf } from "../../lib/steel/sections";
import { CURVES, bucklingCurves, chiOf, classify, fykOf } from "../../lib/steel/memberDesign";
import { Card, CardTitle, InfoBox, NumberField, SelectField, UtilBar, VerdictBanner, fmt } from "./kit";
import { SectionChooser } from "./SteelStructure";

// vincoli alle estremità (piede, testa), β e forma del modo critico s ∈ [0, 1] dal piede
const PI = Math.PI;
const K_FP = 4.4934;                                       // tan(kL) = kL (incastro–cerniera)
const fixedPinned = (s) => Math.sin(K_FP * s) - K_FP * s + K_FP * (1 - Math.cos(K_FP * s));
const FP_MAX = Math.max(...Array.from({ length: 201 }, (_, i) => Math.abs(fixedPinned(i / 200))));
const END_CASES = [
    { id: "pp", label: "Cerniera – cerniera", base: "pin", top: "pin", beta: 1, shape: (s) => Math.sin(PI * s), l0: [0, 1] },
    { id: "ff", label: "Incastro – libero (mensola)", base: "fixed", top: "free", beta: 2, shape: (s) => 1 - Math.cos((PI * s) / 2), l0: null },
    { id: "fp", label: "Incastro – cerniera", base: "fixed", top: "pin", beta: 0.7, shape: (s) => fixedPinned(s) / FP_MAX, l0: [1 - PI / K_FP, 1] },
    { id: "fx", label: "Incastro – incastro", base: "fixed", top: "fixed", beta: 0.5, shape: (s) => (1 - Math.cos(2 * PI * s)) / 2, l0: [0.25, 0.75] },
    { id: "fs", label: "Incastro – incastro scorrevole", base: "fixed", top: "slide", beta: 1, shape: (s) => (1 - Math.cos(PI * s)) / 2, l0: [0, 1] },
    { id: "ps", label: "Cerniera – incastro scorrevole", base: "pin", top: "slide", beta: 2, shape: (s) => Math.sin((PI * s) / 2), l0: null },
    { id: "custom", label: "Personalizzato (β assegnato)", base: "pin", top: "pin", beta: null, shape: (s) => Math.sin(PI * s), l0: null },
];
const caseOf = (id) => END_CASES.find((c) => c.id === id) ?? END_CASES[0];

const DEFAULT = {
    section: { profile: "HEB200", grade: "S275", useCustom: false, custom: null },
    L: 4, NEd: 600,
    y: { case: "pp", beta: 1, curve: "" },
    z: { case: "pp", beta: 1, curve: "" },
};
const texN = (v, d = 2) => fmt(v, d).replace(",", "{,}");

// calcolo per un piano: asse "y" (forte) o "z" (debole; per gli angolari l'asse v)
function planeCheck(p, fy, L, NEd, plane, axis) {
    const c = caseOf(plane.case);
    const beta = c.id === "custom" ? Math.max(0.1, Number(plane.beta) || 1) : c.beta;
    const auto = bucklingCurves(p)[axis];
    const curve = plane.curve || auto;
    const i = axis === "y" ? p.iy : p.family === "L" ? p.iv : p.iz;
    const I = axis === "y" ? p.Iy : p.family === "L" ? p.Iv : p.Iz;
    const L0 = beta * L * 1000;                                       // mm
    const lam1 = PI * Math.sqrt(E_STEEL / fy);
    const lam = L0 / i, lamB = lam / lam1;
    const alpha = CURVES[curve];
    const Phi = 0.5 * (1 + alpha * (lamB - 0.2) + lamB * lamB);
    const chi = chiOf(lamB, alpha);
    const Ncr = (PI * PI * E_STEEL * I) / (L0 * L0) / 1000;           // kN
    const NbRd = (chi * p.A * fy) / GAMMA_M1 / 1000;
    return { c, beta, L0: L0 / 1000, i, I, lam, lam1, lamB, curve, auto, alpha, Phi, chi, Ncr, NbRd, u: NEd / NbRd };
}

export default function SteelBucklingTool() {
    const [st, setSt] = useState(DEFAULT);
    const setPlane = (k, patch) => setSt((s) => ({ ...s, [k]: { ...s[k], ...patch } }));
    const p = steelSectionOf(st.section);
    const fy = p ? fykOf(st.section.grade, p.tmax) : 0;
    const L = Math.max(0.1, Number(st.L) || 0), NEd = Math.max(0, Number(st.NEd) || 0);
    const Y = p ? planeCheck(p, fy, L, NEd, st.y, "y") : null;
    const Z = p ? planeCheck(p, fy, L, NEd, st.z, "z") : null;
    const C = p ? classify(p, fy, 1, true) : null;
    const gov = Y && Z ? (Y.chi <= Z.chi ? Y : Z) : null;
    const zName = p?.family === "L" ? "v" : "z";
    const curveOpts = (auto) => [{ value: "", label: `automatica (${auto})` }, ...Object.keys(CURVES).map((c) => ({ value: c, label: `curva ${c} (α = ${String(CURVES[c]).replace(".", ",")})` }))];
    const planeInputs = (k, axis, title, R) => (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-bold text-slate-700">{title}</p>
            <SelectField label="Vincoli (piede – testa)" value={st[k].case} onChange={(v) => setPlane(k, { case: v })}
                options={END_CASES.map((c) => ({ value: c.id, label: c.beta ? `${c.label} · β = ${String(c.beta).replace(".", ",")}` : c.label }))} />
            <div className="grid grid-cols-2 gap-2">
                {st[k].case === "custom" && <NumberField label="β" value={st[k].beta} step="0.05" onChange={(v) => setPlane(k, { beta: v })} />}
                <SelectField label="Curva d'instabilità" value={st[k].curve} onChange={(v) => setPlane(k, { curve: v })} options={curveOpts(R?.auto ?? bucklingCurves(p ?? { family: "I", h: 1, b: 1, tf: 1 })[axis])} />
            </div>
        </div>
    );
    return (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
            <div className="space-y-4">
                <Card>
                    <CardTitle>Sezione</CardTitle>
                    <SectionChooser section={st.section} onChange={(patch) => setSt((s) => ({ ...s, section: { ...s.section, ...patch } }))} families={["I", "RHS", "CHS", "L"]} />
                </Card>
                <Card>
                    <CardTitle>Asta e vincoli</CardTitle>
                    <div className="grid grid-cols-2 gap-3">
                        <NumberField label="Lunghezza L" unit="m" value={st.L} step="0.1" onChange={(v) => setSt((s) => ({ ...s, L: v }))} />
                        <NumberField label="N_Ed (compressione)" unit="kN" value={st.NEd} onChange={(v) => setSt((s) => ({ ...s, NEd: v }))} />
                    </div>
                    <div className="mt-3 space-y-3">
                        {planeInputs("y", "y", "Piano x–z: inflessione attorno a y (asse forte)", Y)}
                        {planeInputs("z", "z", `Piano x–y: inflessione attorno a ${zName} (asse debole)`, Z)}
                    </div>
                    <p className="mt-2 text-[11px] leading-4 text-slate-500">{sub("β = L₀/L secondo NTC Tab. 4.2.VIII; i vincoli possono essere diversi nei due piani (es. controventi solo in una direzione).")}</p>
                </Card>
                <button type="button" onClick={() => setSt(DEFAULT)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                    <RotateCcw size={15} /> Valori predefiniti
                </button>
            </div>

            <div className="space-y-4">
                {!p ? <Card><p className="text-sm text-slate-500">Definisci la sezione.</p></Card> : (
                    <>
                        <VerdictBanner ok={gov.u <= 1} title={gov.u <= 1 ? "Stabilità verificata" : "Stabilità NON verificata"}
                            subtitle={`N_Ed/N_b,Rd = ${fmt(gov.u * 100, 0)}% · governa il piano ${gov === Y ? "x–z (asse y)" : `x–y (asse ${zName})`}: χ = ${fmt(gov.chi, 3)}`} />
                        {C.cls === 4 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Sezione di classe 4 in compressione: la resistenza andrebbe calcolata con l'area efficace (EC3-1-5); qui si usa l'area lorda.</p>}
                        <Card>
                            <CardTitle>Schema statico e deformata critica</CardTitle>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <ColumnSVG R={Y} L={L} NEd={NEd} title="Piano x–z" sub={`inflessione attorno a y · spostamento lungo z`} color="#0284c7" />
                                <ColumnSVG R={Z} L={L} NEd={NEd} title="Piano x–y" sub={`inflessione attorno a ${zName} · spostamento lungo ${zName === "v" ? "u" : "y"}`} color="#dc2626" />
                            </div>
                            <p className="mt-2 text-[11px] leading-4 text-slate-500">{sub("Deformata del primo modo critico (ampiezza arbitraria, fuori scala): la lunghezza libera L₀ è la distanza fra i punti di flesso, quella di un'asta incernierata equivalente. Per β > 1 L₀ è più lunga dell'asta.")}</p>
                        </Card>
                        <Card>
                            <CardTitle>Curve di instabilità χ(λ̄)</CardTitle>
                            <CurvesSVG Y={Y} Z={Z} zName={zName} />
                            <p className="mt-1 text-[11px] leading-4 text-slate-500">{sub(`Curve a0, a, b, c, d (NTC Tab. 4.2.VI, EC3 Fig. 6.4): in evidenza quelle della sezione, ${Y.curve === Z.curve ? `la curva ${Y.curve} per entrambi i piani` : `la curva ${Y.curve} per il piano x–z e la ${Z.curve} per il piano x–y`}, con i punti (λ̄, χ) di ciascun piano. Tratteggiata la curva di Eulero χ = 1/λ̄² (asta ideale, senza imperfezioni). Passa il mouse sul grafico per leggere χ.`)}</p>
                        </Card>
                        <div className="grid gap-4 lg:grid-cols-2">
                            {[[Y, "y", "Piano x–z (asse y)"], [Z, zName, `Piano x–y (asse ${zName})`]].map(([R, ax, t]) => (
                                <Card key={t}>
                                    <CardTitle>{t}</CardTitle>
                                    <UtilBar label={`N_Ed / N_b,Rd`} u={R.u} />
                                    <div className="mt-3 space-y-1 overflow-x-auto rounded-xl bg-slate-50 px-3 py-2 text-[13px]">
                                        <Tex display>{String.raw`L_0=\beta L=${texN(R.beta)}\cdot${texN(L)}=${texN(R.L0)}\ \text{m}`}</Tex>
                                        <Tex display>{String.raw`\lambda=\frac{L_0}{i_${ax}}=\frac{${texN(R.L0 * 1000, 0)}}{${texN(R.i, 1)}}=${texN(R.lam, 1)}\qquad \bar\lambda=\frac{\lambda}{\lambda_1}=\frac{${texN(R.lam, 1)}}{${texN(R.lam1, 1)}}=${texN(R.lamB, 3)}`}</Tex>
                                        <Tex display>{String.raw`\Phi=0{,}5\left[1+${texN(R.alpha)}(\bar\lambda-0{,}2)+\bar\lambda^2\right]=${texN(R.Phi, 3)}\qquad \chi=\frac{1}{\Phi+\sqrt{\Phi^2-\bar\lambda^2}}=${texN(R.chi, 3)}`}</Tex>
                                        <Tex display>{String.raw`N_{b,Rd}=\frac{\chi A f_{yk}}{\gamma_{M1}}=\frac{${texN(R.chi, 3)}\cdot${texN(p.A, 0)}\cdot${fy}}{${texN(GAMMA_M1)}}=${texN(R.NbRd, 1)}\ \text{kN}`}</Tex>
                                        <Tex display>{String.raw`N_{cr}=\frac{\pi^2EI_${ax}}{L_0^2}=${texN(R.Ncr, 0)}\ \text{kN}`}</Tex>
                                    </div>
                                    <p className="mt-2 text-[11px] text-slate-500">{sub(`Curva ${R.curve}${R.curve === R.auto ? " (automatica dal tipo di sezione)" : ` (assegnata; automatica: ${R.auto})`}, α = ${fmt(R.alpha, 2)}. λ₁ = π√(E/f_yk) = ${fmt(R.lam1, 1)}.`)}{R.lam > 200 ? " λ > 200: oltre il limite raccomandato per le membrature principali." : ""}</p>
                                </Card>
                            ))}
                        </div>
                        <InfoBox>
                            NTC 2018 §4.2.4.1.3.1 / EC3 §6.3.1: N_b,Rd = χ·A·f_yk/γ_M1 con χ = 1/(Φ + √(Φ² − λ̄²)) ≤ 1,
                            Φ = 0,5[1 + α(λ̄ − 0,2) + λ̄²], λ̄ = (L₀/i)/λ₁. Lunghezze libere L₀ = β·L dalla Tab. 4.2.VIII; curve
                            dalla Tab. 4.2.VI (EC3 Tab. 6.2) in funzione del tipo di sezione e dell'asse. La verifica governa con il χ minore dei due piani.
                        </InfoBox>
                    </>
                )}
            </div>
        </div>
    );
}

// colonna verticale: vincoli, asse indeformato, deformata critica, L e L₀, carico N
function ColumnSVG({ R, L, NEd, title, sub: subtitle, color }) {
    const W = 260, H = 350, top = 76, bot = H - 42, x0 = 112, amp = 42;
    const c = R.c;
    const Y = (s) => bot - s * (bot - top);                         // s = 0 al piede, 1 in testa
    const shape = c.shape;
    const n = 60;
    const path = Array.from({ length: n + 1 }, (_, i) => { const s = i / n; return `${i ? "L" : "M"}${(x0 + amp * shape(s)).toFixed(1)},${Y(s).toFixed(1)}`; }).join(" ");
    const hatch = (x, y, w, up) => (
        <g>
            <line x1={x - w / 2} x2={x + w / 2} y1={y} y2={y} stroke="#334155" strokeWidth="2" />
            {Array.from({ length: 6 }, (_, k) => {
                const xs = x - w / 2 + 4 + (k * (w - 8)) / 5;
                return <line key={k} x1={xs} x2={xs - 6} y1={y} y2={y + (up ? -7 : 7)} stroke="#64748b" strokeWidth="1" />;
            })}
        </g>
    );
    const support = (kind, end) => {
        const yB = end === "base" ? bot : top, out = end === "base" ? 1 : -1;
        if (kind === "fixed") return hatch(x0, yB, 44, end !== "base");
        if (kind === "pin") {
            return (
                <g>
                    <circle cx={x0} cy={yB} r="3.5" fill="#fff" stroke="#334155" strokeWidth="1.5" />
                    <path d={`M${x0},${yB + out * 3.5} l-10,${out * 14} h20 z`} fill="#fff" stroke="#334155" strokeWidth="1.4" />
                    {end === "base" ? hatch(x0, yB + 17.5, 32, false) : <g>{hatch(x0, yB - 17.5, 32, true)}</g>}
                </g>
            );
        }
        if (kind === "slide") {
            // incastro scorrevole: rotazione impedita, spostamento trasversale libero
            const yh = yB - 12;
            return (
                <g>
                    <line x1={x0 + amp * shape(1) - 16} x2={x0 + amp * shape(1) + 16} y1={yB} y2={yB} stroke="#334155" strokeWidth="2.5" />
                    <circle cx={x0 + amp * shape(1) - 9} cy={yB - 5} r="3" fill="#fff" stroke="#334155" strokeWidth="1.2" />
                    <circle cx={x0 + amp * shape(1) + 9} cy={yB - 5} r="3" fill="#fff" stroke="#334155" strokeWidth="1.2" />
                    {hatch(x0 + amp * 0.5, yh - 2, 80, true)}
                </g>
            );
        }
        return null;
    };
    // estremi della lunghezza libera (fra i punti di flesso) quando sta dentro l'asta
    const l0 = c.l0 ?? (R.beta <= 1 ? [(1 - R.beta) / 2, (1 + R.beta) / 2] : null);
    const xd = 30, xl0 = 212;
    const tipX = x0 + amp * shape(1);
    return (
        <div className="rounded-xl border border-slate-200 p-2">
            <p className="text-center text-xs font-bold text-slate-700">{title} <span className="font-normal text-slate-500">· β = {fmt(R.beta, 2)}</span></p>
            <p className="text-center text-[10px] text-slate-500">{subtitle}</p>
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="mx-auto block max-w-[280px]" role="img" aria-label={`Deformata critica, ${title}`}>
                {/* asse indeformato e deformata */}
                <line x1={x0} x2={x0} y1={top} y2={bot} stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="5 4" />
                <path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
                {support(c.base, "base")}
                {support(c.top, "top")}
                {/* carico di compressione */}
                {/* sopra il vincolo di testa (se c'è), altrimenti sull'estremo libero */}
                {(() => {
                    const yEnd = c.top === "free" ? top - 4 : top - 24;
                    return (
                        <g>
                            <line x1={tipX} x2={tipX} y1={top - 70} y2={yEnd - 9} stroke="#0f172a" strokeWidth="2" />
                            <path d={`M${tipX - 5},${yEnd - 10} L${tipX + 5},${yEnd - 10} L${tipX},${yEnd} Z`} fill="#0f172a" />
                        </g>
                    );
                })()}
                <text x={tipX + 7} y={top - 56} fontSize="11" fontWeight="bold" fill="#0f172a">N = {fmt(NEd, 0)} kN</text>
                {/* lunghezza dell'asta */}
                <line x1={xd} x2={xd} y1={top} y2={bot} stroke="#64748b" strokeWidth="0.9" />
                {[top, bot].map((y) => <line key={y} x1={xd - 5} x2={xd + 5} y1={y} y2={y} stroke="#64748b" strokeWidth="0.9" />)}
                <text x={xd - 6} y={(top + bot) / 2} fontSize="11" fill="#334155" fontWeight="600" textAnchor="middle" transform={`rotate(-90 ${xd - 6} ${(top + bot) / 2})`}>L = {fmt(L, 2)} m</text>
                {/* lunghezza libera */}
                {l0 ? (
                    <g>
                        <line x1={xl0} x2={xl0} y1={Y(l0[1])} y2={Y(l0[0])} stroke="#f97316" strokeWidth="1.6" />
                        {[l0[0], l0[1]].map((s) => (
                            <g key={s}>
                                <line x1={xl0 - 6} x2={xl0 + 6} y1={Y(s)} y2={Y(s)} stroke="#f97316" strokeWidth="1.4" />
                                <line x1={x0 + amp * shape(s)} x2={xl0 - 6} y1={Y(s)} y2={Y(s)} stroke="#fdba74" strokeWidth="0.8" strokeDasharray="2 3" />
                                {s > 0.001 && s < 0.999 && <circle cx={x0 + amp * shape(s)} cy={Y(s)} r="3" fill="#f97316" />}
                            </g>
                        ))}
                        <text x={xl0 + 8} y={(Y(l0[0]) + Y(l0[1])) / 2} fontSize="11" fill="#c2410c" fontWeight="bold" textAnchor="middle" transform={`rotate(-90 ${xl0 + 8} ${(Y(l0[0]) + Y(l0[1])) / 2})`}>L₀ = {fmt(R.L0, 2)} m</text>
                    </g>
                ) : (
                    <text x={xl0 + 4} y={(top + bot) / 2} fontSize="11" fill="#c2410c" fontWeight="bold" textAnchor="middle" transform={`rotate(-90 ${xl0 + 4} ${(top + bot) / 2})`}>L₀ = β·L = {fmt(R.L0, 2)} m</text>
                )}
                <text x={W / 2} y={H - 10} fontSize="10.5" textAnchor="middle" fill="#334155">
                    N<tspan baselineShift="sub" fontSize="8">cr</tspan> = {fmt(R.Ncr, 0)} kN · χ = {fmt(R.chi, 3)}
                </text>
            </svg>
        </div>
    );
}

// curve di instabilità con quelle della sezione in evidenza e i punti dei due piani
const C_Y = "#0284c7", C_Z = "#dc2626";
function CurvesSVG({ Y, Z, zName }) {
    const ref = useRef(null);
    const [hov, setHov] = useState(null);
    const W = 640, H = 330, l = 48, r = 34, t = 16, b = 42;
    const xMax = Math.max(3, Math.ceil(Math.max(Y.lamB, Z.lamB) * 2 + 0.6) / 2);
    const X = (v) => l + (v / xMax) * (W - l - r), Yp = (v) => t + (1.1 - v) / 1.1 * (H - t - b);
    const n = 160, xs = Array.from({ length: n + 1 }, (_, i) => (i / n) * xMax);
    const line = (f) => xs.map((x, i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Yp(Math.min(1.1, f(x))).toFixed(1)}`).join(" ");
    const curveColor = (k) => (k === Y.curve && k === Z.curve ? "#7c3aed" : k === Y.curve ? C_Y : k === Z.curve ? C_Z : null);
    const keys = Object.keys(CURVES);
    // etichetta di ogni curva sul bordo destro (ordinate distanziate)
    const ends = keys.map((k) => ({ k, y: Yp(chiOf(xMax, CURVES[k])) }));
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 11) ends[i].y = ends[i - 1].y + 11;
    const move = (e) => {
        const pt = ref.current.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
        const loc = pt.matrixTransform(ref.current.getScreenCTM().inverse());
        const v = ((loc.x - l) / (W - l - r)) * xMax;
        setHov(v >= 0 && v <= xMax ? v : null);
    };
    const pts = [[Y, C_Y, "y"], [Z, C_Z, zName]];
    return (
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Curve di instabilità" onMouseMove={move} onMouseLeave={() => setHov(null)}>
            {/* griglia */}
            {[0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => (
                <g key={v}>
                    <line x1={l} x2={W - r} y1={Yp(v)} y2={Yp(v)} stroke={v === 0 ? "#94a3b8" : "#eef2f7"} />
                    <text x={l - 6} y={Yp(v) + 3} fontSize="10" textAnchor="end" fill="#64748b">{fmt(v, 1)}</text>
                </g>
            ))}
            {Array.from({ length: Math.round(xMax / 0.5) + 1 }, (_, i) => i * 0.5).map((v) => (
                <g key={v}>
                    <line x1={X(v)} x2={X(v)} y1={t} y2={H - b} stroke={v === 0 ? "#94a3b8" : "#eef2f7"} />
                    <text x={X(v)} y={H - b + 14} fontSize="10" textAnchor="middle" fill="#64748b">{fmt(v, 1)}</text>
                </g>
            ))}
            <text x={(l + W - r) / 2} y={H - 8} fontSize="11" textAnchor="middle" fill="#334155" fontStyle="italic">λ̄ (snellezza adimensionale)</text>
            <text x={14} y={(t + H - b) / 2} fontSize="12" textAnchor="middle" fill="#334155" fontStyle="italic" transform={`rotate(-90 14 ${(t + H - b) / 2})`}>χ</text>
            {/* Eulero */}
            <path d={line((x) => (x <= 1 ? 1 : 1 / (x * x)))} fill="none" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="5 4" />
            <text x={X(1.05)} y={Yp(1) - 5} fontSize="9.5" fill="#94a3b8">Eulero 1/λ̄²</text>
            {/* curve: prima le altre, poi quelle della sezione */}
            {[...keys.filter((k) => !curveColor(k)), ...keys.filter((k) => curveColor(k))].map((k) => {
                const col = curveColor(k);
                return <path key={k} d={line((x) => chiOf(x, CURVES[k]))} fill="none" stroke={col ?? "#cbd5e1"} strokeWidth={col ? 3 : 1.4} />;
            })}
            {ends.map(({ k, y }) => {
                const col = curveColor(k);
                return <text key={k} x={W - r + 5} y={y + 3} fontSize={col ? 11 : 9.5} textAnchor="start" fontWeight={col ? "bold" : "normal"} fill={col ?? "#94a3b8"}>{k}</text>;
            })}
            {/* punti dei due piani */}
            {pts.map(([P, col, ax], i) => (
                <g key={ax + i}>
                    <line x1={X(P.lamB)} x2={X(P.lamB)} y1={Yp(P.chi)} y2={Yp(0)} stroke={col} strokeDasharray="3 3" strokeWidth="1" />
                    <line x1={X(0)} x2={X(P.lamB)} y1={Yp(P.chi)} y2={Yp(P.chi)} stroke={col} strokeDasharray="3 3" strokeWidth="1" />
                    <circle cx={X(P.lamB)} cy={Yp(P.chi)} r="5" fill={col} stroke="#fff" strokeWidth="1.5" />
                    <text x={X(P.lamB) + (i ? -9 : 9)} y={Yp(P.chi) + (i ? 15 : -8)} fontSize="11" fontWeight="bold" textAnchor={i ? "end" : "start"} fill={col} stroke="#fff" strokeWidth="3" paintOrder="stroke">{ax}</text>
                </g>
            ))}
            {/* legenda dei punti, in alto a destra */}
            <g>
                <rect x={W - r - 236} y={t + 6} width="228" height="44" rx="8" fill="#fff" fillOpacity="0.95" stroke="#e2e8f0" />
                {pts.map(([P, col, ax], i) => (
                    <g key={`lg${i}`}>
                        <circle cx={W - r - 224} cy={t + 21 + i * 17} r="4.5" fill={col} />
                        <text x={W - r - 214} y={t + 25 + i * 17} fontSize="10.5" fill="#334155">
                            <tspan fontWeight="bold" fill={col}>{i ? "x–y" : "x–z"} ({ax})</tspan> curva {P.curve}: λ̄ = {fmt(P.lamB, 3)} · χ = {fmt(P.chi, 3)}
                        </text>
                    </g>
                ))}
            </g>
            {/* lettura col mouse */}
            {hov !== null && (() => {
                const bx = X(hov) > W - 170 ? X(hov) - 140 : X(hov) + 10;
                const rows = keys.map((k) => [k, chiOf(hov, CURVES[k]), curveColor(k)]);
                return (
                    <g pointerEvents="none">
                        <line x1={X(hov)} x2={X(hov)} y1={t} y2={H - b} stroke="#64748b" strokeWidth="0.8" />
                        <rect x={bx} y={t + 4} width="130" height={rows.length * 13 + 22} rx="6" fill="#fff" fillOpacity="0.96" stroke="#cbd5e1" />
                        <text x={bx + 8} y={t + 18} fontSize="10" fill="#334155" fontWeight="bold">λ̄ = {fmt(hov, 2)}</text>
                        {rows.map(([k, v, col], j) => (
                            <g key={k}>
                                <text x={bx + 8} y={t + 32 + j * 13} fontSize="10" fill={col ?? "#64748b"} fontWeight={col ? "bold" : "normal"}>curva {k} (α = {fmt(CURVES[k], 2)})</text>
                                <text x={bx + 122} y={t + 32 + j * 13} fontSize="10" textAnchor="end" fill={col ?? "#334155"} fontWeight={col ? "bold" : "normal"}>{fmt(v, 3)}</text>
                            </g>
                        ))}
                    </g>
                );
            })()}
        </svg>
    );
}
