// src/project/ProjectRuntime.jsx
//
// Servizi globali del progetto, montati una volta in App: scorciatoie da tastiera
// (Ctrl+S, Ctrl+Maiusc+S, Ctrl+O, Ctrl+Alt+N), richiesta di salvataggio prima di
// chiudere o cambiare progetto, titolo della finestra, file aperti dal sistema
// (app installata), richiesta di installazione, avvisi.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info, Save } from "lucide-react";
import { modalBackdropCls, modalPanelCls, useModalTransition } from "../ui/useModalTransition";
import { getState, newProject } from "./projectStore";
import { openLaunchedFile, openLibraryEntry, openProjectDialog, saveProject, saveProjectAs } from "./fileAccess";
import { notify, setActionHandler, setInstallPrompt, useProject, useToasts } from "./useProject";

const toRoot = (node) => createPortal(node, document.getElementById("modal-root") ?? document.body);

export default function ProjectRuntime() {
    const st = useProject();
    const [ask, setAsk] = useState(null);         // { name, resolve } finestra «salvare le modifiche?»
    const busy = useRef(false);

    // comandi del menu File, con la domanda sulle modifiche non salvate
    useEffect(() => {
        const askSave = () => new Promise((resolve) => setAsk({ name: getState().name, resolve }));
        const guard = async (fn) => {
            if (getState().dirty) {
                const choice = await askSave();
                if (choice === "cancel") return false;
                if (choice === "save" && !(await saveProject())) return false;
            }
            await fn();
            return true;
        };
        // esito: true se il comando è andato a buon fine (es. progetto aperto), false se annullato o fallito
        const run = async (kind, payload) => {
            if (busy.current) return false;
            busy.current = true;
            try {
                if (kind === "new") { const ok = await guard(async () => newProject()); if (ok) notify("Nuovo progetto vuoto."); return ok; }
                if (kind === "open") {
                    let p = null;
                    const ok = await guard(async () => { p = await openProjectDialog(); if (p) notify(`Aperto «${p.name}».`, "ok"); });
                    return ok && !!p;
                }
                if (kind === "entry") {
                    if (payload.id === getState().projectId) return true;          // già aperto
                    let r = null;
                    const ok = await guard(async () => { r = await openLibraryEntry(payload); });
                    if (r) notify(r.fromCopy ? `Aperto «${r.p.name}» dalla copia dell'ultimo salvataggio: il file non è raggiungibile, «Salva» chiederà dove salvarlo.` : `Aperto «${r.p.name}».`, r.fromCopy ? "info" : "ok");
                    return ok && !!r;
                }
                if (kind === "launch") { return await guard(async () => { const p = await openLaunchedFile(payload); notify(`Aperto «${p.name}».`, "ok"); }); }
                if (kind === "save") { const ok = await saveProject(); if (ok) notify(`Salvato «${getState().fileName ?? getState().name}».`, "ok"); return ok; }
                if (kind === "saveAs") { const ok = await saveProjectAs(); if (ok) notify(`Salvato «${getState().fileName ?? getState().name}».`, "ok"); return ok; }
                return false;
            } catch (e) {
                notify(e?.message || "Operazione non riuscita.", "error");
                return false;
            } finally { busy.current = false; }
        };
        setActionHandler(run);
        // scorciatoie (Ctrl+N è riservato dal browser: nuovo progetto con Ctrl+Alt+N)
        const onKey = (e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            const k = e.key.toLowerCase();
            if (k === "s") { e.preventDefault(); run(e.shiftKey ? "saveAs" : "save"); }
            else if (k === "o") { e.preventDefault(); run("open"); }
            else if (k === "n" && e.altKey) { e.preventDefault(); run("new"); }
        };
        window.addEventListener("keydown", onKey);
        // app installata: file .cep aperti con doppio clic
        if ("launchQueue" in window) {
            window.launchQueue.setConsumer((params) => { if (params.files?.length) run("launch", params.files[0]); });
        }
        const onInstall = (e) => { e.preventDefault(); setInstallPrompt(e); };
        const onInstalled = () => { setInstallPrompt(null); notify("App installata: ora i file .cep si aprono con doppio clic.", "ok"); };
        window.addEventListener("beforeinstallprompt", onInstall);
        window.addEventListener("appinstalled", onInstalled);
        return () => {
            setActionHandler(null);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("beforeinstallprompt", onInstall);
            window.removeEventListener("appinstalled", onInstalled);
        };
    }, []);

    // chiusura della finestra con modifiche non salvate
    useEffect(() => {
        const onUnload = (e) => { if (getState().dirty) { e.preventDefault(); e.returnValue = ""; } };
        window.addEventListener("beforeunload", onUnload);
        return () => window.removeEventListener("beforeunload", onUnload);
    }, []);

    // titolo della finestra: nome del progetto, • se ci sono modifiche
    useEffect(() => { document.title = `${st.dirty ? "• " : ""}${st.name} — Ingegneria Civile`; }, [st.name, st.dirty]);

    return (
        <>
            {ask && <SaveChangesModal name={ask.name} onChoose={(c) => { ask.resolve(c); }} onClose={() => setAsk(null)} />}
            <Toasts />
        </>
    );
}

// «Salvare le modifiche a …?»: Salva / Non salvare / Annulla
function SaveChangesModal({ name, onChoose, onClose }) {
    const chosen = useRef(null);
    const { isVisible, close, finishClose } = useModalTransition(() => { onChoose(chosen.current ?? "cancel"); onClose(); });
    const pick = (c) => { chosen.current = c; close(); };
    const saveRef = useRef(null);
    useEffect(() => {
        saveRef.current?.focus();
        const onKey = (e) => { if (e.key === "Escape") pick("cancel"); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return toRoot(
        <div className={`fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/30 p-4 ${modalBackdropCls(isVisible)}`} onTransitionEnd={finishClose} role="alertdialog" aria-modal="true" aria-label="Modifiche non salvate"
            onMouseDown={(e) => { if (e.target === e.currentTarget) pick("cancel"); }}>
            <div className={`w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl ${modalPanelCls(isVisible)}`}>
                <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600"><Save size={17} /></span>
                    <div>
                        <p className="text-sm font-bold text-slate-800">Salvare le modifiche a «{name}»?</p>
                        <p className="mt-1 text-xs leading-5 text-slate-500">Il progetto contiene modifiche non salvate nel file. Se non le salvi andranno perse.</p>
                    </div>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={() => pick("cancel")} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Annulla</button>
                    <button type="button" onClick={() => pick("discard")} className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50">Non salvare</button>
                    <button ref={saveRef} type="button" onClick={() => pick("save")} className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-sky-700">Salva</button>
                </div>
            </div>
        </div>
    );
}

function Toasts() {
    const list = useToasts();
    if (!list.length) return null;
    return toRoot(
        <div className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" role="status" aria-live="polite">
            {list.map((t) => (
                <div key={t.id} className={`svg-pop pointer-events-auto flex items-start gap-2 rounded-xl border px-3 py-2 text-sm shadow-lg ${t.kind === "error" ? "border-red-200 bg-red-50 text-red-800" : t.kind === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700"}`}>
                    {t.kind === "error" ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : t.kind === "ok" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <Info size={16} className="mt-0.5 shrink-0" />}
                    <span className="min-w-0 flex-1">{t.text}</span>
                </div>
            ))}
        </div>
    );
}
