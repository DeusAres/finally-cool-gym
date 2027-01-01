#!/usr/bin/env python3
"""Genera la voce pre-registrata (src/voice/voice.mp3 + voice.json).

Perché: su iOS la sintesi vocale del sistema (speechSynthesis) interrompe la musica di altre app;
le frasi suonate come audio della pagina (Web Audio, sessione "ambient") invece si mescolano.

Voce: Piper "it_IT-paola-medium" (dataset CC0). Uso:
  pip install piper-tts
  python3 tools/gen-voice.py            # scarica il modello in ~/.cache/piper-voices la prima volta
Va rilanciato quando cambiano le frasi o i nomi degli esercizi (src/model/exercises.ts).
"""
import io, json, os, re, subprocess, sys, urllib.request, wave
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src' / 'voice'
MODEL = 'it_IT-paola-medium'
URL = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/it/it_IT/paola/medium/'
CACHE = Path.home() / '.cache' / 'piper-voices'
GAP = 0.2  # silenzio tra le clip nello sprite (margine per il ritardo dell'encoder mp3)

PHRASES = {
    'in_posizione': 'In posizione.',
    'serie_da': 'serie da',
    'ripetizioni': 'ripetizioni.',
    'serie': 'Serie',
    'via': 'Via!',
    'ultima': 'Ultima!',
    'contrai': 'Contrai.',
    'rilascia': 'Rilascia.',
    'tieni': 'Tieni.',
    'serie_completata': 'Serie completata.',
    'esercizio_completato': 'Esercizio completato.',
    'lato_destro': 'Lato destro.',
    'lato_sinistro': 'Lato sinistro.',
    'cambio_lato': 'Cambio lato.',
    'alternando': 'Alternando i lati.',
    'per_lato': 'Per lato.',
    'recupero': 'Recupero',
    'secondi': 'secondi.',
    'poi': 'Poi:',
    'pausa': 'Pausa.',
    'prossimo': 'Prossimo esercizio.',
    'done': 'Allenamento completato. Grande!',
    'test': 'Uno, due, tre. Si parte!',
}
UNITS = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici',
         'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove']
TENS = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta']


def words(n: int) -> str:
    if n < 20: return UNITS[n]
    if n < 100:
        t, u = divmod(n, 10)
        w = TENS[t]
        if u in (1, 8): w = w[:-1]
        return w + ('tré' if u == 3 else UNITS[u] if u else '')
    c, r = divmod(n, 100)
    return ('cento' if c == 1 else UNITS[c] + 'cento') + (words(r) if r else '')


# numeri: 0..100 (ripetizioni, serie), 105..300 a passi di 5 e 330..600 a passi di 30 (secondi di recupero, arrotondati nell'app)
NUMBERS = list(range(0, 101)) + list(range(105, 301, 5)) + list(range(330, 601, 30))


def exercises():
    src = (ROOT / 'src' / 'model' / 'exercises.ts').read_text()
    return re.findall(r"id: '([a-z0-9_]+)', name: '((?:[^'\\]|\\.)*)'", src)


def labels(const):
    src = (ROOT / 'src' / 'model' / 'variants.ts').read_text()
    body = re.search(r'export const ' + const + r'\b[^{]*\{(.*?)\n\}', src, re.S).group(1)
    return re.findall(r"(\w+): '((?:[^'\\]|\\.)*)'", body)


def model():
    CACHE.mkdir(parents=True, exist_ok=True)
    for ext in ('.onnx', '.onnx.json'):
        f = CACHE / (MODEL + ext)
        if not f.exists():
            print('scarico', f.name)
            urllib.request.urlretrieve(URL + MODEL + ext, f)
    return CACHE / (MODEL + '.onnx')


def main():
    from piper import PiperVoice
    voice = PiperVoice.load(str(model()))
    items = {f'p:{k}': v for k, v in PHRASES.items()}
    items.update({f'n:{n}': str(n) if n > 100 else words(n) for n in NUMBERS})
    items.update({f'ex:{i}': name.replace("\\'", "'") for i, name in exercises()})
    items.update({f'q:{k}': v for k, v in labels('EQUIP_LABEL')})
    items.update({f'v:{k}': v for k, v in labels('VARIANT_LABEL')})
    items.update({f'v:{k}': v for k, v in labels('VARIANT_LABEL_FOR')})
    rate = voice.config.sample_rate
    pcm = array('h')
    index = {}
    gap = array('h', [0] * int(GAP * rate))
    pcm.extend(gap)
    for key, text in items.items():
        buf = io.BytesIO()
        with wave.open(buf, 'wb') as w:
            voice.synthesize_wav(text, w)
        buf.seek(0)
        with wave.open(buf, 'rb') as w:
            a = array('h', w.readframes(w.getnframes()))
        # taglia il silenzio iniziale/finale
        thr = 300
        s = next((i for i, v in enumerate(a) if abs(v) > thr), 0)
        e = len(a) - next((i for i, v in enumerate(reversed(a)) if abs(v) > thr), 0)
        a = a[max(0, s - int(0.02 * rate)):min(len(a), e + int(0.04 * rate))]
        index[key] = [round(len(pcm) / rate, 4), round(len(a) / rate, 4)]
        pcm.extend(a)
        pcm.extend(gap)
        print(f'{key:28} {len(a) / rate:5.2f}s  {text}')
    OUT.mkdir(parents=True, exist_ok=True)
    wav = OUT / 'voice.wav'
    with wave.open(str(wav), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm.tobytes())
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav), '-ac', '1', '-b:a', '24k', str(OUT / 'voice.mp3')], check=True)
    wav.unlink()
    (OUT / 'voice.json').write_text(json.dumps({'gap': GAP, 'clips': index}, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f"{len(index)} clip, {(OUT / 'voice.mp3').stat().st_size // 1024} KB")


if __name__ == '__main__':
    sys.exit(main())
