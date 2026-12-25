// src/config/disciplines.js
//
// Configurazione centrale dell'hub di ingegneria civile.
//
// Ogni "materia" (discipline) contiene una lista di "sezioni", ciascuna con i
// propri "strumenti" (tool). Home, sidebar, navbar e pagine si generano
// automaticamente da questa struttura: per aggiungere uno strumento basta
// aggiungere un oggetto qui sotto.
//
// NB sui colori: Tailwind analizza le classi staticamente, quindi gli accenti
// sono scritti come stringhe complete (niente `bg-${color}-500` dinamici).

import {
    Building2,
    Frame,
    TreePine,
    Wind,
    Shapes,
    SquarePen,
    Ruler,
    Anchor,
    Scissors,
    Layers,
    Combine,
    Wrench,
    Hammer,
    Snowflake,
    Activity,
    Calculator,
    Grid3x3,
    Columns3,
    Box,
    FileText,
    FolderOpen,
    Sigma,
    CircleDot,
} from "lucide-react";

import CadGeometryCanvas from "../components/CadGeometryCanvas";
import SectionDesignTool from "../components/concrete/SectionDesignTool";
import BeamsTool from "../components/concrete/BeamsTool";
import CoverCalcTool from "../components/concrete/CoverCalcTool";
import VerifySectionTool from "../components/concrete/VerifySectionTool";
import DomainFieldsTool from "../components/concrete/DomainFieldsTool";
import VerifyShearTool from "../components/concrete/VerifyShearTool";
import VerifyCrackTool from "../components/concrete/VerifyCrackTool";
import AnchorLapTool from "../components/concrete/AnchorLapTool";
import LoadAnalysisTool from "../components/actions/LoadAnalysisTool";
import LoadCombosTool from "../components/actions/LoadCombosTool";
import SnowLoadTool from "../components/actions/SnowLoadTool";
import WindLoadTool from "../components/actions/WindLoadTool";
import SeismicSpectrumTool from "../components/actions/SeismicSpectrumTool";
import WoodSLUTool from "../components/wood/WoodSLUTool";
import WoodSLETool from "../components/wood/WoodSLETool";
import WoodConnectionTool from "../components/wood/WoodConnectionTool";
import WoodTaperedBeamTool from "../components/wood/WoodTaperedBeamTool";
import WoodNotchBearingTool from "../components/wood/WoodNotchBearingTool";
import SteelAxialTool from "../components/steel/SteelAxialTool";
import SteelBendingShearTool from "../components/steel/SteelBendingShearTool";
import SteelBucklingTool from "../components/steel/SteelBucklingTool";
import SteelBoltTool from "../components/steel/SteelBoltTool";
import SteelWeldTool from "../components/steel/SteelWeldTool";
import SteelStructureTool from "../components/steel/SteelStructureTool";
import SteelClassTool from "../components/steel/SteelClassTool";
import ProjectsTool from "../project/ProjectsTool";
import MohrCircleTool from "../components/mechanics/MohrCircleTool";

// Icona di riserva usata se una voce non ne specifica una valida.
export const FALLBACK_ICON = Box;

