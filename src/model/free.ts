// Modalità esplora: il manichino cammina per la palestra (joystick / tastiera), salta, fa emote,
// si siede, scivola... Movimento relativo alla camera, collisioni con rettangoli dell'arredo.

import * as THREE from 'three';
import { lerpPose, P } from './exercises';
import { animPose, IDLE, idleAt, SPECIAL, STAND_POSE } from './idle';
import type { Pose } from './mannequin';
import type { Gym } from './gym';

export interface FreeInput { x: number; y: number; run: boolean; jump: boolean }

const R = 0.28;
const sm = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

export class FreeController {
  pos = new THREE.Vector2(0, 1.2);
  heading = Math.PI; // guarda verso la camera
  speed = 0;
  private phase = 0;
  private stillT = 0;
  private jumpV = 0;
  jumpY = 0;
  private airborne = false;
  private emote: { id: string; t: number; special?: boolean } | null = null;
  private emoteIdx = 0;
  private dist = 0;
  private jumps = 0;
  private corners = new Set<string>();
  private treadT = 0;
  onBelt = false;
  seat: number | null = null;
  private sofaT = 0;

  constructor(private gym: Gym, private ach: (id: string) => void, private say: (msg: string, sfx?: string) => void) {
    gym.player = this.pos;
    try { this.dist = parseFloat(localStorage.getItem('fcg.dist') ?? '0') || 0; this.jumps = parseInt(localStorage.getItem('fcg.jumps') ?? '0') || 0; } catch { /* */ }
  }

  /** Avvia un'emote (null = la prossima della lista). */
  playEmote(id?: string) {
    const list = ['flex', 'dance', 'wave', 'pump', 'stretch', 'toes', 'circles', 'sit', 'crouch'];
    const name = id ?? list[this.emoteIdx++ % list.length];
    this.emote = { id: name, t: 0, special: name in SPECIAL };
    if (name === 'dance' && this.gym.party && this.pos.length() < 1.5) this.ach('dancefloor');
  }

  private last = new THREE.Vector2(NaN, NaN);

  update(dt: number, inp: FreeInput, camFwd: THREE.Vector2): Pose {
    const g = this.gym;
    // teletrasporto (pos cambiata da fuori): ci si alza e si riparte da fermi
    if (this.last.distanceTo(this.pos) > 1.5) { this.seat = null; this.emote = null; this.speed = 0; this.sofaT = 0; }
    // direzione desiderata relativa alla camera
    const right = new THREE.Vector2(-camFwd.y, camFwd.x);
    const dir = camFwd.clone().multiplyScalar(inp.y).addScaledVector(right, inp.x);
    const mag = Math.min(1, dir.length());
    const busy = this.emote && (this.emote.id === 'slip');
    const target = busy ? 0 : mag * (inp.run ? 3.6 : 1.7);
    this.speed += (target - this.speed) * Math.min(1, dt * 8);
    if (mag > 0.1 && !busy) {
      const h = Math.atan2(dir.x, dir.y);
      let d = h - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, dt * 10);
      if (this.emote && !busy) this.emote = null;
      this.seat = null;
    }
    const step = new THREE.Vector2(Math.sin(this.heading), Math.cos(this.heading)).multiplyScalar(this.speed * dt);
    // tapis roulant: il nastro spinge indietro
    this.onBelt = [-6, -3, 0, 3, 6].some((x) => Math.abs(this.pos.x - x) < 0.3 && this.pos.y > -9.95 && this.pos.y < -8.3) && this.jumpY < 0.05;
    if (this.onBelt) {
      step.y += 1.6 * dt;
      if (this.speed > 0.5) { this.treadT += dt; if (this.treadT > 5) this.ach('treadmill'); }
    }
    this.pos.add(step);
    this.collide();
    this.last.copy(this.pos);
    if (this.speed > 0.2) { this.dist += step.length(); if (this.dist >= 1000) this.ach('km'); }

    // salto
    if (inp.jump && !this.airborne) {
      this.airborne = true;
      this.jumpV = g.flags.moon ? 3.2 : 3.0;
      this.jumps++;
      if (this.jumps >= 50) this.ach('jumps');
      g.onJump?.();
      this.seat = null;
    }
    if (this.airborne) {
      this.jumpY += this.jumpV * dt;
      this.jumpV -= (g.flags.moon ? 1.6 : 9.8) * dt;
      if (this.jumpY <= 0) { this.jumpY = 0; this.airborne = false; }
    }

