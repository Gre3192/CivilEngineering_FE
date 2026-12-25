// src/project/useProject.js
//
// Collegamenti fra il progetto e l'interfaccia: hook di lettura dello store, avvisi
// (toast), comandi del menu File (eseguiti da ProjectRuntime, che chiede di salvare
// le modifiche quando serve) e richiesta di installazione dell'app.

import { useSyncExternalStore } from "react";
import { getState, subscribe } from "./projectStore";

export const useProject = () => useSyncExternalStore(subscribe, getState);

/* ------------------------------ avvisi ------------------------------ */
let toasts = [];
const toastListeners = new Set();
const emitToasts = () => toastListeners.forEach((l) => l());
export function notify(text, kind = "info") {
    const id = Math.random().toString(36).slice(2);
    toasts = [...toasts, { id, text, kind }];
    emitToasts();
    setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emitToasts(); }, kind === "error" ? 7000 : 3500);
}
export const useToasts = () => useSyncExternalStore((l) => { toastListeners.add(l); return () => toastListeners.delete(l); }, () => toasts);

/* ------------------------- comandi del menu File -------------------- */
let handler = null;
export const setActionHandler = (h) => { handler = h; };
// "new" | "open" | "save" | "saveAs" | "recent" (con il file recente)
export const runAction = (kind, payload) => handler?.(kind, payload);

/* ----------------------- installazione dell'app --------------------- */
let installEvt = null;
const installListeners = new Set();
export function setInstallPrompt(e) { installEvt = e; installListeners.forEach((l) => l()); }
export const useInstallPrompt = () => useSyncExternalStore((l) => { installListeners.add(l); return () => installListeners.delete(l); }, () => installEvt);
export async function promptInstall() {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice.catch(() => null);
    setInstallPrompt(null);
}
