// Player: un solo orologio (performance.now) guida timer, suoni, voce e modello. Non dipende dall'audio:
// l'allenamento va avanti anche se i suoni sono spenti o iOS non concede l'audio.

import { AudioEngine, Voice, type Sfx, type Speech } from './audio';
import { segmentAt, type Segment, type Timeline } from './program';

interface CueEvent { time: number; sfx: Sfx }

const LOOKAHEAD = 0.25;

export interface PlayerOptions {
  loop?: boolean;
  speak?: (seg: Segment, tl: Timeline) => Speech | null;
}

export class Player {
  private t0 = 0; // ctx.currentTime corrispondente a pos=0
  private pausedPos = 0;
  playing = false;
  private events: CueEvent[] = [];
  private evPtr = 0;
  private timer = 0;
  private lastSeg = -1;
  onSegment?: (i: number, seg: Segment) => void;
  onEnd?: () => void;

  constructor(public tl: Timeline, private audio: AudioEngine, private voice: Voice, private opts: PlayerOptions = {}) {
    this.events = buildCues(tl, !!opts.loop);
  }

  private get now() { return performance.now() / 1000; }
  private lastTick = 0;

  /** Posizione corrente nella timeline (secondi). */
  get pos(): number {
    if (!this.playing) return this.pausedPos;
    const p = this.now - this.t0;
    if (this.opts.loop && this.tl.duration > 0) return p % this.tl.duration;
    return Math.min(p, this.tl.duration);
  }

  async play() {
    if (this.playing) return;
    await this.audio.unlock();
    if (this.playing || this.dead) return;
    this.t0 = this.now - this.pausedPos;
    this.playing = true;
    this.lastTick = this.now;
    this.resetEventPtr(this.pausedPos);
    this.timer = window.setInterval(() => this.tick(), 40);
    this.tick();
  }

  pause() {
    if (!this.playing) return;
    this.pausedPos = this.pos;
    this.playing = false;
    clearInterval(this.timer);
    this.audio.cancelScheduled();
    this.voice.pause();
  }

  async toggle() { if (this.playing) this.pause(); else await this.play(); }

  seek(pos: number) {
    pos = Math.max(0, Math.min(pos, this.tl.duration));
    this.audio.cancelScheduled();
    this.voice.pause();
    this.lastSeg = -1;
    if (this.playing) {
      this.t0 = this.now - pos;
      this.resetEventPtr(pos);
      this.tick();
    } else {
      this.pausedPos = pos;
      this.emitSegment(segmentAt(this.tl, pos), false);
    }
  }

  /** Salta all'inizio del segmento "significativo" successivo/precedente (ripetizione o recupero). */
  skip(dir: 1 | -1) {
    const segs = this.tl.segments;
    let i = segmentAt(this.tl, this.pos);
    const isBoundary = (s: Segment) => s.kind !== 'phase' || s.phaseIdx === 0;
    if (dir > 0) {
      do i++; while (i < segs.length - 1 && !isBoundary(segs[i]));
    } else {
      // se siamo oltre 1.5s nel segmento corrente torna al suo inizio, altrimenti al precedente
      const cur = segs[i];
      if (this.pos - cur.start < 1.5 || !isBoundary(cur)) {
        do i--; while (i > 0 && !isBoundary(segs[i]));
      }
      i = Math.max(0, i);
    }
    this.seek(segs[Math.min(i, segs.length - 1)].start);
  }

  /**
   * Salta di una serie intera. Avanti: durante la serie va al recupero della prossima, durante
   * un'attesa la salta e parte. Indietro: inizio della serie, poi (entro 1.5s) quella prima.
   */
  skipSet(dir: 1 | -1) {
    const segs = this.tl.segments;
    const i = segmentAt(this.tl, this.pos);
    const key = (s: Segment) => (s.kind === 'done' ? 'done' : `${s.ex}:${s.set}`);
    /** Prima ripetizione della serie a cui appartiene il segmento j. */
    const work = (j: number) => {
      const k = segs.findIndex((s) => s.kind === 'phase' && key(s) === key(segs[j]));
      return k < 0 ? j : k;
    };
    const w = work(i);
    let to: number;
    if (dir > 0) {
      to = i;
      if (i < w) to = w;
      else while (to < segs.length - 1 && key(segs[to]) === key(segs[i])) to++;
    } else if (i > w || (i === w && this.pos - segs[w].start >= 1.5)) {
      to = segs[i].kind === 'done' ? work(i - 1) : w;
    } else {
      to = i;
      while (to >= 0 && key(segs[to]) === key(segs[i])) to--;
      to = to < 0 ? 0 : work(to);
    }
    this.seek(segs[to].start);
  }

