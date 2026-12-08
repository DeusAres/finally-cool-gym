// Libreria movimenti: ogni esercizio = posa A (allungato, t=0) e posa B (contratto, t=1).
// Le fasi del CSV interpolano tra le due: con -> verso B, ecc -> verso A, hold -> fermo.
// Convenzioni (gradi): rootX + = busto in avanti (90 = prono, -90 = supino); shFlex + = braccio avanti/su;
// shAbd + = braccio di lato; el/kn + = flessione; hipFlex + = coscia avanti; ank + = punta giù;
// spine + = flessione in avanti; shTwist + = extrarotazione; liftY = altezza bacino in cm (solo sospesi).

import type { MuscleId, Pose, PoseKey, Prop } from './mannequin';

export type Anchor = 'feet' | 'footL' | 'toes' | 'knees' | 'sacrum' | 'none';

export type Category = 'Gambe' | 'Spinta' | 'Tirata' | 'Braccia e spalle' | 'Core' | 'Cardio';

export interface ExerciseDef {
  id: string;
  name: string;
  category: Category;
  a: Pose;
  b: Pose;
  /** Punto che resta fermo in orizzontale (il corpo non "scivola"). */
  anchor: Anchor;
  primary: MuscleId[];
  secondary: MuscleId[];
  prop?: Prop;
  mat?: boolean;
  /** Mani fisse a terra (IK); pole = direzione gomiti nel frame del torace (lato sinistro). */
  plantHands?: [number, number, number];
  /** Due gruppi di appoggio: il corpo si inclina finché toccano terra entrambi. */
  contacts?: [string[], string[]];
  /** Asse dell'inclinazione per i contatti (x = beccheggio, z = rollio). */
  contactAxis?: 'x' | 'z';
  /** Alterna destra/sinistra a ogni ripetizione (posa B specchiata nelle ripetizioni pari). */
  alternate?: boolean;
  /** Esercizio in sospensione alla sbarra (altezza in m), niente appoggio a terra. */
  hang?: { bar: number; pole: [number, number, number] };
  /** Angolo azimutale iniziale della camera in gradi (0 = frontale). */
  view?: number;
  cue: string;
}

/** Espande le chiavi simmetriche: shFlex -> shFlexL + shFlexR, ecc. */
const SYM = ['shFlex', 'shAbd', 'shRot', 'shTwist', 'el', 'hipFlex', 'hipAbd', 'hipRot', 'kn', 'ank'];
type SymKey = 'shFlex' | 'shAbd' | 'shRot' | 'shTwist' | 'el' | 'hipFlex' | 'hipAbd' | 'hipRot' | 'kn' | 'ank';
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

/** Scambia sinistra e destra (per gli esercizi alternati). */
export function mirrorPose(p: Pose): Pose {
  const out: Pose = {};
  for (const [k, v] of Object.entries(p) as [PoseKey, number][]) {
    if (k.endsWith('L')) out[(k.slice(0, -1) + 'R') as PoseKey] = v;
    else if (k.endsWith('R')) out[(k.slice(0, -1) + 'L') as PoseKey] = v;
    else if (k === 'rootY' || k === 'rootZ') out[k] = -v;
    else out[k] = v;
  }
  return out;
}

const STAND = { shAbd: 6, el: 8 };
const HANDS = ['handL', 'handR', 'forearmL', 'forearmR', 'elbowL', 'elbowR'];
const FEET = ['footL', 'footR'];
const KNEES = ['kneeL', 'kneeR', 'shinL', 'shinR'];
const PUSH_POLE: [number, number, number] = [0.45, -0.85, -0.25];

