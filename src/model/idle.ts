// Cosa fa il manichino quando riposa: piccole animazioni procedurali scelte a caso (ma in modo
// deterministico dal seme, così seek e pausa restano coerenti). Ogni animazione parte e finisce
// vicino alla posa "in piedi" grazie all'inviluppo, e tra un'animazione e l'altra c'è una dissolvenza.

import { lerpPose, P } from './exercises';
import type { Pose } from './mannequin';

export interface IdleAnim {
  id: string;
  dur: number;
  pose: (s: number, k: number) => Pose; // s = secondi dall'inizio, k = inviluppo 0..1..0
  bottle?: boolean;
  celebrate?: boolean;
}

const STAND = P({ shAbd: 6, el: 8 });
const sm = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const S = Math.sin;
const A = Math.abs;

export const IDLE: IdleAnim[] = [
  { id: 'stretch', dur: 4.5, pose: (_s, k) => P({ shFlex: 8 + 167 * k, shAbd: 6 + 6 * k, el: 8, spine: -8 * k, ank: 22 * k }) },
  { id: 'wave', dur: 4, pose: (s, k) => P({ shAbdL: 6, elL: 8, shAbdR: 6 + 140 * k, shFlexR: 20 * k, elR: 8 + (30 + 25 * S(s * 9)) * k, rootY: 20 * k, neck: -5 * k }) },
  { id: 'look', dur: 5, pose: (s, k) => P({ shAbd: 6, el: 8, rootY: 40 * S(s * 1.4) * k, neck: 8 * S(s * 2.1) * k }) },
  { id: 'knees', dur: 5.5, pose: (s, k) => P({ rootX: (38 + 3 * S(s * 3.5)) * k, spine: 10 * k, hipFlex: 32 * k, kn: 28 * k, shFlex: 45 * k, shAbd: 6, el: 10, neck: -15 * k, flatFeet: true }) },
  { id: 'flex', dur: 4, pose: (s, k) => P({ shAbd: 6 + 89 * k, el: 8 + 117 * k, shTwist: 80 * k, spine: -5 * k, chest: -4 * k * (1 + S(s * 6)) }), celebrate: true },
  { id: 'circles', dur: 4.5, pose: (s, k) => P({ shFlexL: 8 + (90 + 80 * S(s * 5)) * k, shFlexR: 8 + (90 + 80 * S(s * 5 + Math.PI)) * k, shAbd: 6 + 12 * k, el: 8 }) },
  { id: 'toes', dur: 5, pose: (_s, k) => P({ rootX: 92 * k, hipFlex: 92 * k, shFlex: 92 * k, shAbd: 6, el: 5, kn: 4 * k, neck: -10 * k, flatFeet: true }) },
  { id: 'quad', dur: 5.5, pose: (s, k) => P({ knL: 8 + 145 * k, hipFlexL: -6 * k, ankL: 40 * k, shFlexL: -40 * k, elL: 8 + 30 * k, shAbdL: 10, shAbdR: 6 + 40 * k, elR: 10, rootZ: 3 * S(s * 2) * k }) },
  { id: 'dance', dur: 6, pose: (s, k) => P({ rootY: 25 * S(s * 4) * k, shFlexL: 8 + (130 + 35 * S(s * 8)) * k, shFlexR: 8 + (130 - 35 * S(s * 8)) * k, shAbd: 6 + 20 * k, el: 8 + 40 * k, kn: (10 + 12 * A(S(s * 8))) * k, hipFlex: 8 * k, liftY: 5 * A(S(s * 8)) * k, flatFeet: true }), celebrate: true },
  { id: 'shake', dur: 3.5, pose: (s, k) => P({ shAbd: 6 + (18 + 10 * S(s * 16)) * k, el: 8 + 15 * k, kn: 8 * k, liftY: 7 * A(S(s * 7)) * k }) },
  { id: 'drink', dur: 5, bottle: true, pose: (s, k) => P({ shAbdL: 6, elL: 8, shFlexR: 8 + 62 * k, shAbdR: 6 + 10 * k, elR: 8 + 132 * sm(k * 1.3 - 0.2), neck: -28 * sm(k * 1.5 - 0.4) + 3 * S(s * 5) * k }) },
  { id: 'side', dur: 5, pose: (s, k) => { const d = S(s * 1.3) > 0 ? 1 : -1; return P({ rootZ: 12 * d * k, shAbdL: 6 + (d < 0 ? 160 : 0) * k, shAbdR: 6 + (d > 0 ? 160 : 0) * k, el: 8 }); } },
  { id: 'sit', dur: 7, pose: (s, k) => P({ rootX: -18 * k, hipFlex: 88 * k, kn: 105 * k, hipAbd: 32 * k, hipRot: 38 * k, shFlex: -28 * k, shAbd: 6 + 18 * k, el: 8, neck: 10 * k + 4 * S(s) * k, ank: -10 * k }) },
  { id: 'watch', dur: 4, pose: (s, k) => P({ shAbdR: 6, elR: 8, shFlexL: 8 + 60 * k, elL: 8 + 105 * k, shTwistL: -50 * k, neck: (22 + 3 * S(s * 4)) * k }) },
  { id: 'pump', dur: 3.5, pose: (s, k) => P({ shAbdL: 6, elL: 8, shFlexR: 8 + 155 * k, elR: 8 + (15 + 45 * A(S(s * 6))) * k, liftY: 4 * A(S(s * 6)) * k }), celebrate: true },
  { id: 'crouch', dur: 5.5, pose: (s, k) => P({ rootX: 28 * k, spine: 12 * k, hipFlex: 122 * k, kn: 132 * k, hipAbd: 18 * k, hipRot: 16 * k, shFlex: 38 * k, shAbd: 6 + 8 * k, el: 8 + 30 * k, neck: (-10 + 6 * S(s * 1.5)) * k, flatFeet: true }) },
];

