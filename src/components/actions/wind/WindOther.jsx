// src/components/actions/wind/WindOther.jsx
//
// Altre tipologie della Circolare 2019: tettoie (§C3.3.8.2), edifici a pianta
// circolare e cupole (§C3.3.8.3, Fig. C3.3.20), travi (§C3.3.8.6), torri e
// pali a traliccio (§C3.3.8.7). Per ognuna i dati e la scheda dei risultati.
import { Card, CardTitle, NumberField, SelectField, fmt } from "../kit";
import { canopy, canopyMultiFactor, circularParams, circularCpe, domeCoeffs, beamCp, beamMu, towerCp } from "../../../lib/actions/windCirc";
import { Segmented, FieldNote, DataTable, Stack } from "./windUi";
import { sg, kn } from "./format";

const NU_AIR = 15e-6; // viscosità cinematica dell'aria [m²/s] (CNR-DT 207 §3.3.7)

/* ------------------------------ tettoie ----------------------------- */
export function CanopyInputs({ input, set, setN }) {
    return (
        <div className="space-y-3">
            <div>
                <span className="mb-1 block text-xs font-semibold text-slate-500">Tipo</span>
                <Segmented value={input.cKind} onChange={set("cKind")} options={[["mono", "Falda singola"], ["duo", "Doppia falda"], ["multi", "Falde multiple"]]} />
            </div>
            <div className="grid grid-cols-3 gap-3">
                <NumberField label="L_x (lungo il colmo)" unit="m" value={input.cLx} onChange={setN("cLx")} />
                <NumberField label={input.cKind === "multi" ? "L_y (una campata)" : "L_y"} unit="m" value={input.cLy} onChange={setN("cLy")} />
                <NumberField label="h (max)" unit="m" value={input.ch} onChange={setN("ch")} />
            </div>
            <div className="grid grid-cols-3 gap-3">
                <NumberField label="Inclinazione α" unit="°" value={input.cAlpha} onChange={setN("cAlpha")} />
                <NumberField label="Bloccaggio φ" value={input.phi} step="0.1" onChange={setN("phi")} />
                {input.cKind === "multi" && <NumberField label="Campate" value={input.cSpans} onChange={setN("cSpans")} />}
            </div>
            <FieldNote>φ = 0 tettoia libera, φ = 1 completamente ostruita sotto (merci, muri) sul lato sottovento; valori intermedi interpolati. {input.cKind !== "mono" && "α < 0 per le tettoie a V (compluvio)."}</FieldNote>
            <div>
                <span className="mb-1 block text-xs font-semibold text-slate-500">Direzione del vento</span>
                <Segmented value={input.cDir} onChange={set("cDir")} options={[["0", "⟂ colmo"], ["90", "∥ colmo (α = 0)"]]} />
            </div>
        </div>
    );
}

export function CanopyResults({ input, ctx }) {
    const { qpAt, ceAt, cd } = ctx;
    const ze = input.ch;
    const c = canopy({ kind: input.cKind === "mono" ? "mono" : "duo", alpha: input.cAlpha, phi: input.phi, dir: input.cDir });
    const qp = qpAt(ze);
    const area = input.cKind === "mono" ? input.cLx * input.cLy : (input.cLx * input.cLy) / 2;
    const n = input.cKind === "multi" ? Math.max(2, Math.round(input.cSpans)) : 1;
    const rows = [];
    for (let i = 1; i <= n; i++) {
        const fp = input.cKind === "multi" && input.cDir === "0" ? canopyMultiFactor(i, 1) : 1;
        const fn = input.cKind === "multi" && input.cDir === "0" ? canopyMultiFactor(i, -1) : 1;
        rows.push({
            key: i, el: input.cKind === "multi" ? `Campata ${i}` : "Tettoia",
            f: input.cKind === "multi" ? <Stack items={[fmt(fp, 1), fmt(fn, 1)]} /> : "–",
            cf: <Stack items={[sg(c.pos * fp), sg(c.neg * fn)]} />,
            p: <Stack items={[kn(qp * c.pos * fp * cd), kn(qp * c.neg * fn * cd)]} />,
            F: <Stack items={[sg((qp * c.pos * fp * cd * area) / 1000), sg((qp * c.neg * fn * cd * area) / 1000)]} />,
        });
    }
    const mono = input.cKind === "mono";
    return (
        <>
            <Card>
                <CardTitle>Tettoia — coefficienti di forza (Tab. C3.3.{mono ? "XV" : "XVI"}{input.cKind === "multi" ? " e XVII" : ""})</CardTitle>
                <DataTable cols={[
                    { key: "el", label: "Elemento", align: "left", strong: true }, { key: "f", label: "fattore" }, { key: "cf", label: "c_F" },
                    { key: "p", label: "q_p·c_F·c_d [kN/m²]" }, { key: "F", label: `F [kN] su ${fmt(area, 1)} m²`, strong: true },
                ]} rows={rows} />
                <p className="mt-2 text-[10px] leading-4 text-slate-400">
                    z_e = h = {fmt(ze, 2)} m · c_e = {fmt(ceAt(ze), 3)} · q_p = {kn(qp)} kN/m². F = q_p·L²·c_F·c_d, positiva verso il basso;
                    L² = area {mono ? "della tettoia" : "di ciascuna falda"}.
                    {mono ? " La risultante si applica a d/4 dal bordo sopravento o sottovento (Fig. C3.3.22): si considerano le quattro condizioni." : " Le forze agiscono su entrambe le falde o su una sola (Fig. C3.3.24)."}
                    {input.cDir === "90" && " Vento parallelo al colmo: tettoia piana (α = 0)."}
                </p>
            </Card>
        </>
    );
}

