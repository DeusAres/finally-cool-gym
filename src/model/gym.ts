// Palestra open space attorno al manichino: stanza enorme, arredi, finestre con il cielo dell'ora
// reale e qualche oggetto che reagisce al tap. La geometria statica è unita per materiale
// (pochi draw call), gli oggetti animati/interattivi restano mesh separati.

import * as THREE from 'three';
import type { Mannequin } from './mannequin';
import { Batch, canvasTex, D, FOG, FONT, glow, group, H, M, mesh, rng, SAY, sprite, text, W, type V } from './gfx';
import { installEggs } from './eggs';
import { unlock } from '../achievements';

export interface EggEvent { sfx?: string; msg?: string; ach?: string | false; notes?: [number, number, number][] }

// ------------------------------------------------------------ palestra

interface Tween { t0: number; dur: number; fn: (p: number) => void; end?: () => void }

export class Gym {
  readonly root = new THREE.Group();
  now = new Date();
  time = 0;
  tweens: Tween[] = [];
  updaters: ((t: number, dt: number) => void)[] = [];
  party = false;
  partyLights: THREE.PointLight[] = [];
  hemi?: THREE.HemisphereLight;
  hemiBase = 1.1;
  ufoAt = -1;
  windowTaps: number[] = [];
  ev: Record<string, () => EggEvent> = {};
  lastEv = '';
  lamps: THREE.Mesh[] = [];
  starAt = -99;
  rainbowAt = -99;
  static active = new Set<Gym>();
  /** Ostacoli per la modalità esplora: rettangoli [x0, z0, x1, z1]. */
  colliders: [number, number, number, number][] = [];
  /** Zone che reagiscono quando il manichino ci entra (modalità esplora). */
  zones: { x: number; z: number; r: number; enter: () => void; leave?: () => void; inside?: boolean }[] = [];
  /** Parole segrete digitate da tastiera. */
  words: Record<string, () => void> = {};
  flags: Record<string, boolean> = {};
  skyHooks: ((g: CanvasRenderingContext2D, t: number, w: number) => void)[] = [];
  hourOverride: number | null = null;
  /** Limiti camminabili (la stanza segreta li allarga). */
  bounds = { minX: -W + 0.35, maxX: W - 0.35, minZ: -D + 0.35, maxZ: D - 0.35 };
  onEmote?: (id: string) => void;
  onJump?: () => void;
  frontDoors: THREE.Mesh[] = [];
  /** Esplora: posizione del manichino (x, z), camera, aree per il braccio della camera, sedute. */
  player?: THREE.Vector2;
  cam?: THREE.Camera;
  regions: { x0: number; x1: number; z0: number; z1: number; y1: number }[] = [];
  seats: { x0: number; z0: number; x1: number; z1: number; seat: number; heading: number; x: number; z: number; emote: string; ach?: string; msg?: string }[] = [];
  exitDoor?: THREE.Object3D;
  puff?: (pos: THREE.Vector3, color: number, n?: number, spread?: number, life?: number, up?: number) => void;
  scene: THREE.Scene;
  staffDoor?: THREE.Group;
  cat?: THREE.Group;
  catFur?: THREE.MeshToonMaterial;
  wodTex?: THREE.CanvasTexture & { redraw: () => void };

  emit: (e: EggEvent) => void;

  constructor(scene: THREE.Scene, readonly man: Mannequin, out: (e: EggEvent) => void) {
    this.emit = (e) => { if (e.ach) unlock(e.ach); out(e); };
    this.scene = scene;
    try { this.flags.autoOpen = parseInt(localStorage.getItem('fcg.reps') ?? '0') >= 100 && localStorage.getItem('fcg.doorSeen') === '1'; } catch { /* */ }
    scene.background = new THREE.Color(FOG);
    scene.fog = new THREE.Fog(FOG, 9, 34);
    scene.add(this.root);
    scene.traverse((o) => { if (o instanceof THREE.HemisphereLight) { this.hemi = o; this.hemiBase = o.intensity; } });
    const qs = new URLSearchParams(location.search);
    const fake = qs.get('date'); // utile per provare le stagioni: ?date=2026-10-31T21:00
    if (fake && !Number.isNaN(Date.parse(fake))) this.now = new Date(fake);

    const b = new Batch();
    this.room(b);
    this.freeWeights(b);
    this.cardio(b);
    this.strength(b);
    this.functional(b);
    this.lounge(b);
    this.walls(b);
    this.seasonal(b);
    installEggs(this, b);
    b.build(this.root);

    Gym.active.add(this);
    this.man.setGold(Gym.gold);
  }

  // ---------------------------------------------------------- stato globale "dorato"
  static get gold() { try { return localStorage.getItem('fcg.gold') === '1'; } catch { return false; } }
  static set gold(v: boolean) {
    try { localStorage.setItem('fcg.gold', v ? '1' : '0'); } catch { /* niente storage */ }
    for (const g of Gym.active) g.man.setGold(v);
  }
  toggleGold() {
    Gym.gold = !Gym.gold;
    this.emit({ ach: Gym.gold && 'gold', sfx: 'power', msg: Gym.gold ? '✦ MODALITÀ LEGGENDA ✦' : 'Di nuovo mortale.' });
  }

  dispose() { Gym.active.delete(this); }
  ach(id: string) { unlock(id); }

  get hour() { return this.hourOverride ?? this.now.getHours() + this.now.getMinutes() / 60; }
  get month() { return this.now.getMonth() + 1; }
  get day() { return this.now.getDate(); }
  get night() { return this.hour < 6.5 || this.hour >= 20; }

  tween(dur: number, fn: (p: number) => void, end?: () => void) {
    this.tweens.push({ t0: this.time, dur, fn, end });
  }

  /** Rende "toccabile" un oggetto. */
  tappable(o: THREE.Object3D, fn: (p: THREE.Vector3) => void) {
    o.userData.tap = fn;
    return o;
  }

  tap(obj: THREE.Object3D, point: THREE.Vector3) {
    for (let p: THREE.Object3D | null = obj; p; p = p.parent) {
      if (p.userData.tap) { p.userData.tap(point); return; }
    }
  }

  update(t: number, cam: THREE.Camera) {
    this.cam = cam;
    const dt = this.time ? Math.min(0.1, t - this.time) : 0;
    this.time = t;
    if (!new URLSearchParams(location.search).get('date')) this.now = new Date();
    for (const u of this.updaters) u(t, dt);
    this.tweens = this.tweens.filter((tw) => {
      const p = Math.min(1, (t - tw.t0) / tw.dur);
      tw.fn(p);
      if (p >= 1) { tw.end?.(); return false; }
      return true;
    });
  }

  // ---------------------------------------------------------- stanza

