// Specifica del formato CSV + prompt pronto da incollare in una chat con Claude.

import { EXERCISES } from './model/exercises';
import { MUSCLES } from './model/mannequin';

export const CSV_HEADER = 'program,exercise_id,name,sets,reps,phases,rest_reps,rest_sets,rest_after,prep,muscles,notes';

export const COLUMNS: [string, string, string][] = [
  ['program', 'Nome del programma. Più programmi nello stesso file = righe con nomi diversi.', 'Programma'],
  ['exercise_id', 'Id esercizio della libreria (vedi sotto) oppure un id libero: in quel caso il manichino è generico. "rest" = riga di solo recupero.', 'obbligatorio'],
  ['name', 'Nome mostrato e pronunciato.', '= exercise_id'],
  ['sets', 'Numero di serie.', '1'],
  ['reps', 'Ripetizioni per serie. Per esercizi a tempo (plank) usa 1 e una fase hold lunga.', '1'],
  ['phases', 'Sequenza delle fasi di UNA ripetizione: tipo:secondi separati da |. Tipi: con (concentrica), ecc (eccentrica), hold (isometrica). Opzionale @percentuale di corsa: con:1@50 = sale a metà.', 'con:1|ecc:2'],
  ['rest_reps', 'Secondi di pausa tra una ripetizione e la successiva.', '0'],
  ['rest_sets', 'Secondi di recupero tra le serie.', '60'],
  ['rest_after', 'Secondi di recupero dopo l\'esercizio, prima del successivo. Per le righe "rest" è la durata.', '90'],
  ['prep', 'Secondi di preparazione prima della prima serie (mettersi in posizione).', '5'],
  ['muscles', 'Muscoli da evidenziare separati da ; — prefisso ~ = secondario. Vuoto = quelli della libreria.', 'libreria'],
  ['notes', 'Nota libera mostrata a schermo.', ''],
];

export const EXAMPLE = `${CSV_HEADER}
Push Day,pushup,Piegamenti,3,10,ecc:3|hold:1|con:1,0,90,120,10,,Tempo 3-1-1
Push Day,rest,Acqua,,,,,,60,,,
Push Day,plank,Plank,3,1,hold:45,0,45,0,5,abs;~obliques,`;

export function claudePrompt(): string {
  const exs = Object.values(EXERCISES).map((e) => `- ${e.id}: ${e.name} [${e.category}]${e.alternate ? " (alterna dx/sx a ogni ripetizione)" : ""}`).join('\n');
  const mus = Object.keys(MUSCLES).join(', ');
  const cols = COLUMNS.map(([c, d, def]) => `- ${c}: ${d} (default: ${def})`).join('\n');
  return `Creami un programma di allenamento come file CSV per l'app "Finally Cool Gym".
Le mie esigenze: [DESCRIVI QUI obiettivi, livello, attrezzatura, tempo disponibile, giorni]

Regole del formato:
- Prima riga esattamente: ${CSV_HEADER}
- Separatore virgola, una riga per esercizio, campi con virgole tra virgolette.
${cols}

Esercizi con animazione 3D (usa questi id quando possibile):
${exs}

Id muscoli validi: ${mus}

Esempio:
${EXAMPLE}

Rispondi solo con il CSV in un blocco di codice.`;
}
