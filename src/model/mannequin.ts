// Manichino 3D procedurale: scheletro di Object3D + segmenti a capsula + "muscoli" evidenziabili.
// Convenzioni: Y in alto, il manichino guarda verso +Z, il suo lato sinistro è +X.

import * as THREE from 'three';
import { LIMBS, loft, torsoLine, torsoRegion, torsoShape, type LoftSpec, type Painted } from './body';

export type PoseKey =
  | 'rootX' | 'rootY' | 'rootZ' | 'spine' | 'chest' | 'neck'
  | 'shFlexL' | 'shFlexR' | 'shAbdL' | 'shAbdR' | 'shRotL' | 'shRotR'
  | 'elL' | 'elR'
  | 'hipFlexL' | 'hipFlexR' | 'hipAbdL' | 'hipAbdR' | 'hipRotL' | 'hipRotR'
  | 'knL' | 'knR' | 'ankL' | 'ankR'
  | 'shTwistL' | 'shTwistR' | 'liftY'
  | 'side' // busto piegato di lato (+ = verso destra)
  | 'wrTwistL' | 'wrTwistR' | 'wrExtL' | 'wrExtR'; // polso: rotazione del palmo (+ = verso l'esterno a braccio alzato), estensione

export type Pose = Partial<Record<PoseKey, number>>;
/** Attrezzo impugnato: i manubri sono attaccati agli avambracci, gli altri li posiziona lo Stage tra le mani. */
export type Prop = 'none' | 'dumbbells' | 'dumbbells-neutral' | 'kettlebell' | 'kettlebell-goblet' | 'kettlebell-1' | 'kettlebells' | 'dumbbell-1' | 'dumbbell-goblet' | 'barbell' | 'medball';
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export const MUSCLES = {
  chest: 'Pettorali',
  front_delts: 'Deltoidi anteriori',
  side_delts: 'Deltoidi laterali',
  rear_delts: 'Deltoidi posteriori',
  traps: 'Trapezi',
  lats: 'Dorsali',
  biceps: 'Bicipiti',
  triceps: 'Tricipiti',
  forearms: 'Avambracci',
  abs: 'Addominali',
  obliques: 'Obliqui',
  lower_back: 'Lombari',
  glutes: 'Glutei',
  quads: 'Quadricipiti',
  hamstrings: 'Femorali',
  adductors: 'Adduttori',
  calves: 'Polpacci',
} as const;
export type MuscleId = keyof typeof MUSCLES;

/** Alias comodi per i CSV generati a mano o da un LLM. */
const MUSCLE_ALIASES: Record<string, MuscleId> = {
  pecs: 'chest', pectorals: 'chest', pettorali: 'chest', petto: 'chest',
  shoulders: 'front_delts', delts: 'side_delts', deltoids: 'side_delts', spalle: 'front_delts',
  back: 'lats', dorsali: 'lats', upper_back: 'traps', trapezi: 'traps',
  bicipiti: 'biceps', tricipiti: 'triceps', avambracci: 'forearms',
  core: 'abs', addominali: 'abs', obliqui: 'obliques', lombari: 'lower_back', erectors: 'lower_back',
  glutei: 'glutes', quadricipiti: 'quads', quadriceps: 'quads', femorali: 'hamstrings', polpacci: 'calves', adduttori: 'adductors',
};

/** Regione dipinta -> muscolo evidenziabile. */
function regionMuscle(r: string | null): MuscleId | null {
  if (!r || r.startsWith('x_')) return null;
  if (r === 'forearms_ext') return 'forearms';
  return r as MuscleId;
}

export function normalizeMuscle(m: string): MuscleId | null {
  const k = m.trim().toLowerCase().replace(/\s+/g, '_');
  if (k in MUSCLES) return k as MuscleId;
  return MUSCLE_ALIASES[k] ?? null;
}

// --- palette (Sweetie 16)
export const PAL = {
  body: 0x94b0c2,
  bodyDark: 0x566c86,
  muscleIdle: 0x86a0b6,
  primary: 0xef7d57,
  primaryHot: 0xb13e53,
  secondary: 0xffcd75,
  outline: 0x1a1c2c,
  prop: 0x333c57,
};

/** Densità della geometria (più alta = silhouette più morbide). */
export const DETAIL = { capSeg: 6, radial: 14, sphereW: 18, sphereH: 14 };

