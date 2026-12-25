// src/components/steel/SteelClassTool.jsx
//
// Calcolatore: classificazione della sezione in acciaio (NTC 2018 Tab. 4.2.III–V,
// EC3-1-1 Tab. 5.2) per flessione, compressione o presso-flessione, con i rapporti
// c/t di ogni parte, i limiti delle classi e la classe dei profili della serie.

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import Tex from "../Tex";
import { sub } from "../Sym";
import { profileProps, profilesOf, seriesOf, steelSectionOf } from "../../lib/steel/sections";
import { classify, fykOf } from "../../lib/steel/memberDesign";
import { Card, CardTitle, InfoBox, NumberField, VerdictBanner, fmt } from "./kit";
import { ClassTable, SectionChooser } from "./SteelStructure";
import { SectionDrawing } from "./SteelSectionUI";

const DEFAULT = { section: { profile: "IPE300", grade: "S275", useCustom: false, custom: null }, mode: "bending", NEd: 500 };
const MODES = [["bending", "Flessione (asse y)"], ["compression", "Compressione"], ["combined", "Presso-flessione"]];
const texN = (v, d = 2) => fmt(v, d).replace(",", "{,}");
const CLASS_TXT = {
    1: "Classe 1: la sezione forma una cerniera plastica con la capacità rotazionale richiesta dall'analisi plastica.",
    2: "Classe 2: la sezione raggiunge il momento plastico, ma con capacità rotazionale limitata.",
    3: "Classe 3: le tensioni nella fibra estrema compressa raggiungono lo snervamento, ma l'instabilità locale impedisce il momento plastico (resistenza elastica).",
    4: "Classe 4: l'instabilità locale avviene prima dello snervamento: serve la sezione efficace (EC3-1-5).",
};

// classe di una sezione per il caso di carico scelto
function classOf(p, grade, mode, NEd) {
    const fy = fykOf(grade, p.tmax);
    if (mode === "bending") return { fy, C: classify(p, fy, 0) };
    if (mode === "compression") return { fy, C: classify(p, fy, 1, true) };
    return { fy, C: classify(p, fy, Math.max(0, Number(NEd) || 0), false) };
}

