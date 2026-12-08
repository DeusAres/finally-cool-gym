// Manichino 3D procedurale: scheletro di Object3D + segmenti a capsula + "muscoli" evidenziabili.
// Convenzioni: Y in alto, il manichino guarda verso +Z, il suo lato sinistro è +X.

import * as THREE from 'three';

export type PoseKey =
  | 'rootX' | 'rootY' | 'rootZ' | 'spine' | 'chest' | 'neck'
  | 'shFlexL' | 'shFlexR' | 'shAbdL' | 'shAbdR' | 'shRotL' | 'shRotR'
  | 'elL' | 'elR'
  | 'hipFlexL' | 'hipFlexR' | 'hipAbdL' | 'hipAbdR' | 'hipRotL' | 'hipRotR'
  | 'knL' | 'knR' | 'ankL' | 'ankR';

export type Pose = Partial<Record<PoseKey, number>>;
export type Prop = 'none' | 'dumbbells' | 'dumbbells-neutral';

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

export function normalizeMuscle(m: string): MuscleId | null {
  const k = m.trim().toLowerCase().replace(/\s+/g, '_');
  if (k in MUSCLES) return k as MuscleId;
  return MUSCLE_ALIASES[k] ?? null;
}

// --- palette (Sweetie 16)
export const PAL = {
  body: 0x94b0c2,
  bodyDark: 0x566c86,
  muscleIdle: 0x7a93a8,
  primary: 0xef7d57,
  primaryHot: 0xb13e53,
  secondary: 0xffcd75,
  outline: 0x1a1c2c,
  prop: 0x333c57,
};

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
  const geo = new THREE.CapsuleGeometry((r + r2) / 2, Math.max(0.001, len - (r + r2) / 2 * 2 + 0.02), 4, 8);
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

function blob(sx: number, sy: number, sz: number, mat: THREE.Material) {
  const geo = new THREE.SphereGeometry(1, 10, 8);
  geo.scale(sx, sy, sz);
  return outlined(geo, mat, 0.008);
}

const DIM = {
  pelvisW: 0.1, thigh: 0.44, shin: 0.43, footLen: 0.22,
  spine: 0.2, chest: 0.28, shoulderW: 0.19, upperArm: 0.3, forearm: 0.27, hand: 0.09, neck: 0.09, head: 0.11,
};

export class Mannequin {
  readonly root = new THREE.Group(); // contenitore spostato per il grounding
  readonly pelvis = new THREE.Group();
  private j: Record<string, THREE.Object3D> = {};
  private muscles: { id: MuscleId; mat: THREE.MeshToonMaterial }[] = [];
  private bodyMat = toon(PAL.body);
  private darkMat = toon(PAL.bodyDark);
  private propsGroup: Record<string, THREE.Object3D> = {};
  /** Punti di contatto usati per il grounding/ancoraggio. */
  private probes: Record<string, THREE.Object3D> = {};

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

  private muscle(id: MuscleId, parent: THREE.Object3D, pos: [number, number, number], scale: [number, number, number], rotX = 0) {
    const mat = toon(PAL.muscleIdle);
    const b = blob(...scale, mat);
    b.position.set(...pos);
    b.rotation.x = rotX;
    parent.add(b);
    this.muscles.push({ id, mat });
  }

