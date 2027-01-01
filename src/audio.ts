import voiceUrl from './voice/voice.mp3?url';
import voiceIndex from './voice/voice.json';
// Suoni chiptune generati con Web Audio (nessun file audio) + voce di sistema.

export type Sfx = 'tick' | 'go' | 'con' | 'ecc' | 'hold' | 'rest' | 'set' | 'done'
  | 'gong' | 'laugh' | 'slip' | 'bubble' | 'fanfare' | 'blend' | 'crumple' | 'boing' | 'creak' | 'alarm' | 'pop' | 'strum' | 'ring' | 'zap' | 'snore'
  | 'squeak' | 'meow' | 'purr' | 'thud' | 'coin' | 'glug' | 'swish' | 'ding' | 'power' | 'disco' | 'buzz' | 'blip' | 'coo' | 'rawr' | 'ufo'
  | 'bark' | 'splash' | 'dingdong' | 'whir';

export type Note = [freq: number, at: number, dur: number, wave?: OscillatorType, vol?: number];

export const N = (n: string): number => {
  // "C5", "G#4" -> Hz
  const m = n.match(/^([A-G])(#?)(\d)$/)!;
  const semis = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]]! + (m[2] ? 1 : 0) + (parseInt(m[3]) - 4) * 12;
  return 440 * Math.pow(2, semis / 12);
};