  private dead = false;

  destroy() {
    this.dead = true;
    this.pause();
  }

  private resetEventPtr(pos: number) {
    this.evPtr = this.events.findIndex((e) => e.time >= pos - 0.001);
    if (this.evPtr < 0) this.evPtr = this.events.length;
    this.loopBase = this.opts.loop ? Math.floor((this.now - this.t0) / this.tl.duration) : 0;
  }
  private loopBase = 0;

  private tick() {
    if (!this.playing) return;
    const now = this.now;
    // pagina congelata dal sistema (schermo bloccato, app in background): il tempo perso non conta
    if (now - this.lastTick > 3) this.t0 += now - this.lastTick;
    this.lastTick = now;
    const raw = now - this.t0;

    // suoni: programmati con precisione sul clock audio
    const dur = this.tl.duration;
    for (;;) {
      if (this.evPtr >= this.events.length) {
        if (!this.opts.loop || dur <= 0) break;
        this.evPtr = 0;
        this.loopBase++;
      }
      const ev = this.events[this.evPtr];
      const abs = ev.time + this.loopBase * dur;
      if (abs > raw + LOOKAHEAD) break;
      if (abs >= raw - 0.05) this.cue(ev.sfx, abs - raw);
      this.evPtr++;
    }

    // cambio segmento: voce + UI
    const i = segmentAt(this.tl, this.pos);
    if (i !== this.lastSeg) this.emitSegment(i, true);

    if (!this.opts.loop && raw >= dur) {
      this.pausedPos = dur;
      this.playing = false;
      clearInterval(this.timer);
      this.onEnd?.();
    }
  }

  /** Programma un suono fra `delay` secondi sul clock audio. */
  private cue(sfx: Sfx, delay: number) {
    if (this.audio.opened) this.audio.play(sfx, this.audio.ctx.currentTime + Math.max(0, delay));
  }

  private emitSegment(i: number, speak: boolean) {
    this.lastSeg = i;
    const seg = this.tl.segments[i];
    if (speak && this.opts.speak) {
      const sp = this.opts.speak(seg, this.tl);
      if (sp) this.voice.say(sp);
    }
    this.onSegment?.(i, seg);
  }
}

/** Precalcola tutti i cue sonori della timeline. */
function buildCues(tl: Timeline, loop: boolean): CueEvent[] {
  const ev: CueEvent[] = [];
  const segs = tl.segments;
  segs.forEach((s, i) => {
    const prev = segs[i - 1];
    if (s.kind === 'phase') {
      // quando si arriva da prep/recupero il "go" sostituisce il cue di fase
      const fromWait = !prev || prev.kind === 'prep' || prev.kind === 'rest-side' || prev.kind === 'rest-set' || prev.kind === 'rest-ex' || prev.kind === 'rest';
      ev.push({ time: s.start, sfx: fromWait ? 'go' : s.phase!.type });
    } else if (s.kind === 'rest-set' || s.kind === 'rest-side' || s.kind === 'rest-ex' || s.kind === 'rest') {
      ev.push({ time: s.start, sfx: s.kind === 'rest' ? 'rest' : 'set' });
    } else if (s.kind === 'done') {
      ev.push({ time: s.start, sfx: 'done' });
    }
    // countdown 3-2-1 alla fine di attese abbastanza lunghe
    if ((s.kind === 'prep' || s.kind.startsWith('rest')) && s.end - s.start >= 4 && !(loop && s.kind === 'rest-rep')) {
      for (let k = 3; k >= 1; k--) ev.push({ time: s.end - k, sfx: 'tick' });
    }
  });
  return ev.sort((a, b) => a.time - b.time);
}
