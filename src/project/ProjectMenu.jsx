// src/project/ProjectMenu.jsx
//
// Menu «File» nella barra in alto: nome del progetto (• se ci sono modifiche non
// salvate, clic per rinominarlo), Nuovo, Apri, Salva, Salva con nome, progetti recenti,
// installazione dell'app.

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Clock, Download, FilePlus2, FolderOpen, Pencil, Save, SaveAll } from "lucide-react";
import { canUseFileSystem, listLibrary } from "./fileAccess";
import { projectSummary, renameProject } from "./projectStore";
import { promptInstall, runAction, useInstallPrompt, useProject } from "./useProject";

const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
const KEY = isMac ? "⌘" : "Ctrl+";
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function ProjectMenu() {
    const st = useProject();
    const install = useInstallPrompt();
    const [open, setOpen] = useState(false);
    const [recent, setRecent] = useState([]);
    const [renaming, setRenaming] = useState(null);
    const ref = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        let alive = true;
        listLibrary().then((r) => { if (alive) setRecent(r.filter((e) => e.id !== st.projectId).slice(0, 6)); });
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
        document.addEventListener("mousedown", onDown);
        window.addEventListener("keydown", onKey);
        return () => { alive = false; document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
    }, [open, st.projectId]);
    const act = (kind, payload) => { setOpen(false); runAction(kind, payload); };
    const sum = projectSummary(st.data);
    const item = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-700 transition hover:bg-slate-100";
    const kbd = (t) => <span className="ml-auto text-[11px] text-slate-400">{t}</span>;
    return (
        <div ref={ref} className="relative">
            <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
                title={st.fileName ? `File: ${st.fileName}` : "Progetto non ancora salvato in un file"}
                className="flex max-w-[16rem] items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm shadow-sm transition hover:bg-slate-50">
                <span className="rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">File</span>
                <span className="truncate font-semibold text-slate-800">{st.name}</span>
                {st.dirty && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" title="Modifiche non salvate" />}
                <ChevronDown size={14} className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
            </button>
            {open && (
                <div role="menu" className="svg-pop absolute right-0 top-full z-50 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" style={{ transformOrigin: "top right" }}>
                    <div className="mb-1 rounded-xl bg-slate-50 px-3 py-2">
                        {renaming !== null ? (
                            <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} aria-label="Nome del progetto"
                                onKeyDown={(e) => { if (e.key === "Enter") { renameProject(renaming); setRenaming(null); } if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }}
                                onBlur={() => { renameProject(renaming); setRenaming(null); }}
                                className="w-full rounded-md border border-sky-300 px-2 py-0.5 text-sm font-semibold outline-none ring-2 ring-sky-100" />
                        ) : (
                            <button type="button" onClick={() => setRenaming(st.name)} className="group flex w-full items-center gap-1.5 text-left" title="Rinomina il progetto">
                                <span className="truncate text-sm font-bold text-slate-800">{st.name}</span>
                                <Pencil size={12} className="shrink-0 text-slate-400 group-hover:text-sky-600" />
                            </button>
                        )}
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {st.fileName ? st.fileName : "Non ancora salvato in un file"}{st.dirty ? " · modifiche non salvate" : st.savedAt ? " · salvato" : ""}
                        </p>
                        <p className="text-[11px] text-slate-400">{plural(sum.floors, "piano", "piani")} · {plural(sum.beams, "trave", "travi")} · {plural(sum.columns, "pilastro", "pilastri")}</p>
                    </div>
                    <button type="button" role="menuitem" onClick={() => act("new")} className={item}><FilePlus2 size={15} className="text-slate-500" /> Nuovo progetto {kbd(`${KEY}Alt+N`)}</button>
                    <button type="button" role="menuitem" onClick={() => act("open")} className={item}><FolderOpen size={15} className="text-slate-500" /> Apri… {kbd(`${KEY}O`)}</button>
                    <button type="button" role="menuitem" onClick={() => act("save")} className={item}><Save size={15} className="text-slate-500" /> Salva {kbd(`${KEY}S`)}</button>
                    <button type="button" role="menuitem" onClick={() => act("saveAs")} className={item}><SaveAll size={15} className="text-slate-500" /> Salva con nome… {kbd(`${KEY}Maiusc+S`)}</button>
                    {recent.length > 0 && (
                        <div className="mt-1 border-t border-slate-100 pt-1">
                            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Recenti</p>
                            {recent.map((r) => (
                                <div key={r.id} className="group flex items-center">
                                    <button type="button" role="menuitem" onClick={() => act("entry", r)} className={`${item} min-w-0`} title={r.fileName ?? r.name}>
                                        <Clock size={14} className="shrink-0 text-slate-400" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate">{r.name}</span>
                                            <span className="block truncate text-[10px] text-slate-400">{r.fileName ?? "solo nel programma"} · {new Date(r.openedAt).toLocaleDateString("it-IT")}</span>
                                        </span>
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                    {install && (
                        <div className="mt-1 border-t border-slate-100 pt-1">
                            <button type="button" onClick={() => { setOpen(false); promptInstall(); }} className={item}><Download size={15} className="text-sky-600" /> Installa l'app sul computer</button>
                        </div>
                    )}
                    {!canUseFileSystem() && (
                        <p className="mt-1 border-t border-slate-100 px-2.5 pt-2 text-[11px] leading-4 text-slate-500">
                            Questo browser non permette di riscrivere un file: «Salva» scarica una copia .cep. Con Chrome o Edge il file si sovrascrive come in un CAD.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
