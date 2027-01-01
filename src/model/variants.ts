// Varianti degli esercizi: attrezzo, posizione/presa e lato. Un esercizio della libreria (posa A/B) + una scelta
// { equipment, variant, side } = definizione concreta che il palco sa mostrare.
//  - attrezzo: cambia braccia, presa, oggetto impugnato (e a volte se si lavora con un braccio solo)
//  - variante: cambia gambe/busto/appoggi (seduto, sumo, una gamba...) o la larghezza della presa
//  - lato: specchia TUTTA la definizione (pose, appoggi, mobili, camera) oppure isola un braccio

import {
  BENCH_H, CHAIR_H, EXERCISES, fallbackExercise, mirrorPose, P,
  type Anchor, type ExerciseDef,
} from './exercises';
import type { Pose, PoseKey } from './mannequin';

// ---------------------------------------------------------------- vocabolario

export type Equip = 'none' | 'dumbbells' | 'dumbbell' | 'kettlebells' | 'kettlebell' | 'barbell' | 'band' | 'medball';
export type Furn = 'bench' | 'box' | 'chair' | 'door' | 'wall';
export type Side = 'L' | 'R';
/** both = insieme; left/right = solo quel lato; alt = cambia a ogni ripetizione; alt_set = a ogni serie; each = tutta la serie per lato. */
export type SideMode = 'both' | 'left' | 'right' | 'alt' | 'alt_set' | 'each';

/** Suffisso mostrato e pronunciato (letto anche da tools/gen-voice.py). */
export const EQUIP_LABEL: Record<Equip, string> = {
  none: 'a corpo libero',
  dumbbells: 'con manubri',
  dumbbell: 'con un manubrio',
  kettlebells: 'con due kettlebell',
  kettlebell: 'con kettlebell',
  barbell: 'con bilanciere',
  band: 'con elastico',
  medball: 'con palla medica',
};

export const VARIANT_LABEL = {
  sumo: 'sumo',
  seated: 'da seduto',
  single_leg: 'a una gamba',
  reverse: 'indietro',
  forward: 'in avanti',
  conventional: 'da terra',
  wide: 'presa larga',
  close: 'presa stretta',
  diamond: 'a diamante',
  knees: 'sulle ginocchia',
  hammer: 'presa a martello',
  chin_up: 'presa supina',
  high: 'a braccia tese',
  half_kneeling: 'in ginocchio',
} as const;
export type VariantId = keyof typeof VARIANT_LABEL;

/** Dove la stessa variante vuol dire altro (esercizio__variante). */
export const VARIANT_LABEL_FOR: Record<string, string> = {
  kb_supported_row__wide: 'a gomito largo',
};
export const variantLabel = (id: string, v: VariantId) => VARIANT_LABEL_FOR[`${id}__${v}`] ?? VARIANT_LABEL[v];
/** Clip registrata della variante. */
export const variantClip = (id: string, v: VariantId) => `v:${`${id}__${v}` in VARIANT_LABEL_FOR ? `${id}__${v}` : v}`;

export const SIDE_LABEL: Record<Side, string> = { L: 'LATO SINISTRO', R: 'LATO DESTRO' };

const FURN_H: Record<Furn, number> = { bench: BENCH_H, chair: CHAIR_H, box: 0.5, door: 0, wall: 0 };
export const FURN_LABEL: Record<Furn, string> = { bench: 'panca', box: 'box', chair: 'sedia', door: 'telaio di una porta', wall: 'muro' };

// ---------------------------------------------------------------- modifiche

/** none = lavora solo con i due lati insieme; sided = nasce su un lato solo; arms = si può isolare un braccio. */
type SideKind = 'none' | 'sided' | 'arms';

interface Patch {
  /** Sostituisce le pose per intero. */
  pose?: { a: Pose; b: Pose };
  /** Sovrascrive solo le braccia (fisse, o calcolate dalla posa). */
  arms?: { a: Pose; b: Pose } | ((p: Pose) => Pose);
  set?: Partial<ExerciseDef>;
  kind?: SideKind;
  /** Un attrezzo per una mano sola: braccio destro, l'altro resta in questa posa. */
  one?: { rest: Pose };
}

interface VariantPatch extends Patch {
  /** Attrezzi compatibili (default: tutti). */
  with?: Equip[];
}

interface Options {
  /** Attrezzo della posa di base. */
  tool: Equip;
  kind?: SideKind;
  /** Lato con cui sono scritte le pose (kind 'sided'). */
  native?: Side;
  /** Modo usato se il CSV non lo dice (kind 'sided'). */
  mode?: SideMode;
  equip?: Partial<Record<Equip, Patch>>;
  variants?: Partial<Record<VariantId, VariantPatch>>;
  /** Se l'attrezzo chiesto non c'è qui, si usa questo esercizio. */
  family?: string;
  /** Mobili intercambiabili (il primo è quello di base). */
  furniture?: Furn[];
}