const SFX: Record<Sfx, Note[]> = {
  tick: [[N('E5'), 0, 0.07, 'square', 0.5]],
  go: [[N('C5'), 0, 0.08], [N('E5'), 0.08, 0.08], [N('G5'), 0.16, 0.08], [N('C6'), 0.24, 0.22]],
  con: [[N('C5'), 0, 0.06], [N('G5'), 0.06, 0.12]],
  ecc: [[N('G5'), 0, 0.06], [N('C5'), 0.06, 0.12]],
  hold: [[N('E5'), 0, 0.09, 'triangle', 1], [N('E5'), 0.12, 0.09, 'triangle', 1]],
  rest: [[N('G4'), 0, 0.1, 'triangle', 1], [N('E4'), 0.1, 0.1, 'triangle', 1], [N('C4'), 0.2, 0.25, 'triangle', 1]],
  set: [[N('E5'), 0, 0.08], [N('G5'), 0.09, 0.08], [N('E6'), 0.18, 0.08], [N('C6'), 0.27, 0.08], [N('D6'), 0.36, 0.08], [N('G6'), 0.45, 0.25]],
  done: [
    [N('C5'), 0, 0.12], [N('C5'), 0.14, 0.12], [N('C5'), 0.28, 0.12], [N('C5'), 0.42, 0.3],
    [N('G#4'), 0.75, 0.3], [N('A#4'), 1.1, 0.3], [N('C5'), 1.45, 0.15], [N('A#4'), 1.62, 0.1], [N('C5'), 1.75, 0.6],
    [N('C3'), 0, 0.4, 'triangle', 1.2], [N('G#2'), 0.75, 0.3, 'triangle', 1.2], [N('A#2'), 1.1, 0.3, 'triangle', 1.2], [N('C3'), 1.45, 0.9, 'triangle', 1.2],
  ],
  // effetti delle sorprese
  gong: [[N('C2'), 0, 1.6, 'triangle', 1.2], [N('G2'), 0, 1.2, 'sine', 0.8], [N('C#3'), 0.01, 0.9, 'sawtooth', 0.15]],
  laugh: [0, 1, 2, 3, 4].map((i) => [N('A5') - i * 40, i * 0.11, 0.07, 'square', 0.4] as Note),
  slip: [[N('C6'), 0, 0.08, 'sawtooth', 0.3], [N('C5'), 0.08, 0.08, 'sawtooth', 0.3], [N('C4'), 0.16, 0.1, 'sawtooth', 0.3], [N('C2'), 0.3, 0.2, 'triangle', 1.3]],
  bubble: [[N('C5'), 0, 0.04, 'sine', 0.8], [N('G5'), 0.06, 0.04, 'sine', 0.8], [N('E6'), 0.12, 0.05, 'sine', 0.8]],
  fanfare: [[N('G4'), 0, 0.12], [N('C5'), 0.13, 0.12], [N('E5'), 0.26, 0.12], [N('G5'), 0.39, 0.25], [N('E5'), 0.66, 0.12], [N('G5'), 0.79, 0.5], [N('C3'), 0, 0.5, 'triangle', 1.2], [N('G2'), 0.66, 0.6, 'triangle', 1.2]],
  blend: Array.from({ length: 14 }, (_, i) => [N('E3') + (i % 3) * 30, i * 0.05, 0.05, 'sawtooth', 0.3] as Note),
  crumple: [[N('F6'), 0, 0.02, 'square', 0.2], [N('D6'), 0.03, 0.02, 'square', 0.2], [N('A5'), 0.07, 0.02, 'square', 0.2], [N('E6'), 0.1, 0.02, 'square', 0.2]],
  boing: [[N('C4'), 0, 0.06, 'sine', 1], [N('G4'), 0.06, 0.06, 'sine', 1], [N('C5'), 0.12, 0.06, 'sine', 1], [N('G4'), 0.18, 0.1, 'sine', 1]],
  creak: [[N('D3'), 0, 0.15, 'sawtooth', 0.25], [N('E3'), 0.15, 0.2, 'sawtooth', 0.25]],
  alarm: Array.from({ length: 8 }, (_, i) => [i % 2 ? N('A5') : N('E5'), i * 0.2, 0.18, 'square', 0.5] as Note),
  pop: [[N('C6'), 0, 0.03, 'square', 0.5]],
  strum: [N('E3'), N('B3'), N('E4'), N('G#4'), N('B4'), N('E5')].map((f, i) => [f, i * 0.03, 0.8, 'triangle', 0.6] as Note),
  ring: Array.from({ length: 12 }, (_, i) => [i % 2 ? N('E6') : N('C6'), i * 0.05, 0.05, 'square', 0.35] as Note),
  zap: [[N('C7'), 0, 0.05, 'sawtooth', 0.3], [N('C6'), 0.05, 0.05, 'sawtooth', 0.3], [N('C5'), 0.1, 0.1, 'sawtooth', 0.3]],
  snore: [[N('C2'), 0, 0.6, 'sawtooth', 0.25], [N('G2'), 0.8, 0.5, 'sine', 0.4]],
  // effetti della palestra
  squeak: [[N('C7'), 0, 0.04, 'square', 0.4], [N('E7'), 0.04, 0.05, 'square', 0.4], [N('C7'), 0.09, 0.04, 'square', 0.3]],
  meow: [[N('E5'), 0, 0.06, 'triangle', 0.9], [N('G5'), 0.06, 0.1, 'triangle', 0.9], [N('D5'), 0.16, 0.18, 'triangle', 0.8]],
  purr: Array.from({ length: 10 }, (_, i) => [N('C2') + (i % 2) * 6, i * 0.07, 0.06, 'sawtooth', 0.5] as Note),
  thud: [[N('C2'), 0, 0.12, 'triangle', 1.4], [N('G1'), 0.04, 0.15, 'triangle', 1.2]],
  coin: [[N('B5'), 0, 0.07], [N('E6'), 0.07, 0.3]],
  glug: [[N('G3'), 0, 0.06, 'triangle', 1], [N('C4'), 0.09, 0.06, 'triangle', 1], [N('E4'), 0.18, 0.06, 'triangle', 1], [N('A4'), 0.27, 0.1, 'triangle', 1]],
  swish: [[N('C6'), 0, 0.03, 'sawtooth', 0.25], [N('G5'), 0.03, 0.03, 'sawtooth', 0.25], [N('C5'), 0.06, 0.05, 'sawtooth', 0.2]],
  ding: [[N('A6'), 0, 0.5, 'triangle', 0.9], [N('E7'), 0.005, 0.35, 'sine', 0.4]],
  power: [[N('C5'), 0, 0.06], [N('E5'), 0.06, 0.06], [N('G5'), 0.12, 0.06], [N('C6'), 0.18, 0.06], [N('E6'), 0.24, 0.06], [N('G6'), 0.3, 0.06], [N('C7'), 0.36, 0.3]],
  disco: [
    [N('C3'), 0, 0.12, 'triangle', 1.2], [N('C4'), 0.25, 0.12, 'triangle', 1.2], [N('C3'), 0.5, 0.12, 'triangle', 1.2], [N('C4'), 0.75, 0.12, 'triangle', 1.2],
    [N('E5'), 0.12, 0.1], [N('G5'), 0.37, 0.1], [N('A5'), 0.62, 0.1], [N('G5'), 0.87, 0.2],
  ],
  buzz: [[N('A2'), 0, 0.25, 'sawtooth', 0.35]],
  blip: [[N('A5'), 0, 0.05, 'square', 0.4]],
  coo: [[N('E4'), 0, 0.12, 'sine', 1], [N('C4'), 0.14, 0.18, 'sine', 1]],
  rawr: [[N('A2'), 0, 0.1, 'sawtooth', 0.5], [N('F2'), 0.1, 0.12, 'sawtooth', 0.5], [N('D2'), 0.22, 0.2, 'sawtooth', 0.5]],
  bark: [[N('A3'), 0, 0.07, 'square', 0.9], [N('E3'), 0.05, 0.08, 'sawtooth', 0.7], [N('A3'), 0.22, 0.07, 'square', 0.9], [N('E3'), 0.27, 0.08, 'sawtooth', 0.7]],
  splash: Array.from({ length: 10 }, (_, i) => [N('C6') * (1.4 - i * 0.07) + (i % 3) * 90, i * 0.025, 0.05, 'triangle', 0.5 - i * 0.03] as Note),
  dingdong: [[N('E5'), 0, 0.45, 'sine', 1], [N('C5'), 0.45, 0.7, 'sine', 1]],
  whir: Array.from({ length: 12 }, (_, i) => [N('C3') * (1 + (i % 2) * 0.06), i * 0.07, 0.07, 'sawtooth', 0.35] as Note),
  ufo: Array.from({ length: 16 }, (_, i) => [N('C5') * Math.pow(2, Math.sin(i * 0.9) * 0.5), i * 0.06, 0.06, 'sine', 0.8] as Note),
};

