// src/components/actions/wind/windUi.jsx
//
// Pezzi comuni delle schede del vento: tabella dei coefficienti con le
// pressioni, pulsanti a segmenti, colori dei coefficienti.

export function Segmented({ value, onChange, options, size = "sm" }) {
    return (
        <div className={`inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5 font-semibold ${size === "sm" ? "text-[11px]" : "text-xs"}`}>
            {options.map(([v, l, title]) => (
                <button key={v} type="button" title={title} onClick={() => onChange(v)}
                    className={`rounded-md px-2 py-1 transition ${v === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
            ))}
        </div>
    );
}

export function FieldNote({ children }) {
    return <p className="text-[10px] leading-4 text-slate-400">{children}</p>;
}

// tabella di risultati: colonne {key, label, align}; righe di oggetti
export function DataTable({ cols, rows, dense = false }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px] tabular-nums">
                <thead>
                    <tr className="text-slate-500">
                        {cols.map((c) => (
                            <th key={c.key} className={`border-b border-slate-200 px-1.5 py-1 font-semibold ${c.align === "left" ? "text-left" : "text-right"} ${c.w ?? ""}`}>{c.label}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r, i) => (
                        <tr key={r.key ?? i} className={r.hl ? "bg-emerald-50/60" : ""}>
                            {cols.map((c) => (
                                <td key={c.key} className={`border-b border-slate-100 px-1.5 ${dense ? "py-0.5" : "py-1"} ${c.align === "left" ? "text-left text-slate-600" : "text-right text-slate-700"} ${c.strong ? "font-semibold text-slate-900" : ""}`}>
                                    {r[c.key]}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// più valori impilati (alternative di segno)
export const Stack = ({ items }) => (
    <span className="inline-flex flex-col items-end leading-4">{items.map((t, i) => <span key={i}>{t}</span>)}</span>
);
