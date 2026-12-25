// src/components/actions/wind/WindResponse.jsx
//
// Coefficiente di topografia c_t e coefficiente dinamico c_d (NTC 2018 e
// CNR-DT 207 R1/2018), distacco di vortici (Circolare 2019 §C3.3.11):
// dati e schede dei risultati.
import { Card, CardTitle, NumberField, SelectField, fmt } from "../kit";
import { RELIEF_TYPES } from "../../../lib/actions/windCnr";
import { Segmented, FieldNote, DataTable } from "./windUi";
import Tex from "../../Tex";

const texN = (v, d = 2) => fmt(v, d).replace(",", "{,}");

/* ------------------------------- c_t -------------------------------- */
export function TopoInputs({ input, set, setN }) {
    const m = input.ctMode;
    return (
        <div className="space-y-3">
            <Segmented value={m} onChange={set("ctMode")} options={[["flat", "Pianura (1)"], ["manual", "Manuale"], ["cnrS", "CNR semplificato"], ["cnrD", "CNR dettagliato"]]} />
            {m === "manual" && <NumberField label="c_t" value={input.ct} step="0.05" onChange={setN("ct")} />}
            {(m === "cnrS" || m === "cnrD") && (
                <>
                    <SelectField label="Rilievo" value={input.relief} onChange={set("relief")} options={RELIEF_TYPES.map((r) => ({ value: r.id, label: r.label }))} />
                    <div className="grid grid-cols-2 gap-3">
                        <NumberField label="Altezza del rilievo H" unit="m" value={input.rH} onChange={setN("rH")} />
                        <NumberField label="Fronte sopravento L_u" unit="m" value={input.rLu} onChange={setN("rLu")} />
                        {input.relief === "hill" && <NumberField label="Fronte sottovento L_d" unit="m" value={input.rLd} onChange={setN("rLd")} />}
                        <NumberField label="Distanza dalla sommità x" unit="m" value={input.rx} onChange={setN("rx")} />
                    </div>
                    <FieldNote>x &lt; 0 sul fronte sopravento, x &gt; 0 oltre la sommità (sottovento). Vento ortogonale alla cresta; z = quota sul terreno locale.</FieldNote>
                    <ReliefSketch input={input} />
                </>
            )}
        </div>
    );
}

// sezione del rilievo con la posizione della costruzione (in scala)
function ReliefSketch({ input }) {
    const { relief, rH: H, rLu: Lu, rLd, rx: x } = input;
    const Ld = relief === "hill" ? rLd : 0;
    const x0 = -1.6 * Lu, x1 = relief === "hill" ? Math.max(Ld * 2.2, 0.3 * Lu) : Math.max(2.5 * Lu, 3.8 * Math.max(Lu, H / 0.3));
    const W = 420, Hh = 110, P = 10;
    const sx = (W - 2 * P) / (x1 - x0);
    const sy = Math.min((Hh - 30) / Math.max(H, 1), sx * 4);
    const X = (v) => P + (v - x0) * sx, Y = (z) => Hh - 14 - z * sy;
    const g = (v) => (v <= -Lu ? 0 : v <= 0 ? H * (1 + v / Lu) : relief === "hill" ? (v >= Ld ? 0 : H * (1 - v / Ld)) : H);
    const pts = [x0, -Lu, 0, ...(relief === "hill" ? [Ld, x1] : [x1])].map((v) => `${X(v)},${Y(g(v))}`).join(" ");
    const bx = Math.min(Math.max(x, x0), x1);
    return (
        <svg viewBox={`0 0 ${W} ${Hh}`} className="w-full" role="img" aria-label="Sezione del rilievo">
            <polygon points={`${X(x0)},${Y(0)} ${pts} ${X(x1)},${Y(0)}`} fill="#ecfdf5" stroke="none" />
            <polyline points={pts} fill="none" stroke="#059669" strokeWidth="1.5" />
            <line x1={X(x0)} x2={X(x1)} y1={Y(0)} y2={Y(0)} stroke="#cbd5e1" />
            <rect x={X(bx) - 4} y={Y(g(bx)) - 12} width="8" height="12" fill="#334155" />
            <line x1={X(0)} x2={X(0)} y1={Y(H) - 6} y2={Y(0)} stroke="#94a3b8" strokeDasharray="3 3" />
            <text x={X(0) + 3} y={Y(H) - 8} fontSize="9" fill="#64748b">sommità</text>
            <text x={X(-Lu / 2)} y={Hh - 3} textAnchor="middle" fontSize="9" fill="#64748b">L_u</text>
            {relief === "hill" && <text x={X(Ld / 2)} y={Hh - 3} textAnchor="middle" fontSize="9" fill="#64748b">L_d</text>}
            <text x={P} y={12} fontSize="9" fill="#0ea5e9">vento →</text>
        </svg>
    );
}

