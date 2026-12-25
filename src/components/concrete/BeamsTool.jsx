// src/components/concrete/BeamsTool.jsx
//
// Struttura in calcestruzzo armato: la pagina comune della Struttura
// (components/structure/StructureTool) con le parti proprie del c.a. (sezione
// b×h, traslazione del momento, fessurazione, frecce, cascata progetto → verifiche).

import StructureTool from "../structure/StructureTool";
import { fmt, num } from "../structure/shared";
import { ConcreteColIcon, ConcreteExtraCards, ConcreteExtraFields, ConcretePillarPage, ConcreteSectionFields, ConcreteSectionWorkspace } from "./ConcreteStructure";

const CONCRETE = {
    projectKey: "concrete",
    translation: true,
    pointLoads: false,
    steps: { scheme: "design", M: "bending", V: "shear" },
    drawerSubtitle: "Sezione, schema statico, carichi, combinazioni e traslazione: i disegni si aggiornano subito.",
    beamFormFields: [
        { key: "b", label: "Base b", unit: "mm", type: "number", value: 300, min: 1 },
        { key: "h", label: "Altezza h", unit: "mm", type: "number", value: 500, min: 1 },
    ],
    initBeam: (b, v) => ({ ...b, section: { ...b.section, b: Math.max(1, num(v.b)), h: Math.max(1, num(v.h)) } }),
    beamSub: (b) => `sezione ${b.section.b}×${b.section.h} mm`,
    beamListInfo: (b) => `${b.section.b}×${b.section.h}`,
    colFormFields: [
        { key: "b", label: "Base b", unit: "mm", type: "number", value: 300, min: 1 },
        { key: "h", label: "Altezza h", unit: "mm", type: "number", value: 300, min: 1 },
        { key: "H", label: "Altezza di interpiano H", unit: "m", type: "number", value: 3, min: 0.1, span: 2 },
    ],
    initColumn: (v) => ({ b: Math.max(1, num(v.b)), h: Math.max(1, num(v.h)), H: Math.max(0.1, num(v.H)) }),
    colSub: (c) => `${c.b}×${c.h} mm · H = ${fmt(num(c.H), 2)} m`,
    colSearch: (c) => [`${c.b}x${c.h}`, `${c.b / 10}x${c.h / 10}`],
    colSearchHint: "Cerca (nome o b×h)…",
    ColIcon: ConcreteColIcon,
    SectionFields: ConcreteSectionFields,
    ExtraFields: ConcreteExtraFields,
    ExtraCards: ConcreteExtraCards,
    SectionWorkspace: ConcreteSectionWorkspace,
    PillarPage: ConcretePillarPage,
};

export default function BeamsTool() {
    return <StructureTool mat={CONCRETE} />;
}