/** Animazioni speciali (non estratte a caso): reazioni e pose della modalità esplora. */
export const SPECIAL: Record<string, IdleAnim & { seat?: number; hold?: boolean }> = {
  slip: { id: 'slip', dur: 3.2, pose: (s) => { const f = sm(s / 0.35) * sm((3.2 - s) / 0.9); return P({ rootX: -88 * f, hipFlex: 50 * f, kn: 25 * f, shAbd: 6 + 70 * f, el: 8 + 30 * f, neck: 20 * f, ank: 20 * f }); } },
  sofa: { id: 'sofa', dur: 1e9, hold: true, seat: 0.47, pose: (s) => P({ rootX: -12, hipFlex: 95, kn: 92, shAbd: 18, el: 25, shFlex: 10, neck: 4 * S(s * 0.7), flatFeet: true }) },
  sleep: { id: 'sleep', dur: 1e9, hold: true, pose: (s) => P({ rootX: -90, rootZ: 0, hipFlex: 20, kn: 30, shAbdL: 20, shFlexR: 150, elR: 100, el: 20, neck: 10 + 2 * S(s * 1.2), spine: 2 * S(s * 1.2) }) },
  jump: { id: 'jump', dur: 1, pose: () => P({ hipFlex: 35, kn: 60, shFlex: 150, shAbd: 25, el: 15, ank: 25 }) },
};

/** Posa di un'animazione specifica al tempo s (con inviluppo d'ingresso/uscita). */
export function animPose(a: IdleAnim & { hold?: boolean }, s: number): Pose {
  const k = a.hold ? sm(s / 0.8) : sm(s / 0.8) * sm((a.dur - s) / 0.8);
  return lerpPose(STAND, a.pose(s, 1), k);
}
export const STAND_POSE: Readonly<Pose> = STAND;

function rng(seed: number) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

const BLEND = 0.5;

/** Posa di riposo al tempo `time` per una sequenza decisa da `seed`. */
export function idleAt(seed: number, time: number, celebrate = false): { pose: Pose; anim: IdleAnim } {
  const r = rng(seed + 1);
  const pool = celebrate ? IDLE.filter((a) => a.celebrate) : IDLE;
  let t = Math.max(0, time);
  let prev: IdleAnim | null = null;
  for (let guard = 0; guard < 500; guard++) {
    let a = pool[Math.floor(r() * pool.length)];
    if (a === prev) a = pool[(pool.indexOf(a) + 1) % pool.length];
    const gap = 0.6 + r() * 1.2; // un attimo fermo tra un'animazione e l'altra
    if (t < a.dur) {
      const k = sm(t / 0.8) * sm((a.dur - t) / 0.8);
      return { pose: lerpPose(STAND, a.pose(t, 1), k), anim: a };
    }
    t -= a.dur;
    if (t < gap) return { pose: STAND, anim: a };
    t -= gap;
    prev = a;
  }
  return { pose: STAND, anim: IDLE[0] };
}

export { BLEND as IDLE_BLEND };