const LIST: ExerciseDef[] = [
  // ------------------------------------------------------------ GAMBE
  {
    id: 'squat', name: 'Squat a corpo libero', category: 'Gambe',
    a: P({ rootX: 38, spine: 6, hipFlex: 122, kn: 118, shFlex: 125, el: 5, hipAbd: 12, hipRot: 12, flatFeet: true }),
    b: P({ shFlex: 88, el: 5, hipAbd: 8, hipRot: 10, flatFeet: true }),
    anchor: 'feet', view: 50,
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'lower_back', 'abs'],
    cue: 'Talloni a terra, ginocchia in linea con le punte, petto alto.',
  },
  {
    id: 'sumo_squat', name: 'Squat sumo (goblet)', category: 'Gambe',
    a: P({ rootX: 16, hipFlex: 96, hipAbd: 36, hipRot: 36, kn: 100, shFlex: 25, shAbd: 12, el: 135, flatFeet: true }),
    b: P({ hipAbd: 24, hipRot: 34, shFlex: 25, shAbd: 12, el: 135, flatFeet: true }),
    anchor: 'feet', view: 20,
    primary: ['quads', 'adductors', 'glutes'], secondary: ['hamstrings', 'abs'],
    cue: 'Piedi larghi e punte in fuori, scendi con il busto dritto.',
  },
  {
    id: 'lunge', name: 'Affondo statico', category: 'Gambe',
    a: P({ rootX: 4, hipFlexL: 88, knL: 92, hipFlexR: -14, knR: 96, ankL: -4, ankR: 30, shAbd: 10, el: 10 }),
    b: P({ rootX: 2, hipFlexL: 34, knL: 30, hipFlexR: -28, knR: 30, ankL: -4, ankR: 30, shAbd: 10, el: 10 }),
    anchor: 'footL', contacts: [['footL'], ['footR', 'kneeR']], view: 80,
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'calves'],
    cue: 'Busto dritto, il ginocchio posteriore scende verso il pavimento.',
  },
  {
    id: 'deadlift', name: 'Stacco rumeno con manubri', category: 'Gambe',
    a: P({ rootX: 72, spine: 4, hipFlex: 82, kn: 18, shFlex: 76, el: 4, neck: -20, flatFeet: true }),
    b: P({ shFlex: 4, el: 4, flatFeet: true }),
    anchor: 'feet', prop: 'dumbbells', view: 80,
    primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'forearms', 'traps'],
    cue: 'Spingi indietro il bacino, schiena neutra, manubri vicini alle gambe.',
  },
  {
    id: 'glute_bridge', name: 'Ponte glutei', category: 'Gambe',
    a: P({ rootX: -90, hipFlex: 52, kn: 118, shFlex: 6, shAbd: 12, flatFeet: true }),
    b: P({ rootX: -118, hipFlex: 2, kn: 96, shFlex: -26, shAbd: 12, neck: 22, flatFeet: true }),
    anchor: 'feet', contacts: [['chest', 'head'], FEET], mat: true, view: 80,
    primary: ['glutes'], secondary: ['hamstrings', 'lower_back', 'abs'],
    cue: 'Spingi coi talloni, stringi i glutei in alto, non inarcare la schiena.',
  },
  {
    id: 'calf_raise', name: 'Calf raise', category: 'Gambe',
    a: P({ ...STAND, ank: -6 }),
    b: P({ ...STAND, ank: 34 }),
    anchor: 'toes', view: 80,
    primary: ['calves'], secondary: [],
    cue: 'Sali sulle punte lentamente, fermati in alto, scendi controllato.',
  },

  // ------------------------------------------------------------ SPINTA
  {
    id: 'pushup', name: 'Piegamenti', category: 'Spinta',
    a: P({ rootX: 80, shFlex: 80, shAbd: 12, ank: 50, neck: -10 }),
    b: P({ rootX: 66, shFlex: 66, shAbd: 12, ank: 45, neck: -10 }),
    anchor: 'toes', plantHands: PUSH_POLE, view: 70,
    primary: ['chest', 'triceps', 'front_delts'], secondary: ['abs', 'obliques', 'quads'],
    cue: 'Corpo in linea retta, gomiti a 45°, petto verso il pavimento.',
  },
  {
    id: 'knee_pushup', name: 'Piegamenti sulle ginocchia', category: 'Spinta',
    a: P({ rootX: 76, shFlex: 76, shAbd: 12, kn: 95, ank: 20, neck: -10 }),
    b: P({ rootX: 52, shFlex: 52, shAbd: 12, kn: 95, ank: 20, neck: -10 }),
    anchor: 'knees', plantHands: PUSH_POLE, mat: true, view: 70,
    primary: ['chest', 'triceps', 'front_delts'], secondary: ['abs'],
    cue: 'Ginocchia a terra, bacino in linea con spalle e ginocchia.',
  },
  {
    id: 'shoulder_press', name: 'Lento avanti con manubri', category: 'Spinta',
    a: P({ shAbd: 85, shTwist: 90, el: 95 }),
    b: P({ shAbd: 168, shTwist: 90, el: 12 }),
    anchor: 'feet', prop: 'dumbbells', view: 25,
    primary: ['front_delts', 'side_delts', 'triceps'], secondary: ['traps', 'abs'],
    cue: 'Addome contratto, spingi sopra la testa senza inarcare la schiena.',
  },
  {
    id: 'triceps_ext', name: 'French press sopra la testa', category: 'Spinta',
    a: P({ shFlex: 165, shAbd: 8, el: 140 }),
    b: P({ shFlex: 165, shAbd: 8, el: 8 }),
    anchor: 'feet', prop: 'dumbbells', view: 70,
    primary: ['triceps'], secondary: ['abs'],
    cue: 'Gomiti stretti e fermi, muovi solo gli avambracci.',
  },

  // ------------------------------------------------------------ TIRATA
  {
    id: 'pullup', name: 'Trazioni alla sbarra', category: 'Tirata',
    a: P({ liftY: 110, hipFlex: 8, kn: 40, ank: 30, neck: -5 }),
    b: P({ liftY: 152, hipFlex: 18, kn: 50, ank: 30, neck: -15 }),
    anchor: 'none', hang: { bar: 2.25, pole: [1, -0.25, 0.25] }, view: 25,
    primary: ['lats', 'biceps'], secondary: ['rear_delts', 'forearms', 'traps', 'abs'],
    cue: 'Parti a braccia distese, porta il mento sopra la sbarra, scendi controllato.',
  },
  {
    id: 'bent_row', name: 'Rematore con manubri', category: 'Tirata',
    a: P({ rootX: 55, spine: 5, hipFlex: 62, kn: 22, shFlex: 60, el: 5, neck: -25, flatFeet: true }),
    b: P({ rootX: 55, spine: 5, hipFlex: 62, kn: 22, shFlex: -10, el: 72, neck: -25, flatFeet: true }),
    anchor: 'feet', prop: 'dumbbells-neutral', view: 90,
    primary: ['lats', 'rear_delts', 'biceps'], secondary: ['traps', 'lower_back', 'forearms'],
    cue: 'Schiena piatta, tira i gomiti verso i fianchi stringendo le scapole.',
  },
  {
    id: 'reverse_fly', name: 'Alzate posteriori', category: 'Tirata',
    a: P({ rootX: 62, spine: 6, hipFlex: 68, kn: 22, shFlex: 68, shAbd: 8, el: 15, neck: -25, flatFeet: true }),
    b: P({ rootX: 62, spine: 6, hipFlex: 68, kn: 22, shFlex: 68, shAbd: 82, el: 15, neck: -25, flatFeet: true }),
    anchor: 'feet', prop: 'dumbbells-neutral', view: 150,
    primary: ['rear_delts'], secondary: ['traps', 'side_delts'],
    cue: 'Busto inclinato e fermo, apri le braccia fino all\'altezza delle spalle.',
  },

  // ------------------------------------------------------------ BRACCIA E SPALLE
  {
    id: 'curl', name: 'Curl con manubri', category: 'Braccia e spalle',
    a: P({ ...STAND, el: 6 }),
    b: P({ ...STAND, el: 140, shFlex: 12 }),
    anchor: 'feet', prop: 'dumbbells', view: 60,
    primary: ['biceps'], secondary: ['forearms', 'front_delts'],
    cue: 'Gomiti fermi lungo i fianchi, niente slancio con la schiena.',
  },
  {
    id: 'lateral_raise', name: 'Alzate laterali', category: 'Braccia e spalle',
    a: P({ shAbd: 12, el: 15, shFlex: 8 }),
    b: P({ shAbd: 85, el: 15, shFlex: 12 }),
    anchor: 'feet', prop: 'dumbbells-neutral', view: 20,
    primary: ['side_delts'], secondary: ['traps', 'front_delts'],
    cue: 'Gomiti leggermente flessi, sali fino all\'altezza delle spalle.',
  },
  {
    id: 'front_raise', name: 'Alzate frontali', category: 'Braccia e spalle',
    a: P({ shFlex: 6, shAbd: 6, el: 8 }),
    b: P({ shFlex: 92, shAbd: 6, el: 8 }),
    anchor: 'feet', prop: 'dumbbells', view: 60,
    primary: ['front_delts'], secondary: ['side_delts', 'chest'],
    cue: 'Braccia quasi tese, sali fino all\'altezza degli occhi senza dondolare.',
  },

  // ------------------------------------------------------------ CORE
  {
    id: 'plank', name: 'Plank', category: 'Core',
    a: P({ rootX: 78, shFlex: 78, shAbd: 4, el: 90, ank: 45, neck: -12 }),
    b: P({ rootX: 78, shFlex: 78, shAbd: 4, el: 90, ank: 45, neck: -12 }),
    anchor: 'toes', contacts: [HANDS, FEET], mat: true, view: 75,
    primary: ['abs'], secondary: ['obliques', 'front_delts', 'glutes', 'quads', 'lower_back'],
    cue: 'Gomiti sotto le spalle, bacino in linea, addome contratto.',
  },
  {
    id: 'side_plank', name: 'Plank laterale', category: 'Core',
    a: P({ rootZ: 72, shAbdR: 90, elR: 90, shAbdL: 165, elL: 5, ank: 10 }),
    b: P({ rootZ: 72, shAbdR: 90, elR: 90, shAbdL: 165, elL: 5, ank: 10 }),
    anchor: 'feet', contacts: [['forearmR', 'elbowR'], FEET], contactAxis: 'z', mat: true, view: 40,
    primary: ['obliques'], secondary: ['abs', 'side_delts', 'glutes'],
    cue: 'Gomito sotto la spalla, bacino alto, corpo in linea dalla testa ai piedi.',
  },
  {
    id: 'crunch', name: 'Crunch', category: 'Core',
    a: P({ rootX: -90, hipFlex: 52, kn: 118, shFlex: 150, el: 140, shAbd: 40, flatFeet: true }),
    b: P({ rootX: -90, spine: 30, chest: 12, neck: 10, hipFlex: 52, kn: 118, shFlex: 150, el: 140, shAbd: 40, flatFeet: true }),
    anchor: 'sacrum', contacts: [['pelvis'], FEET], mat: true, view: 80,
    primary: ['abs'], secondary: ['obliques'],
    cue: 'Arrotola la colonna staccando le scapole, il collo resta neutro.',
  },
  {
    id: 'leg_raise', name: 'Leg raise', category: 'Core',
    a: P({ rootX: -90, shAbd: 14, ank: 25 }),
    b: P({ rootX: -90, shAbd: 14, hipFlex: 88, ank: 25 }),
    anchor: 'sacrum', mat: true, view: 80,
    primary: ['abs'], secondary: ['obliques', 'quads'],
    cue: 'Zona lombare incollata a terra, gambe tese, scendi lentamente.',
  },
  {
    id: 'dead_bug', name: 'Dead bug', category: 'Core',
    a: P({ rootX: -90, shFlex: 90, el: 5, hipFlex: 90, kn: 90 }),
    b: P({ rootX: -90, shFlex: 90, shFlexL: 175, el: 5, hipFlex: 90, kn: 90, hipFlexR: 12, knR: 4 }),
    anchor: 'sacrum', alternate: true, mat: true, view: 70,
    primary: ['abs'], secondary: ['obliques'],
    cue: 'Schiena a terra, allunga braccio e gamba opposti senza inarcare.',
  },
  {
    id: 'bird_dog', name: 'Bird dog', category: 'Core',
    a: P({ rootX: 90, shFlex: 90, hipFlex: 90, kn: 90, neck: -20 }),
    b: P({ rootX: 90, shFlex: 90, shFlexL: 178, hipFlex: 90, kn: 90, hipFlexR: -2, knR: 4, ankR: 20, neck: -20 }),
    anchor: 'knees', contacts: [HANDS, KNEES], alternate: true, mat: true, view: 80,
    primary: ['lower_back', 'glutes'], secondary: ['abs', 'front_delts', 'hamstrings'],
    cue: 'Bacino fermo, allunga braccio e gamba opposti, schiena piatta.',
  },
  {
    id: 'superman', name: 'Superman', category: 'Core',
    a: P({ rootX: 90, shFlex: 170, shAbd: 10, el: 5, ank: 40 }),
    b: P({ rootX: 90, spine: -22, chest: -6, neck: -12, shFlex: 182, shAbd: 10, el: 5, hipFlex: -16, ank: 40 }),
    anchor: 'sacrum', mat: true, view: 80,
    primary: ['lower_back', 'glutes'], secondary: ['hamstrings', 'rear_delts', 'traps'],
    cue: 'Solleva insieme braccia, petto e gambe, sguardo verso il pavimento.',
  },

  // ------------------------------------------------------------ CARDIO
  {
    id: 'jumping_jack', name: 'Jumping jack', category: 'Cardio',
    a: P({ shAbd: 6, el: 8 }),
    b: P({ shAbd: 172, el: 8, hipAbd: 18 }),
    anchor: 'feet', view: 10,
    primary: ['side_delts', 'calves'], secondary: ['glutes', 'adductors', 'quads'],
    cue: 'Apri braccia e gambe insieme, atterra morbido sugli avampiedi.',
  },
  {
    id: 'mountain_climber', name: 'Mountain climber', category: 'Cardio',
    a: P({ rootX: 68, shFlex: 68, shAbd: 10, ank: 45, neck: -10 }),
    b: P({ rootX: 68, shFlex: 68, shAbd: 10, ank: 45, hipFlexL: 105, knL: 120, ankL: 30, neck: -10 }),
    anchor: 'toes', plantHands: PUSH_POLE, alternate: true, view: 75,
    primary: ['abs', 'front_delts'], secondary: ['quads', 'obliques', 'chest'],
    cue: 'Spalle sopra le mani, porta il ginocchio al petto alternando le gambe.',
  },
];

export const EXERCISES: Record<string, ExerciseDef> = Object.fromEntries(LIST.map((e) => [e.id, e]));

/** Esercizio non in libreria: manichino in piedi che "respira", muscoli dal CSV. */
export function fallbackExercise(id: string, name: string): ExerciseDef {
  return {
    id, name, category: 'Cardio',
    a: P({ ...STAND, spine: 0 }),
    b: P({ ...STAND, spine: 3, shAbd: 10 }),
    anchor: 'feet', primary: [], secondary: [], view: 30,
    cue: 'Esercizio non presente nella libreria 3D: segui timer e muscoli evidenziati.',
  };
}

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<PoseKey>;
  for (const k of keys) out[k] = (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
  return out;
}
