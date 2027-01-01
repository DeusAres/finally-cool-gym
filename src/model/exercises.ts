// Libreria movimenti: ogni esercizio = posa A (allungato, t=0) e posa B (contratto, t=1).
// Le fasi del CSV interpolano tra le due: con -> verso B, ecc -> verso A, hold -> fermo.
// Convenzioni (gradi): rootX + = busto in avanti (90 = prono, -90 = supino); shFlex + = braccio avanti/su;
// shAbd + = braccio di lato; el/kn + = flessione; hipFlex + = coscia avanti; ank + = punta giù;
// spine + = flessione in avanti; shTwist + = extrarotazione; liftY = altezza bacino in cm (solo sospesi).

import type { MuscleId, Pose, PoseKey, Prop } from './mannequin';

type V3 = [number, number, number];

export type Anchor = 'feet' | 'footL' | 'footR' | 'toeL' | 'toeR' | 'toes' | 'knees' | 'sacrum' | 'none';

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
  /** Solo questa mano è fissata (plantHands/handsY): l'altra segue la posa. */
  plantSide?: 'L' | 'R';
  /** Attrezzo in una mano sola (prop '…-1'): mano e spostamento del corpo della kettlebell verso l'esterno (m). */
  propHand?: { side: 'L' | 'R'; out?: number; neutral?: boolean };
  /** Presa neutra (palmi uno verso l'altro) per i manubri. */
  neutral?: boolean;
  /** Palmo verso i piedi: il manubrio resta di traverso. */
  palmsBack?: boolean;
  /** Centra in orizzontale sul bacino e non sull'ingombro (così cambiando lato il corpo non scivola). */
  centerX?: boolean;
  /** Due gruppi di appoggio: il corpo si inclina finché toccano terra entrambi. */
  contacts?: [string[], string[]];
  /** Asse dell'inclinazione per i contatti (x = beccheggio, z = rollio). */
  contactAxis?: 'x' | 'z';
  /** Esercizio in sospensione alla sbarra (altezza in m), niente appoggio a terra. */
  hang?: { bar: number; pole: [number, number, number]; /** Mezza distanza tra le mani (default 0.28). */ half?: number };
  /** Elastici: coppie di probe (es. soleL-gripL) collegate da un tubo che si assottiglia allungandosi. */
  band?: [string, string][];
  /** Mani su un attrezzo che segue il corpo (IK ogni frame): punti nel frame di torace/bacino, lato sinistro, da t=0 a t=1. */
  grip?: { frame: 'chest' | 'pelvis'; a: V3; b: V3; pole: V3; /** Questo braccio resta a t=0. */ still?: 'L' | 'R' };
  /** Altezza dei due gruppi di contatto (default 0 = pavimento): il primo gruppo decide l'altezza del corpo. */
  contactY?: [number, number];
  /** Gruppo che poggia su un attrezzo ad altezza y ('auto' = misurata sulla posa A con l'altro piede a terra). */
  support?: { groups: string[]; y: number | 'auto' };
  /** Altezza delle mani a terra (plantHands): default pavimento. */
  handsY?: number;
  /** Panca o box sotto il corpo: centrata sui probe indicati (posa A, B o intermedia), spostata di dx/dz. */
  furniture?: { kind: 'bench' | 'box' | 'chair' | 'door' | 'wall'; at: string[]; pose?: 'a' | 'b' | 'mid'; dx?: number; dz?: number; across?: boolean; /** Sedia girata di 180° (schienale dietro). */ turn?: boolean };
  /** Angolo azimutale iniziale della camera in gradi (0 = frontale). */
  view?: number;
  cue: string;
}

/** Espande le chiavi simmetriche: shFlex -> shFlexL + shFlexR, ecc. */
const SYM = ['shFlex', 'shAbd', 'shRot', 'shTwist', 'el', 'hipFlex', 'hipAbd', 'hipRot', 'kn', 'ank', 'wrTwist', 'wrExt'];
type SymKey = 'shFlex' | 'shAbd' | 'shRot' | 'shTwist' | 'el' | 'hipFlex' | 'hipAbd' | 'hipRot' | 'kn' | 'ank' | 'wrTwist' | 'wrExt';
type PoseIn = Pose & Partial<Record<SymKey, number>> & { flatFeet?: boolean };

