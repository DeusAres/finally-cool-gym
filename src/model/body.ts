// Corpo a superficie continua: ogni segmento è un "loft" (anelli di sezioni) con forma anatomica,
// e ogni vertice appartiene a una regione muscolare. I muscoli sono zone dipinte sulla pelle,
// con linee di separazione scure ai confini (stile tavola anatomica).

import * as THREE from 'three';

export type Region = string | null; // MuscleId o regione "di sola forma" (prefisso x_)

export interface LoftSpec {
  yTop: number;
  yBot: number;
  rings: number;
  seg: number;
  side: 1 | -1;
  /** Raggio in direzione θ (0 = fronte, 90 = laterale/esterno, 180 = retro, 270 = mediale). */
  shape(u: number, th: number, y: number): [rx: number, rz: number];
  /** Esponente superellisse (2 = ellisse, >2 = più squadrato). */
  power?: number;
  region(u: number, th: number, x: number, y: number): Region;
  /** Linee interne a un muscolo (es. addominali a "tartaruga"). */
  line?(u: number, th: number, x: number, y: number): boolean;
  capTop?: boolean;
  capBot?: boolean;
}

export interface Painted {
  geo: THREE.BufferGeometry;
  regions: Region[];
  edge: Float32Array; // 1 = vertice sul confine (linea scura)
}

export const bump = (u: number, c: number, w: number) => Math.exp(-(((u - c) / w) ** 2));
/** Bump angolare (gradi) con distanza circolare. */
export const abump = (th: number, c: number, w: number) => {
  let d = Math.abs(((th - c) % 360 + 540) % 360 - 180);
  return Math.exp(-((d / w) ** 2));
};
/** θ in [a, b] (gradi, anche a cavallo di 0). */
export const inArc = (th: number, a: number, b: number) => {
  th = ((th % 360) + 360) % 360; a = ((a % 360) + 360) % 360; b = ((b % 360) + 360) % 360;
  return a <= b ? th >= a && th <= b : th >= a || th <= b;
};

export function loft(s: LoftSpec): Painted {
  const pos: number[] = [];
  const regions: Region[] = [];
  const lines: boolean[] = [];
  const n = s.power ?? 2;
  const se = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / n);
  for (let i = 0; i <= s.rings; i++) {
    const u = i / s.rings;
    const y = s.yTop + (s.yBot - s.yTop) * u;
    for (let j = 0; j < s.seg; j++) {
      const th = (j / s.seg) * 360;
      const r = THREE.MathUtils.degToRad(th);
      const [rx, rz] = s.shape(u, th, y);
      const x = s.side * se(Math.sin(r)) * rx;
      const z = se(Math.cos(r)) * rz;
      pos.push(x, y, z);
      regions.push(s.region(u, th, x, y));
      lines.push(s.line?.(u, th, x, y) ?? false);
    }
  }
  const idx: number[] = [];
  const V = (i: number, j: number) => i * s.seg + ((j + s.seg) % s.seg);
  const tri = (a: number, b: number, c: number) => (s.side > 0 ? idx.push(a, b, c) : idx.push(a, c, b));
  for (let i = 0; i < s.rings; i++) {
    for (let j = 0; j < s.seg; j++) {
      const a = V(i, j), b = V(i + 1, j), c = V(i + 1, j + 1), d = V(i, j + 1);
      tri(a, b, d);
      tri(b, c, d);
    }
  }
  // edge: confine tra regioni diverse (4-vicini) o linea interna
  const edge = new Float32Array(regions.length);
  for (let i = 0; i <= s.rings; i++) {
    for (let j = 0; j < s.seg; j++) {
      const k = V(i, j);
      const r = regions[k];
      let e = lines[k];
      if (!e) for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di;
        if (ii < 0 || ii > s.rings) continue;
        const rr = regions[V(ii, j + dj)];
        // il confine si disegna solo dal lato del muscolo (linea sottile e netta)
        if (rr !== r && r !== null) { e = true; break; }
      }
      edge[k] = e ? 1 : 0;
    }
  }
  const capPole = (ring: number, top: boolean) => {
    const p = pos.length / 3;
    const y = ring === 0 ? s.yTop : s.yBot;
    pos.push(0, y + (top ? 0.012 : -0.012), 0);
    regions.push(null);
    for (let j = 0; j < s.seg; j++) {
      const a = V(ring, j), d = V(ring, j + 1);
      if (top) tri(p, a, d); else tri(p, d, a);
    }
  };
  if (s.capTop) capPole(0, true);
  if (s.capBot) capPole(s.rings, false);
  const edgeOut = new Float32Array(pos.length / 3);
  edgeOut.set(edge);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, regions, edge: edgeOut };
}