function toonGradient() {
  const data = new Uint8Array([90, 170, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}
const GRAD = toonGradient();

export function toon(color: number) {
  return new THREE.MeshToonMaterial({ color, gradientMap: GRAD });
}

const outlineMat = new THREE.MeshBasicMaterial({ color: PAL.outline, side: THREE.BackSide });

/** Mesh con contorno "inverted hull" per l'effetto pixel-art. */
function outlined(geo: THREE.BufferGeometry, mat: THREE.Material, outline = 0.012) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  g.add(m);
  if (outline > 0) {
    const o = new THREE.Mesh(geo, outlineMat);
    // ingrandimento assoluto (non percentuale) per spessore uniforme
    geo.computeBoundingBox();
    const s = new THREE.Vector3();
    geo.boundingBox!.getSize(s);
    o.scale.set(1 + (2 * outline) / s.x, 1 + (2 * outline) / s.y, 1 + (2 * outline) / s.z);
    g.add(o);
  }
  return g;
}

/** Segmento capsula che va dall'origine del joint verso -Y per `len`. */
function limb(len: number, r: number, mat: THREE.Material, r2 = r) {
  const geo = new THREE.CapsuleGeometry((r + r2) / 2, Math.max(0.001, len - (r + r2) / 2 * 2 + 0.02), DETAIL.capSeg, DETAIL.radial);
  if (r2 !== r) {
    // rastremazione: scala i vertici in funzione dell'altezza
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const avg = (r + r2) / 2;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = THREE.MathUtils.clamp(0.5 - y / len, 0, 1); // 0 in alto, 1 in basso
      const f = THREE.MathUtils.lerp(r, r2, k) / avg;
      pos.setX(i, pos.getX(i) * f);
      pos.setZ(i, pos.getZ(i) * f);
    }
    geo.computeVertexNormals();
  }
  geo.translate(0, -len / 2, 0);
  return outlined(geo, mat);
}

function blob(sx: number, sy: number, sz: number, mat: THREE.Material, outline = Math.min(sx, sy, sz) >= 0.03 ? 0.008 : 0) {
  const geo = new THREE.SphereGeometry(1, DETAIL.sphereW, DETAIL.sphereH);
  geo.scale(sx, sy, sz);
  return outlined(geo, mat, outline);
}

const DIM = {
  pelvisW: 0.1, thigh: 0.44, shin: 0.43, footLen: 0.22,
  spine: 0.2, chest: 0.28, shoulderW: 0.19, upperArm: 0.3, forearm: 0.27, hand: 0.09, neck: 0.09, head: 0.11,
};

