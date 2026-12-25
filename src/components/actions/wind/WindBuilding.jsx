// src/components/actions/wind/WindBuilding.jsx
//
// Edificio a pianta rettangolare (Circolare 2019 §C3.3.8.1): dati, pianta con
// le zone e la direzione del vento, tabelle dei coefficienti e delle pressioni
// (esterne, interne e nette), azione tangenziale.
import { Card, CardTitle, NumberField, SelectField, fmt } from "../kit";
import { buildingAnalysis, buildingDirs, ROOF_TYPES, MULTI_TYPES, FLAT_EDGES, INTERNAL_CASES, FRICTION } from "../../../lib/actions/windCirc";
import { Segmented, FieldNote, DataTable, Stack } from "./windUi";
import { sg, kn, cpeFill } from "./format";

// direzioni ammesse per la copertura
function dirOptions(roofType) {
    const ridge = roofType !== "flat";
    const all = {
        0: [ridge ? "Θ = 0° · ⟂ colmo" : "Θ = 0° · ⟂ a L_x", "Vento che investe il lato L_x"],
        90: [ridge ? "Θ = 90° · ∥ colmo" : "Θ = 90° · ∥ a L_x", "Vento che investe il lato L_y"],
        180: ["Θ = 180° · lato alto", "Vento che investe la gronda alta"],
    };
    return buildingDirs(roofType).map((v) => [v, ...all[v]]);
}

export function BuildingInputs({ input, set, setN }) {
    const rt = input.roofType;
    const pitched = rt === "mono" || rt === "duo" || rt === "hip" || rt === "multi";
    const dir = buildingDirs(rt).includes(input.dir) ? input.dir : "0";
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
                <NumberField label="L_x (lungo il colmo)" unit="m" value={input.Lx} onChange={setN("Lx")} />
                <NumberField label={rt === "multi" ? "L_y (un tratto)" : "L_y"} unit="m" value={input.Ly} onChange={setN("Ly")} />
                <NumberField label="h (gronda)" unit="m" value={input.h} onChange={setN("h")} />
            </div>
            <SelectField label="Copertura" value={rt} onChange={set("roofType")} options={ROOF_TYPES.map((r) => ({ value: r.id, label: r.label }))} />
            {pitched && (
                <div className="grid grid-cols-2 gap-3">
                    <NumberField label={rt === "hip" ? "α falde lunghe" : "Inclinazione α"} unit="°" value={input.alpha} onChange={setN("alpha")} />
                    {rt === "hip" && <NumberField label="α falde di testata" unit="°" value={input.alpha2} onChange={setN("alpha2")} />}
                    {rt === "multi" && <NumberField label="Numero di tratti" value={input.spans} onChange={setN("spans")} />}
                </div>
            )}
            {rt === "duo" && <FieldNote>α &lt; 0 per la copertura a farfalla (compluvio centrale).</FieldNote>}
            {rt === "multi" && <SelectField label="Tipo (Fig. C3.3.18)" value={input.multi} onChange={set("multi")} options={MULTI_TYPES.map((m) => ({ value: m.id, label: m.label }))} />}
            {rt === "vault" && <NumberField label="Freccia della volta f" unit="m" value={input.f} onChange={setN("f")} />}
            {rt === "flat" && (
                <div className="grid grid-cols-2 gap-3">
                    <SelectField label="Bordo (Tab. C3.3.IV)" value={input.edge} onChange={set("edge")} options={FLAT_EDGES.map((e) => ({ value: e.id, label: e.label }))} />
                    <NumberField label="Parapetto h_p" unit="m" value={input.hp} step="0.1" onChange={setN("hp")} />
                </div>
            )}
            <div>
                <span className="mb-1 block text-xs font-semibold text-slate-500">Direzione del vento</span>
                <Segmented value={dir} onChange={set("dir")} options={dirOptions(rt)} />
            </div>
            <NumberField label="Area dell'elemento caricato A (coeff. locali)" unit="m²" value={input.A} onChange={setN("A")} />
            <FieldNote>c_pe,1 fino a 1 m², c_pe,10 da 10 m², fra i due c_pe = c_pe,1 − (c_pe,1 − c_pe,10)·log₁₀A.</FieldNote>
            <SelectField label="Pressione interna (§C3.3.8.5)" value={input.intCase} onChange={set("intCase")} options={INTERNAL_CASES.map((c) => ({ value: c.id, label: c.label }))} />
            {input.intCase === "dominant" && (
                <div className="grid grid-cols-2 gap-3">
                    <SelectField label="Parete dominante" value={input.domFace} onChange={set("domFace")}
                        options={[{ value: "D", label: "Sopravento" }, { value: "C", label: "Laterale" }, { value: "E", label: "Sottovento" }]} />
                    <NumberField label="Aperture: dominante / altre" value={input.domRatio} step="0.5" onChange={setN("domRatio")} />
                </div>
            )}
            <SelectField label="Superficie (azione tangenziale, Tab. C3.3.XIX)" value={input.friction} onChange={set("friction")} options={FRICTION.map((f) => ({ value: f.id, label: `${f.label} – c_f = ${fmt(f.cf, 2)}` }))} />
        </div>
    );
}