export function TopoCard({ topo, rows }) {
    return (
        <Card>
            <CardTitle>Coefficiente di topografia c_t (CNR-DT 207 App. D)</CardTitle>
            <DataTable cols={[
                { key: "z", label: "z [m]", align: "left", strong: true }, ...(topo.method === "cnrD" ? [{ key: "s", label: "s" }] : [{ key: "beta", label: "β" }]),
                { key: "ct", label: "c_t", strong: true },
            ]} rows={rows} dense />
            <p className="mt-2 text-[10px] leading-4 text-slate-400">
                Φ = H/L_u = {fmt(topo.phi, 3)}
                {topo.method === "cnrD"
                    ? `; L_e = ${fmt(topo.Le, 1)} m. c_t = 1 per Φ ≤ 0,05, 1 + 2·s·Φ per 0,05 < Φ < 0,3, 1 + 0,6·s per Φ ≥ 0,3 (§D.1); s dalle espressioni del §D.2 (Eq. D.3a con +1,8133: il segno meno della stampa è un refuso, cfr. Eq. D.7a ed EN 1991-1-4 A.3).`
                    : `; γ = ${fmt(topo.gamma, 3)}. Sommità del pendio: c_t = 1 + β·γ·(1 − 0,1·x/H); fronte sopravento: c_t = 1 + β·γ·(1 − |x|/L_u), comunque ≥ 1 (§D.3).`}
                {topo.method === "cnrS" && !topo.covered && " Il metodo semplificato non copre il fronte sottovento delle colline: si assume c_t = 1, usa il metodo dettagliato."}
            </p>
        </Card>
    );
}

/* ------------------------------- c_d -------------------------------- */
export function DynamicInputs({ input, set, setN, geomAuto }) {
    const m = input.cdMode;
    return (
        <div className="space-y-3">
            <Segmented value={m} onChange={set("cdMode")} options={[["ntc", "NTC (c_d = 1)"], ["manual", "Manuale"], ["cnr", "CNR dettagliato"]]} />
            {m === "ntc" && <FieldNote>c_d = 1 per edifici di forma regolare non più alti di 80 m e per i capannoni industriali (NTC 2018 §3.3.9).</FieldNote>}
            {m === "manual" && <NumberField label="c_d" value={input.cd} step="0.05" onChange={setN("cd")} />}
            {m === "cnr" && (
                <>
                    {!geomAuto && (
                        <div className="grid grid-cols-2 gap-3">
                            <NumberField label="Larghezza b" unit="m" value={input.cdB} onChange={setN("cdB")} />
                            <NumberField label="Altezza h" unit="m" value={input.cdH} onChange={setN("cdH")} />
                        </div>
                    )}
                    {geomAuto && <FieldNote>b e h dalla costruzione: b = {fmt(geomAuto.b, 2)} m, h = {fmt(geomAuto.h, 2)} m.</FieldNote>}
                    <div className="grid grid-cols-2 gap-3">
                        <SelectField label="Struttura" value={input.material} onChange={set("material")} options={[{ value: "rc", label: "Cemento armato / mista" }, { value: "steel", label: "Acciaio" }]} />
                        <NumberField label="Massa per unità di altezza m_e" unit="kg/m" value={input.me} onChange={setN("me")} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <span className="mb-1 block text-xs font-semibold text-slate-500">Frequenza n₁</span>
                            <Segmented value={input.nMode} onChange={set("nMode")} options={[["auto", "Eq. I.4/I.5"], ["manual", "Manuale"]]} />
                            {input.nMode === "manual" && <div className="mt-2"><NumberField label="n₁" unit="Hz" value={input.n1} step="0.05" onChange={setN("n1")} /></div>}
                        </div>
                        <div>
                            <span className="mb-1 block text-xs font-semibold text-slate-500">Smorzamento ξ</span>
                            <Segmented value={input.xiMode} onChange={set("xiMode")} options={[["auto", "Eq. I.29/I.30"], ["manual", "Manuale"]]} />
                            {input.xiMode === "manual" && <div className="mt-2"><NumberField label="ξ_s" value={input.xi} step="0.001" onChange={setN("xi")} /></div>}
                        </div>
                    </div>
                    <FieldNote>m_e = 0 trascura lo smorzamento aerodinamico ξ_a (Eq. I.33).</FieldNote>
                </>
            )}
        </div>
    );
}

