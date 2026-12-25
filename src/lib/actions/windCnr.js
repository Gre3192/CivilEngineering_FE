// src/lib/actions/windCnr.js
//
// CNR-DT 207 R1/2018: coefficiente di topografia c_t (Appendice D),
// profilo del vento medio e della turbolenza (§3.2.5–3.2.6), coefficiente
// dinamico c_d (Appendice L, metodo dettagliato) con frequenza e smorzamento
// di prima approssimazione (Appendice I).

const lerp = (a, b, t) => a + (b - a) * t;

/* ------------------------------ c_t -------------------------------- */
// rilievo: "slope" pendio (scarpata), "hill" collina; x distanza orizzontale
// dalla sommità, negativa sopravento; H altezza; Lu, Ld semi-lunghezze dei fronti
export const RELIEF_TYPES = [
    { id: "slope", label: "Pendio isolato (scarpata)" },
    { id: "hill", label: "Collina isolata" },
];

// A(z/Le) comune ai fronti sopravento e sottovento di collina (Eq. D.3a con +1,8133:
// il segno meno della stampa è un refuso, cfr. D.7a ed EN 1991-1-4 A.3)
const sA = (u) => 0.1552 * u ** 4 - 0.8575 * u ** 3 + 1.8133 * u ** 2 - 1.9115 * u + 1.0124;

// fattore di posizione s (§D.2)
export function topoS({ type, x, z, Lu, Ld, Le }) {
    const u = z / Le;
    if (x <= 0) {
        // fronte sopravento: -1,5 ≤ x/Lu ≤ 0, 0 ≤ z/Le ≤ 2
        const X = x / Lu;
        if (X < -1.5 || u > 2) return 0;
        const B = 0.3542 * u * u - 1.0577 * u + 2.6456;
        return sA(u) * Math.exp(B * X);
    }
    if (type === "hill") {
        // fronte sottovento della collina: 0 ≤ x/Ld ≤ 2, z/Le ≤ 2
        const X = x / Ld;
        if (X > 2 || u > 2) return 0;
        const B = -0.3056 * u * u + 1.0212 * u - 1.7637;
        return sA(u) * Math.exp(B * X);
    }
    // a valle della sommità del pendio: 0,1 ≤ x/Le ≤ 3,5, 0,1 ≤ z/Le ≤ 2
    if (u > 2) return 0;
    const sLee = (X) => {
        const L = Math.log10(X), l = Math.log10(Math.max(u, 0.1));
        const a = 1.342 * l ** 3 - 0.8222 * l ** 2 + 0.4609 * l - 0.0791;
        const b = -1.0196 * l ** 3 - 0.891 * l ** 2 + 0.5343 * l - 0.1156;
        const c = 0.803 * l ** 3 + 0.4236 * l ** 2 - 0.5738 * l + 0.1606;
        return a * L * L + b * L + c;
    };
    const X = x / Le;
    if (X > 3.5) return 0;
    if (X < 0.1) {
        // fra x = 0 (valore della sommità, dalla formula sopravento) e x/Le = 0,1
        const B = 0.3542 * u * u - 1.0577 * u + 2.6456;
        const s0 = sA(u) * Math.exp(B * 0);
        return lerp(s0, sLee(0.1), X / 0.1);
    }
    return sLee(X);
}

// metodo dettagliato (§D.1): Φ = H/Lu, Le = Lu (Φ ≤ 0,3) o H/0,3
export function ctDetailed({ type, H, Lu, Ld, x, z }) {
    const phi = H / Lu;
    const Le = phi <= 0.3 ? Lu : H / 0.3;
    if (phi <= 0.05) return { ct: 1, phi, Le, s: 0 };
    const s = Math.max(0, topoS({ type, x, z, Lu, Ld: Ld || Lu, Le }));
    const ct = phi < 0.3 ? 1 + 2 * s * phi : 1 + 0.6 * s;
    return { ct: Math.max(1, ct), phi, Le, s };
}

