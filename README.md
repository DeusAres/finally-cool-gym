# Finally Cool Gym

Web app 100% client-side che scandisce gli esercizi: conta serie e ripetizioni, guida ogni fase
(concentrica / isometrica / eccentrica) con suoni chiptune e voce, e mostra un manichino 3D pixel art
con i muscoli coinvolti evidenziati. Nessun server: i programmi arrivano da file CSV.

## Funzioni

- **Timer, suoni, voce e modello 3D sincronizzati** su un unico orologio (`AudioContext`), con pausa/ripresa e salto ±ripetizione
- **Modello 3D ruotabile** (trascina / pizzica), rendering a bassa risoluzione per l'effetto pixel art
- **42 movimenti** a corpo libero e con attrezzi (manubri, kettlebell, bilanciere, elastico, palla medica, panca, box, sbarra)
- **Palestra open space** arredata attorno al manichino, con il cielo dell'ora reale alle finestre (qualcosa reagisce al tocco)
- **Attrezzo, posizione e lato dal CSV**: lo stesso esercizio con manubri, kettlebell, bilanciere o elastico, da seduto, a una gamba, a braccia alterne o un lato per volta; il modello cambia presa e assetto. Superserie, piramidali e carichi
- **Recuperi e pause vivi**: il manichino posa l'attrezzo e fa cose sue, in palestra capitano eventi a sorpresa (disattivabili)
- **Esplora**: dalla home giri liberamente in terza persona (joystick su touch; WASD/frecce, Shift corri, Spazio salta, E gesto su PC): palestra, parco con le sbarre da calisthenics e casa open space
- **Voce sopra la musica**: frasi pre-registrate (Piper, voce `it_IT-paola-medium`, dataset CC0) suonate con Web Audio in sessione *ambient*, così su iOS la musica di altre app non si ferma. Si rigenerano con `python3 tools/gen-voice.py` (serve `pip install piper-tts` e ffmpeg) quando cambiano frasi o esercizi. Disattivando "Sopra la musica" si torna alla sintesi vocale del sistema.
- **Luogo di allenamento** nelle impostazioni: palestra, parco o casa (anche punto di partenza di Esplora)
- **Trofei** nascosti: si vede solo la sagoma finché non li sblocchi
- **Modalità studio**: solo modello in loop, con velocità ×0.5, per imparare il movimento prima di iniziare
- **Import CSV** da file, trascinamento o testo incollato (anche più programmi per file), salvataggio in locale, recuperi tra ripetizioni/serie/esercizi
- **Voce** con la sintesi vocale del sistema (italiano), **suoni** generati con Web Audio
- **Schermo sempre acceso** (Wake Lock) durante l'allenamento, layout verticale e orizzontale
- **PWA** installabile e offline

Formato del CSV: [FORMAT.md](FORMAT.md).

## Sviluppo

```bash
npm install
npm run dev           # server di sviluppo (--host per provarlo dal telefono in LAN)
npm run build         # PWA in dist/
npm run build:single  # un unico dist-single/index.html apribile anche con doppio click (senza offline/installazione)
```

La versione (`package.json` + ora della build) è sotto il titolo. La PWA controlla `version.txt` all'avvio, al ritorno in primo piano e ogni 30 min: se c'è una build nuova si aggiorna da sola (durante un allenamento mostra invece un tasto "tocca per aggiornare"). Logica in `src/update.ts`.

Il deploy è automatico a ogni push su `main`: il workflow compila e pubblica `dist/` sul branch `gh-pages`
(in *Settings → Pages*: **Deploy from a branch → `gh-pages` / root**). Il repo usa hash SHA-256, per questo niente `actions/checkout`.

## Struttura

| File | Ruolo |
|---|---|
| `src/program.ts` | parser CSV, modello dati, costruzione della timeline |
| `src/player.ts` | orologio, pausa/seek, programmazione dei cue sonori |
| `src/audio.ts` | suoni chiptune (Web Audio) e voce (`speechSynthesis`) |
| `src/model/mannequin.ts` | manichino procedurale, muscoli, IK delle braccia |
| `src/model/exercises.ts` | libreria esercizi: posa A (allungato) e B (contratto) |
| `src/model/variants.ts` | attrezzi, posizioni e lati ammessi per ogni esercizio; costruzione e specchiatura della definizione |
| `src/model/stage.ts` | scena three.js, camera orbitale, ancoraggio a terra, attrezzi |
| `src/model/gym.ts` | la palestra attorno al manichino |
| `src/model/gfx.ts` | helper grafici condivisi (materiali, batch, testi) |
| `src/model/eggs.ts` | ??? |
| `src/model/free.ts` | modalità esplora: movimento, collisioni, salti |
| `src/model/outdoor.ts`, `outdoor2.ts` | parco e casa (in esplora o se scelti come luogo) |
| `src/model/idle.ts` | animazioni del manichino a riposo |
| `src/achievements.ts` | trofei |
| `src/main.ts` | schermate e UI |

### Aggiungere un esercizio

In `src/model/exercises.ts` definire due pose (`a` = allungato, `b` = contratto) con gli angoli delle articolazioni
in gradi, il punto di ancoraggio a terra e i muscoli primari/secondari. Le fasi del CSV interpolano fra le due pose.
Attrezzi alternativi, varianti e lati si dichiarano in `src/model/variants.ts` (tabella `OPT`); poi `python3 tools/gen-voice.py` per la voce.