export type SessionType = 'ambient' | 'auto' | 'transient' | 'playback';
type Session = { type: string; state?: string };
const session = () => (navigator as Navigator & { audioSession?: Session }).audioSession;
const setSession = (t: SessionType) => { const s = session(); if (s) try { s.type = t; } catch { /* non supportato */ } };

/**
 * Motore audio. L'AudioContext nasce solo al primo suono voluto e dentro un gesto: su iOS è l'apertura
 * dell'audio che può fermare la musica di altre app, quindi con suoni e voce spenti non si apre nulla.
 */
export class AudioEngine {
  private _ctx: AudioContext | null = null;
  private master!: GainNode;
  private live = new Set<OscillatorNode>();
  sfxOn = true;
  voiceOn = true;
  private type: SessionType = 'ambient';
  /** Cambio di stato del contesto (chiamata in arrivo, blocco schermo). */
  onState: (() => void) | null = null;

  get ctx(): AudioContext {
    if (this._ctx) return this._ctx;
    setSession(this.type); // prima di creare il contesto
    const c = this._ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = c.createGain();
    this.master.gain.value = 0.18;
    this.master.connect(c.destination);
    c.addEventListener('statechange', () => { if (c === this._ctx) this.onState?.(); });
    return c;
  }

  get opened() { return !!this._ctx; }
  get needed() { return this.sfxOn || this.voiceOn; }

  /**
   * Tipo di sessione (Audio Session API, iOS/Safari): "ambient" suona sopra la musica di altre app;
   * "playback" la interrompe, ma si sente anche col telefono in silenzioso.
   */
  setSession(type: SessionType) {
    this.type = type;
    setSession(type);
  }

  /** Va chiamato da un gesto utente (iOS/Chrome). */
  async unlock() {
    if (!this.needed) return;
    const c = this.ctx;
    setSession(this.type);
    if (c.state === 'running') return;
    // su iOS resume() può restare in attesa finché un'altra app tiene l'audio: non deve bloccare l'allenamento
    await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 700))]);
  }

  /** Chiude l'audio: la musica di altre app può riprendere. */
  close() {
    const c = this._ctx;
    this._ctx = null;
    this.live.clear();
    c?.close().catch(() => {});
  }

  /** Stato per la riga di diagnosi nelle impostazioni. */
  get info() {
    const s = session();
    return `sessione ${s ? s.type : 'non supportata'} · audio ${this._ctx ? this._ctx.state : 'chiuso'}`;
  }

  play(name: Sfx, when?: number) {
    if (SFX[name]) this.playNotes(SFX[name], when);
  }

  /** Sequenza di note libera (melodie delle sorprese). */
  playNotes(notes: Note[], when?: number) {
    if (!this.sfxOn || !this._ctx || this._ctx.state !== 'running') return;
    when ??= this.ctx.currentTime;
    for (const [freq, at, dur, wave = 'square', vol = 0.6] of notes) {
      const t = when + at;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, t);
      // inviluppo "a gradini" per un suono più 8/16-bit
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.005);
      g.gain.setValueAtTime(vol * 0.7, t + dur * 0.5);
      g.gain.linearRampToValueAtTime(0, t + dur);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      this.live.add(osc);
      osc.onended = () => { this.live.delete(osc); g.disconnect(); };
    }
  }

  /** Ferma i suoni già programmati (usato dopo un seek). */
  cancelScheduled() {
    for (const o of this.live) { try { o.stop(); } catch { /* già fermo */ } }
    this.live.clear();
  }
}

