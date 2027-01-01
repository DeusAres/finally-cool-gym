import '@fontsource/press-start-2p/400.css';
import '@fontsource/vt323/400.css';
import './style.css';

import demoCsv from './demo.csv?raw';
import { AudioEngine, hasClip, numClip, Voice, type Speech , type SessionType } from './audio';
import { claudePrompt, COLUMNS, CSV_HEADER, EXAMPLE } from './format';
import { EXERCISES } from './model/exercises';
import {
  displayName, EQUIP_LABEL, equipOptions, FURN_LABEL, resolveDef, SIDE_LABEL, sideModes, variantClip, variantLabel, variantOptions, variantTools, fit,
  type Equip, type Side, type SideMode, type VariantId,
} from './model/variants';
import { MUSCLES, normalizeMuscle, type MuscleId } from './model/mannequin';
import { PLACES, Stage, type IdleState, type Place } from './model/stage';
import { ACHIEVEMENTS, onUnlock, unlock, unlocked } from './achievements';
import { Gym, watchSecretCode } from './model/gym';
import type { Sfx } from './audio';
import { Player } from './player';
import { setupUpdates, versionLabel } from './update';
import {
  buildTimeline, formatTime, loadOf, parsePhases, parseProgramCsv, PHASE_LABEL, repsOf, segmentAt, sideMode, variantOf, volumeLabel,
  type ExerciseRow, type Program, type Segment, type Timeline,
} from './program';

// ------------------------------------------------------------ stato globale

const app = document.getElementById('app')!;
const audio = new AudioEngine();
const voice = new Voice(audio);

interface Settings { sfx: boolean; voice: boolean; voicePhases: boolean; events: boolean; place: Place; mix: boolean; session: SessionType }
const settings: Settings = { sfx: true, voice: true, voicePhases: false, events: true, place: 'gym', mix: true, session: 'ambient', ...load('fcg.settings', {}) };
const applySettings = () => {
  audio.sfxOn = settings.sfx;
  audio.voiceOn = settings.voice;
  audio.setSession(settings.mix ? settings.session : 'playback');
  if (settings.mix && !voice.useClips) voice.stop(); // ultima frase di sistema, prima di passare alle clip
  voice.on = settings.voice;
  voice.useClips = settings.mix;
  save('fcg.settings', settings);
};
applySettings();

let programs: Program[] = load('fcg.programs', []);
let cleanup: (() => void) | null = null;

function load<T>(k: string, def: T): T {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; }
}
function save(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage non disponibile */ }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function mount(html: string): HTMLElement {
  cleanup?.();
  cleanup = null;
  app.innerHTML = html;
  return app;
}

const toasts = document.createElement('div');
toasts.className = 'toasts';
document.body.appendChild(toasts);
function toast(msg: string, cls = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + cls;
  t.textContent = msg;
  toasts.appendChild(t);
  while (toasts.children.length > 3) toasts.firstElementChild!.remove();
  setTimeout(() => t.remove(), cls === 'ach' ? 3200 : 2200);
}

/** Dialog di conferma in-app (confirm() è bloccato in alcuni contesti, es. iframe sandbox). */
function ask(msg: string, yes = 'Sì', no = 'No'): Promise<boolean> {
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'modal';
    d.innerHTML = `<div class="panel stack"><div>${esc(msg)}</div><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-a="0">${esc(no)}</button><button class="btn warn" data-a="1">${esc(yes)}</button></div></div>`;
    d.onclick = (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b && e.target !== d) return;
      d.remove();
      resolve(b?.dataset.a === '1');
    };
    document.body.appendChild(d);
    (d.querySelector('[data-a="1"]') as HTMLElement).focus();
  });
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = app) => root.querySelector(sel) as T;

/** Stage con gli effetti "nascosti" collegati a suoni e toast. */
function makeStage(host: HTMLElement) {
  const st = new Stage(host);
  st.setPlace(settings.place in PLACES ? settings.place : 'gym');
  st.onEgg = (e) => {
    if (e.sfx) { audio.unlock(); audio.play(e.sfx as Sfx); }
    if (e.notes) { audio.unlock(); audio.playNotes(e.notes); }
    if (e.msg) toast(e.msg);
  };
  return st;
}
onUnlock((a) => {
  setTimeout(() => { toast(`🏆 ${a.icon} ${a.name}`, 'ach'); audio.play('coin'); }, 700);
});

/**
 * Vita del manichino fuori dalle fasi: nei recuperi lunghi, in pausa e a fine allenamento fa cose
 * a caso; intanto nella palestra succede qualcosa (se gli eventi sono attivi).
 */
function lifeDriver(stage: Stage) {
  let pausedSince = -1;
  let doneSince = -1;
  const fired = new Set<string>();
  const fire = (key: string, seed: number) => {
    if (!settings.events || fired.has(key)) return;
    fired.add(key);
    stage.gym.randomEvent(seed);
  };
  return (playing: boolean, st: ReturnType<typeof modelState>, pos: number): IdleState | null => {
    const now = performance.now() / 1000;
    const s = st.s;
    if (s.kind === 'done') {
      if (doneSince < 0) doneSince = now;
      if (now - doneSince > 1.2) fire('done', 7);
      return now - doneSince > 0.8 ? { seed: 4242, time: now - doneSince - 0.8, celebrate: true } : null;
    }
    doneSince = -1;
    const dur = s.end - s.start;
    const rest = (s.kind === 'rest' || s.kind === 'rest-set' || s.kind === 'rest-ex' || s.kind === 'prep') && dur >= 5;
    const elapsed = pos - s.start, remaining = s.end - pos;
    const base = rest && elapsed > 0.3 && remaining > 1.1 ? { seed: st.i * 7919 + 13, time: elapsed - 0.3 } : null;
    if (playing) {
      pausedSince = -1;
      if (rest && s.kind !== 'prep') {
        if (elapsed >= 2 && remaining > 2) fire(`${st.i}:0`, st.i * 31 + 1);
        if (dur >= 35 && elapsed >= dur * 0.55 && remaining > 2) fire(`${st.i}:1`, st.i * 31 + 2);
      }
      return base;
    }
    if (pausedSince < 0) pausedSince = now;
    const pt = now - pausedSince;
    if (pt > 4) fire(`p${pausedSince}:${Math.floor((pt - 4) / 14)}`, Math.floor(pausedSince * 1000) + Math.floor(pt / 14));
    if (pt > 300) {
      if (!fired.has('zz')) { fired.add('zz'); audio.play('snore'); toast('Zzz…'); unlock('sleep'); }
      return { seed: 1, time: pt - 300, special: 'sleep' };
    }
    if (base) return { seed: base.seed, time: base.time + pt };
    return pt > 1.5 ? { seed: st.i * 7919 + 77, time: pt - 1.5 } : null;
  };
}

// parole segrete digitate ovunque (fuori dai campi di testo)
let typed = '';
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement)?.closest?.('input,textarea') || e.key.length !== 1) return;
  typed = (typed + e.key.toLowerCase()).slice(-16);
  for (const g of Gym.active) for (const [w, fn] of Object.entries(g.words)) if (typed.endsWith(w)) { typed = ''; fn(); return; }
});
document.body.classList.toggle('crt', load('fcg.crt', false));

watchSecretCode((on) => { audio.unlock(); audio.play('power'); toast(on ? '✦ MODALITÀ LEGGENDA ✦' : 'Di nuovo mortale.'); });

