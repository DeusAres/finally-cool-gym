# Formato CSV dei programmi

Una riga per esercizio. Separatore `,` (accettati anche `;` e tab). Le righe che iniziano con `#` sono commenti.
Nello stesso file possono stare più programmi: basta usare valori diversi nella colonna `program`.

```csv
program,exercise_id,name,sets,reps,phases,rest_reps,rest_sets,rest_after,prep,muscles,notes
```

| Colonna | Significato | Default |
|---|---|---|
| `program` | Nome del programma | `Programma` |
| `exercise_id` | Id della libreria 3D (sotto) o id libero (manichino generico). `rest` = riga di solo recupero | **obbligatorio** |
| `name` | Nome mostrato e pronunciato | = `exercise_id` |
| `sets` | Serie | `1` |
| `reps` | Ripetizioni per serie (esercizi a tempo: `1` + fase `hold` lunga) | `1` |
| `phases` | Fasi di **una** ripetizione, `tipo:secondi` separate da `\|` | `con:1\|ecc:2` |
| `rest_reps` | Pausa tra ripetizioni (s) | `0` |
| `rest_sets` | Recupero tra serie (s) | `60` |
| `rest_after` | Recupero dopo l'esercizio (s). Per le righe `rest` è la durata | `90` |
| `prep` | Preparazione prima della prima serie (s) | `5` |
| `muscles` | Muscoli separati da `;`, prefisso `~` = secondario. Vuoto = libreria | libreria |
| `notes` | Nota mostrata a schermo | |

## Fasi

| Tipo | Alias | Movimento del modello |
|---|---|---|
| `con` | `c`, `conc`, `concentrica`, `up` | verso la posizione contratta |
| `ecc` | `e`, `eccentrica`, `down` | verso la posizione allungata |
| `hold` | `h`, `iso`, `isometrica`, `fermo` | fermo |

Suffisso opzionale `@percentuale` = fino a che punto della corsa arrivare.
Esempio con due contrazioni per ripetizione: `con:1|ecc:1@50|con:1|ecc:2`.

La ripetizione parte dalla posizione allungata se il primo movimento è `con`, da quella contratta se è `ecc`
(es. squat `ecc:3|hold:1|con:1`: in piedi → giù in 3 s → fermo 1 s → su in 1 s).

## Id esercizi con animazione 3D

| Categoria | Id |
|---|---|
| Gambe | `squat`, `sumo_squat`, `lunge`, `deadlift`, `glute_bridge`, `calf_raise`, `kb_swing`, `goblet_squat`, `back_squat`, `step_up`, `bulgarian_squat`, `hip_thrust` |
| Spinta | `pushup`, `knee_pushup`, `shoulder_press`, `triceps_ext`, `bench_press`, `incline_pushup`, `bench_dip`, `kb_floor_press` |
| Tirata | `pullup`, `bent_row`, `reverse_fly`, `band_pull_apart`, `band_row`, `kb_supported_row`, `prone_y_raise` |
| Braccia e spalle | `curl`, `lateral_raise`, `front_raise`, `barbell_curl`, `band_curl` |
| Core | `plank`, `side_plank`, `crunch`, `leg_raise`, `dead_bug`, `bird_dog`, `superman` |
| Cardio | `jumping_jack`, `mountain_climber`, `medball_slam` |

Attrezzi mostrati nel modello 3D: manubri, kettlebell, bilanciere, elastico, palla medica, panca, box, sedia, sbarra, tappetino.

`kb_floor_press` e `kb_supported_row` mostrano il braccio destro: per il sinistro ripeti la riga (stesso id).

`lunge` lavora la gamba sinistra avanti. `dead_bug`, `bird_dog` e `mountain_climber` alternano automaticamente
destra/sinistra a ogni ripetizione: per 10 per lato usa `reps` = 20.

## Id muscoli

`chest`, `front_delts`, `side_delts`, `rear_delts`, `traps`, `lats`, `biceps`, `triceps`, `forearms`,
`abs`, `obliques`, `lower_back`, `glutes`, `quads`, `hamstrings`, `adductors`, `calves`
(accettati anche alias italiani: `pettorali`, `addominali`, `glutei`, …)

## Esempio

```csv
program,exercise_id,name,sets,reps,phases,rest_reps,rest_sets,rest_after,prep,muscles,notes
Push Day,pushup,Piegamenti,3,10,ecc:3|hold:1|con:1,0,90,120,10,,Tempo 3-1-1
Push Day,rest,Acqua,,,,,,60,,,
Push Day,plank,Plank,3,1,hold:45,0,45,0,5,abs;~obliques,
```

## Generarlo con Claude

Nell'app: **Formato CSV → Copia prompt per Claude**. Incolla il prompt in una chat, descrivi le tue esigenze e
importa il CSV che ti restituisce.

Il prompt prevede due risposte possibili, mai insieme:

1. **Mancano esercizi** nella libreria 3D → Claude non genera il CSV e restituisce solo il blocco
   **ESERCIZI DA AGGIUNGERE**:
   ```csv
   id,name,category,primary,secondary,equipment,alternate,start_position,end_position,cue
   ```
   con posizione di partenza (muscolo allungato) e di arrivo (contratto), punti d'appoggio e muscoli.
   Va girato allo sviluppo per creare le animazioni in `src/model/exercises.ts`; poi si richiede il programma.
2. **Tutti gli esercizi sono disponibili** → solo il CSV, da importare nell'app.
