// src/components/steel/SteelStructureTool.jsx
//
// Struttura in acciaio: la pagina comune della Struttura (components/structure/
// StructureTool) con le parti proprie dell'acciaio: profili del sagomario o sezioni
// personalizzate, carichi concentrati, verifiche di classe, flessione, taglio e
// imbozzamento, svergolamento e frecce; pilastri a presso-flessione con instabilità.

import StructureTool from "../structure/StructureTool";
import { fmt, num } from "../structure/shared";
import { STEEL_GRADES } from "../../lib/steel/steelData";
import { profilesOf, steelSectionOf } from "../../lib/steel/sections";
import { STEEL_BEAM_DEFAULTS } from "../../lib/steel/beamSteel";
import { SteelColIcon, SteelExtraCards, SteelExtraFields, SteelPillarPage, SteelSectionFields, SteelSectionWorkspace } from "./SteelStructure";

const opts = (series) => series.flatMap((s) => profilesOf(s)).map((n) => ({ value: n, label: n }));
const GRADE_OPTS = STEEL_GRADES.map((g) => ({ value: g.id, label: g.id }));
const secName = (sec) => (sec.useCustom ? sec.custom?.name ?? "personalizzata" : sec.profile);

const STEEL = {
    projectKey: "steel",
    translation: false,
    pointLoads: true,
    steps: { scheme: "design", M: "bending", V: "shear" },
    drawerSubtitle: "Sezione, schema statico, carichi, combinazioni, svergolamento e frecce: i disegni si aggiornano subito.",
    beamFormFields: [
        { key: "profile", label: "Profilo", type: "select", value: "IPE300", options: opts(["IPE", "HEA", "HEB", "HEM", "HEAA"]) },
        { key: "grade", label: "Acciaio", type: "select", value: "S275", options: GRADE_OPTS },
    ],
    initBeam: (b, v) => ({
        ...b, kind: "steel",
        section: { profile: v.profile, grade: v.grade, useCustom: false, custom: null },
        selfWeight: true, ltb: { ...STEEL_BEAM_DEFAULTS.ltb }, defl: { ...STEEL_BEAM_DEFAULTS.defl },
    }),
    beamSub: (b) => `${secName(b.section)} ${b.section.grade}`,
    beamListInfo: (b) => secName(b.section),
    colFormFields: [
        { key: "profile", label: "Profilo", type: "select", value: "HEB200", options: opts(["HEB", "HEA", "HEM", "IPE", "SHS", "RHS", "CHS"]) },
        { key: "grade", label: "Acciaio", type: "select", value: "S275", options: GRADE_OPTS },
        { key: "H", label: "Altezza H", unit: "m", type: "number", value: 3.5, min: 0.1, span: 2 },
    ],
    initColumn: (v) => ({
        section: { profile: v.profile, grade: v.grade, useCustom: false, custom: null },
        H: Math.max(0.1, num(v.H)), betaY: 1, betaZ: 1, betaLT: 1, NEd: 500, MyTop: 0, MyBot: 0, MzTop: 0, MzBot: 0,
    }),
    colSub: (c) => `${secName(c.section)} ${c.section.grade} · H = ${fmt(num(c.H), 2)} m${steelSectionOf(c.section) ? "" : " · sezione non valida"}`,
    colSearch: (c) => [secName(c.section)],
    colSearchHint: "Cerca (nome o profilo)…",
    ColIcon: SteelColIcon,
    SectionFields: SteelSectionFields,
    ExtraFields: SteelExtraFields,
    ExtraCards: SteelExtraCards,
    SectionWorkspace: SteelSectionWorkspace,
    PillarPage: SteelPillarPage,
};

export default function SteelStructureTool() {
    return <StructureTool mat={STEEL} />;
}