  room(b: Batch) {
    // pavimento in gomma a piastrelle (texture con mipmap "nearest" per non sfarfallare)
    const r = rng(7);
    const floorTex = canvasTex(32, 32, (g) => {
      g.fillStyle = '#2b3150'; g.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 60; i++) { g.fillStyle = r() < 0.5 ? '#343b5e' : '#262b47'; g.fillRect(Math.floor(r() * 32), Math.floor(r() * 32), 1, 1); }
      g.fillStyle = '#20253d'; g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32);
    });
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(W, D);
    floorTex.minFilter = THREE.NearestMipmapNearestFilter;
    floorTex.generateMipmaps = true;
    const floor = mesh(new THREE.PlaneGeometry(W * 2, D * 2), new THREE.MeshToonMaterial({ map: floorTex }), [0, -0.004, 0], this.root, [-Math.PI / 2, 0, 0]);
    floor.receiveShadow = true;

    // pedana centrale a scacchi
    const chk = canvasTex(8, 8, (g) => {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#3b5dc9' : '#41a6f6'; g.fillRect(x, y, 1, 1); }
    });
    chk.wrapS = chk.wrapT = THREE.RepeatWrapping;
    chk.repeat.set(2.5, 2.5);
    const plat = mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshToonMaterial({ map: chk }), [0, 0, 0], this.root, [-Math.PI / 2, 0, 0]);
    plat.receiveShadow = true;
    b.box([5.2, 0.012, 0.1], [0, 0.002, 2.55], 0xffcd75);
    b.box([5.2, 0.012, 0.1], [0, 0.002, -2.55], 0xffcd75);
    b.box([0.1, 0.012, 5.2], [2.55, 0.002, 0], 0xffcd75);
    b.box([0.1, 0.012, 5.2], [-2.55, 0.002, 0], 0xffcd75);

    // pareti, soffitto, battiscopa
    b.box([W * 2, H, 0.3], [0, H / 2, -D - 0.15], 0x4a5470);
    // parete d'ingresso con il vano della porta (x ±1.1, h 2.6)
    b.box([W - 1.1, H, 0.3], [-(W + 1.1) / 2, H / 2, D + 0.15], 0x4a5470);
    b.box([W - 1.1, H, 0.3], [(W + 1.1) / 2, H / 2, D + 0.15], 0x4a5470);
    b.box([2.2, H - 2.6, 0.3], [0, 2.6 + (H - 2.6) / 2, D + 0.15], 0x4a5470);
    b.box([0.3, H, D * 2], [-W - 0.15, H / 2, 0], 0x515c7a);
    // parete destra con il vano della porta staff (z -8.95..-8.05, h 2.1)
    b.box([0.3, H, D - 8.95], [W + 0.15, H / 2, (-D - 8.95) / 2], 0x515c7a);
    b.box([0.3, H, D + 8.05], [W + 0.15, H / 2, (D - 8.05) / 2], 0x515c7a);
    b.box([0.3, H - 2.1, 0.9], [W + 0.15, 2.1 + (H - 2.1) / 2, -8.5], 0x515c7a);
    b.box([0.32, 0.05, 0.9], [W + 0.15, -0.02, -8.5], 0x5d275d);
    b.box([W * 2, 0.3, D * 2], [0, H + 0.15, 0], 0x1a1c2c);
    b.box([W * 2, 1.1, 0.05], [0, 0.55, -D + 0.02], 0x333c57);
    b.box([0.05, 1.1, D - 8.95], [W - 0.02, 0.55, (-D - 8.95) / 2], 0x333c57);
    b.box([0.05, 1.1, D + 8.05], [W - 0.02, 0.55, (D - 8.05) / 2], 0x333c57);
    b.box([0.05, 1.1, D * 2], [-W + 0.02, 0.55, 0], 0x333c57);
    for (const s of [-1, 1]) b.box([W - 1.1, 1.1, 0.05], [s * (W + 1.1) / 2, 0.55, D - 0.02], 0x333c57);

    // pilastri e travi
    for (const x of [-7.5, 7.5]) for (const z of [-5.5, 5.5]) {
      b.box([0.6, H, 0.6], [x, H / 2, z], 0x566c86);
      b.box([0.8, 1.4, 0.8], [x, 0.7, z], 0x333c57);
      b.box([0.82, 0.12, 0.82], [x, 1.4, z], 0xffcd75);
    }
    for (const x of [-7.5, 0, 7.5]) b.box([0.4, 0.5, D * 2], [x, H - 0.25, 0], 0x333c57);
    for (const z of [-5.5, 5.5]) b.box([W * 2, 0.5, 0.4], [0, H - 0.25, z], 0x333c57);
    // condotti dell'aria
    for (const x of [-13.2, 13.2]) {
      b.cyl(0.35, D * 2, [x, H - 0.7, 0], 0x94b0c2, [Math.PI / 2, 0, 0], 12);
      for (let z = -9; z <= 9; z += 3) b.cyl(0.38, 0.08, [x, H - 0.7, z], 0x566c86, [Math.PI / 2, 0, 0], 12);
    }

    // pannelli luminosi
    const lamp = glow(0xf4f4f4);
    const lampGeo = new THREE.BoxGeometry(2.4, 0.06, 0.5);
    for (const x of [-11.2, -3.75, 3.75, 11.2]) for (const z of [-8.2, -2.7, 2.7, 8.2]) {
      this.lamps.push(mesh(lampGeo, lamp, [x, H - 0.53, z], this.root));
      for (const dx of [-1, 1]) b.cyl(0.006, 0.5, [x + dx, H - 0.25, z], 0x1a1c2c, undefined, 3);
    }
  }

  // ---------------------------------------------------------- zona pesi liberi (sinistra)

  freeWeights(b: Batch) {
    // specchi
    const mirrorTex = canvasTex(64, 32, (g, w, h) => {
      const ghost = this.hour >= 3 && this.hour < 4;
      g.fillStyle = '#86a0b6'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#a9c0d0';
      for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(8 + i * 16, 0); g.lineTo(14 + i * 16, 0); g.lineTo(6 + i * 16, h); g.lineTo(0 + i * 16, h); g.fill(); }
      if (ghost) {
        g.fillStyle = 'rgba(244,244,244,0.75)';
        g.beginPath(); g.arc(40, 13, 4, Math.PI, 0); g.lineTo(44, 22); g.lineTo(42, 20); g.lineTo(40, 22); g.lineTo(38, 20); g.lineTo(36, 22); g.fill();
        g.fillStyle = '#1a1c2c'; g.fillRect(38, 12, 1, 2); g.fillRect(41, 12, 1, 2);
      }
    });
    const mirror = mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshBasicMaterial({ map: mirrorTex }), [-W + 0.125, 1.75, -1], this.root, [0, Math.PI / 2, 0]);
    this.tappable(mirror, () => {
      const ghost = this.hour >= 3 && this.hour < 4;
      this.emit(ghost ? { ach: 'ghost', sfx: 'buzz', msg: 'Nello specchio c\'è qualcun altro. Anche lui non salta il leg day.' } : { msg: SAY(['Bella forma.', 'Lo specchio dice: ancora una serie.', 'Postura: approvata.']) });
    });
    b.box([0.06, 2.75, 14.15], [-W + 0.09, 1.75, -1], 0x333c57);

    // rastrelliera manubri
    const rack = new THREE.Group();
    rack.position.set(-W + 1.2, 0, -1);
    this.root.add(rack);
    const colors = [0xb13e53, 0xef7d57, 0xffcd75, 0xa7f070, 0x38b764, 0x257179, 0x3b5dc9, 0x41a6f6, 0x5d275d, 0x333c57];
    for (const tier of [0, 1]) {
      const y = 0.55 + tier * 0.4;
      const x = -W + 1.2 - tier * 0.2;
      b.box([0.5, 0.05, 10], [x, y, -1], 0x333c57, [0, 0, -0.25]);
      for (let i = 0; i < 10; i++) {
        const z = -5.5 + i;
        const s = 0.6 + i * 0.05 + tier * 0.4;
        for (const dz of [-0.2, 0.2]) {
          b.cyl(0.012, 0.16, [x, y + 0.08, z + dz], 0x94b0c2, [Math.PI / 2, 0, 0], 6);
          for (const e of [-1, 1]) b.cyl(0.045 * s, 0.05 * s, [x, y + 0.08, z + dz + e * 0.07], colors[i], [Math.PI / 2, 0, 0], 8);
        }
      }
      for (const z of [-6, 4]) b.box([0.08, y, 0.08], [x, y / 2, z], 0x333c57);
    }
    // il manubrio impossibile
    b.box([0.34, 0.95, 0.44], [-W + 0.95, 0.475, 4.6], 0x5d275d);
    b.box([0.4, 0.04, 0.5], [-W + 0.95, 0.93, 4.6], 0xffcd75);
    const gold = group([-W + 0.95, 1.06, 4.6], this.root);
    const gm = M(0xffcd75);
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), gm, [0, 0, 0], gold, [Math.PI / 2, 0, 0]);
    for (const e of [-1, 1]) mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10), gm, [0, 0, e * 0.14], gold, [Math.PI / 2, 0, 0]);
    const lbl = sprite(canvasTex(32, 12, (g) => text(g, '∞kg', 16, 2, '#1a1c2c', 8, 'center')), 0.22, 0.08);
    lbl.position.set(0.12, 0, 0.2);
    gold.add(lbl);
    this.tappable(gold, () => {
      this.tween(0.5, (p) => (gold.position.y = 1.06 + Math.sin(p * Math.PI) * 0.03 * (1 - p)));
      this.emit({ ach: 'infinite', sfx: 'thud', msg: SAY(['Non si muove. Forse il prossimo anno.', '∞ kg. Riscaldamento consigliato.', 'Il manubrio ti guarda. Tu guardi il manubrio.']) });
    });

    // kettlebell in fila
    for (let i = 0; i < 8; i++) {
      const s = 0.7 + i * 0.08;
      const z = -9.5 + i * 0.46; // davanti allo specchio, nell'angolo
      b.ball(0.1 * s, [-W + 0.8, 0.1 * s, z], i === 7 ? 0xb13e53 : 0x333c57);
      b.add(new THREE.TorusGeometry(0.055 * s, 0.013, 5, 10), 0x566c86, [-W + 0.8, 0.2 * s + 0.04 * s, z], [0, Math.PI / 2, 0]);
    }

    // panche davanti allo specchio, una con un calzino sotto
    for (const z of [-4, 0.5]) this.flatBench(b, [-10, 0, z], Math.PI / 2);
    const sock = group([-10.05, 0.02, 0.55], this.root, 0.7);
    mesh(new THREE.BoxGeometry(0.06, 0.03, 0.16), M(0xf4f4f4), [0, 0, 0], sock);
    mesh(new THREE.BoxGeometry(0.06, 0.031, 0.05), M(0xb13e53), [0, 0, -0.07], sock);
    mesh(new THREE.BoxGeometry(0.06, 0.03, 0.08), M(0xf4f4f4), [0, 0, 0.1], sock, [0, 0.9, 0]);
    this.tappable(sock, () => this.emit({ ach: 'sock', sfx: 'blip', msg: 'Trovato il calzino perso! L\'altro è ancora disperso.' }));

    // rack con dischi a parete
    for (let i = 0; i < 5; i++) {
      const r2 = 0.12 + i * 0.04;
      b.cyl(r2, 0.05, [-W + 0.3, 0.3 + r2, 7.6 + i * 0.07], colors[i * 2], [Math.PI / 2, 0, 0], 14);
    }
  }

  flatBench(b: Batch, pos: V, rotY: number) {
    const [x, , z] = pos;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const P = (lx: number, y: number, lz: number): V => [x + lx * c + lz * s, y, z - lx * s + lz * c];
    b.box([0.3, 0.08, 1.2], P(0, 0.4, 0), 0xb13e53, [0, rotY, 0]);
    b.box([0.06, 0.34, 0.06], P(0, 0.18, 0.45), 0x333c57, [0, rotY, 0]);
    b.box([0.06, 0.34, 0.06], P(0, 0.18, -0.45), 0x333c57, [0, rotY, 0]);
    b.box([0.4, 0.04, 0.07], P(0, 0.02, 0.45), 0x333c57, [0, rotY, 0]);
    b.box([0.4, 0.04, 0.07], P(0, 0.02, -0.45), 0x333c57, [0, rotY, 0]);
  }

  // ---------------------------------------------------------- cardio (fondo, davanti alle finestre)

  cardio(b: Batch) {
    const beltTex = canvasTex(8, 16, (g) => { g.fillStyle = '#1a1c2c'; g.fillRect(0, 0, 8, 16); g.fillStyle = '#333c57'; for (let y = 0; y < 16; y += 4) g.fillRect(0, y, 8, 1); });
    beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping;
    beltTex.repeat.set(1, 4);
    const beltMat = new THREE.MeshToonMaterial({ map: beltTex });
    const screenTex = canvasTex(32, 16, (g) => {
      g.fillStyle = '#1a1c2c'; g.fillRect(0, 0, 32, 16);
      text(g, '42.2', 16, 1, '#a7f070', 8, 'center');
      text(g, 'KM', 16, 9, '#38b764', 6, 'center');
    });
    const hamsterAt = 2;
    for (let i = 0; i < 5; i++) {
      const x = -6 + i * 3;
      const z = -9.2;
      b.box([0.8, 0.15, 1.9], [x, 0.075, z], 0x333c57);
      mesh(new THREE.BoxGeometry(0.6, 0.02, 1.7), beltMat, [x, 0.16, z], this.root);
      for (const sx of [-1, 1]) {
        b.box([0.06, 1.2, 0.06], [x + sx * 0.38, 0.7, z - 0.85], 0x566c86, [-0.25, 0, 0]);
        b.box([0.05, 0.05, 0.5], [x + sx * 0.38, 1.05, z - 0.65], 0x566c86);
      }
      b.box([0.82, 0.32, 0.14], [x, 1.32, z - 1.0], 0x333c57, [-0.4, 0, 0]);
      const scr = mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshBasicMaterial({ map: screenTex }), [x, 1.34, z - 0.92], this.root, [-0.4, 0, 0]);
      this.tappable(scr, () => this.emit({ sfx: 'blip', msg: SAY(['Ritmo: lumaca motivata.', 'Hai corso 42,2 km. Quasi.', 'Pausa idratazione? Pausa idratazione.']) }));
      if (i === hamsterAt) {
        // un piccolo ospite che corre sul tapis roulant
        const h = group([x, 0.18, z + 0.2], this.root);
        mesh(new THREE.SphereGeometry(0.06, 8, 6), M(0xef7d57), [0, 0.04, 0], h).scale.set(1, 0.8, 1.4);
        mesh(new THREE.SphereGeometry(0.04, 8, 6), M(0xef7d57), [0, 0.07, -0.07], h);
        mesh(new THREE.SphereGeometry(0.035, 6, 5), M(0xf4f4f4), [0, 0.03, 0.02], h).scale.set(1, 0.7, 1.2);
        for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.015, 5, 4), M(0xef7d57), [sx * 0.03, 0.11, -0.06], h);
        h.rotation.y = Math.PI;
        let speed = 1;
        this.updaters.push((t) => { h.position.y = 0.18 + Math.abs(Math.sin(t * 14 * speed)) * 0.02; });
        this.ev.hamster = () => { speed = 3.2; this.tween(8, () => {}, () => (speed = 1)); return { sfx: 'squeak', msg: 'Il criceto sul tapis roulant è partito a tutta velocità!' }; };
        this.tappable(h, () => {
          speed = speed > 1 ? 1 : 2.2;
          this.emit({ ach: speed > 1 && 'hamster', sfx: 'squeak', msg: speed > 1 ? 'Il criceto ha visto il tuo ritmo e accelera.' : 'Il criceto rallenta. Rispetta il recupero.' });
        });
      }
    }
    this.updaters.push((t) => { beltTex.offset.y = -t * 1.5; });

    // cyclette e vogatore
    for (const x of [-11, -12.6]) {
      b.box([0.15, 0.08, 1], [x, 0.04, -9], 0x333c57);
      b.box([0.1, 0.9, 0.1], [x, 0.5, -9.3], 0x566c86, [0.3, 0, 0]);
      b.box([0.3, 0.07, 0.3], [x, 0.98, -9.42], 0x1a1c2c);
      b.box([0.1, 1.1, 0.1], [x, 0.6, -8.65], 0x566c86, [-0.25, 0, 0]);
      b.box([0.5, 0.05, 0.08], [x, 1.15, -8.5], 0x566c86);
      b.cyl(0.25, 0.06, [x, 0.3, -8.6], 0x3b5dc9, [0, 0, Math.PI / 2], 12);
    }
    b.box([0.25, 0.1, 2.4], [10, 0.12, -9], 0x566c86);
    for (const z of [-7.95, -9.95]) b.box([0.5, 0.07, 0.1], [10, 0.035, z], 0x333c57);
    b.cyl(0.3, 0.25, [10, 0.31, -10.1], 0x333c57, [0, 0, Math.PI / 2], 14);
    b.box([0.35, 0.08, 0.35], [10, 0.21, -8.6], 0x1a1c2c);
  }

  // ---------------------------------------------------------- forza (destra)

  strength(b: Batch) {
    for (const x of [9, 12]) {
      const z = -5.5 + 2.5;
      for (const dx of [-0.6, 0.6]) for (const dz of [-0.6, 0.6]) b.box([0.08, 2.4, 0.08], [x + dx, 1.2, z + dz], 0x333c57);
      for (const dz of [-0.6, 0.6]) b.box([1.28, 0.08, 0.08], [x, 2.4, z + dz], 0x333c57);
      for (const dx of [-0.6, 0.6]) b.box([0.08, 0.08, 1.28], [x + dx, 2.4, z], 0x333c57);
      b.box([1.4, 0.04, 1.4], [x, 0.02, z], 0x5d275d);
      // bilanciere sui ganci
      b.cyl(0.014, 2.0, [x, 1.4, z + 0.62], 0x94b0c2, [0, 0, Math.PI / 2], 6);
      for (const e of [-1, 1]) b.cyl(0.2, 0.05, [x + e * 0.8, 1.4, z + 0.62], 0xb13e53, [0, 0, Math.PI / 2], 14);
    }
    // albero dei dischi
    b.cyl(0.03, 1.2, [14, 0.6, -0.5], 0x333c57);
    b.box([0.6, 0.04, 0.6], [14, 0.02, -0.5], 0x333c57);
    for (let i = 0; i < 4; i++) {
      b.cyl(0.012, 0.26, [14, 0.32 + i * 0.25, -0.5], 0x566c86, [0, 0, Math.PI / 2], 6);
      for (const sx of [-1, 1]) b.cyl(0.2 - i * 0.03, 0.05, [14 + sx * 0.1, 0.32 + i * 0.25, -0.5], [0xb13e53, 0x3b5dc9, 0xffcd75, 0x38b764][i], [0, 0, Math.PI / 2], 12);
    }
    // macchina ai cavi
    b.box([0.1, 2.5, 0.1], [14, 1.25, 2.4], 0x333c57);
    b.box([0.1, 2.5, 0.1], [14, 1.25, 3.6], 0x333c57);
    b.box([0.1, 0.1, 1.3], [14, 2.5, 3], 0x333c57);
    b.box([0.5, 0.04, 1.3], [14, 0.02, 3], 0x333c57);
    for (const dz of [-0.12, 0.12]) b.cyl(0.01, 2.45, [14, 1.25, 3 + dz], 0x94b0c2, undefined, 4);
    for (let i = 0; i < 12; i++) b.box([0.22, 0.06, 0.3], [14, 0.1 + i * 0.065, 3], i % 2 ? 0x566c86 : 0x333c57);
    b.cyl(0.006, 1.62, [14, 1.65, 3], 0x1a1c2c, undefined, 3);

    // banco pesi olimpico (pedana)
    b.box([2.4, 0.05, 2.4], [11, 0.025, 1.5], 0xc28a52);
    b.box([1.2, 0.052, 2.4], [11, 0.026, 1.5], 0x8b5a2b);
  }

  // ---------------------------------------------------------- funzionale

  functional(b: Batch) {
    // sacco da boxe appeso
    const bag = group([5.5, H - 0.4, 6.2], this.root);
    mesh(new THREE.CylinderGeometry(0.005, 0.005, 3.0, 4), M(0x1a1c2c), [0, -1.1, 0], bag);
    mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.2, 12), M(0xb13e53), [0, -3.2, 0], bag);
    mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.1, 12), M(0x1a1c2c), [0, -2.65, 0], bag);
    let bagV = 0, bagA = 0;
    this.updaters.push((_t, dt) => {
      bagV += -bagA * 4 * dt - bagV * 0.6 * dt;
      bagA += bagV * dt;
      bag.rotation.x = bagA;
    });
    this.ev.bag = () => { bagV += 2.4; return { sfx: 'swish', msg: 'Una corrente d\'aria fa dondolare il sacco.' }; };
    this.tappable(bag, () => { bagV += 1.2; this.emit({ ach: 'punch', sfx: 'thud', msg: Math.random() < 0.25 ? 'Il sacco non ha sentito niente.' : undefined }); });

    // anelli e corda
    const rings = group([2.2, H - 0.4, -6], this.root);
    for (const sx of [-1, 1]) {
      mesh(new THREE.CylinderGeometry(0.01, 0.01, 4.0, 4), M(0xc28a52), [sx * 0.25, -1.6, 0], rings);
      mesh(new THREE.TorusGeometry(0.11, 0.016, 5, 14), M(0x8b5a2b), [sx * 0.25, -3.7, 0], rings);
    }
    let rV = 0, rA = 0;
    this.updaters.push((_t, dt) => { rV += -rA * 2.7 * dt - rV * 0.3 * dt; rA += rV * dt; rings.rotation.x = rA; });
    this.tappable(rings, () => { rV += 0.6; this.emit({ sfx: 'swish' }); });
    b.cyl(0.025, H - 0.4, [-3.5, (H - 0.4) / 2, -7.5], 0xc28a52, undefined, 6);
    b.cyl(0.035, 0.3, [-3.5, 0.15, -7.5], 0x8b5a2b, undefined, 6);

    // box pliometrici
    const pb: [number, number, number][] = [[0.75, 0.6, 0.5], [0.6, 0.5, 0.4], [0.5, 0.4, 0.3]];
    let y = 0;
    for (const [w, h, d] of pb) { b.box([w, h, d], [-5.5, y + h / 2, -3], 0xc28a52, [0, 0.2, 0]); b.box([w + 0.01, 0.02, d + 0.01], [-5.5, y + h, -3], 0x5d275d, [0, 0.2, 0]); y += h; }

    // palle mediche
    for (let i = 0; i < 4; i++) b.ball(0.12 + i * 0.015, [-4.6 + i * 0.35, 0.12 + i * 0.015, -2], [0x5d275d, 0x257179, 0xb13e53, 0x333c57][i]);

    // corde da battaglia (onda morbida)
    for (const sx of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) pts.push(new THREE.Vector3(5 + sx * 0.25 + Math.sin(i * 0.7) * 0.12, 0.04, -1.5 + i * 0.15));
      b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.035, 5), 0x1a1c2c, [0, 0, 0]);
    }
    b.box([0.25, 0.5, 0.25], [5, 0.25, -1.7], 0x333c57);

    // canestro sulla parete destra
    const hoop = group([W - 0.05, 3.05, 6.5], this.root, -Math.PI / 2);
    mesh(new THREE.BoxGeometry(1.8, 1.05, 0.04), M(0xf4f4f4), [0, 0.35, 0], hoop);
    mesh(new THREE.BoxGeometry(0.6, 0.45, 0.045), M(0xb13e53), [0, 0.2, 0], hoop);
    mesh(new THREE.BoxGeometry(0.52, 0.37, 0.05), M(0xf4f4f4), [0, 0.2, 0], hoop);
    mesh(new THREE.TorusGeometry(0.23, 0.012, 4, 16), M(0xef7d57), [0, 0, 0.3], hoop, [Math.PI / 2, 0, 0]);
    mesh(new THREE.CylinderGeometry(0.23, 0.15, 0.35, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xf4f4f4, wireframe: true }), [0, -0.18, 0.3], hoop);
    const ball = mesh(new THREE.SphereGeometry(0.12, 10, 8), M(0xef7d57), [0, 0, 0], this.root);
    ball.visible = false;
    const shoot = (ghost: boolean) => {
      if (ball.visible) return;
      ball.visible = true;
      const from = new THREE.Vector3(9, 1.8, 6.5), to = new THREE.Vector3(W - 0.35, 3.15, 6.5);
      const made = ghost || Math.random() < 0.7;
      if (!made) to.z += 0.35;
      this.tween(1.1, (p) => {
        ball.position.lerpVectors(from, to, p);
        ball.position.y += Math.sin(p * Math.PI) * 1.4;
      }, () => {
        if (ghost) this.emit({ sfx: 'swish' });
        else this.emit(made ? { ach: 'swish', sfx: 'swish', msg: 'SWISH! +2' } : { sfx: 'thud', msg: 'Ferro. Ritenta.' });
        const s = ball.position.clone();
        this.tween(0.6, (p) => { ball.position.set(s.x - p * 0.5, s.y * (1 - p) + 0.12, s.z); }, () => (ball.visible = false));
      });
    };
    this.tappable(hoop, () => shoot(false));
    this.ev.ghostshot = () => { shoot(true); return { msg: 'Laggiù qualcuno di invisibile ha appena tirato a canestro.' }; };

    // palla medica che rotola davanti alla pedana
    const roll = mesh(new THREE.SphereGeometry(0.13, 10, 8), M(0x257179), [0, 0.13, 0], this.root);
    roll.visible = false;
    this.ev.ball = () => {
      roll.visible = true;
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.tween(5, (p) => { roll.position.set(dir * (-7 + p * 14), 0.13, 3.4 + Math.sin(p * 3) * 0.3); roll.rotation.z = -dir * p * 14 / 0.13; }, () => (roll.visible = false));
      return { sfx: 'thud', msg: 'Una palla medica rotola via davanti a te.' };
    };

    // coriandoli sopra il manichino
    const N = 160;
    const cpos = new Float32Array(N * 3), ccol = new Float32Array(N * 3), cvel: number[] = [];
    const pal = [0xb13e53, 0xffcd75, 0xa7f070, 0x41a6f6, 0xef7d57].map((c) => new THREE.Color(c));
    for (let i = 0; i < N; i++) { const c = pal[i % pal.length]; ccol.set([c.r, c.g, c.b], i * 3); }
    const cgeo = new THREE.BufferGeometry();
    cgeo.setAttribute('position', new THREE.BufferAttribute(cpos, 3));
    cgeo.setAttribute('color', new THREE.BufferAttribute(ccol, 3));
    const conf = new THREE.Points(cgeo, new THREE.PointsMaterial({ size: 0.06, vertexColors: true }));
    conf.visible = false;
    conf.frustumCulled = false;
    this.root.add(conf);
    this.ev.confetti = () => {
      conf.visible = true;
      cvel.length = 0;
      for (let i = 0; i < N; i++) { cpos.set([(Math.random() - 0.5) * 3, 3 + Math.random() * 1.5, (Math.random() - 0.5) * 3], i * 3); cvel.push(0.4 + Math.random() * 0.6, Math.random() * 6); }
      this.tween(5, () => {
        for (let i = 0; i < N; i++) { cpos[i * 3 + 1] = Math.max(0.01, cpos[i * 3 + 1] - cvel[i * 2] * 0.016); cpos[i * 3] += Math.sin(this.time * 3 + cvel[i * 2 + 1]) * 0.004; }
        cgeo.attributes.position.needsUpdate = true;
      }, () => (conf.visible = false));
      return { sfx: 'set', msg: 'Dagli spalti qualcuno applaude!' };
    };
  }

  // ---------------------------------------------------------- zona relax, ingresso, servizi

  lounge(b: Batch) {
    // tappeto, divano, tavolino
    b.box([3.2, 0.015, 2.2], [-10.5, 0.008, 8.3], 0x257179);
    b.box([2.4, 0.4, 0.8], [-10.5, 0.2, 9.9], 0x5d275d);
    b.box([2.4, 0.6, 0.25], [-10.5, 0.55, 10.25], 0x5d275d);
    for (const sx of [-1, 1]) b.box([0.25, 0.55, 0.8], [-10.5 + sx * 1.2, 0.28, 9.9], 0x5d275d);
    for (const sx of [-0.55, 0.55]) b.box([1.05, 0.1, 0.65], [-10.5 + sx, 0.45, 9.85], 0x7a3a7a);
    b.box([1.1, 0.06, 0.6], [-10.5, 0.4, 8.2], 0xc28a52);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([0.05, 0.38, 0.05], [-10.5 + sx * 0.5, 0.19, 8.2 + sz * 0.25], 0x8b5a2b);
    b.box([0.25, 0.04, 0.18], [-10.3, 0.45, 8.1], 0xf4f4f4); // rivista

    // gatto che dorme sul divano
    const cat = group([-11.1, 0.52, 9.8], this.root, 0.4);
    const fur = new THREE.MeshToonMaterial({ color: 0xef7d57 });
    this.cat = cat;
    this.catFur = fur;
    mesh(new THREE.SphereGeometry(0.16, 10, 8), fur, [0, 0.06, 0], cat).scale.set(1.2, 0.6, 0.9);
    const head = mesh(new THREE.SphereGeometry(0.09, 10, 8), fur, [0.17, 0.07, 0.05], cat);
    for (const sz of [-1, 1]) mesh(new THREE.ConeGeometry(0.035, 0.07, 4), fur, [0.19, 0.15, 0.05 + sz * 0.045], cat);
    const tail = group([-0.18, 0.04, 0], cat);
    mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.28, 5), fur, [0, 0, 0.14], tail, [Math.PI / 2, 0, 0]);
    const zzzTex = canvasTex(16, 16, (g) => text(g, 'z', 8, 4, '#f4f4f4', 8, 'center'));
    const zzz = sprite(zzzTex, 0.12, 0.12);
    cat.add(zzz);
    let awake = 0;
    this.updaters.push((t) => {
      const breathe = 1 + Math.sin(t * 2) * 0.03;
      cat.children[0].scale.set(1.2, 0.6 * breathe, 0.9);
      tail.rotation.y = awake > t ? Math.sin(t * 10) * 0.6 : Math.sin(t * 0.8) * 0.1;
      head.position.y = awake > t ? 0.13 : 0.07;
      zzz.visible = awake < t;
      const k = (t * 0.4) % 1;
      zzz.position.set(0.25 + k * 0.1, 0.2 + k * 0.3, 0.05);
      zzz.material.opacity = 1 - k;
    });
    let pets = 0;
    this.tappable(cat, () => {
      pets++;
      awake = this.time + 3;
      this.emit(pets % 5 === 0 ? { ach: 'cat', sfx: 'purr', msg: 'Il gatto approva il tuo allenamento. Evento raro.' } : { sfx: 'meow' });
    });

    // pianta che cresce con gli allenamenti completati
    const done = (() => { try { return parseInt(localStorage.getItem('fcg.done') ?? '0') || 0; } catch { return 0; } })();
    const plant = group([2.9, 0, -2.9], this.root);
    const pot = M(0xc28a52);
    mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.35, 10), pot, [0, 0.175, 0], plant);
    const grow = Math.min(done, 30);
    const stemH = 0.25 + grow * 0.06;
    mesh(new THREE.CylinderGeometry(0.02, 0.025, stemH, 5), M(0x38b764), [0, 0.35 + stemH / 2, 0], plant);
    const leaves = 3 + grow;
    const lr = rng(42);
    for (let i = 0; i < leaves; i++) {
      const yy = 0.4 + (i / leaves) * stemH;
      const a = i * 2.4;
      const l = mesh(new THREE.SphereGeometry(0.09, 6, 4), M(i % 3 ? 0x38b764 : 0xa7f070), [Math.cos(a) * 0.12, yy, Math.sin(a) * 0.12], plant);
      l.scale.set(1.3, 0.35, 0.7);
      l.rotation.y = -a;
      l.rotation.z = 0.3 + lr() * 0.3;
    }
    if (done >= 10) mesh(new THREE.SphereGeometry(0.07, 8, 6), M(0xb13e53), [0, 0.38 + stemH, 0], plant); // fiore
    this.tappable(plant, () => this.emit({ ach: done >= 10 && 'flower', sfx: 'blip', msg: done === 0 ? 'Un germoglio. Sembra aspettare qualcosa.' : `Allenamenti completati: ${done}. La pianta ringrazia.` }));

    // altre piante
    for (const [x, z] of [[-14, -10], [14, -10], [-14, 10.3], [-8, 10.3], [8.5, -10.2]]) {
      b.cyl(0.25, 0.5, [x, 0.25, z], 0x8b5a2b, undefined, 8, 0.2);
      for (let i = 0; i < 6; i++) b.ball(0.32, [x + Math.cos(i) * 0.18, 0.75 + i * 0.12, z + Math.sin(i) * 0.18], i % 2 ? 0x38b764 : 0x257179, [1, 0.8, 1]);
    }

    // erogatore d'acqua con paperella
    b.box([0.35, 1.0, 0.35], [-3, 0.5, D - 0.35], 0xf4f4f4);
    b.cyl(0.16, 0.42, [-3, 1.21, D - 0.35], 0x41a6f6, undefined, 10);
    const duck = group([-3, 1.42, D - 0.35], this.root, 2.4);
    mesh(new THREE.SphereGeometry(0.06, 8, 6), M(0xffcd75), [0, 0.04, 0], duck).scale.set(1.2, 0.8, 1);
    mesh(new THREE.SphereGeometry(0.04, 8, 6), M(0xffcd75), [0.05, 0.1, 0], duck);
    mesh(new THREE.BoxGeometry(0.04, 0.015, 0.03), M(0xef7d57), [0.095, 0.095, 0], duck);
    this.tappable(duck, () => {
      this.tween(0.4, (p) => (duck.position.y = 1.42 + Math.sin(p * Math.PI) * 0.15));
      this.emit({ ach: 'duck', sfx: 'squeak' });
    });
    b.cyl(0.05, 0.1, [-2.5, 0.05, D - 0.35], 0x566c86, undefined, 6);

    // distributore automatico
    const vend = group([-W + 0.55, 0, 2 + 3.5], this.root, Math.PI / 2);
    mesh(new THREE.BoxGeometry(1, 1.9, 0.8), M(0xb13e53), [0, 0.95, 0], vend);
    const vtex = canvasTex(24, 32, (g) => {
      g.fillStyle = '#1a1c2c'; g.fillRect(0, 0, 24, 32);
      const cols = ['#a7f070', '#41a6f6', '#ffcd75', '#ef7d57'];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { g.fillStyle = cols[(r + c) % 4]; g.fillRect(2 + c * 5, 2 + r * 7, 3, 5); }
    });
    mesh(new THREE.PlaneGeometry(0.6, 1.1), new THREE.MeshBasicMaterial({ map: vtex }), [-0.1, 1.15, 0.41], vend);
    this.tappable(vend, () => this.emit({ ach: 'vending', sfx: 'glug', msg: SAY(['+10 HP', 'Bevanda isotonica: +1 resistenza.', 'Esaurito. Come te dopo il leg day.']) }));

    // cabinato arcade
    const arc = group([-W + 0.55, 0, 9.4], this.root, Math.PI / 2);
    mesh(new THREE.BoxGeometry(0.75, 1.75, 0.7), M(0x3b5dc9), [0, 0.875, 0], arc);
    mesh(new THREE.BoxGeometry(0.75, 0.25, 0.25), M(0x29366f), [0, 1.0, 0.42], arc, [0.5, 0, 0]);
    mesh(new THREE.BoxGeometry(0.76, 0.2, 0.72), M(0xffcd75), [0, 1.65, 0], arc);
    let coins = 0;
    const scrTex = canvasTex(32, 24, () => {});
    const drawArcade = (t: number) => {
      const g = scrTex.ctx;
      g.fillStyle = '#1a1c2c'; g.fillRect(0, 0, 32, 24);
      if (coins === 0) { if (Math.floor(t * 2) % 2) text(g, 'INSERT', 16, 6, '#ffcd75', 6, 'center'); text(g, 'COIN', 16, 13, '#ffcd75', 6, 'center'); }
      else if (coins < 3) {
        const bx = 16 + Math.sin(t * 3) * 13, by = 12 + Math.sin(t * 4.3) * 9;
        g.fillStyle = '#f4f4f4'; g.fillRect(bx, by, 2, 2);
        g.fillRect(1, by - 3, 1, 6); g.fillRect(30, 12 + Math.sin(t * 4.3 - 0.3) * 8 - 3, 1, 6);
        for (let y = 0; y < 24; y += 3) g.fillRect(16, y, 1, 1);
      } else { text(g, 'HI-SCORE', 16, 5, '#a7f070', 6, 'center'); text(g, 'TU', 16, 13, '#ef7d57', 8, 'center'); }
      scrTex.needsUpdate = true;
    };
    mesh(new THREE.PlaneGeometry(0.55, 0.42), new THREE.MeshBasicMaterial({ map: scrTex }), [0, 1.32, 0.33], arc, [-0.15, 0, 0]);
    let lastA = 0;
    this.updaters.push((t) => { if (t - lastA > 0.1) { lastA = t; drawArcade(t); } });
    this.tappable(arc, () => {
      coins++;
      this.emit(coins === 3 ? { ach: 'arcade', sfx: 'coin', msg: 'NUOVO RECORD! Sei il campione di questa palestra.' } : { sfx: 'coin' });
    });

    // armadietti con il numero 42 che si apre
    for (let i = 0; i < 10; i++) {
      const x = 2 + i * 0.5;
      b.box([0.48, 1.9, 0.45], [x, 0.95, D - 0.25], i % 2 ? 0x3b5dc9 : 0x41a6f6);
      for (let k = 0; k < 3; k++) b.box([0.3, 0.02, 0.02], [x, 1.65 + k * 0.05, D - 0.47], 0x1a1c2c);
      if (i === 7) {
        const door = group([x - 0.23, 0, D - 0.48], this.root);
        mesh(new THREE.BoxGeometry(0.46, 1.86, 0.03), M(0x41a6f6), [0.23, 0.95, 0], door);
        const n = sprite(canvasTex(16, 8, (g) => text(g, '42', 8, 0, '#1a1c2c', 8, 'center')), 0.12, 0.06);
        n.position.set(0.23, 1.5, -0.02);
        door.add(n);
        let open = false;
        this.tappable(door, () => {
          open = !open;
          const from = door.rotation.y, to = open ? 1.6 : 0;
          this.tween(0.4, (p) => (door.rotation.y = from + (to - from) * p));
          if (open) this.emit({ ach: 'locker', sfx: 'blip', msg: SAY(['Dentro c\'è un asciugamano e la risposta a tutto.', 'Un biglietto: "ricordati di respirare".', 'Odore di eroi. E di calzini.']) });
        });
        b.box([0.4, 0.05, 0.3], [x, 1.2, D - 0.25], 0xf4f4f4);
      }
    }
    // panca spogliatoio
    b.box([4.5, 0.06, 0.4], [4.25, 0.45, D - 0.9], 0xc28a52);
    for (const x of [2.3, 6.2]) b.box([0.06, 0.45, 0.35], [x, 0.22, D - 0.9], 0x333c57);

    // reception con campanello e un dinosauro di plastica
    b.box([3, 1.1, 0.8], [10.5, 0.55, 8.5], 0x333c57);
    b.box([3.1, 0.06, 0.9], [10.5, 1.13, 8.5], 0xc28a52);
    b.box([0.5, 0.35, 0.05], [10.9, 1.38, 8.7], 0x1a1c2c);
    b.box([0.08, 0.2, 0.08], [10.9, 1.2, 8.75], 0x1a1c2c);
    const bell = group([10, 1.16, 8.3], this.root);
    mesh(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(0xffcd75), [0, 0, 0], bell);
    mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 10), M(0x333c57), [0, -0.005, 0], bell);
    this.tappable(bell, () => this.emit({ ach: 'bell', sfx: 'ding', msg: SAY(['Arrivo subito! (non arriva nessuno)', 'La reception è chiusa: oggi gestisci tutto tu.']) }));
    const dino = group([11.5, 1.16, 8.3], this.root, -0.6);
    const dm = M(0xa7f070);
    mesh(new THREE.SphereGeometry(0.05, 8, 6), dm, [0, 0.06, 0], dino).scale.set(1.4, 1, 1);
    mesh(new THREE.SphereGeometry(0.035, 8, 6), dm, [0.07, 0.12, 0], dino).scale.set(1.3, 1, 1);
    mesh(new THREE.ConeGeometry(0.025, 0.1, 5), dm, [-0.08, 0.05, 0], dino, [0, 0, Math.PI / 2 + 0.4]);
    for (const sz of [-1, 1]) mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 4), dm, [0, 0.02, sz * 0.03], dino);
    this.tappable(dino, () => {
      this.tween(0.3, (p) => (dino.rotation.z = Math.sin(p * Math.PI * 4) * 0.2));
      this.emit({ ach: 'dino', sfx: 'rawr', msg: 'RAWR. (Anche lui fa le braccine corte.)' });
    });

    // porta d'ingresso e porta "STAFF"
    for (const s of [-1, 1]) b.box([0.1, 2.6, 0.36], [s * 1.05, 1.3, D + 0.13], 0x1a1c2c);
    b.box([2.2, 0.1, 0.36], [0, 2.55, D + 0.13], 0x1a1c2c);
    this.frontDoors = [-1, 1].map((s) => {
      const d = mesh(new THREE.BoxGeometry(0.98, 2.5, 0.06), M(0x257179), [s * 0.5, 1.25, D + 0.05], this.root);
      mesh(new THREE.BoxGeometry(0.04, 0.5, 0.08), M(0x94b0c2), [-s * 0.4, 0, 0], d);
      return d;
    });
    const staff = group([W - 0.06, 0, -8.95], this.root, -Math.PI / 2); // perno sul cardine
    this.staffDoor = staff;
    mesh(new THREE.BoxGeometry(0.88, 2.08, 0.05), M(0x566c86), [0.45, 1.04, 0], staff);
    const sTex = canvasTex(48, 16, (g) => { g.fillStyle = '#ffcd75'; g.fillRect(0, 0, 48, 16); text(g, 'STAFF', 24, 4, '#1a1c2c', 8, 'center'); });
    mesh(new THREE.PlaneGeometry(0.5, 0.17), new THREE.MeshBasicMaterial({ map: sTex }), [0.45, 1.65, 0.03], staff);
    this.tappable(staff, () => this.emit({ ach: 'staff', sfx: 'buzz', msg: 'Accesso negato. Prima 100 squat.' }));

    // interruttore della luce
    const sw = group([1.4, 1.3, D - 0.06], this.root, Math.PI);
    mesh(new THREE.BoxGeometry(0.1, 0.15, 0.02), M(0xf4f4f4), [0, 0, 0], sw);
    const lever = mesh(new THREE.BoxGeometry(0.03, 0.05, 0.03), M(0xb13e53), [0, 0.02, 0.02], sw);
    this.tappable(sw, () => { this.setParty(!this.party); lever.position.y = this.party ? -0.02 : 0.02; });

    // palla da discoteca (nascosta tra le travi)
    const disco = group([0, H - 0.9, 0], this.root);
    mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.4, 4), M(0x1a1c2c), [0, 0.2, 0], disco);
    const dball = mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshLambertMaterial({ color: 0xc0d0e0, flatShading: true }), [0, -0.1, 0], disco);
    const colors = [0xb13e53, 0x41a6f6, 0xa7f070, 0xffcd75];
    for (const c of colors) {
      const l = new THREE.PointLight(c, 0, 9, 1.4);
      l.visible = false;
      this.root.add(l);
      this.partyLights.push(l);
    }
    this.updaters.push((t) => {
      dball.rotation.y = t * (this.party ? 2 : 0.15);
      if (!this.party) return;
      this.partyLights.forEach((l, i) => {
        const a = t * 1.6 + (i * Math.PI) / 2;
        l.position.set(Math.cos(a) * 2.2, 2.2 + Math.sin(t * 2 + i) * 0.4, Math.sin(a) * 2.2);
      });
    });
    this.tappable(disco, () => this.setParty(!this.party));
  }

  setParty(on: boolean, silent = false) {
    this.party = on;
    for (const l of this.partyLights) { l.visible = on; l.intensity = on ? 6 : 0; }
    if (this.hemi) this.hemi.intensity = on ? this.hemiBase * 0.45 : this.hemiBase;
    if (!silent) this.emit(on ? { ach: 'party', sfx: 'disco', msg: '♪ PARTY MODE ♪' } : { sfx: 'blip' });
  }

  /** Evento casuale (durante recuperi e pause). Restituisce l'id dell'evento. */
  randomEvent(seed = Math.random() * 1e9) {
    const extra: Record<string, () => EggEvent> = {
      ufo: () => { this.ufoAt = this.time; return { sfx: 'ufo', msg: 'Guarda fuori dalla finestra…' }; },
      party: () => {
        if (this.party) return { msg: 'La festa continua!' };
        this.setParty(true, true);
        this.tween(7, () => {}, () => this.setParty(false, true));
        return { sfx: 'disco', msg: 'Qualcuno ha toccato l\'interruttore sbagliato…' };
      },
      blackout: () => {
        this.tween(2.2, (p) => {
          const off = Math.floor(p * 9) % 2 === 0 && p < 0.95;
          for (const l of this.lamps) l.visible = !off;
          if (this.hemi && !this.party) this.hemi.intensity = off ? this.hemiBase * 0.25 : this.hemiBase;
        }, () => { for (const l of this.lamps) l.visible = true; if (this.hemi && !this.party) this.hemi.intensity = this.hemiBase; });
        return { sfx: 'buzz', msg: 'Sbalzo di corrente! Tranquillo, il timer non si ferma.' };
      },
      star: () => { this.starAt = this.time; return { sfx: 'ding', msg: 'Una stella cadente! Esprimi un desiderio.' }; },
      rainbow: () => { this.rainbowAt = this.time; return { sfx: 'ding', msg: 'È spuntato un arcobaleno fuori.' }; },
    };
    const all = { ...this.ev, ...extra };
    const keys = Object.keys(all).filter((k) => k !== this.lastEv && !(k === 'star' && !this.night) && !(k === 'rainbow' && this.night));
    let x = Math.floor(seed) >>> 0;
    x = (x * 2654435761) >>> 0;
    const k = keys[x % keys.length];
    this.lastEv = k;
    const e = all[k]();
    this.emit({ ...e, ach: 'ev_' + k });
    return k;
  }

  // ---------------------------------------------------------- pareti: finestre, insegna, orologio, poster

  walls(b: Batch) {
    // finestre sul fondo con il cielo dell'ora reale (un'unica tela divisa tra le finestre)
    const N = 5, ww = 3.6, wh = 3.2, wy = 3.2;
    const skyC = document.createElement('canvas');
    skyC.width = 36 * N; skyC.height = 32;
    const sg = skyC.getContext('2d')!;
    const skyTex: THREE.CanvasTexture[] = [];
    const city = rng(3);
    const buildings: [number, number, number][] = [];
    for (let x = 0; x < skyC.width;) { const w = 6 + Math.floor(city() * 10); buildings.push([x, w, 6 + Math.floor(city() * 14)]); x += w + 1; }
    const snowy = this.month === 12 || this.month <= 2;
    const flakes = Array.from({ length: 70 }, () => [city() * skyC.width, city() * 32, 0.5 + city()]);
    const stars = Array.from({ length: 40 }, () => [Math.floor(city() * skyC.width), Math.floor(city() * 18)]);
    const spooky = (this.month === 10 && this.day >= 25) || (this.month === 11 && this.day <= 2);
    const drawSky = (t: number) => {
      const h = this.hour;
      const grad = sg.createLinearGradient(0, 0, 0, 32);
      const [top, bot] = h < 5.5 || h >= 21 ? ['#0d0f1e', '#29366f'] : h < 7.5 ? ['#3b5dc9', '#ef7d57'] : h < 18 ? ['#3b5dc9', '#73eff7'] : h < 20 ? ['#5d275d', '#ef7d57'] : ['#1a1c2c', '#5d275d'];
      grad.addColorStop(0, top); grad.addColorStop(1, bot);
      sg.fillStyle = grad; sg.fillRect(0, 0, skyC.width, 32);
      if (this.night) {
        sg.fillStyle = '#f4f4f4';
        for (const [x, y] of stars) if ((x * 7 + Math.floor(t * 2)) % 11) sg.fillRect(x, y, 1, 1);
        sg.fillStyle = '#ffcd75'; sg.beginPath(); sg.arc(150, 7, 4, 0, Math.PI * 2); sg.fill();
        sg.fillStyle = top; sg.beginPath(); sg.arc(152, 6, 3.5, 0, Math.PI * 2); sg.fill();
      } else {
        sg.fillStyle = '#ffcd75'; sg.fillRect(20, 4, 5, 5);
        sg.fillStyle = '#f4f4f4';
        for (let i = 0; i < 5; i++) {
          const x = ((i * 47 + t * 2) % (skyC.width + 30)) - 15;
          sg.fillRect(x, 4 + (i % 3) * 4, 14, 3); sg.fillRect(x + 3, 2 + (i % 3) * 4, 7, 2);
        }
      }
      if (spooky) {
        sg.fillStyle = '#1a1c2c';
        for (let i = 0; i < 3; i++) { const x = (t * (8 + i * 3) + i * 60) % skyC.width, y = 6 + i * 4 + Math.sin(t * 6 + i) * 2; sg.fillRect(x - 2, y, 5, 1); sg.fillRect(x, y + 1, 1, 1); if (Math.floor(t * 6 + i) % 2) { sg.fillRect(x - 3, y - 1, 1, 1); sg.fillRect(x + 3, y - 1, 1, 1); } }
      }
      // UFO di passaggio
      if (this.ufoAt >= 0) {
        const p = (t - this.ufoAt) / 9;
        if (p > 1) this.ufoAt = -1;
        else {
          const x = -10 + p * (skyC.width + 20), y = 8 + Math.sin(p * 20) * 2;
          sg.fillStyle = '#a7f070'; sg.fillRect(x - 1, y - 2, 3, 2);
          sg.fillStyle = '#94b0c2'; sg.fillRect(x - 4, y, 9, 2);
          sg.fillStyle = Math.floor(t * 8) % 2 ? '#ffcd75' : '#ef7d57'; sg.fillRect(x - 3, y + 1, 1, 1); sg.fillRect(x + 3, y + 1, 1, 1);
          if (p > 0.45 && p < 0.55) { sg.fillStyle = 'rgba(167,240,112,0.35)'; sg.fillRect(x - 2, y + 2, 5, 30 - y); }
        }
      }
      for (const h of this.skyHooks) h(sg, t, skyC.width);
      // stella cadente / arcobaleno
      if (t - this.starAt < 1.6) {
        const p = (t - this.starAt) / 1.6, x = 30 + p * 110, y = 3 + p * 12;
        sg.fillStyle = '#f4f4f4'; sg.fillRect(x, y, 2, 1);
        sg.fillStyle = 'rgba(244,244,244,0.5)'; for (let k = 1; k < 10; k++) sg.fillRect(x - k * 2, y - k, 2, 1);
      }
      if (t - this.rainbowAt < 12) {
        const cols = ['#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#41a6f6', '#5d275d'];
        sg.globalAlpha = Math.min(1, (12 - (t - this.rainbowAt)) / 2, (t - this.rainbowAt) / 1.5) * 0.8;
        cols.forEach((c, k) => { sg.strokeStyle = c; sg.lineWidth = 1; sg.beginPath(); sg.arc(90, 40, 34 - k, Math.PI, 0); sg.stroke(); });
        sg.globalAlpha = 1;
      }
      // skyline
      for (const [x, w, hh] of buildings) {
        sg.fillStyle = '#1a1c2c'; sg.fillRect(x, 32 - hh, w, hh);
        if (this.night || h > 18) {
          sg.fillStyle = '#ffcd75';
          for (let yy = 32 - hh + 2; yy < 31; yy += 3) for (let xx = x + 1; xx < x + w - 1; xx += 2) if (((xx * 13 + yy * 7) % 5) === 0) sg.fillRect(xx, yy, 1, 1);
        }
      }
      if (snowy) {
        sg.fillStyle = '#f4f4f4';
        for (const f of flakes) { const y = (f[1] + t * 4 * f[2]) % 32; sg.fillRect(Math.floor(f[0] + Math.sin(t + f[1]) * 2), Math.floor(y), 1, 1); }
      }
      for (const tx of skyTex) tx.needsUpdate = true;
    };
    for (let i = 0; i < N; i++) {
      const tx = new THREE.CanvasTexture(skyC);
      tx.magFilter = tx.minFilter = THREE.NearestFilter;
      tx.generateMipmaps = false;
      tx.colorSpace = THREE.SRGBColorSpace;
      tx.repeat.set(1 / N, 1);
      tx.offset.set(i / N, 0);
      skyTex.push(tx);
      const x = (i - (N - 1) / 2) * 5.2;
      const win = mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: tx, fog: false }), [x, wy, -D + 0.01], this.root);
      this.tappable(win, () => {
        const now = this.time;
        this.windowTaps = this.windowTaps.filter((x) => now - x < 4).concat(now);
        if (this.windowTaps.length >= 6 && this.ufoAt < 0) { this.windowTaps = []; this.ufoAt = now; this.emit({ ach: 'contact', sfx: 'ufo', msg: 'Hai chiamato qualcuno?' }); }
      });
      b.box([ww + 0.2, 0.12, 0.2], [x, wy + wh / 2, -D + 0.05], 0x1a1c2c);
      b.box([ww + 0.3, 0.1, 0.35], [x, wy - wh / 2, -D + 0.12], 0x94b0c2);
      for (const sx of [-1, 0, 1]) b.box([0.1, wh, 0.15], [x + sx * ww / 2, wy, -D + 0.05], 0x1a1c2c);
      b.box([ww, 0.06, 0.12], [x, wy + 0.4, -D + 0.05], 0x1a1c2c);
    }
    let lastSky = -1;
    this.updaters.push((t) => {
      if (t - lastSky < 0.15) return;
      lastSky = t;
      // UFO raro: in media una volta ogni pochi minuti (più spesso di notte)
      if (this.ufoAt < 0 && Math.random() < (this.night ? 0.0016 : 0.0005)) this.ufoAt = t;
      drawSky(t);
    });
    // piccione sul davanzale
    const pig = group([5.2, wy - wh / 2 + 0.05, -D + 0.2], this.root);
    const pm = M(0x94b0c2);
    mesh(new THREE.SphereGeometry(0.06, 8, 6), pm, [0, 0.06, 0], pig).scale.set(1.5, 1, 1);
    mesh(new THREE.SphereGeometry(0.035, 8, 6), M(0x566c86), [0.08, 0.12, 0], pig);
    mesh(new THREE.ConeGeometry(0.012, 0.03, 4), M(0xffcd75), [0.12, 0.12, 0], pig, [0, 0, -Math.PI / 2]);
    let pigAway = 0;
    this.updaters.push((t) => {
      if (pigAway > t) { pig.visible = false; return; }
      pig.visible = true;
      pig.position.x = 5.2 + Math.sin(t * 0.3) * 1.4;
      pig.rotation.y = Math.cos(t * 0.3) > 0 ? 0 : Math.PI;
      pig.children[1].position.y = 0.12 + (Math.floor(t * 4) % 2) * 0.012;
    });
    this.ev.pigeon = () => {
      pigAway = this.time + 7;
      const fly = pig.clone();
      this.root.add(fly);
      fly.visible = true;
      const from = new THREE.Vector3(5.2, 1.8, -D + 0.3), to = new THREE.Vector3(-6, 3.5, D - 1);
      fly.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x);
      this.tween(5, (p) => {
        fly.position.lerpVectors(from, to, p);
        fly.position.y = THREE.MathUtils.lerp(from.y, to.y, p) + Math.sin(p * Math.PI) * 0.9;
        fly.scale.y = 1 + Math.sin(this.time * 30) * 0.4;
      }, () => this.root.remove(fly));
      return { sfx: 'coo', msg: 'Un piccione è entrato dalla finestra e ti sorvola!' };
    };
    this.tappable(pig, () => { pigAway = this.time + 20; this.emit({ ach: 'pigeon', sfx: 'coo', msg: 'Il piccione se ne va offeso.' }); });

    // insegna al neon (1 aprile: altra scritta)
    const april = this.month === 4 && this.day === 1;
    const label = april ? 'FINALLY UNCOOL GYM' : 'FINALLY COOL GYM';
    let off = -1;
    const neon = canvasTex(160, 20, (g) => {
      g.fillStyle = '#1a1c2c'; g.fillRect(0, 0, 160, 20);
      g.font = `8px ${FONT}`; g.textBaseline = 'top';
      const total = g.measureText(label).width;
      let x = (160 - total) / 2;
      [...label].forEach((ch, i) => {
        const on = i !== off;
        const c = i < 7 ? '#ef7d57' : i < (april ? 14 : 12) ? '#73eff7' : '#a7f070';
        if (on) { g.shadowColor = c; g.shadowBlur = 4; }
        text(g, ch, x, 6, on ? c : '#333c57', 8);
        g.shadowBlur = 0;
        x += g.measureText(ch).width;
      });
    });
    const sign = mesh(new THREE.PlaneGeometry(8, 1), new THREE.MeshBasicMaterial({ map: neon, fog: false }), [0, 5.6, -D + 0.02], this.root);
    let nextFlick = 3;
    this.updaters.push((t) => {
      if (t > nextFlick) {
        off = off < 0 ? Math.floor(Math.random() * label.length) : -1;
        if (label[off] === ' ') off = -1;
        nextFlick = t + (off < 0 ? 4 + Math.random() * 8 : 0.15 + Math.random() * 0.4);
        neon.redraw();
      }
    });
    this.tappable(sign, () => { off = -1; nextFlick = this.time + 0.05; this.emit({ ach: april && 'uncool', sfx: 'buzz' }); });

    // orologio vero
    const clock = group([-7.8, 5.3, -D + 0.04], this.root);
    mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 20), M(0xf4f4f4), [0, 0, 0], clock, [Math.PI / 2, 0, 0]);
    mesh(new THREE.TorusGeometry(0.45, 0.04, 4, 20), M(0x1a1c2c), [0, 0, 0.02], clock);
    for (let i = 0; i < 12; i++) mesh(new THREE.BoxGeometry(0.03, 0.07, 0.01), M(0x1a1c2c), [Math.sin(i * Math.PI / 6) * 0.37, Math.cos(i * Math.PI / 6) * 0.37, 0.035], clock, [0, 0, -i * Math.PI / 6]);
    const hand = (len: number, w: number, c: number) => {
      const p = group([0, 0, 0.04], clock);
      mesh(new THREE.BoxGeometry(w, len, 0.01), M(c), [0, len / 2 - 0.03, 0], p);
      return p;
    };
    const hh = hand(0.22, 0.04, 0x1a1c2c), mh = hand(0.33, 0.025, 0x1a1c2c), sh = hand(0.36, 0.01, 0xb13e53);
    this.updaters.push(() => {
      const d = this.now;
      const s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
      hh.rotation.z = -h * Math.PI / 6; mh.rotation.z = -m * Math.PI / 30; sh.rotation.z = -s * Math.PI / 30;
    });
    this.tappable(clock, () => {
      const d = this.now;
      const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
      this.emit({ ach: hm === '13:37' ? 'leet' : d.getHours() < 6 && 'night', sfx: 'tick', msg: hm === '13:37' ? 'È un orario molto elite.' : d.getHours() < 6 ? `${hm}. Allenamento notturno: rispetto.` : `${hm}. Ottimo momento per una serie in più.` });
    });

    // poster in pixel art
    const posters: [string[], string, V, number][] = [
      [['SUDA', 'ORA', 'BRILLA', 'DOPO'], '#b13e53', [-W + 0.03, 3.9, -5], Math.PI / 2],
      [['LEG DAY', 'NON SI', 'SALTA'], '#3b5dc9', [-W + 0.03, 3.9, 3], Math.PI / 2],
      [['RESPIRA', 'CONTA', 'RIPETI'], '#257179', [W - 0.03, 3.9, -2], -Math.PI / 2],
      [['1 REP', 'ALLA', 'VOLTA'], '#5d275d', [W - 0.03, 3.9, 10 - 7], -Math.PI / 2],
    ];
    posters.forEach(([lines, bg, pos, ry], idx) => {
      const tex = canvasTex(64, 80, (g) => {
        g.fillStyle = bg; g.fillRect(0, 0, 64, 80);
        g.fillStyle = '#1a1c2c'; g.fillRect(0, 0, 64, 2); g.fillRect(0, 78, 64, 2); g.fillRect(0, 0, 2, 80); g.fillRect(62, 0, 2, 80);
        // omino che solleva
        g.fillStyle = '#f4f4f4';
        g.fillRect(28, 12, 8, 8); g.fillRect(29, 21, 6, 12); g.fillRect(20, 18, 24, 2); g.fillRect(16, 14, 3, 10); g.fillRect(45, 14, 3, 10);
        g.fillRect(27, 33, 3, 10); g.fillRect(34, 33, 3, 10);
        lines.forEach((l, i) => text(g, l, 32, 48 + i * 8, '#ffcd75', l.length > 7 ? 6 : 8, 'center'));
        if (idx === 2) text(g, 'ciao :)', 60, 72, bg === '#257179' ? '#2f8a93' : '#000', 4, 'right'); // quasi invisibile
      });
      const p = mesh(new THREE.PlaneGeometry(1.4, 1.75), new THREE.MeshBasicMaterial({ map: tex }), pos, this.root, [0, ry, 0]);
      this.tappable(p, () => this.emit(idx === 2 ? { ach: 'tiny', sfx: 'blip', msg: 'Hai trovato il messaggio piccolo piccolo. Ciao!' } : { msg: lines.join(' ') + '.' }));
    });

    // lavagna con il WOD
    const wb = canvasTex(96, 56, (g) => {
      g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 96, 56);
      const m = this.month, d = this.day, wd = this.now.getDay();
      if (m === 3 && d === 14) {
        text(g, 'PI DAY', 4, 4, '#b13e53', 8);
        text(g, '3.14 SQUAT', 4, 18, '#3b5dc9', 6);
        text(g, 'π x RIPETI', 4, 27, '#3b5dc9', 6);
        text(g, 'TORTA OK', 4, 36, '#38b764', 6);
      } else if (this.flags.secretWod) {
        text(g, 'SEGRETO', 4, 4, '#5d275d', 8);
        text(g, 'HAI LETTO', 4, 18, '#3b5dc9', 6);
        text(g, 'LA LAVAGNA', 4, 27, '#3b5dc9', 6);
        text(g, 'BRAVO :)', 4, 36, '#38b764', 6);
      } else {
        text(g, wd === 1 ? 'LUNEDI' : wd === 5 ? 'VENERDI' : 'WOD', 4, 4, '#b13e53', 8);
        text(g, wd === 1 ? 'GIORNO' : '10 SQUAT', 4, 18, '#3b5dc9', 6);
        text(g, wd === 1 ? 'DEL PETTO' : '10 PUSH-UP', 4, 27, '#3b5dc9', 6);
        text(g, wd === 5 ? 'GAMBE? NO' : '1 SORRISO', 4, 36, '#38b764', 6);
      }
      text(g, 'x5', 70, 46, '#1a1c2c', 6);
    });
    this.wodTex = wb;
    const board = mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshBasicMaterial({ map: wb }), [W - 0.03, 1.9, -6.5], this.root, [0, -Math.PI / 2, 0]);
    b.box([0.04, 1.5, 2.5], [W - 0.02, 1.9, -6.5], 0x566c86);
    let boardTaps = 0;
    this.tappable(board, () => {
      if (++boardTaps === 10) { this.flags.secretWod = true; wb.redraw(); this.emit({ ach: 'wod', sfx: 'ding', msg: 'La lavagna aveva un altro messaggio.' }); }
      else this.emit({ msg: 'Il WOD di oggi. Il sorriso è obbligatorio.' });
    });

    // mensola con trofeo
    b.box([1.3, 0.05, 0.3], [-7.8, 2.6, -D + 0.15], 0x8b5a2b);
    for (const s of [-1, 1]) b.box([0.04, 0.2, 0.26], [-7.8 + s * 0.5, 2.48, -D + 0.13], 0x8b5a2b);
    const trophy = group([-8.2, 2.625, -D + 0.15], this.root);
    mesh(new THREE.BoxGeometry(0.14, 0.05, 0.14), M(0x333c57), [0, 0.025, 0], trophy);
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), M(0xffcd75), [0, 0.11, 0], trophy);
    mesh(new THREE.CylinderGeometry(0.09, 0.04, 0.14, 10), M(0xffcd75), [0, 0.24, 0], trophy);
    this.tappable(trophy, () => this.emit({ ach: 'trophy', sfx: 'set', msg: 'Trofeo di partecipazione. Meritatissimo.' }));
    for (let i = 0; i < 4; i++) b.box([0.06, 0.24, 0.18], [-7.6 + i * 0.08, 2.745, -D + 0.15], [0xb13e53, 0x3b5dc9, 0x38b764, 0xffcd75][i]);

    // tana del topo nel battiscopa
    const holeTex = canvasTex(16, 12, (g) => { g.fillStyle = '#1a1c2c'; g.beginPath(); g.arc(8, 12, 7, Math.PI, 0); g.fill(); });
    const hole = mesh(new THREE.PlaneGeometry(0.22, 0.16), new THREE.MeshBasicMaterial({ map: holeTex, transparent: true }), [W - 0.06, 0.08, 1.2], this.root, [0, -Math.PI / 2, 0]);
    const mouse = group([W - 0.1, 0, 1.2], this.root, -Math.PI / 2);
    mesh(new THREE.SphereGeometry(0.035, 8, 6), M(0x94b0c2), [0, 0.03, 0], mouse).scale.set(1, 0.8, 1.5);
    for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.014, 5, 4), M(0xef7d57), [sx * 0.02, 0.06, -0.02], mouse);
    mouse.visible = false;
    this.ev.mouse = () => {
      mouse.visible = true;
      this.tween(4.5, (p) => {
        const q = Math.min(1, p * 1.3);
        mouse.position.set(W - 0.1 - q * (W * 2 - 0.4), 0, 1.2 + Math.sin(q * Math.PI) * 2.4);
        mouse.rotation.y = -Math.PI / 2;
      }, () => { mouse.visible = false; mouse.position.set(W - 0.1, 0, 1.2); });
      return { sfx: 'squeak', msg: 'Un topolino attraversa la palestra di corsa!' };
    };
    this.tappable(hole, () => {
      mouse.visible = true;
      this.tween(2.2, (p) => (mouse.position.x = W - 0.1 - Math.sin(p * Math.PI) * 0.18), () => (mouse.visible = false));
      this.emit({ ach: 'mouse', sfx: 'squeak' });
    });
  }

  // ---------------------------------------------------------- stagioni

  seasonal(b: Batch) {
    const m = this.month, d = this.day;
    const xmas = (m === 12) || (m === 1 && d <= 6);
    if (xmas) {
      // albero con luci
      const x = -7.5, z = 8.5;
      b.cyl(0.08, 0.4, [x, 0.2, z], 0x8b5a2b, undefined, 6);
      for (let i = 0; i < 4; i++) b.add(new THREE.ConeGeometry(0.9 - i * 0.2, 0.8, 8), i % 2 ? 0x38b764 : 0x257179, [x, 0.7 + i * 0.5, z]);
      const star = mesh(new THREE.OctahedronGeometry(0.14), glow(0xffcd75), [x, 2.75, z], this.root);
      const bulbs: THREE.Mesh[] = [];
      const cols = [0xb13e53, 0x41a6f6, 0xffcd75, 0xa7f070];
      for (let i = 0; i < 18; i++) {
        const lvl = i / 18, a = i * 2.2;
        const r = 0.85 - lvl * 0.7;
        bulbs.push(mesh(new THREE.SphereGeometry(0.04, 5, 4), new THREE.MeshBasicMaterial({ color: cols[i % 4] }), [x + Math.cos(a) * r, 0.55 + lvl * 1.9, z + Math.sin(a) * r], this.root));
      }
      this.updaters.push((t) => {
        star.rotation.y = t;
        bulbs.forEach((bl, i) => (bl.visible = (Math.floor(t * 2) + i) % 3 !== 0));
      });
      for (const [px, pz, c] of [[-7, 9.1, 0xb13e53], [-8.1, 8.9, 0x3b5dc9], [-7.6, 9.4, 0xffcd75]] as const) {
        b.box([0.35, 0.3, 0.35], [px, 0.15, pz], c);
        b.box([0.37, 0.31, 0.06], [px, 0.155, pz], 0xf4f4f4);
      }
      this.tappable(star, () => this.emit({ ach: 'xmas', sfx: 'ding', msg: 'Buone feste! Il panettone conta come carico.' }));
      // cappellino al manichino
      const hat = new THREE.Group();
      hat.position.set(0, 0.09 + 0.17, -0.01);
      hat.rotation.x = -0.35;
      mesh(new THREE.ConeGeometry(0.095, 0.18, 10), M(0xb13e53), [0, 0.08, 0], hat);
      mesh(new THREE.TorusGeometry(0.09, 0.025, 5, 12), M(0xf4f4f4), [0, -0.005, 0], hat, [Math.PI / 2, 0, 0]);
      mesh(new THREE.SphereGeometry(0.03, 6, 5), M(0xf4f4f4), [0, 0.18, 0], hat);
      this.man.joint3('neck').add(hat);
    }
    if ((m === 10 && d >= 25) || (m === 11 && d <= 2)) {
      const pk = group([-2.5, 0, 3.2], this.root, 0.5);
      mesh(new THREE.SphereGeometry(0.25, 12, 8), M(0xef7d57), [0, 0.2, 0], pk).scale.set(1.2, 0.85, 1.2);
      mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.1, 5), M(0x38b764), [0, 0.43, 0], pk);
      const face = canvasTex(16, 12, (g) => {
        g.fillStyle = '#ffcd75';
        g.beginPath(); g.moveTo(3, 4); g.lineTo(6, 1); g.lineTo(6, 5); g.fill();
        g.beginPath(); g.moveTo(13, 4); g.lineTo(10, 1); g.lineTo(10, 5); g.fill();
        g.fillRect(3, 8, 10, 2); g.fillRect(5, 7, 2, 1); g.fillRect(9, 10, 2, 1);
      });
      mesh(new THREE.PlaneGeometry(0.3, 0.22), new THREE.MeshBasicMaterial({ map: face, transparent: true }), [0, 0.22, 0.301], pk);
      this.tappable(pk, () => this.emit({ ach: 'pumpkin', sfx: 'buzz', msg: 'Dolcetto o squat?' }));
    }
    if (m === 2 && d === 14) {
      const heart = canvasTex(16, 16, (g) => { g.fillStyle = '#b13e53'; g.fillRect(3, 4, 4, 4); g.fillRect(9, 4, 4, 4); g.fillRect(2, 6, 12, 3); g.fillRect(4, 9, 8, 2); g.fillRect(6, 11, 4, 2); });
      for (let i = 0; i < 6; i++) {
        const s = sprite(heart, 0.4, 0.4);
        s.position.set(-4 + i * 1.6, 4.5, -6 + (i % 2) * 2);
        this.root.add(s);
        this.tappable(s, () => this.emit({ ach: 'heart', sfx: 'ding', msg: 'Ama anche il leg day.' }));
        this.updaters.push((t) => (s.position.y = 4.5 + Math.sin(t + i) * 0.2));
      }
    }
  }
}

/** Codice segreto da tastiera (frecce, B, A): attiva/disattiva la finitura dorata. */
export function watchSecretCode(onToggle: (on: boolean) => void) {
  const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
  let i = 0;
  window.addEventListener('keydown', (e) => {
    i = e.code === seq[i] ? i + 1 : e.code === seq[0] ? 1 : 0;
    if (i === seq.length) { i = 0; Gym.gold = !Gym.gold; if (Gym.gold) unlock('gold'); onToggle(Gym.gold); }
  });
}