export function DynamicCard({ D }) {
    const r = D.res;
    return (
        <Card>
            <CardTitle>Coefficiente dinamico c_d (CNR-DT 207 §L.2)</CardTitle>
            <DataTable cols={[{ key: "a", label: "", align: "left" }, { key: "v", label: "valore", strong: true }, { key: "n", label: "", align: "left" }]} rows={[
                { key: 1, a: "b · h", v: `${fmt(D.b, 2)} · ${fmt(D.h, 2)} m`, n: "" },
                { key: 2, a: "z_e = 0,6·h ≥ z_min", v: `${fmt(D.ze, 2)} m`, n: "" },
                { key: 3, a: "v_m(z_e) · I_v · L_v", v: `${fmt(D.vm, 2)} m/s · ${fmt(D.Iv, 3)} · ${fmt(D.Lv, 1)} m`, n: "§3.2.5–3.2.6" },
                { key: 4, a: "n₁", v: `${fmt(D.n, 3)} Hz`, n: D.nNote },
                { key: 5, a: "ξ = ξ_s + ξ_a", v: `${fmt(D.xis, 4)} + ${fmt(D.xia, 4)} = ${fmt(D.xi, 4)}`, n: D.xiNote },
                { key: 6, a: "B² (quasi statica)", v: fmt(r.B2, 4), n: "" },
                { key: 7, a: "R² (risonante)", v: fmt(r.R2, 4), n: `S_D = ${fmt(r.SD, 4)}, R_h = ${fmt(r.Rh, 3)}, R_b = ${fmt(r.Rb, 3)}` },
                { key: 8, a: "ν_D · g_D", v: `${fmt(r.nu, 3)} Hz · ${fmt(r.g, 3)}`, n: "T = 600 s" },
                { key: 9, a: "G_D", v: fmt(r.G, 3), n: "" },
            ]} dense />
            <div className="mt-3 overflow-x-auto rounded-xl bg-slate-50 px-3 py-2 text-[13px]">
                <Tex display>{String.raw`c_d=\frac{1+2\,g_D\,I_v\sqrt{B^2+R^2}}{1+7\,I_v}=\frac{${texN(r.G, 3)}}{1+7\cdot${texN(D.Iv, 3)}}=${texN(r.cd, 3)}`}</Tex>
            </div>
            <p className="mt-2 text-[10px] leading-4 text-slate-400">Metodo dettagliato per strutture verticali (§L.2) con modo fondamentale lineare; per le verifiche agli SLU la frequenza bassa (seconda stima delle Eq. I.4/I.5). Per gli edifici regolari fino a 80 m le NTC ammettono c_d = 1.</p>
        </Card>
    );
}

/* ------------------------- distacco di vortici ---------------------- */
export function VortexInputs({ input, set, setN }) {
    return (
        <div className="space-y-3">
            <Segmented value={input.vxShape} onChange={set("vxShape")} options={[["circle", "Sezione circolare (St = 0,2)"], ["square", "Quadrata (St = 0,1)"]]} />
            <div className="grid grid-cols-2 gap-3">
                <NumberField label="Dimensione b" unit="m" value={input.vxB} step="0.1" onChange={setN("vxB")} />
                <NumberField label="Quota z" unit="m" value={input.vxZ} onChange={setN("vxZ")} />
                <NumberField label="Frequenza n_i" unit="Hz" value={input.vxN} step="0.05" onChange={setN("vxN")} />
                <NumberField label="Massa m" unit="kg/m" value={input.vxM} onChange={setN("vxM")} />
                <NumberField label="Smorzamento ξ" value={input.vxXi} step="0.001" onChange={setN("vxXi")} />
            </div>
        </div>
    );
}

export function VortexCard({ V }) {
    const lv = { low: ["text-emerald-700", "Sc > 30: distacco di vortici in genere non gravoso (si suggeriscono comunque verifiche)."], mid: ["text-amber-700", "5 < Sc < 30: analizzare il distacco di vortici per le verifiche agli SLU e a fatica."], high: ["text-red-700", "Sc < 5: oscillazioni di grande ampiezza e pericolose, massima cautela."] }[V.level];
    return (
        <Card>
            <CardTitle>Distacco di vortici (§C3.3.11)</CardTitle>
            <DataTable cols={[{ key: "a", label: "", align: "left" }, { key: "v", label: "valore", strong: true }]} rows={[
                { key: 1, a: "v_m(z) di progetto · f_s = St·v_m/b", v: `${fmt(V.vm, 2)} m/s · ${fmt(V.fs, 3)} Hz` },
                { key: 2, a: "v_cr = n·b/St", v: `${fmt(V.vcr, 2)} m/s` },
                { key: 3, a: `v_m,l(z) con T_R = ${fmt(V.TrL, 0)} anni`, v: `${fmt(V.vml, 2)} m/s` },
                { key: 4, a: "Sc = 4π·m·ξ/(ρ·b²)", v: fmt(V.Sc, 2) },
            ]} dense />
            <p className={`mt-2 text-[12px] font-semibold ${V.critical ? "text-amber-700" : "text-emerald-700"}`}>
                {V.critical ? "v_cr ≤ v_m,l: la risonanza è possibile, valutare gli effetti del distacco di vortici." : "v_cr > v_m,l: la velocità critica non viene raggiunta."}
            </p>
            {V.critical && <p className={`mt-1 text-[12px] ${lv[0]}`}>{lv[1]}</p>}
            <p className="mt-2 text-[10px] leading-4 text-slate-400">v_m,l è la velocità media alla quota z con periodo di ritorno pari a 10 volte quello di progetto (Eq. C3.3.11); v_m = v_r·c_m, c_m = k_r·ln(z/z₀)·c_t (CNR-DT 207 §3.2.5).</p>
        </Card>
    );
}