// pressioni nette: p_e − p_i per ogni alternativa di c_pe e c_pi
function nets(pes, pis) {
    const list = pis.length ? pes.flatMap((pe) => pis.map((pi) => pe - pi)) : pes;
    return { min: Math.min(...list), max: Math.max(...list) };
}

export function BuildingResults({ input, ctx }) {
    const { g, W, R, I, zi, dir } = buildingAnalysis(input);
    const { qpAt, ceAt, cd } = ctx;
    const pis = I.cpi.map((c) => qpAt(zi) * c * cd);
    const netCell = (pes) => {
        const n = nets(pes, pis);
        return n.min === n.max ? kn(n.min) : <Stack items={[kn(n.max), kn(n.min)]} />;
    };

    // pareti, coefficienti globali (una riga per tratto di quota di riferimento)
    const wallRows = W.global.flatMap((w) => w.ze.map((s, k) => {
        const pes = w.cpe.map((c) => qpAt(s.ze) * c * cd);
        return {
            key: `${w.id}${k}`, zona: w.id,
            nome: w.ze.length > 1 ? `${w.name} (z ${fmt(s.from, 1)}–${fmt(s.to, 1)} m)` : w.name,
            ze: fmt(s.ze, 2), ce: fmt(ceAt(s.ze), 3), cpe: sg(w.cpe[0]), pe: kn(pes[0]), net: netCell(pes),
        };
    }));
    const zeW = g.hTop;
    const wallLocal = W.local.map((z) => {
        const ze = z.id === "D" ? Math.max(...W.global[0].ze.map((s) => s.ze)) : zeW;
        const pes = [qpAt(ze) * z.cA * cd];
        return { key: z.id, zona: z.id, nome: `${z.name}${z.id === "D" || z.id === "E" ? "" : ` · ${fmt(z.width, 2)} m`}`, c10: sg(z.c10), c1: sg(z.c1), cA: sg(z.cA), pe: kn(pes[0]), net: netCell(pes) };
    });
    const roofRows = R.global.map((r) => {
        const pes = r.cpe.map((c) => qpAt(R.ze) * c * cd);
        return { key: r.id, zona: r.id, nome: r.name, cpe: <Stack items={r.cpe.map((c) => sg(c))} />, pe: <Stack items={pes.map(kn)} />, net: netCell(pes) };
    });
    const roofLocal = R.local.map((z) => {
        const pes = z.alts.map((a) => qpAt(R.ze) * a.cA * cd);
        return {
            key: z.id, zona: z.id, nome: z.name,
            c10: <Stack items={z.alts.map((a) => sg(a.c10))} />, c1: <Stack items={z.alts.map((a) => sg(a.c1))} />,
            cA: <Stack items={z.alts.map((a) => sg(a.cA))} />, pe: <Stack items={pes.map(kn)} />, net: netCell(pes),
        };
    });
    const colsG = [
        { key: "zona", label: "Zona", align: "left", strong: true }, { key: "nome", label: "", align: "left" },
        { key: "ze", label: "z_e [m]" }, { key: "ce", label: "c_e" }, { key: "cpe", label: "c_pe" },
        { key: "pe", label: "p_e [kN/m²]", strong: true }, { key: "net", label: "netta [kN/m²]" },
    ];
    const colsR = [
        { key: "zona", label: "Zona", align: "left", strong: true }, { key: "nome", label: "", align: "left" },
        { key: "cpe", label: "c_pe" }, { key: "pe", label: "p_e [kN/m²]", strong: true }, { key: "net", label: "netta [kN/m²]" },
    ];
    const colsL = [
        { key: "zona", label: "Zona", align: "left", strong: true }, { key: "nome", label: "", align: "left" },
        { key: "c10", label: "c_pe,10" }, { key: "c1", label: "c_pe,1" }, { key: "cA", label: `c_pe(${fmt(input.A, 0)} m²)` },
        { key: "pe", label: "p_e [kN/m²]", strong: true }, { key: "net", label: "netta [kN/m²]" },
    ];
    const fr = FRICTION.find((f) => f.id === input.friction) ?? FRICTION[0];

    return (
        <>
            <Card>
                <CardTitle>Pianta, direzione del vento e zone</CardTitle>
                <BuildingPlan input={input} g={g} W={W} R={R} dir={dir} />
                <p className="mt-1 text-center text-[10px] text-slate-400">Rosso: depressione · azzurro: pressione · in copertura e sulle pareti i coefficienti locali c<sub>pe</sub>(A); le frecce indicano il vento.</p>
                <div className="mt-2 grid grid-cols-2 gap-x-4 text-[11px] text-slate-500 sm:grid-cols-4">
                    <span>b = {fmt(g.b, 2)} m <span className="text-slate-400">(⟂ vento)</span></span>
                    <span>d = {fmt(g.d, 2)} m <span className="text-slate-400">(∥ vento)</span></span>
                    <span>h<sub>max</sub> = {fmt(g.hTop, 2)} m</span>
                    <span>e = min(b, 2h) = {fmt(W.e, 2)} m</span>
                </div>
            </Card>

            <Card>
                <CardTitle>Pareti verticali — coefficienti globali (Tab. C3.3.I)</CardTitle>
                <DataTable cols={colsG} rows={wallRows} />
                <p className="mt-2 text-[10px] leading-4 text-slate-400">
                    h/d = {fmt(W.hd, 2)}. Faccia sopravento: z_e = h se h ≤ b, altrimenti z_e = b fino a z = b e z_e = h sopra; facce laterali e sottovento z_e = h (§C3.3.8.1.1).
                    {W.slender && " h/d > 5: la Circolare rimanda a studi specifici."}
                </p>
            </Card>
            <Card>
                <CardTitle>Pareti verticali — coefficienti locali (Tab. C3.3.II)</CardTitle>
                <DataTable cols={colsL} rows={wallLocal} />
                <p className="mt-2 text-[10px] leading-4 text-slate-400">Zone laterali dallo spigolo sopravento: A = e/5, B = 4e/5, C = d − e. Per il progetto degli elementi e degli ancoraggi; non si sommano alle azioni globali.</p>
            </Card>

            <Card>
                <CardTitle>Copertura — coefficienti globali</CardTitle>
                <DataTable cols={colsR} rows={roofRows} />
                <p className="mt-2 text-[10px] leading-4 text-slate-400">z_e = {fmt(R.ze, 2)} m · c_e = {fmt(ceAt(R.ze), 3)}. {R.notes.join(" ")}</p>
            </Card>
            {roofLocal.length > 0 && (
                <Card>
                    <CardTitle>Copertura — coefficienti locali</CardTitle>
                    <DataTable cols={colsL} rows={roofLocal} />
                    <p className="mt-2 text-[10px] leading-4 text-slate-400">Dove la tabella dà due valori si considerano entrambi (depressione e pressione); fra due inclinazioni si interpola solo fra valori dello stesso segno.</p>
                </Card>
            )}

            <Card>
                <CardTitle>Pressione interna e azione tangenziale</CardTitle>
                <div className="space-y-1 text-[12px] text-slate-600">
                    {I.cpi.length ? (
                        <p>c<sub>pi</sub> = {I.cpi.map((c) => sg(c)).join(" e ")}{I.k ? ` (= ${fmt(I.k, 2)} · c_pe della parete dominante)` : ""} · z<sub>i</sub> = {fmt(zi, 2)} m ·
                            p<sub>i</sub> = {pis.map(kn).join(" / ")} kN/m²</p>
                    ) : null}
                    {I.note && <p className="text-amber-700">{I.note}</p>}
                    <p>Netta = p<sub>e</sub> − p<sub>i</sub>: nelle tabelle il valore massimo e il minimo fra le combinazioni di c<sub>pe</sub> e c<sub>pi</sub> (positivo verso la superficie).</p>
                    <p className="pt-1">Azione tangenziale: p<sub>f</sub> = q<sub>r</sub>·c<sub>e</sub>·c<sub>f</sub> = {kn(qpAt(g.hTop) * fr.cf)} kN/m² <span className="text-slate-400">(z = {fmt(g.hTop, 2)} m, c_f = {fmt(fr.cf, 2)})</span></p>
                </div>
            </Card>
        </>
    );
}

