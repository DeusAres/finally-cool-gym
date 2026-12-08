// Libreria esercizi: ogni esercizio = posa A (allungato, t=0) e posa B (contratto, t=1).
// Le fasi del CSV interpolano tra le due: con -> verso B, ecc -> verso A, hold -> fermo.

import type { MuscleId, Pose, PoseKey, Prop } from './mannequin';

export type Anchor = 'feet' | 'footL' | 'toes' | 'sacrum' | 'none';

export interface ExerciseDef {
  id: string;
  name: string;
  a: Pose;
  b: Pose;
  anchor: Anchor;
  primary: MuscleId[];
  secondary: MuscleId[];
  prop?: Prop;
  mat?: boolean;
  /** Mani fisse a terra (IK) nella posizione della posa B; pole = direzione gomiti nel frame del torace (lato sinistro). */
  plantHands?: [number, number, number];
  /** Angolo azimutale iniziale della camera in gradi (0 = frontale). */
  view?: number;
  cue: string;
}

/** Espande le chiavi simmetriche: shFlex -> shFlexL + shFlexR, ecc. */
const SYM = ['shFlex', 'shAbd', 'shRot', 'el', 'hipFlex', 'hipAbd', 'hipRot', 'kn', 'ank'];
type SymKey = 'shFlex' | 'shAbd' | 'shRot' | 'el' | 'hipFlex' | 'hipAbd' | 'hipRot' | 'kn' | 'ank';
type PoseIn = Pose & Partial<Record<SymKey, number>> & { flatFeet?: boolean };

function P(p: PoseIn): Pose {
  const out: Pose = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'flatFeet' || v === undefined) continue;
    if (SYM.includes(k)) {
      const kk = k as SymKey;
      if (p[`${kk}L` as PoseKey] === undefined) out[`${kk}L` as PoseKey] = v as number;
      if (p[`${kk}R` as PoseKey] === undefined) out[`${kk}R` as PoseKey] = v as number;
    } else out[k as PoseKey] = v as number;
  }
  // piedi paralleli al pavimento: compensa la rotazione cumulata su X
  if (p.flatFeet) {
    for (const s of ['L', 'R'] as const) {
      const net = (out.rootX ?? 0) - (out[`hipFlex${s}`] ?? 0) + (out[`kn${s}`] ?? 0);
      out[`ank${s}`] = -net;
    }
  }
  return out;
}

const STAND = { shAbd: 6, el: 8 };