/** Frase da dire: testo (voce di sistema) e, se possibile, le clip pre-registrate equivalenti. */
export interface Speech { text: string; parts?: string[] }

const CLIPS = voiceIndex.clips as unknown as Record<string, [number, number]>;
const NUMS = Object.keys(CLIPS).filter((k) => k.startsWith('n:')).map((k) => +k.slice(2)).sort((a, b) => a - b);

/** Clip del numero n (o del più vicino disponibile, per i secondi di recupero lunghi). */
export function numClip(n: number) {
  let best = NUMS[0];
  for (const v of NUMS) if (Math.abs(v - n) < Math.abs(best - n)) best = v;
  return `n:${best}`;
}

export function hasClip(key: string) { return key in CLIPS; }

/**
 * Voce. Due modi:
 * - clip (default): frasi pre-registrate (tools/gen-voice.py) suonate con Web Audio, come i bip; con la
 *   sessione audio "ambient" su iOS non fermano la musica di altre app;
 * - sistema: speechSynthesis, legge qualunque testo (anche nomi personalizzati) ma su iOS interrompe la musica.
 */
export class Voice {
  on = true;
  useClips = true;
  private voice: SpeechSynthesisVoice | null = null;
  /** La voce di sistema è stata usata da quando la pagina è aperta. */
  systemUsed = false;
  readonly supported: boolean;
  private buf: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private live: AudioBufferSourceNode[] = [];

  constructor(private audio: AudioEngine) {
    this.supported = true;
  }

  /**
   * Unico punto che parla con speechSynthesis. Con le clip non va MAI toccata, nemmeno con cancel():
   * su iOS la sintesi attiva una propria sessione audio e può fermare la musica.
   */
  private speakSystem(u: SpeechSynthesisUtterance) {
    this.systemUsed = true;
    const vs = speechSynthesis.getVoices();
    this.voice ??= vs.find((v) => v.lang.toLowerCase().startsWith('it') && v.localService) ?? vs.find((v) => v.lang.toLowerCase().startsWith('it')) ?? null;
    if (this.voice) u.voice = this.voice;
    speechSynthesis.speak(u);
  }

  private get system() { return 'speechSynthesis' in window; }

  /** Carica e decodifica le clip (una volta). */
  load() {
    this.loading ??= fetch(voiceUrl)
      .then((r) => r.arrayBuffer())
      .then((b) => this.audio.ctx.decodeAudioData(b))
      .then((buf) => { this.buf = buf; })
      .catch(() => { this.loading = null; });
    return this.loading;
  }

  /** iOS: audio e prima frase devono partire da un gesto utente. */
  unlock() {
    if (!this.on) return;
    if (this.useClips) this.load();
    if (this.useClips || !this.system) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    this.speakSystem(u);
  }

  say(s: Speech | string, interrupt = true) {
    if (!this.on) return;
    const sp = typeof s === 'string' ? { text: s } : s;
    if (interrupt) this.stop();
    if (this.useClips && sp.parts?.length) {
      if (this.buf) this.play(sp.parts);
      else this.load().then(() => this.buf && this.play(sp.parts!));
      return;
    }
    if (this.useClips || !this.system) return; // niente voce di sistema: fermerebbe la musica
    const u = new SpeechSynthesisUtterance(sp.text);
    u.lang = 'it-IT';
    u.rate = 1.1;
    u.pitch = 1.1;
    this.speakSystem(u);
  }

  private play(parts: string[]) {
    if (!this.on || !this.audio.opened || this.audio.ctx.state !== 'running') return;
    const ctx = this.audio.ctx;
    let t = ctx.currentTime + 0.03;
    for (const key of parts) {
      const c = CLIPS[key];
      if (!c) continue;
      const [at, dur] = c;
      const src = ctx.createBufferSource();
      src.buffer = this.buf;
      src.connect(ctx.destination);
      // margine: l'encoder mp3 può spostare l'inizio di qualche decina di ms (attorno c'è silenzio)
      src.start(t, Math.max(0, at - 0.03), dur + 0.07);
      this.live.push(src);
      src.onended = () => { this.live = this.live.filter((x) => x !== src); };
      t += dur + (key.startsWith('n:') || key === 'p:serie' || key === 'p:recupero' ? 0.06 : 0.18);
    }
  }

  stop() {
    for (const s of this.live) { try { s.stop(); } catch { /* già ferma */ } }
    this.live = [];
    if (!this.useClips && this.systemUsed) speechSynthesis.cancel();
  }

  pause() { this.stop(); }
}