// ------------------------------------------------------------ helpers esercizi

/** Definizione concreta (attrezzo + posizione + lato) per una riga, nel momento indicato della timeline. */
function resolveExercise(row: ExerciseRow, now: { variant: VariantId | ''; side?: Side } = { variant: variantOf(row, 1, 1) }) {
  const def = resolveDef(row.exerciseId, row.name, { equip: row.equip, furn: row.furn, variant: now.variant }, now.side);
  let primary: MuscleId[] = def.primary, secondary: MuscleId[] = def.secondary;
  if (row.muscles.length) {
    primary = []; secondary = [];
    for (const m of row.muscles) {
      const sec = m.startsWith('~');
      const id = normalizeMuscle(m.replace(/^~/, ''));
      if (id) (sec ? secondary : primary).push(id);
    }
  }
  return { def, primary, secondary };
}

const SIDE_MODE_LABEL: Record<SideMode, string> = { both: 'insieme', left: 'solo sinistra', right: 'solo destra', alt: 'alterna ogni ripetizione', alt_set: 'alterna ogni serie', each: 'una serie per lato' };

/** Attrezzo, posizioni e lati di una riga, solo se dicono qualcosa. */
function setupChips(row: ExerciseRow) {
  if (!EXERCISES[row.exerciseId]) return '';
  const out: string[] = [];
  const f = fit(row.exerciseId, { equip: row.equip, furn: row.furn, variant: '' });
  if (f.equip !== 'none') out.push(EQUIP_LABEL[f.equip].replace(/^con (un )?/, ''));
  const furn = f.furn ?? EXERCISES[f.id].furniture?.kind;
  if (furn) out.push(FURN_LABEL[furn]);
  const vs = (row.variants ?? []).filter((v, _i, a) => v || a.length > 1);
  if (vs.length) out.push(vs.map((v) => (v ? variantLabel(f.id, v) : 'standard')).join(row.variantEvery === 'set' ? ' → ' : ' / '));
  const m = sideMode(row);
  if (m !== 'both') out.push(SIDE_MODE_LABEL[m]);
  if (row.loads) out.push(row.loads.join(' → '));
  return out.map((o) => `<span class="chip setup">${esc(o)}</span>`).join('');
}

function phaseChips(row: ExerciseRow, active = -1) {
  return row.phases.map((p, i) =>
    `<span class="chip ${p.type}${i === active ? ' active' : ''}">${p.type.toUpperCase()} ${p.duration}s${p.target !== (p.type === 'con' ? 1 : 0) && p.type !== 'hold' ? '@' + Math.round(p.target * 100) + '%' : ''}</span>`).join('');
}

function muscleChips(primary: MuscleId[], secondary: MuscleId[]) {
  return primary.map((m) => `<span class="chip musc">${MUSCLES[m]}</span>`).join('') +
    secondary.map((m) => `<span class="chip musc sec">${MUSCLES[m]}</span>`).join('');
}

function ease(p: number) { return p * p * (3 - 2 * p); }

/** Stato del modello (t) e intensità muscolare per una posizione della timeline. */
function modelState(tl: Timeline, pos: number) {
  const i = segmentAt(tl, pos);
  const s = tl.segments[i];
  const dur = s.end - s.start;
  const p = Number.isFinite(dur) && dur > 0 ? Math.min(1, (pos - s.start) / dur) : 1;
  // nei recuperi lunghi il ritorno alla posizione iniziale avviene nel primo secondo
  const pp = s.kind === 'phase' ? ease(p) : ease(Math.min(1, (pos - s.start) / Math.min(1, dur || 1)));
  const t = s.t0 + (s.t1 - s.t0) * pp;
  const intensity = s.kind === 'phase' ? (s.phase!.type === 'con' ? 1 : s.phase!.type === 'hold' ? 0.85 : 0.7) : s.kind === 'done' ? 0 : 0.25;
  return { i, s, p, t, intensity };
}

// ------------------------------------------------------------ HOME

