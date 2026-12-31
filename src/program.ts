// Modello dati del programma + parser CSV + costruzione della timeline.

import { EXERCISES } from './model/exercises';
import { normalizeMuscle } from './model/mannequin';
import {
  displayName, fit, parseEquipment, parseSide, parseVariant, sideModes,
  type Choice, type Equip, type Furn, type Side, type SideMode, type VariantId,
} from './model/variants';

export type PhaseType = 'con' | 'ecc' | 'hold';

export interface Phase {
  type: PhaseType;
  duration: number; // secondi
  /** Posizione obiettivo 0..1 (0 = allungato, 1 = contratto). Solo con/ecc. */
  target: number;
}

export interface ExerciseRow {
  kind: 'exercise';
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  phases: Phase[];
  restReps: number;
  restSets: number;
  restAfter: number;
  prep: number;
  muscles: string[]; // vuoto = usa quelli della libreria
  notes: string;
  // --- campi opzionali (assenti nei programmi salvati con versioni precedenti) ---
  /** Ripetizioni diverse serie per serie (piramidali). */
  repsPerSet?: number[];
  side?: SideMode;
  /** Pausa per cambiare lato dentro la stessa serie (side = each). */
  restSides?: number;
  equip?: Equip;
  furn?: Furn;
  /** Una o più posizioni/prese; '' = quella standard. */
  variants?: (VariantId | '')[];
  /** Quando si passa alla posizione successiva. */
  variantEvery?: 'rep' | 'set';
  /** Carico mostrato, uno per serie (l'ultimo vale anche per le successive). */
  loads?: string[];
  /** Righe consecutive con lo stesso gruppo = superserie / circuito. */
  group?: string;
}

export interface RestRow {
  kind: 'rest';
  duration: number;
  notes: string;
}

export type Row = ExerciseRow | RestRow;

export interface Program {
  name: string;
  rows: Row[];
}

// ---------------------------------------------------------------- CSV

/** Parser CSV RFC4180 con autodetect del separatore (`,` `;` o tab). */
type CsvRow = string[] & { line?: number };

export function parseCsvText(text: string): CsvRow[] {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith('#')) ?? '';
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const);
  const sep = counts.sort((a, b) => b[1] - a[1])[0][0];

  const rows: CsvRow[] = [];
  let row: CsvRow = [];
  let line = 1;
  const end = () => { row.push(field); field = ''; row.line = line; rows.push(row); row = []; };
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      end();
      line++;
    } else field += c;
  }
  if (field !== '' || row.length) end();
  return rows.filter((r) => r.some((f) => f.trim() !== '') && !r[0].trim().startsWith('#'));
}

const PHASE_ALIASES: Record<string, PhaseType> = {
  con: 'con', c: 'con', conc: 'con', concentric: 'con', concentrica: 'con', up: 'con',
  ecc: 'ecc', e: 'ecc', eccentric: 'ecc', eccentrica: 'ecc', down: 'ecc',
  hold: 'hold', h: 'hold', iso: 'hold', isometric: 'hold', isometrica: 'hold', fermo: 'hold',
};

/** "ecc:3|hold:1|con:1" — opzionale @percentuale: "con:1@50" = arriva a metà corsa. */
export function parsePhases(src: string): Phase[] {
  const out: Phase[] = [];
  for (const raw of src.split(/[|>]/)) {
    const tok = raw.trim().toLowerCase();
    if (!tok) continue;
    const m = tok.match(/^([a-z]+)\s*:\s*([\d.]+)\s*(?:@\s*([\d.]+))?$/);
    if (!m) throw new Error(`fase non valida "${raw.trim()}" (atteso es. con:2)`);
    const type = PHASE_ALIASES[m[1]];
    if (!type) throw new Error(`tipo di fase sconosciuto "${m[1]}" (usa con / ecc / hold)`);
    const duration = parseFloat(m[2]);
    if (!(duration > 0)) throw new Error(`durata non valida in "${raw.trim()}"`);
    let target = type === 'con' ? 1 : 0;
    if (m[3] !== undefined) target = Math.min(100, Math.max(0, parseFloat(m[3]))) / 100;
    out.push({ type, duration, target });
  }
  if (!out.length) throw new Error('nessuna fase definita');
  return out;
}

const COLS = ['program', 'exercise_id', 'name', 'sets', 'reps', 'phases', 'rest_reps', 'rest_sets', 'rest_after', 'prep', 'muscles', 'notes',
  'equipment', 'variant', 'side', 'rest_sides', 'load', 'group'] as const;
