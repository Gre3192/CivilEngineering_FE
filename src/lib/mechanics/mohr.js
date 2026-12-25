// src/lib/mechanics/mohr.js
//
// Cerchi di Mohr: stato piano (tensioni o deformazioni) e stato triassiale.
//
// Convenzioni:
//  - σ positive di trazione; τxy positiva se, sulla faccia di normale +x, è diretta
//    secondo +y (convenzione tensoriale, τxy = τyx).
//  - θ: rotazione antioraria della normale n a partire dall'asse x.
//  - Nel piano di Mohr τ è riportata positiva VERSO IL BASSO: così una rotazione θ
//    antioraria dell'elemento corrisponde a una rotazione 2θ antioraria sul cerchio
//    e vale il metodo del polo (la retta polo→punto è parallela alla giacitura).
//    Il punto X della faccia x ha coordinate (σx, τxy), il punto Y (σy, −τxy).

const DEG = Math.PI / 180;

/** Stato piano: centro, raggio, tensioni principali e angoli. */
export function planeState(sx, sy, txy) {
    const C = (sx + sy) / 2;
    const a = (sx - sy) / 2;
    const R = Math.hypot(a, txy);
    // θp: direzione di σ1 (tan 2θp = 2τxy / (σx − σy)), in (−90°, 90°]
    let thetaP = R > 0 ? 0.5 * Math.atan2(txy, a) / DEG : 0;
    if (thetaP <= -90) thetaP += 180;
    // τmax nel piano: giacitura a θp − 45° (τθ = +R)
    let thetaS = thetaP - 45;
    if (thetaS <= -90) thetaS += 180;
    return { sx, sy, txy, C, R, s1: C + R, s2: C - R, thetaP, thetaS, tauMax: R };
}

/** Componenti sulla giacitura di normale ruotata di θ [°] da x (e sulla faccia ortogonale). */
export function stressAt(st, thetaDeg) {
    const t = 2 * thetaDeg * DEG;
    const a = (st.sx - st.sy) / 2;
    const sn = st.C + a * Math.cos(t) + st.txy * Math.sin(t);
    const tn = -a * Math.sin(t) + st.txy * Math.cos(t);
    const sn90 = 2 * st.C - sn; // faccia di normale θ + 90°
    return { sn, tn, sn90 };
}

/** Polo (origine delle giaciture) nel piano di Mohr con τ verso il basso: (σx, −τxy). */
export function poleOf(st) {
    return { s: st.sx, t: -st.txy };
}

// --- Stato triassiale --------------------------------------------------------

/**
 * Autovalori e autovettori di una matrice simmetrica 3×3 (metodo di Jacobi).
 * Restituisce gli autovalori ordinati σ1 ≥ σ2 ≥ σ3 con i relativi versori.
 */
export function eigenSym3(M) {
    const a = M.map((r) => r.slice());
    const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 50; sweep++) {
        const off = a[0][1] ** 2 + a[0][2] ** 2 + a[1][2] ** 2;
        if (off < 1e-24 * (1 + a[0][0] ** 2 + a[1][1] ** 2 + a[2][2] ** 2)) break;
        for (let p = 0; p < 2; p++) {
            for (let q = p + 1; q < 3; q++) {
                if (Math.abs(a[p][q]) < 1e-300) continue;
                const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
                const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
                const c = 1 / Math.sqrt(t * t + 1);
                const s = t * c;
                for (let k = 0; k < 3; k++) {
                    const akp = a[k][p], akq = a[k][q];
                    a[k][p] = c * akp - s * akq;
                    a[k][q] = s * akp + c * akq;
                }
                for (let k = 0; k < 3; k++) {
                    const apk = a[p][k], aqk = a[q][k];
                    a[p][k] = c * apk - s * aqk;
                    a[q][k] = s * apk + c * aqk;
                }
                for (let k = 0; k < 3; k++) {
                    const vkp = v[k][p], vkq = v[k][q];
                    v[k][p] = c * vkp - s * vkq;
                    v[k][q] = s * vkp + c * vkq;
                }
            }
        }
    }
    const pairs = [0, 1, 2].map((i) => {
        let n = [v[0][i], v[1][i], v[2][i]];
        // verso: componente di modulo massimo positiva (presentazione stabile)
        const k = n.reduce((b, x, j) => (Math.abs(x) > Math.abs(n[b]) ? j : b), 0);
        if (n[k] < 0) n = n.map((x) => -x);
        return { val: a[i][i], vec: n.map((x) => (Math.abs(x) < 1e-12 ? 0 : x)) };
    });
    pairs.sort((p, q) => q.val - p.val);
    return pairs;
}

/** Stato triassiale completo dal tensore (σx, σy, σz, τxy, τyz, τxz). */
export function spatialState({ sx, sy, sz, txy, tyz, txz }) {
    const T = [[sx, txy, txz], [txy, sy, tyz], [txz, tyz, sz]];
    const e = eigenSym3(T);
    const [s1, s2, s3] = e.map((x) => x.val);
    const I1 = sx + sy + sz;
    const I2 = sx * sy + sy * sz + sz * sx - txy ** 2 - tyz ** 2 - txz ** 2;
    const I3 = sx * (sy * sz - tyz ** 2) - txy * (txy * sz - tyz * txz) + txz * (txy * tyz - sy * txz);
    const sOct = I1 / 3;
    const tOct = Math.sqrt((s1 - s2) ** 2 + (s2 - s3) ** 2 + (s3 - s1) ** 2) / 3;
    return {
        T, principal: e, s1, s2, s3, I1, I2, I3, sOct, tOct,
        tauMax: (s1 - s3) / 2,
        circles: [
            { a: s2, b: s3, C: (s2 + s3) / 2, R: (s2 - s3) / 2 },
            { a: s1, b: s3, C: (s1 + s3) / 2, R: (s1 - s3) / 2 },
            { a: s1, b: s2, C: (s1 + s2) / 2, R: (s1 - s2) / 2 },
        ],
    };
}

/** Vettore tensione sulla giacitura di normale n (normalizzata): σn, τn ≥ 0. */
export function tractionOn(T, n) {
    const L = Math.hypot(n[0], n[1], n[2]);
    if (!(L > 0)) return null;
    const u = n.map((x) => x / L);
    const t = [0, 1, 2].map((i) => T[i][0] * u[0] + T[i][1] * u[1] + T[i][2] * u[2]);
    const sn = t[0] * u[0] + t[1] * u[1] + t[2] * u[2];
    const tt = t[0] ** 2 + t[1] ** 2 + t[2] ** 2;
    return { u, t, sn, tn: Math.sqrt(Math.max(0, tt - sn * sn)), tMod: Math.sqrt(tt) };
}

/** Tensioni ideali (σ1 ≥ σ2 ≥ σ3). */
export function equivalentStresses(s1, s2, s3) {
    return {
        tresca: s1 - s3,
        vonMises: Math.sqrt(((s1 - s2) ** 2 + (s2 - s3) ** 2 + (s3 - s1) ** 2) / 2),
    };
}

/** Ordina tre valori in senso decrescente. */
export function sort3(a, b, c) {
    return [a, b, c].sort((x, y) => y - x);
}