function home() {
  const el = mount(`
  <div class="screen stack">
    <div class="logo">
      <svg class="dumbbell" viewBox="0 0 24 10" shape-rendering="crispEdges">
        <rect x="0" y="2" width="2" height="6" fill="#b13e53"/><rect x="2" y="0" width="3" height="10" fill="#ef7d57"/>
        <rect x="5" y="4" width="14" height="2" fill="#94b0c2"/><rect x="19" y="0" width="3" height="10" fill="#ef7d57"/>
        <rect x="22" y="2" width="2" height="6" fill="#b13e53"/></svg>
      <h1>FINALLY<br>COOL GYM</h1>
      <div class="ver muted small" id="ver" title="${__BUILD_ID__}">${versionLabel()}</div>
      <div class="sub" id="sub">${SUBS[Math.floor(Math.random() * SUBS.length)]}</div>
    </div>

    <button class="btn go big" id="explore">▶ ESPLORA LA PALESTRA</button>

    <div class="panel stack">
      <h2>I TUOI PROGRAMMI</h2>
      <div id="progs" class="stack"></div>
      <label class="drop" id="drop">
        <input type="file" accept=".csv,text/csv,text/plain" id="file" hidden>
        Trascina qui un file <b>.csv</b> o tocca per sceglierlo
      </label>
      <div class="stack" id="paste-box" hidden>
        <textarea id="paste" class="paste" rows="7" spellcheck="false" placeholder="Incolla qui il contenuto del CSV (intestazione compresa)"></textarea>
        <div class="row">
          <button class="btn go" id="paste-ok">Carica testo</button>
          <button class="btn ghost" id="paste-no">Annulla</button>
        </div>
      </div>
      <div class="errors" id="errors"></div>
      <div class="warnings" id="warnings"></div>
      <div class="row">
        <button class="btn" id="paste-open">Incolla testo</button>
        <button class="btn" id="demo">Carica demo</button>
        <button class="btn ghost" id="format">Formato CSV</button>
      </div>
    </div>

    <div class="panel stack">
      <h2>LIBRERIA</h2>
      <div class="muted">Studia i movimenti prima di allenarti: trascina il modello per girarlo.</div>
      <button class="btn" id="lib">Esercizi 3D</button>
    </div>

    <div class="panel stack">
      <h2>TROFEI</h2>
      <div class="row">
        <button class="btn" id="ach">🏆 ${unlocked().size}/${ACHIEVEMENTS.length}</button>
        <button class="btn icon ${settings.events ? 'on' : 'ghost'}" id="s-ev">Eventi a sorpresa</button>
      </div>
    </div>

    <div class="panel stack">
      <h2>LUOGO</h2>
      <div class="muted">Dove si allena il manichino.</div>
      <div class="row">
        ${(Object.keys(PLACES) as Place[]).map((p) => `<button class="btn icon ${settings.place === p ? 'on' : 'ghost'}" id="s-pl-${p}">${PLACES[p].name}</button>`).join('')}
      </div>
    </div>

    <div class="panel stack">
      <h2>AUDIO</h2>
      <div class="row">
        <button class="btn icon ${settings.sfx ? 'on' : 'ghost'}" id="s-sfx">♪ Suoni</button>
        <button class="btn icon ${settings.voice ? 'on' : 'ghost'}" id="s-voice">Voce</button>
        <button class="btn icon ${settings.voicePhases ? 'on' : 'ghost'}" id="s-vph">Voce fasi</button>
        <button class="btn icon ${settings.mix ? 'on' : 'ghost'}" id="s-mix">Sopra la musica</button>
        <button class="btn ghost" id="s-test">Prova</button>
      </div>
      ${settings.mix
        ? '<div class="muted small">Sopra la musica: voce registrata, i suoni seguono il tasto silenzioso. Spento: voce di sistema, legge anche i nomi personalizzati ma ferma la musica. Con Suoni e Voce spenti l\'audio non viene aperto.</div>'
        : '<div class="errors">«Sopra la musica» è spento: la musica di altre app si ferma.</div>'}
      <button class="btn ghost" id="s-music">La musica si ferma? Fai il test</button>
      <div class="muted small" id="audio-info">Audio: voce ${settings.mix ? 'registrata' : 'di sistema'} · ${audio.info} · sintesi ${voice.systemUsed ? 'usata' : 'mai usata'}</div>
      ${voice.supported ? '' : '<div class="errors">Sintesi vocale non supportata da questo browser.</div>'}
    </div>
  </div>`);

  const renderProgs = () => {
    const box = $('#progs', el);
    box.innerHTML = programs.length
      ? programs.map((p, i) => {
          const tl = buildTimeline(p);
          const n = p.rows.filter((r) => r.kind === 'exercise').length;
          return `<div class="prog-item"><button class="btn grow" data-open="${i}" style="text-align:left">${esc(p.name)}<br><span class="muted small" style="font-family:var(--body-font);text-transform:none">${n} esercizi · ${formatTime(tl.duration)}</span></button><button class="btn warn icon" data-del="${i}" aria-label="Elimina">✕</button></div>`;
        }).join('')
      : '<div class="muted">Nessun programma: carica un CSV o la demo.</div>';
  };
  renderProgs();

  const importCsv = (text: string, source: string) => {
    const { programs: ps, errors, warnings } = parseProgramCsv(text);
    $('#warnings', el).textContent = warnings.length ? `Caricato, ma controlla:\n${warnings.join('\n')}` : '';
    $('#errors', el).textContent = errors.length ? `${source}, righe scartate:\n` + errors.join('\n') : '';
    if (!ps.length) { if (!errors.length) $('#errors', el).textContent = 'Nessun esercizio valido trovato.'; return false; }
    for (const p of ps) {
      const i = programs.findIndex((q) => q.name === p.name);
      if (i >= 0) programs[i] = p; else programs.push(p);
    }
    save('fcg.programs', programs);
    renderProgs();
    toast(`${ps.length} programm${ps.length > 1 ? 'i' : 'a'} caricat${ps.length > 1 ? 'i' : 'o'}`);
    return true;
  };
  const pasteBox = $('#paste-box', el), pasteArea = $<HTMLTextAreaElement>('#paste', el);
  const showPaste = (on: boolean) => { pasteBox.hidden = !on; if (on) pasteArea.focus(); else pasteArea.value = ''; };

  const fileInput = $<HTMLInputElement>('#file', el);
  fileInput.onchange = async () => {
    const f = fileInput.files?.[0];
    if (f) importCsv(await f.text(), f.name);
    fileInput.value = '';
  };
  const drop = $('#drop', el);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = async (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const f = e.dataTransfer?.files[0];
    if (f) importCsv(await f.text(), f.name);
    else {
      // testo trascinato (es. selezionato da un'altra finestra)
      const txt = e.dataTransfer?.getData('text/plain');
      if (txt?.trim()) importCsv(txt, 'testo');
    }
  };

  let logoN = 0, logoT = 0, subN = 0;
  $('.logo svg', el).addEventListener('click', () => {
    const now = performance.now();
    logoN = now - logoT < 600 ? logoN + 1 : 1; logoT = now;
    if (logoN < 5) return;
    logoN = 0;
    const on = !document.body.classList.contains('crt');
    document.body.classList.toggle('crt', on); save('fcg.crt', on);
    audio.unlock(); audio.play(on ? 'power' : 'blip');
    if (on) unlock('crt');
  });
  $('#sub', el).addEventListener('click', (e) => {
    const t = e.currentTarget as HTMLElement;
    t.textContent = SUBS[++subN % SUBS.length];
    if (subN === 20) unlock('reader');
  });

  el.onclick = (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    if (t.dataset.open) programView(programs[+t.dataset.open]);
    else if (t.dataset.del) {
      const i = +t.dataset.del;
      ask(`Eliminare "${programs[i].name}"?`, 'Elimina').then((ok) => { if (ok) { programs.splice(i, 1); save('fcg.programs', programs); renderProgs(); } });
    } else if (t.id === 'demo') importCsv(demoCsv, 'demo');
    else if (t.id === 'paste-open') showPaste(pasteBox.hidden !== false);
    else if (t.id === 'paste-no') showPaste(false);
    else if (t.id === 'paste-ok') {
      if (!pasteArea.value.trim()) { $('#errors', el).textContent = 'Incolla prima il contenuto del CSV.'; return; }
      if (importCsv(pasteArea.value, 'testo incollato')) showPaste(false);
    }
    else if (t.id === 'format') formatView();
    else if (t.id === 'lib') libraryView();
    else if (t.id === 'ach') trophiesView();
    else if (t.id === 'explore') freeView();
    else if (t.id === 's-ev') { settings.events = !settings.events; applySettings(); home(); }
    else if (t.id.startsWith('s-pl-')) { settings.place = t.id.slice(5) as Place; applySettings(); home(); }
    else if (t.id === 's-sfx') { settings.sfx = !settings.sfx; applySettings(); home(); }
    else if (t.id === 's-voice') { settings.voice = !settings.voice; applySettings(); home(); }
    else if (t.id === 's-mix') { settings.mix = !settings.mix; applySettings(); home(); }
    else if (t.id === 's-music') musicTestView();
    else if (t.id === 's-vph') { settings.voicePhases = !settings.voicePhases; applySettings(); home(); }
    else if (t.id === 's-test') {
      audio.unlock().then(() => { audio.play('go'); voice.unlock(); setTimeout(() => voice.say({ text: 'Uno, due, tre. Si parte!', parts: ['p:test'] }), 400); });
    }
  };
}

const SUBS = [
  'conta, scandisce e ti mostra come si fa',
  'il manichino non salta mai il leg day',
  'ora con il 100% di pixel in più',
  'nessun manichino è stato maltrattato',
  'più ripetizioni, meno scuse',
  'il recupero è sacro, il divano pure',
  'testato su gatti (approvato)',
  'la gravità è solo un suggerimento',
  'qui dentro si suda in 8 bit',
  'ogni rep conta. letteralmente.',
  'il tuo personal trainer non ha un volto',
  'polvere di magnesio non inclusa',
  'scandito in tempo reale dal clock audio',
  'contiene tracce di easter egg',
  'carica un CSV, guadagna bicipiti',
  'aperto 24/7, anche a Natale',
  'le macchinette accettano monete immaginarie',
  'il pavimento è stato lucidato ieri',
  'alza, abbassa, ripeti',
  'sì, il gatto ha un abbonamento',
  'hai letto tutto? impressionante',
];

// ------------------------------------------------------------ ESPLORA