export const DISCIPLINES = [
    {
        id: "calcestruzzo",
        name: "Calcestruzzo",
        tagline: "Progetto e verifica di sezioni in c.a.",
        description:
            "Strumenti per il progetto e la verifica di sezioni in cemento armato: geometria, armature, copriferri e stati limite.",
        icon: Building2,
        accent: {
            text: "text-sky-700",
            bg: "bg-sky-50",
            border: "border-sky-200",
            ring: "ring-sky-500",
            dot: "bg-sky-500",
            gradient: "from-sky-500 to-sky-700",
            softBg: "bg-sky-100",
        },
        sections: [
            {
                title: "Edificio",
                tools: [
                    {
                        id: "progetti",
                        name: "Elenco progetti",
                        project: true,
                        description: "I progetti salvati o aperti con il programma: un clic apre il progetto e la sua struttura.",
                        icon: FolderOpen,
                        status: "ready",
                        component: ProjectsTool,
                    },
                    {
                        id: "struttura",
                        name: "Struttura",
                        stickyHeader: true,   // titolo fisso in cima mentre scorre la pagina della trave
                        project: true,        // salvato nel file di progetto (.cep): sidebar «Progetti»
                        inSidebar: false,     // si entra dall'Elenco progetti (apertura di un progetto)
                        description:
                            "Piani, travi e pilastri dell'edificio: schema statico delle travi, reazioni, inviluppi di M e V anche traslati, sezioni da progettare e verificare in cascata.",
                        icon: Columns3,
                        status: "ready",
                        component: BeamsTool,
                    },
                ],
            },
            {
                title: "Sezioni",
                tools: [
                    {
                        id: "editor-geometria",
                        name: "Editor geometria",
                        description:
                            "Disegna la geometria della sezione (rettangoli, cerchi, poligoni) con snap, ortho e fori.",
                        icon: Shapes,
                        status: "ready",
                        component: CadGeometryCanvas,
                    },
                    {
                        id: "progetto-sezione",
                        name: "Progetto sezione",
                        description:
                            "Dimensionamento dell'armatura a pressoflessione (SLU) di una sezione rettangolare o a T in c.a.",
                        icon: SquarePen,
                        status: "ready",
                        component: SectionDesignTool,
                    },
                    {
                        id: "verifica-sezione",
                        name: "Verifica sezione",
                        description:
                            "Verifica a pressoflessione retta con dominio di resistenza M-N.",
                        icon: Grid3x3,
                        status: "ready",
                        component: VerifySectionTool,
                    },
                ],
            },
            {
                title: "Dettagli costruttivi",
                tools: [
                    {
                        id: "copriferro",
                        name: "Calcolo copriferro",
                        description:
                            "Determinazione del copriferro nominale in funzione di classe di esposizione e durabilità.",
                        icon: Ruler,
                        status: "ready",
                        component: CoverCalcTool,
                    },
                    {
                        id: "ancoraggi",
                        name: "Ancoraggi e sovrapposizioni",
                        description:
                            "Lunghezze di ancoraggio e di sovrapposizione delle barre.",
                        icon: Anchor,
                        status: "ready",
                        component: AnchorLapTool,
                    },
                ],
            },
            {
                title: "Stati limite di esercizio",
                tools: [
                    {
                        id: "fessurazione",
                        name: "Verifica a fessurazione",
                        description:
                            "Controllo dell'ampiezza delle fessure w_k (SLE) secondo NTC2018/EC2.",
                        icon: Activity,
                        status: "ready",
                        component: VerifyCrackTool,
                    },
                    {
                        id: "taglio",
                        name: "Verifica a taglio",
                        description:
                            "Verifica a taglio con traliccio ad inclinazione variabile (staffe e bielle).",
                        icon: Scissors,
                        status: "ready",
                        component: VerifyShearTool,
                    },
                ],
            },
            {
                // sezione temporanea: controllo delle formule del dominio M-N per campi
                title: "Laboratorio",
                tools: [
                    {
                        id: "dominio-campi",
                        name: "Dominio M-N per campi",
                        description:
                            "Costruzione del dominio M-N campo per campo con le formule degli appunti, con confronto numerico (temporaneo).",
                        icon: Layers,
                        status: "ready",
                        component: DomainFieldsTool,
                    },
                ],
            },
        ],
    },
    {
        id: "acciaio",
        name: "Acciaio",
        tagline: "Verifiche di membrature e unioni",
        description:
            "Verifiche di resistenza e stabilità delle membrature in acciaio e progetto delle unioni bullonate e saldate.",
        icon: Frame,
        accent: {
            text: "text-slate-700",
            bg: "bg-slate-50",
            border: "border-slate-300",
            ring: "ring-slate-500",
            dot: "bg-slate-500",
            gradient: "from-slate-500 to-slate-700",
            softBg: "bg-slate-100",
        },
        sections: [
            {
                title: "Edificio",
                tools: [
                    {
                        id: "progetti",
                        name: "Elenco progetti",
                        project: true,
                        description: "I progetti salvati o aperti con il programma: un clic apre il progetto e la sua struttura.",
                        icon: FolderOpen,
                        status: "ready",
                        component: ProjectsTool,
                    },
                    {
                        id: "struttura",
                        name: "Struttura",
                        stickyHeader: true,   // titolo fisso in cima mentre scorre la pagina della trave
                        project: true,        // salvato nel file di progetto (.cep): sidebar «Progetti»
                        inSidebar: false,     // si entra dall'Elenco progetti (apertura di un progetto)
                        description:
                            "Piani, travi e pilastri in acciaio: schema statico con carichi distribuiti e concentrati, inviluppi, profili del sagomario o sezioni personalizzate, verifiche di classe, flessione, taglio, svergolamento, frecce e pilastri a presso-flessione.",
                        icon: Columns3,
                        status: "ready",
                        component: SteelStructureTool,
                    },
                ],
            },
            {
                title: "Membrature",
                tools: [
                    {
                        id: "classificazione",
                        name: "Classificazione sezione",
                        description:
                            "Classe della sezione (1–4) per flessione, compressione o presso-flessione: rapporti c/t, limiti e classe dei profili della serie.",
                        icon: Shapes,
                        status: "ready",
                        component: SteelClassTool,
                    },
                    {
                        id: "trazione-compressione",
                        name: "Trazione e compressione",
                        description:
                            "Verifica di resistenza di aste tese e compresse.",
                        icon: Columns3,
                        status: "ready",
                        component: SteelAxialTool,
                    },
                    {
                        id: "flessione-taglio",
                        name: "Flessione e taglio",
                        description:
                            "Verifica di resistenza a flessione e taglio delle travi.",
                        icon: Activity,
                        status: "ready",
                        component: SteelBendingShearTool,
                    },
                    {
                        id: "instabilita",
                        name: "Instabilità",
                        description:
                            "Carico di punta nei due piani: vincoli, lunghezze libere, schema della colonna con la deformata critica, χ e N_b,Rd.",
                        icon: Layers,
                        status: "ready",
                        component: SteelBucklingTool,
                    },
                ],
            },
            {
                title: "Unioni",
                tools: [
                    {
                        id: "unioni-bullonate",
                        name: "Unioni bullonate",
                        description:
                            "Resistenza dei collegamenti bullonati a taglio/rifollamento.",
                        icon: Wrench,
                        status: "ready",
                        component: SteelBoltTool,
                    },
                    {
                        id: "unioni-saldate",
                        name: "Unioni saldate",
                        description:
                            "Verifica dei cordoni d'angolo (metodo semplificato).",
                        icon: Combine,
                        status: "ready",
                        component: SteelWeldTool,
                    },
                ],
            },
        ],
    },
    {
        id: "legno",
        name: "Legno",
        tagline: "Verifiche SLU/SLE, unioni ed elementi speciali",
        description:
            "Verifiche agli stati limite di elementi in legno, progetto delle unioni e degli elementi speciali (travi rastremate, intagli, appoggi).",
        icon: TreePine,
        accent: {
            text: "text-amber-700",
            bg: "bg-amber-50",
            border: "border-amber-200",
            ring: "ring-amber-500",
            dot: "bg-amber-500",
            gradient: "from-amber-500 to-amber-700",
            softBg: "bg-amber-100",
        },
        sections: [
            {
                title: "Verifiche",
                tools: [
                    {
                        id: "verifiche-slu",
                        name: "Verifiche SLU",
                        description:
                            "Verifiche di resistenza agli stati limite ultimi.",
                        icon: Activity,
                        status: "ready",
                        component: WoodSLUTool,
                    },
                    {
                        id: "verifiche-sle",
                        name: "Verifiche SLE",
                        description:
                            "Verifiche di deformabilità (frecce) agli stati limite di esercizio.",
                        icon: Ruler,
                        status: "ready",
                        component: WoodSLETool,
                    },
                ],
            },
            {
                title: "Unioni",
                tools: [
                    {
                        id: "unioni",
                        name: "Unioni",
                        description:
                            "Capacità dei connettori a gambo cilindrico (Johansen).",
                        icon: Wrench,
                        status: "ready",
                        component: WoodConnectionTool,
                    },
                ],
            },
            {
                title: "Elementi speciali",
                tools: [
                    {
                        id: "travi-speciali",
                        name: "Travi speciali",
                        description:
                            "Travi rastremate: verifica a flessione del bordo inclinato.",
                        icon: Layers,
                        status: "ready",
                        component: WoodTaperedBeamTool,
                    },
                    {
                        id: "intaglio-appoggio",
                        name: "Intaglio e appoggio",
                        description:
                            "Verifica di travi con intaglio e delle zone di appoggio.",
                        icon: Scissors,
                        status: "ready",
                        component: WoodNotchBearingTool,
                    },
                ],
            },
        ],
    },
    {
        id: "azioni",
        name: "Azioni sulle strutture",
        tagline: "Carichi, combinazioni e azioni ambientali",
        description:
            "Definizione dei carichi, combinazioni agli stati limite e valutazione delle azioni ambientali (neve, vento, sisma).",
        icon: Wind,
        accent: {
            text: "text-emerald-700",
            bg: "bg-emerald-50",
            border: "border-emerald-200",
            ring: "ring-emerald-500",
            dot: "bg-emerald-500",
            gradient: "from-emerald-500 to-emerald-700",
            softBg: "bg-emerald-100",
        },
        sections: [
            {
                title: "Carichi",
                tools: [
                    {
                        id: "analisi-carichi",
                        name: "Analisi dei carichi",
                        description:
                            "Carichi permanenti e variabili per destinazione d'uso.",
                        icon: FileText,
                        status: "ready",
                        component: LoadAnalysisTool,
                    },
                    {
                        id: "combinazioni",
                        name: "Combinazioni di carico",
                        description:
                            "Generazione delle combinazioni SLU/SLE con i coefficienti.",
                        icon: Calculator,
                        status: "ready",
                        component: LoadCombosTool,
                    },
                ],
            },
            {
                title: "Azioni ambientali",
                tools: [
                    {
                        id: "neve",
                        name: "Carico da neve",
                        description:
                            "Valutazione del carico da neve in funzione di zona e altitudine.",
                        icon: Snowflake,
                        status: "ready",
                        component: SnowLoadTool,
                    },
                    {
                        id: "vento",
                        name: "Azione del vento",
                        description:
                            "Pressione del vento e coefficienti aerodinamici.",
                        icon: Wind,
                        status: "ready",
                        component: WindLoadTool,
                    },
                    {
                        id: "sisma",
                        name: "Azione sismica",
                        description:
                            "Spettri di risposta e definizione dell'azione sismica.",
                        icon: Activity,
                        status: "ready",
                        component: SeismicSpectrumTool,
                    },
                ],
            },
        ],
    },
    {
        id: "scienza-costruzioni",
        name: "Scienza delle costruzioni",
        tagline: "Stati di tensione e deformazione",
        description:
            "Strumenti di base della meccanica dei solidi: analisi dello stato tensionale e deformativo con i cerchi di Mohr.",
        icon: Sigma,
        accent: {
            text: "text-violet-700",
            bg: "bg-violet-50",
            border: "border-violet-200",
            ring: "ring-violet-500",
            dot: "bg-violet-500",
            gradient: "from-violet-500 to-violet-700",
            softBg: "bg-violet-100",
        },
        sections: [
            {
                title: "Stato di tensione",
                tools: [
                    {
                        id: "cerchi-mohr",
                        name: "Cerchi di Mohr",
                        description:
                            "Stato piano (tensioni o deformazioni) e triassiale: tensioni principali, τmax, polo e giacitura ruotata.",
                        icon: CircleDot,
                        status: "ready",
                        component: MohrCircleTool,
                    },
                ],
            },
        ],
    },
];