export default function SteelClassTool() {
    const [st, setSt] = useState(DEFAULT);
    const p = steelSectionOf(st.section);
    const r = p ? classOf(p, st.section.grade, st.mode, st.NEd) : null;
    const series = !st.section.useCustom ? seriesOf(st.section.profile) : null;
    const seriesRows = series ? profilesOf(series.id).map((n) => { const q = profileProps(n); return { q, ...classOf(q, st.section.grade, st.mode, st.NEd) }; }) : [];
    const web = r?.C.parts.find((x) => x.part.startsWith("Anima"));
    return (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
            <div className="space-y-4">
                <Card>
                    <CardTitle>Sezione</CardTitle>
                    <SectionChooser section={st.section} onChange={(patch) => setSt((s) => ({ ...s, section: { ...s.section, ...patch } }))} families={["I", "RHS", "CHS", "L"]} />
                </Card>
                <Card>
                    <CardTitle>Sollecitazione</CardTitle>
                    <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5">
                        {MODES.map(([v, l]) => (
                            <button key={v} type="button" onClick={() => setSt((s) => ({ ...s, mode: v }))}
                                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${st.mode === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
                        ))}
                    </div>
                    {st.mode === "combined" && <div className="mt-3"><NumberField label="N_Ed (compressione)" unit="kN" value={st.NEd} onChange={(v) => setSt((s) => ({ ...s, NEd: Number(v) || 0 }))} /></div>}
                    <p className="mt-2 text-[11px] leading-4 text-slate-500">
                        {st.mode === "bending" ? "Momento attorno all'asse forte y: ala compressa e anima inflessa."
                            : st.mode === "compression" ? "Compressione semplice: tutte le parti compresse."
                                : sub("Compressione con momento attorno a y: la posizione dell'asse neutro plastico (α) e il rapporto delle tensioni elastiche (ψ) dipendono da N_Ed.")}
                    </p>
                </Card>
                <button type="button" onClick={() => setSt(DEFAULT)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                    <RotateCcw size={15} /> Valori predefiniti
                </button>
            </div>

            <div className="space-y-4">
                {!p ? <Card><p className="text-sm text-slate-500">Definisci la sezione.</p></Card> : (
                    <>
                        <VerdictBanner ok={r.C.cls <= 3} title={`${p.id} ${st.section.grade}: classe ${r.C.cls}`} subtitle={CLASS_TXT[r.C.cls]} />
                        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)]">
                            <Card>
                                <CardTitle>Sezione</CardTitle>
                                <SectionDrawing p={p} size={260} principal={p.family === "custom" || p.family === "L"} />
                                <p className="mt-1 text-center text-[11px] text-slate-500">{sub(`f_yk = ${r.fy} MPa (t_max = ${fmt(p.tmax, 1)} mm${p.tmax > 40 ? ", ridotto per t > 40 mm" : ""})`)}</p>
                            </Card>
                            <Card>
                                <CardTitle>Rapporti c/t e limiti</CardTitle>
                                <div className="overflow-x-auto rounded-xl bg-slate-50 px-3 py-2 text-[13px]">
                                    <Tex display>{String.raw`\varepsilon=\sqrt{\frac{235}{f_{yk}}}=\sqrt{\frac{235}{${r.fy}}}=${texN(r.C.eps, 3)}`}</Tex>
                                </div>
                                {st.mode === "combined" && web && p.family !== "CHS" && p.family !== "L" && p.family !== "custom" && (
                                    <div className="mt-2 overflow-x-auto rounded-xl bg-slate-50 px-3 py-2 text-[13px]">
                                        <Tex display>{String.raw`\alpha=\frac12\left(1+\frac{N_{Ed}}{f_{yk}\,t_w\,c}\right)\le1\qquad \psi=\frac{2N_{Ed}}{A\,f_{yk}}-1\ge-1`}</Tex>
                                    </div>
                                )}
                                <div className="mt-3"><ClassTable C={r.C} /></div>
                                <p className="mt-2 text-[11px] leading-4 text-slate-500">{sub("Sezioni a I: ala c = (b − t_w − 2r)/2 (sbalzo), anima c = h − 2t_f − 2r. Tubolari rettangolari: c = b − 3t e h − 3t. Tubi tondi: d/t con limiti in ε². La classe della sezione è la peggiore fra le sue parti.")}</p>
                            </Card>
                        </div>
                        {seriesRows.length > 0 && (
                            <Card>
                                <CardTitle>Classe dei profili {series.label} in {st.section.grade} ({MODES.find((m) => m[0] === st.mode)[1].toLowerCase()}{st.mode === "combined" ? `, N_Ed = ${fmt(st.NEd, 0)} kN` : ""})</CardTitle>
                                <div className="flex flex-wrap gap-1.5">
                                    {seriesRows.map(({ q, C }) => (
                                        <button key={q.id} type="button" onClick={() => setSt((s) => ({ ...s, section: { ...s.section, profile: q.id, useCustom: false } }))}
                                            title={C.parts.map((x) => `${x.part}: c/t = ${fmt(x.ct, 1)} → classe ${x.cls}`).join("\n")}
                                            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums transition ${q.id === p.id ? "ring-2 ring-sky-300" : ""} ${C.cls <= 2 ? "border-emerald-200 bg-emerald-50 text-emerald-800" : C.cls === 3 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-700"}`}>
                                            {q.id.replace(/^(RHS|SHS|CHS|L) /, "")} <span className="opacity-60">· {C.cls}</span>
                                        </button>
                                    ))}
                                </div>
                                <p className="mt-2 text-[11px] text-slate-500">Verde classe 1-2, ambra classe 3, rosso classe 4. Clic su un profilo per sceglierlo.</p>
                            </Card>
                        )}
                        <InfoBox>
                            NTC 2018 §4.2.3.1 e Tab. 4.2.III–V, EC3-1-1 §5.5 e Tab. 5.2. Parti interne (anime, ali dei tubolari): flessione 72ε/83ε/124ε,
                            compressione 33ε/38ε/42ε, presso-flessione con α e ψ. Ali a sbalzo compresse: 9ε/10ε/14ε. Tubi tondi: 50ε²/70ε²/90ε².
                            Angolari compressi: classe 3 se h/t ≤ 15ε e (b+h)/2t ≤ 11,5ε. Sezioni personalizzate: classe dichiarata nell'editor.
                        </InfoBox>
                    </>
                )}
            </div>
        </div>
    );
}