  private build() {
    const P = this.pelvis;
    const B = this.bodyMat;
    // bacino
    const hips = blob(0.15, 0.1, 0.1, this.darkMat);
    hips.position.y = -0.02;
    P.add(hips);
    this.muscle('glutes', P, [0.065, -0.07, -0.075], [0.075, 0.075, 0.05]);
    this.muscle('glutes', P, [-0.065, -0.07, -0.075], [0.075, 0.075, 0.05]);
    this.probe('sacrum', P, 0, -0.07, -0.12);
    this.probe('pelvis', P, 0, 0, 0);

    // colonna
    const spine = this.joint('spine', P, 0, 0.04);
    const abdomen = limb(DIM.spine, 0.11, B, 0.12);
    abdomen.rotation.z = Math.PI; // va verso l'alto
    spine.add(abdomen);
    this.muscle('abs', spine, [0, 0.1, 0.085], [0.06, 0.1, 0.03]);
    this.muscle('obliques', spine, [0.085, 0.09, 0.05], [0.03, 0.08, 0.05]);
    this.muscle('obliques', spine, [-0.085, 0.09, 0.05], [0.03, 0.08, 0.05]);
    this.muscle('lower_back', spine, [0.035, 0.09, -0.085], [0.03, 0.09, 0.03]);
    this.muscle('lower_back', spine, [-0.035, 0.09, -0.085], [0.03, 0.09, 0.03]);

    const chest = this.joint('chest', spine, 0, DIM.spine);
    const torso = blob(0.17, 0.17, 0.11, B);
    torso.position.y = 0.13;
    chest.add(torso);
    this.muscle('chest', chest, [0.07, 0.17, 0.085], [0.075, 0.055, 0.035]);
    this.muscle('chest', chest, [-0.07, 0.17, 0.085], [0.075, 0.055, 0.035]);
    this.muscle('lats', chest, [0.11, 0.1, -0.06], [0.05, 0.11, 0.045]);
    this.muscle('lats', chest, [-0.11, 0.1, -0.06], [0.05, 0.11, 0.045]);
    this.muscle('traps', chest, [0, 0.24, -0.06], [0.11, 0.06, 0.04]);
    this.probe('back', chest, 0, 0.14, -0.11);
    this.probe('belly', chest, 0, 0.1, 0.11);

    const neck = this.joint('neck', chest, 0, DIM.chest);
    const neckMesh = limb(DIM.neck, 0.04, B);
    neckMesh.rotation.z = Math.PI;
    neck.add(neckMesh);
    const head = blob(0.095, 0.115, 0.105, B);
    head.position.set(0, DIM.neck + 0.09, 0.01);
    neck.add(head);
    // "visiera" per capire dove guarda
    const visor = blob(0.07, 0.025, 0.03, toon(PAL.outline));
    visor.position.set(0, DIM.neck + 0.1, 0.095);
    neck.add(visor);
    this.probe('head', neck, 0, DIM.neck + 0.2, 0);
    this.probe('headBack', neck, 0, DIM.neck + 0.09, -0.11);

    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? 1 : -1;
      // braccio
      const sh = this.joint('sh' + side, chest, sx * DIM.shoulderW, 0.22);
      sh.add(limb(DIM.upperArm, 0.05, B, 0.042));
      this.muscle('front_delts', sh, [sx * 0.005, -0.03, 0.035], [0.04, 0.06, 0.035]);
      this.muscle('side_delts', sh, [sx * 0.035, -0.04, 0], [0.035, 0.065, 0.04]);
      this.muscle('rear_delts', sh, [sx * 0.005, -0.03, -0.035], [0.04, 0.06, 0.035]);
      this.muscle('biceps', sh, [0, -0.17, 0.03], [0.035, 0.09, 0.03]);
      this.muscle('triceps', sh, [0, -0.15, -0.032], [0.035, 0.1, 0.03]);
      const el = this.joint('el' + side, sh, 0, -DIM.upperArm);
      this.probe('elbow' + side, el, 0, 0, -0.04);
      this.probe('shoulderBack' + side, sh, 0, 0, -0.06);
      el.add(limb(DIM.forearm, 0.04, B, 0.032));
      this.muscle('forearms', el, [0, -0.08, 0.012], [0.038, 0.08, 0.035]);
      const hand = blob(0.035, 0.055, 0.025, this.darkMat);
      hand.position.y = -DIM.forearm - 0.04;
      el.add(hand);
      this.probe('hand' + side, el, 0, -DIM.forearm - DIM.hand, 0);
      // manubrio (prop)
      const db = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), toon(PAL.prop));
      bar.rotation.z = Math.PI / 2;
      db.add(bar);
      for (const e of [-1, 1]) {
        const plate = outlined(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 8), toon(PAL.prop), 0.01);
        plate.rotation.z = Math.PI / 2;
        plate.position.x = e * 0.07;
        db.add(plate);
      }
      db.position.y = -DIM.forearm - 0.045;
      db.visible = false;
      el.add(db);
      (this.propsGroup['dumbbell' + side] = db);

      // gamba
      const hip = this.joint('hip' + side, this.pelvis, sx * DIM.pelvisW, -0.06);
      hip.add(limb(DIM.thigh, 0.075, B, 0.055));
      this.muscle('quads', hip, [0, -0.2, 0.045], [0.055, 0.16, 0.04]);
      this.muscle('hamstrings', hip, [0, -0.22, -0.045], [0.05, 0.15, 0.04]);
      this.muscle('adductors', hip, [-sx * 0.04, -0.12, 0], [0.03, 0.1, 0.04]);
      const kn = this.joint('kn' + side, hip, 0, -DIM.thigh);
      kn.add(limb(DIM.shin, 0.052, B, 0.04));
      this.muscle('calves', kn, [0, -0.12, -0.035], [0.042, 0.1, 0.04]);
      this.probe('knee' + side, kn, 0, 0, 0.05);
      const ank = this.joint('ank' + side, kn, 0, -DIM.shin);
      const foot = blob(0.045, 0.035, DIM.footLen / 2, this.darkMat);
      foot.position.set(0, -0.035, 0.06);
      ank.add(foot);
      this.probe('heel' + side, ank, 0, -0.07, -0.04);
      this.probe('toe' + side, ank, 0, -0.07, 0.16);
    }
  }

  showProp(name: Prop) {
    const on = name !== 'none';
    for (const k of ['dumbbellL', 'dumbbellR']) {
      this.propsGroup[k].visible = on;
      this.propsGroup[k].rotation.y = name === 'dumbbells-neutral' ? Math.PI / 2 : 0;
    }
  }

  applyPose(p: Pose) {
    const d = THREE.MathUtils.degToRad;
    const v = (k: PoseKey) => d(p[k] ?? 0);
    this.pelvis.rotation.set(v('rootX'), v('rootY'), v('rootZ'), 'XYZ');
    this.j.spine.rotation.set(v('spine') * 0.5, 0, 0);
    this.j.chest.rotation.set(v('spine') * 0.5 + v('chest'), 0, 0);
    this.j.neck.rotation.set(v('neck'), 0, 0);
    for (const s of ['L', 'R'] as const) {
      const sx = s === 'L' ? 1 : -1;
      this.j['sh' + s].rotation.set(-v(`shFlex${s}`), sx * v(`shRot${s}`), sx * v(`shAbd${s}`));
      this.j['el' + s].rotation.set(-v(`el${s}`), 0, 0);
      this.j['hip' + s].rotation.set(-v(`hipFlex${s}`), sx * v(`hipRot${s}`), sx * v(`hipAbd${s}`));
      this.j['kn' + s].rotation.set(v(`kn${s}`), 0, 0);
      this.j['ank' + s].rotation.set(v(`ank${s}`), 0, 0);
    }
  }

  /**
   * IK analitica a 2 ossa per il braccio: porta la mano su `target` (mondo).
   * `pole` è nel frame locale del torace (dove deve puntare il gomito).
   */
  solveArmIK(side: 'L' | 'R', target: THREE.Vector3, pole: THREE.Vector3) {
    const L1 = DIM.upperArm, L2 = DIM.forearm + DIM.hand;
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

  setMuscles(primary: Set<MuscleId>, secondary: Set<MuscleId>, intensity: number, time: number) {
    const pulse = 0.75 + 0.25 * Math.sin(time * 6);
    const cIdle = new THREE.Color(PAL.muscleIdle);
    const cP = new THREE.Color(PAL.primary).lerp(new THREE.Color(PAL.primaryHot), intensity * pulse * 0.6);
    const cS = new THREE.Color(PAL.secondary);
    for (const m of this.muscles) {
      if (primary.has(m.id)) m.mat.color.copy(cIdle).lerp(cP, 0.35 + 0.65 * intensity);
      else if (secondary.has(m.id)) m.mat.color.copy(cIdle).lerp(cS, 0.3 + 0.5 * intensity);
      else m.mat.color.copy(cIdle);
    }
  }
}
