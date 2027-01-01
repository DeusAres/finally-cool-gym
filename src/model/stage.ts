// Scena 3D: rendering a bassa risoluzione (pixel art), orbit control, pavimento, ancoraggio a terra.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Mannequin, PAL, toon, type MuscleId } from './mannequin';
import { BENCH_H, CHAIR_H, lerpPose, type ExerciseDef } from './exercises';
import { Gym, type EggEvent } from './gym';
import { animPose, IDLE, idleAt, SPECIAL } from './idle';
import { FreeController, type FreeInput } from './free';
import { installOutdoor } from './outdoor';
import { fallbackExercise } from './exercises';
import { D, H, W } from './gfx';
import { seen, unlock } from '../achievements';
import type { Pose, Prop } from './mannequin';

/** Dove si allena il manichino: centro dell'area di lavoro (x, z) in coordinate della palestra. */
export type Place = 'gym' | 'park' | 'house';
export const PLACES: Record<Place, { name: string; at: [number, number] }> = {
  gym: { name: 'Palestra', at: [0, 0] },
  park: { name: 'Parco', at: [-1.5, 22.5] },
  house: { name: 'Casa', at: [-3, 42.3] },
};

const ARM_GROUPS = ['upperArmL', 'upperArmR', 'forearmL', 'forearmR', 'handL', 'handR', 'elbowL', 'elbowR'];


