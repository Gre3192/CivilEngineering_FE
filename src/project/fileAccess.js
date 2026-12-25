// src/project/fileAccess.js
//
// File di progetto sul PC ed elenco dei progetti, senza server:
//   - Chrome/Edge: File System Access API. «Salva» riscrive lo stesso file (come in un
//     CAD), «Salva con nome» chiede dove;
//   - altri browser: «Apri» da selezione del file, «Salva» scarica il file .cep;
//   - app installata: i file .cep aperti dal sistema arrivano dalla launchQueue;
//   - elenco dei progetti (IndexedDB): per ogni progetto salvato o aperto il
//     riferimento al file (se il browser lo consente) e una copia dei dati all'ultimo
//     salvataggio, così l'elenco funziona in ogni browser e un progetto si riapre
//     anche se il file è stato spostato.

import { PROJECT_EXT, getState, loadProject, markSaved, parseProjectText, serializeProject } from "./projectStore";

export const canUseFileSystem = () => typeof window !== "undefined" && "showSaveFilePicker" in window && "showOpenFilePicker" in window;
const PICKER_TYPES = [{ description: "Progetto Ingegneria Civile (.cep)", accept: { "application/json": [PROJECT_EXT] } }];
const safeName = (n) => String(n || "progetto").replace(/[\\/:*?"<>|]+/g, "-").trim() || "progetto";

/* -------------------------- elenco dei progetti ---------------------- */
const DB = "ce-projects", STORE = "library";
function db() {
    return new Promise((res, rej) => {
        const r = indexedDB.open(DB, 2);
        r.onupgradeneeded = () => {
            const d = r.result;
            if (d.objectStoreNames.contains("recent")) d.deleteObjectStore("recent");   // vecchio elenco dei recenti
            if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: "id" });
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    });
}
async function tx(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
        const t = d.transaction(STORE, mode);
        const out = fn(t.objectStore(STORE));
        t.oncomplete = () => res(out?.result ?? out);
        t.onerror = () => rej(t.error);
    });
}
// progetti in elenco, dal più recente
export async function listLibrary() {
    try {
        const all = await tx("readonly", (s) => s.getAll());
        return (all ?? []).sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0));
    } catch { return []; }
}
export async function removeFromLibrary(id) { try { await tx("readwrite", (s) => s.delete(id)); } catch { /* niente */ } }
// voce del progetto aperto: dati all'ultimo salvataggio (o all'apertura)
async function upsertCurrent(handle = getState().handle) {
    const st = getState();
    try {
        const prev = await tx("readonly", (s) => s.get(st.projectId));
        await tx("readwrite", (s) => s.put({
            id: st.projectId, name: st.name, fileName: st.fileName ?? null, handle: handle ?? prev?.handle ?? null,
            data: st.data, savedAt: st.savedAt ?? prev?.savedAt ?? null, openedAt: Date.now(),
        }));
    } catch { /* elenco non disponibile */ }
}
// voce già presente per lo stesso file (per non duplicarla)
async function entryForHandle(handle) {
    for (const e of await listLibrary()) {
        if (e.handle && await e.handle.isSameEntry(handle).catch(() => false)) return e;
    }
    return null;
}

/* ------------------------------ apertura ---------------------------- */
async function openFromHandle(handle) {
    const file = await handle.getFile();
    const p = parseProjectText(await file.text(), file.name);
    const same = await entryForHandle(handle);
    loadProject(p, { handle, fileName: file.name, id: same?.id, savedAt: new Date(file.lastModified).toISOString() });
    await upsertCurrent(handle);
    return p;
}
async function ensurePermission(handle, mode = "readwrite") {
    const opts = { mode };
    if ((await handle.queryPermission?.(opts)) === "granted") return true;
    return (await handle.requestPermission?.(opts)) === "granted";
}