function freeView() {
  const el = mount(`
  <div class="explore">
    ${stageHtml()}
    <div class="free-top">
      <button class="btn warn icon" id="back" aria-label="Esci">✕</button>
      <div class="muted small free-help">WASD/frecce · Shift corri · Spazio salta · E gesto · tocca gli oggetti</div>
    </div>
    <div class="joy" id="joy"><i></i></div>
    <div class="free-btns">
      <button class="btn icon" id="emote" aria-label="Gesto">☺</button>
      <button class="btn go icon" id="jump" aria-label="Salta">⤒</button>
    </div>
  </div>`);
  const stage = makeStage($('#stage', el));
  stage.setFree();
  audio.unlock();
  const inp = stage.input;
  const keys = new Set<string>();
  const sync = () => {
    const k = (...c: string[]) => c.some((x) => keys.has(x));
    if (joyId >= 0) return;
    inp.x = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    inp.y = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    inp.run = k('ShiftLeft', 'ShiftRight');
  };
  const onDown = (e: KeyboardEvent) => {
    if (e.repeat && e.code === 'Space') return;
    if (e.code === 'Space') { e.preventDefault(); inp.jump = true; }
    else if (e.code === 'KeyE') stage.free?.playEmote();
    else if (e.code === 'Escape') home();
    keys.add(e.code); sync();
    if (e.code.startsWith('Arrow')) e.preventDefault();
  };
  const onUp = (e: KeyboardEvent) => { keys.delete(e.code); sync(); };
  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);

  // joystick virtuale
  const joy = $('#joy', el), knob = joy.firstElementChild as HTMLElement;
  let joyId = -1;
  const joyMove = (e: PointerEvent) => {
    const r = joy.getBoundingClientRect();
    const R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    inp.x = dx / R; inp.y = -dy / R;
    inp.run = l > R * 0.85;
  };
  joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyMove(e); e.stopPropagation(); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = (e: PointerEvent) => { if (e.pointerId !== joyId) return; joyId = -1; knob.style.transform = ''; inp.x = inp.y = 0; inp.run = false; sync(); };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);

  el.onclick = (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    if (t.id === 'back') home();
    else if (t.id === 'jump') inp.jump = true;
    else if (t.id === 'emote') stage.free?.playEmote();
    else if (t.id === 'reset-view') stage.resetView();
  };
  cleanup = () => {
    stage.dispose();
    window.removeEventListener('keydown', onDown);
    window.removeEventListener('keyup', onUp);
  };
}

// ------------------------------------------------------------ PROGRAMMA

function programView(p: Program) {
  const tl = buildTimeline(p);
  let exI = -1;
  const rows = p.rows.map((r) => {
    if (r.kind === 'rest') return `<div class="panel rest-card">⏸ RECUPERO ${formatTime(r.duration)} ${r.notes ? '· ' + esc(r.notes) : ''}</div>`;
    exI++;
    const { primary, secondary } = resolveExercise(r);
    const known = !!EXERCISES[r.exerciseId];
    const grouped = r.group && [tl.exercises[exI - 1], tl.exercises[exI + 1]].some((x) => x?.group === r.group);
    const repDur = r.phases.reduce((a, b) => a + b.duration, 0);
    return `<div class="panel ex-card${grouped ? ' grouped' : ''}">
      <div class="stack" style="gap:6px">
        <h3>${esc(r.name)}</h3>
        <div class="meta">${grouped ? `superserie ${esc(r.group!)} · ` : ''}${volumeLabel(r)} · ${repDur}s/rip · rec. serie ${r.restSets}s${r.restReps ? ` · pausa rip ${r.restReps}s` : ''} · dopo ${r.restAfter}s</div>
        <div class="chips">${setupChips(r)}${phaseChips(r)}</div>
        <div class="chips">${muscleChips(primary, secondary)}</div>
        ${r.notes ? `<div class="muted small">${esc(r.notes)}</div>` : ''}
        ${known ? '' : `<div class="small" style="color:var(--c4)">"${esc(r.exerciseId)}" non è in libreria: manichino generico</div>`}
      </div>
      <button class="btn ghost" data-study="${exI}">Studia</button>
    </div>`;
  }).join('');

  const el = mount(`
  <div class="screen">
    <div class="topbar"><button class="btn ghost icon" id="back">◀</button><h2>${esc(p.name)}</h2></div>
    <div class="row muted" style="margin:0 4px 10px">Durata stimata <b style="color:var(--c4);margin-left:6px">${formatTime(tl.duration)}</b></div>
    <button class="btn go big" id="start" style="width:calc(100% - 8px)">▶ INIZIA</button>
    <div class="stack" style="margin-top:12px">${rows}</div>
  </div>`);

  el.onclick = (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    if (t.id === 'back') home();
    else if (t.id === 'start') workoutView(p);
    else if (t.dataset.study) previewView(tl.exercises[+t.dataset.study], () => programView(p));
  };
}

// ------------------------------------------------------------ LIBRERIA

/**
 * Test guidato: su iOS il comportamento con la musica di altre app cambia tra versioni e tra Safari e app
 * in Home. Prova un pezzo alla volta, chiede se la musica continua e tiene la sessione che funziona.
 */