export const EXERCISES: Record<string, ExerciseDef> = {
  squat: {
    id: 'squat',
    name: 'Squat a corpo libero',
    a: P({ rootX: 38, spine: 6, hipFlex: 122, kn: 118, shFlex: 125, el: 5, hipAbd: 12, hipRot: 12, flatFeet: true }),
    b: P({ shFlex: 88, el: 5, hipAbd: 8, hipRot: 10, flatFeet: true }),
    anchor: 'feet',
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings', 'adductors', 'lower_back', 'abs'],
    view: 50,
    cue: 'Talloni a terra, ginocchia in linea con le punte, petto alto.',
  },
  pushup: {
    id: 'pushup',
    name: 'Piegamenti',
    a: P({ rootX: 80, shFlex: 80, shAbd: 12, ank: 50, neck: -10 }),
    b: P({ rootX: 66, shFlex: 66, shAbd: 12, ank: 45, neck: -10 }),
    anchor: 'toes',
    plantHands: [0.45, -0.85, -0.25],
    primary: ['chest', 'triceps', 'front_delts'],
    secondary: ['abs', 'obliques', 'quads'],
    view: 70,
    cue: 'Corpo in linea retta, gomiti a 45°, petto verso il pavimento.',
  },
  curl: {
    id: 'curl',
    name: 'Curl con manubri',
    a: P({ ...STAND, el: 6, shRot: 0 }),
    b: P({ ...STAND, el: 140, shFlex: 12 }),
    anchor: 'feet',
    primary: ['biceps'],
    secondary: ['forearms', 'front_delts'],
    prop: 'dumbbells',
    view: 60,
    cue: 'Gomiti fermi lungo i fianchi, niente slancio con la schiena.',
  },
  lateral_raise: {
    id: 'lateral_raise',
    name: 'Alzate laterali',
    a: P({ shAbd: 12, el: 15, shFlex: 8 }),
    b: P({ shAbd: 85, el: 15, shFlex: 12 }),
    anchor: 'feet',
    primary: ['side_delts'],
    secondary: ['traps', 'front_delts'],
    prop: 'dumbbells-neutral',
    view: 20,
    cue: 'Gomiti leggermente flessi, sali fino all\'altezza delle spalle.',
  },
  plank: {
    id: 'plank',
    name: 'Plank',
    a: P({ rootX: 78, shFlex: 78, shAbd: 4, el: 90, ank: 45, neck: -12 }),
    b: P({ rootX: 78, shFlex: 78, shAbd: 4, el: 90, ank: 45, neck: -12 }),
    anchor: 'toes',
    primary: ['abs'],
    secondary: ['obliques', 'front_delts', 'glutes', 'quads', 'lower_back'],
    view: 75,
    cue: 'Gomiti sotto le spalle, bacino in linea, addome contratto.',
  },
  glute_bridge: {
    id: 'glute_bridge',
    name: 'Ponte glutei',
    a: P({ rootX: -90, hipFlex: 52, kn: 118, shFlex: 6, shAbd: 12, flatFeet: true }),
    b: P({ rootX: -118, hipFlex: 2, kn: 96, shFlex: -26, shAbd: 12, neck: 22, flatFeet: true }),
    anchor: 'feet',
    primary: ['glutes'],
    secondary: ['hamstrings', 'lower_back', 'abs'],
    mat: true,
    view: 80,
    cue: 'Spingi coi talloni, stringi i glutei in alto, non inarcare la schiena.',
  },
  lunge: {
    id: 'lunge',
    name: 'Affondo statico',
    a: P({ rootX: 4, hipFlexL: 88, knL: 92, hipFlexR: -14, knR: 96, ankL: -4, ankR: 30, shAbd: 10, el: 10 }),
    b: P({ rootX: 2, hipFlexL: 34, knL: 30, hipFlexR: -28, knR: 30, ankL: -4, ankR: 30, shAbd: 10, el: 10 }),
    anchor: 'footL',
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings', 'adductors', 'calves'],
    view: 80,
    cue: 'Busto dritto, il ginocchio posteriore scende verso il pavimento.',
  },
  crunch: {
    id: 'crunch',
    name: 'Crunch',
    a: P({ rootX: -90, hipFlex: 52, kn: 118, shFlex: 150, el: 140, shAbd: 40, flatFeet: true }),
    b: P({ rootX: -90, spine: 30, chest: 12, neck: 10, hipFlex: 52, kn: 118, shFlex: 150, el: 140, shAbd: 40, flatFeet: true }),
    anchor: 'sacrum',
    primary: ['abs'],
    secondary: ['obliques'],
    mat: true,
    view: 80,
    cue: 'Arrotola la colonna staccando le scapole, il collo resta neutro.',
  },
};

/** Esercizio non in libreria: manichino in piedi che "respira", muscoli dal CSV. */
export function fallbackExercise(id: string, name: string): ExerciseDef {
  return {
    id,
    name,
    a: P({ ...STAND, spine: 0 }),
    b: P({ ...STAND, spine: 3, shAbd: 10 }),
    anchor: 'feet',
    primary: [],
    secondary: [],
    view: 30,
    cue: 'Esercizio non presente nella libreria 3D: segui timer e muscoli evidenziati.',
  };
}

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<PoseKey>;
  for (const k of keys) out[k] = (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
  return out;
}
