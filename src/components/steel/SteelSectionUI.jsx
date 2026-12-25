// src/components/steel/SteelSectionUI.jsx
//
// Sezioni in acciaio nella Struttura: disegno in scala (profili del sagomario e
// sezioni personalizzate, con baricentro e assi principali), scelta del profilo,
// editor della sezione personalizzata con la geometria delle masse.

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { sub } from "../Sym";
import { modalBackdropCls, modalPanelCls, useModalTransition } from "../../ui/useModalTransition";
import { CUSTOM_TEMPLATES, PROFILE_SERIES, customProps, profilesOf, seriesOf, shapePts } from "../../lib/steel/sections";
import { newId } from "../../lib/structure/beamAnalysis";
import { fmt, num, toModalRoot } from "../structure/shared";

/* ------------------------------ disegno ----------------------------- */
// p: proprietà della sezione (outline in coordinate baricentriche, y orizzontale, z in alto)
export function SectionDrawing({ p, size = 260, dims = true, axes = true, principal = false, plastic = false, className = "" }) {
    if (!p) return null;
    const pts = p.outline.flatMap((o) => o.pts);
    const ys = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    const ymin = Math.min(...ys), ymax = Math.max(...ys), zmin = Math.min(...zs), zmax = Math.max(...zs);
    const pad = dims ? 46 : 14, Wd = size, Hd = size;
    const s = Math.min((Wd - 2 * pad) / (ymax - ymin || 1), (Hd - 2 * pad) / (zmax - zmin || 1));
    const cx = Wd / 2 - ((ymin + ymax) / 2) * s, cy = Hd / 2 + ((zmin + zmax) / 2) * s;
    const X = (y) => cx + y * s, Y = (z) => cy - z * s;
    const d = (o) => o.pts.map((q, i) => `${i ? "L" : "M"}${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(" ") + " Z";
    const solid = p.outline.filter((o) => !o.hole).map(d).join(" "), holes = p.outline.filter((o) => o.hole).map(d).join(" ");
    const th = p.theta ?? 0, Lax = Math.max(ymax - ymin, zmax - zmin) * 0.62 * s;
    return (
        <svg viewBox={`0 0 ${Wd} ${Hd}`} width="100%" className={`mx-auto block max-w-[320px] ${className}`} role="img" aria-label={`Sezione ${p.id}`}>
            <path d={solid} fill="#cbd5e1" stroke="#334155" strokeWidth="1.2" />
            {holes && <path d={holes} fill="#fff" stroke="#334155" strokeWidth="1.2" />}
            {axes && (
                <g stroke="#0ea5e9" strokeWidth="0.9" strokeDasharray="5 3">
                    <line x1={X(ymin) - 12} x2={X(ymax) + 12} y1={Y(0)} y2={Y(0)} />
                    <line x1={X(0)} x2={X(0)} y1={Y(zmax) - 12} y2={Y(zmin) + 12} />
                </g>
            )}
            {axes && (
                <g fontSize="10" fill="#0284c7" fontStyle="italic">
                    <text x={X(ymax) + 14} y={Y(0) + 3}>y</text>
                    <text x={X(0) + 4} y={Y(zmax) - 14}>z</text>
                </g>
            )}
            {principal && Math.abs(th) > 1e-3 && (
                <g stroke="#a855f7" strokeWidth="1">
                    <line x1={X(0) - Lax * Math.cos(th)} y1={Y(0) + Lax * Math.sin(th)} x2={X(0) + Lax * Math.cos(th)} y2={Y(0) - Lax * Math.sin(th)} />
                    <line x1={X(0) + Lax * Math.sin(th)} y1={Y(0) + Lax * Math.cos(th)} x2={X(0) - Lax * Math.sin(th)} y2={Y(0) - Lax * Math.cos(th)} />
                    <text x={X(0) + Lax * Math.cos(th) + 4} y={Y(0) - Lax * Math.sin(th)} fontSize="10" fill="#a855f7" stroke="none" fontStyle="italic">u</text>
                </g>
            )}
            {plastic && p.zPl !== undefined && Math.abs(p.zPl - p.zG) > 0.5 && (
                <g>
                    <line x1={X(ymin) - 8} x2={X(ymax) + 8} y1={Y(p.zPl - p.zG)} y2={Y(p.zPl - p.zG)} stroke="#f97316" strokeWidth="1" strokeDasharray="2 2" />
                    <text x={X(ymin) - 10} y={Y(p.zPl - p.zG) + 3} fontSize="9" textAnchor="end" fill="#c2410c">a.n.p.</text>
                </g>
            )}
            <g>
                <circle cx={X(0)} cy={Y(0)} r="3.2" fill="#0f172a" />
                <text x={X(0) + 5} y={Y(0) + 12} fontSize="10" fill="#0f172a" fontWeight="bold">G</text>
            </g>
            {dims && (
                <g fontSize="10" fill="#334155" fontWeight="600">
                    <line x1={X(ymin)} x2={X(ymax)} y1={Hd - 16} y2={Hd - 16} stroke="#94a3b8" />
                    <text x={(X(ymin) + X(ymax)) / 2} y={Hd - 4} textAnchor="middle">{fmt(ymax - ymin, 1)}</text>
                    <line x1={Wd - 16} x2={Wd - 16} y1={Y(zmax)} y2={Y(zmin)} stroke="#94a3b8" />
                    <text x={Wd - 4} y={(Y(zmax) + Y(zmin)) / 2} textAnchor="middle" transform={`rotate(90 ${Wd - 4} ${(Y(zmax) + Y(zmin)) / 2})`}>{fmt(zmax - zmin, 1)}</text>
                </g>
            )}
        </svg>
    );
}

// proprietà principali in tabella (cm, come nei sagomari)
export function PropsTable({ p, compact = false }) {
    if (!p) return null;
    const rows = [
        ["A", fmt(p.A / 100, 2), "cm²"],
        ["peso", fmt(p.mass, 1), "kg/m"],
        ["I_y", fmt(p.Iy / 1e4, 0), "cm⁴"],
        ["I_z", fmt(p.Iz / 1e4, 1), "cm⁴"],
        ["W_el,y", fmt(p.Wely / 1e3, 1), "cm³"],
        ["W_pl,y", fmt(p.Wply / 1e3, 1), "cm³"],
        ...(compact ? [] : [
            ["W_el,z", fmt(p.Welz / 1e3, 1), "cm³"],
            ["W_pl,z", fmt(p.Wplz / 1e3, 1), "cm³"],
            ["i_y", fmt(p.iy / 10, 2), "cm"],
            ["i_z", fmt(p.iz / 10, 2), "cm"],
            ["I_t", fmt(p.It / 1e4, 2), "cm⁴"],
            ["I_w", fmt(p.Iw / 1e9, 1), "dm⁶ ·10⁻³"],
            ["A_v,z", fmt(p.Avz / 100, 2), "cm²"],
        ]),
    ];
    return (
        <div className={`grid gap-x-4 gap-y-0.5 text-[11px] ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
            {rows.map(([k, v, u]) => (
                <div key={k} className="flex items-baseline justify-between border-b border-slate-100 py-0.5">
                    <span className="text-slate-500">{sub(k)}</span>
                    <span className="font-semibold tabular-nums text-slate-800">{v} <span className="font-normal text-slate-400">{u}</span></span>
                </div>
            ))}
        </div>
    );
}