/** Mesh da mostrare per ogni attrezzo (i manubri in mano stanno nel manichino). */
const PROP_MESH: Partial<Record<Prop, string[]>> = {
  barbell: ['barbell'], medball: ['medball'], 'dumbbell-goblet': ['dumbbell'],
  kettlebell: ['kettlebell'], 'kettlebell-goblet': ['kettlebell'], 'kettlebell-1': ['kettlebell'], kettlebells: ['kettlebell', 'kettlebell2'],
};

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  readonly controls: OrbitControls;
  readonly man = new Mannequin();
  private mat: THREE.Object3D;
  private def: ExerciseDef | null = null;
  private anchorTarget = new THREE.Vector3();
  private bar: THREE.Group;
  private primary = new Set<MuscleId>();
  private secondary = new Set<MuscleId>();
  private ro: ResizeObserver;
  private t = 0;
  private intensity = 0;
  private raf = 0;
  /** Chiamata a ogni frame prima del render: deve restituire stato (t 0..1) e intensità muscolare. */
  driver?: () => { t: number; intensity: number; idle?: IdleState | null };
  /** Eventi "nascosti" (tap sugli oggetti della palestra). */
  onEgg?: (e: EggEvent) => void;
  readonly gym: Gym;
  private props: Record<'barbell' | 'kettlebell' | 'kettlebell2' | 'medball' | 'dumbbell', THREE.Object3D>;
  private bands: THREE.Mesh[] = [];
  private bench: THREE.Group;
  private box: THREE.Group;
  private chair: THREE.Group;
  private door: THREE.Group;
  private wall: THREE.Group;
  private furnitureBox = new THREE.Box3();
  private supportY = 0;
  private headTaps: number[] = [];
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private m4 = new THREE.Matrix4();
  // riposo: peso della posa "libera" (0 = esercizio, 1 = riposo), stato e attrezzi posati
  private idleW = 0;
  private idle: IdleState | null = null;
  private idleAnim = '';
  private idleSpot = new THREE.Vector2();
  private snapA: number[] = [];
  private snapB: number[] = [];
  private lastFrame = 0;
  private floorDumbbells: THREE.Group;
  private bottle: THREE.Object3D;
  /** Modalità esplora. */
  free: FreeController | null = null;
  private freeLast: THREE.Vector2 | null = null;
  input: FreeInput = { x: 0, y: 0, run: false, jump: false };
  private aura: THREE.PointLight;
  private auraOn = false;
  /** Origine dell'area di allenamento (dipende dal luogo scelto). */
  private o = new THREE.Vector3();
  private sun: THREE.DirectionalLight;

  /** pixel: dimensione di un "pixel" logico in px CSS (1 = risoluzione piena). */
  constructor(private host: HTMLElement, private pixel = 2) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    const cv = this.renderer.domElement;
    cv.className = 'stage-canvas';
    host.appendChild(cv);

    this.scene.add(new THREE.HemisphereLight(0xf4f4f4, 0x333c57, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2.5, 5, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -2.2; sc.right = sc.top = 2.2; sc.near = 0.5; sc.far = 12;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    // controluce fredda: stacca la silhouette dallo sfondo
    const rim = new THREE.DirectionalLight(0x73eff7, 0.9);
    rim.position.set(-3, 2.5, -4);
    this.scene.add(rim);

    // palestra open space (pavimento, arredi, luci, sorprese)
    this.gym = new Gym(this.scene, this.man, (e) => this.onEgg?.(e));

    // tappetino per esercizi a terra
    this.mat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.02, 1.9), toon(0x38b764));
    this.mat.position.y = 0.01;
    this.mat.receiveShadow = true;
    this.scene.add(this.mat);

    // sbarra per trazioni (montanti + barra)
    this.bar = new THREE.Group();
    const barMat = toon(0x566c86);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.1, 10), barMat);
    rod.rotation.z = Math.PI / 2;
    rod.castShadow = true;
    this.bar.add(rod);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.05), barMat);
      post.scale.y = 1;
      post.position.set(sx * 0.55, -0.5, 0);
      post.castShadow = true;
      this.bar.add(post);
    }
    this.bar.visible = false;
    this.scene.add(this.bar);

    this.props = { barbell: makeBarbell(), kettlebell: makeKettlebell(), kettlebell2: makeKettlebell(), medball: makeMedball(), dumbbell: makeBigDumbbell() };
    for (const o of Object.values(this.props)) { o.visible = false; this.scene.add(o); }
    const bandMat = toon(0xb13e53);
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), bandMat);
      b.castShadow = true;
      b.visible = false;
      this.bands.push(b);
      this.scene.add(b);
    }
    this.floorDumbbells = new THREE.Group();
    for (const dz of [-0.12, 0.12]) {
      const db = makeDumbbell();
      db.position.set(0, 0.045, dz);
      this.floorDumbbells.add(db);
    }
    this.floorDumbbells.visible = false;
    this.bottle = makeBottle();
    this.bottle.visible = false;
    this.scene.add(this.floorDumbbells, this.bottle);
    this.bench = makeBench();
    this.box = makeBox();
    this.chair = makeChair();
    this.door = makeDoor();
    this.wall = makeWall();
    this.hideFurniture();
    this.scene.add(this.bench, this.box, this.chair, this.door, this.wall);

    this.aura = new THREE.PointLight(0xffcd75, 0, 3, 1.5);
    this.scene.add(this.aura);
    this.setupTaps(cv);

    this.scene.add(this.man.root);

    this.controls = new OrbitControls(this.camera, cv);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 9.5;
    this.controls.maxPolarAngle = Math.PI * 0.72; // si può guardare anche verso il soffitto

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(Math.ceil(w / this.pixel), Math.ceil(h / this.pixel), false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * resetView = false: stesso esercizio, altra variante o altro lato. Il corpo passa da una posizione
   * all'altra con una transizione, il mobile resta dov'è e (se `flipView`) la camera va dall'altra parte.
   */
  setExercise(def: ExerciseDef & { key?: string }, primary: MuscleId[], secondary: MuscleId[], resetView = true, flipView = false) {
    const keyOf = (d: (ExerciseDef & { key?: string }) | null) => d && (d.key ?? d.id);
    const changed = keyOf(this.def) !== keyOf(def);
    const prev = this.def;
    const keep = !resetView && changed && prev?.furniture && prev.furniture.kind === def.furniture?.kind ? this.furnitureObj(def)!.position.clone() : null;
    if (changed && !resetView && prev) { this.man.capture(this.snapFrom); this.swapT = 0; }
    if (resetView) { this.swapT = 1; this.orbit = null; }
    if (changed && !resetView && flipView && prev?.view && def.view && Math.sign(prev.view) !== Math.sign(def.view)) this.orbit = { k: 0, from: 0, to: 0, on: false, target: null };
    this.def = def;
    this.primary = new Set(primary);
    this.secondary = new Set(secondary);
    this.man.showProp(def.prop ?? 'none', def.propHand);
    for (const [k, o] of Object.entries(this.props)) o.visible = PROP_MESH[def.prop ?? 'none']?.includes(k) ?? false;
    this.bands.forEach((b, i) => (b.visible = !!def.band && i < def.band.length));
    this.mat.visible = !!def.mat;
    this.bar.visible = !!def.hang;
    if (def.hang) {
      this.bar.position.y = def.hang.bar;
      for (const post of this.bar.children.slice(1)) { post.scale.y = def.hang.bar; post.position.y = -def.hang.bar / 2; }
    }
    if (!changed && !resetView) return;

    this.floorY = def.mat ? 0.02 : 0;
    this.contactA = def.contacts ? new Set(def.contacts[0]) : null;
    this.contactB = def.contacts ? new Set(def.contacts[1]) : null;
    this.exclude = def.plantHands || def.hang || def.grip ? new Set(ARM_GROUPS) : null;
    this.supportY = 0;
    if (def.support?.y === 'auto') {
      // altezza del box: dove sta il piede d'appoggio nella posa A con il resto del corpo a terra
      const sup = def.support;
      def.support = undefined;
      this.anchorTarget.copy(this.o);
      this.solve(def.a, false);
      this.supportY = this.man.surfaceMinY(new Set(sup.groups)) - this.floorY;
      def.support = sup;
    } else if (def.support) this.supportY = def.support.y;

    // 1) centro orizzontale: l'ancora resta ferma, il corpo (posa intermedia) è centrato sull'origine
    this.anchorTarget.copy(this.o);
    this.solve(lerpPose(def.a, def.b, 0.5), false);
    const mid = this.man.surfaceBox().getCenter(new THREE.Vector3());
    this.anchorTarget.set(2 * this.o.x - (def.centerX ? this.man.probeWorld('pelvis').x : mid.x), 0, 2 * this.o.z - mid.z);

    // 2) bersagli delle mani: dalla posa B (braccia distese) appoggiate al pavimento / alla sbarra
    if (def.plantHands || def.hang) {
      this.solve(def.b, false);
      for (const side of this.planted()) {
        const h = this.man.probeWorld('hand' + side);
        this.handTarget[side].set(h.x, def.hang ? def.hang.bar : (def.handsY ?? this.floorY) + 0.03, h.z);
      }
      if (def.hang) for (const side of ['L', 'R'] as const) this.handTarget[side].set(this.o.x + (side === 'L' ? 1 : -1) * (def.hang.half ?? 0.28), def.hang.bar - 0.01, this.o.z + 0.02);
    }

    this.placeFurniture(def);
    if (keep) {
      // il mobile non si sposta: è il corpo che si mette dall'altra parte
      const o = this.furnitureObj(def)!;
      const d = keep.sub(o.position);
      o.position.add(d);
      o.updateMatrixWorld(true);
      this.furnitureBox.setFromObject(o);
      for (const v of [this.anchorTarget, this.handTarget.L, this.handTarget.R]) { v.x += d.x; v.z += d.z; }
    }
    // dove si mette a riposare: accanto a panca/box, altrimenti al centro
    this.idleSpot.set(this.o.x, this.o.z);
    if (def.furniture?.kind === 'door' || def.furniture?.kind === 'wall') this.idleSpot.set(this.o.x, this.o.z + 0.9);
    else if (def.furniture) this.idleSpot.set(this.furnitureBox.max.x + 0.75, (this.furnitureBox.min.z + this.furnitureBox.max.z) / 2);

    if (this.orbit) this.orbit.target = this.moveBox(def).getCenter(new THREE.Vector3()).setY(this.controls.target.y);
    if (resetView) {
      const box = this.moveBox(def);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      // tappetino orientato e centrato sotto il corpo
      this.mat.rotation.y = size.x > size.z ? Math.PI / 2 : 0;
      this.mat.position.x = center.x;
      this.mat.position.z = center.z;
      const target = new THREE.Vector3(center.x, Math.max(0.3, center.y), center.z);
      // distanza per far entrare la sfera che contiene il movimento, sia in verticale che in orizzontale
      const radius = size.length() / 2;
      const vf = THREE.MathUtils.degToRad(this.camera.fov);
      const hf = 2 * Math.atan(Math.tan(vf / 2) * this.camera.aspect);
      const dist = Math.max(1.6, (radius / Math.sin(Math.min(vf, hf) / 2)) * 1.0);
      const az = THREE.MathUtils.degToRad(def.view ?? 30);
      this.controls.target.copy(target);
      const el = 0.24;
      this.camera.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
      this.controls.update();
    }
  }

  private floorY = 0;
  private contactA: Set<string> | null = null;
  private contactB: Set<string> | null = null;
  private exclude: Set<string> | null = null;
  private handTarget = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  /** Transizione tra varianti/lati: posa di partenza e avanzamento 0..1. */
  private snapFrom: number[] = [];
  private snapTo: number[] = [];
  private swapT = 1;
  private orbit: { k: number; from: number; to: number; on: boolean; target: THREE.Vector3 | null } | null = null;

  /** Ingombro di tutto il movimento, mobile compreso. */
  private moveBox(def: ExerciseDef) {
    const box = new THREE.Box3();
    if (this.bench.visible || this.box.visible || this.chair.visible || this.door.visible) box.copy(this.furnitureBox);
    for (const t of [0, 0.5, 1]) {
      this.solve(lerpPose(def.a, def.b, t), true, t);
      box.union(this.man.surfaceBox());
    }
    return box;
  }

  private hideFurniture() {
    for (const o of [this.bench, this.box, this.chair, this.door, this.wall]) o.visible = false;
  }

  private furnitureObj(def: ExerciseDef) {
    const k = def.furniture?.kind;
    return k === 'bench' ? this.bench : k === 'chair' ? this.chair : k === 'box' ? this.box : k === 'door' ? this.door : k === 'wall' ? this.wall : null;
  }

  private anchorWorld(): THREE.Vector3 {
    const m = this.man;
    const v = new THREE.Vector3();
    switch (this.def!.anchor) {
      case 'feet': return m.probeWorld('heelL').add(m.probeWorld('heelR', v)).add(m.probeWorld('toeL', v)).add(m.probeWorld('toeR', v)).multiplyScalar(0.25);
      case 'toes': return m.probeWorld('toeL').add(m.probeWorld('toeR', v)).multiplyScalar(0.5);
      case 'footL': return m.probeWorld('heelL').add(m.probeWorld('toeL', v)).multiplyScalar(0.5);
      case 'footR': return m.probeWorld('heelR').add(m.probeWorld('toeR', v)).multiplyScalar(0.5);
      case 'toeL': return m.probeWorld('toeL');
      case 'toeR': return m.probeWorld('toeR');
      case 'knees': return m.probeWorld('kneeL').add(m.probeWorld('kneeR', v)).multiplyScalar(0.5);
      case 'sacrum': return m.probeWorld('sacrum');
      default: return m.probeWorld('pelvis');
    }
  }

  /**
   * Posa + appoggio: (1) se ci sono due gruppi di contatto inclina il bacino finché toccano
   * entrambi, (2) tiene ferma l'ancora in orizzontale, (3) porta il punto più basso sul pavimento,
   * (4) IK delle mani (a terra o sulla sbarra).
   */
  private solve(pose: Pose, ik: boolean, t = this.t) {
    const m = this.man;
    const def = this.def!;
    m.root.position.set(0, 0, 0);
    m.applyPose(pose);
    m.root.updateMatrixWorld(true);

    if (this.contactA && this.contactB) {
      const axis = def.contactAxis ?? 'x';
      const base = m.pelvis.rotation[axis];
      const f = (d: number) => {
        m.pelvis.rotation[axis] = base + d;
        m.root.updateMatrixWorld(true);
        const [ya, yb] = def.contactY ?? [0, 0];
        return m.surfaceMinY(this.contactA) - ya - (m.surfaceMinY(this.contactB) - yb);
      };
      // secante su un piccolo intervallo di inclinazione
      let d0 = 0, f0 = f(0), d1 = 0.04, f1 = f(d1);
      for (let i = 0; i < 8 && Math.abs(f1) > 0.0015; i++) {
        const den = f1 - f0;
        if (Math.abs(den) < 1e-6) break;
        const d2 = THREE.MathUtils.clamp(d1 - (f1 * (d1 - d0)) / den, -0.5, 0.5);
        d0 = d1; f0 = f1; d1 = d2; f1 = f(d1);
      }
      if (Math.abs(f1) > Math.abs(f(0))) f(0);
      else f(d1);
    }

    const a = this.anchorWorld();
    m.root.position.set(this.anchorTarget.x - a.x, 0, this.anchorTarget.z - a.z);
    if (def.hang) {
      m.root.position.y = (pose.liftY ?? 0) / 100;
    } else if (def.support) {
      m.root.updateMatrixWorld(true);
      m.root.position.y = this.floorY + this.supportY - m.surfaceMinY(new Set(def.support.groups));
    } else if (def.contactY && this.contactA) {
      m.root.updateMatrixWorld(true);
      m.root.position.y = def.contactY[0] - m.surfaceMinY(this.contactA);
    } else {
      m.root.updateMatrixWorld(true);
      m.root.position.y = this.floorY - m.surfaceMinY(null, this.exclude);
    }
    m.root.updateMatrixWorld(true);

    if (ik && def.grip) {
      const g = def.grip;
      const frame = g.frame === 'chest' ? m.joint3('chest') : m.pelvis;
      for (const side of ['L', 'R'] as const) {
        const sx = side === 'L' ? 1 : -1;
        const k = g.still === side ? 0 : t;
        const p = this.v1.set(g.a[0] + (g.b[0] - g.a[0]) * k, g.a[1] + (g.b[1] - g.a[1]) * k, g.a[2] + (g.b[2] - g.a[2]) * k);
        p.x *= sx;
        frame.localToWorld(p);
        const pole = this.v2.set(sx * g.pole[0], g.pole[1], g.pole[2]);
        if (g.frame === 'pelvis') {
          // il pole è nel frame del torace: lo riporto da quello del bacino
          const q = m.pelvis.getWorldQuaternion(new THREE.Quaternion());
          pole.applyQuaternion(q).applyQuaternion(m.joint3('chest').getWorldQuaternion(new THREE.Quaternion()).invert());
        }
        m.solveArmIK(side, p.clone(), pole.clone(), true);
      }
    }

    if (ik && (def.plantHands || def.hang)) {
      const pole = def.plantHands ?? def.hang!.pole;
      for (const side of this.planted()) {
        m.solveArmIK(side, this.handTarget[side], new THREE.Vector3(side === 'L' ? pole[0] : -pole[0], pole[1], pole[2]));
      }
    }
  }

  /** Mani fissate dall'IK (tutte e due, o solo quella di plantSide). */
  private planted(): ('L' | 'R')[] {
    const s = this.def?.plantSide;
    return s ? [s] : ['L', 'R'];
  }

  /** Bilanciere, kettlebell, palla e elastici seguono le mani. */
  private placeProps() {
    const def = this.def!;
    const m = this.man;
    if (!def.prop && !def.band) return;
    const gl = m.probeWorld('gripL', this.v1), gr = m.probeWorld('gripR', this.v2);
    const c = this.v3.copy(gl).add(gr).multiplyScalar(0.5);
    const axis = this.v4.copy(gl).sub(gr).normalize();
    if (def.prop === 'barbell') {
      const o = this.props.barbell;
      o.position.copy(c);
      const y = new THREE.Vector3(0, 1, 0);
      y.addScaledVector(axis, -y.dot(axis)).normalize();
      o.quaternion.setFromRotationMatrix(this.m4.makeBasis(axis, y, new THREE.Vector3().crossVectors(axis, y)));
    } else if (def.prop === 'kettlebell' || def.prop === 'kettlebell-goblet') {
      const o = this.props.kettlebell;
      o.position.copy(c);
      let down: THREE.Vector3;
      if (def.prop === 'kettlebell') {
        // nello swing la campana prosegue la linea delle braccia
        const sh = m.probeWorld('shL').add(m.probeWorld('shR')).multiplyScalar(0.5);
        down = c.clone().sub(sh).normalize();
      } else down = new THREE.Vector3(0, -1, 0);
      const y = down.negate();
      const x = axis.clone().addScaledVector(y, -axis.dot(y)).normalize();
      o.quaternion.setFromRotationMatrix(this.m4.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    } else if (def.prop === 'kettlebell-1' || def.prop === 'kettlebells') {
      // una per mano: la kettlebell pende verso il basso, spostata verso l'esterno (es. appoggiata sull'avambraccio)
      const hands: ['L' | 'R', THREE.Object3D][] = def.prop === 'kettlebells'
        ? [['L', this.props.kettlebell], ['R', this.props.kettlebell2]]
        : [[def.propHand?.side ?? 'R', this.props.kettlebell]];
      const q = m.pelvis.getWorldQuaternion(new THREE.Quaternion());
      for (const [side, o] of hands) {
        const lat = new THREE.Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(q);
        lat.y = 0;
        if (lat.lengthSq() < 1e-6) lat.set(side === 'L' ? 1 : -1, 0, 0);
        lat.normalize();
        // avambraccio puntato in su (spinte): il peso poggia dietro/fuori dall'avambraccio
        const g = side === 'L' ? gl : gr;
        const up01 = THREE.MathUtils.clamp((g.y - m.probeWorld('elbow' + side).y) / 0.3, 0, 1);
        o.position.copy(g).addScaledVector(lat, Math.max(def.propHand?.out ?? 0, 0.07 * up01));
        const up = new THREE.Vector3(0, 1, 0);
        o.quaternion.setFromRotationMatrix(this.m4.makeBasis(lat, up, new THREE.Vector3().crossVectors(lat, up)));
      }
    } else if (def.prop === 'dumbbell-goblet') {
      // un manubrio in verticale: le mani tengono il disco superiore
      this.props.dumbbell.position.copy(c).y -= 0.07;
    } else if (def.prop === 'medball') {
      this.props.medball.position.copy(c);
    }
    if (def.band) {
      def.band.forEach(([pa, pb], i) => {
        const a = m.probeWorld(pa), b = m.probeWorld(pb);
        const d = b.clone().sub(a);
        const len = Math.max(0.01, d.length());
        const band = this.bands[i];
        band.position.copy(a).addScaledVector(d, 0.5);
        band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        const r = THREE.MathUtils.clamp(0.011 * Math.sqrt(0.45 / len), 0.005, 0.014);
        band.scale.set(r, len, r * 0.6);
      });
    }
  }

  private placeFurniture(def: ExerciseDef) {
    this.hideFurniture();
    const f = def.furniture;
    if (!f) return;
    const pose = f.pose === 'a' ? def.a : f.pose === 'b' ? def.b : lerpPose(def.a, def.b, 0.5);
    this.solve(pose, true, f.pose === 'a' ? 0 : f.pose === 'b' ? 1 : 0.5);
    const c = new THREE.Vector3();
    for (const p of f.at) c.add(p === 'handL' || p === 'handR' ? this.handTarget[p.slice(-1) as 'L' | 'R'] : this.man.probeWorld(p));
    c.multiplyScalar(1 / f.at.length);
    const o = this.furnitureObj(def)!;
    o.visible = true;
    o.position.set(c.x + (f.dx ?? 0), this.floorY, c.z + (f.dz ?? 0));
    o.rotation.y = f.across ? Math.PI / 2 : f.turn ? Math.PI : 0;
    if (f.kind === 'door') {
      // montanti a contatto con i palmi
      const half = (this.man.surfaceBox().max.x - this.man.surfaceBox().min.x) / 2;
      const [l, r, top] = o.children;
      l.position.x = half + 0.05; r.position.x = -half - 0.05;
      top.scale.x = 2 * half + 0.2;
    }
    if (f.kind === 'wall') o.position.z = this.man.surfaceMinZ(['pelvis', 'abdomen', 'chest', 'head']);
    if (f.kind === 'box') o.scale.y = Math.max(0.05, def.support ? this.supportY : def.handsY ?? Math.max(...(def.contactY ?? [0.5])));
    o.updateMatrixWorld(true);
    this.furnitureBox.setFromObject(o);
  }

  /** Tap (non trascinamento) sugli oggetti: raycast verso la palestra e il manichino. */
  private setupTaps(cv: HTMLCanvasElement) {
    let x0 = 0, y0 = 0, t0 = 0;
    const ray = new THREE.Raycaster();
    let press = 0;
    const pick = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
      const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
      return ray.intersectObjects(this.scene.children, true).find((h) => shown(h.object) && !(h.object instanceof THREE.Points));
    };
    cv.addEventListener('pointerdown', (e) => {
      x0 = e.clientX; y0 = e.clientY; t0 = performance.now();
      const hit = pick(e);
      clearTimeout(press);
      if (hit && this.man.owns(hit.object)) press = window.setTimeout(() => {
        this.auraOn = !this.auraOn;
        if (!this.auraOn) this.aura.intensity = 0;
        this.gym.emit(this.auraOn ? { sfx: 'power', msg: 'Il manichino libera la sua aura!', ach: 'aura' } : { sfx: 'blip', msg: 'Aura spenta.' });
      }, 1500);
    });
    cv.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 8) clearTimeout(press); });
    cv.addEventListener('pointerup', (e) => {
      clearTimeout(press);
      if (Math.hypot(e.clientX - x0, e.clientY - y0) > 8 || performance.now() - t0 > 400) return;
      const hit = pick(e);
      if (!hit) return;
      if (this.man.owns(hit.object)) {
        const part = this.man.partOf(hit.object) ?? '';
        const nearHand = ['L', 'R'].some((s) => this.man.probeWorld('hand' + s, this.v3).distanceTo(hit.point) < 0.14);
        if (nearHand) { this.gym.emit({ sfx: 'pop', msg: 'Batti cinque! ✋', ach: 'highfive' }); this.free?.playEmote('wave'); }
        else if (part.startsWith('ank')) { this.gym.emit({ sfx: 'laugh', msg: 'Ih ih ih! Solletico!', ach: 'tickle' }); this.free?.playEmote('shake'); }
        else if (part === 'spine' || part === 'pelvis') this.gym.emit({ sfx: 'pop', msg: 'Addominali di pixel, scolpiti a mano.', ach: 'abs' });
        const now = performance.now();
        this.headTaps = this.headTaps.filter((t) => now - t < 2500);
        this.headTaps.push(now);
        if (this.headTaps.length >= 7) { this.headTaps = []; this.gym.toggleGold(); }
        return;
      }
      this.gym.tap(hit.object, hit.point);
    });
  }

  resetView() {
    if (this.def) this.setExercise(this.def, [...this.primary], [...this.secondary], true);
  }

  private frame() {
    const now = performance.now() / 1000;
    const dt = this.lastFrame ? Math.min(0.1, now - this.lastFrame) : 0;
    this.lastFrame = now;
    if (this.driver) {
      const s = this.driver();
      this.t = s.t;
      this.intensity = s.intensity;
      if (s.idle) this.idle = s.idle;
      const target = s.idle ? 1 : 0;
      this.idleW = THREE.MathUtils.clamp(this.idleW + Math.sign(target - this.idleW) * dt / 0.6, 0, 1);
      if (Math.abs(target - this.idleW) < 0.02) this.idleW = target;
    }
    if (this.free) this.frameFree(dt);
    else if (this.def) {
      const w = this.idleW * this.idleW * (3 - 2 * this.idleW);
      if (w < 1) {
        this.solve(lerpPose(this.def.a, this.def.b, this.t), true);
        if (this.swapT < 1) {
          this.swapT = Math.min(1, this.swapT + dt / 0.4);
          const k = this.swapT * this.swapT * (3 - 2 * this.swapT);
          this.man.capture(this.snapTo);
          this.man.blendCaptured(this.snapFrom, this.snapTo, k);
        }
        this.placeProps();
        if (w > 0) this.man.capture(this.snapA);
      }
      if (w > 0 && this.idle) {
        const sp = this.idle.special ? SPECIAL[this.idle.special] : null;
        const { pose, anim } = sp ? { pose: animPose(sp, this.idle.time), anim: sp } : idleAt(this.idle.seed, this.idle.time, this.idle.celebrate);
        this.solveIdle(pose);
        if (anim.id !== this.idleAnim && w > 0.9) {
          this.idleAnim = anim.id;
          if (anim.id === 'dance') unlock('idle_dance');
          if (anim.id === 'sit') unlock('idle_sit');
          if (seen('fcg.idle', anim.id) >= IDLE.length) unlock('idle_all');
        }
        if (w < 1) { this.man.capture(this.snapB); this.man.blendCaptured(this.snapA, this.snapB, w); }
        this.bottle.visible = !!anim.bottle && w > 0.5;
        if (this.bottle.visible) {
          const g = this.man.probeWorld('gripR', this.v1);
          this.bottle.position.copy(g);
          this.bottle.quaternion.copy(this.man.joint3('elR').getWorldQuaternion(new THREE.Quaternion()));
        }
      } else this.bottle.visible = false;
      this.putDown(w > 0.5);
    }
    if (this.auraOn) {
      this.aura.position.copy(this.man.probeWorld('belly', this.v1));
      this.aura.intensity = 4 + Math.sin(now * 12) * 2;
      if (Math.random() < 0.15) this.gym.puff?.(this.man.probeWorld('pelvis', this.v2).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)), 0xffcd75, 6, 0.3, 0.8, 3);
    }
    this.gym.update(now, this.camera);
    this.man.setMuscles(this.primary, this.secondary, this.intensity * (1 - this.idleW * 0.7), now);
    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
  }

  /** Offset camera→target scelto dall'utente (mai accorciato dalle collisioni). */
  private camOff = new THREE.Vector3();
  private camShown = new THREE.Vector3();
  private camPulled = false;

  /**
   * OrbitControls + "braccio" della camera: se la posizione voluta esce dalla stanza la camera
   * viene avvicinata solo per il render; al frame dopo si riparte dalla distanza voluta, così
   * appena c'è spazio torna indietro da sola.
   */
  private updateCamera() {
    const c = this.camera, t = this.controls.target;
    if (this.camPulled && c.position.distanceToSquared(this.camShown) < 1e-8) c.position.copy(t).add(this.camOff);
    if (this.orbit) {
      // cambio lato: gira davanti al manichino fino alla vista speculare
      const o = this.orbit;
      const off = this.camOff.subVectors(c.position, t);
      if (o.target) t.lerp(o.target, 0.12);
      const y = off.y;
      const r = Math.hypot(off.x, off.z);
      if (!o.on) { o.on = true; o.from = Math.atan2(off.x, off.z); o.to = -o.from; }
      o.k = Math.min(1, o.k + 0.025);
      const az = o.from + (o.to - o.from) * o.k * o.k * (3 - 2 * o.k);
      c.position.set(t.x + Math.sin(az) * r, t.y + y, t.z + Math.cos(az) * r);
      if (o.k >= 1) this.orbit = null;
    }
    this.controls.update();
    this.camOff.subVectors(c.position, t);
    const k = this.camLimit(t, this.camOff);
    this.camPulled = k < 1;
    if (this.camPulled) c.position.copy(t).addScaledVector(this.camOff, k);
    this.camShown.copy(c.position);
  }

  private camLimit(t: THREE.Vector3, off: THREE.Vector3) {
    const m = 0.25;
    const r = this.gym.regions.find((q) => t.x >= q.x0 && t.x <= q.x1 && t.z >= q.z0 && t.z <= q.z1);
    const maxX = t.x > W - 0.6 ? this.gym.bounds.maxX + 0.3 : W;
    const lo = r ? [r.x0 + m, 0.2, r.z0 + m] : [-W + m, 0.2, -D + m];
    const hi = r ? [r.x1 - m, r.y1 - 0.3, r.z1 - m] : [maxX - m, H - 0.3, D - m];
    let k = 1;
    for (let i = 0; i < 3; i++) {
      const o = off.getComponent(i), p = t.getComponent(i);
      if (o > 1e-6) k = Math.min(k, (hi[i] - p) / o);
      else if (o < -1e-6) k = Math.min(k, (lo[i] - p) / o);
    }
    return THREE.MathUtils.clamp(k, 0.05, 1);
  }

  /** Sposta l'area di allenamento (e lo spawn di Esplora) in palestra, al parco o in casa. */
  setPlace(place: Place) {
    const at = (PLACES[place] ?? PLACES.gym).at;
    if (place !== 'gym') installOutdoor(this.gym);
    this.o.set(at[0], 0, at[1]);
    this.bar.position.x = this.o.x;
    this.bar.position.z = this.o.z;
    this.aimSun(this.o.x, this.o.z);
    if (this.def && !this.free) this.resetView();
  }

  /** La luce con le ombre segue l'area inquadrata (la mappa d'ombra copre solo ±2.2 m). */
  private aimSun(x: number, z: number) {
    this.sun.position.set(x + 2.5, 5, z + 3);
    this.sun.target.position.set(x, 0, z);
  }

  /** Entra in modalità esplora: niente esercizio, il manichino si muove con l'input. */
  setFree() {
    const def = fallbackExercise('free', 'Esplora');
    this.def = def;
    this.primary = new Set();
    this.secondary = new Set();
    this.man.showProp('none');
    for (const o of Object.values(this.props)) o.visible = false;
    this.bands.forEach((b) => (b.visible = false));
    this.mat.visible = this.bar.visible = false;
    this.hideFurniture();
    this.free = new FreeController(this.gym, (id) => this.gym.ach(id), (msg, sfx) => this.gym.emit({ msg, sfx }));
    this.gym.flags.free = true;
    this.gym.onEmote = (id) => this.free?.playEmote(id);
    this.gym.ach('free');
    installOutdoor(this.gym);
    if (this.o.lengthSq()) this.free.pos.set(this.o.x, this.o.z + 1.2);
    this.controls.maxDistance = 7;
    this.controls.maxPolarAngle = Math.PI * 0.82;
    this.controls.target.set(this.free.pos.x, 1.25, this.free.pos.y);
    this.camera.position.set(this.free.pos.x + 1.2, 2.3, this.free.pos.y + 4.2);
    this.camPulled = false;
    this.controls.update();
  }

  private frameFree(dt: number) {
    const f = this.free!;
    // direzione "avanti" dall'azimut della camera: stabile anche se la camera è vicina o sopra la testa
    const az = this.controls.getAzimuthalAngle();
    const fwd = new THREE.Vector2(-Math.sin(az), -Math.cos(az));
    // la camera segue lo spostamento dall'ultimo frame (anche teletrasporti)
    const before = this.freeLast ?? f.pos.clone();
    const pose = f.update(dt, this.input, fwd);
    this.freeLast = f.pos.clone();
    this.aimSun(f.pos.x, f.pos.y);
    this.input.jump = false;
    const m = this.man;
    m.root.position.set(f.pos.x, 0, f.pos.y);
    m.applyPose(pose);
    m.root.updateMatrixWorld(true);
    if (f.seat !== null) m.root.position.y = f.seat - m.surfaceMinY(new Set(['pelvis']));
    else m.root.position.y = (f.onBelt ? 0.16 : 0) - m.surfaceMinY() + f.jumpY;
    m.root.updateMatrixWorld(true);
    // la camera segue
    const dx = f.pos.x - before.x, dz = f.pos.y - before.y;
    this.camera.position.x += dx; this.camera.position.z += dz;
    this.camShown.x += dx; this.camShown.z += dz;
    this.controls.target.x += dx; this.controls.target.z += dz;
    // il gatto (se convinto) segue
    const cat = this.gym.cat;
    if (cat && this.gym.flags.catFollow) {
      const tx = f.pos.x - Math.sin(f.heading) * 0.9, tz = f.pos.y - Math.cos(f.heading) * 0.9;
      const k = Math.min(1, dt * 2.5);
      cat.position.x += (tx - cat.position.x) * k; cat.position.z += (tz - cat.position.z) * k; cat.position.y += (0.02 - cat.position.y) * k;
      cat.rotation.y = Math.atan2(f.pos.x - cat.position.x, f.pos.y - cat.position.z) - Math.PI / 2;
    }
  }

  /** Posa libera in piedi (o seduto) nel punto di riposo, appoggiata al pavimento. */
  private solveIdle(pose: Pose) {
    const m = this.man;
    m.root.position.set(0, 0, 0);
    m.applyPose(pose);
    m.root.updateMatrixWorld(true);
    const v = this.v2;
    // ancora: a metà fra piedi e testa, così anche da sdraiato resta nel punto di riposo
    const a = m.probeWorld('heelL').add(m.probeWorld('heelR', v)).add(m.probeWorld('toeL', v)).add(m.probeWorld('toeR', v)).multiplyScalar(0.25);
    a.lerp(m.probeWorld('head', v), 0.5);
    m.root.position.set(this.idleSpot.x - a.x, 0, this.idleSpot.y - a.z);
    m.root.updateMatrixWorld(true);
    m.root.position.y = this.floorY - m.surfaceMinY() + (pose.liftY ?? 0) / 100;
    m.root.updateMatrixWorld(true);
  }

  /** A riposo gli attrezzi impugnati finiscono a terra accanto ai piedi. */
  private putDown(down: boolean) {
    const def = this.def!;
    const p = def.prop ?? 'none';
    const x = this.idleSpot.x, z = this.idleSpot.y;
    this.man.showProp(down ? 'none' : p, def.propHand);
    this.floorDumbbells.visible = down && (p === 'dumbbells' || p === 'dumbbells-neutral' || p === 'dumbbell-1');
    this.floorDumbbells.children[1].visible = p !== 'dumbbell-1';
    this.props.dumbbell.rotation.z = 0;
    this.floorDumbbells.position.set(x + 0.38, this.floorY, z + 0.15);
    this.bands.forEach((b, i) => (b.visible = !down && !!def.band && i < def.band.length));
    if (!down) return;
    if (p === 'barbell') { this.props.barbell.position.set(def.furniture ? this.furnitureBox.min.x - 0.45 : x + 0.75, this.floorY + 0.2, z); this.props.barbell.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); }
    if (p === 'dumbbell-goblet') { this.props.dumbbell.position.set(x + 0.4, this.floorY + 0.075, z + 0.2); this.props.dumbbell.rotation.z = Math.PI / 2; }
    if (p === 'kettlebells') { this.props.kettlebell2.position.set(x + 0.4, this.floorY + 0.28, z - 0.08); this.props.kettlebell2.quaternion.identity(); }
    if (p === 'kettlebell' || p === 'kettlebells' || p === 'kettlebell-goblet' || p === 'kettlebell-1') { this.props.kettlebell.position.set(x + 0.4, this.floorY + 0.28, z + 0.2); this.props.kettlebell.quaternion.identity(); }
    if (p === 'medball') this.props.medball.position.set(x + 0.4, this.floorY + 0.12, z + 0.25);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.gym.dispose();
    this.ro.disconnect();
    this.controls.dispose();
    // libera GPU: geometrie, materiali, texture e il contesto stesso (il browser ne tiene pochi attivi)
    const mats = new Set<THREE.Material>();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => mats.add(x));
    });
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

