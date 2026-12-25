// src/project/ProjectsTool.jsx
//
// Elenco dei progetti (sidebar «Progetti»): i progetti salvati o aperti con il
// programma, con il progetto aperto in evidenza. Un clic apre il progetto (chiedendo
// di salvare le modifiche del progetto corrente) e porta alla sua Struttura.

import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronRight, FilePlus2, FileText, FolderOpen, HardDrive, Search, Trash2, X } from "lucide-react";
import { listLibrary, removeFromLibrary } from "./fileAccess";
import { runAction, useProject } from "./useProject";
import { ConfirmModal } from "../components/structure/ui";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const when = (t) => (t ? new Date(t).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
// riepilogo delle strutture di un progetto
function Contents({ data }) {
    const parts = [["c.a.", data?.concrete], ["acciaio", data?.steel]]
        .filter(([, s]) => s && (s.beams.length || s.columns.length))
        .map(([k, s]) => `${k}: ${plural(s.beams.length, "trave", "travi")}, ${plural(s.columns.length, "pilastro", "pilastri")}`);
    return <span>{parts.length ? parts.join(" · ") : "struttura vuota"}</span>;
}

export default function ProjectsTool() {
    const st = useProject();
    const { disciplineId } = useParams();
    const navigate = useNavigate();
    const [list, setList] = useState([]);
    const [query, setQuery] = useState("");
    const [ask, setAsk] = useState(null);
    // elenco aggiornato quando cambia il progetto aperto o viene salvato
    useEffect(() => {
        let alive = true;
        listLibrary().then((l) => { if (alive) setList(l); });
        return () => { alive = false; };
    }, [st.projectId, st.savedAt, st.name, st.fileName]);
    const goStructure = () => navigate(`/${disciplineId}/struttura`);
    const open = async (entry) => { if (await runAction("entry", entry)) goStructure(); };
    const q = query.trim().toLowerCase();
    const others = useMemo(() => list.filter((e) => e.id !== st.projectId && (!q || `${e.name} ${e.fileName ?? ""}`.toLowerCase().includes(q))), [list, st.projectId, q]);
    const remove = (e) => setAsk({
        title: `Togliere «${e.name}» dall'elenco?`,
        text: e.handle ? `Il file ${e.fileName} resta sul computer: potrai riaprirlo con «Apri da file».` : "Questo progetto non è in un file sul computer: togliendolo dall'elenco se ne perde l'ultima copia salvata. L'operazione non si può annullare.",
        yes: "Togli dall'elenco",
        onYes: async () => { await removeFromLibrary(e.id); setList((l) => l.filter((x) => x.id !== e.id)); },
    });

    return (
        <div className="space-y-4">
            {/* comandi */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <button type="button" onClick={async () => { if (await runAction("new")) goStructure(); }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700">
                    <FilePlus2 size={16} /> Nuovo progetto
                </button>
                <button type="button" onClick={async () => { if (await runAction("open")) goStructure(); }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
                    <FolderOpen size={16} /> Apri da file…
                </button>
                <label className="relative ml-auto block w-full sm:w-72">
                    <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca un progetto…" aria-label="Cerca un progetto"
                        className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-8 text-sm outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100" />
                    {query && <button type="button" onClick={() => setQuery("")} aria-label="Cancella la ricerca" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"><X size={14} /></button>}
                </label>
            </div>

            {/* progetto aperto */}
            <section>
                <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wide text-slate-400">Progetto aperto</p>
                <button type="button" onClick={goStructure}
                    className="group flex w-full items-center gap-4 rounded-2xl border border-sky-300 bg-white p-4 text-left shadow-sm ring-1 ring-sky-100 transition hover:shadow-md">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white"><FileText size={20} /></span>
                    <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                            <span className="truncate text-base font-bold text-slate-800">{st.name}</span>
                            {st.dirty && <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">modifiche non salvate</span>}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{st.fileName ?? "Non ancora salvato in un file"} · <Contents data={st.data} /></span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 transition group-hover:bg-sky-100">Struttura <ChevronRight size={14} /></span>
                </button>
            </section>

            {/* tutti i progetti */}
            <section>
                <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wide text-slate-400">
                    Progetti {list.length > 1 || (list.length === 1 && list[0].id !== st.projectId) ? `· ${others.length}${q ? " trovati" : ""}` : ""}
                </p>
                {others.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-8 text-center text-sm text-slate-500">
                        {q ? <>Nessun progetto trovato per «{query}».</> : <>Nessun altro progetto. I progetti compaiono qui dopo il primo salvataggio o quando li apri da file.</>}
                    </p>
                ) : (
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                        {others.map((e, i) => (
                            <div key={e.id} role="button" tabIndex={0} onClick={() => open(e)} onKeyDown={(ev) => { if (ev.key === "Enter") open(e); }}
                                className={`group flex cursor-pointer items-center gap-3 px-4 py-3 transition hover:bg-slate-50 ${i ? "border-t border-slate-100" : ""}`} title={`Apri ${e.name}`}>
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 group-hover:bg-sky-50 group-hover:text-sky-600"><FileText size={17} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-slate-800">{e.name}</span>
                                    <span className="block truncate text-[11px] text-slate-500">
                                        {e.handle ? <><HardDrive size={11} className="mr-1 inline -translate-y-px" />{e.fileName}</> : e.fileName ? `${e.fileName} (copia scaricata)` : "solo nel programma"} · <Contents data={e.data} />
                                    </span>
                                </span>
                                <span className="hidden shrink-0 text-right text-[11px] text-slate-400 sm:block">
                                    salvato {when(e.savedAt)}<br />aperto {when(e.openedAt)}
                                </span>
                                <button type="button" onClick={(ev) => { ev.stopPropagation(); remove(e); }} title="Togli dall'elenco" aria-label={`Togli ${e.name} dall'elenco`}
                                    className="shrink-0 rounded-md p-1.5 text-slate-400 opacity-50 transition hover:bg-slate-100 hover:text-red-600 group-hover:opacity-100"><Trash2 size={14} /></button>
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">Apri <ChevronRight size={12} /></span>
                            </div>
                        ))}
                    </div>
                )}
                <p className="mt-2 px-1 text-[11px] leading-4 text-slate-400">
                    L'elenco sta in questo browser: per ogni progetto ricorda il file sul computer (Chrome/Edge) e una copia dell'ultimo salvataggio,
                    che si usa se il file è stato spostato. Aprendo un progetto il programma propone di salvare le modifiche di quello aperto.
                </p>
            </section>
            {ask && <ConfirmModal {...ask} onClose={() => setAsk(null)} />}
        </div>
    );
}