/* ------------------------ edifici circolari ------------------------ */
export function CircularInputs({ input, set, setN }) {
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
                <NumberField label="Diametro b" unit="m" value={input.cirD} onChange={setN("cirD")} />
                <NumberField label="Altezza h" unit="m" value={input.cirH} onChange={setN("cirH")} />
            </div>
            <div>
                <span className="mb-1 block text-xs font-semibold text-slate-500">Copertura</span>
                <Segmented value={input.cirRoof} onChange={set("cirRoof")} options={[["none", "Solo pareti"], ["dome", "Cupola sferica"]]} />
            </div>
            {input.cirRoof === "dome" && <NumberField label="Freccia della cupola f" unit="m" value={input.cirF} onChange={setN("cirF")} />}
            <FieldNote>Superficie poco scabra (k/b ≤ 0,5·10⁻³, Tab. C3.3.XVIII). Per h/b &gt; 5 la Circolare rimanda a documenti specifici.</FieldNote>
        </div>
    );
}

export function CircularResults({ input, ctx }) {
    const { qpAt, ceAt, cd, vmAt } = ctx;
    const b = input.cirD, h = input.cirH;
    const ze = h;                         // pareti: z_e alla sommità (a favore di sicurezza)
    const vm = vmAt(ze);
    const Re = (b * vm) / NU_AIR;
    const P = circularParams(Re);
    const angles = [0, 30, 60, Math.round(P.am), 90, Math.round(P.ab), 150, 180].filter((v, i, a) => a.indexOf(v) === i).sort((x, y) => x - y);
    const qp = qpAt(ze);
    const rows = angles.map((a) => {
        const r = circularCpe(a, P);
        return { key: a, a: `${a}°`, c0: sg(r.c0), psi: fmt(r.psi, 3), cpe: sg(r.cpe), p: kn(qp * r.cpe * cd), hl: a === Math.round(P.am) };
    });
    const dome = input.cirRoof === "dome" ? domeCoeffs(h / b, input.cirF / b) : null;
    const zeD = h + input.cirF / 2;
    return (
        <>
            <Card>
                <CardTitle>Pareti di edificio a pianta circolare (§C3.3.8.3)</CardTitle>
                <CircularChart P={P} />
                <div className="mt-2 grid grid-cols-2 gap-x-4 text-[11px] text-slate-500 sm:grid-cols-4">
                    <span>v<sub>m</sub>(z<sub>e</sub>) = {fmt(vm, 2)} m/s</span>
                    <span>Re = {Re.toExponential(2).replace(".", ",")}</span>
                    <span>c<sub>pm</sub> = {sg(P.cpm)} · c<sub>pb</sub> = {sg(P.cpb)}</span>
                    <span>α<sub>m</sub> = {fmt(P.am, 0)}° · α<sub>b</sub> = {fmt(P.ab, 0)}°</span>
                </div>
                <div className="mt-3">
                    <DataTable cols={[
                        { key: "a", label: "α_p", align: "left", strong: true }, { key: "c0", label: "c_pe0" }, { key: "psi", label: "ψ_λα" },
                        { key: "cpe", label: "c_pe" }, { key: "p", label: "p_e [kN/m²]", strong: true },
                    ]} rows={rows} dense />
                </div>
                <p className="mt-2 text-[10px] leading-4 text-slate-400">
                    z_e = {fmt(ze, 2)} m · c_e = {fmt(ceAt(ze), 3)} · ψ_λ = 2/3 (h/b ≤ 5). Re = b·v_m/ν con ν = 15·10⁻⁶ m²/s (CNR-DT 207 §3.3.7);
                    parametri interpolati su log Re{P.clamped ? ", fuori dall'intervallo della tabella: si usa il valore estremo" : ""}.
                </p>
            </Card>
            {dome && (
                <Card>
                    <CardTitle>Cupola sferica (§C3.3.8.4)</CardTitle>
                    <DataTable cols={[
                        { key: "z", label: "Zona", align: "left", strong: true }, { key: "n", label: "", align: "left" },
                        { key: "c", label: "c_pe" }, { key: "p", label: "p_e [kN/m²]", strong: true },
                    ]} rows={[["A", "Imposta sopravento", dome.A], ["B", "Sommità", dome.B], ["C", "Imposta sottovento", dome.C]].map(([z, n, c]) => ({ key: z, z, n, c: sg(c), p: kn(qpAt(zeD) * c * cd) }))} />
                    <p className="mt-2 text-[10px] leading-4 text-slate-400">
                        h/d = {fmt(h / b, 2)}, f/d = {fmt(input.cirF / b, 2)}; z_e = h + f/2 = {fmt(zeD, 2)} m. Valori letti dai grafici e interpolati su h/d;
                        lungo i paralleli c_pe è costante, lungo i meridiani varia linearmente fra A, B e C.
                    </p>
                </Card>
            )}
        </>
    );
}