export { PAL };

export interface IdleState { seed: number; time: number; celebrate?: boolean; special?: string }

function makeDumbbell() {
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), toon(PAL.prop));
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const e of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), toon(PAL.prop));
    plate.rotation.z = Math.PI / 2;
    plate.position.x = e * 0.07;
    g.add(plate);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

/** Manubrio grande tenuto in verticale con due mani (goblet, french press). */
function makeBigDumbbell() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 8), toon(PAL.prop)));
  for (const e of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.065, 12), toon(PAL.prop));
    plate.position.y = e * 0.085;
    g.add(plate);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

function makeBottle() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 8), toon(0x41a6f6));
  body.position.y = 0.03;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.05, 6), toon(0xf4f4f4));
  cap.position.y = -0.1;
  const inner = new THREE.Group();
  inner.rotation.x = BOTTLE_TILT;
  inner.add(body, cap);
  g.add(inner);
  return g;
}
const BOTTLE_TILT = -1.9;

// ------------------------------------------------------------ attrezzi

function makeBarbell() {
  const g = new THREE.Group();
  const steel = toon(0x94b0c2);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 8), steel);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const e of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8), steel);
    sleeve.rotation.z = Math.PI / 2;
    sleeve.position.x = e * 0.72;
    g.add(sleeve);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16), toon(0xb13e53));
    plate.rotation.z = Math.PI / 2;
    plate.position.x = e * 0.6;
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 14), toon(0x333c57));
    p2.rotation.z = Math.PI / 2;
    p2.position.x = e * 0.645;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8), toon(0xffcd75));
    collar.rotation.z = Math.PI / 2;
    collar.position.x = e * 0.68;
    g.add(plate, p2, collar);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

