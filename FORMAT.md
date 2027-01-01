# Formato CSV dei programmi

Una riga per esercizio. Separatore `,` (accettati anche `;` e tab). Le righe che iniziano con `#` sono commenti.
Nello stesso file possono stare più programmi: basta usare valori diversi nella colonna `program`.

```csv
program,exercise_id,name,sets,reps,phases,rest_reps,rest_sets,rest_after,prep,equipment,variant,side,rest_sides,load,group,muscles,notes
```

Solo `exercise_id` è obbligatoria: le altre colonne si possono omettere (i vecchi CSV funzionano ancora) e stare in qualsiasi ordine.
All'importazione l'app elenca righe scartate, colonne sconosciute e combinazioni che il modello non sa mostrare.

| Colonna | Significato | Default |
|---|---|---|
| `program` | Nome del programma | `Programma` |
| `exercise_id` | Id della libreria 3D (sotto) o id libero (manichino generico). `rest` = riga di solo recupero | **obbligatorio** |
| `name` | Nome mostrato. Vuoto = libreria + posizione + attrezzo | libreria |
| `sets` | Serie | `1` |
| `reps` | Ripetizioni per serie. `12>10>8` = una per serie; `40s` = quante ne stanno in 40 s. Tenute: `1` + fase `hold` lunga | `1` |
| `phases` | Fasi di **una** ripetizione, `tipo:secondi` separate da `\|` | `con:1\|ecc:2` |
| `rest_reps` | Pausa tra ripetizioni (s) | `0` |
| `rest_sets` | Recupero tra serie (s) | `60` |
| `rest_after` | Recupero dopo l'esercizio (s). Per le righe `rest` è la durata | `90` (`0` in superserie) |
| `prep` | Preparazione prima della prima serie (s) | `5` |
| `equipment` | Attrezzo in mano, più l'eventuale mobile: `dumbbells`, `dumbbells+chair` | quello dell'esercizio |
| `variant` | Posizione o presa. `a\|b` cambia a ogni ripetizione, `a>b` a ogni serie | `standard` |
| `side` | Come si lavorano i lati (sotto) | quello dell'esercizio |
| `rest_sides` | Pausa per cambiare lato dentro la serie (s), con `side` = `each` | `5` |
| `load` | Carico mostrato: `12kg`, oppure uno per serie `10kg>12kg` | |
| `group` | Stessa etichetta su righe consecutive = superserie/circuito | |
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

## Lati (`side`)

| Valore | Cosa succede | `reps` |
|---|---|---|
| `both` | I due lati insieme | per serie |
| `alt` | Cambia lato a ogni ripetizione | **totali** (10 per lato = 20) |
| `alt_set` | Cambia lato a ogni serie | per serie |
| `each` | Tutta la serie a destra, `rest_sides`, poi a sinistra | **per lato** |
| `left` / `right` | Solo quel lato | per serie |

- Si parte sempre dal destro. Con `alt` e più varianti, la posizione cambia dopo aver fatto i due lati.
- Un esercizio monolaterale è **una riga sola**. Se `side` è vuoto e nel nome c'è `(sx)`/`(dx)`, vale quel lato.
- Con due manubri il braccio fermo resta nella posizione di partenza; con `dumbbell`/`kettlebell` l'altra mano è libera.
- Bilanciere e attrezzi tenuti a due mani: braccia sempre insieme.

## Superserie (`group`)

Una serie di ogni esercizio, poi si ricomincia il giro. `rest_after` = pausa verso l'esercizio dopo, `rest_sets`
dell'ultimo = recupero tra i giri, `rest_after` dell'ultimo = recupero a fine gruppo.

## Attrezzi, posizioni e lati per esercizio

Il primo attrezzo è quello usato se la colonna è vuota; `+` = mobile intercambiabile. L'ultima colonna è il `side` di base
(– = solo `both`; `single_leg` ammette comunque tutti i lati). Nell'app: **Libreria 3D** → apri un esercizio e provali.

