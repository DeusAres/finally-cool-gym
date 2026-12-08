// Suoni chiptune generati con Web Audio (nessun file audio) + voce di sistema.

export type Sfx = 'tick' | 'go' | 'con' | 'ecc' | 'hold' | 'rest' | 'set' | 'done';

type Note = [freq: number, at: number, dur: number, wave?: OscillatorType, vol?: number];

const N = (n: string): number => {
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
};

export class AudioEngine {
  ctx: AudioContext;
  private master: GainNode;
  private live = new Set<OscillatorNode>();
  sfxOn = true;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.18;
    this.master.connect(this.ctx.destination);
  }

  /** Va chiamato da un gesto utente (iOS/Chrome). */
  async unlock() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  play(name: Sfx, when = this.ctx.currentTime) {
    if (!this.sfxOn) return;
    for (const [freq, at, dur, wave = 'square', vol = 0.6] of SFX[name]) {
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

export class Voice {
  on = true;
  private voice: SpeechSynthesisVoice | null = null;
  readonly supported = 'speechSynthesis' in window;

  constructor() {
    if (!this.supported) return;
    const pick = () => {
      const vs = speechSynthesis.getVoices();
      this.voice = vs.find((v) => v.lang.toLowerCase().startsWith('it') && v.localService) ?? vs.find((v) => v.lang.toLowerCase().startsWith('it')) ?? null;
    };
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
  }

  /** iOS: la prima frase deve partire da un gesto utente. */
  unlock() {
    if (!this.supported) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }

  say(text: string, interrupt = true) {
    if (!this.on || !this.supported) return;
    if (interrupt) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    if (this.voice) u.voice = this.voice;
    u.rate = 1.1;
    u.pitch = 1.1;
    speechSynthesis.speak(u);
  }

  pause() { if (this.supported) speechSynthesis.cancel(); }
}
