// Scena 3D: rendering a bassa risoluzione (pixel art), orbit control, pavimento, ancoraggio a terra.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Mannequin, PAL, toon, type MuscleId } from './mannequin';
import { lerpPose, type ExerciseDef } from './exercises';

const PIXEL = 3; // dimensione di un "pixel" logico in px CSS

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  readonly controls: OrbitControls;
  readonly man = new Mannequin();
  private mat: THREE.Object3D;
  private def: ExerciseDef | null = null;
  private anchorTarget = new THREE.Vector3();
  private primary = new Set<MuscleId>();
  private secondary = new Set<MuscleId>();
  private ro: ResizeObserver;
  private t = 0;
  private intensity = 0;
  private raf = 0;
  /** Chiamata a ogni frame prima del render: deve restituire stato (t 0..1) e intensità muscolare. */
  driver?: () => { t: number; intensity: number };

  constructor(private host: HTMLElement) {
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

    this.scene.add(this.man.root);

    this.controls = new OrbitControls(this.camera, cv);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 7;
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
    this.renderer.setSize(Math.ceil(w / PIXEL), Math.ceil(h / PIXEL), false);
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
    if (!changed && !resetView) return;

    // ancoraggio: il punto di contatto resta fermo, il punto più basso tocca terra
    const anchorOf = (): THREE.Vector3 => {
      const m = this.man;
      const v = new THREE.Vector3();
      switch (def.anchor) {
        case 'feet': return m.probeWorld('heelL').add(m.probeWorld('heelR', v)).add(m.probeWorld('toeL', v)).add(m.probeWorld('toeR', v)).multiplyScalar(0.25);
        case 'toes': return m.probeWorld('toeL').add(m.probeWorld('toeR', v)).multiplyScalar(0.5);
        case 'footL': return m.probeWorld('heelL').add(m.probeWorld('toeL', v)).multiplyScalar(0.5);
        case 'sacrum': return m.probeWorld('sacrum');
        default: return m.probeWorld('pelvis');
      }
    };
    this.man.root.position.set(0, 0, 0);
    let lowest = Infinity;
    const box = new THREE.Box3();
    // con le mani a terra (IK) il riferimento è la posa B, dove le braccia sono distese
    for (const t of def.plantHands ? [1] : [0, 0.5, 1]) {
      this.man.applyPose(lerpPose(def.a, def.b, t));
      const a = anchorOf();
      const pb = this.man.probeBox();
      lowest = Math.min(lowest, pb.min.y - a.y);
      box.union(pb.translate(a.clone().negate()));
      if (def.plantHands) {
        this.handRel.L = this.man.probeWorld('handL').sub(a);
        this.handRel.R = this.man.probeWorld('handR').sub(a);
      }
    }
    // anchorTarget: dove deve stare il punto di ancoraggio nel mondo
    const center = box.getCenter(new THREE.Vector3());
    this.anchorTarget.set(-center.x, -lowest, -center.z);
    this.anchorFn = anchorOf;

    if (resetView) {
      const size = box.getSize(new THREE.Vector3());
      const target = new THREE.Vector3(0, Math.max(0.35, (box.max.y - lowest) * 0.5), 0);
      const dist = Math.max(2.4, Math.max(size.x, size.y, size.z) * 2.3);
      const az = THREE.MathUtils.degToRad(def.view ?? 30);
      this.controls.target.copy(target);
      this.camera.position.set(Math.sin(az) * dist, target.y + dist * 0.28, Math.cos(az) * dist);
      this.controls.update();
    }
  }
  private anchorFn: () => THREE.Vector3 = () => new THREE.Vector3();
  private handRel = { L: new THREE.Vector3(), R: new THREE.Vector3() };

  resetView() {
    if (this.def) this.setExercise(this.def, [...this.primary], [...this.secondary], true);
  }

  private frame() {
    if (this.driver) {
      const s = this.driver();
      this.t = s.t;
      this.intensity = s.intensity;
    }
    if (this.def) {
      this.man.root.position.set(0, 0, 0);
      this.man.applyPose(lerpPose(this.def.a, this.def.b, this.t));
      const a = this.anchorFn();
      this.man.root.position.copy(this.anchorTarget).sub(a);
      const ph = this.def.plantHands;
      if (ph) {
        for (const side of ['L', 'R'] as const) {
          const anchorW = this.anchorTarget.clone();
          const target = anchorW.add(this.handRel[side]);
          this.man.solveArmIK(side, target, new THREE.Vector3(side === 'L' ? ph[0] : -ph[0], ph[1], ph[2]));
        }
      }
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