// «Apri…»: restituisce il progetto aperto, null se annullato; errore se il file non va
export async function openProjectDialog() {
    if (canUseFileSystem()) {
        let handle;
        try { [handle] = await window.showOpenFilePicker({ types: PICKER_TYPES, excludeAcceptAllOption: false, multiple: false }); }
        catch (e) { if (e?.name === "AbortError") return null; throw e; }
        return openFromHandle(handle);
    }
    // ripiego: selezione del file (senza poterlo poi sovrascrivere)
    const file = await new Promise((res) => {
        const inp = document.createElement("input");
        inp.type = "file"; inp.accept = `${PROJECT_EXT},.json,application/json`;
        inp.onchange = () => res(inp.files?.[0] ?? null);
        inp.oncancel = () => res(null);
        inp.click();
    });
    if (!file) return null;
    const p = parseProjectText(await file.text(), file.name);
    const same = (await listLibrary()).find((e) => !e.handle && e.fileName === file.name);
    loadProject(p, { fileName: file.name, id: same?.id, savedAt: new Date(file.lastModified).toISOString() });
    await upsertCurrent(null);
    return p;
}

// apertura dall'elenco: dal file (versione più recente) se raggiungibile, altrimenti
// dalla copia salvata nell'elenco. { p, fromCopy } oppure { already: true }
export async function openLibraryEntry(entry) {
    if (entry.id === getState().projectId) return { already: true, p: { name: getState().name } };
    if (entry.handle) {
        try {
            if (await ensurePermission(entry.handle)) {
                const file = await entry.handle.getFile();
                const p = parseProjectText(await file.text(), file.name);
                loadProject(p, { handle: entry.handle, fileName: file.name, id: entry.id, savedAt: new Date(file.lastModified).toISOString() });
                await upsertCurrent(entry.handle);
                return { p };
            }
        } catch (e) {
            if (!entry.data) {
                if (e?.name === "NotFoundError") throw new Error(`Il file «${entry.fileName}» non esiste più (spostato o eliminato).`, { cause: e });
                throw e;
            }
        }
    }
    if (!entry.data) throw new Error("Il progetto non è più disponibile.");
    // copia dell'ultimo salvataggio; il file (se c'era) non è raggiungibile: «Salva» chiederà dove
    loadProject({ name: entry.name, data: entry.data }, { fileName: entry.handle ? null : entry.fileName, id: entry.id, savedAt: entry.savedAt });
    await upsertCurrent(null);
    return { p: { name: entry.name }, fromCopy: !!entry.handle };
}
// file passati dal sistema all'app installata (doppio clic su un .cep)
export async function openLaunchedFile(handle) { return openFromHandle(handle); }

/* ----------------------------- salvataggio -------------------------- */
async function writeTo(handle) {
    if (!(await ensurePermission(handle))) throw new Error("Il browser non ha concesso di scrivere il file.");
    const w = await handle.createWritable();
    await w.write(serializeProject());
    await w.close();
}

// «Salva con nome…»: true se salvato, false se annullato
export async function saveProjectAs() {
    const st = getState();
    if (canUseFileSystem()) {
        let handle;
        try { handle = await window.showSaveFilePicker({ suggestedName: `${safeName(st.name)}${PROJECT_EXT}`, types: PICKER_TYPES }); }
        catch (e) { if (e?.name === "AbortError") return false; throw e; }
        await writeTo(handle);
        const name = st.name === "Nuovo progetto" ? handle.name.replace(/\.cep$/i, "") : st.name;
        markSaved({ handle, fileName: handle.name, name });
        await upsertCurrent(handle);
        return true;
    }
    // ripiego: download del file
    const blob = new Blob([serializeProject()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `${safeName(st.name)}${PROJECT_EXT}`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    markSaved({ fileName: a.download });
    await upsertCurrent(null);
    return true;
}
// «Salva»: sullo stesso file se c'è, altrimenti come «Salva con nome»
export async function saveProject() {
    const st = getState();
    if (st.handle) {
        await writeTo(st.handle);
        markSaved();
        await upsertCurrent(st.handle);
        return true;
    }
    return saveProjectAs();
}