// ------------------------------------------------------------------ TORSO
// Coordinata H = altezza dall'origine del bacino (a riposo). Tabella semilarghezza/semiprofondità.
const TORSO: [H: number, rx: number, rz: number][] = [
  [-0.15, 0.1, 0.075],
  [-0.12, 0.135, 0.09],
  [-0.06, 0.158, 0.1],
  [0.02, 0.148, 0.095],
  [0.14, 0.13, 0.09],
  [0.26, 0.142, 0.1],
  [0.36, 0.158, 0.108],
  [0.44, 0.176, 0.104],
  [0.5, 0.168, 0.088],
  [0.54, 0.12, 0.07],
  [0.565, 0.055, 0.048],
];

function lerpTable(H: number) {
  if (H <= TORSO[0][0]) return [TORSO[0][1], TORSO[0][2]];
  for (let i = 0; i < TORSO.length - 1; i++) {
    const [h0, x0, z0] = TORSO[i], [h1, x1, z1] = TORSO[i + 1];
    if (H <= h1) {
      const t = (H - h0) / (h1 - h0);
      const k = t * t * (3 - 2 * t);
      return [x0 + (x1 - x0) * k, z0 + (z1 - z0) * k];
    }
  }
  const l = TORSO[TORSO.length - 1];
  return [l[1], l[2]];
}

export const pecLow = (ax: number) => 0.315 + 0.11 * Math.min(1, ax / 0.165);
const trapLim = (H: number) => 0.012 + Math.max(0, H - 0.29) * 0.95;

/** Forma del torso in funzione di H, con rilievi muscolari. */
export function torsoShape(H: number, th: number): [number, number] {
  const [rx, rz] = lerpTable(H);
  let fz = 0, fx = 0;
  // pettorali (rilievo frontale ai lati dello sterno)
  fz += 0.016 * bump(H, 0.41, 0.06) * (abump(th, 35, 30) + abump(th, 325, 30));
  // glutei (rilievo posteriore)
  fz += 0.028 * bump(H, -0.065, 0.05) * (abump(th, 150, 30) + abump(th, 210, 30));
  // dorsali (allargamento laterale)
  fx += 0.012 * bump(H, 0.33, 0.07) * (abump(th, 110, 35) + abump(th, 250, 35));
  // solco della colonna
  fz -= 0.01 * bump(H, 0.25, 0.2) * abump(th, 180, 12);
  // addominali
  fz += 0.006 * bump(H, 0.17, 0.1) * abump(th, 0, 25);
  return [rx + fx, rz + fz];
}

export function torsoRegion(th: number, x: number, H: number): Region {
  const ax = Math.abs(x);
  const c = Math.cos(THREE.MathUtils.degToRad(th));
  const front = c > 0.2, back = c < -0.2;
  if (c > 0.05 && H > pecLow(ax) && H < 0.505 && ax < 0.17 && ax > 0.004) return 'chest';
  if (back && H > 0.29 && ax < trapLim(H) && H < 0.56) return 'traps';
  if (H > 0.49 && c < 0.55 && H < 0.56) return 'traps';
  if (back && H >= 0.37 && H <= 0.49 && ax >= trapLim(H)) return 'x_scap';
  if ((back || !front) && H <= 0.4 && H >= 0.13 + 0.13 * (1 - Math.min(1, ax / 0.12)) && (!back || ax >= trapLim(H))) return 'lats';
  if (back && ax < 0.055 && H > 0.02 && H < 0.27) return 'lower_back';
  if (front && ax < 0.058 && H > -0.02 && H < pecLow(0) - 0.015) return 'abs';
  if (!back && H > -0.01 && H < 0.335) return 'obliques';
  if (c < -0.1 && H < 0.0) return 'glutes';
  if (!front && !back && H >= 0.0 && H < 0.06) return 'glutes';
  return null;
}

export function torsoLine(th: number, x: number, H: number): boolean {
  const ax = Math.abs(x);
  const c = Math.cos(THREE.MathUtils.degToRad(th));
  if (c > 0.2 && ax < 0.058 && H > -0.02 && H < pecLow(0) - 0.015) {
    if (ax < 0.0045) return true; // linea alba
    if (H > 0.12) for (const h of [0.16, 0.225, 0.285]) if (Math.abs(H - h) < 0.006) return true; // "tartaruga"
  }
  if (c < -0.2 && ax < 0.004 && H > -0.08 && H < 0.5) return true; // colonna
  return false;
}

// ------------------------------------------------------------------ ARTI (side = +1 sinistro)

