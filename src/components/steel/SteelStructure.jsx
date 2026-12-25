// src/components/steel/SteelStructure.jsx
//
// Parti della Struttura proprie dell'acciaio: sezione (sagomario o personalizzata) e
// dati di svergolamento e frecce nel pannello della trave; schede della pagina della
// trave (resistenza con svergolamento lungo la trave, deformabilità); cascata della
// sezione (classe → flessione → taglio e imbozzamento → svergolamento → frecce);
// pagina del pilastro con presso-flessione e instabilità.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Pencil, XCircle } from "lucide-react";
import { sub } from "../Sym";
import Tex from "../Tex";
import { STEEL_GRADES, GAMMA_M0, GAMMA_M1, E_STEEL } from "../../lib/steel/steelData";
import { PROFILE_SERIES, steelSectionOf } from "../../lib/steel/sections";
import { DEFLECTION_LIMITS, ETA_SHEAR, G_STEEL, bendingResistance, classify, columnCheck, fykOf, ltbResistance, CURVES } from "../../lib/steel/memberDesign";
import { deflOf, designBeamProfile, designColumnProfile, ltbOf, ltbSegments, steelBeamDeflection, steelSectionCheck } from "../../lib/steel/beamSteel";
import { analyzeBeam, valuesAt } from "../../lib/structure/beamAnalysis";
import { C_NEG, C_POS, C_SEC, W, fmt, num, pickX, sectionValues, structKey, useX } from "../structure/shared";
import { Card, CursorMark, Legend, NumField, SelField, Status, TextField } from "../structure/ui";
import { CustomSectionModal, ProfilePicker, PropsTable, SectionDrawing } from "./SteelSectionUI";

const C_RD = "#64748b", C_LT = "#f97316", C_DEF = "#0891b2", C_LIM = "#dc2626";
const texN = (v, d = 2) => fmt(v, d).replace(",", "{,}");
const pct = (u) => `${fmt(u * 100, 0)}%`;