function makeKettlebell() {
  const g = new THREE.Group();
  const iron = toon(0x333c57);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 6, 14), iron);
  handle.position.y = -0.055;
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), iron);
  bell.scale.y = 0.92;
  bell.position.y = -0.18;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.096, 0.03, 14), toon(0xef7d57));
  band.position.y = -0.15;
  g.add(handle, bell, band);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

function makeMedball() {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), toon(0x5d275d));
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.121, 0.008, 4, 18), toon(0xffcd75));
  g.add(ball, seam);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

function makeBench() {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 1.2), toon(0xb13e53));
  pad.position.y = BENCH_H - 0.04;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 1.05), toon(0x333c57));
  frame.position.y = BENCH_H - 0.105;
  g.add(pad, frame);
  for (const z of [-0.45, 0.45]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, BENCH_H - 0.12, 0.06), toon(0x333c57));
    leg.position.set(0, (BENCH_H - 0.12) / 2, z);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.07), toon(0x333c57));
    foot.position.set(0, 0.02, z);
    g.add(leg, foot);
  }
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

/** Sedia (appoggio per la mano): seduta alta CHAIR_H, schienale verso +z. */
/** Telaio di una porta: due montanti (spostati a misura) e l'architrave. */
function makeDoor() {
  const g = new THREE.Group();
  const wood = toon(0x8b5a2b), light = toon(0xc28a52);
  for (let i = 0; i < 2; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.15, 0.16), wood);
    post.position.y = 1.075;
    g.add(post);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.16), light);
  top.position.y = 2.2;
  g.add(top);
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