/* --------------------------- pianta con zone ------------------------ */
// zone in coordinate "vento" (u profondità dal bordo sopravento, v trasversale)
function roofZoneRects(R, g) {
    const { b, d } = g, e = R.e, z = [];
    const cut = (u0, u1) => [Math.min(u0, d), Math.min(u1, d)];
    const val = (id) => {
        const l = R.local.find((q) => q.id === id);
        return l ? l.alts[0]?.cA ?? 0 : 0;
    };
    const push = (id, u0, u1, v0, v1) => { const [a, c] = cut(u0, u1); if (c - a > 1e-6 && v1 - v0 > 1e-6) z.push({ id, u0: a, u1: c, v0, v1, c: val(id) }); };
    const F = Math.min(e / 4, b / 2), G = e / 10;
    switch (R.zones) {
        case "flat": case "duo90":
            push("F", 0, G, 0, F); push("F", 0, G, b - F, b); push("G", 0, G, F, b - F);
            push("H", G, e / 2, 0, b); push("I", e / 2, d, 0, b);
            break;
        case "mono90":
            push("Fup", 0, G, 0, F); push("Flow", 0, G, b - F, b); push("G", 0, G, F, b - F);
            push("H", G, e / 2, 0, b); push("I", e / 2, d, 0, b);
            break;
        case "mono0":
            push("F", 0, G, 0, F); push("F", 0, G, b - F, b); push("G", 0, G, F, b - F); push("H", G, d, 0, b);
            break;
        case "duo0":
            push("F", 0, G, 0, F); push("F", 0, G, b - F, b); push("G", 0, G, F, b - F); push("H", G, d / 2, 0, b);
            push("J", d / 2, d / 2 + G, 0, b); push("I", d / 2 + G, d, 0, b);
            break;
        case "vault": {
            const gl = (id) => R.global.find((q) => q.id === id)?.cpe[0] ?? 0;
            [["A", 0], ["B", 1], ["B", 2], ["C", 3]].forEach(([id, k]) => z.push({ id, u0: (k * d) / 4, u1: ((k + 1) * d) / 4, v0: 0, v1: b, c: gl(id) }));
            break;
        }
        case "multi": {
            const per = R.global.filter((r) => /a$|^T\d+$/.test(r.id));
            const w = d / per.length;
            R.global.forEach((r) => {
                const m = r.id.match(/^T(\d+)([ab]?)$/);
                const i = Number(m[1]) - 1;
                if (m[2] === "") z.push({ id: r.id, u0: i * w, u1: (i + 1) * w, v0: 0, v1: b, c: r.cpe[0] });
                else z.push({ id: r.id, u0: i * w + (m[2] === "b" ? w / 2 : 0), u1: i * w + (m[2] === "a" ? w / 2 : w), v0: 0, v1: b, c: r.cpe[0] });
            });
            break;
        }
        default: break;
    }
    return z;
}