/* ------------------------------ comuni ------------------------------ */
function Seg({ value, onChange, options }) {
    return (
        <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5">
            {options.map(([v, l]) => (
                <button key={v} type="button" onClick={() => onChange(v)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${value === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
            ))}
        </div>
    );
}
function UtilBar({ u, label }) {
    const ok = u <= 1;
    return (
        <div className="space-y-1">
            <div className="flex items-baseline justify-between text-xs">
                <span className="font-semibold text-slate-600">{label}</span>
                <span className={`font-bold tabular-nums ${ok ? "text-emerald-700" : "text-red-700"}`}>{Number.isFinite(u) ? pct(u) : "∞"}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${ok ? "bg-emerald-500" : "bg-red-500"}`} style={{ width: `${Math.min(100, (Number.isFinite(u) ? u : 1) * 100)}%` }} />
            </div>
        </div>
    );
}
function Verdict({ ok, text }) {
    return (
        <div className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${ok ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
            {ok ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : <XCircle size={20} className="shrink-0 text-red-600" />}
            <p className="text-sm font-semibold text-slate-800">{sub(text)}</p>
        </div>
    );
}
const Formula = ({ children }) => <div className="overflow-x-auto rounded-xl bg-slate-50 px-3 py-2 text-[13px]"><Tex display>{children}</Tex></div>;

// sezione: sagomario o personalizzata (travi e pilastri)
export function SectionChooser({ section, onChange, families }) {
    const [edit, setEdit] = useState(false);
    const p = steelSectionOf(section);
    const fy = p ? fykOf(section.grade, p.tmax) : null;
    return (
        <div className="space-y-3">
            <Seg value={section.useCustom ? "custom" : "profile"} onChange={(v) => onChange({ useCustom: v === "custom", custom: section.custom ?? null })}
                options={[["profile", "Sagomario"], ["custom", "Sezione personalizzata"]]} />
            {section.useCustom ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                    <p className="text-sm font-semibold text-slate-700">{section.custom?.name ?? "Nessuna sezione definita"}</p>
                    <button type="button" onClick={() => setEdit(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50"><Pencil size={12} /> {section.custom ? "Modifica" : "Definisci"}</button>
                </div>
            ) : <ProfilePicker value={section.profile} onChange={(v) => onChange({ profile: v })} families={families} />}
            <SelField label="Acciaio" value={section.grade} onChange={(v) => onChange({ grade: v })} options={STEEL_GRADES.map((g) => ({ value: g.id, label: `${g.id} (fyk = ${g.fyk} MPa, t ≤ 40 mm)` }))} />
            {p && <p className="-mt-1 text-[11px] text-slate-500">{sub(`f_yk = ${fy} MPa per t_max = ${fmt(p.tmax, 1)} mm${p.tmax > 40 ? " (ridotto per t > 40 mm, NTC Tab. 11.3.IX)" : ""}`)}</p>}
            {p && (
                <div className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3">
                    <SectionDrawing p={p} size={160} dims={false} />
                    <PropsTable p={p} compact />
                </div>
            )}
            {edit && <CustomSectionModal custom={section.custom} onClose={() => setEdit(false)} onSave={(c) => onChange({ custom: c, useCustom: true })} />}
        </div>
    );
}

/* ------------------------- pannello della trave --------------------- */
export function SteelSectionFields({ beam, upd }) {
    const setSec = (patch) => upd((b) => ({ ...b, section: { ...b.section, ...patch } }));
    const p = steelSectionOf(beam.section);
    return (
        <Card title="Sezione e materiale">
            <SectionChooser section={beam.section} onChange={setSec} families={["I", "RHS", "CHS"]} />
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                <input type="checkbox" checked={beam.selfWeight} onChange={(e) => upd((b) => ({ ...b, selfWeight: e.target.checked }))} className="h-4 w-4 accent-sky-600" />
                Peso proprio in g₁ (78,5 kN/m³ · A = {p ? fmt(p.g, 3) : "–"} kN/m)
            </label>
        </Card>
    );
}

export function SteelExtraFields({ beam, upd }) {
    const L = ltbOf(beam), D = deflOf(beam);
    const setL = (patch) => upd((b) => ({ ...b, ltb: { ...ltbOf(b), ...patch } }));
    const setD = (patch) => upd((b) => ({ ...b, defl: { ...deflOf(b), ...patch } }));
    return (
        <>
            <Card title="Svergolamento (ritegni torsionali)">
                <Seg value={L.mode} onChange={(v) => setL({ mode: v })} options={[["supports", "Solo agli appoggi"], ["spacing", "A passo s"], ["continuous", "Continuo"]]} />
                {L.mode === "spacing" && <div className="mt-2 w-1/2"><NumField small label="Passo dei ritegni s" unit="m" value={L.s} onChange={(v) => setL({ s: Math.max(0.1, v) })} /></div>}
                {L.mode !== "continuous" && (
                    <div className="mt-2">
                        <span className="mb-1 block text-[11px] font-semibold text-slate-500">Punto di applicazione dei carichi</span>
                        <Seg value={L.load} onChange={(v) => setL({ load: v })} options={[["top", "Ala superiore (destabilizzante)"], ["centroid", "Baricentro"]]} />
                    </div>
                )}
                <p className="mt-2 text-[11px] leading-4 text-slate-500">
                    {L.mode === "continuous" ? "Ala compressa vincolata con continuità (es. soletta collegata): niente svergolamento." : "I tratti fra i ritegni si verificano con C₁ dal diagramma del momento e k = k_w = 1."}
                </p>
            </Card>
            <Card title="Deformabilità">
                <SelField label="Elemento (NTC Tab. 4.2.XII)" value={D.use} onChange={(v) => setD({ use: v })}
                    options={DEFLECTION_LIMITS.map((d) => ({ value: d.id, label: `${d.label} — L/${d.max}${d.var ? `, L/${d.var}` : ""}` }))} />
                <div className="mt-2 w-1/2"><NumField small label="Controfreccia δ_c" unit="mm" value={D.precamber} onChange={(v) => setD({ precamber: Math.max(0, v) })} /></div>
            </Card>
        </>
    );
}

/* ------------------------ schede della trave ----------------------- */
export function SteelExtraCards({ beam, an, showSections, onPick, onSelect, openAt, cursor, barFor }) {
    return (
        <>
            <ResistanceCard beam={beam} an={an} showSections={showSections} onPick={onPick} onSelect={onSelect} onOpen={openAt("ltb")} cursor={cursor} bar={barFor("ltb")} />
            <SteelDeflectionCard beam={beam} an={an} showSections={showSections} onPick={onPick} onSelect={onSelect} onOpen={openAt("defl")} cursor={cursor} bar={barFor("defl")} />
        </>
    );
}

// resistenza lungo la trave: inviluppo SLU, ±M_c,Rd e ±M_b,Rd di ogni tratto fra i ritegni
function beamResistance(beam, an) {
    const p = steelSectionOf(beam.section);
    if (!p) return null;
    const fy = fykOf(beam.section.grade, p.tmax);
    const C = classify(p, fy, 0);
    if (C.cls === 4) return { p, fy, C, class4: true };
    const B = bendingResistance(p, fy, C.cls);
    const L = ltbOf(beam);
    const segs = ltbSegments(beam, an).map((s) => {
        const top = L.load === "top";
        const r = ltbResistance(p, fy, C.cls, { L: s.Lseg, C1: s.C1, C2: top ? 0.45 : 0, zg: top ? p.h / 2 : 0 });
        return { ...s, r, u: s.Mmax / r.MbRd };
    });
    return { p, fy, C, B, segs };
}

function ResistanceCard({ beam, an, showSections, onPick, onSelect, onOpen, cursor, bar }) {
    const ref = useRef(null);
    const L = an.Ltot, X = useX(L), H = 250, top = 26, bot = H - 30;
    const R = beamResistance(beam, an);
    if (!R) return null;
    if (R.class4) return <Card title="Resistenza e svergolamento"><p className="text-sm text-red-700">Sezione di classe 4: le verifiche con la sezione efficace non sono previste.</p></Card>;
    const McRd = R.B.McRd;
    const all = an.pts.flatMap((q) => [q.MmaxU, q.MminU]);
    const hi = Math.max(McRd, ...all) * 1.05, lo = Math.min(-McRd, ...all) * 1.05;
    const k = (bot - top) / (hi - lo || 1), Y = (v) => top + (v - lo) * k, y0 = Y(0);
    const path = (key) => an.pts.map((q, i) => `${i ? "L" : "M"}${X(q.x).toFixed(1)},${Y(q[key]).toFixed(1)}`).join(" ");
    const area = (key) => `M${X(0)},${y0} ${an.pts.map((q) => `L${X(q.x).toFixed(1)},${Y(q[key]).toFixed(1)}`).join(" ")} L${X(L)},${y0} Z`;
    const click = (e) => { const q = pickX(e, ref.current, L); if (q.x >= -0.02 && q.x <= L + 0.02) onPick(q.x); };
    const worst = R.segs.reduce((m, s) => Math.max(m, s.r.applicable ? s.u : 0), 0);
    const uM = Math.max(...all.map(Math.abs)) / McRd;
    return (
        <Card title="Resistenza a flessione e svergolamento [kNm]" subtitle={sub(`${R.p.id} ${beam.section.grade} · classe ${R.C.cls} · M_c,Rd = ${fmt(McRd, 1)} kNm${R.segs.length ? "" : " · ritegno continuo: niente svergolamento"}`)}>
            <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Resistenza lungo la trave" onClick={click} style={{ cursor: "crosshair" }}>
                {[0, ...an.xs0.slice(1), L].map((x, i) => <line key={i} x1={X(x)} x2={X(x)} y1={top - 8} y2={bot + 8} stroke="#e2e8f0" />)}
                <path d={area("MmaxU")} fill={C_POS} fillOpacity="0.1" />
                <path d={area("MminU")} fill={C_NEG} fillOpacity="0.1" />
                <line x1={X(0)} x2={X(L)} y1={y0} y2={y0} stroke="#334155" strokeWidth="1.2" />
                {[McRd, -McRd].map((m) => <line key={m} x1={X(0)} x2={X(L)} y1={Y(m)} y2={Y(m)} stroke={C_RD} strokeDasharray="6 4" />)}
                <text x={X(L) + 4} y={Y(McRd) + 3} fontSize="9.5" fill={C_RD} fontWeight="bold">+{fmt(McRd, 1)}</text>
                <text x={X(L) + 4} y={Y(-McRd) + 3} fontSize="9.5" fill={C_RD} fontWeight="bold">−{fmt(McRd, 1)}</text>
                <text x={X(0) - 4} y={Y(McRd) + 3} fontSize="9.5" fill={C_RD} textAnchor="end">M<tspan baselineShift="-0.12em" fontSize="70%">c,Rd</tspan></text>
                {/* tratti fra i ritegni: M_b,Rd */}
                {R.segs.map((s) => {
                    if (!s.r.applicable || s.r.MbRd >= McRd - 1e-6) return null;
                    const x1 = X(s.a), x2 = X(s.b);
                    return (
                        <g key={s.id}>
                            {[s.r.MbRd, -s.r.MbRd].map((m) => <line key={m} x1={x1} x2={x2} y1={Y(m)} y2={Y(m)} stroke={C_LT} strokeWidth="1.6" />)}
                            <text x={(x1 + x2) / 2} y={Y(s.r.MbRd) - 4} fontSize="9.5" textAnchor="middle" fill="#c2410c" fontWeight="bold" stroke="#fff" strokeWidth="3" paintOrder="stroke">
                                χ<tspan baselineShift="-0.12em" fontSize="70%">LT</tspan> = {fmt(s.r.chiMod, 2)} · {pct(s.u)}
                            </text>
                        </g>
                    );
                })}
                <path d={path("MmaxU")} fill="none" stroke={C_POS} strokeWidth="1.8" />
                <path d={path("MminU")} fill="none" stroke={C_NEG} strokeWidth="1.8" />
                {/* ritegni torsionali */}
                {R.segs.flatMap((s) => [s.a, s.b]).filter((x, i, a) => a.findIndex((z) => Math.abs(z - x) < 1e-6) === i).map((x) => (
                    <path key={x} d={`M${X(x) - 5},${y0 - 5} l10,10 m0,-10 l-10,10`} stroke={C_LT} strokeWidth="1.6" />
                ))}
                {showSections && beam.sections.map((s) => (
                    <g key={s.id} onClick={(e) => { e.stopPropagation(); onSelect?.(s.id); }} onDoubleClick={(e) => { e.stopPropagation(); onOpen(s.id); }} style={{ cursor: "pointer" }}>
                        <line x1={X(s.x)} x2={X(s.x)} y1={top - 10} y2={bot + 10} stroke={C_SEC} strokeWidth="1.2" strokeDasharray="3 2" />
                        <rect x={X(s.x) - 6} y={top - 12} width="12" height={bot - top + 24} fill="transparent" />
                        <text x={X(s.x)} y={top - 12} fontSize="9" textAnchor="middle" fill={C_SEC} fontWeight="bold">{s.label.length > 6 ? s.label.slice(0, 6) : s.label}</text>
                    </g>
                ))}
                {cursor && <CursorMark X={X} {...cursor} y1={top - 4} y2={bot + 10} />}
            </svg>
            <Legend items={[[C_POS, "inviluppo SLU M_max"], [C_NEG, "inviluppo SLU M_min"], [C_RD, "±M_c,Rd (resistenza della sezione)", true], ...(R.segs.length ? [[C_LT, "±M_b,Rd del tratto fra i ritegni (×)"]] : [])]} />
            {bar}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <UtilBar u={uM} label="Flessione: max |M_Ed| / M_c,Rd" />
                {R.segs.length > 0 && <UtilBar u={worst} label="Svergolamento: tratto più sollecitato" />}
            </div>
            {R.segs.length > 0 && (
                <div className="scroll-thin-x mt-3 pb-1">
                    <table className="w-full min-w-[720px] text-xs">
                        <thead>
                            <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                                {["Tratto", "L [m]", "C₁", "M_Ed,max [kNm]", "M_cr [kNm]", "λ_LT", "χ_LT,mod", "M_b,Rd [kNm]", "Verifica"].map((h) => <th key={h} className="px-2 py-1.5 text-right font-semibold first:text-left">{sub(h)}</th>)}
                            </tr>
                        </thead>
                        <tbody>
                            {R.segs.map((s) => (
                                <tr key={s.id} className="border-b border-slate-100 tabular-nums">
                                    <td className="px-2 py-1.5 text-left text-slate-700">{fmt(s.a, 2)}–{fmt(s.b, 2)} m{s.cantilever ? " (mensola)" : ""}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(s.Lseg, 2)}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(s.C1, 2)}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(s.Mmax, 1)}</td>
                                    <td className="px-2 py-1.5 text-right">{s.r.applicable ? fmt(s.r.Mcr, 1) : "–"}</td>
                                    <td className="px-2 py-1.5 text-right">{s.r.applicable ? fmt(s.r.lam, 3) : "–"}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(s.r.applicable ? s.r.chiMod : 1, 3)}</td>
                                    <td className="px-2 py-1.5 text-right font-semibold">{fmt(s.r.MbRd, 1)}</td>
                                    <td className="px-2 py-1.5 text-right"><Status ok={s.u <= 1} text={pct(s.u)} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {R.segs.some((s) => !s.r.applicable) && <p className="mt-1 text-[11px] text-slate-500">{R.segs.find((s) => !s.r.applicable)?.r.reason}.</p>}
                    {R.segs.some((s) => s.cantilever) && <p className="mt-1 text-[11px] text-amber-700">Mensole: M_cr con la formula della trave appoggiata (k = 1) è una stima; per gli sbalzi servono coefficienti specifici.</p>}
                </div>
            )}
        </Card>
    );
}

// frecce: inviluppo delle combinazioni rare, limiti di campata
function DeflSVG({ beam, an, res, focusX = null, showSections = true, onPick = null, onSelect = null, onOpen = null, cursor = null }) {
    const ref = useRef(null);
    const L = an.Ltot, X = useX(L), H = 210, top = 30, bot = H - 40;
    const wAbs = Math.max(1e-9, ...res.env.map((e) => Math.abs(e.wMax)), ...res.env.map((e) => Math.abs(e.wMin)), ...res.spans.map((s) => s.limMax));
    const k = (bot - top) / (2 * wAbs);
    const y0 = top + wAbs * k, Y = (w) => y0 + w * k;              // frecce verso il basso
    const line = (key) => res.env.map((e, i) => `${i && res.env[i - 1].span === e.span ? "L" : "M"}${X(e.x).toFixed(1)},${Y(e[key]).toFixed(1)}`).join(" ");
    const click = (e) => { if (!onPick) return; const q = pickX(e, ref.current, L); if (q.x >= -0.02 && q.x <= L + 0.02) onPick(q.x); };
    return (
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Frecce della trave" onClick={click} style={onPick ? { cursor: "crosshair" } : undefined}>
            {[0, ...an.xs0.slice(1), L].map((x, i) => <line key={i} x1={X(x)} x2={X(x)} y1={top - 8} y2={bot + 8} stroke="#e2e8f0" />)}
            <line x1={X(0)} x2={X(L)} y1={y0} y2={y0} stroke="#334155" strokeWidth="2" />
            {beam.nodes.map((nd, i) => {
                const x = X(an.xs0[i] ?? L);
                if (nd.type === "free") return null;
                return nd.type === "fixed" ? <rect key={i} x={x - 2} y={y0 - 9} width="4" height="18" fill="#334155" /> : <path key={i} d={`M${x},${y0} l-6,10 h12 Z`} fill="#fff" stroke="#334155" strokeWidth="1.1" />;
            })}
            {res.spans.map((s) => {
                const x1 = X(an.xs0[s.j]), x2 = X(an.xs0[s.j] + s.L);
                return (
                    <g key={s.j}>
                        <line x1={x1} x2={x2} y1={Y(s.limMax)} y2={Y(s.limMax)} stroke={C_LIM} strokeDasharray="5 4" strokeWidth="1" />
                        <text x={x2 - 4} y={Y(s.limMax) + 12} fontSize="9.5" textAnchor="end" fill={C_LIM}>L/{res.lim.max}{s.cantilever ? " (2L)" : ""} = {fmt(s.limMax, 1)} mm</text>
                        <circle cx={X(s.x)} cy={Y(s.dTot)} r="3.5" fill={C_DEF} stroke="#fff" strokeWidth="1.2" />
                        <text x={X(s.x)} y={Y(s.dTot) + (s.dTot >= 0 ? 15 : -7)} fontSize="10" textAnchor="middle" fill={C_DEF} fontWeight="bold" stroke="#fff" strokeWidth="3" paintOrder="stroke">{fmt(s.dTot, 1)} mm</text>
                        <line x1={x1} x2={x2} y1={H - 14} y2={H - 14} stroke="#94a3b8" strokeWidth="0.8" />
                        <text x={(x1 + x2) / 2} y={H - 18} fontSize="10" textAnchor="middle" fill="#334155" fontWeight="600">L = {fmt(s.L, 2)} m</text>
                    </g>
                );
            })}
            <path d={line("wMax")} fill="none" stroke={C_DEF} strokeWidth="2" />
            <path d={line("wMin")} fill="none" stroke={C_DEF} strokeWidth="1" strokeDasharray="4 3" />
            {focusX !== null && <line x1={X(focusX)} x2={X(focusX)} y1={top - 12} y2={bot + 8} stroke={C_SEC} strokeWidth="1.1" strokeDasharray="3 2" />}
            {showSections && beam.sections.map((q) => (
                <g key={q.id} onClick={(e) => { e.stopPropagation(); onSelect?.(q.id); }} onDoubleClick={(e) => { e.stopPropagation(); onOpen?.(q.id); }} style={onOpen ? { cursor: "pointer" } : undefined}>
                    <line x1={X(q.x)} x2={X(q.x)} y1={top - 10} y2={bot + 8} stroke={C_SEC} strokeWidth="1.1" strokeDasharray="3 2" />
                    <rect x={X(q.x) - 6} y={top - 12} width="12" height={bot - top + 20} fill="transparent" />
                    <text x={X(q.x)} y={top - 12} fontSize="9" textAnchor="middle" fill={C_SEC} fontWeight="bold">{q.label.length > 6 ? q.label.slice(0, 6) : q.label}</text>
                </g>
            ))}
            {cursor && <CursorMark X={X} {...cursor} y1={top - 4} y2={bot + 8} />}
        </svg>
    );
}

function DeflTable({ res }) {
    return (
        <div className="mt-2 flex flex-wrap gap-2">
            {res.spans.map((s) => (
                <div key={s.j} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 px-2 py-1.5 text-[11px]">
                    <span className="font-semibold text-slate-600">Campata {s.j + 1}</span>
                    <Status ok={s.okMax} text={`δ_max = ${fmt(Math.abs(s.dMax), 1)} ${s.okMax ? "≤" : ">"} ${fmt(s.limMax, 1)} mm`} />
                    {s.limVar !== null && <Status ok={s.okVar} text={`δ_2 = ${fmt(s.d2, 1)} ${s.okVar ? "≤" : ">"} ${fmt(s.limVar, 1)} mm`} />}
                </div>
            ))}
        </div>
    );
}

function SteelDeflectionCard({ beam, an, showSections, onPick, onSelect, onOpen, cursor, bar }) {
    const res = steelBeamDeflection(beam, an);
    if (!res) return null;
    return (
        <Card title="Deformabilità (SLE) – frecce [mm]" subtitle={sub(`Combinazioni rare, analisi elastica con E·I_y (${res.p.id}): δ_max totale al netto della controfreccia, δ_2 dovuta ai soli variabili. ${res.lim.label}: L/${res.lim.max}${res.lim.var ? ` e L/${res.lim.var}` : ""}.`)}>
            <DeflSVG beam={beam} an={an} res={res} showSections={showSections} onPick={onPick} onSelect={onSelect} onOpen={onOpen} cursor={cursor} />
            <Legend items={[[C_DEF, "freccia massima (inviluppo rare)"], [C_DEF, "minima (sollevamento)", true], [C_LIM, "limite δ_max", true]]} />
            {bar}
            <DeflTable res={res} />
        </Card>
    );
}

/* ---------------------- cascata della sezione ---------------------- */
const STEPS = [
    { id: "design", label: "1. Progetto" },
    { id: "class", label: "2. Classificazione" },
    { id: "bending", label: "3. Flessione" },
    { id: "shear", label: "4. Taglio e imbozzamento" },
    { id: "ltb", label: "5. Svergolamento" },
    { id: "defl", label: "6. Deformabilità (SLE)" },
];

export function SteelSectionWorkspace({ beam, an, section, initialStep = null, onBack, updateBeam }) {
    const v = sectionValues(beam, an, section);
    const chk = steelSectionCheck(beam, an, section.x, v);
    const [step, setStep] = useState(() => (STEPS.some((q) => q.id === initialStep) ? initialStep : "design"));
    useLayoutEffect(() => {
        const main = document.querySelector("main.page-scroll");
        if (main) main.scrollTop = 0; else window.scrollTo(0, 0);
    }, []);
    // stato riassuntivo salvato nella sezione (per la tabella delle sezioni)
    const summary = chk && !chk.class4 ? { ok: chk.ok, text: [`M ${pct(chk.uM)}`, `V ${pct(chk.uV)}`, ...(chk.ltb?.applicable ? [`LT ${pct(chk.ltb.u)}`] : [])].join(" · ") } : null;
    const summaryKey = JSON.stringify(summary);
    useEffect(() => {
        updateBeam((bm) => {
            const cur = bm.sections.find((s) => s.id === section.id);
            if (!cur || JSON.stringify(cur.check ?? null) === summaryKey) return bm;
            return { ...bm, sections: bm.sections.map((s) => (s.id === section.id ? { ...s, check: summary } : s)) };
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [summaryKey]);
    if (!chk) return <Card><p className="text-sm text-red-700">Sezione non valida.</p></Card>;
    const { p, fy } = chk;
    return (
        <div className="space-y-4">
            <div className="sticky z-20 bg-slate-100 pb-1" style={{ top: "var(--tool-header-h, 0px)" }}>
                <Card>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"><ArrowLeft size={14} /> {beam.name}</button>
                            <div>
                                <p className="text-sm font-bold text-slate-800">{beam.name} › {section.label}</p>
                                <p className="text-xs text-slate-500">{sub(`x = ${fmt(section.x, 3)} m · ${p.id} ${beam.section.grade} (f_yk = ${fy} MPa) · M⁺ = ${fmt(v.Mpos, 1)} · M⁻ = ${fmt(v.Mneg, 1)} kNm · V = ${fmt(v.V, 1)} kN`)}</p>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                            {STEPS.map((s) => (
                                <button key={s.id} type="button" onClick={() => setStep(s.id)}
                                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${step === s.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{s.label}</button>
                            ))}
                        </div>
                    </div>
                </Card>
            </div>
            {step === "design" ? <DesignStep beam={beam} an={an} updateBeam={updateBeam} /> : chk.class4 && step !== "class" && step !== "defl" ? <Card><p className="text-sm text-red-700">Sezione di classe 4: serve la sezione efficace (EC3-1-5), non prevista. Scegli un profilo più compatto.</p></Card> : (
                <>
                    {step === "class" && <ClassStep chk={chk} />}
                    {step === "bending" && <BendingStep chk={chk} />}
                    {step === "shear" && <ShearStep chk={chk} />}
                    {step === "ltb" && <LtbStep chk={chk} beam={beam} an={an} />}
                    {step === "defl" && <DeflStep beam={beam} an={an} section={section} />}
                </>
            )}
        </div>
    );
}

// progetto del profilo della trave: pre-dimensionamento e profilo più leggero della
// serie che soddisfa tutte le verifiche (con il suo peso proprio, su tutta la trave)
const DESIGN_SERIES = PROFILE_SERIES.filter((q) => q.family !== "L");
const seriesOfName = (name) => (name ? name.match(/^(HEAA|HEA|HEB|HEM|IPE|SHS|RHS|CHS|L)/)?.[1] ?? null : null);
function DesignStep({ beam, an, updateBeam }) {
    const cur = beam.section.useCustom ? null : beam.section.profile;
    const [series, setSeries] = useState(() => (DESIGN_SERIES.some((q) => q.id === seriesOfName(cur)) ? seriesOfName(cur) : "IPE"));
    const key = structKey(beam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const d = useMemo(() => designBeamProfile(beam, an, series, analyzeBeam), [key, series]);
    const adopt = (name) => updateBeam((b) => ({ ...b, section: { ...b.section, profile: name, useCustom: false } }));
    const r = d.req;
    const bestRow = d.rows.find((x) => x.p.id === d.best);
    const cell = "px-2 py-1.5 text-right tabular-nums";
    const u = (v) => (v === undefined || v === null ? "–" : <span className={v > 1 ? "font-semibold text-red-600" : "text-slate-700"}>{pct(v)}</span>);
    return (
        <Card title="Progetto del profilo della trave" subtitle={sub("Il profilo è unico per tutta la trave: il progetto considera M e V massimi dell'inviluppo SLU, tutti i tratti di svergolamento e le frecce di tutte le campate, ricalcolando ogni volta il peso proprio del profilo.")} right={
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                Serie <Seg value={series} onChange={setSeries} options={DESIGN_SERIES.map((q) => [q.id, q.id])} />
            </div>}>
            {r && (
                <div className="grid gap-2 2xl:grid-cols-3">
                    <Formula>{String.raw`W_{pl,req}=\frac{M_{Ed}\,\gamma_{M0}}{f_{yk}}=\frac{${texN(r.MEd, 1)}\cdot10^6\cdot${texN(GAMMA_M0)}}{${d.fy}}=${texN(r.Wreq / 1e3, 1)}\ \text{cm}^3`}</Formula>
                    <Formula>{String.raw`A_{v,req}=\frac{\sqrt3\,V_{Ed}\,\gamma_{M0}}{f_{yk}}=\frac{\sqrt3\cdot${texN(r.VEd, 1)}\cdot10^3\cdot${texN(GAMMA_M0)}}{${d.fy}}=${texN(r.Avreq / 100, 1)}\ \text{cm}^2`}</Formula>
                    <Formula>{String.raw`I_{y,req}\approx I_y\,\max\frac{\delta}{\delta_{lim}}=${texN(r.Ireq / 1e4, 0)}\ \text{cm}^4`}</Formula>
                </div>
            )}
            <p className="mt-1 text-[11px] leading-4 text-slate-500">{sub(`Valori dalla trave con il profilo attuale (${steelSectionOf(beam.section)?.id ?? "–"} ${beam.section.grade}): W_pl,req è il minimo per la flessione in classe 1-2 (svergolamento escluso), I_y,req stima l'inerzia per le frecce, che vanno come 1/I. Poi si provano i profili della serie dal più leggero, ciascuno con la verifica completa della trave.`)}</p>
            <div className="scroll-thin-x mt-3 pb-1">
                <table className="w-full min-w-[820px] text-xs">
                    <thead>
                        <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                            {["Profilo", "peso [kg/m]", "W_pl,y [cm³]", "I_y [cm⁴]", "classe", "M", "V", "M-V", "Sverg.", "Frecce", "Esito", ""].map((h, i) => <th key={i} className={`${i ? cell : "px-2 py-1.5 text-left"} font-semibold`}>{sub(h)}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {d.rows.map((x) => {
                            const isBest = x.p.id === d.best, isCur = x.p.id === cur;
                            return (
                                <tr key={x.p.id} className={`border-b border-slate-100 ${isBest ? "bg-emerald-50/70" : ""} ${x.skipped ? "text-slate-400" : ""}`}>
                                    <td className="px-2 py-1.5 font-semibold">{x.p.id}{isCur && <span className="ml-1.5 rounded bg-slate-100 px-1 text-[10px] font-semibold text-slate-500">attuale</span>}</td>
                                    <td className={cell}>{fmt(x.p.mass, 1)}</td>
                                    <td className={cell}>{fmt(x.p.Wply / 1e3, 0)}</td>
                                    <td className={cell}>{fmt(x.p.Iy / 1e4, 0)}</td>
                                    {x.skipped ? <td className="px-2 py-1.5 text-right" colSpan={7}>{sub(x.p.Wply < 0.85 * (r?.Wreq ?? 0) ? "W_pl troppo piccolo" : "I_y troppo piccolo")}</td>
                                        : x.cls === 4 ? <td className="px-2 py-1.5 text-right" colSpan={7}>classe 4</td> : (
                                            <>
                                                <td className={cell}>{x.cls}</td>
                                                <td className={cell}>{u(x.uM)}</td>
                                                <td className={cell}>{u(x.uV)}{x.slender ? <span className="ml-0.5 text-[10px] text-amber-600" title="anima snella: imbozzamento">*</span> : null}</td>
                                                <td className={cell}>{x.uMV ? u(x.uMV) : "–"}</td>
                                                <td className={cell}>{x.uLT ? u(x.uLT) : "–"}</td>
                                                <td className={cell}>{u(x.uDefl)}</td>
                                                <td className={cell}><Status ok={x.ok} text={pct(x.util)} /></td>
                                            </>
                                        )}
                                    <td className="px-2 py-1.5 text-right">
                                        {!x.skipped && x.ok && !isCur && (
                                            <button type="button" onClick={() => adopt(x.p.id)} className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${isBest ? "bg-sky-600 text-white hover:bg-sky-700" : "border border-sky-200 bg-white text-sky-700 hover:bg-sky-50"}`}>Adotta</button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            <div className="mt-3">
                {d.best
                    ? <Verdict ok text={`Profilo di progetto ${d.best} ${beam.section.grade} (${fmt(bestRow.p.mass, 1)} kg/m): il più leggero della serie ${series} che soddisfa tutte le verifiche (utilizzo ${pct(bestRow.util)})${d.best === cur ? " — è già quello adottato" : ""}`} />
                    : <Verdict ok={false} text={`Nessun profilo della serie ${series} soddisfa tutte le verifiche: prova un'altra serie, un acciaio più resistente o ritegni torsionali più fitti.`} />}
            </div>
            <p className="mt-2 text-[11px] leading-4 text-slate-500">Adottando un profilo la trave si aggiorna (schema, inviluppi e verifiche di tutte le sezioni). Dopo il profilo di progetto si mostrano i quattro successivi più pesanti, per confronto. * anima snella: taglio con imbozzamento.</p>
        </Card>
    );
}

export function ClassTable({ C }) {
    if (C.declared) return <p className="text-sm text-slate-600">Sezione personalizzata: classe {C.cls} dichiarata nell'editor della sezione.</p>;
    const e = C.eps;
    return (
        <div className="scroll-thin-x pb-1">
            <table className="w-full min-w-[560px] text-xs">
                <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        {["Parte", "c/t", "classe 1", "classe 2", "classe 3", "Classe"].map((h) => <th key={h} className="px-2 py-1.5 text-right font-semibold first:text-left">{h}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {C.parts.map((q) => (
                        <tr key={q.part} className="border-b border-slate-100 tabular-nums">
                            <td className="px-2 py-1.5 text-left text-slate-700">{q.part}</td>
                            <td className="px-2 py-1.5 text-right font-semibold">{fmt(q.ct, 2)}</td>
                            {q.lim.map((l, i) => <td key={i} className={`px-2 py-1.5 text-right ${q.cls === i + 1 ? "font-bold text-sky-700" : ""}`}>≤ {fmt(l, 1)} <span className="text-slate-400">({fmt(l / e, 1)}ε)</span></td>)}
                            <td className="px-2 py-1.5 text-right font-bold">{q.cls}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function ClassStep({ chk }) {
    const { p, fy, C } = chk;
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Card title={`Sezione ${p.id}`}>
                <SectionDrawing p={p} size={280} principal={p.family === "custom" || p.family === "L"} />
                <div className="mt-2"><PropsTable p={p} /></div>
            </Card>
            <Card title="Classificazione (NTC Tab. 4.2.III–V, EC3 Tab. 5.2)">
                <Formula>{String.raw`\varepsilon=\sqrt{\frac{235}{f_{yk}}}=\sqrt{\frac{235}{${fy}}}=${texN(C.eps, 3)}`}</Formula>
                <div className="mt-3"><ClassTable C={C} /></div>
                <div className="mt-3"><Verdict ok={C.cls <= 3} text={C.cls <= 2 ? `Classe ${C.cls}: resistenza plastica (W_pl)` : C.cls === 3 ? "Classe 3: resistenza elastica (W_el)" : "Classe 4: instabilità locale prima dello snervamento — non verificabile qui"} /></div>
                <p className="mt-2 text-[11px] leading-4 text-slate-500">{sub("Ala: sbalzo c = (b − t_w − 2r)/2 in compressione; anima: c = h − 2t_f − 2r inflessa (tubolari: c = h − 3t e b − 3t; tubi tondi: d/t con ε²). La classe della sezione è la peggiore delle sue parti.")}</p>
            </Card>
        </div>
    );
}

function BendingStep({ chk }) {
    const { p, fy, C, B, MV, MEd } = chk;
    const W = B.W / 1e3;
    return (
        <Card title="Resistenza a flessione (NTC §4.2.4.1.2.3)">
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                    <Formula>{String.raw`M_{c,Rd}=\frac{W_{${B.plastic ? "pl" : "el"},y}\,f_{yk}}{\gamma_{M0}}=\frac{${texN(W, 1)}\cdot10^{3}\cdot${fy}}{${texN(GAMMA_M0)}}=${texN(B.McRd, 1)}\ \text{kNm}`}</Formula>
                    <Formula>{String.raw`\frac{M_{Ed}}{M_{c,Rd}}=\frac{${texN(MEd, 1)}}{${texN(B.McRd, 1)}}=${texN(chk.uM, 3)}`}</Formula>
                    {MV.active && (
                        <>
                            <p className="text-xs font-semibold text-amber-700">{sub(`V_Ed = ${fmt(chk.VEd, 1)} kN > 0,5·V_Rd: interazione taglio-flessione`)}</p>
                            <Formula>{String.raw`\rho=\left(\frac{2V_{Ed}}{V_{Rd}}-1\right)^2=${texN(MV.rho, 3)}\qquad M_{V,Rd}=${texN(MV.MVRd, 1)}\ \text{kNm}`}</Formula>
                            <Formula>{String.raw`\frac{M_{Ed}}{M_{V,Rd}}=${texN(chk.uMV, 3)}`}</Formula>
                        </>
                    )}
                </div>
                <div className="space-y-3">
                    <UtilBar u={chk.uM} label="M_Ed / M_c,Rd" />
                    {MV.active && <UtilBar u={chk.uMV} label="M_Ed / M_V,Rd (con il taglio)" />}
                    <Verdict ok={Math.max(chk.uM, chk.uMV) <= 1} text={`Flessione ${Math.max(chk.uM, chk.uMV) <= 1 ? "verificata" : "non verificata"} (classe ${C.cls}, ${p.id})`} />
                    <p className="text-[11px] leading-4 text-slate-500">{sub(`M_Ed = max(|M⁺|, |M⁻|) dell'inviluppo SLU nella sezione. ${MV.active ? "Per le sezioni a I e i tubolari rettangolari di classe 1-2 la riduzione è sull'area d'anima: M_V,Rd = (W_pl − ρA_w²/4t_w)·f_yk/γ_M0 (EC3 §6.2.8)." : "V_Ed ≤ 0,5 V_Rd: il taglio non riduce la resistenza a flessione."}`)}</p>
                </div>
            </div>
        </Card>
    );
}

function ShearStep({ chk }) {
    const { p, fy, S, C } = chk;
    const eps = C.eps;
    return (
        <Card title="Taglio e imbozzamento dell'anima (NTC §4.2.4.1.2.4, EC3-1-5 §5)">
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                    <Formula>{String.raw`V_{c,Rd}=\frac{A_v\,f_{yk}}{\sqrt3\,\gamma_{M0}}=\frac{${texN(p.Avz, 0)}\cdot${fy}}{\sqrt3\cdot${texN(GAMMA_M0)}}=${texN(S.VcRd, 1)}\ \text{kN}`}</Formula>
                    {S.hw !== null && (
                        <Formula>{String.raw`\frac{h_w}{t_w}=\frac{${texN(S.hw, 1)}}{${texN(p.family === "I" ? p.tw : p.t, 1)}}=${texN(S.hw / (p.family === "I" ? p.tw : p.t), 1)}\ ${S.slender ? ">" : "\\le"}\ \frac{72\,\varepsilon}{\eta}=${texN(S.limit, 1)}`}</Formula>
                    )}
                    {S.slender && (
                        <>
                            <Formula>{String.raw`\bar\lambda_w=\frac{h_w}{86{,}4\,t_w\,\varepsilon}=${texN(S.lamW, 3)}\qquad \chi_w=${S.lamW < 0.83 / ETA_SHEAR ? String.raw`\eta=${texN(ETA_SHEAR)}` : String.raw`\frac{0{,}83}{\bar\lambda_w}=${texN(S.chiW, 3)}`}`}</Formula>
                            <Formula>{String.raw`V_{b,Rd}=\frac{\chi_w\,f_{yk}\,h_w\,t_w}{\sqrt3\,\gamma_{M1}}=${texN(S.VbRd, 1)}\ \text{kN}`}</Formula>
                        </>
                    )}
                    <Formula>{String.raw`\frac{V_{Ed}}{V_{Rd}}=\frac{${texN(chk.VEd, 1)}}{${texN(S.VRd, 1)}}=${texN(chk.uV, 3)}`}</Formula>
                </div>
                <div className="space-y-3">
                    <UtilBar u={chk.uV} label="V_Ed / V_Rd" />
                    <Verdict ok={chk.uV <= 1} text={`Taglio ${chk.uV <= 1 ? "verificato" : "non verificato"}${S.slender ? " con l'imbozzamento" : ""}`} />
                    <p className="text-[11px] leading-4 text-slate-500">
                        {S.hw === null ? "Sezione senza anima snella da controllare (tubo tondo o sezione personalizzata): solo resistenza plastica a taglio con l'area A_v."
                            : S.slender ? sub(`Anima snella: imbozzamento con irrigidimenti solo agli appoggi (k_τ = 5,34, montante d'estremità non rigido), contributo delle ali trascurato a favore di sicurezza; η = ${ETA_SHEAR} come nelle NTC (EC3-1-5 ammette 1,2 fino a S460). ε = ${fmt(eps, 3)}.`)
                                : sub(`h_w/t_w ≤ 72ε/η: l'anima non è soggetta a imbozzamento per taglio (η = ${ETA_SHEAR}, ε = ${fmt(eps, 3)}).`)}
                    </p>
                </div>
            </div>
        </Card>
    );
}

function LtbStep({ chk, beam, an }) {
    const { p, fy, C, ltb } = chk;
    const L = ltbOf(beam);
    if (!ltb) return <Card title="Svergolamento"><Verdict ok text="Ritegno torsionale continuo: lo svergolamento non è possibile" /></Card>;
    if (!ltb.applicable) return <Card title="Svergolamento"><Verdict ok text={`Non applicabile: ${ltb.reason}`} /></Card>;
    const s = ltb.seg;
    const B = bendingResistance(p, fy, C.cls);
    const Wy = B.W / 1e3;
    // M_cr con i numeri
    const Lm = s.Lseg * 1000;
    return (
        <Card title={`Svergolamento — tratto ${fmt(s.a, 2)}–${fmt(s.b, 2)} m (NTC §4.2.4.1.3.2)`}>
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                    <SegmentSVG an={an} s={s} />
                    <Formula>{String.raw`C_1=\frac{12{,}5\,M_{max}}{2{,}5\,M_{max}+3M_A+4M_B+3M_C}=${texN(s.C1, 3)}\quad(\le 2{,}7)`}</Formula>
                    <Formula>{String.raw`M_{cr}=C_1\frac{\pi^2EI_z}{L^2}\left[\sqrt{\frac{I_w}{I_z}+\frac{L^2GI_t}{\pi^2EI_z}+(C_2z_g)^2}-C_2z_g\right]=${texN(ltb.Mcr, 1)}\ \text{kNm}`}</Formula>
                    <p className="text-[11px] text-slate-500">{sub(`L = ${fmt(s.Lseg, 2)} m · I_z = ${fmt(p.Iz / 1e4, 1)} cm⁴ · I_t = ${fmt(p.It / 1e4, 2)} cm⁴ · I_w = ${fmt(p.Iw / 1e9, 1)}·10³ cm⁶ · E = ${E_STEEL} · G = ${fmt(G_STEEL, 0)} MPa · ${L.load === "top" ? `carico sull'ala superiore: C_2 = 0,45, z_g = h/2 = ${fmt(p.h / 2, 0)} mm` : "carico al baricentro (z_g = 0)"} · k = k_w = 1 (L/k = ${fmt(Lm / 1000, 2)} m)`)}</p>
                </div>
                <div className="space-y-2">
                    <Formula>{String.raw`\bar\lambda_{LT}=\sqrt{\frac{W_y f_{yk}}{M_{cr}}}=\sqrt{\frac{${texN(Wy, 1)}\cdot10^3\cdot${fy}}{${texN(ltb.Mcr, 1)}\cdot10^6}}=${texN(ltb.lam, 3)}`}</Formula>
                    {ltb.Phi !== null ? (
                        <>
                            <Formula>{String.raw`\Phi_{LT}=0{,}5\left[1+\alpha_{LT}(\bar\lambda_{LT}-0{,}4)+0{,}75\,\bar\lambda_{LT}^2\right]=${texN(ltb.Phi, 3)}\quad(\alpha_{LT}=${texN(ltb.aLT)},\ \text{curva } ${ltb.curve})`}</Formula>
                            <Formula>{String.raw`\chi_{LT}=\frac{1}{\Phi_{LT}+\sqrt{\Phi_{LT}^2-0{,}75\,\bar\lambda_{LT}^2}}=${texN(ltb.chi, 3)}\qquad f=${texN(ltb.f, 3)}\qquad \chi_{LT,mod}=\frac{\chi_{LT}}{f}=${texN(ltb.chiMod, 3)}`}</Formula>
                        </>
                    ) : <p className="text-xs text-slate-600">{sub("λ̄_LT ≤ λ̄_LT,0 = 0,4: χ_LT = 1.")}</p>}
                    <Formula>{String.raw`M_{b,Rd}=\chi_{LT}\,\frac{W_y f_{yk}}{\gamma_{M1}}=${texN(ltb.chiMod, 3)}\cdot\frac{${texN(Wy, 1)}\cdot10^3\cdot${fy}}{${texN(GAMMA_M1)}}=${texN(ltb.MbRd, 1)}\ \text{kNm}`}</Formula>
                    <UtilBar u={ltb.u} label={`M_Ed,max del tratto (${fmt(s.Mmax, 1)} kNm) / M_b,Rd`} />
                    <Verdict ok={ltb.u <= 1} text={`Svergolamento ${ltb.u <= 1 ? "verificato" : "non verificato"} nel tratto`} />
                    <p className="text-[11px] leading-4 text-slate-500">{sub("λ̄_LT,0 = 0,4 e β = 0,75 (profili laminati e saldati); f = 1 − 0,5(1 − k_c)[1 − 2(λ̄_LT − 0,8)²] con k_c = 1/√C₁. C₁ con la formula di Kirby–Nethercot dai valori |M| dell'inviluppo a 1/4, 1/2 e 3/4 del tratto.")}</p>
                </div>
            </div>
        </Card>
    );
}

// |M| dell'inviluppo nel tratto con i punti a 1/4, 1/2, 3/4
function SegmentSVG({ an, s }) {
    const Wd = 520, Hd = 130, l = 30, r = 20, t = 14, b = Hd - 24;
    const n = 40;
    const absM = (x) => { const v = valuesAt(an, x); return v ? Math.max(Math.abs(v.MmaxU), Math.abs(v.MminU)) : 0; };
    const xs = Array.from({ length: n + 1 }, (_, i) => s.a + ((s.b - s.a) * i) / n);
    const ms = xs.map(absM), mx = Math.max(1e-9, ...ms);
    const X = (x) => l + ((x - s.a) / (s.b - s.a || 1)) * (Wd - l - r), Y = (m) => b - (m / mx) * (b - t);
    const d = `M${X(s.a)},${b} ${xs.map((x, i) => `L${X(x).toFixed(1)},${Y(ms[i]).toFixed(1)}`).join(" ")} L${X(s.b)},${b} Z`;
    return (
        <svg viewBox={`0 0 ${Wd} ${Hd}`} width="100%" role="img" aria-label="Momento nel tratto">
            <path d={d} fill={C_LT} fillOpacity="0.15" stroke={C_LT} strokeWidth="1.5" />
            <line x1={X(s.a)} x2={X(s.b)} y1={b} y2={b} stroke="#334155" strokeWidth="1.5" />
            {[["A", 0.25], ["B", 0.5], ["C", 0.75]].map(([k, f]) => {
                const x = s.a + (s.b - s.a) * f, m = absM(x);
                return (
                    <g key={k}>
                        <line x1={X(x)} x2={X(x)} y1={b} y2={Y(m)} stroke="#64748b" strokeDasharray="3 2" />
                        <text x={X(x)} y={Y(m) - 4} fontSize="10" textAnchor="middle" fill="#334155">M<tspan baselineShift="-0.12em" fontSize="70%">{k}</tspan> = {fmt(m, 1)}</text>
                    </g>
                );
            })}
            <text x={X(s.xm)} y={t - 2} fontSize="10" textAnchor="middle" fill="#c2410c" fontWeight="bold">M<tspan baselineShift="-0.12em" fontSize="70%">max</tspan> = {fmt(s.Mmax, 1)} kNm</text>
            {[s.a, s.b].map((x) => <path key={x} d={`M${X(x) - 5},${b - 5} l10,10 m0,-10 l-10,10`} stroke={C_LT} strokeWidth="1.6" />)}
            <text x={X(s.a)} y={Hd - 6} fontSize="9.5" fill="#64748b">ritegno</text>
            <text x={X(s.b)} y={Hd - 6} fontSize="9.5" fill="#64748b" textAnchor="end">ritegno</text>
        </svg>
    );
}

function DeflStep({ beam, an, section }) {
    const res = steelBeamDeflection(beam, an);
    if (!res) return null;
    const j = beam.spans.findIndex((_, k) => section.x >= an.xs0[k] - 1e-9 && section.x <= an.xs0[k] + beam.spans[k].L + 1e-9);
    const s = res.spans[Math.max(0, j)];
    return (
        <div className="space-y-4">
            <Card title={`Deformabilità — campata ${s.j + 1} (NTC §4.2.4.2.1)`}>
                <DeflSVG beam={beam} an={an} res={res} focusX={section.x} showSections={false} />
                <div className="mt-3 grid gap-4 lg:grid-cols-2">
                    <div className="space-y-2">
                        <Formula>{String.raw`\delta_{max}=\delta_{tot}-\delta_c=${texN(s.dTot, 1)}-${texN(res.pre, 1)}=${texN(s.dMax, 1)}\ \text{mm}\ ${s.okMax ? "\\le" : ">"}\ \frac{L}{${res.lim.max}}=${texN(s.limMax, 1)}\ \text{mm}`}</Formula>
                        {s.limVar !== null && <Formula>{String.raw`\delta_2=${texN(s.d2, 1)}\ \text{mm}\ ${s.okVar ? "\\le" : ">"}\ \frac{L}{${res.lim.var}}=${texN(s.limVar, 1)}\ \text{mm}`}</Formula>}
                        <p className="text-[11px] leading-4 text-slate-500">{sub(`EI = ${fmt(res.EI, 0)} kNm² (E = ${E_STEEL} MPa, I_y = ${fmt(res.p.Iy / 1e4, 0)} cm⁴). Frecce dalla soluzione esatta della trave continua (spostamenti nodali e campata incastrata), massimo sulle combinazioni rare con i variabili sulle campate che aggravano.${s.cantilever ? " Mensola: luce di riferimento 2L." : ""}`)}</p>
                    </div>
                    <div className="space-y-3">
                        <UtilBar u={Math.abs(s.dMax) / s.limMax} label="δ_max / limite" />
                        {s.limVar !== null && <UtilBar u={s.d2 / s.limVar} label="δ_2 / limite" />}
                        <Verdict ok={s.okMax && s.okVar} text={`Deformabilità ${s.okMax && s.okVar ? "verificata" : "non verificata"} (${res.lim.label.toLowerCase()})`} />
                    </div>
                </div>
            </Card>
        </div>
    );
}

/* ------------------------------ pilastro ---------------------------- */
export function SteelColIcon({ col }) {
    const p = steelSectionOf(col.section);
    if (!p) return <span className="h-[22px] w-[22px] shrink-0 rounded bg-slate-200" />;
    return <div className="w-[22px] shrink-0"><SectionDrawing p={p} size={60} dims={false} axes={false} /></div>;
}

export function SteelPillarPage({ col, floors, floorId, onUpdate }) {
    const set = (k) => (v) => onUpdate({ [k]: v });
    const p = steelSectionOf(col.section);
    const r = p ? columnCheck({ p, grade: col.section.grade, H: col.H, betaY: col.betaY, betaZ: col.betaZ, betaLT: col.betaLT, NEd: col.NEd, MyTop: col.MyTop, MyBot: col.MyBot, MzTop: col.MzTop, MzBot: col.MzBot, curveY: col.curveY, curveZ: col.curveZ }) : null;
    const curveOpts = [{ value: "", label: "automatica" }, ...Object.keys(CURVES).map((c) => ({ value: c, label: `curva ${c} (α = ${CURVES[c]})` }))];
    return (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
            <div className="space-y-4">
                <Card title="Pilastro">
                    <div className="grid grid-cols-2 gap-3">
                        <TextField label="Nome" value={col.name} onChange={set("name")} />
                        <SelField label="Piano" value={floorId} onChange={set("floorId")} options={floors.map((f) => ({ value: f.id, label: f.name }))} />
                        <NumField label="Altezza H" unit="m" value={col.H} onChange={set("H")} />
                        <NumField label="β_LT (svergolamento)" value={col.betaLT ?? 1} onChange={set("betaLT")} />
                        <NumField label="β_y (asse forte)" value={col.betaY ?? 1} onChange={set("betaY")} />
                        <NumField label="β_z (asse debole)" value={col.betaZ ?? 1} onChange={set("betaZ")} />
                        <SelField label="Curva asse y" value={col.curveY ?? ""} onChange={set("curveY")} options={curveOpts} />
                        <SelField label="Curva asse z" value={col.curveZ ?? ""} onChange={set("curveZ")} options={curveOpts} />
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">{sub("β = L_0/H: 1 cerniera-cerniera, 0,7 incastro-cerniera, 0,5 incastro-incastro, 2 mensola (NTC Tab. 4.2.VIII).")}</p>
                </Card>
                <Card title="Sezione e materiale">
                    <SectionChooser section={col.section} onChange={(patch) => onUpdate({ section: { ...col.section, ...patch } })} families={["I", "RHS", "CHS", "L"]} />
                </Card>
                <Card title="Sollecitazioni di progetto (SLU)">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2"><NumField label="N_Ed (compressione)" unit="kN" value={col.NEd ?? 0} onChange={set("NEd")} /></div>
                        <NumField label="M_y,Ed in testa" unit="kNm" value={col.MyTop ?? 0} onChange={set("MyTop")} />
                        <NumField label="M_y,Ed al piede" unit="kNm" value={col.MyBot ?? 0} onChange={set("MyBot")} />
                        <NumField label="M_z,Ed in testa" unit="kNm" value={col.MzTop ?? 0} onChange={set("MzTop")} />
                        <NumField label="M_z,Ed al piede" unit="kNm" value={col.MzBot ?? 0} onChange={set("MzBot")} />
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">Momenti con il segno: stesso segno = curvatura semplice, segni opposti = curvatura doppia.</p>
                </Card>
            </div>
            <div className="space-y-4">
                <ColumnResults r={r} p={p} col={col} />
                <ColumnDesign col={col} onAdopt={(name) => onUpdate({ section: { ...col.section, profile: name, useCustom: false } })} />
            </div>
        </div>
    );
}

// progetto del profilo del pilastro: il più leggero della serie che verifica
function ColumnDesign({ col, onAdopt }) {
    const cur = col.section.useCustom ? null : col.section.profile;
    const [series, setSeries] = useState(() => seriesOfName(cur) ?? "HEB");
    const args = { grade: col.section.grade, H: col.H, betaY: col.betaY, betaZ: col.betaZ, betaLT: col.betaLT, NEd: col.NEd, MyTop: col.MyTop, MyBot: col.MyBot, MzTop: col.MzTop, MzBot: col.MzBot, curveY: col.curveY, curveZ: col.curveZ };
    const key = JSON.stringify(args);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const d = useMemo(() => designColumnProfile(col, series, (p) => columnCheck({ ...args, p })), [key, series]);
    const cell = "px-2 py-1.5 text-right tabular-nums";
    const bestRow = d.rows.find((x) => x.p.id === d.best);
    return (
        <Card title="Progetto del profilo" subtitle="Profili della serie dal più leggero, con le stesse sollecitazioni, lunghezze libere e curve." right={<Seg value={series} onChange={setSeries} options={PROFILE_SERIES.map((q) => [q.id, q.id])} />}>
            <div className="scroll-thin-x pb-1">
                <table className="w-full min-w-[560px] text-xs">
                    <thead>
                        <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                            {["Profilo", "peso [kg/m]", "classe", "sezione", "instabilità", "N + M", "Esito", ""].map((h, i) => <th key={i} className={`${i ? cell : "px-2 py-1.5 text-left"} font-semibold`}>{h}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {d.rows.map(({ p, r }) => (
                            <tr key={p.id} className={`border-b border-slate-100 ${p.id === d.best ? "bg-emerald-50/70" : ""}`}>
                                <td className="px-2 py-1.5 font-semibold">{p.id}{p.id === cur && <span className="ml-1.5 rounded bg-slate-100 px-1 text-[10px] text-slate-500">attuale</span>}</td>
                                <td className={cell}>{fmt(p.mass, 1)}</td>
                                {r.class4 ? <td className="px-2 py-1.5 text-right" colSpan={5}>classe 4</td> : (
                                    <>
                                        <td className={cell}>{r.cls.cls}</td>
                                        <td className={cell}>{pct(r.section.u)}</td>
                                        <td className={cell}>{pct(r.buckling.u)}</td>
                                        <td className={cell}>{r.interaction.Meqy || r.interaction.Meqz ? pct(r.interaction.u) : "–"}</td>
                                        <td className={cell}><Status ok={r.ok} text={pct(r.u)} /></td>
                                    </>
                                )}
                                <td className="px-2 py-1.5 text-right">{r.ok && p.id !== cur && <button type="button" onClick={() => onAdopt(p.id)} className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${p.id === d.best ? "bg-sky-600 text-white hover:bg-sky-700" : "border border-sky-200 bg-white text-sky-700 hover:bg-sky-50"}`}>Adotta</button>}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="mt-3">
                {d.best ? <Verdict ok text={`Profilo di progetto ${d.best} ${col.section.grade} (${fmt(bestRow.p.mass, 1)} kg/m), utilizzo ${pct(bestRow.r.u)}${d.best === cur ? " — è già quello adottato" : ""}`} />
                    : <Verdict ok={false} text={`Nessun profilo della serie ${series} verifica: prova un'altra serie o un acciaio più resistente.`} />}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">Dopo il profilo di progetto si mostrano i quattro successivi per confronto.</p>
        </Card>
    );
}


function ColumnResults({ r, p, col }) {
    if (!r) return <Card><p className="text-sm text-slate-500">Definisci la sezione del pilastro.</p></Card>;
    if (r.class4) return <Card title="Verifiche"><ClassTable C={r.cls} /><div className="mt-3"><Verdict ok={false} text="Sezione di classe 4 a compressione: serve la sezione efficace (EC3-1-5), non prevista." /></div></Card>;
    const b = r.buckling, I = r.interaction;
    const hasM = I.Meqy > 0 || I.Meqz > 0;
    const Wy = (r.cls.cls <= 2 ? p.Wply : p.Wely) / 1e3, Wz = (r.cls.cls <= 2 ? p.Wplz : p.Welz) / 1e3;
    return (
        <div className="space-y-4">
            <Verdict ok={r.ok} text={`Pilastro ${col.name} ${r.ok ? "verificato" : "non verificato"}: coefficiente di utilizzo ${pct(r.u)}`} />
            <Card title={`Classificazione — ${p.id} ${col.section.grade} (f_yk = ${r.fy} MPa)`}>
                <ClassTable C={r.cls} />
                {p.family === "L" && <p className="mt-2 text-[11px] text-amber-700">Angolare: instabilità attorno all'asse principale debole v (i_v = {fmt(p.iv, 1)} mm); i momenti si considerano sugli assi y, z.</p>}
            </Card>
            <Card title="Resistenza della sezione">
                <Formula>{String.raw`n=\frac{N_{Ed}}{N_{pl,Rd}}=\frac{${texN(num(col.NEd), 1)}}{${texN((p.A * r.fy) / GAMMA_M0 / 1000, 1)}}=${texN(r.section.n, 3)}`}</Formula>
                {r.section.MNy !== undefined ? (
                    <Formula>{String.raw`\left(\frac{M_{y,Ed}}{M_{N,y,Rd}}\right)^2+\left(\frac{M_{z,Ed}}{M_{N,z,Rd}}\right)^{\max(1;5n)}=${texN(r.section.u, 3)}\qquad M_{N,y,Rd}=${texN(r.section.MNy, 1)},\ M_{N,z,Rd}=${texN(r.section.MNz, 1)}\ \text{kNm}`}</Formula>
                ) : (
                    <Formula>{String.raw`\frac{N_{Ed}}{N_{Rd}}+\frac{M_{y,Ed}}{M_{y,Rd}}+\frac{M_{z,Ed}}{M_{z,Rd}}=${texN(r.section.u, 3)}`}</Formula>
                )}
                <p className="mt-1 text-[11px] text-slate-500">{r.section.method} — momenti massimi alle estremità.</p>
                <div className="mt-2"><UtilBar u={r.section.u} label="Resistenza della sezione" /></div>
            </Card>
            <Card title="Instabilità per compressione (NTC §4.2.4.1.3.1)">
                <div className="scroll-thin-x pb-1">
                    <table className="w-full min-w-[520px] text-xs tabular-nums">
                        <thead><tr className="border-b border-slate-200 text-[11px] text-slate-500">{["Asse", "L₀ [m]", "λ = L₀/i", "λ adim.", "curva", "χ", "N_cr [kN]"].map((h) => <th key={h} className="px-2 py-1.5 text-right font-semibold first:text-left">{sub(h)}</th>)}</tr></thead>
                        <tbody>
                            {[["y (forte)", b.LcrY, b.slenderY, b.lamY, b.curveY, b.chiY, b.NcrY], [p.family === "L" ? "v (debole)" : "z (debole)", b.LcrZ, b.slenderZ, b.lamZ, b.curveZ, b.chiZ, b.NcrZ]].map(([a, ...vals]) => (
                                <tr key={a} className="border-b border-slate-100">
                                    <td className="px-2 py-1.5 text-left text-slate-700">{a}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(vals[0], 2)}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(vals[1], 0)}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(vals[2], 3)}</td>
                                    <td className="px-2 py-1.5 text-right">{vals[3]}</td>
                                    <td className="px-2 py-1.5 text-right font-semibold">{fmt(vals[4], 3)}</td>
                                    <td className="px-2 py-1.5 text-right">{fmt(vals[5], 0)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <Formula>{String.raw`N_{b,Rd}=\frac{\chi_{min}A\,f_{yk}}{\gamma_{M1}}=${texN(b.NbRd, 1)}\ \text{kN}\qquad\frac{N_{Ed}}{N_{b,Rd}}=${texN(b.u, 3)}`}</Formula>
                <p className="mt-1 text-[11px] text-slate-500">{sub(`λ̄ = λ/λ₁, λ₁ = π√(E/f_yk) = ${fmt(b.lam1, 1)}; χ = 1/(Φ + √(Φ² − λ̄²)), Φ = 0,5[1 + α(λ̄ − 0,2) + λ̄²].`)}</p>
                {r.notes.map((n) => <p key={n} className="mt-1 text-[11px] text-amber-700">{n}</p>)}
                <div className="mt-2"><UtilBar u={b.u} label="Instabilità a compressione" /></div>
            </Card>
            {hasM && (
                <Card title="Presso-flessione con instabilità (NTC §4.2.4.1.3.3, metodo A)">
                    {r.ltb && r.ltb.applicable && (
                        <p className="mb-2 text-[11px] text-slate-500">{sub(`Svergolamento per M_y: L = β_LT·H = ${fmt(r.ltb.L, 2)} m, C₁ = ${fmt(r.ltb.C1, 2)} (momento lineare), M_cr = ${fmt(r.ltb.Mcr, 1)} kNm, λ̄_LT = ${fmt(r.ltb.lam, 3)}, χ_LT = ${fmt(r.ltb.chiMod, 3)}.`)}</p>
                    )}
                    <Formula>{String.raw`\frac{N_{Ed}}{\chi_{min}\frac{f_{yk}A}{\gamma_{M1}}}+\frac{M_{eq,y,Ed}}{\chi_{LT}\frac{f_{yk}W_y}{\gamma_{M1}}\left(1-\frac{N_{Ed}}{N_{cr,y}}\right)}+\frac{M_{eq,z,Ed}}{\frac{f_{yk}W_z}{\gamma_{M1}}\left(1-\frac{N_{Ed}}{N_{cr,z}}\right)}\le1`}</Formula>
                    <Formula>{String.raw`${texN(I.t1, 3)}+${texN(I.t2, 3)}+${texN(I.t3, 3)}=${texN(I.u, 3)}`}</Formula>
                    <p className="mt-1 text-[11px] text-slate-500">{sub(`M_eq = (0,6 + 0,4ψ)·M_max ≥ 0,4·M_max (ψ = M_min/M_max con il segno): M_eq,y = ${fmt(I.Meqy, 1)}, M_eq,z = ${fmt(I.Meqz, 1)} kNm. W_y = ${fmt(Wy, 1)}, W_z = ${fmt(Wz, 1)} cm³ (classe ${r.cls.cls}), χ_LT = ${fmt(I.chiLT, 3)}.`)}</p>
                    <div className="mt-2"><UtilBar u={I.u} label="Interazione N + M con instabilità" /></div>
                </Card>
            )}
        </div>
    );
}