const lean = (p: Pose) => (p.rootX ?? 0) + (p.spine ?? 0) + (p.chest ?? 0);
/** Braccia che pendono in verticale lungo i fianchi, qualunque sia l'inclinazione del busto. */
const hang = (abd: number) => (p: Pose) => P({ shFlex: lean(p), shAbd: abd, el: 5, shRot: 0, shTwist: 0 });
/** Con la kettlebell (più lunga) in fondo a uno squat si piegano un po' i gomiti, se no tocca terra. */
const clear = (arms: (p: Pose) => Pose) => (p: Pose): Pose => {
  const q = arms(p);
  if ((p.knL ?? 0) < 78) return q;
  for (const s of ['L', 'R'] as const) { q[`el${s}`] = 56; q[`shFlex${s}`] = (q[`shFlex${s}`] ?? 0) - 21; }
  return q;
};
const goblet = () => P({ shFlex: 20, shAbd: -4, el: 142, shRot: 0, shTwist: 0 });
const REST_ARM = P({ shFlex: 0, shAbd: 10, el: 10, shTwist: 0, shRot: 0 });

const BACK_GRIP: ExerciseDef['grip'] = { frame: 'chest', a: [0.4, 0.27, -0.085], b: [0.4, 0.27, -0.085], pole: [0.35, -1, -0.45] };
const PELVIS_GRIP: ExerciseDef['grip'] = { frame: 'pelvis', a: [0.34, -0.04, 0.19], b: [0.34, -0.04, 0.19], pole: [1, 0.2, 0.25] };
const FOOT_BANDS: [string, string][] = [['soleL', 'gripL'], ['soleR', 'gripR']];
const NO_TOOL = { prop: undefined, grip: undefined, band: undefined };

/** Carichi per gli esercizi di gambe in piedi. */
const LEG_LOADS: Partial<Record<Equip, Patch>> = {
  dumbbells: { arms: hang(12), set: { ...NO_TOOL, prop: 'dumbbells-neutral' } },
  kettlebells: { arms: clear(hang(14)), set: { ...NO_TOOL, prop: 'kettlebells' } },
  dumbbell: { arms: goblet, set: { ...NO_TOOL, prop: 'dumbbell-goblet' } },
  kettlebell: { arms: goblet, set: { ...NO_TOOL, prop: 'kettlebell-goblet' } },
  medball: { arms: goblet, set: { ...NO_TOOL, prop: 'medball' } },
  barbell: { arms: () => P({ shAbd: 70, el: 120 }), set: { ...NO_TOOL, prop: 'barbell', grip: BACK_GRIP } },
};
const pick = (...k: Equip[]) => Object.fromEntries(k.map((e) => [e, LEG_LOADS[e]!])) as Partial<Record<Equip, Patch>>;

/** Le stesse braccia con un attrezzo diverso in ogni mano. */
const both = (prop: ExerciseDef['prop'], band?: [string, string][]): Patch => ({ set: { prop, grip: undefined, band } });
const one = (prop: 'dumbbell-1' | 'kettlebell-1', rest: Pose = REST_ARM, extra: Partial<ExerciseDef['propHand']> = {}): Patch =>
  ({ kind: 'sided', one: { rest }, set: { prop, grip: undefined, band: undefined, propHand: { side: 'R', ...extra } } });

/** Seduto sulla panca: gambe piegate, busto dritto, braccia invariate. */
const seated = (def: ExerciseDef): VariantPatch => {
  const legs = P({ rootX: 0, hipFlex: 86, kn: 86, hipAbd: 10, hipRot: 10, flatFeet: true });
  const sit = (p: Pose): Pose => ({ ...p, ...legs });
  return {
    pose: { a: sit(def.a), b: sit(def.b) },
    set: { support: { groups: ['pelvis'], y: BENCH_H }, furniture: { kind: 'bench', at: ['sacrum'], pose: 'a', dz: -0.3 } },
  };
};

/** Mezza posizione in ginocchio: ginocchio destro a terra, piede sinistro avanti. */
const KNEEL = { hipFlexL: 88, knL: 88, ankL: 0, hipFlexR: 0, knR: 100, ankR: 35 };

const E = EXERCISES;
const legsOf = (id: string) => ({ pose: { a: E[id].a, b: E[id].b } });

const flatL = (p: Parameters<typeof P>[0], ankR: number) => ({ ...P({ ...p, flatFeet: true }), ankR });

