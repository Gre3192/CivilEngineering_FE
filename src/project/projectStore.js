// src/project/projectStore.js
//
// Progetto aperto (modello «a documento», come un programma CAD): un solo progetto
// alla volta, con le strutture in calcestruzzo e in acciaio (piani, travi, pilastri).
// Il progetto si salva in un file .cep sul PC (vedi fileAccess.js); in più una copia
// di sicurezza resta nel browser (localStorage), così una chiusura improvvisa non
// fa perdere il lavoro. Store esterno a React, letto con useSyncExternalStore.

export const PROJECT_EXT = ".cep";
export const PROJECT_FORMAT = "civil-engineering-project";
export const PROJECT_VERSION = 1;
const AUTOSAVE_KEY = "ce-project-v1";
// vecchie chiavi (prima dei progetti): si importano una volta nel primo progetto
const LEGACY = {
    concrete: { floors: "ce-floors-v1", beams: "ce-beams-v1", columns: "ce-columns-v1" },
    steel: { floors: "ce-steel-floors-v1", beams: "ce-steel-beams-v1", columns: "ce-steel-columns-v1" },
};
export const STRUCTURE_KINDS = ["concrete", "steel"];
const emptySlice = () => ({ floors: [], beams: [], columns: [] });
export const emptyData = () => ({ concrete: emptySlice(), steel: emptySlice() });
export const DEFAULT_NAME = "Nuovo progetto";

const readJson = (key) => { try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch { return null; } };
const sliceOk = (s) => s && Array.isArray(s.floors) && Array.isArray(s.beams) && Array.isArray(s.columns);
function normalizeData(d) {
    const out = emptyData();
    for (const k of STRUCTURE_KINDS) if (sliceOk(d?.[k])) out[k] = { floors: d[k].floors, beams: d[k].beams, columns: d[k].columns };
    return out;
}

// identificativo del progetto nell'elenco dei progetti (fileAccess.js)
export const newProjectId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function initialState() {
    const saved = readJson(AUTOSAVE_KEY);
    if (saved && saved.data) {
        const data = normalizeData(saved.data);
        return {
            name: saved.name || DEFAULT_NAME, fileName: saved.fileName ?? null, handle: null,
            data, dirty: !!saved.dirty, savedJson: saved.dirty ? null : JSON.stringify(data), rev: 1, savedAt: saved.savedAt ?? null,
            projectId: saved.projectId ?? newProjectId(),
        };
    }
    // primo avvio con i progetti: le strutture già presenti nel browser diventano il progetto
    const data = emptyData();
    let any = false;
    for (const k of STRUCTURE_KINDS) {
        for (const part of ["floors", "beams", "columns"]) {
            const v = readJson(LEGACY[k][part]);
            if (Array.isArray(v)) { data[k][part] = v; if (v.length) any = true; }
        }
    }
    return { name: DEFAULT_NAME, fileName: null, handle: null, data, dirty: any, savedJson: any ? null : JSON.stringify(data), rev: 1, savedAt: null, projectId: newProjectId() };
}

let state = initialState();
const listeners = new Set();
const emit = () => { for (const l of listeners) l(); };
export const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const getState = () => state;

// copia di sicurezza nel browser (rinviata di poco per non scrivere a ogni tasto)
let timer = null;
function autosave() {
    clearTimeout(timer);
    timer = setTimeout(() => {
        try { localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ projectId: state.projectId, name: state.name, fileName: state.fileName, dirty: state.dirty, savedAt: state.savedAt, data: state.data })); }
        catch { /* memoria non disponibile */ }
    }, 300);
}
function set(patch) { state = { ...state, ...patch }; emit(); autosave(); }

export const getSlice = (kind) => state.data[kind] ?? emptySlice();
// aggiornamento di una struttura: lo stato cambia solo se i dati cambiano davvero
export function setSlice(kind, slice) {
    const cur = state.data[kind];
    if (cur && cur.floors === slice.floors && cur.beams === slice.beams && cur.columns === slice.columns) return;
    const data = { ...state.data, [kind]: slice };
    const json = JSON.stringify(data);
    if (json === JSON.stringify(state.data)) { state = { ...state, data }; return; }
    set({ data, dirty: json !== state.savedJson });
}

export function renameProject(name) { const n = String(name).trim(); if (n && n !== state.name) set({ name: n, dirty: true }); }

export function newProject() {
    const data = emptyData();
    set({ name: DEFAULT_NAME, fileName: null, handle: null, data, dirty: false, savedJson: JSON.stringify(data), rev: state.rev + 1, savedAt: null, projectId: newProjectId() });
}

// apertura: dati letti da un file (parseProjectText) con il riferimento al file
export function loadProject({ name, data }, { handle = null, fileName = null, id = null, savedAt = null } = {}) {
    const d = normalizeData(data);
    set({ name: name || DEFAULT_NAME, fileName, handle, data: d, dirty: false, savedJson: JSON.stringify(d), rev: state.rev + 1, savedAt, projectId: id ?? newProjectId() });
}

export function markSaved({ handle = state.handle, fileName = state.fileName, name = state.name } = {}) {
    set({ handle, fileName, name, dirty: false, savedJson: JSON.stringify(state.data), savedAt: new Date().toISOString() });
}

// contenuto del file di progetto
export function serializeProject() {
    return JSON.stringify({
        format: PROJECT_FORMAT, version: PROJECT_VERSION, app: "Ingegneria Civile Strutturale",
        name: state.name, savedAt: new Date().toISOString(),
        structures: state.data,
    }, null, 2);
}

// lettura di un file: progetto .cep o vecchia esportazione della struttura in c.a.
export function parseProjectText(text, fileName = "") {
    let obj;
    try { obj = JSON.parse(text); } catch { throw new Error("Il file non è un progetto valido (JSON non leggibile)."); }
    const base = fileName.replace(/\.(cep|json)$/i, "") || DEFAULT_NAME;
    if (obj?.format === PROJECT_FORMAT) {
        if ((obj.version ?? 1) > PROJECT_VERSION) throw new Error("Il progetto è stato salvato con una versione più recente del programma.");
        // progetto mai rinominato: prende il nome del file
        return { name: obj.name && obj.name !== DEFAULT_NAME ? obj.name : base, data: normalizeData(obj.structures) };
    }
    // esportazione JSON della pagina Struttura ({ floors, beams, columns } o solo l'elenco delle travi)
    const beams = Array.isArray(obj) ? obj : obj?.beams;
    if (Array.isArray(beams) && (!beams.length || beams[0]?.spans)) {
        const data = emptyData();
        const steel = beams.length && beams.every((b) => b.kind === "steel");
        data[steel ? "steel" : "concrete"] = { floors: Array.isArray(obj?.floors) ? obj.floors : [], beams, columns: Array.isArray(obj?.columns) ? obj.columns : [] };
        return { name: base, data };
    }
    throw new Error("Il file non contiene un progetto di questo programma.");
}

// riepilogo per i menu
export function projectSummary(data = state.data) {
    if (!data?.concrete || !data?.steel) return { beams: 0, columns: 0, floors: 0 };
    const c = data.concrete, s = data.steel;
    return { beams: c.beams.length + s.beams.length, columns: c.columns.length + s.columns.length, floors: c.floors.length + s.floors.length };
}
