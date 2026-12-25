// src/components/mechanics/MohrCircleTool.jsx
//
// Calcolatore: cerchi di Mohr.
//  - Stato piano di tensione (o di deformazione): cerchio, punti X e Y, tensioni
//    principali, τmax, polo delle giaciture, giacitura ruotata di θ (trascinabile
//    sul cerchio) ed elemento ruotato; opzionalmente i tre cerchi con σz = 0.
//  - Stato triassiale: tensioni principali (Jacobi), i tre cerchi con la zona
//    ammissibile (arbelo), invarianti, tensioni ottaedriche e il punto
//    rappresentativo di una giacitura di normale n assegnata.

import { useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import Tex from "../Tex";
import { Card, CardTitle, InfoBox, NumberField, ResultGrid, ResultRow, SelectField, fmt } from "../steel/kit";
import {
    equivalentStresses, planeState, poleOf, sort3, spatialState, stressAt, tractionOn,
} from "../../lib/mechanics/mohr";

const DEFAULT = {
    mode: "plane",
    qty: "stress",
    unit: "MPa",
    sx: 80, sy: -40, txy: 30,
    ex: 600, ey: -200, gxy: 400,
    theta: 25,
    three: false,
    cubes: true,
    pole: true,
    s3d: { sx: 60, sy: -20, sz: 30, txy: 25, tyz: -15, txz: 10 },
    n: [1, 1, 1],
};
const UNITS = ["MPa", "N/mm²", "kN/cm²", "kPa", "kg/cm²"].map((u) => ({ value: u, label: u }));
const COL = { circle: "#7c3aed", x: "#0284c7", y: "#dc2626", q: "#16a34a", pole: "#ea580c", grid: "#e2e8f0", axis: "#475569" };
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const texN = (v, d = 2) => fmt(v, d).replace(",", "{,}");
const sgn = (v, d = 2) => (v > 0 ? "+" : "") + fmt(v, d);

// pedici: "σ_x", "τ_max", "σ_(θ+90°)" → testo con pedice (HTML <sub> o SVG <tspan>)
const SUB_RE = /_(\([^)]*\)|[A-Za-z0-9α-ωθ]+(?:,[A-Za-z0-9]+)*)/g;
function lab(text, svg = false) {
    if (typeof text !== "string") return text;
    const out = [];
    let last = 0;
    for (const m of text.matchAll(SUB_RE)) {
        if (m.index > last) out.push(text.slice(last, m.index));
        const s = m[1].replace(/^\((.*)\)$/, "$1");
        out.push(svg ? <tspan key={m.index} baselineShift="sub" fontSize="0.75em">{s}</tspan> : <sub key={m.index}>{s}</sub>);
        last = m.index + m[0].length;
    }
    if (!last) return text;
    if (last < text.length) out.push(text.slice(last));
    return out;
}