export class Mannequin {
  readonly root = new THREE.Group(); // contenitore spostato per il grounding
  readonly pelvis = new THREE.Group();
  private j: Record<string, THREE.Object3D> = {};
  private paintedParts: Painted[] = [];
  private skinMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRAD });
  private paintKey = '';
  private gold = false;
  rainbow = false;
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private bodyMat = toon(PAL.body);
  private darkMat = toon(PAL.bodyDark);
  private propsGroup: Record<string, THREE.Object3D> = {};
  /** Punti di contatto usati per il grounding/ancoraggio. */
  private probes: Record<string, THREE.Object3D> = {};
  /** Punti campione della superficie, per gruppo (usati per l'appoggio a terra). */
  private surface: { group: string; parent: THREE.Object3D; local: THREE.Vector3 }[] = [];

  constructor() {
    this.root.add(this.pelvis);
    this.build();
  }

  private joint(name: string, parent: THREE.Object3D, x: number, y: number, z = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.order = 'XYZ';
    parent.add(g);
    this.j[name] = g;
    return g;
  }

  private probe(name: string, parent: THREE.Object3D, x: number, y: number, z: number) {
    const p = new THREE.Object3D();
    p.position.set(x, y, z);
    parent.add(p);
    this.probes[name] = p;
  }

  /** Segmento a superficie continua con muscoli dipinti. */
  private painted(group: string, parent: THREE.Object3D, spec: LoftSpec, outline = 0.01) {
    const p = loft(spec);
    const pos = p.geo.getAttribute('position');
    for (let i = 0; i <= spec.rings; i += 2) {
      for (let j = 0; j < spec.seg; j += 2) {
        const k = i * spec.seg + j;
        this.surface.push({ group, parent, local: new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)) });
      }
    }
    const mesh = outlined(p.geo, this.skinMat, outline);
    parent.add(mesh);
    this.paintedParts.push(p);
    return mesh;
  }

  /** Pezzo di corpo senza muscoli (testa, mani, piedi, articolazioni). */
  private part(parent: THREE.Object3D, pos: [number, number, number], scale: [number, number, number], mat: THREE.Material = this.bodyMat, rot: [number, number, number] = [0, 0, 0], group?: string) {
    const b = blob(...scale, mat);
    b.position.set(...pos);
    b.rotation.set(...rot);
    parent.add(b);
    if (group) {
      // 14 punti sull'ellissoide (assi + diagonali), nel frame del genitore
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
      const dirs: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      for (const a of [1, -1]) for (const c of [1, -1]) for (const e of [1, -1]) dirs.push([a * 0.577, c * 0.577, e * 0.577]);
      for (const [dx, dy, dz] of dirs) {
        const v = new THREE.Vector3(dx * scale[0], dy * scale[1], dz * scale[2]).applyQuaternion(q).add(new THREE.Vector3(...pos));
        this.surface.push({ group, parent, local: v });
      }
    }
    return b;
  }

  private build() {
    const P = this.pelvis;
    const D = this.darkMat;
    const ink = toon(PAL.outline);

    // ---------------- torso: 3 pezzi sovrapposti (bacino, addome, torace) che seguono la colonna
    const torsoPiece = (group: string, parent: THREE.Object3D, h0: number, h1: number, offset: number, capTop: boolean, capBot: boolean, rings: number) =>
      this.painted(group, parent, {
        yTop: h1 - offset, yBot: h0 - offset, rings, seg: 44, side: 1, power: 2.4, capTop, capBot,
        shape: (_u, th, y) => torsoShape(y + offset, th),
        region: (_u, th, x, y) => torsoRegion(th, x, y + offset),
        line: (_u, th, x, y) => torsoLine(th, x, y + offset),
      });
    torsoPiece('pelvis', P, -0.155, 0.07, 0, false, true, 22);
    this.probe('sacrum', P, 0, -0.07, -0.12);
    this.probe('pelvis', P, 0, 0, 0);

    const spine = this.joint('spine', P, 0, 0.04);
    torsoPiece('abdomen', spine, 0.03, 0.28, 0.04, false, false, 26);

    const chest = this.joint('chest', spine, 0, DIM.spine);
    torsoPiece('chest', chest, 0.22, 0.57, 0.24, true, false, 36);
    this.probe('back', chest, 0, 0.14, -0.11);
    this.probe('belly', chest, 0, 0.1, 0.11);

    // ---------------- testa
    const neck = this.joint('neck', chest, 0, DIM.chest);
    const neckMesh = limb(DIM.neck + 0.02, 0.043, this.bodyMat, 0.04);
    neckMesh.rotation.z = Math.PI;
    neckMesh.position.y = -0.02;
    neck.add(neckMesh);
    const hy = DIM.neck + 0.09;
    this.part(neck, [0, hy, -0.005], [0.09, 0.105, 0.1], undefined, undefined, 'head'); // cranio
    this.part(neck, [0, hy - 0.055, 0.025], [0.062, 0.05, 0.068], undefined, undefined, 'head'); // mandibola
    this.part(neck, [0, hy - 0.002, 0.097], [0.011, 0.018, 0.014]); // naso
    for (const sx of [1, -1]) {
      this.part(neck, [sx * 0.033, hy + 0.012, 0.085], [0.011, 0.008, 0.006], ink); // occhi
      this.part(neck, [sx * 0.09, hy, -0.008], [0.012, 0.024, 0.017]); // orecchie
    }
    this.probe('head', neck, 0, DIM.neck + 0.2, 0);
    this.probe('headBack', neck, 0, DIM.neck + 0.09, -0.11);

    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? 1 : -1;
      // ---------------- braccio
      const sh = this.joint('sh' + side, chest, sx * DIM.shoulderW, 0.22);
      this.painted('upperArm' + side, sh, LIMBS.upperArm(DIM.upperArm, sx));
      const el = this.joint('el' + side, sh, 0, -DIM.upperArm);
      this.probe('elbow' + side, el, 0, 0, -0.04);
      this.probe('shoulderBack' + side, sh, 0, 0, -0.06);
      this.part(el, [0, 0, -0.006], [0.037, 0.037, 0.037], undefined, undefined, 'elbow' + side); // gomito
      this.painted('forearm' + side, el, LIMBS.forearm(DIM.forearm, sx));
      // mano: palmo + dita + pollice (palmo rivolto verso il corpo)
      const wr = this.joint('wr' + side, el, 0, -DIM.forearm);
      this.part(wr, [0, -0.035, 0], [0.016, 0.038, 0.034], D, undefined, 'hand' + side);
      this.part(wr, [0, -0.085, 0], [0.012, 0.03, 0.03], D, undefined, 'hand' + side); // dita (ingombro)
      for (const fz of [-0.022, -0.007, 0.008, 0.022]) {
        const f = limb(0.05, 0.0085, D);
        f.position.set(0, -0.065, fz);
        f.rotation.x = 0.15;
        wr.add(f);
      }
      const th = limb(0.045, 0.01, D);
      th.position.set(-sx * 0.01, -0.02, 0.03);
      th.rotation.set(-0.6, 0, sx * 0.3);
      wr.add(th);
      this.probe('hand' + side, el, 0, -DIM.forearm - DIM.hand, 0);
      this.probe('grip' + side, el, 0, -DIM.forearm - 0.045, 0.004);
      this.probe('sh' + side, sh, 0, 0, 0);
      // manubrio (prop)
      const db = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), toon(PAL.prop));
      bar.rotation.z = Math.PI / 2;
      db.add(bar);
      for (const e of [-1, 1]) {
        const plate = outlined(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), toon(PAL.prop), 0.01);
        plate.rotation.z = Math.PI / 2;
        plate.position.x = e * 0.07;
        db.add(plate);
      }
      db.position.y = -DIM.forearm - 0.045;
      db.visible = false;
      el.add(db);
      this.propsGroup['dumbbell' + side] = db;

      // ---------------- gamba
      const hip = this.joint('hip' + side, this.pelvis, sx * DIM.pelvisW, -0.06);
      this.painted('thigh' + side, hip, LIMBS.thigh(DIM.thigh, sx));
      const kn = this.joint('kn' + side, hip, 0, -DIM.thigh);
      this.part(kn, [0, 0, 0], [0.05, 0.05, 0.05], undefined, undefined, 'knee' + side); // ginocchio
      this.part(kn, [0, 0.01, 0.045], [0.028, 0.034, 0.018], D); // rotula
      this.painted('shin' + side, kn, LIMBS.shin(DIM.shin, sx));
      this.probe('knee' + side, kn, 0, 0, 0.05);
      const ank = this.joint('ank' + side, kn, 0, -DIM.shin);
      // piede: caviglia + tallone + avampiede + dita
      this.part(ank, [0, 0.005, 0], [0.03, 0.03, 0.03]);
      this.part(ank, [0, -0.04, -0.01], [0.036, 0.035, 0.05], D, undefined, 'foot' + side);
      this.part(ank, [0, -0.05, 0.08], [0.044, 0.024, 0.06], D, undefined, 'foot' + side);
      this.part(ank, [0, -0.058, 0.14], [0.04, 0.016, 0.025], D, undefined, 'foot' + side);
      this.probe('heel' + side, ank, 0, -0.07, -0.04);
      this.probe('toe' + side, ank, 0, -0.07, 0.16);
      this.probe('sole' + side, ank, 0, -0.075, 0.06);
    }
  }

  showProp(name: Prop, hand?: { side: 'L' | 'R'; neutral?: boolean }) {
    const two = name === 'dumbbells' || name === 'dumbbells-neutral';
    for (const side of ['L', 'R'] as const) {
      const g = this.propsGroup['dumbbell' + side];
      g.visible = two || (name === 'dumbbell-1' && (hand?.side ?? 'R') === side);
      g.rotation.y = name === 'dumbbells-neutral' || (name === 'dumbbell-1' && hand?.neutral) ? Math.PI / 2 : 0;
    }
  }

  applyPose(p: Pose) {
    const d = THREE.MathUtils.degToRad;
    const v = (k: PoseKey) => d(p[k] ?? 0);
    this.pelvis.rotation.set(v('rootX'), v('rootY'), v('rootZ'), 'XYZ');
    this.j.spine.rotation.set(v('spine') * 0.5, 0, v('side') * 0.5);
    this.j.chest.rotation.set(v('spine') * 0.5 + v('chest'), 0, v('side') * 0.5);
    this.j.neck.rotation.set(v('neck'), 0, 0);
    for (const s of ['L', 'R'] as const) {
      const sx = s === 'L' ? 1 : -1;
      const sh = this.j['sh' + s];
      sh.rotation.set(-v(`shFlex${s}`), sx * v(`shRot${s}`), sx * v(`shAbd${s}`));
      // rotazione attorno all'asse del braccio (extrarotazione positiva)
      const tw = v(`shTwist${s}`);
      if (tw) sh.quaternion.multiply(this.tmpQ.setFromAxisAngle(Y_AXIS, sx * tw));
      this.j['el' + s].rotation.set(-v(`el${s}`), 0, 0);
      this.j['wr' + s].rotation.set(0, -sx * v(`wrTwist${s}`), sx * v(`wrExt${s}`), 'YXZ');
      this.j['hip' + s].rotation.set(-v(`hipFlex${s}`), -sx * v(`hipRot${s}`), sx * v(`hipAbd${s}`));
      this.j['kn' + s].rotation.set(v(`kn${s}`), 0, 0);
      this.j['ank' + s].rotation.set(v(`ank${s}`), 0, 0);
    }
  }

  /**
   * IK analitica a 2 ossa per il braccio: porta la mano su `target` (mondo).
   * `pole` è nel frame locale del torace (dove deve puntare il gomito).
   */
  solveArmIK(side: 'L' | 'R', target: THREE.Vector3, pole: THREE.Vector3, grip = false) {
    const L1 = DIM.upperArm, L2 = DIM.forearm + (grip ? 0.045 : DIM.hand);
    const sh = this.j['sh' + side], el = this.j['el' + side], chest = this.j.chest;
    this.root.updateMatrixWorld(true);
    const S = sh.getWorldPosition(new THREE.Vector3());
    const toH = target.clone().sub(S);
    const D = THREE.MathUtils.clamp(toH.length(), 0.05, L1 + L2 - 1e-3);
    const u = toH.normalize();
    const chestQ = chest.getWorldQuaternion(new THREE.Quaternion());
    const p = pole.clone().applyQuaternion(chestQ);
    p.sub(u.clone().multiplyScalar(p.dot(u))).normalize();
    const a = (L1 * L1 - L2 * L2 + D * D) / (2 * D);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const E = S.clone().addScaledVector(u, a).addScaledVector(p, h);
    const H = S.clone().addScaledVector(u, D);

    const y = S.clone().sub(E).normalize(); // +Y locale della spalla: dal gomito verso la spalla
    const d2 = H.clone().sub(E).normalize();
    let z = d2.clone().sub(y.clone().multiplyScalar(d2.dot(y)));
    if (z.lengthSq() < 1e-6) z = p.clone();
    z.normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    const worldQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    const parentQ = sh.parent!.getWorldQuaternion(new THREE.Quaternion());
    sh.quaternion.copy(parentQ.invert().multiply(worldQ));
    const bend = Math.acos(THREE.MathUtils.clamp(-y.dot(d2), -1, 1));
    el.rotation.set(-bend, 0, 0);
  }

  /** y minima della superficie (mondo), opzionalmente solo per alcuni gruppi / escludendone altri. */
  surfaceMinY(only?: ReadonlySet<string> | null, exclude?: ReadonlySet<string> | null): number {
    let min = Infinity;
    const v = this.tmpV;
    for (const p of this.surface) {
      if (only && !only.has(p.group)) continue;
      if (exclude && exclude.has(p.group)) continue;
      v.copy(p.local).applyMatrix4(p.parent.matrixWorld);
      if (v.y < min) min = v.y;
    }
    return min;
  }

  /** z minima (mondo) di alcuni gruppi: dove la schiena incontra un muro alle spalle. */
  surfaceMinZ(groups: string[]): number {
    let min = Infinity;
    for (const p of this.surface) if (groups.includes(p.group)) min = Math.min(min, this.tmpV.copy(p.local).applyMatrix4(p.parent.matrixWorld).z);
    return min;
  }

  /** Bounding box della superficie (mondo). */
  surfaceBox(): THREE.Box3 {
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const p of this.surface) box.expandByPoint(this.tmpV.copy(p.local).applyMatrix4(p.parent.matrixWorld));
    return box;
  }

  /** Posizione mondo di un probe dopo l'ultima posa (relativa a root). */
  probeWorld(name: string, out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.probes[name].getWorldPosition(out);
  }

  /** Punto più basso del corpo (y) con pelvis all'origine. */
  lowestY(): number {
    return this.probeBox().min.y;
  }

  /** Bounding box dei punti di contatto (coordinate mondo). */
  probeBox(): THREE.Box3 {
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const k of Object.keys(this.probes)) box.expandByPoint(this.probes[k].getWorldPosition(v));
    return box;
  }

  /** Finitura "oro" (vale per tutto il corpo). */
  setGold(on: boolean) {
    this.gold = on;
    this.bodyMat.color.set(on ? 0xffcd75 : PAL.body);
    this.darkMat.color.set(on ? 0xc8902c : PAL.bodyDark);
    this.paintKey = '';
  }

  joint3(name: string) { return this.j[name]; }

  /** Stato dello scheletro (posizione + rotazioni), per fondere due pose già risolte. */
  capture(out: number[] = []) {
    out.length = 0;
    out.push(this.root.position.x, this.root.position.y, this.root.position.z);
    for (const o of [this.pelvis, ...Object.values(this.j)]) out.push(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w);
    return out;
  }

  blendCaptured(a: number[], b: number[], k: number) {
    this.root.position.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    let i = 3;
    for (const o of [this.pelvis, ...Object.values(this.j)]) {
      qa.set(a[i], a[i + 1], a[i + 2], a[i + 3]);
      qb.set(b[i], b[i + 1], b[i + 2], b[i + 3]);
      o.quaternion.slerpQuaternions(qa, qb, k);
      i += 4;
    }
    this.root.updateMatrixWorld(true);
  }

  /** Il mesh appartiene al manichino? */
  owns(o: THREE.Object3D) {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === this.root) return true;
    return false;
  }

  /** Nome del giunto a cui appartiene un mesh (pelvis, spine, chest, neck, shL, elL, hipL, knL, ankL…). */
  partOf(o: THREE.Object3D): string | null {
    const names = new Map<THREE.Object3D, string>([[this.pelvis, 'pelvis'], ...Object.entries(this.j).map(([k, v]) => [v, k] as [THREE.Object3D, string])]);
    for (let p: THREE.Object3D | null = o; p; p = p.parent) { const n = names.get(p); if (n) return n; }
    return null;
  }

  /** Il mesh è (circa) la testa? */
  isHead(o: THREE.Object3D) {
    return o.parent?.parent === this.j.neck;
  }

  setMuscles(primary: Set<MuscleId>, secondary: Set<MuscleId>, intensity: number, time: number) {
    // pulsazione a 4 gradini (più "pixel art" e ricolora solo quando cambia)
    const step = Math.round((0.5 + 0.5 * Math.sin(time * 6)) * 3) / 3;
    const hue = this.rainbow ? Math.floor(time * 4) / 20 % 1 : -1;
    const key = [...primary].join() + '|' + [...secondary].join() + '|' + intensity.toFixed(2) + '|' + step + '|' + hue;
    if (key === this.paintKey) return;
    this.paintKey = key;
    const skin = new THREE.Color(this.gold ? 0xffcd75 : PAL.body);
    const cP = hue >= 0 ? new THREE.Color().setHSL(hue, 0.75, 0.6) : new THREE.Color(PAL.primary).lerp(new THREE.Color(PAL.primaryHot), intensity * step * 0.55);
    const cache = new Map<string | null, THREE.Color>();
    const colorOf = (r: string | null) => {
      let c = cache.get(r);
      if (c) return c;
      const m = regionMuscle(r);
      c = skin.clone();
      if (m && primary.has(m)) c.lerp(cP, 0.35 + 0.65 * intensity);
      else if (m && secondary.has(m)) c.lerp(new THREE.Color(PAL.secondary), 0.3 + 0.5 * intensity);
      else if (m) c.lerp(new THREE.Color(PAL.muscleIdle), 0.5);
      cache.set(r, c);
      return c;
    };
    for (const p of this.paintedParts) {
      const col = p.geo.getAttribute('color') as THREE.BufferAttribute;
      const arr = col.array as Float32Array;
      for (let i = 0; i < p.regions.length; i++) {
        const c = colorOf(p.regions[i]);
        const k = p.edge[i] ? 0.58 : 1;
        arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k;
      }
      col.needsUpdate = true;
    }
  }

}