function musicTestView() {
  let wake: WakeLockSentinel | null = null;
  let tag: HTMLAudioElement | null = null;
  const beep = (type: SessionType) => { audio.sfxOn = true; audio.setSession(type); audio.unlock().then(() => audio.play('go')); };
  const steps: { id: string; name: string; run: () => void }[] = [
    { id: 'apertura', name: 'Solo app aperta, nessun suono', run: () => {} },
    { id: 'schermo', name: 'Schermo sempre acceso, nessun suono', run: () => { navigator.wakeLock?.request('screen').then((w) => { wake = w; }, () => {}); } },
    { id: 'ambient', name: 'Bip, sessione ambient', run: () => beep('ambient') },
    { id: 'auto', name: 'Bip, sessione auto', run: () => beep('auto') },
    { id: 'transient', name: 'Bip, sessione transient', run: () => beep('transient') },
    { id: 'voce', name: 'Voce registrata, sessione ambient', run: () => {
      audio.voiceOn = voice.on = voice.useClips = true;
      audio.setSession('ambient');
      audio.unlock().then(() => voice.say({ text: '', parts: ['p:test'] }));
    } },
    { id: 'file', name: 'File audio, sessione ambient', run: () => { audio.setSession('ambient'); tag = new Audio(beepWav()); tag.play().catch(() => {}); } },
  ];
  const res: Record<string, string> = {};
  let i = 0;
  let ran = false;
  const reset = () => {
    voice.stop();
    audio.close();
    wake?.release(); wake = null;
    tag?.pause(); tag = null;
  };
  reset();
  const standalone = matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & { standalone?: boolean }).standalone;
  const ios = navigator.userAgent.match(/(?:OS|Version)[ /](\d+[._]\d+(?:[._]\d+)?)/)?.[1]?.replace(/_/g, '.') ?? '?';
  const report = () => `${versionLabel()} | ${standalone ? 'app in Home' : 'browser'} | versione ${ios} | ${audio.info} | ${steps.map((s) => `${s.id}: ${res[s.id] ?? '-'}`).join(', ')}`;
  const el = mount('<div class="screen"><div class="topbar"><button class="btn ghost icon" id="back">◀</button><h2>TEST MUSICA</h2></div><div class="panel stack" id="mt"></div></div>');
  const draw = () => {
    const s = steps[i];
    if (s) {
      $('#mt', el).innerHTML = `
        <h2>${i + 1}/${steps.length} · ${s.name}</h2>
        <div>1. Fai partire la musica dalla tua app e torna qui.</div>
        <button class="btn ${ran ? 'ghost' : 'go'}" id="run">2. ${ran ? 'Ripeti la prova' : 'Avvia la prova'}</button>
        ${ran ? `<div>3. La musica sta ancora suonando?</div>
        <div class="row"><button class="btn go" id="yes">Sì, continua</button><button class="btn" id="no">No, si è fermata</button></div>` : ''}`;
      return;
    }
    const good = (['ambient', 'auto', 'transient'] as const).find((k) => res[k] === 'ok');
    if (good) { settings.session = good; settings.mix = true; }
    applySettings();
    $('#mt', el).innerHTML = `
      <h2>RISULTATO</h2>
      <div>${good
        ? `Da ora l'app usa la sessione «${good}», con cui la musica è continuata.`
        : 'Con ogni tipo di suono la musica si ferma. Per tenerla accesa spegni Suoni e Voce: l\'allenamento va avanti con timer e modello, senza aprire l\'audio.'}</div>
      <textarea id="rep" readonly rows="6"></textarea>
      <div class="row"><button class="btn go" id="copy">Copia risultato</button>${good ? '' : '<button class="btn" id="mute">Spegni suoni e voce</button>'}</div>`;
    $<HTMLTextAreaElement>('#rep', el).value = report();
  };
  draw();
  el.onclick = (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    if (t.id === 'back') home();
    else if (t.id === 'run') { reset(); steps[i].run(); ran = true; draw(); }
    else if (t.id === 'yes' || t.id === 'no') { res[steps[i].id] = t.id === 'yes' ? 'ok' : 'FERMA'; reset(); i++; ran = false; draw(); }
    else if (t.id === 'copy') navigator.clipboard?.writeText(report()).then(() => toast('Risultato copiato'), () => toast('Copia non riuscita: seleziona il testo'));
    else if (t.id === 'mute') { settings.sfx = settings.voice = false; applySettings(); home(); }
  };
  cleanup = () => { reset(); applySettings(); };
}

/** Breve bip in un file WAV (per provare l'elemento audio). */
function beepWav() {
  const sr = 8000, n = sr / 2;
  const d = new DataView(new ArrayBuffer(44 + n));
  const str = (o: number, t: string) => [...t].forEach((c, k) => d.setUint8(o + k, c.charCodeAt(0)));
  str(0, 'RIFF'); d.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); d.setUint32(16, 16, true);
  d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr, true);
  d.setUint16(32, 1, true); d.setUint16(34, 8, true); str(36, 'data'); d.setUint32(40, n, true);
  for (let k = 0; k < n; k++) d.setUint8(44 + k, 128 + Math.round(40 * Math.sin((k / sr) * 2 * Math.PI * 660)));
  return URL.createObjectURL(new Blob([d.buffer], { type: 'audio/wav' }));
}

function trophiesView() {
  const got = unlocked();
  const el = mount(`
  <div class="screen">
    <div class="topbar"><button class="btn ghost icon" id="back">◀</button><h2>TROFEI ${got.size}/${ACHIEVEMENTS.length}</h2></div>
    <div class="ach-grid">${ACHIEVEMENTS.map((a) => got.has(a.id)
      ? `<div class="ach"><div class="ic">${a.icon}</div><div class="nm">${esc(a.name)}</div></div>`
      : `<div class="ach locked"><div class="ic">${a.icon}</div><div class="nm">???</div></div>`).join('')}</div>
  </div>`);
  el.onclick = (e) => { if ((e.target as HTMLElement).closest('#back')) home(); };
}

function libraryView() {
  const el = mount(`
  <div class="screen">
    <div class="topbar"><button class="btn ghost icon" id="back">◀</button><h2>LIBRERIA 3D</h2></div>
    ${[...new Set(Object.values(EXERCISES).map((e) => e.category))].map((cat) => `
      <h3 style="margin:16px 4px 8px;color:var(--c4)">${esc(cat.toUpperCase())}</h3>
      <div class="lib">${Object.values(EXERCISES).filter((e) => e.category === cat).map((e) => `<button class="btn" data-ex="${e.id}">${esc(e.name)}</button>`).join('')}</div>`).join('')}
    <p class="muted">L'id da usare nel CSV è quello tra parentesi nella schermata dell'esercizio. Aprine uno per provare attrezzi, posizioni e lati: sotto trovi i valori da scrivere nel CSV.</p>
  </div>`);
  el.onclick = (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    if (t.id === 'back') home();
    else if (t.dataset.ex) {
      const d = EXERCISES[t.dataset.ex];
      const isStatic = JSON.stringify(d.a) === JSON.stringify(d.b);
      const row: ExerciseRow = {
        kind: 'exercise', exerciseId: d.id, name: d.name, sets: 1, reps: 1,
        phases: parsePhases(isStatic ? 'hold:4' : 'con:1.5|hold:0.8|ecc:2'),
        restReps: 0, restSets: 0, restAfter: 0, prep: 0, muscles: [], notes: '',
      };
      previewView(row, libraryView, true);
    }
  };
}

// ------------------------------------------------------------ STUDIO (solo modello)

function stageHtml() {
  return `<div class="stage" id="stage">
    <div class="tools"><button class="btn ghost icon" id="reset-view" title="Ripristina vista">⟲</button></div>
    <div class="hint">trascina per ruotare · pizzica per zoom</div>
  </div>`;
}

/** Una "giostra" che mostra tutto quello che la riga prevede: ogni lato e ogni posizione, una volta. */
function previewTimeline(row: ExerciseRow, k = 1) {
  const m = sideMode(row);
  const reps = (m === 'alt' || m === 'alt_set' ? 2 : 1) * (row.variants?.length || 1);
  const r: ExerciseRow = {
    ...row, sets: 1, reps, repsPerSet: undefined, group: undefined, prep: 0, restReps: 0, restSets: 0, restAfter: 0, restSides: 1,
    side: m === 'alt_set' ? 'alt' : m, variantEvery: 'rep', phases: row.phases.map((p) => ({ ...p, duration: p.duration * k })),
  };
  return buildTimeline({ name: 'preview', rows: [r] }, { loop: true });
}

/** pick = dalla libreria: si possono provare attrezzi, posizioni e lati. */
function previewView(row: ExerciseRow, back: () => void, pick = false) {
  const { def, primary, secondary } = resolveExercise(row);
  let tl = previewTimeline(row);

  const el = mount(`
  <div class="preview">
    <div class="head"><button class="btn ghost icon" id="back">◀</button><div class="name"><span id="pvname">${esc(row.name)}</span> <span class="muted small">(${esc(row.exerciseId)})</span></div></div>
    ${stageHtml()}
    <div class="foot">
      <div class="phase-box" id="pbox"><div class="phase-line"><span class="phase-name" id="pname">-</span><span class="phase-time" id="ptime"></span></div><div class="bar"><i id="pbar"></i></div></div>
      <div class="chips" id="chips">${phaseChips(row)}</div>
      ${pick ? '<div class="picker" id="picker"></div>' : `<div class="chips">${setupChips(row)}</div>`}
      <div class="chips" id="mus">${muscleChips(primary, secondary)}</div>
      <div class="cue" id="cue">${esc(row.notes || def.cue)}</div>
      <div class="controls">
        <button class="btn icon play" id="play">❚❚</button>
        <button class="btn icon ${settings.sfx ? 'on' : 'ghost'}" id="sfx">♪</button>
        <button class="btn ghost" id="slow">Lento ×0.5</button>
      </div>
    </div>
  </div>`);

  const stage = makeStage($('#stage', el));
  // in anteprima niente voce, solo suoni (se attivi)
  const prevVoice = voice.on;
  voice.on = false;
  let slow = false;
  let player = new Player(tl, audio, voice, { loop: true });
  const show = follower(stage, el);

  const makePlayer = () => {
    player.destroy();
    tl = previewTimeline(row, slow ? 2 : 1);
    player = new Player(tl, audio, voice, { loop: true });
    player.play();
    $('#play', el).textContent = '❚❚';
  };

  const renderPicker = () => {
    const c = { equip: row.equip, variant: row.variants?.[0] };
    const line = (k: string, col: string, opts: [string, string][], cur: string) => (opts.length < 2 ? '' :
      `<div class="pick"><span class="muted small">${col}</span>${opts.map(([v, l]) => `<button class="chip${v === cur ? ' active' : ''}" data-${k}="${v}" title="${v}">${esc(l)}</button>`).join('')}</div>`);
    const modes = sideModes(row.exerciseId, c);
    $('#picker', el).innerHTML =
      line('eq', 'equipment', equipOptions(row.exerciseId).map((e) => [e, e]), fit(row.exerciseId, c).equip) +
      line('va', 'variant', [['', 'standard'], ...variantOptions(row.exerciseId).map((v) => [v, v] as [string, string])], c.variant ?? '') +
      line('si', 'side', modes.map((m) => [m, m]), sideMode(row));
    const r = resolveExercise(row);
    $('#pvname', el).textContent = displayName(row.exerciseId, c);
    $('#mus', el).innerHTML = muscleChips(r.primary, r.secondary);
    $('#cue', el).textContent = r.def.cue;
  };
  if (pick) renderPicker();

  stage.driver = () => {
    const st = modelState(tl, player.pos);
    const s = st.s;
    show(row, s);
    const pb = $('#pbox', el);
    const kind = s.kind === 'phase' ? s.phase!.type : 'rest';
    if (pb.dataset.k !== kind + s.phaseIdx) {
      pb.dataset.k = kind + s.phaseIdx;
      pb.className = 'phase-box ' + kind;
      $('#pname', el).textContent = s.kind === 'phase' ? PHASE_LABEL[s.phase!.type] : '…';
      $('#chips', el).innerHTML = phaseChips(row, s.phaseIdx);
    }
    $('#ptime', el).textContent = s.kind === 'phase' ? Math.max(0, s.end - player.pos).toFixed(1) : '';
    $('#pbar', el).style.width = (st.p * 100).toFixed(1) + '%';
    return { t: st.t, intensity: st.intensity, idle: life(player.playing, st, player.pos) };
  };
  const life = lifeDriver(stage);

  player.play();

  el.onclick = (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    const { eq, va, si } = t.dataset;
    if (eq !== undefined || va !== undefined || si !== undefined) {
      if (eq !== undefined) row.equip = eq as Equip;
      if (va !== undefined) row.variants = va ? [va as VariantId] : undefined;
      // la variante vuole un altro attrezzo: lo cambia da sola
      const tools = va ? variantTools(row.exerciseId, va as VariantId) : undefined;
      if (tools && row.equip && !tools.includes(row.equip)) row.equip = undefined;
      if (si !== undefined) row.side = si as SideMode;
      // combinazione impossibile: torna allo standard e lo dice
      const f = fit(row.exerciseId, { equip: row.equip, variant: row.variants?.[0] });
      if (f.notes.length) { toast(f.notes[0]); row.variants = undefined; }
      renderPicker(); makePlayer();
      return;
    }
    if (t.id === 'back') back();
    else if (t.id === 'play') { player.toggle(); t.textContent = player.playing ? '❚❚' : '▶'; }
    else if (t.id === 'reset-view') stage.resetView();
    else if (t.id === 'sfx') { settings.sfx = !settings.sfx; applySettings(); audio.unlock(); t.className = `btn icon ${settings.sfx ? 'on' : 'ghost'}`; }
    else if (t.id === 'slow') { slow = !slow; t.className = `btn ${slow ? 'on' : 'ghost'}`; makePlayer(); }
  };

  cleanup = () => {
    player.destroy();
    stage.dispose();
    voice.on = prevVoice;
  };
}

/** Tiene il modello allineato a esercizio, posizione e lato del segmento, e mostra l'etichetta del lato. */
function follower(stage: Stage, el: HTMLElement) {
  const badge = document.createElement('div');
  badge.className = 'side-badge';
  $('#stage', el).appendChild(badge);
  let cur: ExerciseRow | null = null, key = '';
  return (row: ExerciseRow, seg: Segment) => {
    const { def, primary, secondary } = resolveExercise(row, seg);
    if (row === cur && def.key === key) return;
    // la camera cambia lato solo se ci si resta per un po' (non a ogni ripetizione)
    stage.setExercise(def, primary, secondary, row !== cur, seg.mode !== 'alt');
    cur = row; key = def.key;
    const v = (row.variants?.length ?? 0) > 1 ? (seg.variant ? variantLabel(row.exerciseId, seg.variant) : 'standard') : '';
    badge.textContent = [seg.mode !== 'both' && seg.side ? SIDE_LABEL[seg.side] : '', v].filter(Boolean).join(' · ');
    badge.dataset.side = seg.mode !== 'both' ? seg.side ?? '' : '';
  };
}

// ------------------------------------------------------------ ALLENAMENTO

const NUM = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];

/** Nome dell'esercizio (con posizione e attrezzo) come clip registrate, se è uno della libreria. */
function exClip(ex: ExerciseRow): string[] {
  if (!EXERCISES[ex.exerciseId]) return [];
  const v = ex.variants?.length === 1 ? ex.variants[0] : '';
  const f = fit(ex.exerciseId, { equip: ex.equip, furn: ex.furn, variant: v });
  const parts = [`ex:${f.id}`];
  if (f.variant) parts.push(variantClip(f.id, f.variant));
  if (displayName(f.id, { equip: f.equip }).endsWith(EQUIP_LABEL[f.equip])) parts.push(`q:${f.equip}`);
  return parts.filter(hasClip);
}

function speakFor(seg: Segment, tl: Timeline): Speech | null {
  const ex = tl.exercises[seg.ex];
  const secs = Math.round(seg.end - seg.start);
  const rec = ['p:recupero', numClip(secs), 'p:secondi'];
  const next = exClip(ex);
  const say = (...x: (Speech | null | false)[]): Speech => {
    const l = x.filter((y): y is Speech => !!y);
    return { text: l.map((y) => y.text).join(' '), parts: l.flatMap((y) => y.parts ?? []) };
  };
  // cosa cambia nella serie che arriva: lato, posizione, numero di ripetizioni
  const side: Speech | null = seg.mode === 'both' ? null
    : seg.mode === 'alt' ? { text: 'Alternando i lati.', parts: ['p:alternando'] }
    : seg.side === 'L' ? { text: 'Lato sinistro.', parts: ['p:lato_sinistro'] } : { text: 'Lato destro.', parts: ['p:lato_destro'] };
  const manyV = (ex.variants?.length ?? 0) > 1 && ex.variantEvery === 'set' && seg.variant;
  const variant: Speech | null = manyV ? { text: `${variantLabel(ex.exerciseId, seg.variant as VariantId)}.`, parts: [variantClip(ex.exerciseId, seg.variant as VariantId)] } : null;
  const repsTxt: Speech | null = seg.reps > 1 ? { text: `${seg.reps} ripetizioni.`, parts: [numClip(seg.reps), 'p:ripetizioni'] } : null;
  switch (seg.kind) {
    case 'prep':
      return say(
        { text: `${ex.name}.`, parts: next.length ? next : ['p:prossimo'] },
        ex.sets > 1 && !ex.repsPerSet && { text: `${ex.sets} serie da`, parts: [numClip(ex.sets), 'p:serie_da'] },
        repsTxt, seg.mode === 'each' && { text: 'Per lato.', parts: ['p:per_lato'] },
        variant, side, { text: 'In posizione.', parts: ['p:in_posizione'] });
    case 'phase': {
      if (seg.phaseIdx === 0) {
        if (seg.reps === 1) return seg.set > 1 || ex.sets > 1 ? { text: `Serie ${seg.set}`, parts: ['p:serie', numClip(seg.set)] } : { text: 'Via', parts: ['p:via'] };
        if (seg.rep === seg.reps) return { text: 'Ultima!', parts: ['p:ultima'] };
        return { text: NUM[seg.rep] ?? String(seg.rep), parts: [numClip(seg.rep)] };
      }
      if (!settings.voicePhases) return null;
      const w = ({ con: 'contrai', ecc: 'rilascia', hold: 'tieni' } as const)[seg.phase!.type];
      return { text: w, parts: [`p:${w}`] };
    }
    case 'rest-side':
      return say({ text: 'Cambio lato.', parts: ['p:cambio_lato'] }, side);
    case 'rest-set':
      return say({ text: `Serie completata. Recupero ${secs} secondi.`, parts: ['p:serie_completata', ...rec] },
        !!ex.repsPerSet && seg.reps !== repsOf(ex, seg.set - 1) && repsTxt, variant, (seg.mode === 'alt_set' || seg.mode === 'each') && side);
    case 'rest-ex':
      return { text: `${seg.set > 1 || seg.label === 'CAMBIO' ? 'Serie' : 'Esercizio'} ${seg.set > 1 || seg.label === 'CAMBIO' ? 'completata' : 'completato'}. Recupero ${secs} secondi. Poi: ${ex.name}.`, parts: [seg.set > 1 || seg.label === 'CAMBIO' ? 'p:serie_completata' : 'p:esercizio_completato', ...rec, ...(next.length ? ['p:poi', ...next] : [])] };
    case 'rest':
      return { text: `Recupero ${secs} secondi. Poi: ${ex.name}.`, parts: [...rec, ...(next.length ? ['p:poi', ...next] : [])] };
    case 'rest-rep':
      return seg.end - seg.start >= 4 ? { text: 'Pausa', parts: ['p:pausa'] } : null;
    case 'done':
      return { text: 'Allenamento completato. Grande!', parts: ['p:done'] };
  }
}

function workoutView(p: Program) {
  const tl = buildTimeline(p);
  const el = mount(`
  <div class="workout">
    ${stageHtml()}
    <div class="hud">
      <div class="hud-head">
        <div class="title"><div class="px" id="exn"></div><div class="name" id="name"></div></div>
        <button class="btn warn icon" id="quit" aria-label="Esci">✕</button>
      </div>
      <div class="counters">
        <div class="counter">
          <button class="btn ghost step" id="prevset" aria-label="Serie precedente">◀</button>
          <div class="mid"><div class="lbl">SERIE</div><div class="val" id="set"></div></div>
          <button class="btn ghost step" id="nextset" aria-label="Serie successiva">▶</button>
        </div>
        <div class="counter">
          <button class="btn ghost step" id="prev" aria-label="Ripetizione precedente">◀</button>
          <div class="mid"><div class="lbl">RIP.</div><div class="val" id="rep"></div><div class="left" id="left"></div></div>
          <button class="btn ghost step" id="nextb" aria-label="Ripetizione successiva">▶</button>
        </div>
      </div>
      <div class="phase-box" id="pbox">
        <div class="phase-line"><span class="phase-name" id="pname"></span><span class="phase-time" id="ptime"></span></div>
        <div class="bar"><i id="pbar"></i></div>
      </div>
      <div class="chips" id="chips"></div>
      <div class="next-up" id="next"></div>
      <div class="total"><span id="tel">0:00</span><div class="bar"><i id="tbar"></i></div><span id="trem"></span></div>
      <div class="controls">
        <button class="btn go icon play" id="play" aria-label="Play/pausa">▶</button>
        <button class="btn icon ${settings.sfx ? 'on' : 'ghost'}" id="sfx" aria-label="Suoni">♪</button>
        <button class="btn icon ${settings.voice ? 'on' : 'ghost'}" id="vox" aria-label="Voce">🗣</button>
      </div>
    </div>
  </div>`);

  const stage = makeStage($('#stage', el));
  const player = new Player(tl, audio, voice, { speak: speakFor });
  let wake: WakeLockSentinel | null = null;
  const overlay = document.createElement('div');
  overlay.className = 'overlay-label';
  $('#stage', el).appendChild(overlay);

  const requestWake = async () => {
    try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => (wake = null)); } } catch { /* non supportato o negato */ }
  };
  const onVis = () => { if (document.visibilityState === 'visible' && player.playing) requestWake(); };
  document.addEventListener('visibilitychange', onVis);

  const show = follower(stage, el);

  const updateStatic = (seg: Segment) => {
    const ex = tl.exercises[seg.ex];
    show(ex, seg);
    const load = loadOf(ex, seg.set);
    $('#exn', el).textContent = `ESERCIZIO ${seg.ex + 1}/${tl.exercises.length}${load ? ` · ${load}` : ''}`;
    $('#name', el).textContent = ex.name;
    $('#set', el).innerHTML = `${seg.set}<small>/${ex.sets}</small>`;
    // durante i recuperi mostra la ripetizione che sta per iniziare
    $('#rep', el).innerHTML = `${seg.rep}<small>/${seg.reps}</small>`;
    const after = seg.reps - seg.rep;
    $('#left', el).textContent =
      seg.kind === 'done' ? '' :
      seg.kind === 'phase' ? (after > 0 ? `altre ${after}` : 'ultima!') :
      `da fare ${after + 1}`;
    const kind = seg.kind === 'phase' ? seg.phase!.type : seg.kind === 'prep' ? 'prep' : seg.kind === 'done' ? 'rest' : 'rest';
    $('#pbox', el).className = 'phase-box ' + kind;
    const arrow = seg.kind === 'phase' ? { con: ' ▲', ecc: ' ▼', hold: ' ■' }[seg.phase!.type] : '';
    $('#pname', el).textContent = seg.label + arrow;
    $('#chips', el).innerHTML = seg.kind === 'done' ? '' : phaseChips(ex, seg.kind === 'phase' ? seg.phaseIdx : -1);
    const nxt = seg.kind === 'rest-ex' || seg.kind === 'rest' ? `Prossimo: ${ex.name} — ${volumeLabel(ex)}` : seg.kind === 'prep' ? (ex.notes || resolveExercise(ex, seg).def.cue) : ex.notes;
    $('#next', el).textContent = nxt;
    if (seg.kind === 'done') doneOverlay();
  };

  let lastRepKey = '';
  player.onSegment = (_i, seg) => {
    updateStatic(seg);
    if (seg.kind === 'phase' && seg.phaseIdx === 0 && player.playing) {
      const key = `${seg.ex}:${seg.set}:${seg.rep}:${seg.side ?? ''}`;
      if (key !== lastRepKey) {
        lastRepKey = key;
        const n = load('fcg.reps', 0) + 1; save('fcg.reps', n);
        if (n >= 100) unlock('reps100');
        if (n >= 1000) unlock('reps1000');
      }
    }
  };
  let backN = 0;
  const skipBack = () => { player.skip(-1); if (++backN === 10) unlock('timetravel'); };

  stage.driver = () => {
    const st = modelState(tl, player.pos);
    if (st.i !== lastI) { lastI = st.i; updateStatic(st.s); }
    const s = st.s;
    const remaining = Number.isFinite(s.end) ? s.end - player.pos : 0;
    $('#ptime', el).textContent = s.kind === 'done' ? '' : remaining >= 10 ? formatTime(remaining) : remaining.toFixed(1);
    $('#pbar', el).style.width = (st.p * 100).toFixed(1) + '%';
    $('#tel', el).textContent = formatTime(player.pos);
    $('#trem', el).textContent = '-' + formatTime(tl.duration - player.pos);
    $('#tbar', el).style.width = ((player.pos / tl.duration) * 100).toFixed(2) + '%';
    overlay.textContent = !player.playing && s.kind !== 'done' ? (player.pos === 0 ? 'TOCCA ▶' : 'PAUSA') : '';
    return { t: st.t, intensity: player.playing || s.kind === 'done' ? st.intensity : st.intensity * 0.6, idle: life(player.playing, st, player.pos) };
  };
  const life = lifeDriver(stage);
  let lastI = -1;

  const setPlayBtn = () => {
    const b = $('#play', el);
    b.textContent = player.playing ? '❚❚' : '▶';
    b.className = `btn icon play ${player.playing ? 'ghost' : 'go'}`;
  };
  const toggle = async () => {
    // l'audio si sblocca subito, dentro il gesto: niente attese prima
    if (!player.playing) { audio.unlock(); voice.unlock(); requestWake(); }
    else { wake?.release(); }
    await player.toggle();
    setPlayBtn();
  };
  player.onEnd = () => { setPlayBtn(); wake?.release(); const n = load('fcg.done', 0) + 1; save('fcg.done', n); unlock('first'); if (n >= 10) unlock('ten');
    const h = new Date().getHours();
    if (h < 5) unlock('owl'); else if (h < 7) unlock('dawn');
    if (tl.duration >= 3600) unlock('marathon');
  };

  // se il sistema sospende l'audio (chiamata, blocco schermo iOS) mettiamo in pausa davvero
  audio.onState = () => { if (audio.needed && audio.opened && audio.ctx.state !== 'running' && player.playing) { player.pause(); setPlayBtn(); } };

  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (e.shiftKey && e.code === 'ArrowRight') player.skipSet(1);
    else if (e.shiftKey && e.code === 'ArrowLeft') player.skipSet(-1);
    else if (e.code === 'ArrowRight') player.skip(1);
    else if (e.code === 'ArrowLeft') skipBack();
  };
  window.addEventListener('keydown', onKey);

  const doneOverlay = () => {
    $('#pname', el).textContent = 'FINITO!';
    $('#next', el).textContent = `Tempo totale ${formatTime(tl.duration)} · ${tl.exercises.length} esercizi`;
    $('#left', el).textContent = '';
  };

  el.onclick = (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    if (t.id === 'play') toggle();
    else if (t.id === 'prevset') player.skipSet(-1);
    else if (t.id === 'nextset') player.skipSet(1);
    else if (t.id === 'prev') skipBack();
    else if (t.id === 'nextb') player.skip(1);
    else if (t.id === 'reset-view') stage.resetView();
    else if (t.id === 'sfx') { settings.sfx = !settings.sfx; applySettings(); audio.unlock(); t.className = `btn icon ${settings.sfx ? 'on' : 'ghost'}`; }
    else if (t.id === 'vox') { settings.voice = !settings.voice; applySettings(); audio.unlock(); voice.unlock(); t.className = `btn icon ${settings.voice ? 'on' : 'ghost'}`; if (!settings.voice) voice.pause(); }
    else if (t.id === 'quit') {
      if (player.pos <= 0 || player.pos >= tl.duration) return programView(p);
      const was = player.playing;
      if (was) { player.pause(); setPlayBtn(); }
      ask('Uscire dall\'allenamento?', 'Esci', 'Continua').then((ok) => {
        if (ok) programView(p);
        else if (was) toggle();
      });
    }
  };

  updateStatic(tl.segments[0]);
  setPlayBtn();

  cleanup = () => {
    player.destroy();
    stage.dispose();
    wake?.release();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('keydown', onKey);
    audio.onState = null;
  };
}

// ------------------------------------------------------------ FORMATO

function formatView() {
  const prompt = claudePrompt();
  const el = mount(`
  <div class="screen">
    <div class="topbar"><button class="btn ghost icon" id="back">◀</button><h2>FORMATO CSV</h2></div>
    <div class="panel stack">
      <div>Una riga per esercizio. Separatore <code>,</code> o <code>;</code>. Righe che iniziano con <code>#</code> sono commenti.</div>
      <table class="spec"><tr><th>COLONNA</th><th>SIGNIFICATO</th><th>DEFAULT</th></tr>
      ${COLUMNS.map(([c, d, def]) => `<tr><td><code>${c}</code></td><td>${esc(d)}</td><td class="muted">${esc(def)}</td></tr>`).join('')}
      </table>
      <h3>ESEMPIO</h3>
      <pre class="code">${esc(EXAMPLE)}</pre>
      <h3>ID ESERCIZI 3D</h3>
      <div class="chips">${Object.keys(EXERCISES).map((k) => `<span class="chip">${k}</span>`).join('')}</div>
      <h3>ID MUSCOLI</h3>
      <div class="chips">${Object.keys(MUSCLES).map((k) => `<span class="chip">${k}</span>`).join('')}</div>
      <div class="row">
        <button class="btn go" id="copy">Copia prompt per Claude</button>
        <button class="btn" id="tpl">Scarica template</button>
        <button class="btn ghost" id="dl-demo">Scarica demo</button>
      </div>
      <pre class="code" style="white-space:pre-wrap">${esc(prompt)}</pre>
    </div>
  </div>`);
  const download = (name: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => toast('Copiato negli appunti'), () => {});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  el.onclick = async (e) => {
    const t = (e.target as HTMLElement).closest('button');
    if (!t) return;
    if (t.id === 'back') home();
    else if (t.id === 'copy') {
      try { await navigator.clipboard.writeText(prompt); toast('Prompt copiato!'); } catch { toast('Copia non riuscita: seleziona il testo qui sotto'); }
    } else if (t.id === 'tpl') download('programma.csv', CSV_HEADER + '\n');
    else if (t.id === 'dl-demo') download('demo.csv', demoCsv);
  };
}

home();

// aggiornamenti PWA: niente ricarica mentre c'è una scena 3D (allenamento, esplora, libreria)
setupUpdates(() => !!document.querySelector('.stage-canvas'));