// passo "rotondo" per la griglia
function niceStep(span, target = 8) {
    const raw = span / target;
    const p = 10 ** Math.floor(Math.log10(raw || 1));
    const m = raw / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

function Toggle({ value, onChange, options }) {
    return (
        <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5">
            {options.map(([v, l]) => (
                <button key={v} type="button" onClick={() => onChange(v)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${value === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
            ))}
        </div>
    );
}

function Check({ checked, onChange, children }) {
    return (
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
            <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-violet-600" />
            {children}
        </label>
    );
}

// ---------------------------------------------------------------------------
// Piano di Mohr: trasformazione coordinate e assi
// ---------------------------------------------------------------------------
const W = 660, H = 440, PAD = 46;

function makeFrame(sMin, sMax, tHalf, tauDown, dims = {}) {
    const w = dims.w ?? W, h = dims.h ?? H, pad = dims.pad ?? PAD;
    if (!(sMax - sMin > 1e-9)) { sMin -= 1; sMax += 1; }
    if (!(tHalf > 1e-9)) tHalf = (sMax - sMin) / 4;
    const k = Math.min((w - 2 * pad) / (sMax - sMin), (h - 2 * pad) / (2 * tHalf));
    const sMid = (sMin + sMax) / 2;
    return {
        k, W: w, H: h,
        X: (s) => w / 2 + (s - sMid) * k,
        Y: (t) => h / 2 + (tauDown ? t : -t) * k,
        sOf: (x) => sMid + (x - w / 2) / k,
        sMin: sMid - (w / 2) / k, sMax: sMid + (w / 2) / k,
        tLim: (h / 2) / k,
    };
}

function Axes({ f, sLab, tLab, tauDown, unit }) {
    const step = niceStep(f.sMax - f.sMin);
    const ticks = [];
    for (let v = Math.ceil(f.sMin / step) * step; v <= f.sMax; v += step) ticks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
    const tticks = [];
    for (let v = Math.ceil(-f.tLim / step) * step; v <= f.tLim; v += step) tticks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
    const { W, H } = f;
    const x0 = f.X(0), y0 = f.Y(0);
    const x0in = x0 > 8 && x0 < W - 8;
    return (
        <g>
            {ticks.map((v) => <line key={"gs" + v} x1={f.X(v)} x2={f.X(v)} y1={0} y2={H} stroke={COL.grid} strokeWidth={1} />)}
            {tticks.map((v) => <line key={"gt" + v} x1={0} x2={W} y1={f.Y(v)} y2={f.Y(v)} stroke={COL.grid} strokeWidth={1} />)}
            <line x1={4} x2={W - 6} y1={y0} y2={y0} stroke={COL.axis} strokeWidth={1.3} />
            <path d={`M ${W - 4} ${y0} l -9 -4 v 8 z`} fill={COL.axis} />
            <text x={W - 8} y={y0 - 8} textAnchor="end" fontSize={14} fontStyle="italic" fill={COL.axis}>{sLab}</text>
            {x0in && (
                <>
                    <line x1={x0} x2={x0} y1={6} y2={H - 6} stroke={COL.axis} strokeWidth={1.3} />
                    {tauDown
                        ? <path d={`M ${x0} ${H - 4} l -4 -9 h 8 z`} fill={COL.axis} />
                        : <path d={`M ${x0} 4 l -4 9 h 8 z`} fill={COL.axis} />}
                    <text x={x0 + 8} y={tauDown ? H - 10 : 18} fontSize={14} fontStyle="italic" fill={COL.axis}>{tLab}</text>
                </>
            )}
            {ticks.filter((v) => v !== 0 || !x0in).map((v) => (
                <text key={"ls" + v} x={f.X(v)} y={y0 + 13} textAnchor="middle" fontSize={9.5} fill="#94a3b8">{fmt(v, step < 1 ? 1 : 0)}</text>
            ))}
            {x0in && tticks.filter((v) => v !== 0).map((v) => (
                <text key={"lt" + v} x={x0 - 4} y={f.Y(v) + 3} textAnchor="end" fontSize={9.5} fill="#94a3b8">{fmt(v, step < 1 ? 1 : 0)}</text>
            ))}
            <text x={6} y={14} fontSize={10} fill="#94a3b8">[{unit}]</text>
        </g>
    );
}

function Dot({ x, y, color, r = 4.5, label, dx = 7, dy = -7, anchor = "start", bold }) {
    return (
        <g>
            <circle cx={x} cy={y} r={r} fill={color} stroke="white" strokeWidth={1.5} />
            {label && <text x={x + dx} y={y + dy} textAnchor={anchor} fontSize={12} fontWeight={bold ? 700 : 600} fill={color}
                stroke="white" strokeWidth={3} paintOrder="stroke">{lab(label, true)}</text>}
        </g>
    );
}

// arco "2θ" da X a Q attorno al centro (verso visivo antiorario se 2θ > 0)
function arcPath(cx, cy, r, a0, a1) {
    const p = (a) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    const d = a1 - a0;
    return `M ${x0} ${y0} A ${r} ${r} 0 ${Math.abs(d) > Math.PI ? 1 : 0} ${d > 0 ? 0 : 1} ${x1} ${y1}`;
}

// ---------------------------------------------------------------------------
// Stato piano
// ---------------------------------------------------------------------------
function PlaneMohrSVG({ st, theta, setTheta, sym, showThree, showPole, showCubes, unit }) {
    const svgRef = useRef(null);
    const drag = useRef(false);
    const q = stressAt(st, theta);
    const s3 = showThree ? sort3(st.s1, st.s2, 0) : null;
    const sMin = Math.min(st.s2, showThree ? 0 : st.s2, 0);
    const sMax = Math.max(st.s1, 0);
    const tHalf = showThree ? (s3[0] - s3[2]) / 2 : st.R;
    const f = makeFrame(sMin, sMax, tHalf, true, showCubes ? { w: 780, h: 640, pad: 150 } : {});
    const cx = f.X(st.C), cy = f.Y(0), R = st.R * f.k;
    const X = { x: f.X(st.sx), y: f.Y(st.txy) };
    const Yp = { x: f.X(st.sy), y: f.Y(-st.txy) };
    const Q = { x: f.X(q.sn), y: f.Y(q.tn) };
    const Q2 = { x: f.X(q.sn90), y: f.Y(-q.tn) };
    const P = poleOf(st);
    const Pp = { x: f.X(P.s), y: f.Y(P.t) };
    const angX = Math.atan2(-(X.y - cy), X.x - cx); // angolo visivo di X
    const twoT = (2 * theta * Math.PI) / 180;

    const onMove = (e) => {
        if (!drag.current || !svgRef.current || st.R <= 0) return;
        const m = svgRef.current.getScreenCTM();
        if (!m) return;
        const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
        const a = Math.atan2(-(pt.y - cy), pt.x - cx);
        let t = ((a - angX) * 180) / Math.PI / 2;
        while (t > 90) t -= 180;
        while (t <= -90) t += 180;
        setTheta(Math.round(t * 2) / 2);
    };

    // tre cerchi (σz = 0)
    const extra = showThree ? [[s3[0], s3[2]], [s3[0], s3[1]], [s3[1], s3[2]]] : [];

    // cubetto mobile: elemento ruotato della giacitura θ corrente, accanto al punto N
    let cubes = [];
    if (showCubes) {
        const qq = stressAt(st, theta);
        const px = f.X(qq.sn), py = f.Y(qq.tn);
        const phi = st.R > 0 ? Math.atan2(-(py - cy), px - cx) : 0;
        cubes = placeCubes([{ th: theta, color: COL.q, tag: `θ = ${fmt(theta, 1)}°`, px, py, phi }], cx, cy, R, f);
    }
    const maxS = Math.max(Math.abs(st.s1), Math.abs(st.s2), st.R, 1e-9);

    return (
        <svg ref={svgRef} viewBox={`0 0 ${f.W} ${f.H}`} className="w-full touch-none select-none"
            onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); onMove(e); }}
            onPointerMove={onMove}
            onPointerUp={() => { drag.current = false; }}
            style={{ cursor: st.R > 0 ? "crosshair" : "default" }}>
            <Axes f={f} sLab={sym.s} tLab={sym.t} tauDown unit={unit} />
            {extra.map(([a, b], i) => {
                const c = (a + b) / 2, r = Math.abs(a - b) / 2;
                return <circle key={i} cx={f.X(c)} cy={cy} r={r * f.k} fill={i === 0 ? "rgba(124,58,237,0.05)" : "none"} stroke="#a78bfa" strokeWidth={1.2} strokeDasharray="5 4" />;
            })}
            <circle cx={cx} cy={cy} r={R} fill={showThree ? "none" : "rgba(124,58,237,0.06)"} stroke={COL.circle} strokeWidth={2.2} />
            {/* τmax */}
            <line x1={cx} x2={cx} y1={cy - R} y2={cy + R} stroke="#c4b5fd" strokeWidth={1} strokeDasharray="3 3" />
            {/* diametro XY */}
            <line x1={X.x} y1={X.y} x2={Yp.x} y2={Yp.y} stroke="#64748b" strokeWidth={1.4} />
            {/* giacitura θ */}
            {Math.abs(theta) > 1e-9 && R > 0 && (
                <>
                    <line x1={Q.x} y1={Q.y} x2={Q2.x} y2={Q2.y} stroke={COL.q} strokeWidth={1.6} />
                    <path d={arcPath(cx, cy, Math.max(18, R * 0.3), angX, angX + twoT)} fill="none" stroke={COL.q} strokeWidth={1.4} />
                    <text x={cx + Math.max(18, R * 0.3) * Math.cos(angX + twoT / 2) * 1.35} y={cy - Math.max(18, R * 0.3) * Math.sin(angX + twoT / 2) * 1.35 + 4}
                        textAnchor="middle" fontSize={11} fontWeight={700} fill={COL.q} stroke="white" strokeWidth={3} paintOrder="stroke">2θ</text>
                </>
            )}
            {/* polo */}
            {showPole && R > 0 && (
                <>
                    <line x1={Pp.x} y1={Pp.y} x2={X.x} y2={X.y} stroke={COL.pole} strokeWidth={1} strokeDasharray="4 3" />
                    <line x1={Pp.x} y1={Pp.y} x2={Yp.x} y2={Yp.y} stroke={COL.pole} strokeWidth={1} strokeDasharray="4 3" />
                    {Math.abs(theta) > 1e-9 && <line x1={Pp.x} y1={Pp.y} x2={Q.x} y2={Q.y} stroke={COL.pole} strokeWidth={1.4} strokeDasharray="6 3" />}
                    <line x1={Pp.x} y1={Pp.y} x2={f.X(st.s1)} y2={cy} stroke="#fb923c" strokeWidth={1} strokeDasharray="2 3" />
                    <line x1={Pp.x} y1={Pp.y} x2={f.X(st.s2)} y2={cy} stroke="#fb923c" strokeWidth={1} strokeDasharray="2 3" />
                </>
            )}
            {/* cubetti */}
            {cubes.map((c, i) => (
                <line key={"l" + i} x1={c.px} y1={c.py} x2={c.x} y2={c.y} stroke={c.color} strokeOpacity={0.55} strokeWidth={1} strokeDasharray="4 3" />
            ))}
            {cubes.map((c, i) => <MiniElement key={"c" + i} x={c.x} y={c.y} st={st} theta={c.th} maxS={maxS} color={c.color} tag={c.tag} />)}
            {/* punti */}
            <Dot x={cx} y={cy} color={COL.circle} r={3.5} label="C" dx={-6} dy={16} anchor="end" />
            <Dot x={f.X(st.s1)} y={cy} color="#111827" r={4} label={`${sym.s}_1`} dx={6} dy={16} />
            {R > 0 && <Dot x={f.X(st.s2)} y={cy} color="#111827" r={4} label={`${sym.s}_2`} dx={-6} dy={16} anchor="end" />}
            {/* con τ verso il basso il punto più basso è τ_max (= +R), il più alto τ_min (= −R) */}
            {R > 0 && <Dot x={cx} y={cy + R} color={COL.circle} r={3} label={`${sym.t}_max`} dx={6} dy={14} />}
            {R > 0 && <Dot x={cx} y={cy - R} color={COL.circle} r={3} label={`${sym.t}_min`} dx={6} dy={-6} />}
            <Dot x={X.x} y={X.y} color={COL.x} label="X" bold dx={X.x >= cx ? 8 : -8} anchor={X.x >= cx ? "start" : "end"} dy={X.y >= cy ? 14 : -7} />
            <Dot x={Yp.x} y={Yp.y} color={COL.y} label="Y" bold dx={Yp.x >= cx ? 8 : -8} anchor={Yp.x >= cx ? "start" : "end"} dy={Yp.y >= cy ? 14 : -7} />
            {Math.abs(theta) > 1e-9 && R > 0 && (
                <>
                    <Dot x={Q.x} y={Q.y} color={COL.q} label="N" bold dx={Q.x >= cx ? 8 : -8} anchor={Q.x >= cx ? "start" : "end"} dy={Q.y >= cy ? 14 : -7} />
                    <Dot x={Q2.x} y={Q2.y} color={COL.q} r={3.5} label="N′" dx={Q2.x >= cx ? 8 : -8} anchor={Q2.x >= cx ? "start" : "end"} dy={Q2.y >= cy ? 14 : -7} />
                </>
            )}
            {showPole && R > 0 && <Dot x={Pp.x} y={Pp.y} color={COL.pole} label="P (polo)" dx={Pp.x >= cx ? 8 : -8} anchor={Pp.x >= cx ? "start" : "end"} dy={Pp.y >= cy ? 14 : -7} />}
        </svg>
    );
}

