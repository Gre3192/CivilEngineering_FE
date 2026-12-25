// src/ui/layout/DisciplineLayout.jsx
//
// Layout delle rotte di materia: sidebar dinamica + navbar + area contenuto.
// Se la materia in URL non esiste, reindirizza alla home.
//
// Da desktop (>= lg) la sidebar è fissa a sinistra (estesa o compressa a
// icone); sotto lg diventa un pannello a scomparsa sopra al contenuto, chiuso
// di default e richiuso automaticamente al cambio di pagina.

import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import DisciplineSidebar from "./DisciplineSidebar";
import DisciplineNavbar from "./DisciplineNavbar";
import { getDiscipline, getTool } from "../../config/disciplines";

const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

export default function DisciplineLayout() {
    // useParams espone anche i parametri delle rotte figlie (toolId).
    const { disciplineId, toolId } = useParams();
    const { pathname } = useLocation();
    // la sidebar parte chiusa (su desktop resta la barra stretta con le icone)
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);

    // la pagina non scorre: scorre solo l'area del contenuto sotto la navbar
    // (la sua barra parte sotto la navigazione); ripristino uscendo dal layout
    useEffect(() => {
        const html = document.documentElement;
        const prev = html.style.overflowY;
        html.style.overflowY = "hidden";
        return () => { html.style.overflowY = prev; };
    }, []);

    // su schermi stretti la sidebar si chiude quando si cambia pagina
    // (confronto con il percorso precedente durante il render, senza effetto)
    const [prevPath, setPrevPath] = useState(pathname);
    if (prevPath !== pathname) {
        setPrevPath(pathname);
        if (!isDesktop()) setIsSidebarOpen(false);
    }

    const discipline = getDiscipline(disciplineId);

    if (!discipline) {
        return <Navigate to="/" replace />;
    }

    const tool = toolId ? getTool(disciplineId, toolId) : null;

    function handleToggleSidebar() {
        setIsSidebarOpen((prev) => !prev);
    }

    return (
        <div className="min-h-screen bg-slate-100">
            <DisciplineSidebar
                discipline={discipline}
                isOpen={isSidebarOpen}
                onToggle={handleToggleSidebar}
            />

            {/* sfondo che chiude la sidebar aperta sopra il contenuto (solo schermi stretti) */}
            {isSidebarOpen && (
                <button
                    type="button"
                    aria-label="Chiudi menu"
                    onClick={() => setIsSidebarOpen(false)}
                    className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
                />
            )}

            <DisciplineNavbar
                discipline={discipline}
                tool={tool}
                isSidebarOpen={isSidebarOpen}
                onToggleSidebar={handleToggleSidebar}
            />

            {/* area del contenuto: fissa sotto la navbar, con la propria barra di scorrimento */}
            <main
                className={`
                    page-scroll fixed inset-x-0 bottom-0 top-16 transition-all duration-300
                    ${isSidebarOpen ? "lg:left-64" : "lg:left-20"}
                `}
            >
                <div className="p-4 sm:p-6">
                    {/* Le pagine figlie ricevono materia via context dell'Outlet; la
                        chiave sul percorso fa ripartire l'animazione a ogni cambio pagina */}
                    <div key={pathname} className="page-enter">
                        <Outlet context={{ discipline }} />
                    </div>
                </div>
            </main>
        </div>
    );
}
