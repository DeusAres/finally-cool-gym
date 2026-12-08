// Modello dati del programma + parser CSV + costruzione della timeline.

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
export function parseCsvText(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const);
  const sep = counts.sort((a, b) => b[1] - a[1])[0][0];

  const rows: string[][] = [];
  let row: string[] = [];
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
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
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

const COLS = ['program', 'exercise_id', 'name', 'sets', 'reps', 'phases', 'rest_reps', 'rest_sets', 'rest_after', 'prep', 'muscles', 'notes'] as const;

export interface ParseResult {
  programs: Program[];
  errors: string[];
}

export function parseProgramCsv(text: string): ParseResult {
  const table = parseCsvText(text);
  const errors: string[] = [];
  if (!table.length) return { programs: [], errors: ['file vuoto'] };

  const header = table[0].map((h) => h.trim().toLowerCase());
  const idx = Object.fromEntries(COLS.map((c) => [c, header.indexOf(c)])) as Record<(typeof COLS)[number], number>;
  for (const req of ['exercise_id'] as const) {
    if (idx[req] < 0) return { programs: [], errors: [`colonna obbligatoria mancante: ${req}`] };
  }

  const byName = new Map<string, Program>();
  table.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (c: (typeof COLS)[number]) => (idx[c] >= 0 ? (r[idx[c]] ?? '').trim() : '');
    const num = (c: (typeof COLS)[number], def: number) => {
      const v = get(c);
      if (v === '') return def;
      const n = parseFloat(v.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) throw new Error(`${c} non valido: "${v}"`);
      return n;
    };
    try {
      const progName = get('program') || 'Programma';
      let prog = byName.get(progName);
      if (!prog) { prog = { name: progName, rows: [] }; byName.set(progName, prog); }
      const id = get('exercise_id').toLowerCase();
      if (!id) throw new Error('exercise_id vuoto');
      if (id === 'rest' || id === 'recupero') {
        const d = num('rest_after', 0) || num('prep', 0);
        if (!(d > 0)) throw new Error('riga di recupero senza durata (usa rest_after)');
        prog.rows.push({ kind: 'rest', duration: d, notes: get('notes') || get('name') });
        return;
      }
      const sets = Math.max(1, Math.round(num('sets', 1)));
      const reps = Math.max(1, Math.round(num('reps', 1)));
      prog.rows.push({
        kind: 'exercise',
        exerciseId: id,
        name: get('name') || id,
        sets,
        reps,
        phases: parsePhases(get('phases') || 'con:1|ecc:2'),
        restReps: num('rest_reps', 0),
        restSets: num('rest_sets', 60),
        restAfter: num('rest_after', 90),
        prep: num('prep', 5),
        muscles: get('muscles') ? get('muscles').toLowerCase().split(/[;|/]/).map((s) => s.trim()).filter(Boolean) : [],
        notes: get('notes'),
      });
    } catch (e) {
      errors.push(`riga ${line}: ${(e as Error).message}`);
    }
  });
  const programs = [...byName.values()].filter((p) => p.rows.some((r) => r.kind === 'exercise'));
  return { programs, errors };
}

// ---------------------------------------------------------------- TIMELINE

export type SegmentKind = 'prep' | 'phase' | 'rest-rep' | 'rest-set' | 'rest-ex' | 'rest' | 'done';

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

export function buildTimeline(program: Program, opts: { loop?: boolean } = {}): Timeline {
  const segments: Segment[] = [];
  const exercises: ExerciseRow[] = [];
  let t = 0;
  const push = (s: Omit<Segment, 'start' | 'end'>, d: number) => {
    if (d <= 0) return;
    segments.push({ ...s, start: t, end: t + d });
    t += d;
  };

  // mappa riga -> indice esercizio, per sapere "il prossimo" durante i recuperi
  const exIndexOfRow: number[] = [];
  for (const r of program.rows) {
    if (r.kind === 'exercise') exercises.push(r);
    exIndexOfRow.push(exercises.length - 1);
  }
  const nextEx = (rowI: number) => {
    for (let j = rowI + 1; j < program.rows.length; j++) if (program.rows[j].kind === 'exercise') return exIndexOfRow[j];
    return -1;
  };

  program.rows.forEach((row, rowI) => {
    if (row.kind === 'rest') {
      const nx = nextEx(rowI);
      if (nx < 0) return;
      const ti = initialT(exercises[nx].phases);
      push({ kind: 'rest', ex: nx, set: 1, rep: 1, phaseIdx: -1, t0: ti, t1: ti, label: row.notes || 'RECUPERO' }, row.duration);
      return;
    }
    const ex = exIndexOfRow[rowI];
    let state = initialT(row.phases);
    push({ kind: 'prep', ex, set: 1, rep: 1, phaseIdx: -1, t0: state, t1: state, label: 'PREPARATI' }, row.prep);
    for (let s = 1; s <= row.sets; s++) {
      for (let r = 1; r <= row.reps; r++) {
        row.phases.forEach((p, pi) => {
          const target = p.type === 'hold' ? state : p.target;
          push({ kind: 'phase', ex, set: s, rep: r, phaseIdx: pi, phase: p, t0: state, t1: target, label: PHASE_LABEL[p.type] }, p.duration);
          state = target;
        });
        if (r < row.reps)
          push({ kind: 'rest-rep', ex, set: s, rep: r + 1, phaseIdx: -1, t0: state, t1: state, label: 'PAUSA' }, row.restReps);
      }
      if (s < row.sets) {
        const ti = initialT(row.phases);
        push({ kind: 'rest-set', ex, set: s + 1, rep: 1, phaseIdx: -1, t0: state, t1: ti, label: 'RECUPERO' }, row.restSets);
        state = ti;
      }
    }
    const nx = nextEx(rowI);
    const nextIsRestRow = program.rows[rowI + 1]?.kind === 'rest';
    if (nx >= 0 && !nextIsRestRow && !opts.loop) {
      const ti = initialT(exercises[nx].phases);
      push({ kind: 'rest-ex', ex: nx, set: 1, rep: 1, phaseIdx: -1, t0: ti, t1: ti, label: 'RECUPERO' }, row.restAfter);
    }
  });

  if (opts.loop) {
    // piccola pausa prima di ricominciare il loop
    const last = segments[segments.length - 1];
    const ex = exercises[0];
    if (last && ex) push({ ...last, kind: 'rest-rep', phaseIdx: -1, phase: undefined, t0: last.t1, t1: initialT(ex.phases), label: 'PAUSA' }, 0.8);
  } else {
    const last = segments[segments.length - 1];
    segments.push({ kind: 'done', start: t, end: Infinity, ex: last?.ex ?? 0, set: last?.set ?? 1, rep: last?.rep ?? 1, phaseIdx: -1, t0: last?.t1 ?? 0, t1: last?.t1 ?? 0, label: 'FINITO' });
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