// distribuzione c_pe(α_p) attorno al cilindro
function CircularChart({ P }) {
    const W = 440, H = 170, L = 36, R = 10, Tp = 10, B = 24;
    const ymin = Math.min(-2.4, P.cpm - 0.1), ymax = 1.1;
    const X = (a) => L + (a / 180) * (W - L - R);
    const Y = (c) => Tp + ((ymax - c) / (ymax - ymin)) * (H - Tp - B);
    const pts = Array.from({ length: 91 }, (_, i) => i * 2).map((a) => `${X(a)},${Y(circularCpe(a, P).cpe)}`).join(" ");
    const pts0 = Array.from({ length: 91 }, (_, i) => i * 2).map((a) => `${X(a)},${Y(circularCpe(a, P).c0)}`).join(" ");
    const ticks = [1, 0, -1, -2].filter((t) => t >= ymin);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[560px]" role="img" aria-label="Coefficiente di pressione lungo la circonferenza">
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke={t === 0 ? "#94a3b8" : "#e2e8f0"} />
                    <text x={L - 4} y={Y(t) + 3} textAnchor="end" fontSize="9" fill="#64748b">{sg(t, 1)}</text>
                </g>
            ))}
            {[0, 45, 90, 135, 180].map((a) => <text key={a} x={X(a)} y={H - 8} textAnchor="middle" fontSize="9" fill="#64748b">{a}°</text>)}
            {[P.am, P.ab].map((a) => <line key={a} x1={X(a)} x2={X(a)} y1={Tp} y2={H - B} stroke="#cbd5e1" strokeDasharray="3 3" />)}
            <polyline points={pts0} fill="none" stroke="#94a3b8" strokeWidth="1" strokeDasharray="4 3" />
            <polyline points={pts} fill="none" stroke="#0284c7" strokeWidth="2" />
            <text x={X(P.am) + 3} y={Tp + 8} fontSize="8.5" fill="#64748b">α<tspan baselineShift="sub" fontSize="6.5">m</tspan></text>
            <text x={X(P.ab) + 3} y={Tp + 8} fontSize="8.5" fill="#64748b">α<tspan baselineShift="sub" fontSize="6.5">b</tspan></text>
            <text x={W - R} y={Tp + 8} textAnchor="end" fontSize="8.5" fill="#0284c7">c<tspan baselineShift="sub" fontSize="6.5">pe</tspan> = c<tspan baselineShift="sub" fontSize="6.5">pe0</tspan>·ψ<tspan baselineShift="sub" fontSize="6.5">λα</tspan></text>
            <text x={W - R} y={Tp + 19} textAnchor="end" fontSize="8.5" fill="#94a3b8">c<tspan baselineShift="sub" fontSize="6.5">pe0</tspan> (cilindro infinito)</text>
        </svg>
    );
}

/* ------------------------------- travi ------------------------------ */
export function BeamsInputs({ input, setN }) {
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
                <NumberField label="Area piena S_p" unit="m²" value={input.bSp} step="0.1" onChange={setN("bSp")} />
                <NumberField label="Area del contorno S" unit="m²" value={input.bS} step="0.1" onChange={setN("bS")} />
                <NumberField label="Numero di travi" value={input.bN} onChange={setN("bN")} />
                <NumberField label="Quota z" unit="m" value={input.bz} onChange={setN("bz")} />
                {input.bN > 1 && <NumberField label="Interasse d" unit="m" value={input.bDist} step="0.1" onChange={setN("bDist")} />}
                {input.bN > 1 && <NumberField label="Altezza della trave h" unit="m" value={input.bH} step="0.1" onChange={setN("bH")} />}
            </div>
            <FieldNote>φ = S_p/S: 1 per le travi a parete piena, minore per le reticolari. Travi uguali e parallele.</FieldNote>
        </div>
    );
}