const OPT: Record<string, Options> = {
  // ------------------------------------------------------------ gambe
  squat: {
    tool: 'none',
    equip: { ...LEG_LOADS, band: { arms: () => P({ shFlex: 38, shAbd: 10, el: 142 }), set: { band: FOOT_BANDS } } },
    variants: { sumo: { ...legsOf('sumo_squat'), arms: () => P({ shFlex: 88, shAbd: 0, el: 5 }), set: { view: 20, primary: E.sumo_squat.primary, secondary: E.sumo_squat.secondary, cue: E.sumo_squat.cue } } },
  },
  sumo_squat: { tool: 'kettlebell', equip: { none: { arms: () => P({ shFlex: 88, shAbd: 0, el: 5 }), set: NO_TOOL }, ...pick('dumbbell', 'medball', 'barbell') }, family: 'squat' },
  goblet_squat: { tool: 'kettlebell', equip: pick('dumbbell', 'medball'), family: 'squat' },
  back_squat: { tool: 'barbell', family: 'squat', variants: { sumo: { pose: { a: { ...E.sumo_squat.a, shAbdL: 70, shAbdR: 70 }, b: { ...E.sumo_squat.b, shAbdL: 70, shAbdR: 70 } }, set: { view: 20 } } } },
  lunge: {
    tool: 'none', kind: 'sided', native: 'L', mode: 'each', equip: LEG_LOADS,
    variants: {
      reverse: { pose: { a: E.lunge.a, b: P({ rootX: 1, kn: 3, shAbd: 10, el: 10 }) }, set: { cue: 'Passo indietro lungo, il ginocchio posteriore sfiora il pavimento, torna spingendo con il piede davanti.' } },
      forward: { pose: { a: E.lunge.a, b: P({ rootX: 1, kn: 3, shAbd: 10, el: 10 }) }, set: { anchor: 'footR', cue: 'Passo in avanti lungo, scendi in verticale, respingi il pavimento per tornare in piedi.' } },
    },
  },
  step_up: { tool: 'none', kind: 'sided', native: 'L', mode: 'each', equip: pick('dumbbells', 'kettlebells', 'dumbbell', 'kettlebell', 'barbell') },
  bulgarian_squat: { tool: 'none', kind: 'sided', native: 'L', mode: 'each', equip: LEG_LOADS, furniture: ['bench', 'chair', 'box'] },
  deadlift: {
    tool: 'dumbbells',
    equip: {
      none: { set: NO_TOOL },
      barbell: { arms: (p) => P({ shFlex: lean(p) + 9, shAbd: 9, el: 2 }), set: { ...NO_TOOL, prop: 'barbell' } },
      kettlebell: { arms: clear((p) => P({ shFlex: lean(p) + 9, shAbd: -13, el: 4 })), set: { ...NO_TOOL, prop: 'kettlebell' } },
      kettlebells: { arms: clear(hang(14)), set: { ...NO_TOOL, prop: 'kettlebells' } },
      band: { set: { ...NO_TOOL, band: FOOT_BANDS } },
    },
    variants: {
      conventional: {
        pose: { a: P({ rootX: 56, spine: 4, hipFlex: 104, kn: 74, shFlex: 64, shAbd: 9, el: 2, neck: -20, flatFeet: true }), b: E.deadlift.b },
        set: { primary: ['glutes', 'hamstrings', 'quads'], secondary: ['lower_back', 'forearms', 'traps'], cue: 'Parti da terra: petto alto, spingi il pavimento con i piedi, il peso resta vicino alle tibie.' },
      },
      sumo: {
        pose: { a: P({ rootX: 44, spine: 3, hipFlex: 98, kn: 82, hipAbd: 36, hipRot: 36, shFlex: 48, shAbd: 0, el: 2, neck: -16, flatFeet: true }), b: P({ hipAbd: 24, hipRot: 34, shFlex: 6, shAbd: 0, el: 4, flatFeet: true }) },
        set: { view: 30, primary: ['glutes', 'adductors', 'quads'], secondary: ['hamstrings', 'lower_back', 'forearms'], cue: 'Piedi larghi, mani dentro le gambe, busto più dritto, spingi le ginocchia in fuori.' },
      },
      single_leg: {
        kind: 'sided',
        pose: {
          a: flatL({ rootX: 72, spine: 4, hipFlexL: 82, knL: 18, hipFlexR: 0, knR: 12, shFlex: 76, el: 4, neck: -20 }, 20),
          b: flatL({ hipFlexL: 4, knL: 8, hipFlexR: 4, knR: 40, shFlex: 4, el: 4 }, 20),
        },
        set: { anchor: 'footL', cue: 'Bacino parallelo al pavimento, la gamba libera sale in linea con il busto, ginocchio d\'appoggio morbido.' },
      },
    },
  },
  glute_bridge: {
    tool: 'none',
    equip: {
      barbell: { set: { prop: 'barbell', grip: PELVIS_GRIP } },
      band: { set: { band: [['kneeL', 'kneeR']] } },
    },
    variants: {
      single_leg: {
        kind: 'sided',
        pose: { a: flatL({ ...E.glute_bridge.a, hipFlexR: 40, knR: 12 }, 0), b: flatL({ ...E.glute_bridge.b, hipFlexR: 2, knR: 4 }, 0) },
        set: { contacts: [['chest', 'head'], ['footL']] }, with: ['none', 'barbell'],
      },
    },
  },
  hip_thrust: {
    tool: 'barbell',
    equip: { none: { set: NO_TOOL }, band: { set: { ...NO_TOOL, band: [['kneeL', 'kneeR']] } } },
    variants: {
      single_leg: {
        kind: 'sided',
        pose: { a: flatL({ ...E.hip_thrust.a, hipFlexR: 70, knR: 12 }, 0), b: flatL({ ...E.hip_thrust.b, hipFlexR: 2, knR: 4 }, 0) },
        set: { contacts: [['chest'], ['footL']] }, with: ['none', 'barbell'],
      },
    },
  },
  calf_raise: {
    tool: 'none', equip: pick('dumbbells', 'kettlebells', 'barbell'),
    variants: { single_leg: { kind: 'sided', pose: { a: { ...E.calf_raise.a, knR: 75, ankR: 20 }, b: { ...E.calf_raise.b, knR: 75, ankR: 20 } }, set: { anchor: 'toeL' } } },
  },
  kb_swing: { tool: 'kettlebell' },

  // ------------------------------------------------------------ spinta
  pushup: {
    tool: 'none',
    variants: {
      wide: { arms: { a: P({ shAbd: 34 }), b: P({ shAbd: 34 }) }, set: { cue: 'Mani oltre la larghezza delle spalle, più petto: scendi con il corpo in linea.' } },
      diamond: { arms: { a: P({ shAbd: -13 }), b: P({ shAbd: -13 }) }, set: { plantHands: [0.35, -0.9, -0.5], primary: ['triceps', 'chest'], secondary: ['front_delts', 'abs'], cue: 'Mani unite sotto il petto, gomiti vicini al busto.' } },
      knees: { ...legsOf('knee_pushup'), set: { anchor: 'knees', mat: true, cue: E.knee_pushup.cue } },
    },
  },
  incline_pushup: {
    tool: 'none', furniture: ['bench', 'chair', 'box'],
    variants: { diamond: { arms: { a: P({ shAbd: -13 }), b: P({ shAbd: -13 }) }, set: { plantHands: [0.35, -0.9, -0.5], primary: ['triceps', 'chest'] } } },
  },
  bench_dip: { tool: 'none', furniture: ['bench', 'chair', 'box'] },
  shoulder_press: {
    tool: 'dumbbells', kind: 'arms',
    equip: {
      dumbbell: one('dumbbell-1'),
      kettlebell: one('kettlebell-1', REST_ARM, { out: 0.06 }),
      kettlebells: both('kettlebells'),
      band: both(undefined, FOOT_BANDS),
      barbell: { kind: 'none', set: { prop: 'barbell', grip: { frame: 'chest', a: [0.27, 0.25, 0.15], b: [0.27, 0.8, 0.02], pole: [0.5, -1, 0.15] } } },
    },
    variants: {
      seated: seated(E.shoulder_press),
      half_kneeling: {
        with: ['kettlebell', 'dumbbell'],
        pose: {
          a: P({ ...KNEEL, shFlexR: 25, shAbdR: 6, elR: 140, shFlexL: 0, shAbdL: 8, elL: 8 }),
          b: P({ ...KNEEL, shFlexR: 170, shAbdR: 4, elR: 5, shFlexL: 0, shAbdL: 8, elL: 8 }),
        },
        set: {
          anchor: 'footL', contacts: [['footL'], ['kneeR', 'footR']], mat: true, view: 40,
          primary: ['front_delts', 'side_delts'], secondary: ['triceps', 'abs', 'obliques', 'glutes'],
          cue: 'Stringi il gluteo della gamba a terra e tieni le costole chiuse: se la lombare si inarca, fermati più in basso.',
        },
      },
    },
  },
  triceps_ext: {
    tool: 'dumbbells', kind: 'arms',
    equip: {
      dumbbell: { kind: 'none', set: { prop: 'dumbbell-goblet', grip: { frame: 'chest', a: [0.045, 0.5, -0.2], b: [0.045, 0.82, 0.03], pole: [0.35, 1, 0.5] } } },
      kettlebell: { kind: 'none', set: { prop: 'kettlebell-goblet', grip: { frame: 'chest', a: [0.05, 0.52, -0.22], b: [0.05, 0.82, 0.03], pole: [0.35, 1, 0.5] } } },
      barbell: { kind: 'none', set: { prop: 'barbell', grip: { frame: 'chest', a: [0.15, 0.48, -0.2], b: [0.15, 0.81, 0.03], pole: [0.25, 1, 0.5] } } },
    },
    variants: { seated: seated(E.triceps_ext) },
  },
  bench_press: {
    tool: 'barbell',
    equip: {
      dumbbells: { ...both('dumbbells'), set: { prop: 'dumbbells', grip: { frame: 'chest', a: [0.33, 0.15, 0.17], b: [0.2, 0.19, 0.62], pole: [1, 0.05, -0.45] } }, kind: 'arms' },
      kettlebells: { set: { prop: 'kettlebells', grip: { frame: 'chest', a: [0.33, 0.15, 0.2], b: [0.2, 0.19, 0.62], pole: [1, 0.05, -0.45] } }, kind: 'arms' },
    },
    variants: {
      close: { with: ['barbell'], set: { grip: { frame: 'chest', a: [0.19, 0.11, 0.2], b: [0.19, 0.17, 0.62], pole: [0.6, -0.5, -0.45] }, primary: ['triceps', 'chest'], secondary: ['front_delts'], cue: 'Mani alla larghezza delle spalle, gomiti vicini al busto.' } },
      wide: { with: ['barbell'], set: { grip: { frame: 'chest', a: [0.42, 0.17, 0.2], b: [0.42, 0.2, 0.57], pole: [1, 0.05, -0.45] } } },
    },
  },
  kb_floor_press: {
    tool: 'kettlebell', kind: 'sided', native: 'R', mode: 'each',
    equip: {
      dumbbell: { set: { prop: 'dumbbell-1', propHand: { side: 'R' } } },
      dumbbells: { kind: 'arms', arms: { a: P({ shAbd: 45, el: 90 }), b: P({ shFlex: 90, shAbd: 6, el: 6 }) }, set: { prop: 'dumbbells', propHand: undefined, view: 55 } },
      kettlebells: { kind: 'arms', arms: { a: P({ shAbd: 45, el: 90 }), b: P({ shFlex: 90, shAbd: 6, el: 6 }) }, set: { prop: 'kettlebells', propHand: undefined, view: 55 } },
    },
  },

  // ------------------------------------------------------------ tirata
  pullup: {
    tool: 'none',
    variants: {
      wide: { set: { hang: { bar: 2.25, pole: [1, -0.25, 0.1], half: 0.42 } } },
      close: { set: { hang: { bar: 2.25, pole: [0.6, -0.5, 0.6], half: 0.13 } } },
      chin_up: { set: { hang: { bar: 2.25, pole: [0.25, -0.6, 1], half: 0.2 }, primary: ['lats', 'biceps'], secondary: ['forearms', 'abs'], cue: 'Palmi verso di te, gomiti davanti al busto, mento sopra la sbarra.' } },
    },
  },
  bent_row: {
    tool: 'dumbbells', kind: 'arms',
    equip: {
      dumbbell: one('dumbbell-1', P({ shFlex: 60, shAbd: 6, el: 5 }), { neutral: true }),
      kettlebell: one('kettlebell-1', P({ shFlex: 60, shAbd: 6, el: 5 })),
      kettlebells: both('kettlebells'),
      band: both(undefined, FOOT_BANDS),
      barbell: { kind: 'none', arms: { a: P({ shFlex: 64, shAbd: 10, el: 3 }), b: P({ shFlex: 6, shAbd: 16, el: 78 }) }, set: { prop: 'barbell' } },
    },
  },
  kb_supported_row: {
    tool: 'kettlebell', kind: 'sided', native: 'R', mode: 'each', furniture: ['chair', 'bench'],
    equip: { dumbbell: { set: { prop: 'dumbbell-1', propHand: { side: 'R', neutral: true } } } },
    variants: {
      wide: {
        // gomito in fuori: braccio nel piano della schiena, avambraccio a piombo, palmo verso i piedi
        arms: {
          a: P({ shFlexL: E.kb_supported_row.a.shFlexL, shAbdL: 4, elL: 8, shFlexR: 62, shAbdR: 6, elR: 0, wrTwistR: 90 }),
          b: P({ shFlexL: E.kb_supported_row.a.shFlexL, shAbdL: 4, elL: 8, shFlexR: 0, shAbdR: 70, shTwistR: -24, elR: 82, wrTwistR: 90 }),
        },
        set: {
          palmsBack: true, primary: ['rear_delts', 'traps'], secondary: ['lats', 'biceps'], view: -35,
          cue: 'Porta il gomito in fuori e non verso il fianco. Busto fermo e spalla lontana dall\'orecchio. Se il peso è troppo riduci le ripetizioni.',
        },
      },
    },
  },
  reverse_fly: { tool: 'dumbbells', kind: 'arms', equip: { none: { set: NO_TOOL } } },
  band_pull_apart: { tool: 'band' },
  band_row: { tool: 'band', kind: 'arms' },

  // ------------------------------------------------------------ braccia e spalle
  curl: {
    tool: 'dumbbells', kind: 'arms',
    equip: {
      dumbbell: one('dumbbell-1'),
      kettlebell: one('kettlebell-1'),
      kettlebells: both('kettlebells'),
      band: both(undefined, FOOT_BANDS),
      barbell: { kind: 'none', arms: { a: P({ shFlex: 14, shAbd: 4, el: 8 }), b: E.barbell_curl.b }, set: { prop: 'barbell' } },
    },
    variants: {
      hammer: { with: ['dumbbells', 'dumbbell'], set: { neutral: true, primary: ['biceps', 'forearms'], secondary: ['front_delts'], cue: 'Palmi uno verso l\'altro per tutta la corsa, gomiti fermi.' } },
      seated: seated(E.curl),
    },
  },
  barbell_curl: { tool: 'barbell', family: 'curl' },
  band_curl: { tool: 'band', kind: 'arms', family: 'curl' },
  lateral_raise: {
    tool: 'dumbbells', kind: 'arms',
    equip: { dumbbell: one('dumbbell-1', REST_ARM, { neutral: true }), kettlebells: both('kettlebells'), band: both(undefined, FOOT_BANDS), none: { set: NO_TOOL } },
    variants: { seated: seated(E.lateral_raise) },
  },
  front_raise: {
    tool: 'dumbbells', kind: 'arms',
    equip: { dumbbell: one('dumbbell-1'), band: both(undefined, FOOT_BANDS), barbell: { kind: 'none', arms: { a: P({ shFlex: 14, shAbd: 4, el: 6 }), b: P({ shFlex: 92, shAbd: 4, el: 6 }) }, set: { prop: 'barbell' } }, none: { set: NO_TOOL } },
    variants: { seated: seated(E.front_raise) },
  },

  // ------------------------------------------------------------ core e cardio
  plank: { tool: 'none', variants: { high: { pose: { a: E.pushup.b, b: E.pushup.b }, set: { contacts: undefined, plantHands: E.pushup.plantHands, mat: false, cue: 'Mani sotto le spalle, braccia tese, bacino in linea.' } } } },
  kb_suitcase_hold: {
    tool: 'kettlebell', kind: 'sided', native: 'R', mode: 'each',
    equip: { dumbbell: { set: { prop: 'dumbbell-1', propHand: { side: 'R', neutral: true } } } },
  },
  kb_suitcase_march: {
    tool: 'kettlebell', kind: 'sided', native: 'R', mode: 'each',
    equip: { dumbbell: { set: { prop: 'dumbbell-1', propHand: { side: 'R', neutral: true } } } },
  },
  side_plank: { tool: 'none', kind: 'sided', native: 'R', mode: 'each' },
  dead_bug: { tool: 'none', kind: 'sided', native: 'L', mode: 'alt' },
  bird_dog: { tool: 'none', kind: 'sided', native: 'L', mode: 'alt' },
  mountain_climber: { tool: 'none', kind: 'sided', native: 'L', mode: 'alt' },
  medball_slam: { tool: 'medball' },
};
const optOf = (id: string): Options => OPT[id] ?? { tool: 'none' };

