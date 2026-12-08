// Trofei: si sbloccano scoprendo sorprese ed eventi. Bloccati = solo sagoma, nessun indizio.

export interface Achievement { id: string; icon: string; name: string }

export const ACHIEVEMENTS: Achievement[] = [
  // sorprese
  { id: 'duck', icon: '🦆', name: 'Qua qua' },
  { id: 'cat', icon: '🐈', name: 'Amico felino' },
  { id: 'hamster', icon: '🐹', name: 'Turbo criceto' },
  { id: 'infinite', icon: '🏋️', name: '∞ kg' },
  { id: 'sock', icon: '🧦', name: 'Calzino ritrovato' },
  { id: 'arcade', icon: '🕹️', name: 'Record assoluto' },
  { id: 'vending', icon: '🥤', name: '+10 HP' },
  { id: 'locker', icon: '🔐', name: 'Armadietto 42' },
  { id: 'party', icon: '🪩', name: 'Party mode' },
  { id: 'gold', icon: '👑', name: 'Leggenda' },
  { id: 'contact', icon: '🛸', name: 'Contatto' },
  { id: 'pigeon', icon: '🐦', name: 'Piccione offeso' },
  { id: 'swish', icon: '🏀', name: 'Swish' },
  { id: 'punch', icon: '🥊', name: 'Gancio destro' },
  { id: 'mouse', icon: '🐭', name: 'Inquilino' },
  { id: 'dino', icon: '🦖', name: 'Braccine corte' },
  { id: 'staff', icon: '🚪', name: 'Accesso negato' },
  { id: 'bell', icon: '🛎️', name: 'C\'è nessuno?' },
  { id: 'leet', icon: '⏰', name: 'Orario elite' },
  { id: 'ghost', icon: '👻', name: 'Riflesso' },
  { id: 'tiny', icon: '🔍', name: 'Occhio di lince' },
  { id: 'trophy', icon: '🏆', name: 'Partecipazione' },
  { id: 'flower', icon: '🌸', name: 'Pollice verde' },
  { id: 'xmas', icon: '🎄', name: 'Buone feste' },
  { id: 'pumpkin', icon: '🎃', name: 'Dolcetto o squat' },
  { id: 'heart', icon: '💘', name: 'Cuori in palestra' },
  { id: 'uncool', icon: '🤡', name: 'Uncool' },
  { id: 'night', icon: '🌙', name: 'Nottambulo' },
  // eventi durante i recuperi
  { id: 'ev_ufo', icon: '👽', name: 'Avvistamento' },
  { id: 'ev_party', icon: '🎶', name: 'Festa a sorpresa' },
  { id: 'ev_blackout', icon: '💡', name: 'Blackout' },
  { id: 'ev_ghostshot', icon: '🫥', name: 'Canestro fantasma' },
  { id: 'ev_bag', icon: '🌬️', name: 'Corrente d\'aria' },
  { id: 'ev_mouse', icon: '🧀', name: 'Di corsa' },
  { id: 'ev_pigeon', icon: '🕊️', name: 'Volo radente' },
  { id: 'ev_star', icon: '🌠', name: 'Desiderio' },
  { id: 'ev_rainbow', icon: '🌈', name: 'Arcobaleno' },
  { id: 'ev_confetti', icon: '🎉', name: 'Applausi' },
  { id: 'ev_ball', icon: '⚽', name: 'Palla persa' },
  { id: 'ev_hamster', icon: '💨', name: 'Criceto in fuga' },
  // il manichino a riposo
  { id: 'idle_dance', icon: '🕺', name: 'Passo di danza' },
  { id: 'idle_sit', icon: '🧘', name: 'Pausa vera' },
  { id: 'idle_all', icon: '🎭', name: 'Repertorio completo' },
  // allenamenti
  { id: 'first', icon: '🥇', name: 'Primo allenamento' },
  { id: 'ten', icon: '🔟', name: 'Abitudine' },
  { id: 'all', icon: '💎', name: 'Completista' },
];

const KEY = 'fcg.ach';
const listeners = new Set<(a: Achievement) => void>();

function load(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { return new Set(); }
}
let got = load();

export function unlocked(): ReadonlySet<string> { return got; }

/** Sblocca un trofeo (una volta sola). */
export function unlock(id: string) {
  if (got.has(id) || !ACHIEVEMENTS.some((a) => a.id === id)) return false;
  got = new Set(got).add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...got])); } catch { /* niente storage */ }
  const a = ACHIEVEMENTS.find((x) => x.id === id)!;
  for (const l of listeners) l(a);
  if (id !== 'all' && ACHIEVEMENTS.every((x) => x.id === 'all' || got.has(x.id))) unlock('all');
  return true;
}

export function onUnlock(fn: (a: Achievement) => void) { listeners.add(fn); return () => listeners.delete(fn); }

/** Contatore persistente (es. animazioni di riposo viste). */
export function seen(key: string, id: string): number {
  try {
    const s = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]'));
    s.add(id);
    localStorage.setItem(key, JSON.stringify([...s]));
    return s.size;
  } catch { return 0; }
}
