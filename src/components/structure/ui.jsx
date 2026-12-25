// src/components/structure/ui.jsx
//
// Primitivi dell'interfaccia della Struttura (calcestruzzo e acciaio): card, campi,
// modal di creazione e conferma, pannello laterale, barra della pagina.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Trash2, X, XCircle } from "lucide-react";
import { sub } from "../Sym";
import { drawerPanelCls, modalBackdropCls, modalPanelCls, useModalTransition } from "../../ui/useModalTransition";
import { C_CUR, num, toModalRoot } from "./shared";

// modal con un modulo (nuovo piano, trave, pilastro): Invio crea, Esc o clic fuori annulla
export function FormModal({ title, fields, submit = "Crea", note = null, onSubmit, onClose }) {
    const { isVisible, close, finishClose } = useModalTransition(onClose);
    const [vals, setVals] = useState(() => Object.fromEntries(fields.map((f) => [f.key, f.value ?? ""])));
    const firstRef = useRef(null);
    useEffect(() => {
        firstRef.current?.focus();
        firstRef.current?.select?.();
        const onKey = (e) => { if (e.key === "Escape") close(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [close]);
    const invalid = fields.some((f) => (f.required && !String(vals[f.key]).trim()) || (f.type === "number" && f.min !== undefined && !(num(vals[f.key]) >= f.min)));
    const field = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100";
    return toModalRoot(
        <div className={`fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/30 p-4 ${modalBackdropCls(isVisible)}`} onTransitionEnd={finishClose} role="dialog" aria-modal="true" aria-label={title}
            onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
            <form className={`w-full max-w-md rounded-2xl bg-white shadow-2xl ${modalPanelCls(isVisible)}`} onSubmit={(e) => { e.preventDefault(); if (!invalid) close(() => onSubmit(vals)); }}>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
                    <p className="text-sm font-bold text-slate-800">{title}</p>
                    <button type="button" onClick={close} aria-label="Chiudi" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"><X size={16} /></button>
                </div>
                <div className="grid grid-cols-2 gap-3 px-5 py-4">
                    {fields.map((f, i) => (
                        <label key={f.key} className={`block ${f.span === 2 ? "col-span-2" : ""}`}>
                            <span className="mb-1 block text-xs font-semibold text-slate-500">{f.label}{f.unit && <span className="ml-1 font-normal text-slate-400">[{f.unit}]</span>}</span>
                            {f.type === "select" ? (
                                <select ref={i === 0 ? firstRef : undefined} value={vals[f.key]} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} className={`${field} cursor-pointer bg-white`}>
                                    {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                                </select>
                            ) : (
                                <input ref={i === 0 ? firstRef : undefined} type={f.type} step={f.step ?? "any"} value={vals[f.key]}
                                    onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} className={`${field} ${f.type === "number" ? "tabular-nums" : ""}`} />
                            )}
                        </label>
                    ))}
                    {note && <p className="col-span-2 text-[11px] leading-4 text-slate-500">{note}</p>}
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
                    <button type="button" onClick={close} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Annulla</button>
                    <button type="submit" disabled={invalid} className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-40">{submit}</button>
                </div>
            </form>
        </div>
    );
}

// finestra di conferma (eliminazioni): Invio conferma, Esc o clic fuori annulla
export function ConfirmModal({ title, text, yes = "Conferma", onYes, onClose }) {
    const { isVisible, close, finishClose } = useModalTransition(onClose);
    const yesRef = useRef(null);
    useEffect(() => {
        yesRef.current?.focus();
        const onKey = (e) => { if (e.key === "Escape") close(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [close]);
    return toModalRoot(
        <div className={`fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/30 p-4 ${modalBackdropCls(isVisible)}`} onTransitionEnd={finishClose} role="alertdialog" aria-modal="true" aria-label={title}
            onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
            <div className={`w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl ${modalPanelCls(isVisible)}`}>
                <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600"><Trash2 size={17} /></span>
                    <div>
                        <p className="text-sm font-bold text-slate-800">{title}</p>
                        {text && <p className="mt-1 text-xs leading-5 text-slate-500">{text}</p>}
                    </div>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={close} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">Annulla</button>
                    <button ref={yesRef} type="button" onClick={() => close(() => { onYes(); onClose(); })} className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700">{yes}</button>
                </div>
            </div>
        </div>
    );
}

// barra in cima alle pagine di trave e pilastro: torna all'elenco della struttura
export function PageBar({ onBack, crumbs, sub: subtitle, onDelete = null, deleteLabel = "Elimina" }) {
    // sticky subito sotto l'intestazione fissa della pagina (titolo «Struttura»):
    // insieme restano in cima all'area che scorre
    return (
        <div className="sticky z-20 bg-slate-100 pb-1" style={{ top: "var(--tool-header-h, 0px)" }}>
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
                    <ArrowLeft size={14} /> Struttura
                </button>
                <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-800">{crumbs.join(" › ")}</p>
                    {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
                </div>
                {onDelete && (
                    <button type="button" onClick={onDelete} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50">
                        <Trash2 size={14} /> {deleteLabel}
                    </button>
                )}
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// PANNELLO LATERALE dei dati della trave: le modifiche si vedono subito nei disegni
// ---------------------------------------------------------------------------
export function EditDrawer({ title, subtitle = "Sezione, schema statico, carichi e combinazioni: i disegni si aggiornano subito.", onClose, children }) {
    const { isVisible, close, finishClose } = useModalTransition(onClose);
    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape") close(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [close]);
    return toModalRoot(
        <div className={`fixed inset-0 z-50 ${modalBackdropCls(isVisible)}`} onTransitionEnd={finishClose} role="dialog" aria-modal="true" aria-label={title}>
            {/* sfondo trasparente: i diagrammi restano visibili e cliccando fuori si chiude */}
            <div className="absolute inset-0 bg-slate-900/10" onClick={close} />
            <aside className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-slate-200 bg-slate-50 shadow-2xl ${drawerPanelCls(isVisible)}`}>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
                    <div>
                        <p className="text-sm font-bold text-slate-800">{title}</p>
                        <p className="text-[11px] text-slate-500">{subtitle}</p>
                    </div>
                    <button type="button" onClick={close} aria-label="Chiudi" title="Chiudi (Esc)" className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"><X size={18} /></button>
                </div>
                <div className="scroll-thin flex-1 space-y-4 py-4 pl-4 pr-3">{children}</div>
            </aside>
        </div>
    );
}

// ---------------------------------------------------------------------------
// PRIMITIVI UI
// ---------------------------------------------------------------------------
export function Card({ title, subtitle = null, right, children }) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {(title || right) && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    {title && <div className="min-w-0"><h3 className="text-sm font-bold text-slate-800">{title}</h3>{subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}</div>}
                    {right}
                </div>
            )}
            {children}
        </section>
    );
}
export function IconBtn({ children, onClick, title }) {
    return <button type="button" onClick={onClick} title={title} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">{children}</button>;
}
export function MiniBtn({ children, onClick, title }) {
    return <button type="button" onClick={onClick} title={title} aria-label={title} className="ml-1 rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800">{children}</button>;
}
export function Status({ ok, text }) {
    return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}{sub(text)}</span>;
}
export function Legend({ items }) {
    return (
        <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
            {items.map(([c, l, dash]) => <span key={l} className="inline-flex items-center gap-1.5"><span className="inline-block w-5 border-t-2" style={{ borderColor: c, borderStyle: dash ? "dashed" : "solid" }} />{sub(l)}</span>)}
        </div>
    );
}
export function NumField({ label, unit, value, onChange, small = false }) {
    return (
        <label className="block">
            <span className={`mb-1 block font-semibold text-slate-500 ${small ? "text-[11px]" : "text-xs"}`}>{sub(label)}{unit && <span className="ml-1 font-normal text-slate-400">[{unit}]</span>}</span>
            <input type="number" step="any" value={value} onChange={(e) => onChange(num(e.target.value))}
                className={`w-full rounded-xl border border-slate-200 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100 ${small ? "px-2 py-1 text-xs" : "px-3 py-2 text-sm"}`} />
        </label>
    );
}
export function TextField({ label, value, onChange }) {
    return (
        <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>
            <input value={value} onChange={(e) => onChange(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100" />
        </label>
    );
}
export function SelField({ label, value, onChange, options }) {
    return (
        <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>
            <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100">
                {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
        </label>
    );
}

export const SubT = ({ children }) => <tspan baselineShift="-0.12em" fontSize="70%">{children}</tspan>;

// ---------------------------------------------------------------------------
// CURSORE DI SEZIONE: slider e input per spostare la sezione attiva (o la
// posizione di una nuova), oltre al clic sui disegni
// ---------------------------------------------------------------------------
export function CursorMark({ X, x, isNew, y1, y2 }) {
    const xs = X(x);
    return (
        <g pointerEvents="none">
            <line x1={xs} x2={xs} y1={y1} y2={y2} stroke={C_CUR} strokeWidth="2" strokeOpacity="0.8" strokeDasharray={isNew ? "6 3" : undefined} />
            <path d={`M${xs - 6},${y1 - 9} h12 l-6,8 Z`} fill={C_CUR} />
        </g>
    );
}