// ---------------------------------------------------------------- lettura dal CSV

const clean = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, '_');

const EQUIP_ALIAS: Record<string, Equip | Furn | 'ok'> = {
  none: 'none', bodyweight: 'none', body: 'none', corpo_libero: 'none', nessuno: 'none', a_corpo_libero: 'none', no: 'none',
  dumbbells: 'dumbbells', manubri: 'dumbbells', db: 'dumbbells', dumbell: 'dumbbell', dumbells: 'dumbbells',
  dumbbell: 'dumbbell', manubrio: 'dumbbell', '1_dumbbell': 'dumbbell', '2_dumbbells': 'dumbbells',
  kettlebells: 'kettlebells', '2_kettlebells': 'kettlebells', '2_kettlebell': 'kettlebells', kettlebell: 'kettlebell', kb: 'kettlebell', ghiria: 'kettlebell',
  barbell: 'barbell', bilanciere: 'barbell', band: 'band', bands: 'band', resistance_band: 'band', elastico: 'band', banda: 'band', banda_elastica: 'band', elastici: 'band',
  medball: 'medball', medicine_ball: 'medball', med_ball: 'medball', palla: 'medball', palla_medica: 'medball',
  bench: 'bench', panca: 'bench', box: 'box', chair: 'chair', sedia: 'chair',
  door: 'door', doorway: 'door', door_frame: 'door', telaio: 'door', porta: 'door', wall: 'wall', muro: 'wall', parete: 'wall',
  mat: 'ok', tappetino: 'ok', bar: 'ok', sbarra: 'ok', pullup_bar: 'ok',
};