type Col = (typeof COLS)[number];
/** Intestazioni alternative accettate. */
const COL_ALIAS: Record<string, Col> = {
  id: 'exercise_id', exercise: 'exercise_id', esercizio: 'exercise_id', programma: 'program', nome: 'name', serie: 'sets', ripetizioni: 'reps', fasi: 'phases', tempo: 'phases',
  attrezzo: 'equipment', attrezzi: 'equipment', tool: 'equipment', variante: 'variant', position: 'variant', posizione: 'variant', grip: 'variant',
  lato: 'side', sides: 'side', rest_side: 'rest_sides', carico: 'load', weight: 'load', peso: 'load', superset: 'group', gruppo: 'group', circuit: 'group',
  muscoli: 'muscles', note: 'notes',
};
export const DEFAULT_REST_SIDES = 5;

export interface ParseResult {
  programs: Program[];
  /** Righe scartate. */
  errors: string[];
  /** Righe caricate, ma con qualcosa di diverso da quanto scritto. */
  warnings: string[];
}

/** Lista per serie: "12>10>8". */
const perSet = (v: string) => v.split('>').map((x) => x.trim()).filter(Boolean);

/** Id della libreria più simile (errori di battitura). */
function nearestId(id: string): string | null {
  const dist = (a: string, b: string) => {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  };
  const best = Object.keys(EXERCISES).map((k) => [k, dist(id, k)] as const).sort((a, b) => a[1] - b[1])[0];
  return best && best[1] <= Math.max(2, Math.floor(id.length / 4)) ? best[0] : null;
}