function BuildingPlan({ input, g, W, R, dir }) {
    const Lx = input.Lx, Ly = g.LyT;
    const VW = 440, VH = 300, M = 54;
    const s = Math.min((VW - 2 * M) / Lx, (VH - 2 * M) / Ly);
    const ox = (VW - Lx * s) / 2, oy = (VH - Ly * s) / 2;
    // (u, v) → pianta (x lungo L_x, y lungo L_y)
    const toPlan = (u, v) => (dir === "90" ? [u, v] : dir === "180" ? [v, u] : [v, Ly - u]);
    const rect = (u0, u1, v0, v1) => {
        const [x0, y0] = toPlan(u0, v0), [x1, y1] = toPlan(u1, v1);
        return { x: ox + Math.min(x0, x1) * s, y: oy + Math.min(y0, y1) * s, w: Math.abs(x1 - x0) * s, h: Math.abs(y1 - y0) * s };
    };
    const zones = roofZoneRects(R, g);
    // padiglione: falde come poligoni
    const hip = R.zones === "hip";
    const hipInset = hip ? Math.min(Lx / 2, g.rise / Math.tan((Math.max(1, Math.abs(input.alpha2)) * Math.PI) / 180)) : 0;
    const hipFaces = hip ? (() => {
        const X = (x) => ox + x * s, Y = (y) => oy + y * s, r0 = hipInset, rl = Lx - hipInset, ym = Ly / 2;
        const gl = (id) => R.global.find((q) => q.id === id)?.cpe[0] ?? 0;
        const bottom = `${X(0)},${Y(Ly)} ${X(Lx)},${Y(Ly)} ${X(rl)},${Y(ym)} ${X(r0)},${Y(ym)}`;
        const top = `${X(0)},${Y(0)} ${X(Lx)},${Y(0)} ${X(rl)},${Y(ym)} ${X(r0)},${Y(ym)}`;
        const left = `${X(0)},${Y(0)} ${X(r0)},${Y(ym)} ${X(0)},${Y(Ly)}`;
        const right = `${X(Lx)},${Y(0)} ${X(rl)},${Y(ym)} ${X(Lx)},${Y(Ly)}`;
        // sopravento/sottovento secondo la direzione
        const role = dir === "90" ? { left: "W", right: "L", top: "S", bottom: "S" } : dir === "180" ? { top: "W", bottom: "L", left: "S", right: "S" } : { bottom: "W", top: "L", left: "S", right: "S" };
        return [["bottom", bottom, [X(Lx / 2), Y(Ly * 0.8)]], ["top", top, [X(Lx / 2), Y(Ly * 0.22)]], ["left", left, [X(r0 * 0.4), Y(ym)]], ["right", right, [X(Lx - r0 * 0.4), Y(ym)]]]
            .map(([k, pts, c]) => ({ k, pts, id: role[k], c: gl(role[k]), at: c }));
    })() : [];

    // pareti: fasce esterne
    const T = 8, gap = 4;
    const wallStrip = (u0, u1, side) => {
        // side: "wind" (u=0), "lee" (u=d), "v0", "v1"
        const r = side === "wind" ? rect(0, 0, 0, g.b) : side === "lee" ? rect(g.d, g.d, 0, g.b) : side === "v0" ? rect(u0, u1, 0, 0) : rect(u0, u1, g.b, g.b);
        const [cx0, cy0] = toPlan(g.d / 2, g.b / 2);
        const cx = ox + cx0 * s, cy = oy + cy0 * s;
        // spinge la fascia verso l'esterno
        if (r.w < 0.5) return { x: r.x + (r.x < cx ? -gap - T : gap), y: r.y, w: T, h: r.h };
        return { x: r.x, y: r.y + (r.y < cy ? -gap - T : gap), w: r.w, h: T };
    };
    const wl = (id) => W.local.find((z) => z.id === id);
    const strips = [];
    if (wl("D")) strips.push({ id: "D", ...wallStrip(0, 0, "wind"), c: wl("D").cA });
    if (wl("E")) strips.push({ id: "E", ...wallStrip(0, 0, "lee"), c: wl("E").cA });
    let u = 0;
    W.lat.forEach(([id, w]) => {
        const z = wl(id);
        if (!z) return;
        ["v0", "v1"].forEach((side) => strips.push({ id, ...wallStrip(u, Math.min(u + w, g.d), side), c: z.cA }));
        u += w;
    });

    // frecce del vento
    const arrows = [];
    const k = 3;
    for (let i = 0; i < k; i++) {
        const t = (i + 1) / (k + 1);
        if (dir === "90") { const y = oy + Ly * s * t; arrows.push([12, y, ox - 22, y]); }
        else if (dir === "180") { const x = ox + Lx * s * t; arrows.push([x, 8, x, oy - 22]); }
        else { const x = ox + Lx * s * t; arrows.push([x, VH - 8, x, oy + Ly * s + 22]); }
    }
    const label = (z) => {
        const r = rect(z.u0, z.u1, z.v0, z.v1);
        return { ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 };
    };
    const ridge = (() => {
        if (input.roofType !== "duo" || R.zones === "flat") return null;
        return [ox, oy + (Ly / 2) * s, ox + Lx * s, oy + (Ly / 2) * s];
    })();

    return (
        <svg viewBox={`0 0 ${VW} ${VH}`} className="mx-auto block w-full max-w-[560px]" role="img" aria-label="Pianta dell'edificio con le zone di pressione">
            <defs>
                <marker id="wind-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0,0 L10,5 L0,10 z" fill="#0ea5e9" />
                </marker>
            </defs>
            <rect x={ox} y={oy} width={Lx * s} height={Ly * s} fill="#f8fafc" stroke="#94a3b8" />
            {zones.map((z, i) => {
                const r = label(z);
                return (
                    <g key={i}>
                        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={cpeFill(z.c)} stroke="#ffffff" strokeWidth="1" />
                        {r.w > 16 && r.h > 12 && <text x={r.cx} y={r.cy + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">{z.id}</text>}
                        {r.w > 40 && r.h > 28 && <text x={r.cx} y={r.cy + 15} textAnchor="middle" fontSize="8.5" fill="#475569">{sg(z.c)}</text>}
                    </g>
                );
            })}
            {hipFaces.map((f) => (
                <g key={f.k}>
                    <polygon points={f.pts} fill={cpeFill(f.c)} stroke="#ffffff" />
                    <text x={f.at[0]} y={f.at[1] + 3} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">{f.id}</text>
                </g>
            ))}
            {ridge && <line x1={ridge[0]} y1={ridge[1]} x2={ridge[2]} y2={ridge[3]} stroke="#475569" strokeDasharray="5 3" strokeWidth="1" />}
            <rect x={ox} y={oy} width={Lx * s} height={Ly * s} fill="none" stroke="#64748b" strokeWidth="1.2" />
            {strips.map((st, i) => (
                <g key={i}>
                    <rect x={st.x} y={st.y} width={Math.max(st.w, 0.5)} height={Math.max(st.h, 0.5)} fill={cpeFill(st.c)} stroke="#94a3b8" strokeWidth="0.5" />
                    {(st.w > 14 || st.h > 14) && <text x={st.x + st.w / 2} y={st.y + st.h / 2 + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">{st.id}</text>}
                </g>
            ))}
            {arrows.map(([x1, y1, x2, y2], i) => <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0ea5e9" strokeWidth="2" markerEnd="url(#wind-arrow)" />)}
            <text x={ox + (Lx * s) / 2} y={dir === "180" ? oy + Ly * s + 34 : oy - 30} textAnchor="middle" fontSize="9" fill="#64748b">L<tspan baselineShift="sub" fontSize="7">x</tspan> = {fmt(Lx, 2)} m</text>
            <text x={ox + Lx * s + 30} y={oy + (Ly * s) / 2} textAnchor="middle" fontSize="9" fill="#64748b" transform={`rotate(90 ${ox + Lx * s + 30} ${oy + (Ly * s) / 2})`}>L<tspan baselineShift="sub" fontSize="7">y</tspan> = {fmt(Ly, 2)} m</text>
        </svg>
    );
}