    // zone
    const px = this.pos.x, pz = this.pos.y;
    for (const z of g.zones) {
      const inside = Math.hypot(px - z.x, pz - z.z) < z.r;
      if (inside && !z.inside) z.enter();
      if (!inside && z.inside) z.leave?.();
      z.inside = inside;
    }
    if (Math.abs(px) > 12.5 && Math.abs(pz) > 8.3 && Math.abs(pz) < 11 && Math.abs(px) < 15) { this.corners.add(`${Math.sign(px)}${Math.sign(pz)}`); if (this.corners.size >= 4) this.ach('corners'); }
    if (px < -13.2 && pz < -6.3 && pz > -8.2) { if (!g.flags.mirrorSeen) { g.flags.mirrorSeen = true; this.say('Chi è quel figo nello specchio?', 'zap'); this.ach('mirror'); } } else g.flags.mirrorSeen = false;
    // divano: fermo davanti al divano per un attimo = ci si siede
    const nearSofa = px > -11.6 && px < -9.4 && pz > 8.9 && pz < 9.5;
    const spot = g.seats.find((s) => px > s.x0 && px < s.x1 && pz > s.z0 && pz < s.z1);
    this.sofaT = (nearSofa || spot) && this.speed < 0.1 && !this.airborne ? this.sofaT + dt : 0;
    if (this.sofaT > 0.8 && this.seat === null) {
      if (spot) {
        this.seat = spot.seat;
        this.heading = spot.heading;
        this.pos.set(spot.x, spot.z);
        this.emote = { id: spot.emote, t: 0, special: spot.emote in SPECIAL };
        if (spot.ach) this.ach(spot.ach);
        if (spot.msg) this.say(spot.msg);
      } else {
        this.seat = SPECIAL.sofa.seat!;
        this.heading = Math.PI;
        this.pos.y = 9.75;
        this.emote = { id: 'sofa', t: 0, special: true };
        this.ach('sofa');
      }
    }

    try { localStorage.setItem('fcg.dist', String(Math.round(this.dist))); localStorage.setItem('fcg.jumps', String(this.jumps)); } catch { /* */ }

    // posa: camminata / corsa / emote / riposo
    this.stillT = this.speed < 0.08 && !this.airborne ? this.stillT + dt : 0;
    const amp = Math.min(1.35, this.speed / 1.7);
    const run = Math.max(0, (this.speed - 1.8) / 1.8);
    this.phase += dt * (2.5 + this.speed * 3.2);
    let pose: Pose;
    if (this.airborne) {
      pose = lerpPose(STAND_POSE, SPECIAL.jump.pose(0, 1), sm(Math.min(this.jumpY * 4, 1)));
    } else if (this.emote) {
      this.emote.t += dt;
      const a = this.emote.special ? SPECIAL[this.emote.id] : IDLE.find((x) => x.id === this.emote!.id)!;
      if (!a || this.emote.t > a.dur) { this.emote = null; pose = STAND_POSE; }
      else pose = animPose(a, this.emote.t);
      if (!this.emote || !SPECIAL[this.emote.id]?.hold) this.seat = null;
    } else if (amp > 0.02) {
      const sw = Math.sin(this.phase), cw = Math.cos(this.phase);
      pose = P({
        rootX: 3 + 12 * run, spine: 3 + 4 * run,
        hipFlexL: 28 * amp * sw, hipFlexR: -28 * amp * sw,
        knL: 6 + 45 * amp * Math.max(0, cw) + 20 * run, knR: 6 + 45 * amp * Math.max(0, -cw) + 20 * run,
        ankL: -6 * amp * sw, ankR: 6 * amp * sw,
        shFlexL: -24 * amp * sw, shFlexR: 24 * amp * sw, shAbd: 7, el: 12 + 70 * run,
        neck: -4 * run,
      });
      pose = lerpPose(STAND_POSE, pose, sm(amp * 3));
    } else if (this.stillT > 4) {
      pose = idleAt(Math.floor(this.pos.x * 100), this.stillT - 4).pose;
    } else pose = STAND_POSE;
    // copia: STAND_POSE e le pose dell'idle sono condivise, mutarle accumulerebbe la rotazione
    return { ...pose, rootY: (pose.rootY ?? 0) + THREE.MathUtils.radToDeg(this.heading) };
  }

  private collide() {
    const g = this.gym, p = this.pos, b = g.bounds;
    for (let iter = 0; iter < 2; iter++) {
      for (const [x0, z0, x1, z1] of g.colliders) {
        if (p.x > x0 - R && p.x < x1 + R && p.y > z0 - R && p.y < z1 + R) {
          const dl = p.x - (x0 - R), dr = x1 + R - p.x, dt = p.y - (z0 - R), db = z1 + R - p.y;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) p.x = x0 - R; else if (m === dr) p.x = x1 + R; else if (m === dt) p.y = z0 - R; else p.y = z1 + R;
        }
      }
    }
    p.x = THREE.MathUtils.clamp(p.x, b.minX, b.maxX);
    p.y = THREE.MathUtils.clamp(p.y, b.minZ, b.maxZ);
  }
}