// freccia da (x1,y1) a (x2,y2)
function Arrow({ x1, y1, x2, y2, color, w = 2, hs = 9, hw = 4 }) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (L < 1) return null;
    const h = Math.min(hs, L * 0.45);
    const p1 = [x2 - h * Math.cos(a) + hw * Math.sin(a), y2 - h * Math.sin(a) - hw * Math.cos(a)];
    const p2 = [x2 - h * Math.cos(a) - hw * Math.sin(a), y2 - h * Math.sin(a) + hw * Math.cos(a)];
    return (
        <g>
            <line x1={x1} y1={y1} x2={x2 - (h - 1) * Math.cos(a)} y2={y2 - (h - 1) * Math.sin(a)} stroke={color} strokeWidth={w} />
            <path d={`M ${x2} ${y2} L ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} z`} fill={color} />
        </g>
    );
}

// Cubetto in miniatura ruotato di θ (visto nel piano): frecce normali uscenti se di
// trazione, entranti se di compressione; frecce tangenziali lungo le facce. Le due
// facce di normale θ (quelle rappresentate dal punto sul cerchio) hanno il colore del punto.
function MiniElement({ x, y, st, theta, maxS, color, tag }) {
    const h = 22;
    const q = stressAt(st, theta);
    const th = (theta * Math.PI) / 180;
    const e1 = [Math.cos(th), Math.sin(th)], e2 = [-Math.sin(th), Math.cos(th)];
    const P = (u, v) => [x + u * e1[0] + v * e2[0], y - (u * e1[1] + v * e2[1])];
    const tiny = maxS * 1e-6;
    const nLen = (v) => (Math.abs(v) < tiny ? 0 : 8 + 20 * Math.min(1, Math.abs(v) / maxS));
    const faces = [
        { n: [1, 0], t: [0, 1], s: q.sn, hi: true },
        { n: [0, 1], t: [-1, 0], s: q.sn90, hi: false },
        { n: [-1, 0], t: [0, -1], s: q.sn, hi: true },
        { n: [0, -1], t: [1, 0], s: q.sn90, hi: false },
    ];
    const corners = [P(-h, -h), P(h, -h), P(h, h), P(-h, h)];
    const Lt = Math.abs(q.tn) < tiny ? 0 : 2 * h * (0.45 + 0.5 * Math.min(1, Math.abs(q.tn) / maxS));
    const sg = Math.sign(q.tn);
    return (
        <g>
            <circle cx={x} cy={y} r={h + 31} fill="white" fillOpacity={0.88} />
            <path d={`M ${corners.map((p) => p.join(" ")).join(" L ")} z`} fill="#eff6ff" stroke={color} strokeWidth={1.5} />
            {faces.map((fc, i) => {
                const col = fc.hi ? color : "#94a3b8";
                const L = nLen(fc.s);
                const base = P(fc.n[0] * h, fc.n[1] * h);
                const out = P(fc.n[0] * (h + L), fc.n[1] * (h + L));
                const off = h + 6;
                const t0 = P(fc.n[0] * off - fc.t[0] * Lt / 2 * sg, fc.n[1] * off - fc.t[1] * Lt / 2 * sg);
                const t1 = P(fc.n[0] * off + fc.t[0] * Lt / 2 * sg, fc.n[1] * off + fc.t[1] * Lt / 2 * sg);
                return (
                    <g key={i}>
                        {L > 0 && (fc.s > 0
                            ? <Arrow x1={base[0]} y1={base[1]} x2={out[0]} y2={out[1]} color={col} w={2.4} hs={8} hw={4} />
                            : <Arrow x1={out[0]} y1={out[1]} x2={base[0]} y2={base[1]} color={col} w={2.4} hs={8} hw={4} />)}
                        {Lt > 0 && <Arrow x1={t0[0]} y1={t0[1]} x2={t1[0]} y2={t1[1]} color={col} w={1.8} hs={7} hw={3.4} />}
                    </g>
                );
            })}
            {tag && <text x={x} y={y + h + 46} textAnchor="middle" fontSize={13} fontWeight={600} fill={color}
                stroke="white" strokeWidth={3} paintOrder="stroke">{lab(tag, true)}</text>}
        </g>
    );
}

// Posizione dei cubetti attorno al cerchio: sul prolungamento del raggio del punto
// (con più cubetti, quelli che si sovrappongono vanno su un anello esterno).
function placeCubes(items, cx, cy, R, f) {
    const placed = [];
    const GAP = 96, RING = 110, MIN = 120;
    for (const it of items) {
        let lvl = 0;
        const clash = (l) => placed.some((p) => {
            if (p.lvl !== l) return false;
            const r = R + GAP + l * RING;
            const xa = cx + r * Math.cos(it.phi), ya = cy - r * Math.sin(it.phi);
            return Math.hypot(xa - p.x, ya - p.y) < MIN;
        });
        while (lvl < 3 && clash(lvl)) lvl++;
        const r = R + GAP + lvl * RING;
        const x = Math.min(f.W - 56, Math.max(56, cx + r * Math.cos(it.phi)));
        const y = Math.min(f.H - 72, Math.max(56, cy - r * Math.sin(it.phi)));
        placed.push({ ...it, lvl, x, y });
    }
    return placed;
}