// --- Helper di lookup -------------------------------------------------------

export function getDisciplines() {
    return DISCIPLINES;
}

export function getDiscipline(disciplineId) {
    return DISCIPLINES.find((d) => d.id === disciplineId) || null;
}

/** Restituisce tutti gli strumenti di una materia in un unico array. */
export function getDisciplineTools(disciplineId) {
    const discipline = getDiscipline(disciplineId);

    if (!discipline) return [];

    return discipline.sections.flatMap((section) =>
        section.tools.map((tool) => ({ ...tool, section: section.title }))
    );
}

export function getTool(disciplineId, toolId) {
    return getDisciplineTools(disciplineId).find((tool) => tool.id === toolId) || null;
}

/** Path assoluto di uno strumento, usato da NavLink e redirect. */
export function toolPath(disciplineId, toolId) {
    return `/${disciplineId}/${toolId}`;
}

export function disciplinePath(disciplineId) {
    return `/${disciplineId}`;
}

/** Numero totale di strumenti di una materia (per le card della home). */
export function countTools(discipline) {
    return discipline.sections.reduce(
        (total, section) => total + section.tools.length,
        0
    );
}

// Gruppi della sidebar: «Progetti» (strumenti che si salvano nel file di progetto,
// es. la Struttura) e «Calcolatori» (strumenti di calcolo singoli), nell'ordine
// della configurazione; i gruppi vuoti non compaiono.
export function sidebarGroups(discipline) {
    // strumenti fuori dalla sidebar (es. la Struttura, raggiunta dall'Elenco progetti)
    const tools = discipline.sections.flatMap((s) => s.tools).filter((t) => t.inSidebar !== false);
    return [
        { title: "Progetti", tools: tools.filter((t) => t.project) },
        { title: "Calcolatori", tools: tools.filter((t) => !t.project) },
    ].filter((g) => g.tools.length);
}