export function parseProgramCsv(text: string): ParseResult {
  // righe di commento e blocchi ``` copiati insieme al CSV
  const table = parseCsvText(text.replace(/^\s*```.*$/gm, ''));
  const errors: string[] = [], warnings: string[] = [];
  if (!table.length) return { programs: [], errors: ['file vuoto'], warnings };

  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_')).map((h) => COL_ALIAS[h] ?? h);
  const idx = Object.fromEntries(COLS.map((c) => [c, header.indexOf(c)])) as Record<Col, number>;
  if (idx.exercise_id < 0) return { programs: [], errors: ['colonna obbligatoria mancante: exercise_id'], warnings };
  const extra = header.filter((h) => h && !(COLS as readonly string[]).includes(h));
  if (extra.length) warnings.push(`colonne sconosciute ignorate: ${extra.join(', ')}`);

  const byName = new Map<string, Program>();
  const noRest = new Set<Row>(); // righe senza rest_after
  table.slice(1).forEach((r) => {
    const line = r.line ?? 0;
    const get = (c: Col) => (idx[c] >= 0 ? (r[idx[c]] ?? '').trim() : '');
    const toNum = (c: Col, v: string) => {
      const m = v.replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(?:s|sec)?$/i);
      if (!m) throw new Error(`${c} non valido: "${v}"`);
      return parseFloat(m[1]);
    };
    const num = (c: Col, def: number) => { const v = get(c); return v === '' ? def : toNum(c, v); };
    const warn = (m: string) => warnings.push(`riga ${line}: ${m}`);
    try {
      if (r.length > header.length && r.slice(header.length).some((f) => f.trim())) warn('più campi delle colonne: manca una virgoletta attorno a un testo con virgole?');
      const progName = get('program') || 'Programma';
      let prog = byName.get(progName);
      if (!prog) { prog = { name: progName, rows: [] }; byName.set(progName, prog); }
      const id = get('exercise_id').toLowerCase().replace(/[\s-]+/g, '_');
      if (!id) throw new Error('exercise_id vuoto');
      if (id === 'rest' || id === 'recupero') {
        const d = num('rest_after', 0) || num('prep', 0);
        if (!(d > 0)) throw new Error('riga di recupero senza durata (usa rest_after)');
        prog.rows.push({ kind: 'rest', duration: d, notes: get('notes') || get('name') });
        return;
      }
      if (!EXERCISES[id]) {
        const n = nearestId(id);
        warn(`"${id}" non è in libreria: manichino generico${n ? ` (forse "${n}"?)` : ''}`);
      }

      const phases = parsePhases(get('phases') || 'con:1|ecc:2');
      const restReps = num('rest_reps', 0);
      // reps: "10", "12>10>8" (una per serie), "40s" (quante ne stanno in 40 secondi)
      const repDur = phases.reduce((a, p) => a + p.duration, 0) + restReps;
      const repsList = (perSet(get('reps')).length ? perSet(get('reps')) : ['1']).map((v) => {
        const n = toNum('reps', v);
        return Math.max(1, Math.round(/s/i.test(v) ? (n + restReps) / repDur : n));
      });
      const loads = perSet(get('load'));
      const varSrc = get('variant');
      const bySet = varSrc.includes('>');
      const sets = Math.max(1, Math.round(num('sets', Math.max(repsList.length, loads.length))));
      if (repsList.length > 1 && repsList.length !== sets) warn(`reps ha ${repsList.length} valori per ${sets} serie${repsList.length < sets ? ': l\'ultimo vale anche per le successive' : ''}`);

      const eq = parseEquipment(get('equipment'));
      if (eq.unknown.length) warn(`attrezzo sconosciuto "${eq.unknown.join(', ')}"`);
      const variants = varSrc.split(/[|>]/).map((v) => v.trim()).filter(Boolean).flatMap((v) => {
        const p = parseVariant(v);
        if (p === null) { warn(`variante sconosciuta "${v}"`); return []; }
        return [p];
      });
      const choice = (v?: VariantId | ''): Choice => ({ equip: eq.equip, furn: eq.furn, variant: v });
      for (const v of variants.length ? variants : ['' as const]) for (const n of fit(id, choice(v)).notes) warn(n);

      const modes = sideModes(id, choice(variants[0]));
      let side: SideMode | undefined;
      if (get('side')) {
        const s = parseSide(get('side'));
        if (!s) warn(`side sconosciuto "${get('side')}" (usa ${modes.join(', ')})`);
        else if (!modes.includes(s)) warn(`${id} non si può fare con side "${s}": uso ${modes[0]} (possibili: ${modes.join(', ')})`);
        else side = s;
      }

      const mus = get('muscles') ? get('muscles').toLowerCase().split(/[;|/]/).map((s) => s.trim()).filter(Boolean) : [];
      const bad = mus.filter((m) => !normalizeMuscle(m.replace(/^~/, '')));
      if (bad.length) warn(`muscoli sconosciuti: ${bad.join(', ')}`);

      const row: ExerciseRow = {
        kind: 'exercise',
        exerciseId: id,
        name: get('name') || displayName(id, choice(variants.length === 1 ? variants[0] : '')),
        sets,
        reps: repsList[0],
        phases,
        restReps,
        restSets: num('rest_sets', 60),
        restAfter: num('rest_after', 90),
        prep: num('prep', 5),
        muscles: mus.filter((m) => !bad.includes(m)),
        notes: get('notes'),
      };
      if (repsList.length > 1) row.repsPerSet = repsList;
      if (side) row.side = side;
      if (get('rest_sides')) row.restSides = num('rest_sides', DEFAULT_REST_SIDES);
      if (eq.equip) row.equip = eq.equip;
      if (eq.furn) row.furn = eq.furn;
      if (variants.length) { row.variants = variants; row.variantEvery = bySet ? 'set' : 'rep'; }
      if (loads.length) row.loads = loads;
      if (get('group')) row.group = get('group');
      if (!get('rest_after')) noRest.add(row);
      prog.rows.push(row);
    } catch (e) {
      errors.push(`riga ${line}: ${(e as Error).message}`);
    }
  });
  // dentro una superserie, senza indicazioni, si passa subito all'esercizio dopo
  for (const p of byName.values()) p.rows.forEach((row, i) => {
    const nx = p.rows[i + 1];
    if (row.kind === 'exercise' && row.group && nx?.kind === 'exercise' && nx.group === row.group && noRest.has(row)) row.restAfter = 0;
  });
  const programs = [...byName.values()].filter((p) => p.rows.some((r) => r.kind === 'exercise'));
  return { programs, errors, warnings };
}

// ---------------------------------------------------------------- lati, serie, varianti

const at = <T>(list: T[] | undefined, set: number): T | undefined => list && list[Math.min(set, list.length) - 1];
export const repsOf = (row: ExerciseRow, set: number) => at(row.repsPerSet, set) ?? row.reps;
export const loadOf = (row: ExerciseRow, set: number) => at(row.loads, set) ?? '';

/** Se si alternano anche i lati, la posizione cambia dopo averli fatti tutti e due. */
export function variantOf(row: ExerciseRow, set: number, rep: number, mode?: SideMode): VariantId | '' {
  const v = row.variants;
  if (!v?.length) return '';
  const n = row.variantEvery === 'set' ? (mode === 'alt_set' ? Math.ceil(set / 2) : set) : mode === 'alt' ? Math.ceil(rep / 2) : rep;
  return v[(n - 1) % v.length];
}

/** Modo dei lati effettivo: colonna `side`, altrimenti "(sx)/(dx)" nel nome, altrimenti quello dell'esercizio. */
export function sideMode(row: ExerciseRow): SideMode {
  const modes = sideModes(row.exerciseId, { equip: row.equip, furn: row.furn, variant: variantOf(row, 1, 1) });
  if (row.side && modes.includes(row.side)) return row.side;
  if (modes[0] === 'each') {
    const txt = `${row.name} ${row.notes}`.toLowerCase();
    const l = /(^|[^a-zà-ù])(sx|sinistr[oa]|left)(?![a-zà-ù])/.test(txt), r = /(^|[^a-zà-ù])(dx|destr[oa]|right)(?![a-zà-ù])/.test(txt);
    if (l !== r) return l ? 'left' : 'right';
  }
  return EXERCISES[row.exerciseId] ? modes[0] : 'both';
}

/** Lato di una ripetizione (undefined = tutti e due insieme). Si parte sempre dal destro. */
function sideAt(mode: SideMode, set: number, rep: number, pass: number): Side | undefined {
  switch (mode) {
    case 'left': return 'L';
    case 'right': return 'R';
    case 'alt': return rep % 2 ? 'R' : 'L';
    case 'alt_set': return set % 2 ? 'R' : 'L';
    case 'each': return pass === 0 ? 'R' : 'L';
    default: return undefined;
  }
}

/** "3 × 10 per lato", "3 × 12/10/8"… */
export function volumeLabel(row: ExerciseRow): string {
  const mode = sideMode(row);
  const reps = row.repsPerSet ? row.repsPerSet.join('/') : String(row.reps);
  const s = ({ both: '', left: ' solo sinistra', right: ' solo destra', alt: ' alternate', alt_set: ' (lato alternato a ogni serie)', each: ' per lato' } as const)[mode];
  return `${row.sets} × ${reps}${s}`;
}

// ---------------------------------------------------------------- TIMELINE

export type SegmentKind = 'prep' | 'phase' | 'rest-rep' | 'rest-side' | 'rest-set' | 'rest-ex' | 'rest' | 'done';

export interface Segment {
  kind: SegmentKind;
  start: number;
  end: number;
  /** Indice dell'esercizio mostrato (per i recuperi tra esercizi: il prossimo). */
  ex: number;
  set: number; // 1-based
  rep: number; // 1-based
  phaseIdx: number;
  phase?: Phase;
  /** Stato del modello (0..1) a inizio/fine segmento. */
  t0: number;
  t1: number;
  label: string;
  /** Ripetizioni di questa serie (per lato, se side = each). */
  reps: number;
  mode: SideMode;
  side?: Side;
  variant: VariantId | '';
}

export interface Timeline {
  segments: Segment[];
  exercises: ExerciseRow[];
  duration: number;
}

/** Posizione iniziale di una ripetizione: allungato se il primo movimento è concentrico. */
export function initialT(phases: Phase[]): number {
  const first = phases.find((p) => p.type !== 'hold');
  if (!first) return 0;
  return first.type === 'con' ? 0 : 1;
}

export const PHASE_LABEL: Record<PhaseType, string> = {
  con: 'CONCENTRICA',
  ecc: 'ECCENTRICA',
  hold: 'ISOMETRICA',
};

/** Blocco = una riga di esercizio, oppure più righe consecutive dello stesso gruppo (superserie). */
interface Block { rest?: RestRow; items: { row: ExerciseRow; ex: number }[] }

export function buildTimeline(program: Program, opts: { loop?: boolean } = {}): Timeline {
  const segments: Segment[] = [];
  const exercises: ExerciseRow[] = [];
  let t = 0;
  const push = (s: Omit<Segment, 'start' | 'end'>, d: number) => {
    if (d <= 0) return;
    segments.push({ ...s, start: t, end: t + d });
    t += d;
  };

  const blocks: Block[] = [];
  for (const r of program.rows) {
    if (r.kind === 'rest') { blocks.push({ rest: r, items: [] }); continue; }
    const last = blocks[blocks.length - 1];
    const item = { row: r, ex: exercises.push(r) - 1 };
    if (r.group && last && !last.rest && last.items[0].row.group === r.group) last.items.push(item);
    else blocks.push({ items: [item] });
  }

  /** Segmento di attesa davanti a una serie: mostra già l'esercizio, il lato e la posizione che arrivano. */
  const wait = (kind: SegmentKind, ex: number, set: number, rep: number, pass: number, label: string, d: number, from?: number) => {
    const row = exercises[ex];
    const mode = sideMode(row);
    const ti = initialT(row.phases);
    push({ kind, ex, set, rep, phaseIdx: -1, t0: from ?? ti, t1: ti, label, reps: repsOf(row, set), mode, side: sideAt(mode, set, rep, pass), variant: variantOf(row, set, rep, mode) }, d);
  };

  /** Una serie completa (con i due lati, se side = each). Restituisce la posizione finale del modello. */
  const doSet = (row: ExerciseRow, ex: number, set: number): number => {
    const mode = sideMode(row);
    const reps = repsOf(row, set);
    let state = initialT(row.phases);
    for (let pass = 0; pass < (mode === 'each' ? 2 : 1); pass++) {
      if (pass) { wait('rest-side', ex, set, 1, pass, 'CAMBIO LATO', row.restSides ?? DEFAULT_REST_SIDES); state = initialT(row.phases); }
      for (let r = 1; r <= reps; r++) {
        const info = { ex, set, reps, mode };
        const here = { side: sideAt(mode, set, r, pass), variant: variantOf(row, set, r, mode) };
        row.phases.forEach((p, pi) => {
          const target = p.type === 'hold' ? state : p.target;
          push({ kind: 'phase', ...info, ...here, rep: r, phaseIdx: pi, phase: p, t0: state, t1: target, label: PHASE_LABEL[p.type] }, p.duration);
          state = target;
        });
        if (r < reps)
          push({ kind: 'rest-rep', ...info, rep: r + 1, side: sideAt(mode, set, r + 1, pass), variant: variantOf(row, set, r + 1, mode), phaseIdx: -1, t0: state, t1: state, label: 'PAUSA' }, row.restReps);
      }
    }
    return state;
  };

  blocks.forEach((b, bi) => {
    const next = blocks.slice(bi + 1).find((x) => x.items.length)?.items[0];
    if (b.rest) {
      if (next) wait('rest', next.ex, 1, 1, 0, b.rest.notes || 'RECUPERO', b.rest.duration);
      return;
    }
    // in una superserie si fa una serie di ogni esercizio, poi si ricomincia il giro:
    // rest_after = pausa verso l'esercizio dopo, rest_sets dell'ultimo = recupero tra i giri
    const steps: { row: ExerciseRow; ex: number; set: number; round: number }[] = [];
    const rounds = Math.max(...b.items.map((x) => x.row.sets));
    for (let s = 1; s <= rounds; s++) for (const it of b.items) if (s <= it.row.sets) steps.push({ ...it, set: s, round: s });
    const single = b.items.length === 1;
    steps.forEach((st, i) => {
      if (st.set === 1) wait('prep', st.ex, 1, 1, 0, 'PREPARATI', st.row.prep);
      const state = doSet(st.row, st.ex, st.set);
      const nx = steps[i + 1];
      if (!nx) return;
      if (single) wait('rest-set', st.ex, nx.set, 1, 0, 'RECUPERO', st.row.restSets, state);
      else if (nx.round === st.round) wait('rest-ex', nx.ex, nx.set, 1, 0, 'CAMBIO', st.row.restAfter);
      else wait('rest-ex', nx.ex, nx.set, 1, 0, 'RECUPERO', b.items[b.items.length - 1].row.restSets);
    });
    if (next && !blocks[bi + 1]?.rest && !opts.loop) wait('rest-ex', next.ex, 1, 1, 0, 'RECUPERO', b.items[b.items.length - 1].row.restAfter);
  });

  const last = segments[segments.length - 1];
  if (opts.loop) {
    // piccola pausa prima di ricominciare il loop
    const ex = exercises[0];
    if (last && ex) push({ ...last, kind: 'rest-rep', phaseIdx: -1, phase: undefined, t0: last.t1, t1: initialT(ex.phases), label: 'PAUSA' }, 0.8);
  } else {
    segments.push({
      kind: 'done', start: t, end: Infinity, ex: last?.ex ?? 0, set: last?.set ?? 1, rep: last?.rep ?? 1, phaseIdx: -1, t0: last?.t1 ?? 0, t1: last?.t1 ?? 0, label: 'FINITO',
      reps: last?.reps ?? 1, mode: last?.mode ?? 'both', side: last?.side, variant: last?.variant ?? '',
    });
  }
  return { segments, exercises, duration: t };
}

export function segmentAt(tl: Timeline, pos: number): number {
  const segs = tl.segments;
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].start <= pos) lo = mid; else hi = mid - 1;
  }
  return lo;
}

export function formatTime(sec: number): string {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