export const LIMBS = {
  upperArm(len: number, side: 1 | -1): LoftSpec {
    const deltMax = (th: number) => (inArc(th, 0, 180) ? 0.42 - 0.2 * Math.min(Math.abs(th - 90), 90) / 90 : 0.12);
    return {
      yTop: 0.025, yBot: -len - 0.005, rings: 30, seg: 28, side,
      shape: (u, th) => {
        let r = 0.046 + (0.035 - 0.046) * u;
        r += 0.011 * bump(u, 0.13, 0.15) * abump(th, 90, 80); // deltoide
        r += 0.009 * bump(u, 0.56, 0.2) * abump(th, 0, 55); // bicipite
        r += 0.007 * bump(u, 0.38, 0.22) * abump(th, 180, 60); // tricipite
        return [r, r * 0.97];
      },
      region: (u, th) => {
        if (u < deltMax(th) && inArc(th, 330, 210)) {
          if (inArc(th, 330, 50)) return 'front_delts';
          if (inArc(th, 50, 130)) return 'side_delts';
          return 'rear_delts';
        }
        if (u > deltMax(th) + 0.02 && u < 0.9 && inArc(th, 295, 60)) return 'biceps';
        if (u > 0.18 && u < 0.88 && inArc(th, 115, 250)) return 'triceps';
        return null;
      },
      line: (u, th) => u > 0.3 && u < 0.75 && abump(th, 150, 4) > 0.5, // capo laterale / lungo
    };
  },
  forearm(len: number, side: 1 | -1): LoftSpec {
    return {
      yTop: 0.012, yBot: -len, rings: 26, seg: 24, side,
      shape: (u, th) => {
        let r = 0.038 + (0.026 - 0.038) * u + 0.007 * bump(u, 0.2, 0.2);
        return [r * 1.08, r * 0.9 + 0 * th];
      },
      region: (u, th) => {
        if (u > 0.04 && u < 0.62) return inArc(th, 220, 20) ? 'forearms' : inArc(th, 25, 215) ? 'forearms_ext' : null;
        return null;
      },
    };
  },
  thigh(len: number, side: 1 | -1): LoftSpec {
    return {
      yTop: 0.035, yBot: -len - 0.01, rings: 40, seg: 30, side,
      shape: (u, th) => {
        let r = 0.077 + (0.05 - 0.077) * u;
        r += 0.012 * bump(u, 0.45, 0.28) * abump(th, 10, 65); // quadricipite
        r += 0.011 * bump(u, 0.8, 0.1) * abump(th, 320, 35); // vasto mediale
        r += 0.008 * bump(u, 0.42, 0.28) * abump(th, 180, 60); // femorali
        r += 0.008 * bump(u, 0.15, 0.2) * abump(th, 270, 45); // adduttori
        return [r * 0.96, r];
      },
      region: (u, th) => {
        if (u > 0.1 && u < 0.9 && inArc(th, 300, 98)) return 'quads';
        if (u > 0.55 && u < 0.95 && inArc(th, 290, 345)) return 'quads';
        if (u > 0.1 && u < 0.88 && inArc(th, 125, 232)) return 'hamstrings';
        if (u > 0.02 && u < 0.62 && inArc(th, 232, 290)) return 'adductors';
        if (u > 0.08 && u < 0.92 && inArc(th, 99, 124)) return 'x_itband';
        return null;
      },
      line: (u, th) =>
        (u > 0.12 && u < 0.78 && (abump(th, 335, 3) > 0.5 || abump(th, 30, 3) > 0.5)) || // retto femorale
        (u > 0.15 && u < 0.85 && abump(th, 178, 3) > 0.5), // bicipite femorale / semitendinoso
    };
  },
  shin(len: number, side: 1 | -1): LoftSpec {
    return {
      yTop: 0.012, yBot: -len, rings: 36, seg: 26, side,
      shape: (u, th) => {
        let r = 0.05 + (0.029 - 0.05) * u;
        r += 0.018 * bump(u, 0.28, 0.17) * abump(th, 180, 70); // gemelli
        r += 0.004 * bump(u, 0.3, 0.25) * abump(th, 40, 30); // tibiale
        return [r * 0.95, r];
      },
      region: (u, th) => {
        const low = 0.58 - 0.08 * abump(th, 140, 40); // il capo laterale finisce più in alto
        if (u > 0.04 && u < low && inArc(th, 112, 248)) return 'calves';
        if (u > 0.3 && u < 0.75 && (inArc(th, 88, 112) || inArc(th, 248, 272))) return 'calves';
        if (u > 0.06 && u < 0.7 && inArc(th, 18, 72)) return 'x_tibialis';
        return null;
      },
      line: (u, th) => u > 0.04 && u < 0.45 && abump(th, 180, 3) > 0.5,
    };
  },
};