/** "dumbbells+chair" → attrezzo e mobile. null = parola sconosciuta. */
export function parseEquipment(src: string): { equip?: Equip; furn?: Furn; unknown: string[] } {
  const out: { equip?: Equip; furn?: Furn; unknown: string[] } = { unknown: [] };
  for (const raw of src.split(/[+;|/]/)) {
    const k = clean(raw);
    if (!k) continue;
    const v = EQUIP_ALIAS[k];
    if (!v) out.unknown.push(raw.trim());
    else if (v in FURN_LABEL) out.furn = v as Furn;
    else if (v !== 'ok' && (!out.equip || out.equip === 'none')) out.equip = v as Equip;
  }
  return out;
}

const VARIANT_ALIAS: Record<string, VariantId | ''> = {
  standard: '', base: '', normal: '', normale: '', default: '',
  seduto: 'seated', da_seduto: 'seated', sitting: 'seated', una_gamba: 'single_leg', monopodalico: 'single_leg', unilateral: 'single_leg', one_leg: 'single_leg',
  indietro: 'reverse', backward: 'reverse', avanti: 'forward', in_avanti: 'forward', da_terra: 'conventional',
  larga: 'wide', wide_grip: 'wide', presa_larga: 'wide', stretta: 'close', narrow: 'close', close_grip: 'close', presa_stretta: 'close',
  diamante: 'diamond', ginocchia: 'knees', knee: 'knees', martello: 'hammer', neutral: 'hammer', chinup: 'chin_up', supinated: 'chin_up', supina: 'chin_up',
  in_ginocchio: 'half_kneeling', mezzo_ginocchio: 'half_kneeling', half_kneel: 'half_kneeling', gomito_largo: 'wide', braccia_tese: 'high', high_plank: 'high',
};
export function parseVariant(src: string): VariantId | '' | null {
  const k = clean(src);
  if (k in VARIANT_LABEL) return k as VariantId;
  return VARIANT_ALIAS[k] ?? null;
}

