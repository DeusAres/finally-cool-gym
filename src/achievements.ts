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
  // oggetti nascosti
  { id: 'chicken', icon: '🐔', name: 'Pollo di gomma' },
  { id: 'banana', icon: '🍌', name: 'Buccia' },
  { id: 'coffee', icon: '☕', name: 'Caffè freddo' },
  { id: 'protein', icon: '🫙', name: 'Proteine al pixel' },
  { id: 'blender', icon: '🌪️', name: 'Frullato' },
  { id: 'cactus', icon: '🌵', name: 'Non abbracciare' },
  { id: 'button', icon: '🚨', name: 'Non premere' },
  { id: 'fortune', icon: '🥠', name: 'Saggezza' },
  { id: 'headphones', icon: '🎧', name: 'Playlist' },
  { id: 'dj', icon: '🔊', name: 'DJ' },
  { id: 'yoga', icon: '🔵', name: 'Rimbalzo' },
  { id: 'postit', icon: '📝', name: 'Post-it' },
  { id: 'calendar', icon: '📅', name: 'Calendario' },
  { id: 'thermo', icon: '🌡️', name: 'Clima pazzo' },
  { id: 'extinguisher', icon: '🧯', name: 'Spegnere l\'entusiasmo' },
  { id: 'aid', icon: '⛑️', name: 'Pronto soccorso' },
  { id: 'fan', icon: '🌀', name: 'Decollo' },
  { id: 'plane', icon: '✈️', name: 'Aeroplanino' },
  { id: 'spider', icon: '🕷️', name: 'Coinquilino' },
  { id: 'coin', icon: '🪙', name: 'Monetina' },
  { id: 'sock2', icon: '🧶', name: 'Falso gemello' },
  { id: 'bin', icon: '🗑️', name: 'Canestri di carta' },
  { id: 'tv', icon: '📺', name: 'Zapping' },
  { id: 'scale', icon: '⚖️', name: 'Bilancia' },
  { id: 'chalk', icon: '🤍', name: 'Magnesite' },
  { id: 'shades', icon: '🕶️', name: 'Troppo cool' },
  { id: 'snail', icon: '🐌', name: 'Costanza' },
  { id: 'gnome', icon: '🍄', name: 'Nano' },
  { id: 'fish', icon: '🐠', name: 'Acquario' },
  { id: 'guitar', icon: '🎸', name: 'Accordo di Mi' },
  { id: 'pizza', icon: '🍕', name: 'Cheat meal' },
  { id: 'piano', icon: '🎹', name: 'Pianista' },
  { id: 'chord', icon: '🎼', name: 'Accordo perfetto' },
  { id: 'portrait', icon: '🖼️', name: 'Il fondatore' },
  { id: 'ticket', icon: '🎫', name: 'In coda' },
  { id: 'bike', icon: '🚲', name: 'Ironia' },
  { id: 'skate', icon: '🛹', name: 'Kickflip' },
  { id: 'tire', icon: '🛞', name: 'Pneumatico' },
  { id: 'gong', icon: '🥁', name: 'GONG' },
  { id: 'bottle', icon: '🍾', name: 'Messaggio in bottiglia' },
  { id: 'crown', icon: '🎖️', name: 'In cima' },
  { id: 'pixel', icon: '✨', name: 'Pixel perfetto' },
  { id: 'tennis', icon: '🎾', name: 'Incastrata' },
  { id: 'phone', icon: '☎️', name: 'Centralino' },
  { id: 'map', icon: '🗺️', name: 'Cartografo' },
  { id: 'treasure', icon: '🏴‍☠️', name: 'Tesoro' },
  { id: 'exit', icon: '🏃', name: 'Tentata fuga' },
  { id: 'wod', icon: '🧑‍🏫', name: 'Lavagna segreta' },
  { id: 'secret_door', icon: '🗝️', name: 'La porta' },
  { id: 'secret_room', icon: '🏰', name: 'Stanza segreta' },
  { id: 'throne', icon: '🪑', name: 'Trono' },
  { id: 'notes', icon: '📜', name: 'Note del manichino' },
  // sequenze
  { id: 'timewarp', icon: '⏳', name: 'Il tempo vola' },
  { id: 'ko', icon: '💥', name: 'K.O.' },
  { id: 'ducks', icon: '🐥', name: 'Esercito di papere' },
  { id: 'jackpot', icon: '🎰', name: 'Jackpot' },
  { id: 'arcade_god', icon: '🎮', name: 'Divinità arcade' },
  { id: 'strobe', icon: '⚡', name: 'Stroboscopio' },
  { id: 'neon', icon: '🙀', name: 'Insegna sussurrante' },
  { id: 'cat_follow', icon: '🐾', name: 'Codazzo' },
  // date
  { id: 'snowman', icon: '☃️', name: 'Pupazzo' },
  { id: 'newyear', icon: '🎆', name: 'Capodanno' },
  { id: 'friday13', icon: '🐈‍⬛', name: 'Venerdì 13' },
  { id: 'leap', icon: '🐸', name: 'Bisestile' },
  { id: 'birthday', icon: '🎂', name: 'Compleanno' },
  // parole
  { id: 'w_snow', icon: '❄️', name: 'Nevicata' },
  { id: 'w_cats', icon: '😸', name: 'Piovono gatti' },
  { id: 'w_big', icon: '🗿', name: 'Testone' },
  { id: 'w_tiny', icon: '🐜', name: 'Mini' },
  { id: 'w_moon', icon: '🌕', name: 'Gravità lunare' },
  { id: 'crt', icon: '📼', name: 'Retrò' },
  { id: 'w_hello', icon: '👋', name: 'Saluti' },
  { id: 'w_42', icon: '🌌', name: 'La risposta' },
  { id: 'w_time', icon: '🌗', name: 'Padrone del tempo' },
  { id: 'w_rainbow', icon: '🦄', name: 'Muscoli arcobaleno' },
  { id: 'w_boom', icon: '🎊', name: 'Boom' },
  // il manichino
  { id: 'highfive', icon: '✋', name: 'Batti cinque' },
  { id: 'tickle', icon: '🦶', name: 'Solletico' },
  { id: 'abs', icon: '🍫', name: 'Tartaruga' },
  { id: 'aura', icon: '🔥', name: 'Aura' },
  { id: 'sleep', icon: '😴', name: 'Pisolino' },
  // esplora
  { id: 'free', icon: '🧍', name: 'Esploratore' },
  { id: 'slip', icon: '🤕', name: 'Scivolone' },
  { id: 'km', icon: '👟', name: 'Un chilometro' },
  { id: 'corners', icon: '🧭', name: 'Quattro angoli' },
  { id: 'treadmill', icon: '🏃‍♀️', name: 'Tapis roulant' },
  { id: 'jumps', icon: '🦘', name: 'Canguro' },
  { id: 'mirror', icon: '🪞', name: 'Chi è quel figo?' },
  { id: 'sofa', icon: '🛋️', name: 'Divano' },
  { id: 'dancefloor', icon: '💃', name: 'Pista' },
  // allenamenti
  { id: 'timetravel', icon: '⏪', name: 'Viaggiatore nel tempo' },
  { id: 'owl', icon: '🦉', name: 'Gufo' },
  { id: 'dawn', icon: '🐓', name: 'Alba' },
  { id: 'marathon', icon: '⌛', name: 'Maratona' },
  { id: 'reps100', icon: '💯', name: 'Cento' },
  { id: 'reps1000', icon: '🏛️', name: 'Mille' },
  { id: 'reader', icon: '📖', name: 'Lettore' },
  // parco
  { id: 'outside', icon: '🌳', name: 'Aria aperta' },
  { id: 'pullups', icon: '💪', name: 'Dieci trazioni' },
  { id: 'monkey', icon: '🐒', name: 'Scimmia urbana' },
  { id: 'dips', icon: '🤸', name: 'Spalle d\'acciaio' },
  { id: 'ladder', icon: '🪜', name: 'Spalliera svedese' },
  { id: 'park_rings', icon: '⭕', name: 'Anelli all\'aperto' },
  { id: 'squirrel', icon: '🐿️', name: 'Scoiattolo' },
  { id: 'wish', icon: '⛲', name: 'Desiderio' },
  { id: 'dog', icon: '🐕', name: 'Bau' },
  { id: 'goodboy', icon: '🦮', name: 'Bravo cane' },
  { id: 'kite', icon: '🪁', name: 'Libero!' },
  { id: 'gelato', icon: '🍦', name: 'Tutti i gusti' },
  { id: 'news', icon: '📰', name: 'Edicola' },
  { id: 'birds', icon: '🐦', name: 'Stormo' },
  { id: 'hopscotch', icon: '🔢', name: 'Campana' },
  { id: 'sundial', icon: '☀️', name: 'Ora solare' },
  { id: 'fairy', icon: '🧚', name: 'Cerchio magico' },
  { id: 'graffiti', icon: '🎨', name: 'Street art' },
  { id: 'frisbee', icon: '🥏', name: 'Frisbee dal tetto' },
  { id: 'bench', icon: '🪑', name: 'Panchina' },
  { id: 'teleport', icon: '🌀', name: 'Scorciatoia' },
  // casa
  { id: 'home', icon: '🏠', name: 'Casa dolce casa' },
  { id: 'doorbell', icon: '🔔', name: 'Chi è?' },
  { id: 'fridge', icon: '🧊', name: 'Spuntino notturno' },
  { id: 'toaster', icon: '🍞', name: 'Toast perfetto' },
  { id: 'cookies', icon: '🍪', name: 'Chi ha finito i biscotti?' },
  { id: 'fish', icon: '🐠', name: 'Pesce rosso' },
  { id: 'nap', icon: '😴', name: 'Pisolino' },
  { id: 'console', icon: '🎮', name: 'Player 2' },
  { id: 'bookshelf', icon: '📚', name: 'Libro sospetto' },
  { id: 'safe', icon: '🔐', name: 'Cassaforte' },
  { id: 'fire', icon: '🔥', name: 'Caminetto' },
  { id: 'vinyl', icon: '💿', name: 'Vinile' },
  { id: 'stars', icon: '🌠', name: 'Stelle sul soffitto' },
  { id: 'bath', icon: '🛁', name: 'Bagnetto' },
  { id: 'laundry', icon: '🧺', name: 'Il calzino perduto' },
  { id: 'vacuum', icon: '🤖', name: 'Robottino' },
  { id: 'memories', icon: '🖼️', name: 'Ricordi' },
  { id: 'couch', icon: '🛋️', name: 'Divano di casa' },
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