export function P(p: PoseIn): Pose {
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
    else if (k === 'rootY' || k === 'rootZ' || k === 'side') out[k] = -v;
    else out[k] = v;
  }
  return out;
}

const STAND = { shAbd: 6, el: 8 };
const HANDS = ['handL', 'handR', 'forearmL', 'forearmR', 'elbowL', 'elbowR'];
const FEET = ['footL', 'footR'];
const KNEES = ['kneeL', 'kneeR', 'shinL', 'shinR'];
const PUSH_POLE: [number, number, number] = [0.45, -0.85, -0.25];
export const BENCH_H = 0.44;
export const CHAIR_H = 0.46;

/** Nel telaio della porta: mani ferme contro i montanti, si lavora solo di tensione. */
const DOOR = P({ hipFlex: 5, kn: 10, hipAbd: 5, shAbd: 72, shTwist: 90, el: 92, wrTwist: 90, wrExt: 13, flatFeet: true });

const LIST: ExerciseDef[] = [
  // ------------------------------------------------------------ GAMBE
  {
    id: 'squat', name: 'Squat', category: 'Gambe',
    a: P({ rootX: 38, spine: 6, hipFlex: 122, kn: 118, shFlex: 125, el: 5, hipAbd: 12, hipRot: 12, flatFeet: true }),
    b: P({ shFlex: 88, el: 5, hipAbd: 8, hipRot: 10, flatFeet: true }),
    anchor: 'feet', view: 50,
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'lower_back', 'abs'],
    cue: 'Talloni a terra, ginocchia in linea con le punte, petto alto.',
  },
  {
    id: 'sumo_squat', name: 'Squat sumo', category: 'Gambe',
    a: P({ rootX: 16, hipFlex: 96, hipAbd: 36, hipRot: 36, kn: 100, shFlex: 20, shAbd: -4, el: 142, flatFeet: true }),
    b: P({ hipAbd: 24, hipRot: 34, shFlex: 20, shAbd: -4, el: 142, flatFeet: true }),
    anchor: 'feet', prop: 'kettlebell-goblet', view: 20,
    primary: ['quads', 'adductors', 'glutes'], secondary: ['hamstrings', 'abs'],
    cue: 'Piedi larghi e punte in fuori, scendi con il busto dritto.',
  },
  {
    id: 'lunge', name: 'Affondo', category: 'Gambe',
    a: P({ rootX: 4, hipFlexL: 88, knL: 92, hipFlexR: -14, knR: 96, ankL: -4, ankR: 30, shAbd: 10, el: 10 }),
    b: P({ rootX: 2, hipFlexL: 34, knL: 30, hipFlexR: -28, knR: 30, ankL: -4, ankR: 30, shAbd: 10, el: 10 }),
    anchor: 'footL', contacts: [['footL'], ['footR', 'kneeR']], view: 80,
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'calves'],
    cue: 'Busto dritto, il ginocchio posteriore scende verso il pavimento.',
  },
  {
    id: 'deadlift', name: 'Stacco rumeno', category: 'Gambe',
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
    id: 'shoulder_press', name: 'Lento avanti', category: 'Spinta',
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
    id: 'bent_row', name: 'Rematore', category: 'Tirata',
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
    id: 'curl', name: 'Curl', category: 'Braccia e spalle',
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
    anchor: 'sacrum', mat: true, view: 70,
    primary: ['abs'], secondary: ['obliques'],
    cue: 'Schiena a terra, allunga braccio e gamba opposti senza inarcare.',
  },
  {
    id: 'bird_dog', name: 'Bird dog', category: 'Core',
    a: P({ rootX: 90, shFlex: 90, hipFlex: 90, kn: 90, neck: -20 }),
    b: P({ rootX: 90, shFlex: 90, shFlexL: 178, hipFlex: 90, kn: 90, hipFlexR: -2, knR: 4, ankR: 20, neck: -20 }),
    anchor: 'knees', contacts: [HANDS, KNEES], mat: true, view: 80,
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
    anchor: 'toes', plantHands: PUSH_POLE, view: 75,
    primary: ['abs', 'front_delts'], secondary: ['quads', 'obliques', 'chest'],
    cue: 'Spalle sopra le mani, porta il ginocchio al petto alternando le gambe.',
  },

  // ------------------------------------------------------------ ATTREZZI
  {
    id: 'kb_swing', name: 'Kettlebell swing', category: 'Gambe',
    a: P({ rootX: 62, spine: 6, hipFlex: 78, kn: 26, shFlex: 28, shAbd: -13, el: 4, neck: -22, flatFeet: true }),
    b: P({ rootX: -4, hipFlex: -4, kn: 3, shFlex: 92, shAbd: -14, el: 4, flatFeet: true }),
    anchor: 'feet', prop: 'kettlebell', view: 80,
    primary: ['glutes', 'hamstrings'], secondary: ['lower_back', 'front_delts', 'abs', 'forearms'],
    cue: 'Spinta esplosiva delle anche, braccia rilassate: la kettlebell sale per inerzia.',
  },
  {
    id: 'goblet_squat', name: 'Goblet squat', category: 'Gambe',
    a: P({ rootX: 30, spine: 4, hipFlex: 118, kn: 122, hipAbd: 14, hipRot: 14, shFlex: 18, shAbd: -4, el: 142, flatFeet: true }),
    b: P({ hipAbd: 8, hipRot: 10, shFlex: 22, shAbd: -4, el: 142, flatFeet: true }),
    anchor: 'feet', prop: 'kettlebell-goblet', view: 50,
    primary: ['quads', 'glutes'], secondary: ['adductors', 'abs', 'lower_back'],
    cue: 'Kettlebell al petto, gomiti dentro le ginocchia, scendi con il busto alto.',
  },
  {
    id: 'back_squat', name: 'Squat con bilanciere', category: 'Gambe',
    a: P({ rootX: 40, spine: 4, hipFlex: 120, kn: 116, hipAbd: 12, hipRot: 12, shAbd: 70, el: 120, flatFeet: true }),
    b: P({ hipAbd: 8, hipRot: 10, shAbd: 70, el: 120, flatFeet: true }),
    anchor: 'feet', prop: 'barbell', grip: { frame: 'chest', a: [0.4, 0.27, -0.085], b: [0.4, 0.27, -0.085], pole: [0.35, -1, -0.45] }, view: 55,
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'lower_back', 'adductors', 'abs'],
    cue: 'Bilanciere sui trapezi, petto alto, spingi il pavimento con tutto il piede.',
  },
  {
    id: 'step_up', name: 'Step-up sul box', category: 'Gambe',
    a: P({ rootX: 12, hipFlexL: 74, knL: 84, hipFlexR: -6, knR: 4, ankR: 8, shAbd: 8, el: 12, shFlexR: 20, shFlexL: -10 }),
    b: P({ rootX: 2, hipFlexL: 2, knL: 2, hipFlexR: 70, knR: 88, ankR: 20, shAbd: 8, el: 12, shFlexR: -15, shFlexL: 25 }),
    anchor: 'footL', support: { groups: ['footL'], y: 'auto' }, furniture: { kind: 'box', at: ['heelL', 'toeL'], pose: 'a', dz: -0.02 }, view: 75,
    primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'adductors'],
    cue: 'Spingi con il tallone della gamba sul box, non darti lo slancio con quella a terra.',
  },
  {
    id: 'bulgarian_squat', name: 'Squat bulgaro', category: 'Gambe',
    a: P({ rootX: 14, hipFlexL: 86, knL: 92, hipFlexR: -22, knR: 104, ankR: 60, ankL: -6, shAbd: 10, el: 10 }),
    b: P({ rootX: 6, hipFlexL: 26, knL: 22, hipFlexR: -34, knR: 72, ankR: 60, ankL: -6, shAbd: 10, el: 10 }),
    anchor: 'footL', contacts: [['footL'], ['footR']], contactY: [0, BENCH_H], furniture: { kind: 'bench', at: ['heelR', 'toeR'], pose: 'a', dz: -0.06, across: true }, view: 80,
    primary: ['quads', 'glutes'], secondary: ['adductors', 'hamstrings'],
    cue: 'Piede dietro sulla panca, scendi in verticale con il peso sulla gamba davanti.',
  },
  {
    id: 'hip_thrust', name: 'Hip thrust', category: 'Gambe',
    a: P({ rootX: -62, hipFlex: 92, kn: 92, shAbd: 30, el: 30, flatFeet: true }),
    b: P({ rootX: -98, hipFlex: 4, kn: 92, shAbd: 30, el: 30, neck: 14, flatFeet: true }),
    anchor: 'feet', contacts: [['chest'], FEET], contactY: [BENCH_H, 0], prop: 'barbell',
    grip: { frame: 'pelvis', a: [0.34, -0.04, 0.19], b: [0.34, -0.04, 0.19], pole: [1, 0.2, 0.25] },
    furniture: { kind: 'bench', at: ['back'], pose: 'b', dz: -0.17, across: true }, view: 80,
    primary: ['glutes'], secondary: ['hamstrings', 'quads', 'abs'],
    cue: 'Scapole sulla panca, spingi coi talloni fino ad allineare busto e cosce.',
  },
  {
    id: 'bench_press', name: 'Panca piana', category: 'Spinta',
    a: P({ rootX: -90, hipFlex: -14, kn: 88, shAbd: 60, el: 90, flatFeet: true }),
    b: P({ rootX: -90, hipFlex: -14, kn: 88, shFlex: 90, el: 4, flatFeet: true }),
    anchor: 'sacrum', contacts: [['chest', 'pelvis'], FEET], contactY: [BENCH_H, 0], prop: 'barbell',
    grip: { frame: 'chest', a: [0.31, 0.15, 0.2], b: [0.31, 0.19, 0.62], pole: [1, 0.05, -0.45] },
    furniture: { kind: 'bench', at: ['back', 'sacrum'], pose: 'mid', dz: -0.22 }, view: 70,
    primary: ['chest', 'triceps', 'front_delts'], secondary: ['side_delts', 'forearms'],
    cue: 'Scapole addotte, piedi a terra, bilanciere sulla linea del petto.',
  },
  {
    id: 'incline_pushup', name: 'Piegamenti inclinati', category: 'Spinta',
    a: P({ rootX: 58, shFlex: 58, shAbd: 12, ank: 30, neck: -10 }),
    b: P({ rootX: 48, shFlex: 48, shAbd: 12, ank: 28, neck: -10 }),
    anchor: 'toes', plantHands: PUSH_POLE, handsY: BENCH_H, furniture: { kind: 'bench', at: ['handL', 'handR'], pose: 'b', dz: 0.05, across: true }, view: 75,
    primary: ['chest', 'triceps', 'front_delts'], secondary: ['abs'],
    cue: 'Corpo in linea, petto verso il bordo della panca, gomiti a 45°.',
  },
  {
    id: 'bench_dip', name: 'Dip alla panca', category: 'Spinta',
    a: P({ rootX: 6, hipFlex: 102, kn: 64, shFlex: -45, el: 95, flatFeet: true }),
    b: P({ rootX: 0, hipFlex: 88, kn: 88, shFlex: -28, el: 4, flatFeet: true }),
    anchor: 'feet', plantHands: [0.12, -0.25, -1], handsY: BENCH_H, furniture: { kind: 'bench', at: ['handL', 'handR'], pose: 'b', dz: -0.1, across: true }, view: 70,
    primary: ['triceps'], secondary: ['chest', 'front_delts'],
    cue: 'Mani sul bordo della panca, scendi piegando i gomiti all\'indietro, spalle basse.',
  },
  {
    id: 'medball_slam', name: 'Med ball slam', category: 'Cardio',
    a: P({ spine: -6, shFlex: 172, shAbd: -7, el: 12, ank: 4 }),
    b: P({ rootX: 58, spine: 10, hipFlex: 72, kn: 52, shFlex: 64, shAbd: -8, el: 10, neck: -20, flatFeet: true }),
    anchor: 'feet', prop: 'medball', view: 75,
    primary: ['lats', 'abs'], secondary: ['front_delts', 'triceps', 'glutes'],
    cue: 'Palla sopra la testa, poi scagliala a terra con tutto il corpo.',
  },
  {
    id: 'barbell_curl', name: 'Curl con bilanciere', category: 'Braccia e spalle',
    a: P({ shAbd: 4, el: 6, shTwist: 0 }),
    b: P({ shAbd: 4, el: 138, shFlex: 14 }),
    anchor: 'feet', prop: 'barbell', view: 60,
    primary: ['biceps'], secondary: ['forearms', 'front_delts'],
    cue: 'Gomiti fermi, presa alla larghezza delle spalle, niente slancio.',
  },
  {
    id: 'band_pull_apart', name: 'Pull apart con elastico', category: 'Tirata',
    a: P({ shAbd: 90, shRot: -78, el: 4 }),
    b: P({ shAbd: 90, shRot: 4, el: 4 }),
    anchor: 'feet', band: [['gripL', 'gripR']], view: 15,
    primary: ['rear_delts'], secondary: ['traps', 'side_delts'],
    cue: 'Braccia tese all\'altezza delle spalle, apri l\'elastico stringendo le scapole.',
  },
  {
    id: 'band_row', name: 'Rematore seduto con elastico', category: 'Tirata',
    a: P({ spine: 18, hipFlex: 92, ank: -8, shFlex: 78, shAbd: 6, el: 4, neck: -6 }),
    b: P({ spine: -4, hipFlex: 92, ank: -8, shFlex: -12, shAbd: 10, el: 96 }),
    anchor: 'sacrum', contacts: [['pelvis'], FEET], mat: true, band: [['soleL', 'gripL'], ['soleR', 'gripR']], view: 85,
    primary: ['lats', 'rear_delts'], secondary: ['biceps', 'traps'],
    cue: 'Elastico sotto i piedi, busto dritto, porta i gomiti indietro vicino ai fianchi.',
  },
  {
    id: 'band_curl', name: 'Curl con elastico', category: 'Braccia e spalle',
    a: P({ ...STAND, el: 6 }),
    b: P({ ...STAND, el: 140, shFlex: 12 }),
    anchor: 'feet', band: [['soleL', 'gripL'], ['soleR', 'gripR']], view: 60,
    primary: ['biceps'], secondary: ['forearms'],
    cue: 'Elastico sotto i piedi, gomiti fermi, controlla anche la discesa.',
  },
  {
    id: 'kb_floor_press', name: 'Floor press', category: 'Spinta',
    a: P({ rootX: -90, hipFlex: 50, kn: 95, shAbdL: 12, elL: 5, shAbdR: 45, elR: 90, flatFeet: true }),
    b: P({ rootX: -90, hipFlex: 50, kn: 95, shAbdL: 12, elL: 5, shFlexR: 90, shAbdR: 6, elR: 6, flatFeet: true }),
    anchor: 'sacrum', contacts: [['chest', 'pelvis'], FEET], mat: true,
    prop: 'kettlebell-1', propHand: { side: 'R', out: 0.07 }, view: -55,
    primary: ['chest', 'triceps'], secondary: ['front_delts'],
    cue: 'Gomito a circa 45° dal busto e non largo; ferma il tricipite a terra per un attimo prima di spingere; costole chiuse e lombare non inarcata.',
  },
  {
    id: 'kb_supported_row', name: 'Rematore in appoggio', category: 'Tirata',
    a: P({ rootX: 60, spine: 4, hipFlexL: 74, knL: 30, hipFlexR: 50, knR: 14, shFlexL: 78, shAbdL: 4, elL: 8, shFlexR: 62, shAbdR: 4, elR: 4, neck: -25, flatFeet: true }),
    b: P({ rootX: 60, spine: 4, hipFlexL: 74, knL: 30, hipFlexR: 50, knR: 14, shFlexL: 78, shAbdL: 4, elL: 8, shFlexR: -12, shAbdR: 8, elR: 96, neck: -25, flatFeet: true }),
    anchor: 'feet', contacts: [['footL'], ['footR']],
    plantHands: [1, -0.3, -0.2], plantSide: 'L', handsY: CHAIR_H, furniture: { kind: 'chair', at: ['handL'], pose: 'b' },
    prop: 'kettlebell-1', propHand: { side: 'R' }, view: -75,
    primary: ['lats', 'rear_delts'], secondary: ['biceps', 'traps'],
    cue: 'Schiena piatta e appoggiata sulla sedia; tira con il gomito verso il fianco e non con la mano; non ruotare il busto; niente rimbalzi di anca.',
  },
  {
    id: 'prone_y_raise', name: 'Alzate a Y da prono', category: 'Tirata',
    a: P({ rootX: 90, shFlex: 168, shAbd: 28, el: 4, ank: 40, neck: -4 }),
    b: P({ rootX: 90, spine: -5, chest: -2, shFlex: 177, shAbd: 28, el: 4, ank: 40, neck: -5 }),
    anchor: 'sacrum', mat: true, view: 35,
    primary: ['traps', 'rear_delts'], secondary: ['side_delts'],
    cue: 'Porta le scapole verso le tasche posteriori; non inarcare la lombare e non alzare le gambe; movimento lento con pausa di 2 secondi in alto.',
  },
  {
    id: 'doorway_press_hold', name: 'Spinta isometrica nel telaio', category: 'Spinta',
    a: DOOR, b: DOOR,
    anchor: 'feet', furniture: { kind: 'door', at: ['shL', 'shR'] }, view: 20,
    primary: ['side_delts', 'triceps'], secondary: ['front_delts', 'traps'],
    cue: 'Spingi i montanti verso l\'esterno al massimo che riesci senza dolore, continuando a respirare; scapole basse, addome e glutei contratti. Fermati se senti dolore alla schiena o alla gamba.',
  },
  {
    id: 'wall_slide', name: 'Scivolamenti al muro', category: 'Tirata',
    a: P({ hipFlex: 14, kn: 15, shAbd: 150, el: 20, flatFeet: true }),
    b: P({ hipFlex: 14, kn: 15, shAbd: 60, el: 100, flatFeet: true }),
    anchor: 'feet', furniture: { kind: 'wall', at: ['back'] }, view: 30,
    grip: { frame: 'chest', a: [0.395, 0.79, -0.085], b: [0.558, 0.366, -0.085], pole: [1, -0.9, -0.24] },
    primary: ['traps', 'rear_delts'], secondary: ['side_delts'],
    cue: 'Costole chiuse e mento leggermente rientrato. Se le mani si staccano dal muro riduci l\'ampiezza, senza inarcare la lombare.',
  },
  {
    id: 'kb_suitcase_hold', name: 'Tenuta a valigia', category: 'Core',
    a: P({ side: 5, kn: 5, hipFlex: 3, shAbdR: 12, elR: 0, shAbdL: 4, elL: 8, flatFeet: true }),
    b: P({ side: 0, kn: 5, hipFlex: 3, shAbdR: 7, elR: 0, shAbdL: 7, elL: 8, flatFeet: true }),
    anchor: 'feet', prop: 'kettlebell-1', propHand: { side: 'R', out: 0.03 }, view: -20,
    primary: ['obliques', 'abs'], secondary: ['forearms', 'traps', 'glutes'],
    cue: 'Resta alto come se ti tirassero dalla testa, senza inclinarti verso il peso. Prendi e riponi il peso su una sedia, così non ti pieghi fino a terra.',
  },
  {
    id: 'kb_suitcase_march', name: 'Marcia a valigia', category: 'Core',
    a: P({ shAbdR: 7, elR: 0, shAbdL: 7, elL: 8, flatFeet: true }),
    b: P({ hipFlexL: 90, knL: 90, shAbdR: 7, elR: 0, shAbdL: 7, elL: 8 }),
    anchor: 'footR', prop: 'kettlebell-1', propHand: { side: 'R', out: 0.03 }, view: -30,
    primary: ['obliques', 'abs'], secondary: ['glutes', 'forearms', 'traps'],
    cue: 'Sale sempre il ginocchio opposto al peso. Movimento lento, senza inclinarti verso il peso. Se perdi l\'equilibrio sfiora il muro con la mano libera.',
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
