// Scena 3D: rendering a bassa risoluzione (pixel art), orbit control, pavimento, ancoraggio a terra.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Mannequin, PAL, toon, type MuscleId } from './mannequin';
import { lerpPose, mirrorPose, type ExerciseDef } from './exercises';
import type { Pose } from './mannequin';

const ARM_GROUPS = ['upperArmL', 'upperArmR', 'forearmL', 'forearmR', 'handL', 'handR', 'elbowL', 'elbowR'];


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
  driver?: () => { t: number; intensity: number; mirror?: boolean };

  /** pixel: dimensione di un "pixel" logico in px CSS (1 = risoluzione piena). */
  constructor(private host: HTMLElement, private pixel = 2) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    const cv = this.renderer.domElement;
    cv.className = 'stage-canvas';
    host.appendChild(cv);

    this.scene.background = new THREE.Color(0x29366f);
    this.scene.fog = new THREE.Fog(0x29366f, 6, 14);

    this.scene.add(new THREE.HemisphereLight(0xf4f4f4, 0x333c57, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2.5, 5, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -2; sc.right = sc.top = 2; sc.near = 0.5; sc.far = 12;
    this.scene.add(sun);
    // controluce fredda: stacca la silhouette dallo sfondo
    const rim = new THREE.DirectionalLight(0x73eff7, 0.9);
    rim.position.set(-3, 2.5, -4);
    this.scene.add(rim);

    // pavimento a scacchi (texture "nearest" = pixel netti)
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d')!;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? '#3b5dc9' : '#41a6f6';
      g.fillRect(x, y, 1, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 24), new THREE.MeshToonMaterial({ map: tex }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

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

    this.scene.add(this.man.root);

    this.controls = new OrbitControls(this.camera, cv);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 9;
    this.controls.maxPolarAngle = Math.PI * 0.495;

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

  setExercise(def: ExerciseDef, primary: MuscleId[], secondary: MuscleId[], resetView = true) {
    const changed = this.def?.id !== def.id;
    this.def = def;
    this.primary = new Set(primary);
    this.secondary = new Set(secondary);
    this.man.showProp(def.prop ?? 'none');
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
    this.exclude = def.plantHands || def.hang ? new Set(ARM_GROUPS) : null;

    // 1) centro orizzontale: l'ancora resta ferma, il corpo (posa intermedia) è centrato sull'origine
    this.anchorTarget.set(0, 0, 0);
    this.solve(lerpPose(def.a, def.b, 0.5), false);
    const mid = this.man.surfaceBox().getCenter(new THREE.Vector3());
    this.anchorTarget.set(-mid.x, 0, -mid.z);

    // 2) bersagli delle mani: dalla posa B (braccia distese) appoggiate al pavimento / alla sbarra
    if (def.plantHands || def.hang) {
      this.solve(def.b, false);
      for (const side of ['L', 'R'] as const) {
        const h = this.man.probeWorld('hand' + side);
        this.handTarget[side].set(h.x, def.hang ? def.hang.bar : this.floorY + 0.03, h.z);
      }
      if (def.hang) for (const side of ['L', 'R'] as const) this.handTarget[side].set((side === 'L' ? 1 : -1) * 0.28, def.hang.bar - 0.01, 0.02);
    }

    if (resetView) {
      const box = new THREE.Box3();
      for (const t of [0, 0.5, 1]) {
        this.solve(lerpPose(def.a, def.b, t), true);
        box.union(this.man.surfaceBox());
      }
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
  private mirror = false;

  private anchorWorld(): THREE.Vector3 {
    const m = this.man;
    const v = new THREE.Vector3();
    switch (this.def!.anchor) {
      case 'feet': return m.probeWorld('heelL').add(m.probeWorld('heelR', v)).add(m.probeWorld('toeL', v)).add(m.probeWorld('toeR', v)).multiplyScalar(0.25);
      case 'toes': return m.probeWorld('toeL').add(m.probeWorld('toeR', v)).multiplyScalar(0.5);
      case 'footL': return m.probeWorld('heelL').add(m.probeWorld('toeL', v)).multiplyScalar(0.5);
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
  private solve(pose: Pose, ik: boolean) {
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
        return m.surfaceMinY(this.contactA) - m.surfaceMinY(this.contactB);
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
    } else {
      m.root.updateMatrixWorld(true);
      m.root.position.y = this.floorY - m.surfaceMinY(null, this.exclude);
    }
    m.root.updateMatrixWorld(true);

    if (ik && (def.plantHands || def.hang)) {
      const pole = def.plantHands ?? def.hang!.pole;
      for (const side of ['L', 'R'] as const) {
        m.solveArmIK(side, this.handTarget[side], new THREE.Vector3(side === 'L' ? pole[0] : -pole[0], pole[1], pole[2]));
      }
    }
  }

  resetView() {
    if (this.def) this.setExercise(this.def, [...this.primary], [...this.secondary], true);
  }

  private frame() {
    if (this.driver) {
      const s = this.driver();
      this.t = s.t;
      this.intensity = s.intensity;
      this.mirror = !!s.mirror;
    }
    if (this.def) {
      const b = this.mirror && this.def.alternate ? mirrorPose(this.def.b) : this.def.b;
      this.solve(lerpPose(this.def.a, b, this.t), true);
    }
    this.man.setMuscles(this.primary, this.secondary, this.intensity, performance.now() / 1000);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { PAL };