const SIDE_ALIAS: Record<string, SideMode> = {
  both: 'both', entrambi: 'both', insieme: 'both', bilateral: 'both',
  left: 'left', l: 'left', sx: 'left', sinistra: 'left', sinistro: 'left',
  right: 'right', r: 'right', dx: 'right', destra: 'right', destro: 'right',
  alt: 'alt', alternate: 'alt', alternato: 'alt', alternati: 'alt', alternating: 'alt', alt_rep: 'alt',
  alt_set: 'alt_set', alterna_serie: 'alt_set',
  each: 'each', per_side: 'each', per_lato: 'each', each_side: 'each', 'dx+sx': 'each', 'left+right': 'each',
};
export const parseSide = (src: string): SideMode | null => SIDE_ALIAS[clean(src)] ?? null;

// ---------------------------------------------------------------- cosa è disponibile

export interface Choice { equip?: Equip; furn?: Furn; variant?: VariantId | '' }

export const toolOf = (id: string): Equip => optOf(id).tool;
export function equipOptions(id: string): Equip[] {
  const o = optOf(id);
  return [...new Set([o.tool, ...Object.keys(o.equip ?? {})])] as Equip[];
}
export const variantTools = (id: string, v: VariantId) => optOf(id).variants?.[v]?.with;
export const variantOptions = (id: string) => Object.keys(optOf(id).variants ?? {}) as VariantId[];
export const furnOptions = (id: string): Furn[] => optOf(id).furniture ?? [];