// Elemento ruotato di θ con le tensioni sulle quattro facce
function ElementSVG({ st, theta, sym, unit }) {
    const S = 320, c = S / 2, h = 58;
    const q = stressAt(st, theta);
    const th = (theta * Math.PI) / 180;
    const e1 = [Math.cos(th), Math.sin(th)], e2 = [-Math.sin(th), Math.cos(th)];
    const P = (u, v) => [c + u * e1[0] + v * e2[0], c - (u * e1[1] + v * e2[1])]; // coordinate locali → schermo
    const maxS = Math.max(Math.abs(st.s1), Math.abs(st.s2), st.R, 1e-9);
    const len = (v) => (Math.abs(v) < maxS * 1e-6 ? 0 : 16 + 34 * Math.min(1, Math.abs(v) / maxS));
    const faces = [
        { n: [1, 0], t: [0, 1], s: q.sn, tau: q.tn, col: COL.x },
        { n: [0, 1], t: [-1, 0], s: q.sn90, tau: q.tn, col: COL.y },
        { n: [-1, 0], t: [0, -1], s: q.sn, tau: q.tn, col: COL.x },
        { n: [0, -1], t: [1, 0], s: q.sn90, tau: q.tn, col: COL.y },
    ];
    const corners = [P(-h, -h), P(h, -h), P(h, h), P(-h, h)];
    const ax = (u, v) => P(u, v);
    return (
        <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[380px]">
            {/* assi globali */}
            <Arrow x1={c} y1={c} x2={c + 135} y2={c} color="#cbd5e1" w={1} />
            <Arrow x1={c} y1={c} x2={c} y2={c - 135} color="#cbd5e1" w={1} />
            <text x={c + 136} y={c + 14} fontSize={11} fill="#94a3b8" textAnchor="end" fontStyle="italic">x</text>
            <text x={c + 8} y={c - 128} fontSize={11} fill="#94a3b8" fontStyle="italic">y</text>
            {/* elemento */}
            <path d={`M ${corners.map((p) => p.join(" ")).join(" L ")} z`} fill="rgba(124,58,237,0.08)" stroke={COL.circle} strokeWidth={1.6} />
            {Math.abs(theta) > 1e-9 && (
                <>
                    <line x1={c} y1={c} x2={ax(h + 8, 0)[0]} y2={ax(h + 8, 0)[1]} stroke={COL.q} strokeWidth={1} strokeDasharray="3 2" />
                    <path d={arcPath(c, c, 26, 0, th)} fill="none" stroke={COL.q} strokeWidth={1.2} />
                    <text x={c + 34 * Math.cos(th / 2)} y={c - 34 * Math.sin(th / 2) + 4} fontSize={11} fontWeight={700} fill={COL.q} textAnchor="middle">θ</text>
                </>
            )}
            {faces.map((fc, i) => {
                const L = len(fc.s);
                const base = P(fc.n[0] * h, fc.n[1] * h);
                const out = P(fc.n[0] * (h + L), fc.n[1] * (h + L));
                const nArrow = L > 0 && (fc.s > 0
                    ? <Arrow x1={base[0]} y1={base[1]} x2={out[0]} y2={out[1]} color={fc.col} />
                    : <Arrow x1={out[0]} y1={out[1]} x2={base[0]} y2={base[1]} color={fc.col} />);
                const Lt = Math.abs(fc.tau) < maxS * 1e-6 ? 0 : h * (0.6 + 0.9 * Math.min(1, Math.abs(fc.tau) / maxS));
                const off = h + 9;
                const sg = Math.sign(fc.tau);
                const t0 = P(fc.n[0] * off - fc.t[0] * Lt / 2 * sg, fc.n[1] * off - fc.t[1] * Lt / 2 * sg);
                const t1 = P(fc.n[0] * off + fc.t[0] * Lt / 2 * sg, fc.n[1] * off + fc.t[1] * Lt / 2 * sg);
                const lab = P(fc.n[0] * (h + Math.max(L, 14) + 14), fc.n[1] * (h + Math.max(L, 14) + 14));
                return (
                    <g key={i}>
                        {nArrow}
                        {Lt > 0 && <Arrow x1={t0[0]} y1={t0[1]} x2={t1[0]} y2={t1[1]} color={COL.q} w={1.6} />}
                        {i < 2 && (
                            <text x={lab[0]} y={lab[1] + 4} textAnchor="middle" fontSize={10.5} fontWeight={700} fill={fc.col} stroke="white" strokeWidth={3} paintOrder="stroke">
                                {fmt(fc.s, 1)}
                            </text>
                        )}
                    </g>
                );
            })}
            <text x={8} y={S - 24} fontSize={10.5} fill={COL.q} fontWeight={600}>{lab(`${sym.t}_θ = ${fmt(q.tn, 1)} ${unit}`, true)}</text>
            <text x={8} y={S - 10} fontSize={10} fill="#64748b">{`θ = ${fmt(theta, 1)}°`}</text>
        </svg>
    );
}