export function BeamsResults({ input, ctx }) {
    const { qpAt, ceAt, cd } = ctx;
    const phi = Math.min(1, Math.max(0, input.bSp / (input.bS || 1)));
    const cp = beamCp(phi);
    const qp = qpAt(input.bz);
    const n = Math.max(1, Math.round(input.bN));
    const M = beamMu(phi, input.bDist / (input.bH || 1));
    const rows = Array.from({ length: n }, (_, i) => {
        const m = i === 0 ? 1 : M.mu;
        return { key: i, t: `Trave ${i + 1}${i === 0 ? " (sopravento)" : ""}`, mu: fmt(m, 3), cp: fmt(cp * m, 3), p: kn(qp * cp * m * cd), F: fmt((qp * cp * m * cd * input.bSp) / 1000, 2) };
    });
    return (
        <Card>
            <CardTitle>Travi (§C3.3.8.6)</CardTitle>
            <DataTable cols={[
                { key: "t", label: "Trave", align: "left", strong: true }, { key: "mu", label: "μ" }, { key: "cp", label: "c_p" },
                { key: "p", label: "p [kN/m²]" }, { key: "F", label: "F su S_p [kN]", strong: true },
            ]} rows={rows} />
            <p className="mt-2 text-[10px] leading-4 text-slate-400">
                φ = {fmt(phi, 3)} → c_p = {fmt(cp, 3)} (2 − 4φ/3 per φ &lt; 0,3; 1,6 fino a 0,8; 2,4 − φ oltre). z = {fmt(input.bz, 2)} m · c_e = {fmt(ceAt(input.bz), 3)}.
                {n > 1 && ` Travi successive: μ = 1 − 1,2φ = ${fmt(M.mu0, 3)} (0,2 per φ > 2/3); d/h = ${fmt(input.bDist / (input.bH || 1), 2)}: isolate per d/h ≥ 5, interpolazione fra 2 e 5. La formula di μ manca nel testo della Circolare 2019 ed è presa dalla Circolare 2009 (§C3.3.10.4.2).`}
            </p>
        </Card>
    );
}

/* ----------------------------- tralicci ----------------------------- */
export function TowerInputs({ input, set, setN }) {
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
                <SelectField label="Aste" value={input.tMembers} onChange={set("tMembers")} options={[{ value: "angle", label: "Profilati (angolari, piatti…)" }, { value: "tube", label: "Tubolari" }]} />
                <SelectField label="Sezione della torre" value={input.tSection} onChange={set("tSection")} options={[{ value: "square", label: "Quadrata" }, { value: "triangle", label: "Triangolare equilatera" }]} />
                <NumberField label="Area piena di una faccia S_p" unit="m²" value={input.tSp} step="0.1" onChange={setN("tSp")} />
                <NumberField label="Quota z" unit="m" value={input.tz} onChange={setN("tz")} />
            </div>
            {input.tSection === "square" && (
                <div>
                    <span className="mb-1 block text-xs font-semibold text-slate-500">Direzione del vento</span>
                    <Segmented value={input.tDiag ? "diag" : "face"} onChange={(v) => set("tDiag")(v === "diag")} options={[["face", "Ortogonale a una faccia"], ["diag", "Secondo la diagonale"]]} />
                </div>
            )}
        </div>
    );
}

export function TowerResults({ input, ctx }) {
    const { qpAt, ceAt, cd } = ctx;
    const cp = towerCp({ members: input.tMembers, section: input.tSection, diagonal: input.tDiag });
    const qp = qpAt(input.tz);
    return (
        <Card>
            <CardTitle>Torre o palo a traliccio (§C3.3.8.7)</CardTitle>
            <DataTable cols={[
                { key: "a", label: "", align: "left" }, { key: "v", label: "valore", strong: true },
            ]} rows={[
                { key: 1, a: "c_p", v: fmt(cp, 2) },
                { key: 2, a: "p = q_p·c_p·c_d [kN/m²]", v: kn(qp * cp * cd) },
                { key: 3, a: `F su S_p = ${fmt(input.tSp, 2)} m² [kN]`, v: fmt((qp * cp * cd * input.tSp) / 1000, 2) },
            ]} />
            <p className="mt-2 text-[10px] leading-4 text-slate-400">
                c_p = 2,4 per aste tubolari, 2,8 per gli altri profilati{input.tSection === "square" ? "; ×1,15 con il vento sulla diagonale" : "; per la sezione triangolare non si applica la maggiorazione"}.
                L'azione si riferisce all'area della parte piena di una faccia. z = {fmt(input.tz, 2)} m · c_e = {fmt(ceAt(input.tz), 3)}.
            </p>
        </Card>
    );
}
