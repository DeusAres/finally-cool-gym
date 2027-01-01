// Specifica del formato CSV + prompt pronto da incollare in una chat con Claude.

import { EXERCISES } from './model/exercises';
import { MUSCLES } from './model/mannequin';
import { FURN_LABEL, equipOptions, furnOptions, sideModes, toolOf, VARIANT_LABEL, VARIANT_LABEL_FOR, variantOptions, variantTools, type VariantId } from './model/variants';

export const CSV_HEADER = 'program,exercise_id,name,sets,reps,phases,rest_reps,rest_sets,rest_after,prep,equipment,variant,side,rest_sides,load,group,muscles,notes';

export const COLUMNS: [string, string, string][] = [
  ['program', 'Nome del programma. Più programmi nello stesso file = righe con nomi diversi.', 'Programma'],
  ['exercise_id', 'Id esercizio della libreria (vedi sotto) oppure un id libero: in quel caso il manichino è generico. "rest" = riga di solo recupero.', 'obbligatorio'],
  ['name', 'Nome mostrato. Vuoto = nome della libreria con posizione e attrezzo (consigliato: è anche quello che la voce registrata sa dire).', 'libreria'],
  ['sets', 'Numero di serie.', '1'],
  ['reps', 'Ripetizioni per serie: 10. Diverse per ogni serie: 12>10>8. A tempo: 40s = quante ne stanno in 40 secondi. Con side=each sono PER LATO, con side=alt sono il TOTALE (10 per lato = 20). Per le tenute (plank) usa 1 e una fase hold lunga.', '1'],
  ['phases', 'Sequenza delle fasi di UNA ripetizione: tipo:secondi separati da |. Tipi: con (concentrica), ecc (eccentrica), hold (isometrica). Opzionale @percentuale di corsa: con:1@50 = sale a metà.', 'con:1|ecc:2'],
  ['rest_reps', 'Secondi di pausa tra una ripetizione e la successiva.', '0'],
  ['rest_sets', 'Secondi di recupero tra le serie (in una superserie: tra un giro e l\'altro, vale quello dell\'ultimo esercizio).', '60'],
  ['rest_after', 'Secondi di recupero dopo l\'esercizio, prima del successivo. Per le righe "rest" è la durata. Dentro una superserie: pausa prima dell\'esercizio dopo.', '90 (0 in superserie)'],
  ['prep', 'Secondi di preparazione prima della prima serie (mettersi in posizione).', '5'],
  ['equipment', 'Attrezzo in mano: none, dumbbells (due), dumbbell (uno), kettlebells (due), kettlebell (una), barbell, band, medball. Il modello cambia presa e posizione. Si può aggiungere il mobile con +: dumbbells+chair (bench, chair, box).', 'quello dell\'esercizio'],
  ['variant', 'Posizione o presa (vedi l\'elenco per esercizio). Più posizioni: a|b cambia a ogni ripetizione, a>b a ogni serie; "standard" = quella base.', 'standard'],
  ['side', 'Come si lavorano i lati: both (insieme), alt (alterna a ogni ripetizione), alt_set (alterna a ogni serie), each (tutta la serie a destra, poi a sinistra), left, right (solo quel lato).', 'quello dell\'esercizio'],
  ['rest_sides', 'Secondi per cambiare lato dentro la serie (side=each).', '5'],
  ['load', 'Carico mostrato a schermo: 12kg. Diverso per ogni serie: 10kg>12kg>14kg.', ''],
  ['group', 'Stessa etichetta su righe consecutive = superserie/circuito: una serie di ognuno, poi si ricomincia il giro.', ''],
  ['muscles', 'Muscoli da evidenziare separati da ; — prefisso ~ = secondario. Vuoto = quelli della libreria.', 'libreria'],
  ['notes', 'Nota libera mostrata a schermo.', ''],
];

export const EXAMPLE = `${CSV_HEADER}
Upper,shoulder_press,,3,12>10>8,con:1|ecc:3,0,90,120,10,dumbbells,seated,,,10kg>12kg>14kg,,,
Upper,curl,,3,20,con:1|ecc:2,0,60,90,5,dumbbells,hammer,alt,,8kg,,,10 per braccio
Upper,kb_supported_row,,3,10,con:1|hold:1|ecc:2,0,60,90,5,dumbbell+bench,,each,5,16kg,,,
Upper,pushup,,3,8,ecc:2|con:1,0,60,,5,,wide>diamond,,,,A,,
Upper,plank,,3,1,hold:40,0,60,90,5,,,,,,A,abs;~obliques,`;

/** Cosa accetta ogni esercizio: attrezzi (il primo è quello di base), posizioni, lati. */
export function exerciseOptions(id: string) {
  const furn = furnOptions(id);
  return {
    equipment: [...equipOptions(id).filter((e) => e !== 'none' || toolOf(id) !== 'none' || equipOptions(id).length > 1), ...furn.map((f) => `+${f}`)],
    variant: variantOptions(id) as string[],
    side: sideModes(id).filter((m) => m !== 'both' || sideModes(id).length > 1) as string[],
  };
}