// Cuneo tagliato dalla giacitura θ: sulle facce cartesiane agiscono σx, σy, τxy, sulla
// faccia inclinata σθ e τθ (equilibrio alla traslazione → formule del cerchio).
function WedgeSVG({ st, theta, sym, unit }) {
    const S = 340;
    const th = (theta * Math.PI) / 180;
    const c = Math.cos(th), sn = Math.sin(th);
    if (Math.abs(c) < 0.08 || Math.abs(sn) < 0.08) {
        return (
            <div className="flex h-[260px] items-center justify-center px-6 text-center text-sm text-slate-500">
                Con θ vicino a 0° o a ±90° la giacitura coincide con una faccia dell'elemento e il cuneo degenera: scegli un angolo intermedio.
            </div>
        );
    }
    const q = stressAt(st, theta);
    const cxs = Math.sign(c), sys = Math.sign(sn);
    const Lh = 150;
    // vertici in coordinate fisiche (y verso l'alto): O, A sull'asse x, B sull'asse y
    const O = [0, 0], A = [cxs * Lh * Math.abs(sn), 0], B = [0, sys * Lh * Math.abs(c)];
    const G = [(A[0] + B[0]) / 3, (A[1] + B[1]) / 3];
    const scr = ([x, y]) => [S / 2 + (x - G[0]), S / 2 - (y - G[1]) + 6];
    const maxS = Math.max(Math.abs(st.s1), Math.abs(st.s2), st.R, 1e-9);
    const tiny = maxS * 1e-6;
    const nL = (v) => (Math.abs(v) < tiny ? 0 : 16 + 30 * Math.min(1, Math.abs(v) / maxS));
    const tL = (v) => (Math.abs(v) < tiny ? 0 : 22 + 30 * Math.min(1, Math.abs(v) / maxS));
    const add = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k];
    const mid = (p1, p2) => [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
    // facce: punto medio, normale uscente, tangente (verso positivo della τ), tensioni
    const faces = [
        // faccia di normale uscente −cxs·x (lato OB): trazione −cxs(σx, τxy)
        { m: mid(O, B), n: [-cxs, 0], s: st.sx, tv: [0, -cxs * st.txy], col: COL.x, ls: `${sym.s}_x`, lt: `${sym.t}_xy` },
        // faccia di normale uscente −sys·y (lato OA): trazione −sys(τxy, σy)
        { m: mid(O, A), n: [0, -sys], s: st.sy, tv: [-sys * st.txy, 0], col: COL.y, ls: `${sym.s}_y`, lt: `${sym.t}_xy` },
        // faccia inclinata (normale n = θ)
        { m: mid(A, B), n: [c, sn], s: q.sn, tv: [-sn * q.tn, c * q.tn], col: COL.q, ls: `${sym.s}_θ`, lt: `${sym.t}_θ` },
    ];
    // verso del testo in funzione della direzione (fisica) in cui va posto
    const anchorOf = (d) => (d[0] > 0.35 ? "start" : d[0] < -0.35 ? "end" : "middle");
    const dyOf = (d) => (d[1] > 0.35 ? -3 : d[1] < -0.35 ? 12 : 4);
    const unit2 = (p1, p2) => { const v = [p2[0] - p1[0], p2[1] - p1[1]], L = Math.hypot(v[0], v[1]) || 1; return [v[0] / L, v[1] / L]; };
    // spostamento lungo la faccia della freccia tangenziale (verso il vertice indicato)
    const towards = [O, O, B];
    const arrows = faces.map((fc, i) => {
        const L = nL(fc.s);
        const base = fc.m;
        const out = add(base, fc.n, L);
        const tmag = Math.hypot(fc.tv[0], fc.tv[1]);
        const td = tmag > tiny ? [fc.tv[0] / tmag, fc.tv[1] / tmag] : null;
        const Lt = tL(tmag);
        const u = unit2(base, towards[i]);
        const tc = add(add(base, u, Lt / 2 + 8), fc.n, 8); // centro della freccia tangenziale
        const tb = td ? add(tc, td, -Lt / 2) : tc;
        const te = td ? add(tc, td, Lt / 2) : tc;
        const labN = add(base, fc.n, Math.max(L, 6) + 6);
        const labT = add(add(tc, u, Lt / 2 + 4), fc.n, 10); // all'estremità della freccia tangenziale
        const ancT = Math.abs(fc.n[0]) < 0.35 ? anchorOf(u) : anchorOf(fc.n);
        return {
            a: (
                <g key={"a" + i}>
                    {L > 0 && (fc.s > 0
                        ? <Arrow x1={scr(base)[0]} y1={scr(base)[1]} x2={scr(out)[0]} y2={scr(out)[1]} color={fc.col} />
                        : <Arrow x1={scr(out)[0]} y1={scr(out)[1]} x2={scr(base)[0]} y2={scr(base)[1]} color={fc.col} />)}
                    {td && <Arrow x1={scr(tb)[0]} y1={scr(tb)[1]} x2={scr(te)[0]} y2={scr(te)[1]} color={fc.col} w={1.6} />}
                </g>
            ),
            t: (
            <g key={"t" + i}>
                <text x={scr(labN)[0]} y={scr(labN)[1] + dyOf(fc.n)} textAnchor={anchorOf(fc.n)} fontSize={11} fontWeight={700} fill={fc.col} stroke="white" strokeWidth={3} paintOrder="stroke">
                    {lab(`${fc.ls} = ${fmt(fc.s, 1)}`, true)}
                </text>
                {td && (
                    <text x={scr(labT)[0]} y={scr(labT)[1] + dyOf(fc.n)} textAnchor={ancT} fontSize={10.5} fontWeight={600} fill={fc.col} stroke="white" strokeWidth={3} paintOrder="stroke">
                        {lab(`${fc.lt} = ${fmt(i < 2 ? st.txy : q.tn, 1)}`, true)}
                    </text>
                )}
            </g>
            ),
        };
    });
    const pts = [O, A, B].map(scr);
    const nEnd = add(mid(A, B), [c, sn], -40);
    return (
        <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[380px]">
            <path d={`M ${pts.map((p) => p.join(" ")).join(" L ")} z`} fill="#eff6ff" stroke={COL.circle} strokeWidth={1.6} />
            {/* normale n della giacitura e angolo θ */}
            <line x1={scr(mid(A, B))[0]} y1={scr(mid(A, B))[1]} x2={scr(nEnd)[0]} y2={scr(nEnd)[1]} stroke="#94a3b8" strokeDasharray="3 3" />
            <text x={scr(nEnd)[0]} y={scr(nEnd)[1] + 4} textAnchor="middle" fontSize={10} fill="#64748b">n</text>
            {arrows.map((x) => x.a)}
            {arrows.map((x) => x.t)}
            <text x={8} y={S - 8} fontSize={10} fill="#64748b">{`θ = ${fmt(theta, 1)}° · valori in ${unit}`}</text>
        </svg>
    );
}

function ElementCard({ st, theta, sym, unit, strain }) {
    const [view, setView] = useState("element");
    if (strain) {
        return (
            <Card>
                <CardTitle>Elemento deformato</CardTitle>
                <StrainElementSVG st={st} theta={theta} />
            </Card>
        );
    }
    return (
        <Card>
            <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-800">{view === "element" ? "Elemento ruotato di θ" : "Equilibrio del cuneo"}</h3>
                <Toggle value={view} onChange={setView} options={[["element", "Elemento"], ["wedge", "Cuneo"]]} />
            </div>
            {view === "element" ? <ElementSVG st={st} theta={theta} sym={sym} unit={unit} /> : <WedgeSVG st={st} theta={theta} sym={sym} unit={unit} />}
        </Card>
    );
}