/* ------------------------- scelta del profilo ----------------------- */
export function ProfilePicker({ value, onChange, families = null }) {
    const series = PROFILE_SERIES.filter((s) => !families || families.includes(s.family));
    const cur = seriesOf(value)?.id ?? series[0].id;
    const field = "w-full cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100";
    return (
        <div className="grid grid-cols-2 gap-3">
            <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500">Serie</span>
                <select value={cur} onChange={(e) => { const list = profilesOf(e.target.value); onChange(list[Math.floor(list.length / 3)] ?? list[0]); }} className={field}>
                    {series.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
            </label>
            <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500">Profilo</span>
                <select value={value} onChange={(e) => onChange(e.target.value)} className={field}>
                    {profilesOf(cur).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
            </label>
        </div>
    );
}

/* ------------------- editor della sezione personalizzata ------------ */
const TYPES = [["rect", "Rettangolo"], ["circle", "Cerchio"], ["poly", "Poligono"]];
const emptyShape = (type) => ({ id: newId("f"), type, y: 0, z: 0, b: 100, h: 10, d: 100, pts: "0,0; 100,0; 0,100", hole: false });

export function CustomSectionModal({ custom, onSave, onClose }) {
    const { isVisible, close, finishClose } = useModalTransition(onClose);
    const [c, setC] = useState(() => ({
        name: "Sezione personalizzata", cls: "3", Av: "", It: "", Iw: "",
        ...(custom ?? {}),
        shapes: (custom?.shapes ?? CUSTOM_TEMPLATES[0].shapes).map((f) => ({ ...emptyShape(f.type), ...f, id: f.id ?? newId("f") })),
    }));
    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape") close(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [close]);
    const p = useMemo(() => customProps(c), [c]);
    const setShape = (id, patch) => setC((x) => ({ ...x, shapes: x.shapes.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));
    const field = "w-full min-w-0 rounded-md border border-slate-200 px-1.5 py-1 text-xs tabular-nums outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100";
    const nf = (f, k, label) => (
        <label key={k} className="block min-w-0">
            <span className="block text-[10px] font-semibold text-slate-400">{label}</span>
            <input type="number" step="any" value={f[k]} onChange={(e) => setShape(f.id, { [k]: e.target.value === "" ? "" : num(e.target.value) })} className={`${field} text-right`} />
        </label>
    );
    const invalid = !p;
    return toModalRoot(
        <div className={`fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/30 p-4 ${modalBackdropCls(isVisible)}`} onTransitionEnd={finishClose} role="dialog" aria-modal="true" aria-label="Sezione personalizzata"
            onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
            <div className={`flex h-[min(46rem,calc(100vh-2rem))] w-full max-w-6xl flex-col rounded-2xl bg-white shadow-2xl ${modalPanelCls(isVisible)}`}>
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-3">
                    <div>
                        <p className="text-sm font-bold text-slate-800">Sezione personalizzata — geometria delle masse</p>
                        <p className="text-[11px] text-slate-500">Componi la sezione con rettangoli, cerchi e poligoni (coordinate del centro in mm, y orizzontale e z verso l'alto); le parti «vuote» si sottraggono.</p>
                    </div>
                    <button type="button" onClick={close} aria-label="Chiudi" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"><X size={16} /></button>
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden px-5 py-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                    {/* figure */}
                    <div className="scroll-thin min-h-0 space-y-3 overflow-y-auto pr-1">
                        <div className="grid grid-cols-2 gap-2">
                            <label className="block">
                                <span className="mb-1 block text-xs font-semibold text-slate-500">Nome</span>
                                <input value={c.name} onChange={(e) => setC((x) => ({ ...x, name: e.target.value }))} className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                            </label>
                            <label className="block">
                                <span className="mb-1 block text-xs font-semibold text-slate-500">Parti da un modello</span>
                                <select value="" onChange={(e) => { const t = CUSTOM_TEMPLATES.find((q) => q.id === e.target.value); if (t) setC((x) => ({ ...x, shapes: t.shapes.map((f) => ({ ...emptyShape(f.type), ...f, id: newId("f") })) })); }}
                                    className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm">
                                    <option value="">Scegli…</option>
                                    {CUSTOM_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                                </select>
                            </label>
                        </div>
                        {c.shapes.map((f, i) => {
                            const bad = shapePts(f).length < 3;
                            return (
                                <div key={f.id} className={`rounded-xl border p-2 ${f.hole ? "border-dashed border-slate-300 bg-slate-50" : "border-slate-200"} ${bad ? "ring-1 ring-red-200" : ""}`}>
                                    <div className="mb-1.5 flex items-center gap-2">
                                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">{i + 1}</span>
                                        <select value={f.type} onChange={(e) => setShape(f.id, { type: e.target.value })} className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs">
                                            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                        </select>
                                        <label className="flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-slate-600">
                                            <input type="checkbox" checked={!!f.hole} onChange={(e) => setShape(f.id, { hole: e.target.checked })} className="accent-sky-600" /> vuoto
                                        </label>
                                        <button type="button" onClick={() => setC((x) => ({ ...x, shapes: x.shapes.filter((q) => q.id !== f.id) }))} aria-label={`Elimina la figura ${i + 1}`}
                                            className="ml-auto rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"><Trash2 size={13} /></button>
                                    </div>
                                    {f.type === "rect" && <div className="grid grid-cols-4 gap-1.5">{nf(f, "y", "y centro")}{nf(f, "z", "z centro")}{nf(f, "b", "b (orizz.)")}{nf(f, "h", "h (vert.)")}</div>}
                                    {f.type === "circle" && <div className="grid grid-cols-3 gap-1.5">{nf(f, "y", "y centro")}{nf(f, "z", "z centro")}{nf(f, "d", "diametro d")}</div>}
                                    {f.type === "poly" && (
                                        <label className="block">
                                            <span className="block text-[10px] font-semibold text-slate-400">vertici in ordine «y,z; y,z; …» [mm]</span>
                                            <textarea rows={2} value={f.pts} onChange={(e) => setShape(f.id, { pts: e.target.value })} className={`${field} font-mono`} />
                                        </label>
                                    )}
                                </div>
                            );
                        })}
                        <div className="flex flex-wrap gap-2">
                            {TYPES.map(([v, l]) => (
                                <button key={v} type="button" onClick={() => setC((x) => ({ ...x, shapes: [...x.shapes, emptyShape(v)] }))}
                                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-sky-300 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50"><Plus size={13} /> {l}</button>
                            ))}
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2.5">
                            <p className="mb-1.5 text-xs font-bold text-slate-700">Dati per le verifiche</p>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <label className="block">
                                    <span className="block text-[10px] font-semibold text-slate-400">Classe (dichiarata)</span>
                                    <select value={c.cls} onChange={(e) => setC((x) => ({ ...x, cls: e.target.value }))} className="w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs">
                                        <option value="1">1 (plastica)</option><option value="2">2 (plastica)</option><option value="3">3 (elastica)</option>
                                    </select>
                                </label>
                                {[["Av", "A_v,z [mm²]", p?.AvAuto], ["It", "I_t [mm⁴]", p?.ItAuto], ["Iw", "I_w [mm⁶]", 0]].map(([k, l, auto]) => (
                                    <label key={k} className="block">
                                        <span className="block text-[10px] font-semibold text-slate-400">{sub(l)}</span>
                                        <input type="number" step="any" value={c[k]} placeholder={auto !== undefined ? fmt(auto, 0) : ""} onChange={(e) => setC((x) => ({ ...x, [k]: e.target.value }))}
                                            className={`${field} text-right placeholder:text-slate-400`} />
                                    </label>
                                ))}
                            </div>
                            <p className="mt-1.5 text-[10px] leading-4 text-slate-400">
                                Vuoti = stime: A_v dalle figure verticali piene, I_t = Σ b·t³/3·(1 − 0,63 t/b) dei rettangoli, I_w = 0 (a favore di sicurezza nello svergolamento).
                                La classe non si ricava in automatico per una forma qualsiasi: va dichiarata.
                            </p>
                        </div>
                    </div>
                    {/* disegno e proprietà */}
                    <div className="scroll-thin min-h-0 space-y-3 overflow-y-auto pr-1">
                        {p ? (
                            <>
                                {p.overlaps && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-800">Alcuni rettangoli pieni si sovrappongono: l'area comune si conta due volte. Accosta le figure (es. anima fra le ali) o usa un «vuoto».</p>}
                                <div className="rounded-xl border border-slate-200 p-2">
                                    <SectionDrawing p={p} size={300} principal plastic />
                                    <p className="mt-1 text-center text-[10px] text-slate-400">G baricentro · y, z assi baricentrici · u asse principale{Math.abs(p.theta) > 1e-3 ? ` (θ = ${fmt((p.theta * 180) / Math.PI, 1)}°)` : " (coincide con y)"} · a.n.p. asse neutro plastico</p>
                                </div>
                                <div className="rounded-xl border border-slate-200 p-3">
                                    <p className="mb-1.5 text-xs font-bold text-slate-700">Geometria delle masse</p>
                                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px]">
                                        {[
                                            ["A", fmt(p.A, 0), "mm²"], ["y_G, z_G", `${fmt(p.yG, 1)} ; ${fmt(p.zG, 1)}`, "mm"],
                                            ["I_y", fmt(p.Iy / 1e4, 1), "cm⁴"], ["I_z", fmt(p.Iz / 1e4, 1), "cm⁴"],
                                            ["I_yz", fmt(p.Iyz / 1e4, 1), "cm⁴"], ["θ (assi princ.)", fmt((p.theta * 180) / Math.PI, 2), "°"],
                                            ["I_1 = I_u", fmt(p.I1 / 1e4, 1), "cm⁴"], ["I_2 = I_v", fmt(p.I2 / 1e4, 1), "cm⁴"],
                                            ["W_el,y", fmt(p.Wely / 1e3, 1), "cm³"], ["W_pl,y", fmt(p.Wply / 1e3, 1), "cm³"],
                                            ["W_el,z", fmt(p.Welz / 1e3, 1), "cm³"], ["W_pl,z", fmt(p.Wplz / 1e3, 1), "cm³"],
                                            ["i_y", fmt(p.iy, 1), "mm"], ["i_z", fmt(p.iz, 1), "mm"],
                                            ["peso", fmt(p.mass, 1), "kg/m"], ["h × b (ingombro)", `${fmt(p.h, 0)} × ${fmt(p.b, 0)}`, "mm"],
                                        ].map(([k, v, u]) => (
                                            <div key={k} className="flex items-baseline justify-between border-b border-slate-100 py-0.5">
                                                <span className="text-slate-500">{sub(k)}</span>
                                                <span className="font-semibold tabular-nums text-slate-800">{v} <span className="font-normal text-slate-400">{u}</span></span>
                                            </div>
                                        ))}
                                    </div>
                                    <p className="mt-2 text-[10px] leading-4 text-slate-400">
                                        Formule dei poligoni (Green): A = ½Σ(y_i z_i+1 − y_i+1 z_i), momenti statici e d'inerzia sui lati, trasporto al baricentro (Huygens-Steiner).
                                        W_pl dall'asse che divide l'area a metà. {!p.symmetric && "Sezione non simmetrica: le verifiche usano gli assi y e z, I_yz ≠ 0 (flessione deviata non considerata)."}
                                    </p>
                                </div>
                            </>
                        ) : <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">Sezione non valida: servono figure piene con dimensioni positive.</p>}
                    </div>
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
                    <button type="button" onClick={close} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Annulla</button>
                    <button type="button" disabled={invalid} onClick={() => close(() => onSave(c))} className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-40">Usa questa sezione</button>
                </div>
            </div>
        </div>
    );
}