const NEAR: Partial<Record<Equip, Equip>> = { dumbbell: 'dumbbells', dumbbells: 'dumbbell', kettlebell: 'kettlebells', kettlebells: 'kettlebell' };

/** Porta una scelta a qualcosa che il modello sa mostrare, spiegando cosa è cambiato. */
export function fit(id: string, c: Choice): { id: string; equip: Equip; furn?: Furn; variant: VariantId | ''; notes: string[] } {
  const notes: string[] = [];
  let equip = c.equip ?? toolOf(id);
  // attrezzo non indicato: se la variante non esiste con quello di base, il primo che va bene
  const only = !c.equip && c.variant ? optOf(id).variants?.[c.variant]?.with : undefined;
  if (only && !only.includes(equip)) equip = only[0];
  if (!EXERCISES[id]) return { id, equip: 'none', variant: '', notes };
  if (!equipOptions(id).includes(equip)) {
    const fam = optOf(id).family;
    if (fam && equipOptions(fam).includes(equip)) id = fam;
    else {
      const near = NEAR[equip];
      const use = near && equipOptions(id).includes(near) ? near : toolOf(id);
      notes.push(`${id} non è disponibile ${EQUIP_LABEL[equip]}: mostro ${EQUIP_LABEL[use]} (possibili: ${equipOptions(id).join(', ')})`);
      equip = use;
    }
  }
  let variant = c.variant ?? '';
  if (variant) {
    const v = optOf(id).variants?.[variant];
    const list = variantOptions(id).join(', ') || 'nessuna';
    if (!v) { notes.push(`${id} non ha la variante "${variant}" (possibili: ${list})`); variant = ''; }
    else if (v.with && !v.with.includes(equip)) { notes.push(`${id}: la variante "${variant}" non esiste ${EQUIP_LABEL[equip]} (possibili: ${v.with.join(', ')})`); variant = ''; }
  }
  let furn = c.furn;
  const own = EXERCISES[id].furniture?.kind;
  if (furn && !furnOptions(id).includes(furn)) {
    // "bench" su un esercizio che la panca ce l'ha già (o seduto) è solo una conferma
    if (furn !== own && !(variant === 'seated' && furn === 'bench'))
      notes.push(`${id} non prevede ${FURN_LABEL[furn]}: ignorata${furnOptions(id).length ? ` (possibili: ${furnOptions(id).join(', ')})` : ''}`);
    furn = undefined;
  }
  return { id, equip, furn, variant, notes };
}

function kindOf(id: string, equip: Equip, variant: VariantId | ''): SideKind {
  const o = optOf(id);
  const v = variant ? o.variants?.[variant]?.kind : undefined;
  return v ?? o.equip?.[equip]?.kind ?? o.kind ?? 'none';
}

/** Modi di lavorare i lati ammessi; il primo è quello usato se il CSV non dice niente. */
export function sideModes(id: string, c: Choice = {}): SideMode[] {
  if (!EXERCISES[id]) return ['both', 'left', 'right', 'alt', 'alt_set', 'each'];
  const f = fit(id, c);
  const k = kindOf(f.id, f.equip, f.variant);
  if (k === 'none') return ['both'];
  if (k === 'arms') return ['both', 'alt', 'alt_set', 'each', 'left', 'right'];
  const all: SideMode[] = ['each', 'alt', 'alt_set', 'left', 'right'];
  const d = optOf(f.id).mode ?? 'each';
  return [d, ...all.filter((m) => m !== d)];
}

// ---------------------------------------------------------------- costruzione

const flip = (n: string) => (n.endsWith('L') ? n.slice(0, -1) + 'R' : n.endsWith('R') ? n.slice(0, -1) + 'L' : n);
const other = (s: Side): Side => (s === 'L' ? 'R' : 'L');

/** Specchia l'intera definizione: pose, appoggi, mobili, attrezzo e inquadratura. */
export function mirrorDef(d: ExerciseDef): ExerciseDef {
  return {
    ...d,
    a: mirrorPose(d.a), b: mirrorPose(d.b),
    anchor: flip(d.anchor) as Anchor,
    contacts: d.contacts && [d.contacts[0].map(flip), d.contacts[1].map(flip)],
    support: d.support && { ...d.support, groups: d.support.groups.map(flip) },
    furniture: d.furniture && { ...d.furniture, at: d.furniture.at.map(flip), dx: d.furniture.dx === undefined ? undefined : -d.furniture.dx },
    plantSide: d.plantSide && other(d.plantSide),
    propHand: d.propHand && { ...d.propHand, side: other(d.propHand.side) },
    grip: d.grip && { ...d.grip, still: d.grip.still && other(d.grip.still) },
    band: d.band?.map(([a, b]) => [flip(a), flip(b)] as [string, string]),
    view: d.view === undefined ? undefined : -d.view,
  };
}