/** Pezzo di parete liscia: la faccia utile è a z = 0. */
function makeWall() {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.BoxGeometry(2, 2.3, 0.1), toon(0xe0c097));
  panel.position.set(0, 1.15, -0.05);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2, 0.1, 0.11), toon(0x566c86));
  skirt.position.set(0, 0.05, -0.05);
  g.add(panel, skirt);
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

function makeChair() {
  const g = new THREE.Group();
  const wood = toon(0xc28a52), dark = toon(0x8b5a2b);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), wood);
  seat.position.y = CHAIR_H - 0.02;
  g.add(seat);
  for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, CHAIR_H - 0.04, 0.035), dark);
    leg.position.set(x, (CHAIR_H - 0.04) / 2, z);
    g.add(leg);
    if (z > 0) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.45, 0.035), dark);
      post.position.set(x, CHAIR_H + 0.225, z);
      g.add(post);
    }
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.03), wood);
  back.position.set(0, CHAIR_H + 0.36, 0.18);
  g.add(back);
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

/** Box pliometrico di altezza 1 (scalato in y). */
function makeBox() {
  const g = new THREE.Group();
  const wood = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.42), toon(0xc28a52));
  wood.position.y = 0.5;
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.02, 0.44), toon(0x5d275d));
  top.position.y = 0.99;
  g.add(wood, top);
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}