// Deformazione piana: elemento deformato (amplificato) e direzioni principali
function StrainElementSVG({ st, theta }) {
    const S = 300, c = S / 2, h = 70;
    const E = [[st.sx, st.txy], [st.txy, st.sy]]; // ε (γ/2 fuori diagonale), in µε
    const maxE = Math.max(Math.abs(st.s1), Math.abs(st.s2), 1e-9);
    const k = 0.18 / maxE; // amplificazione: deformazione massima disegnata 18 %
    const th = (theta * Math.PI) / 180;
    const e1 = [Math.cos(th), Math.sin(th)], e2 = [-Math.sin(th), Math.cos(th)];
    const loc = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([u, v]) => [u * e1[0] + v * e2[0], u * e1[1] + v * e2[1]]);
    const scr = ([x, y]) => [c + x, c - y];
    const def = loc.map(([x, y]) => [x + k * (E[0][0] * x + E[0][1] * y), y + k * (E[1][0] * x + E[1][1] * y)]);
    const tp = (st.thetaP * Math.PI) / 180;
    return (
        <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[380px]">
            <Arrow x1={c} y1={c} x2={c + 135} y2={c} color="#cbd5e1" w={1} />
            <Arrow x1={c} y1={c} x2={c} y2={c - 135} color="#cbd5e1" w={1} />
            <text x={c + 136} y={c + 14} fontSize={11} fill="#94a3b8" textAnchor="end" fontStyle="italic">x</text>
            <text x={c + 8} y={c - 128} fontSize={11} fill="#94a3b8" fontStyle="italic">y</text>
            <line x1={c - 125 * Math.cos(tp)} y1={c + 125 * Math.sin(tp)} x2={c + 125 * Math.cos(tp)} y2={c - 125 * Math.sin(tp)} stroke="#0f172a" strokeWidth={1} strokeDasharray="6 4" />
            <line x1={c + 125 * Math.sin(tp)} y1={c + 125 * Math.cos(tp)} x2={c - 125 * Math.sin(tp)} y2={c - 125 * Math.cos(tp)} stroke="#94a3b8" strokeWidth={1} strokeDasharray="6 4" />
            <text x={c + 128 * Math.cos(tp)} y={c - 128 * Math.sin(tp) - 4} fontSize={11} fontWeight={700} fill="#0f172a" textAnchor="middle">1</text>
            <path d={`M ${loc.map((p) => scr(p).join(" ")).join(" L ")} z`} fill="none" stroke="#94a3b8" strokeWidth={1.2} strokeDasharray="4 3" />
            <path d={`M ${def.map((p) => scr(p).join(" ")).join(" L ")} z`} fill="rgba(124,58,237,0.10)" stroke={COL.circle} strokeWidth={1.8} />
            <text x={8} y={S - 10} fontSize={10} fill="#64748b">{`θ = ${fmt(theta, 1)}° · deformata amplificata`}</text>
        </svg>
    );
}

// ---------------------------------------------------------------------------
// Stato triassiale
// ---------------------------------------------------------------------------
function SpatialMohrSVG({ sp, tr, unit }) {
    const { s1, s3 } = sp;
    const f = makeFrame(Math.min(s3, 0), Math.max(s1, 0), (s1 - s3) / 2, false);
    const cy = f.Y(0);
    const circ = (C, R) => {
        const x = f.X(C), r = Math.max(R * f.k, 0.01);
        return `M ${x - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 z`;
    };
    const [c23, c13, c12] = sp.circles;
    return (
        <svg viewBox={`0 0 ${f.W} ${f.H}`} className="w-full">
            <Axes f={f} sLab="σ" tLab="τ" unit={unit} />
            <path d={circ(c13.C, c13.R) + circ(c12.C, c12.R) + circ(c23.C, c23.R)} fill="rgba(124,58,237,0.13)" fillRule="evenodd" stroke="none" />
            {[c13, c12, c23].map((c, i) => (
                <circle key={i} cx={f.X(c.C)} cy={cy} r={c.R * f.k} fill="none" stroke={COL.circle} strokeWidth={i === 0 ? 2.2 : 1.6} />
            ))}
            <line x1={f.X(c13.C)} x2={f.X(c13.C)} y1={cy} y2={f.Y(c13.R)} stroke="#c4b5fd" strokeDasharray="3 3" />
            <Dot x={f.X(sp.s1)} y={cy} color="#111827" r={4} label={"σ_1"} dx={6} dy={16} />
            <Dot x={f.X(sp.s2)} y={cy} color="#111827" r={4} label={"σ_2"} dx={0} dy={16} anchor="middle" />
            <Dot x={f.X(sp.s3)} y={cy} color="#111827" r={4} label={"σ_3"} dx={-6} dy={16} anchor="end" />
            <Dot x={f.X(c13.C)} y={f.Y(c13.R)} color={COL.circle} r={3} label={"τ_max"} dx={6} dy={-6} />
            {tr && <Dot x={f.X(tr.sn)} y={f.Y(tr.tn)} color={COL.q} label="N" bold dx={8} dy={-8} />}
            {tr && <line x1={f.X(tr.sn)} x2={f.X(tr.sn)} y1={cy} y2={f.Y(tr.tn)} stroke={COL.q} strokeDasharray="3 3" />}
        </svg>
    );
}