const ARM_KEYS = ['shFlex', 'shAbd', 'shRot', 'shTwist', 'el'];
const armOf = (p: Pose, s: Side): Pose => Object.fromEntries(ARM_KEYS.map((k) => [k + s, p[(k + s) as PoseKey] ?? 0])) as Pose;

function apply(d: ExerciseDef, p: Patch | undefined): ExerciseDef {
  if (!p) return d;
  const out = { ...d, ...p.set };
  if (p.pose) { out.a = p.pose.a; out.b = p.pose.b; }
  if (p.arms) {
    out.a = { ...out.a, ...(typeof p.arms === 'function' ? p.arms(out.a) : p.arms.a) };
    out.b = { ...out.b, ...(typeof p.arms === 'function' ? p.arms(out.b) : p.arms.b) };
  }
  if (p.one) {
    const rest = armOf(p.one.rest, 'L');
    out.a = { ...out.a, ...rest };
    out.b = { ...out.b, ...rest };
  }
  return out;
}

export interface ResolvedDef extends ExerciseDef {
  /** Identifica la combinazione concreta (id + attrezzo + variante + lato). */
  key: string;
  equip: Equip;
  variant: VariantId | '';
  side?: Side;
}

const cache = new Map<string, ResolvedDef>();

export function resolveDef(id0: string, name: string, c: Choice = {}, side?: Side): ResolvedDef {
  const f = fit(id0, c);
  const kind = EXERCISES[f.id] ? kindOf(f.id, f.equip, f.variant) : 'none';
  if (kind === 'none') side = undefined;
  const key = [f.id, f.equip, f.furn ?? '', f.variant, side ?? ''].join('#');
  const hit = cache.get(key);
  if (hit) return hit;
  if (!EXERCISES[f.id]) return { ...fallbackExercise(id0, name), key, equip: 'none', variant: '' };

  const o = optOf(f.id);
  let d: ExerciseDef = EXERCISES[f.id];
  const v = f.variant ? o.variants![f.variant] : undefined;
  // la posizione (gambe, busto) prima, poi le braccia dell'attrezzo; le finezze della variante vincono
  d = apply(d, v);
  if (f.equip !== o.tool) d = apply(d, o.equip?.[f.equip]);
  if (v?.set?.cue) d = { ...d, cue: v.set.cue };
  if (v?.set?.neutral && d.prop === 'dumbbells') d = { ...d, prop: 'dumbbells-neutral' };
  if (v?.set?.palmsBack && d.propHand) d = { ...d, propHand: { ...d.propHand, neutral: false } };
  if (v?.set?.neutral && d.propHand) d = { ...d, propHand: { ...d.propHand, neutral: true } };

  if (f.furn && d.furniture && f.furn !== d.furniture.kind) {
    const h = FURN_H[f.furn], old = FURN_H[d.furniture.kind];
    const behind = f.id !== 'incline_pushup' && f.id !== 'kb_supported_row';
    const swap = (y: number) => (y === old ? h : y);
    d = {
      ...d,
      furniture: { ...d.furniture, kind: f.furn, across: f.furn === 'bench' && d.furniture.across, turn: f.furn === 'chair' && behind },
      contactY: d.contactY && [swap(d.contactY[0]), swap(d.contactY[1])],
      handsY: d.handsY === undefined ? undefined : swap(d.handsY),
    };
  }

  if (kind !== 'none') d = { ...d, centerX: d.contactAxis !== 'z' };
  // il braccio che lavora sta dalla parte della camera
  if ((kind === 'arms' || o.equip?.[f.equip]?.one) && side && d.view) d = { ...d, view: side === 'R' ? -Math.abs(d.view) : Math.abs(d.view) };
  if (kind === 'arms' && side) {
    // lavora un braccio solo: l'altro resta nella posizione di partenza
    const still = other(side);
    d = { ...d, b: { ...d.b, ...armOf(d.a, still) }, grip: d.grip && { ...d.grip, still } };
  } else if (kind === 'sided') {
    const native = o.equip?.[f.equip]?.one ? 'R' : o.native ?? 'L';
    side = side ?? native;
    if (side !== native) d = { ...mirrorDef(d), ...(o.equip?.[f.equip]?.one && { view: d.view }) };
  }
  const res: ResolvedDef = { ...d, key, equip: f.equip, variant: f.variant, side };
  cache.set(key, res);
  return res;
}

/** Nome completo: il suffisso dell'attrezzo c'è solo quando l'esercizio ne ammette più di uno. */
export function displayName(id: string, c: Choice = {}): string {
  const f = fit(id, c);
  const def = EXERCISES[f.id];
  if (!def) return id;
  const parts = [def.name];
  if (f.variant) parts.push(variantLabel(f.id, f.variant));
  if (equipOptions(f.id).length > 1 && !(f.equip === 'none' && toolOf(f.id) === 'none')) parts.push(EQUIP_LABEL[f.equip]);
  return parts.join(' ');
}