// metodo semplificato (§D.3): sommità del pendio (x ≥ 0) o fronte sopravento (x < 0)
export function ctSimplified({ type, H, Lu, x, z }) {
    const phi = H / Lu;
    const zh = z / H;
    const beta = zh <= 0.75 ? 0.5 : zh <= 2 ? 0.8 - 0.4 * zh : 0;
    const gamma = phi <= 0.1 ? 0 : phi <= 0.3 ? 5 * (phi - 0.1) : 1;
    let ct;
    if (x < 0) ct = 1 + beta * gamma * (1 - Math.abs(x) / Lu);
    else if (type === "slope") ct = 1 + beta * gamma * (1 - (0.1 * x) / H);
    else ct = x === 0 ? 1 + beta * gamma : 1;   // sottovento della collina: non coperto dal metodo
    return { ct: Math.max(1, ct), phi, beta, gamma, covered: !(type === "hill" && x > 0) };
}

/* ------------------------- profilo del vento ----------------------- */
// esponente κ della scala integrale (Tab. 3.III), per categoria
const KAPPA = { I: 0.44, II: 0.52, III: 0.55, IV: 0.61, V: 0.65 };
// vm = vr·cm, cm = kr·ln(z/z0)·ct; Iv = 1/(ln(z/z0)·ct); Lv = 300·(z/200)^κ
export function windProfile({ vr, kr, z0, zmin, cat, z, ct = 1 }) {
    const ze = Math.max(z, zmin);
    const ln = Math.log(ze / z0);
    return { ze, cm: kr * ln * ct, vm: vr * kr * ln * ct, Iv: 1 / (ln * ct), Lv: 300 * (ze / 200) ** (KAPPA[cat] ?? 0.52) };
}

/* ------------------------- frequenza e smorzamento ----------------- */
// Eq. I.4 / I.5: stima bassa (SLU) e alta (abitabilità) della frequenza [Hz]
export function naturalFrequency(h, material) {
    const [k1, k2] = material === "steel" ? [0.02, 0.024] : [0.015, 0.018];
    return { high: 1 / (k1 * h), low: 1 / (k2 * h) };
}
// Eq. I.29 / I.30 (per h < 30 m si usa h = 30 m)
export function structuralDamping(h, material) {
    const H = Math.max(h, 30);
    return material === "steel" ? Math.max(0.56 / H, 0.008) : Math.max(0.68 / H, 0.01);
}
// Eq. I.33: ξa = cfX·ρ·b·vm / (4π·n1·me)
export const aeroDamping = ({ cf, b, vm, n, me, rho = 1.25 }) => (me > 0 ? (cf * rho * b * vm) / (4 * Math.PI * n * me) : 0);

/* ------------------------- coefficiente dinamico ------------------- */
// §L.2: cd = (1 + 2·gD·Iv·√(BD² + RD²)) / (1 + 7·Iv)
export function cdDetailed({ b, h, n, xi, vm, Iv, Lv, T = 600 }) {
    const B2 = 1 / (1 + 0.9 * ((b + h) / Lv) ** 0.63);
    const f = (n * Lv) / vm;
    const SD = (6.868 * f) / (1 + 10.302 * f) ** (5 / 3);
    const R = (eta) => (eta <= 0 ? 1 : 1 / eta - (1 - Math.exp(-2 * eta)) / (2 * eta * eta));
    const eh = (4 * n * h) / vm, eb = (4 * n * b) / vm;
    const Rh = R(eh), Rb = R(eb);
    const R2 = (Math.PI / (4 * xi)) * SD * Rh * Rb;
    const nu = Math.max(n * Math.sqrt(R2 / (B2 + R2)), 0.08);
    const L = Math.sqrt(2 * Math.log(nu * T));
    const g = Math.max(L + 0.5772 / L, 3);
    const G = 1 + 2 * g * Iv * Math.sqrt(B2 + R2);
    const cd = G / (1 + 7 * Iv);
    return { B2, R2, SD, f, Rh, Rb, eh, eb, nu, g, G, cd, cs: (1 + 2 * g * Iv * Math.sqrt(B2)) / (1 + 7 * Iv) };
}