// ---------------------------------------------------------------------------
// Tool
// ---------------------------------------------------------------------------
export default function MohrCircleTool() {
    const [s, setS] = useState(DEFAULT);
    const set = (patch) => setS((o) => ({ ...o, ...patch }));
    const strain = s.mode === "plane" && s.qty === "strain";
    const unit = strain ? "µε" : s.unit;
    const sym = strain ? { s: "ε", t: "γ/2" } : { s: "σ", t: "τ" };

    return (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
            <div className="space-y-4">
                <Card>
                    <CardTitle>Stato di tensione</CardTitle>
                    <Toggle value={s.mode} onChange={(v) => set({ mode: v })} options={[["plane", "Piano"], ["spatial", "Triassiale"]]} />
                    {s.mode === "plane" && (
                        <div className="mt-3">
                            <Toggle value={s.qty} onChange={(v) => set({ qty: v })} options={[["stress", "Tensioni"], ["strain", "Deformazioni"]]} />
                        </div>
                    )}
                    <div className="mt-3 grid grid-cols-2 gap-3">
                        {s.mode === "plane" && !strain && (
                            <>
                                <NumberField label={lab("σ_x")} value={s.sx} onChange={(v) => set({ sx: v })} />
                                <NumberField label={lab("σ_y")} value={s.sy} onChange={(v) => set({ sy: v })} />
                                <NumberField label={lab("τ_xy")} value={s.txy} onChange={(v) => set({ txy: v })} />
                                <SelectField label="Unità" value={s.unit} onChange={(v) => set({ unit: v })} options={UNITS} />
                            </>
                        )}
                        {strain && (
                            <>
                                <NumberField label={lab("ε_x")} unit="µε" value={s.ex} onChange={(v) => set({ ex: v })} />
                                <NumberField label={lab("ε_y")} unit="µε" value={s.ey} onChange={(v) => set({ ey: v })} />
                                <NumberField label={lab("γ_xy")} unit="µε" value={s.gxy} onChange={(v) => set({ gxy: v })} />
                            </>
                        )}
                        {s.mode === "spatial" && (
                            <>
                                {[["sx", "σ_x"], ["sy", "σ_y"], ["sz", "σ_z"], ["txy", "τ_xy"], ["tyz", "τ_yz"], ["txz", "τ_xz"]].map(([k, l]) => (
                                    <NumberField key={k} label={lab(l)} value={s.s3d[k]} onChange={(v) => set({ s3d: { ...s.s3d, [k]: v } })} />
                                ))}
                                <SelectField label="Unità" value={s.unit} onChange={(v) => set({ unit: v })} options={UNITS} />
                            </>
                        )}
                    </div>
                    <p className="mt-3 text-[11px] leading-4 text-slate-500">
                        {strain
                            ? lab("Allungamenti positivi; γ_xy positivo se l'angolo retto tra x e y diminuisce. Nel piano di Mohr si riporta γ/2.")
                            : lab("Trazione positiva; τ_xy positiva se sulla faccia di normale +x è diretta come +y.")}
                    </p>
                </Card>

                {s.mode === "plane" ? (
                    <PlaneControls s={s} set={set} strain={strain} sym={sym} />
                ) : (
                    <Card>
                        <CardTitle>Giacitura di normale n</CardTitle>
                        <div className="grid grid-cols-3 gap-2">
                            {["n_x", "n_y", "n_z"].map((l, i) => (
                                <NumberField key={l} label={lab(l)} step="0.1" value={s.n[i]} onChange={(v) => set({ n: s.n.map((x, j) => (j === i ? v : x)) })} />
                            ))}
                        </div>
                        <p className="mt-2 text-[11px] leading-4 text-slate-500">Il vettore viene normalizzato. Il punto N cade sempre nella zona ombreggiata tra i tre cerchi.</p>
                    </Card>
                )}

                <button type="button" onClick={() => setS(DEFAULT)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                    <RotateCcw size={15} /> Valori predefiniti
                </button>
            </div>

            <div className="space-y-4">
                {s.mode === "plane" ? <PlaneResults s={s} set={set} strain={strain} sym={sym} unit={unit} /> : <SpatialResults s={s} />}
            </div>
        </div>
    );
}

function planeOf(s, strain) {
    return strain ? planeState(num(s.ex), num(s.ey), num(s.gxy) / 2) : planeState(num(s.sx), num(s.sy), num(s.txy));
}

function PlaneControls({ s, set, strain, sym }) {
    const st = planeOf(s, strain);
    const pick = (t) => set({ theta: Math.round(t * 100) / 100 });
    const presets = [
        ["θ = 0", 0],
        [lab(`→ ${sym.s}_1`), st.thetaP],
        [lab(`→ ${sym.s}_2`), st.thetaP > 0 ? st.thetaP - 90 : st.thetaP + 90],
        [lab(`→ ${sym.t}_max`), st.thetaS],
    ];
    return (
        <Card>
            <CardTitle>Giacitura ruotata θ</CardTitle>
            <div className="flex items-center gap-3">
                <input type="range" min={-90} max={90} step={0.5} value={s.theta} onChange={(e) => set({ theta: Number(e.target.value) })} className="w-full accent-violet-600" />
                <div className="w-24 shrink-0"><NumberField label="θ [°]" step="0.5" value={s.theta} onChange={(v) => set({ theta: v })} /></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
                {presets.map(([l, t], i) => (
                    <button key={i} type="button" onClick={() => pick(t)}
                        className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100">{l}</button>
                ))}
            </div>
            <p className="mt-2 text-[11px] leading-4 text-slate-500">θ antiorario dall'asse x alla normale della giacitura. Puoi anche trascinare il punto sul cerchio.</p>
            <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                {!strain && <Check checked={s.cubes} onChange={(v) => set({ cubes: v })}>Cubetto sulla giacitura θ</Check>}
                {!strain && <Check checked={s.three} onChange={(v) => set({ three: v })}>{lab("Tre cerchi (stato piano: σ_z = 0)")}</Check>}
                <Check checked={s.pole} onChange={(v) => set({ pole: v })}>Polo delle giaciture</Check>
            </div>
        </Card>
    );
}

function PlaneResults({ s, set, strain, sym, unit }) {
    const st = planeOf(s, strain);
    const theta = num(s.theta);
    const q = stressAt(st, theta);
    const three = !strain && s.three;
    const [p1, p2, p3] = sort3(st.s1, st.s2, 0);
    const eq = equivalentStresses(p1, p2, p3);
    const S = sym.s, T = sym.t;
    const tx = strain ? "\\varepsilon" : "\\sigma";
    const tt = (i) => (strain ? `\\tfrac{\\gamma_{${i}}}{2}` : `\\tau_{${i}}`);
    const a = (st.sx - st.sy) / 2;
    const thetaP2 = st.thetaP > 0 ? st.thetaP - 90 : st.thetaP + 90;
    return (
        <>
            <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <CardTitle>Cerchio di Mohr</CardTitle>
                    <p className="text-[11px] text-slate-400">{lab(`${T} positiva verso il basso · X = (${S}_x, ${T}_xy), Y = (${S}_y, −${T}_xy)`)}</p>
                </div>
                <PlaneMohrSVG st={st} theta={theta} setTheta={(t) => set({ theta: t })} sym={sym} showThree={three} showPole={s.pole} showCubes={!strain && s.cubes} unit={unit} />
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    <span><b style={{ color: COL.x }}>X</b> faccia x</span>
                    <span><b style={{ color: COL.y }}>Y</b> faccia y</span>
                    <span><b style={{ color: COL.q }}>N</b> giacitura θ (N′ a θ + 90°)</span>
                    {s.pole && <span><b style={{ color: COL.pole }}>P</b> polo: la retta P–N è parallela alla giacitura</span>}
                    {three && <span className="text-violet-500">{lab("tratteggio: cerchi con la terza tensione principale σ_z = 0")}</span>}
                </div>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
                <ElementCard st={st} theta={theta} sym={sym} unit={unit} strain={strain} />
                <Card>
                    <CardTitle>{`Componenti sulla giacitura θ = ${fmt(theta, 1)}°`}</CardTitle>
                    <ResultGrid>
                        <ResultRow label={lab(`${S}_θ (punto N)`)} value={sgn(q.sn)} unit={unit} strong />
                        <ResultRow label={lab(`${T}_θ`)} value={sgn(q.tn)} unit={unit} strong />
                        <ResultRow label={lab(`${S}_(θ+90°) (punto N′)`)} value={sgn(q.sn90)} unit={unit} />
                        <ResultRow label={lab(`${S}_θ + ${S}_(θ+90°) = ${S}_x + ${S}_y`)} value={sgn(q.sn + q.sn90)} unit={unit} />
                    </ResultGrid>
                    <div className="mt-3 space-y-1 text-sm">
                        <Tex display>{`${tx}_\\theta = \\frac{${tx}_x+${tx}_y}{2} + \\frac{${tx}_x-${tx}_y}{2}\\cos 2\\theta + ${tt("xy")}\\sin 2\\theta`}</Tex>
                        <Tex display>{`${tt("\\theta")} = -\\frac{${tx}_x-${tx}_y}{2}\\sin 2\\theta + ${tt("xy")}\\cos 2\\theta`}</Tex>
                    </div>
                </Card>
            </div>

            <Card>
                <CardTitle>{strain ? "Deformazioni principali" : "Tensioni principali"}</CardTitle>
                <div className="grid gap-4 lg:grid-cols-2">
                    <ResultGrid>
                        <ResultRow label="Centro C" value={sgn(st.C)} unit={unit} />
                        <ResultRow label="Raggio R" value={fmt(st.R)} unit={unit} />
                        <ResultRow label={lab(`${S}_1 = C + R`)} value={sgn(st.s1)} unit={unit} strong highlight />
                        <ResultRow label={lab(`${S}_2 = C − R`)} value={sgn(st.s2)} unit={unit} strong highlight />
                        <ResultRow label={lab(`θ_p (direzione di ${S}_1)`)} value={fmt(st.thetaP, 2)} unit="°" strong />
                        <ResultRow label={lab(`direzione di ${S}_2`)} value={fmt(thetaP2, 2)} unit="°" />
                        <ResultRow label={lab(strain ? "γ_max nel piano = 2R" : "τ_max nel piano = R")} value={fmt(strain ? 2 * st.R : st.R)} unit={unit} strong />
                        <ResultRow label={lab(`θ_s (giacitura di ${T}_max, ${S} = C)`)} value={fmt(st.thetaS, 2)} unit="°" />
                        {!strain && (
                            <>
                                <ResultRow label={lab("τ_max assoluto (σ_z = 0)")} value={fmt((p1 - p3) / 2)} unit={unit} />
                                <ResultRow label={lab("σ_id Tresca = σ_1 − σ_3")} value={fmt(eq.tresca)} unit={unit} />
                                <ResultRow label={lab("σ_id von Mises")} value={fmt(eq.vonMises)} unit={unit} strong />
                            </>
                        )}
                    </ResultGrid>
                    <div className="space-y-1 text-sm">
                        <Tex display>{`C = \\frac{${tx}_x+${tx}_y}{2} = \\frac{${texN(st.sx)}+(${texN(st.sy)})}{2} = ${texN(st.C)}`}</Tex>
                        <Tex display>{`R = \\sqrt{\\left(\\frac{${tx}_x-${tx}_y}{2}\\right)^2+${strain ? `\\left(${tt("xy")}\\right)` : tt("xy")}^2}`}</Tex>
                        <Tex display>{`R = \\sqrt{${texN(a)}^2+(${texN(st.txy)})^2} = ${texN(st.R)}`}</Tex>
                        <Tex display>{`\\tan 2\\theta_p = \\frac{2\\,${tt("xy")}}{${tx}_x-${tx}_y} \\;\\Rightarrow\\; \\theta_p = ${texN(st.thetaP)}^\\circ`}</Tex>
                        {!strain && <Tex display>{`\\sigma_{id} = \\sqrt{\\sigma_x^2+\\sigma_y^2-\\sigma_x\\sigma_y+3\\tau_{xy}^2} = ${texN(eq.vonMises)}`}</Tex>}
                    </div>
                </div>
            </Card>

            <InfoBox title="Convenzioni e costruzione">
                {strain
                    ? "Il cerchio delle deformazioni si costruisce come quello delle tensioni con ε al posto di σ e γ/2 al posto di τ. "
                    : "Le tensioni normali sono positive di trazione; τxy è la componente tensoriale (τxy = τyx). "}
                Nel piano di Mohr la componente tangenziale è riportata positiva verso il basso: con questa scelta, ruotando l'elemento di θ in senso antiorario il punto rappresentativo ruota di 2θ nello stesso verso sul cerchio, e dal polo P (intersezione del cerchio con la verticale per X) la retta verso ogni punto è parallela alla giacitura corrispondente.
            </InfoBox>
        </>
    );
}

function SpatialResults({ s }) {
    const T3 = Object.fromEntries(Object.entries(s.s3d).map(([k, v]) => [k, num(v)]));
    const sp = spatialState(T3);
    const tr = tractionOn(sp.T, s.n.map(num));
    const eq = equivalentStresses(sp.s1, sp.s2, sp.s3);
    const u = s.unit;
    const ang = (x) => (Math.acos(Math.max(-1, Math.min(1, x))) * 180) / Math.PI;
    return (
        <>
            <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <CardTitle>Cerchi di Mohr (stato triassiale)</CardTitle>
                    <p className="text-[11px] text-slate-400">zona ombreggiata: punti (σ, τ) possibili per una giacitura qualsiasi</p>
                </div>
                <SpatialMohrSVG sp={sp} tr={tr} unit={u} />
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                    <CardTitle>Tensioni e direzioni principali</CardTitle>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm tabular-nums">
                            <thead>
                                <tr className="border-b border-slate-200 text-xs text-slate-500">
                                    <th className="py-1 text-left font-semibold"></th>
                                    <th className="py-1 text-right font-semibold">σ [{u}]</th>
                                    <th className="py-1 text-right font-semibold">{lab("n_x")}</th>
                                    <th className="py-1 text-right font-semibold">{lab("n_y")}</th>
                                    <th className="py-1 text-right font-semibold">{lab("n_z")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sp.principal.map((p, i) => (
                                    <tr key={i} className="border-b border-slate-100">
                                        <td className="py-1 font-semibold text-slate-700">{lab(`σ_${i + 1}`)}</td>
                                        <td className="py-1 text-right font-bold text-slate-900">{sgn(p.val)}</td>
                                        {p.vec.map((c, j) => <td key={j} className="py-1 text-right text-slate-600" title={`angolo con l'asse: ${fmt(ang(c), 1)}°`}>{fmt(c, 4)}</td>)}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">Versori delle direzioni principali (coseni direttori); passa il mouse per l'angolo con l'asse.</p>
                    <div className="mt-3">
                        <ResultGrid>
                            <ResultRow label={lab("τ_max = (σ_1 − σ_3)/2")} value={fmt(sp.tauMax)} unit={u} strong highlight />
                            <ResultRow label={lab("σ_id Tresca")} value={fmt(eq.tresca)} unit={u} />
                            <ResultRow label={lab("σ_id von Mises")} value={fmt(eq.vonMises)} unit={u} strong />
                        </ResultGrid>
                    </div>
                </Card>
                <Card>
                    <CardTitle>Invarianti e tensioni ottaedriche</CardTitle>
                    <ResultGrid>
                        <ResultRow label={lab("I_1 = σ_x + σ_y + σ_z")} value={sgn(sp.I1)} unit={u} />
                        <ResultRow label={lab("I_2")} value={sgn(sp.I2)} unit={`${u}²`} />
                        <ResultRow label={lab("I_3 = det σ")} value={sgn(sp.I3)} unit={`${u}³`} />
                        <ResultRow label={lab("σ_oct = I_1/3")} value={sgn(sp.sOct)} unit={u} />
                        <ResultRow label={lab("τ_oct")} value={fmt(sp.tOct)} unit={u} />
                    </ResultGrid>
                    <div className="mt-2 text-sm">
                        <Tex display>{"\\sigma^3 - I_1\\sigma^2 + I_2\\sigma - I_3 = 0"}</Tex>
                    </div>
                    {tr && (
                        <div className="mt-3 border-t border-slate-100 pt-3">
                            <p className="mb-1 text-xs font-semibold" style={{ color: COL.q }}>
                                {`Giacitura n = (${tr.u.map((x) => fmt(x, 3)).join("; ")})`}
                            </p>
                            <ResultGrid>
                                <ResultRow label={lab("σ_n = n·σ·n")} value={sgn(tr.sn)} unit={u} strong />
                                <ResultRow label={lab("|τ_n|")} value={fmt(tr.tn)} unit={u} strong />
                                <ResultRow label={lab("|t_n|")} value={fmt(tr.tMod)} unit={u} />
                            </ResultGrid>
                        </div>
                    )}
                </Card>
            </div>

            <InfoBox title="Costruzione">
                Le tensioni principali sono gli autovalori del tensore delle tensioni, ordinati σ1 ≥ σ2 ≥ σ3. I tre cerchi hanno diametri σ1–σ3 (il maggiore), σ1–σ2 e σ2–σ3; per qualunque giacitura il punto (σn, |τn|) cade nella zona compresa tra il cerchio maggiore e i due minori. La tensione tangenziale massima è il raggio del cerchio maggiore e agisce sulle giaciture a 45° tra le direzioni 1 e 3.
            </InfoBox>
        </>
    );
}