export function claudePrompt(): string {
  const exs = Object.values(EXERCISES).map((e) => {
    const o = exerciseOptions(e.id);
    o.variant = o.variant.map((v) => { const t = variantTools(e.id, v as VariantId); return t ? `${v} (solo ${t.join('/')})` : v; });
    const f = (k: keyof typeof o) => (o[k].length ? ` | ${k}: ${o[k].join(', ')}` : '');
    const need = e.hang ? 'sbarra' : e.furniture && !furnOptions(e.id).length ? FURN_LABEL[e.furniture.kind] : '';
    return `- ${e.id}: ${e.name} [${e.category}]${f('equipment')}${f('variant')}${f('side')}${need ? ` | serve: ${need}` : ''}`;
  }).join('\n');
  const mus = Object.keys(MUSCLES).join(', ');
  const cols = COLUMNS.map(([c, d, def]) => `- ${c}: ${d}${def ? ` (default: ${def})` : ''}`).join('\n');
  const vars = Object.entries(VARIANT_LABEL).map(([k, v]) => `${k} (${v}${Object.entries(VARIANT_LABEL_FOR).filter(([x]) => x.endsWith(`__${k}`)).map(([x, l]) => `; in ${x.split('__')[0]}: ${l}`).join('')})`).join(', ');
  return `Creami un programma di allenamento come file CSV per l'app "Finally Cool Gym".
Le mie esigenze: [DESCRIVI QUI obiettivi, livello, attrezzatura, tempo disponibile, giorni]

Regole del formato:
- Prima riga esattamente: ${CSV_HEADER}
- Separatore virgola, una riga per esercizio, stesso numero di campi in ogni riga, campi con virgole tra virgolette.
${cols}

Esercizi con animazione 3D (usa questi id quando possibile). Dopo ogni esercizio ci sono i soli valori ammessi per equipment, variant e side; il primo è quello usato se lasci vuoto:
${exs}

Significato delle varianti: ${vars}. Alcune combinazioni non esistono (es. hammer con il bilanciere).

Attrezzo e lati, da controllare per ogni riga:
- equipment deve essere l'attrezzo che ho davvero: non lasciare quello di base se non ce l'ho.
- Un solo esercizio monolaterale = UNA riga con side (each, alt, alt_set), mai due righe "destra" e "sinistra". Usa left/right solo se si lavora davvero un lato solo.
- Per alternare le braccia con due manubri usa side=alt; con un manubrio solo usa equipment=dumbbell.
- La variante single_leg è monolaterale: ammette side each, alt, alt_set, left, right.
- Con il bilanciere o un attrezzo tenuto a due mani le braccia lavorano sempre insieme (niente side), tranne negli esercizi di gambe monolaterali.
- Non scrivere attrezzo, lato o carico in name: hanno le loro colonne.

Id muscoli validi: ${mus}

Esempio:
${EXAMPLE}

Come rispondere (due casi, mai entrambi):

CASO 1 — manca qualcosa. Se il programma adatto alle mie esigenze richiede anche un solo esercizio che NON è nella lista, oppure un attrezzo o una variante che la lista non ammette per quell'esercizio, non generare il CSV e non sostituirlo con altro. Rispondi SOLO con un blocco di codice intitolato "ESERCIZI DA AGGIUNGERE", nient'altro, con una riga per ogni esercizio o combinazione mancante in questo formato CSV:
id,name,category,primary,secondary,equipment,variant,side,start_position,end_position,cue
  - id: nuovo, in snake_case inglese (es. face_pull); se manca solo un attrezzo o una variante, l'id già esistente
  - category: una tra Gambe, Spinta, Tirata, Braccia e spalle, Core, Cardio
  - primary / secondary: id muscoli validi separati da ;
  - equipment: tutti gli attrezzi da prevedere separati da ; (stessi nomi della colonna equipment, più bench, box, chair, bar, mat o altro da descrivere)
  - variant: nome della posizione o presa, vuoto se è quella base
  - side: both (bilaterale), each (nasce su un lato: descrivi il DESTRO) oppure alt (alterna a ogni ripetizione)
  - start_position: posizione di partenza con il muscolo ALLUNGATO (orientamento del corpo: in piedi / prono / supino / su un fianco / in sospensione; angoli approssimativi di spalle, gomiti, anche, ginocchia, busto; quali parti toccano terra; come si impugna l'attrezzo)
  - end_position: posizione con il muscolo CONTRATTO, descritta allo stesso modo
  - cue: consiglio tecnico breve
La lista serve per creare le nuove animazioni nell'app: sii preciso su angoli e punti d'appoggio. Quando saranno aggiunti ti richiederò il programma.

CASO 2 — tutto è in libreria. Rispondi SOLO con il CSV del programma in un blocco di codice, nient'altro.`;
}