| Id | `equipment` | `variant` | `side` |
|---|---|---|---|
| `squat` | `none`, `dumbbells`, `kettlebells`, `dumbbell`, `kettlebell`, `medball`, `barbell`, `band` | `sumo` | – |
| `sumo_squat` | `kettlebell`, `none`, `dumbbell`, `medball`, `barbell` | – | – |
| `lunge` | `none`, `dumbbells`, `kettlebells`, `dumbbell`, `kettlebell`, `medball`, `barbell` | `reverse`, `forward` | `each` |
| `deadlift` | `dumbbells`, `none`, `barbell`, `kettlebell`, `kettlebells`, `band` | `conventional`, `sumo`, `single_leg` | – |
| `glute_bridge` | `none`, `barbell`, `band` | `single_leg` | – |
| `calf_raise` | `none`, `dumbbells`, `kettlebells`, `barbell` | `single_leg` | – |
| `pushup` | – | `wide`, `diamond`, `knees` | – |
| `knee_pushup` | – | – | – |
| `shoulder_press` | `dumbbells`, `dumbbell`, `kettlebell`, `kettlebells`, `band`, `barbell` | `seated`, `half_kneeling` (solo `kettlebell`/`dumbbell`) | `both` |
| `triceps_ext` | `dumbbells`, `dumbbell`, `kettlebell`, `barbell` | `seated` | `both` |
| `pullup` | – | `wide`, `close`, `chin_up` | – |
| `bent_row` | `dumbbells`, `dumbbell`, `kettlebell`, `kettlebells`, `band`, `barbell` | – | `both` |
| `reverse_fly` | `dumbbells`, `none` | – | `both` |
| `curl` | `dumbbells`, `dumbbell`, `kettlebell`, `kettlebells`, `band`, `barbell` | `hammer`, `seated` | `both` |
| `lateral_raise` | `dumbbells`, `dumbbell`, `kettlebells`, `band`, `none` | `seated` | `both` |
| `front_raise` | `dumbbells`, `dumbbell`, `band`, `barbell`, `none` | `seated` | `both` |
| `plank` | – | `high` | – |
| `side_plank` | – | – | `each` |
| `crunch` | – | – | – |
| `leg_raise` | – | – | – |
| `dead_bug` | – | – | `alt` |
| `bird_dog` | – | – | `alt` |
| `superman` | – | – | – |
| `jumping_jack` | – | – | – |
| `mountain_climber` | – | – | `alt` |
| `kb_swing` | `kettlebell` | – | – |
| `goblet_squat` | `kettlebell`, `dumbbell`, `medball` | – | – |
| `back_squat` | `barbell` | `sumo` | – |
| `step_up` | `none`, `dumbbells`, `kettlebells`, `dumbbell`, `kettlebell`, `barbell` | – | `each` |
| `bulgarian_squat` | `none`, `dumbbells`, `kettlebells`, `dumbbell`, `kettlebell`, `medball`, `barbell`, `+bench`, `+chair`, `+box` | – | `each` |
| `hip_thrust` | `barbell`, `none`, `band` | `single_leg` | – |
| `bench_press` | `barbell`, `dumbbells`, `kettlebells` | `close`, `wide` | – |
| `incline_pushup` | `+bench`, `+chair`, `+box` | `diamond` | – |
| `bench_dip` | `+bench`, `+chair`, `+box` | – | – |
| `medball_slam` | `medball` | – | – |
| `barbell_curl` | `barbell` | – | – |
| `band_pull_apart` | `band` | – | – |
| `band_row` | `band` | – | `both` |
| `band_curl` | `band` | – | `both` |
| `kb_floor_press` | `kettlebell`, `dumbbell`, `dumbbells`, `kettlebells` | – | `each` |
| `kb_supported_row` | `kettlebell`, `dumbbell`, `+chair`, `+bench` | `wide` (gomito largo) | `each` |
| `prone_y_raise` | – | – | – |
| `doorway_press_hold` | – (serve il telaio di una porta) | – | – |
| `wall_slide` | – (serve un muro) | – | – |
| `kb_suitcase_hold` | `kettlebell`, `dumbbell` | – | `each` |
| `kb_suitcase_march` | `kettlebell`, `dumbbell` | – | `each` |

`squat`, `sumo_squat`, `goblet_squat` e `back_squat` (e i vari curl) sono la stessa famiglia: chiedendo a uno l'attrezzo
di un altro, l'app passa da sola al movimento giusto.

## Id muscoli

`chest`, `front_delts`, `side_delts`, `rear_delts`, `traps`, `lats`, `biceps`, `triceps`, `forearms`,
`abs`, `obliques`, `lower_back`, `glutes`, `quads`, `hamstrings`, `adductors`, `calves`
(accettati anche alias italiani: `pettorali`, `addominali`, `glutei`, …)

## Esempio

```csv
program,exercise_id,name,sets,reps,phases,rest_reps,rest_sets,rest_after,prep,equipment,variant,side,rest_sides,load,group,muscles,notes
Upper,shoulder_press,,3,12>10>8,con:1|ecc:3,0,90,120,10,dumbbells,seated,,,10kg>12kg>14kg,,,
Upper,curl,,3,20,con:1|ecc:2,0,60,90,5,dumbbells,hammer,alt,,8kg,,,10 per braccio
Upper,kb_supported_row,,3,10,con:1|hold:1|ecc:2,0,60,90,5,dumbbell+bench,,each,5,16kg,,,
Upper,pushup,,3,8,ecc:2|con:1,0,60,,5,,wide>diamond,,,,A,,
Upper,plank,,3,1,hold:40,0,60,90,5,,,,,,A,abs;~obliques,
```

## Generarlo con Claude

Nell'app: **Formato CSV → Copia prompt per Claude**. Incolla il prompt in una chat, descrivi le tue esigenze e
importa il CSV che ti restituisce.

Il prompt prevede due risposte possibili, mai insieme:

1. **Mancano esercizi, attrezzi o varianti** nella libreria 3D → Claude non genera il CSV e restituisce solo il blocco
   **ESERCIZI DA AGGIUNGERE**:
   ```csv
   id,name,category,primary,secondary,equipment,variant,side,start_position,end_position,cue
   ```
   con posizione di partenza (muscolo allungato) e di arrivo (contratto), punti d'appoggio e muscoli.
   Va girato allo sviluppo per creare le animazioni in `src/model/exercises.ts` (pose) e `src/model/variants.ts` (attrezzi, posizioni, lati); poi si richiede il programma.
2. **Tutti gli esercizi sono disponibili** → solo il CSV, da importare nell'app.
