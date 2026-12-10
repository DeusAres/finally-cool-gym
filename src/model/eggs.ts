// Sorprese sparse per la palestra. Volutamente senza documentazione dettagliata: scoprirle è il gioco.

import * as THREE from 'three';
import type { Gym } from './gym';
import { Batch, canvasTex, D, glow, group, H, M, mesh, SAY, text, W } from './gfx';
import { N } from '../audio';

type Tone = [number, number, number];

function count(key: string, inc = 1) {
  try { const n = (parseInt(localStorage.getItem(key) ?? '0') || 0) + inc; localStorage.setItem(key, String(n)); return n; } catch { return 0; }
}
function getN(key: string) { try { return parseInt(localStorage.getItem(key) ?? '0') || 0; } catch { return 0; } }
function seenSet(key: string, id: string) {
  try { const s = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]')); s.add(id); localStorage.setItem(key, JSON.stringify([...s])); return s.size; } catch { return 0; }
}

const FORTUNES = [
  'Oggi una ripetizione in più. Domani due.', 'Il divano non ti ama quanto credi.', 'Chi fa stretching non piange.',
  'La tua prossima serie sarà leggendaria.', 'Bevi acqua. Sì, adesso.', 'Un sorriso vale tre squat.',
  'Il leg day tornerà. Lui torna sempre.', 'Respira con la pancia, non con l\'ansia.', 'Le scale oggi saranno tue amiche.',
  'Qualcuno ammira la tua costanza.', 'Il riposo fa parte dell\'allenamento.', 'Gli addominali si fanno anche in cucina.',
  'Una pausa non è una resa.', 'Sei più forte di ieri. Di poco, ma più forte.', 'Non contare i giorni: fai che i giorni contino le ripetizioni.',
  'La fortuna aiuta gli audaci. E chi si scalda.', 'Oggi niente scuse, solo serie.', 'Anche un plank di 10 secondi è un plank.',
  'Il manichino crede in te.', 'Quel peso ha paura di te.', 'Le ginocchia ringraziano il riscaldamento.',
  'Lento in discesa, deciso in salita.', 'La tua postura è il tuo biglietto da visita.', 'Il segreto? Tornare domani.',
  'Un gatto ti sta giudicando. Positivamente.', 'Più passi, meno pensieri.', 'Il sudore è solo grasso che piange. (Non è vero, ma suona bene.)',
  'Questo biscotto contiene zero calorie motivazionali.', 'Hai trovato 10 fortune? Cerca ancora.', 'Ogni campione era un principiante che non ha mollato.',
];
const COMPLIMENTS = ['Oggi sei in forma smagliante.', 'Bella postura!', 'Quel sorriso spacca.', 'Sei la versione migliore di te.', 'Il pixel ti dona.'];
const TUNES: Tone[][] = [
  [[N('C5'), 0, 0.15], [N('E5'), 0.16, 0.15], [N('G5'), 0.32, 0.15], [N('C6'), 0.48, 0.3], [N('G5'), 0.8, 0.15], [N('C6'), 0.96, 0.4]],
  [[N('A4'), 0, 0.2], [N('C5'), 0.2, 0.2], [N('E5'), 0.4, 0.2], [N('D5'), 0.6, 0.4], [N('C5'), 1.0, 0.2], [N('A4'), 1.2, 0.5]],
  [[N('E5'), 0, 0.1], [N('E5'), 0.12, 0.1], [N('E5'), 0.3, 0.1], [N('C5'), 0.45, 0.1], [N('E5'), 0.57, 0.15], [N('G5'), 0.8, 0.3], [N('G4'), 1.2, 0.3]],
];
const CALLS = ['Pronto? ...hanno riattaccato.', 'Pronto? Sbagliato numero, cercavano la pizzeria.', 'Pronto? Una voce dice: "ancora una serie".', 'Pronto? Solo respiro affannato. Forse era il criceto.', 'Pronto? "Il segreto è dietro la porta dello staff."'];

export function installEggs(g: Gym, b: Batch) {
  const root = g.root;
  const say = (msg: string, sfx?: string, ach?: string | false) => g.emit({ msg, sfx, ach });

  // ---------------------------------------------------------- particelle "a sbuffo"
  const puff = (pos: THREE.Vector3, color: number, n = 40, spread = 0.6, life = 1.2, up = 1) => {
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(n * 3);
    const vel: number[] = [];
    for (let i = 0; i < n; i++) { arr.set([pos.x, pos.y, pos.z], i * 3); vel.push((Math.random() - 0.5) * spread, Math.random() * spread * up, (Math.random() - 0.5) * spread); }
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.05, transparent: true }));
    pts.frustumCulled = false;
    root.add(pts);
    g.tween(life, (p) => {
      for (let i = 0; i < n; i++) {
        arr[i * 3] += vel[i * 3] * 0.016; arr[i * 3 + 1] += (vel[i * 3 + 1] - p * 2) * 0.016; arr[i * 3 + 2] += vel[i * 3 + 2] * 0.016;
      }
      geo.attributes.position.needsUpdate = true;
      (pts.material as THREE.PointsMaterial).opacity = 1 - p;
    }, () => { root.remove(pts); geo.dispose(); });
  };

  g.puff = puff;
  const hop = (o: THREE.Object3D, h = 0.1, dur = 0.4) => {
    const y = o.position.y;
    g.tween(dur, (p) => (o.position.y = y + Math.sin(p * Math.PI) * h), () => (o.position.y = y));
  };
  const col = (x0: number, z0: number, x1: number, z1: number) => g.colliders.push([x0, z0, x1, z1]);

  // ---------------------------------------------------------- ostacoli dell'arredo esistente
  for (const x of [-7.5, 7.5]) for (const z of [-5.5, 5.5]) col(x - 0.45, z - 0.45, x + 0.45, z + 0.45);
  col(-14.5, -6.3, -13.3, 4.3); col(-14.45, -9.7, -13.95, -6.1); col(-14.25, 4.35, -13.75, 4.85); col(-14.6, 5.0, -13.9, 9.9); col(-15, 7.3, -14.3, 8.2);
  col(-10.65, -4.2, -9.35, -3.8); col(-10.65, 0.3, -9.35, 0.7);
  for (const x of [-6, -3, 0, 3, 6]) { col(x - 0.45, -10.4, x + 0.45, -9.95); col(x - 0.45, -9.95, x - 0.3, -8.3); col(x + 0.3, -9.95, x + 0.45, -8.3); }
  col(-13.0, -9.7, -10.7, -8.3); col(9.8, -10.3, 10.2, -7.8);
  col(8.3, -3.7, 9.7, -2.3); col(11.3, -3.7, 12.7, -2.3); col(13.6, -0.8, 14.4, -0.2); col(13.8, 2.3, 14.4, 3.7);
  col(-6.0, -3.45, -5.0, -2.55); col(-4.8, -2.2, -3.4, -1.8); col(4.8, -1.9, 5.2, -1.5); col(-3.6, -7.6, -3.4, -7.4);
  col(-11.8, 9.4, -9.2, 10.6); col(-11.1, 7.9, -9.9, 8.5); col(-3.25, 10.4, -2.75, 10.9);
  col(1.7, 10.45, 6.8, 11); col(2.0, 9.9, 6.5, 10.3); col(8.9, 8.0, 12.1, 9.0);
  for (const [x, z] of [[-14, -10], [14, -10], [-14, 10.3], [-8, 10.3], [8.5, -10.2], [2.9, -2.9]]) col(x - 0.35, z - 0.35, x + 0.35, z + 0.35);
  if (g.month === 12 || (g.month === 1 && g.day <= 6)) col(-8.4, 7.6, -6.6, 9.5);

  // ---------------------------------------------------------- piccoli oggetti
  // pollo di gomma sulla rastrelliera
  const chicken = group([-14.0, 0.985, -5.92], root, 0);
  mesh(new THREE.SphereGeometry(0.05, 8, 6), M(0xffcd75), [0, 0.05, 0], chicken).scale.set(1, 1, 1.6);
  mesh(new THREE.SphereGeometry(0.03, 8, 6), M(0xffcd75), [0, 0.11, 0.06], chicken);
  mesh(new THREE.BoxGeometry(0.02, 0.03, 0.01), M(0xb13e53), [0, 0.15, 0.06], chicken);
  mesh(new THREE.ConeGeometry(0.012, 0.03, 4), M(0xef7d57), [0, 0.11, 0.1], chicken, [Math.PI / 2, 0, 0]);
  g.tappable(chicken, () => { hop(chicken, 0.15); say(SAY(['SQUAAAK!', 'Il pollo di gomma approva.', 'Coccodè motivazionale.']), 'squeak', 'chicken'); });

  // buccia di banana (in esplora: scivolone)
  const banana = group([-1.6, 0.01, 4.2], root, 0.7);
  for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.03, 0.012, 0.11), M(0xffcd75), [Math.cos(i * 1.6) * 0.04, 0, Math.sin(i * 1.6) * 0.04], banana, [0, i * 1.6, 0]);
  mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), M(0x8b5a2b), [0, 0.01, 0], banana);
  g.tappable(banana, () => say('Una buccia di banana. Attento a dove metti i piedi.', 'pop', 'banana'));
  g.zones.push({ x: -1.6, z: 4.2, r: 0.3, enter: () => { g.onEmote?.('slip'); say('Scivolone!', 'slip', 'slip'); } });

  // caffè, proteine, frullatore, cactus sul bancone
  const coffee = group([9.4, 1.16, 8.6], root);
  mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 8), M(0xf4f4f4), [0, 0.045, 0], coffee);
  mesh(new THREE.TorusGeometry(0.025, 0.007, 4, 8), M(0xf4f4f4), [0.045, 0.05, 0], coffee);
  g.tappable(coffee, () => say(SAY(['Il caffè del personal trainer. Freddo dal 2019.', 'Pre-workout artigianale.', 'Non è tuo. Posalo.']), 'blip', 'coffee'));
  const jar = group([11.0, 1.16, 8.25], root);
  mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 10), M(0x1a1c2c), [0, 0.1, 0], jar);
  mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 10), M(0xa7f070), [0, 0.1, 0], jar);
  g.tappable(jar, () => say('Proteine al gusto "pixel ai frutti di bosco".', 'pop', 'protein'));
  const blender = group([9.0, 1.16, 8.3], root);
  mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), M(0x333c57), [0, 0.04, 0], blender);
  const jug = mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.18, 8), new THREE.MeshToonMaterial({ color: 0xa7f070, transparent: true, opacity: 0.7 }), [0, 0.17, 0], blender);
  g.tappable(blender, () => { g.tween(1, (p) => (jug.rotation.y = p * 30)); say('Frullato proteico in arrivo. Rumoroso.', 'blend', 'blender'); });
  const cactus = group([12.0, 1.16, 8.7], root);
  mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.05, 6), M(0xc28a52), [0, 0.025, 0], cactus);
  mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 6), M(0x38b764), [0, 0.1, 0], cactus);
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 5), M(0x38b764), [0.03, 0.12, 0], cactus, [0, 0, -0.8]);
  g.tappable(cactus, () => say('Non abbracciare. Punge come un burpee.', 'pop', 'cactus'));

  // pulsante rosso sotto il bancone
  const btn = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8), glow(0xb13e53), [10.5, 0.85, 8.09], root, [Math.PI / 2, 0, 0]);
  const alarmLight = new THREE.PointLight(0xb13e53, 0, 30, 1);
  alarmLight.position.set(0, 4, 0);
  root.add(alarmLight);
  g.tappable(btn, () => {
    g.tween(3, (p) => (alarmLight.intensity = Math.floor(p * 12) % 2 ? 25 : 0), () => (alarmLight.intensity = 0));
    say('Ti avevamo detto di non premerlo.', 'alarm', 'button');
  });

  // biscotto della fortuna sul tavolino
  const cookie = group([-10.2, 0.44, 8.35], root, 0.5);
  mesh(new THREE.SphereGeometry(0.05, 8, 6, 0, Math.PI), M(0xffcd75), [0, 0.02, 0], cookie, [0, 0, Math.PI / 2]);
  g.tappable(cookie, () => {
    const i = Math.floor(Math.random() * FORTUNES.length);
    const n = seenSet('fcg.fortunes', String(i));
    say('🥠 ' + FORTUNES[i], 'pop', n >= 10 ? 'fortune' : false);
  });

  // cuffie sulla panca (melodia) e cassa a muro (3 melodie)
  const phones = group([-10, 0.46, -4.1], root, 0.3);
  mesh(new THREE.TorusGeometry(0.07, 0.01, 4, 10, Math.PI), M(0x1a1c2c), [0, 0.03, 0], phones, [-Math.PI / 2, 0, 0]);
  for (const sx of [-1, 1]) mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 8), M(0xb13e53), [sx * 0.07, 0.015, 0], phones, [0, 0, Math.PI / 2]);
  g.tappable(phones, () => { g.emit({ notes: TUNES[0], msg: 'Qualcuno ha lasciato la playlist accesa.', ach: 'headphones' }); });
  const speaker = group([-W + 0.15, 4.6, 6.8], root, Math.PI / 2);
  mesh(new THREE.BoxGeometry(0.4, 0.6, 0.25), M(0x1a1c2c), [0, 0, 0], speaker);
  const cone = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 10), M(0x566c86), [0, -0.08, 0.13], speaker, [Math.PI / 2, 0, 0]);
  let tune = 0;
  g.tappable(speaker, () => {
    const t = TUNES[tune % 3];
    const n = seenSet('fcg.tunes', String(tune % 3));
    tune++;
    g.tween(1.4, (p) => cone.scale.setScalar(1 + Math.sin(p * 40) * 0.1));
    g.emit({ notes: t, ach: n >= 3 && 'dj' });
  });

  // pallone da pilates che rimbalza, rulli
  const ball = mesh(new THREE.SphereGeometry(0.33, 14, 10), M(0x41a6f6), [-4.2, 0.33, 6.2], root);
  col(-4.5, 5.9, -3.9, 6.5);
  g.tappable(ball, () => { hop(ball, 0.6, 0.7); say('Boing!', 'boing', 'yoga'); });
  for (let i = 0; i < 3; i++) b.cyl(0.08, 0.45, [-5.2, 0.08, 6 + i * 0.2], [0x5d275d, 0x257179, 0xb13e53][i], [0, 0, Math.PI / 2], 8);

  // post-it sullo specchio
  const note = mesh(new THREE.PlaneGeometry(0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xffcd75 }), [-W + 0.06, 2.3, -7.2], root, [0, Math.PI / 2, 0.1]);
  g.tappable(note, () => say('📝 ' + SAY(COMPLIMENTS), 'pop', 'postit'));

  // calendario con la data vera
  const cal = canvasTex(32, 36, (c) => {
    const d = g.now;
    c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, 32, 36);
    c.fillStyle = '#b13e53'; c.fillRect(0, 0, 32, 10);
    text(c, ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'][d.getMonth()], 16, 1, '#f4f4f4', 8, 'center');
    text(c, String(d.getDate()), 16, 14, '#1a1c2c', 16, 'center');
  });
  const calM = mesh(new THREE.PlaneGeometry(0.45, 0.5), new THREE.MeshBasicMaterial({ map: cal }), [W - 0.03, 2.1, -4.2], root, [0, -Math.PI / 2, 0]);
  g.tappable(calM, () => {
    const d = g.now;
    const xmas = new Date(d.getFullYear(), 11, 25);
    if (xmas < d) xmas.setFullYear(d.getFullYear() + 1);
    const days = Math.ceil((xmas.getTime() - d.getTime()) / 864e5);
    const wd = d.getDay();
    say(wd === 0 || wd === 6 ? 'È weekend. Allenarsi anche oggi? Rispetto.' : `Mancano ${days} giorni a Natale. E ${6 - wd} al weekend.`, 'blip', 'calendar');
  });

  // termostato: freddo (neve in palestra) / caldo / normale
  const thermo = group([-12.5, 1.5, -D + 0.04], root);
  mesh(new THREE.BoxGeometry(0.15, 0.2, 0.04), M(0xf4f4f4), [0, 0, 0], thermo);
  mesh(new THREE.BoxGeometry(0.03, 0.12, 0.045), M(0xb13e53), [0, 0, 0], thermo);
  let climate = 0;
  g.tappable(thermo, () => {
    climate = (climate + 1) % 3;
    const fog = (g.scene.fog as THREE.Fog);
    if (climate === 1) { g.words.neve?.(); fog.color.set(0x41608f); say('Aria condizionata al massimo. Nevica.', 'zap', 'thermo'); }
    else if (climate === 2) { g.flags.snow = false; fog.color.set(0x5d3a3a); say('Riscaldamento al massimo. Tropici.', 'zap'); }
    else { fog.color.set(0x1f2440); say('Clima normale.', 'blip'); }
  });

  // estintore, pronto soccorso
  const ext = group([6.9, 0, -4.9], root);
  col(6.78, -5.02, 7.02, -4.78);
  mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8), M(0xb13e53), [0, 0.25, 0], ext);
  mesh(new THREE.BoxGeometry(0.05, 0.06, 0.12), M(0x1a1c2c), [0, 0.53, 0.03], ext);
  g.tappable(ext, () => { puff(new THREE.Vector3(6.9, 0.6, -4.8), 0xf4f4f4, 60, 1.2); say('In caso di allenamento troppo infuocato.', 'zap', 'extinguisher'); });
  const aid = group([W - 0.06, 1.5, 9.6], root, -Math.PI / 2);
  mesh(new THREE.BoxGeometry(0.4, 0.3, 0.1), M(0xf4f4f4), [0, 0, 0], aid);
  mesh(new THREE.BoxGeometry(0.06, 0.18, 0.11), M(0x38b764), [0, 0, 0], aid);
  mesh(new THREE.BoxGeometry(0.18, 0.06, 0.11), M(0x38b764), [0, 0, 0], aid);
  g.tappable(aid, () => say('Contiene cerotti per l\'ego e ghiaccio per l\'orgoglio.', 'blip', 'aid'));

  // ventilatore a soffitto sulla zona relax
  const fan = group([-9.0, H - 0.9, 8.3], root);
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 4), M(0x1a1c2c), [0, 0.45, 0], fan);
  const blades = group([0, 0, 0], fan);
  mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 8), M(0x566c86), [0, 0, 0], blades);
  for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.7, 0.01, 0.14), M(0xc28a52), [Math.cos(i * Math.PI / 2) * 0.4, 0, Math.sin(i * Math.PI / 2) * 0.4], blades, [0, -i * Math.PI / 2, 0]);
  let fanSpeed = 1;
  g.updaters.push((_t, dt) => (blades.rotation.y += dt * fanSpeed));
  g.tappable(fan, () => {
    fanSpeed = fanSpeed >= 30 ? 1 : fanSpeed * 2.5;
    say(fanSpeed >= 30 ? 'Ventilatore in modalità decollo!' : 'Più aria.', 'zap', fanSpeed >= 30 && 'fan');
  });

  // aeroplanino di carta sugli armadietti
  const plane = group([3.4, 1.92, 10.75], root, Math.PI);
  mesh(new THREE.ConeGeometry(0.06, 0.2, 3), M(0xf4f4f4), [0, 0, 0], plane, [Math.PI / 2, 0, 0]).scale.set(1, 1, 0.3);
  g.tappable(plane, () => {
    const from = plane.position.clone(), to = new THREE.Vector3(-2, 0.05, 2);
    g.tween(3.5, (p) => { plane.position.lerpVectors(from, to, p); plane.position.y += Math.sin(p * Math.PI) * 1.5 + Math.sin(p * 20) * 0.05; plane.rotation.z = Math.sin(p * 10) * 0.3; },
      () => g.tween(0.1, () => {}, () => { plane.position.copy(from); plane.rotation.z = 0; }));
    say('Wheee!', 'swish', 'plane');
  });

  // ragno nell'angolo
  const spider = group([-W + 0.4, H, -D + 0.4], root);
  const thread = mesh(new THREE.CylinderGeometry(0.003, 0.003, 1, 3), M(0xf4f4f4), [0, 0, 0], spider);
  const sp = mesh(new THREE.SphereGeometry(0.05, 6, 5), M(0x1a1c2c), [0, 0, 0], spider);
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.09, 0.006, 0.006), M(0x1a1c2c), [sx * 0.06, 0, -0.03 + i * 0.02], sp, [0, 0, sx * 0.5]);
  let drop = 0.5;
  const setDrop = (d: number) => { sp.position.y = -d; thread.scale.y = Math.max(0.01, d); thread.position.y = -d / 2; };
  setDrop(drop);
  g.tappable(spider, () => { const a = drop; const bb = drop > 1 ? 0.5 : 3.9; g.tween(2, (p) => { drop = a + (bb - a) * p; setDrop(drop); }); say(bb > 1 ? 'Il coinquilino scende a salutare.' : 'Torna su a fare pull-up.', 'creak', 'spider'); });

  // monetina sotto il divano, secondo calzino sul cabinato
  const coin = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 10), glow(0xffcd75), [-9.6, 0.01, 10.45], root);
  g.tappable(coin, () => { coin.visible = false; say('Una monetina! Giusta per il cabinato.', 'coin', 'coin'); setTimeout(() => (coin.visible = true), 60000); });
  const sock2 = group([-W + 0.55, 1.77, 9.3], root, 0.3);
  mesh(new THREE.BoxGeometry(0.06, 0.03, 0.16), M(0xf4f4f4), [0, 0, 0], sock2);
  mesh(new THREE.BoxGeometry(0.06, 0.031, 0.05), M(0x3b5dc9), [0, 0, -0.07], sock2);
  g.tappable(sock2, () => say('Il calzino gemello! Ma ha un\'altra riga… non è lui.', 'blip', 'sock2'));

  // cestino: canestri di carta
  const bin = group([-1.6, 0, 10.5], root);
  mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.4, 10, 1, true), new THREE.MeshToonMaterial({ color: 0x566c86, side: THREE.DoubleSide }), [0, 0.2, 0], bin);
  let papers = 0;
  g.tappable(bin, () => {
    const pap = mesh(new THREE.IcosahedronGeometry(0.04, 0), M(0xf4f4f4), [0, 0, 0], root);
    const from = new THREE.Vector3(-1.6 + 1.5, 1.2, 9), to = new THREE.Vector3(-1.6, 0.35, 10.5);
    const made = Math.random() < 0.6;
    if (!made) to.x += 0.35;
    g.tween(0.8, (p) => { pap.position.lerpVectors(from, to, p); pap.position.y += Math.sin(p * Math.PI) * 0.7; }, () => {
      if (made) { root.remove(pap); papers++; } else pap.position.y = 0.04;
      say(made ? `Canestro di carta! (${papers})` : 'Fuori. Il bidello non è contento.', made ? 'crumple' : 'pop', papers >= 5 && 'bin');
    });
  });

  // TV a muro con canali
  const tvTex = canvasTex(48, 28, () => {});
  let channel = 0;
  const drawTv = (t: number) => {
    const c = tvTex.ctx;
    c.fillStyle = '#1a1c2c'; c.fillRect(0, 0, 48, 28);
    if (channel === 0) { for (let i = 0; i < 160; i++) { c.fillStyle = Math.random() < 0.5 ? '#94b0c2' : '#333c57'; c.fillRect(Math.random() * 48, Math.random() * 28, 1, 1); } }
    else if (channel === 1) { c.fillStyle = '#41a6f6'; c.fillRect(0, 0, 48, 28); c.fillStyle = '#ffcd75'; c.fillRect(6, 6, 8, 8); text(c, g.night ? 'LUNA' : 'SOLE', 30, 6, '#f4f4f4', 6, 'center'); text(c, '21°', 30, 16, '#f4f4f4', 6, 'center'); }
    else if (channel === 2) { text(c, 'TG PIXEL', 24, 2, '#b13e53', 6, 'center'); const msg = 'ULTIMA ORA: QUALCUNO HA FINITO TUTTE LE SERIE   +++   GATTO DORME ANCORA   +++   '; text(c, msg, 48 - ((t * 20) % (msg.length * 6)), 16, '#f4f4f4', 6); }
    else if (channel === 3) { c.fillStyle = '#257179'; c.fillRect(0, 0, 48, 28); for (let i = 0; i < 3; i++) { const x = (t * (6 + i * 3) + i * 17) % 52 - 2; c.fillStyle = ['#ef7d57', '#ffcd75', '#a7f070'][i]; c.fillRect(x, 6 + i * 7, 4, 2); c.fillRect(x - 2, 6 + i * 7, 1, 2); } }
    else { const cols = ['#f4f4f4', '#ffcd75', '#73eff7', '#a7f070', '#b13e53', '#3b5dc9', '#1a1c2c']; cols.forEach((cc, i) => { c.fillStyle = cc; c.fillRect(i * 7, 0, 7, 20); }); text(c, 'FCG TV', 24, 21, '#f4f4f4', 6, 'center'); }
    tvTex.needsUpdate = true;
  };
  const tv = group([-W + 0.08, 3.0, 8.3], root, Math.PI / 2);
  mesh(new THREE.BoxGeometry(1.5, 0.9, 0.08), M(0x1a1c2c), [0, 0, -0.02], tv);
  mesh(new THREE.PlaneGeometry(1.36, 0.78), new THREE.MeshBasicMaterial({ map: tvTex }), [0, 0, 0.03], tv);
  let lastTv = 0;
  g.updaters.push((t) => { if (t - lastTv > 0.12) { lastTv = t; drawTv(t); } });
  g.tappable(tv, () => { channel = (channel + 1) % 5; const n = seenSet('fcg.tv', String(channel)); g.emit({ sfx: 'blip', ach: n >= 5 && 'tv' }); });

  // bilancia (anche in esplora, salendoci sopra)
  const scale = group([1.3, 0, 9.3], root);
  mesh(new THREE.BoxGeometry(0.35, 0.05, 0.35), M(0xf4f4f4), [0, 0.025, 0], scale);
  mesh(new THREE.BoxGeometry(0.12, 0.01, 0.06), M(0x1a1c2c), [0, 0.055, -0.1], scale);
  const weigh = () => say('⚖️ ' + SAY(['42 kg di pura determinazione.', 'Errore: troppi muscoli.', '1 manichino e mezzo.', 'Peso ideale: raggiunto (dice lei).', '∞ kg di potenziale.']), 'blip', 'scale');
  g.tappable(scale, weigh);
  g.zones.push({ x: 1.3, z: 9.3, r: 0.25, enter: weigh });

  // magnesite
  const chalk = group([10.4, 0, -1.6], root);
  mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.5, 10), M(0x333c57), [0, 0.25, 0], chalk);
  mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 10), M(0xf4f4f4), [0, 0.5, 0], chalk);
  col(10.15, -1.85, 10.65, -1.35);
  g.tappable(chalk, () => { puff(new THREE.Vector3(10.4, 0.6, -1.6), 0xf4f4f4, 50, 0.8); say('Mani pronte per il bilanciere.', 'pop', 'chalk'); });

  // occhiali da sole sul porta-dischi
  const glasses = group([14, 1.218, -0.5], root);
  const glassGeo = new THREE.BoxGeometry(0.06, 0.035, 0.01);
  for (const sx of [-1, 1]) mesh(glassGeo, M(0x1a1c2c), [sx * 0.04, 0, 0], glasses);
  mesh(new THREE.BoxGeometry(0.03, 0.008, 0.01), M(0x1a1c2c), [0, 0.01, 0], glasses);
  const worn = glasses.clone();
  worn.position.set(0, 0.09 + 0.012, 0.095);
  worn.visible = false;
  g.man.joint3('neck').add(worn);
  g.tappable(glasses, () => { worn.visible = !worn.visible; say(worn.visible ? 'Troppo cool per questa palestra.' : 'Torniamo umili.', 'zap', 'shades'); });

  // lumaca sul pilastro: sale durante la giornata
  const snail = group([7.5 + 0.335, 0, -5.5], root, Math.PI / 2);
  mesh(new THREE.SphereGeometry(0.035, 8, 6), M(0xc28a52), [0, 0.03, 0], snail);
  mesh(new THREE.BoxGeometry(0.02, 0.07, 0.015), M(0xa7f070), [0, -0.02, 0.012], snail);
  g.updaters.push(() => { const h = g.now.getHours() + g.now.getMinutes() / 60; snail.position.y = 1.45 + (h / 24) * (H - 2.2); });
  g.tappable(snail, () => say('La lumaca sale piano ma non salta mai un giorno.', 'blip', 'snail'));

  // nano da giardino dietro la pianta
  const gnome = group([14.35, 0, -9.55], root, -2.3);
  mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 8), M(0x3b5dc9), [0, 0.08, 0], gnome);
  mesh(new THREE.SphereGeometry(0.05, 8, 6), M(0xf4f4f4), [0, 0.18, 0.02], gnome);
  mesh(new THREE.ConeGeometry(0.06, 0.14, 8), M(0xb13e53), [0, 0.27, 0], gnome);
  g.tappable(gnome, () => say('Un nano da giardino. Nessuno sa chi l\'abbia portato.', 'pop', 'gnome'));

  // acquario
  const tank = group([-5.6, 0, 10.45], root);
  b.box([1.3, 0.75, 0.5], [-5.6, 0.375, 10.45], 0x333c57);
  mesh(new THREE.BoxGeometry(1.2, 0.6, 0.42), new THREE.MeshBasicMaterial({ color: 0x41a6f6, transparent: true, opacity: 0.55 }), [0, 1.05, 0], tank);
  const fish: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) fish.push(mesh(new THREE.BoxGeometry(0.1, 0.05, 0.03), M([0xef7d57, 0xffcd75, 0xa7f070, 0xb13e53][i]), [0, 0.9 + i * 0.1, 0], tank));
  let fishSpeed = 1;
  g.updaters.push((t) => fish.forEach((f, i) => { const a = t * (0.6 + i * 0.2) * fishSpeed + i; f.position.x = Math.sin(a) * 0.5; f.rotation.y = Math.cos(a) > 0 ? 0 : Math.PI; }));
  col(-6.3, 10.15, -4.9, 10.75);
  g.tappable(tank, () => { fishSpeed = 5; g.tween(3, () => {}, () => (fishSpeed = 1)); puff(new THREE.Vector3(-5.6, 1.1, 10.45), 0x73eff7, 20, 0.3, 1.5, 2); say('Blub blub. I pesci fanno interval training.', 'bubble', 'fish'); });

  // chitarra
  const guitar = group([-12.05, 0.02, 9.55], root, 0.3);
  col(-12.25, 9.35, -11.85, 9.75);
  mesh(new THREE.SphereGeometry(0.18, 10, 8), M(0x8b5a2b), [0, 0.2, 0], guitar).scale.set(1, 1, 0.35);
  mesh(new THREE.BoxGeometry(0.05, 0.55, 0.03), M(0x5d275d), [0, 0.6, 0], guitar);
  guitar.rotation.x = -0.2;
  g.tappable(guitar, () => say('🎸 Accordo di Mi. Il gatto non apprezza.', 'strum', 'guitar'));

  // pizza sulla panca dello spogliatoio
  const pizza = group([3.2, 0.49, 10.1], root);
  mesh(new THREE.BoxGeometry(0.42, 0.03, 0.42), M(0xc28a52), [0, 0, 0], pizza);
  const slices: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) slices.push(mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.015, 3, 1, false, (i * Math.PI) / 4, Math.PI / 4), M(i % 2 ? 0xef7d57 : 0xffcd75), [0, 0.025, 0], pizza));
  let eaten = 0;
  g.tappable(pizza, () => {
    if (eaten >= 8) { say('Il cartone è vuoto. Come i tuoi carboidrati.', 'pop'); return; }
    slices[eaten++].visible = false;
    say(eaten === 8 ? 'Pizza finita. Cheat meal completato.' : 'Solo una fetta. Ok, due.', 'pop', eaten === 8 && 'pizza');
  });

  // tastiera: note e sequenza segreta
  const piano = group([12.9, 0, 4.6], root, -Math.PI / 2);
  b.box([0.08, 0.8, 0.5], [12.9, 0.4, 4.6], 0x1a1c2c);
  mesh(new THREE.BoxGeometry(0.9, 0.06, 0.3), M(0x1a1c2c), [0, 0.83, 0], piano);
  const scaleNotes = ['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'];
  let played: string[] = [];
  scaleNotes.forEach((nm, i) => {
    const key = mesh(new THREE.BoxGeometry(0.1, 0.03, 0.2), M(0xf4f4f4), [-0.385 + i * 0.11, 0.87, 0.03], piano);
    g.tappable(key, () => {
      key.position.y = 0.855;
      setTimeout(() => (key.position.y = 0.87), 150);
      played = [...played, nm].slice(-4);
      const ok = played.join() === 'C5,E5,G5,C6';
      g.emit({ notes: [[N(nm), 0, 0.4]], ach: ok ? 'chord' : 'piano', msg: ok ? 'Accordo perfetto. Il pubblico è in delirio.' : undefined });
      if (ok) { played = []; g.ev.confetti?.(); }
    });
  });
  col(12.6, 4.1, 13.2, 5.1);

  // ritratto del fondatore
  const portrait = canvasTex(32, 40, (c) => {
    c.fillStyle = '#5d275d'; c.fillRect(0, 0, 32, 40);
    c.fillStyle = '#ffcd75'; c.fillRect(0, 0, 32, 2); c.fillRect(0, 38, 32, 2); c.fillRect(0, 0, 2, 40); c.fillRect(30, 0, 2, 40);
    c.fillStyle = '#94b0c2'; c.fillRect(12, 8, 8, 9); c.fillRect(9, 18, 14, 14); c.fillRect(6, 19, 3, 10); c.fillRect(23, 19, 3, 10);
    c.fillStyle = '#1a1c2c'; c.fillRect(14, 11, 1, 2); c.fillRect(17, 11, 1, 2); c.fillRect(14, 15, 4, 1);
  });
  const port = mesh(new THREE.PlaneGeometry(0.9, 1.1), new THREE.MeshBasicMaterial({ map: portrait }), [-12.5, 3.4, -D + 0.03], root);
  g.tappable(port, () => say('Il fondatore. Ha inventato la ripetizione numero uno.', 'blip', 'portrait'));

  // eliminacode
  const ticket = group([12.5, 0, 9.4], root);
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), M(0x566c86), [0, 0.5, 0], ticket);
  mesh(new THREE.BoxGeometry(0.2, 0.25, 0.15), M(0xb13e53), [0, 1.1, 0], ticket);
  g.tappable(ticket, () => { const n = count('fcg.ticket'); say(`Il tuo numero è ${n}. Stiamo servendo il numero ${Math.max(1, n - 3)}.`, 'pop', n >= 10 && 'ticket'); });
  col(12.35, 9.25, 12.65, 9.55);

  // bici appesa al muro
  const bike = group([13.5, 2.6, -D + 0.25], root);
  for (const sx of [-1, 1]) mesh(new THREE.TorusGeometry(0.3, 0.025, 4, 16), M(0x1a1c2c), [sx * 0.5, 0, 0], bike);
  mesh(new THREE.BoxGeometry(0.9, 0.04, 0.04), M(0xb13e53), [0, 0.1, 0], bike, [0, 0, 0.2]);
  for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.04, 0.04, 0.26), M(0x566c86), [sx * 0.5, 0.31, -0.12], bike);
  g.tappable(bike, () => say('Una bici appesa in palestra. Ironia.', 'ring', 'bike'));

  // skateboard
  const skate = group([7.2, 0.05, 9.7], root);
  mesh(new THREE.BoxGeometry(0.7, 0.02, 0.2), M(0x3b5dc9), [0, 0.03, 0], skate);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 6), M(0xffcd75), [sx * 0.25, 0, sz * 0.07], skate, [Math.PI / 2, 0, 0]);
  g.tappable(skate, () => { g.tween(2, (p) => (skate.position.x = 7.2 - Math.sin(p * Math.PI) * 2.5)); say('Kickflip mentale riuscito.', 'swish', 'skate'); });

  // pneumatico e mazza
  const tire = group([-3.2, 0, 7.6], root);
  mesh(new THREE.TorusGeometry(0.45, 0.17, 6, 14), M(0x1a1c2c), [0, 0.17, 0], tire, [Math.PI / 2, 0, 0]);
  b.box([0.05, 0.9, 0.05], [-2.4, 0.45, 7.4], 0x8b5a2b, [0, 0, 0.3]);
  b.box([0.12, 0.12, 0.25], [-2.27, 0.05, 7.4], 0x333c57);
  col(-3.7, 7.1, -2.15, 8.1);
  g.tappable(tire, () => { hop(tire, 0.3, 0.5); say('BONK. Il pneumatico rimbalza.', 'boing', 'tire'); });

  // gong
  const gong = group([-0.6, 0, -6.6], root);
  for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.06, 1.6, 0.06), M(0x8b5a2b), [sx * 0.55, 0.8, 0], gong);
  mesh(new THREE.BoxGeometry(1.2, 0.06, 0.06), M(0x8b5a2b), [0, 1.6, 0], gong);
  const disc = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 18), M(0xffcd75), [0, 1.15, 0], gong, [Math.PI / 2, 0, 0]);
  col(-1.25, -6.75, 0.05, -6.45);
  g.tappable(gong, () => { g.tween(1.5, (p) => (disc.rotation.z = Math.sin(p * 40) * 0.1 * (1 - p))); say('GONNNG. Fine del recupero (forse).', 'gong', 'gong'); });

  // messaggio in bottiglia sul davanzale
  const mb = group([-6.6, 1.65, -D + 0.2], root, 0.4);
  mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8), new THREE.MeshToonMaterial({ color: 0x38b764, transparent: true, opacity: 0.7 }), [0, 0.04, 0], mb, [0, 0, Math.PI / 2]);
  mesh(new THREE.BoxGeometry(0.06, 0.02, 0.02), M(0xf4f4f4), [0, 0.04, 0], mb);
  g.tappable(mb, () => say('"Chi trova questo messaggio deve fare 5 squat. Grazie. — Il manichino"', 'pop', 'bottle'));

  // corona in cima all'insegna, pixel luminoso sotto la trave
  const crown = group([3.95, 6.12, -D + 0.12], root);
  mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 8, 1, true), M(0xffcd75), [0, 0, 0], crown);
  for (let i = 0; i < 5; i++) mesh(new THREE.ConeGeometry(0.02, 0.06, 4), M(0xffcd75), [Math.cos(i * 1.26) * 0.075, 0.05, Math.sin(i * 1.26) * 0.075], crown);
  g.tappable(crown, () => say('Una corona dimenticata sull\'insegna. Ora è tua (simbolicamente).', 'fanfare', 'crown'));
  const pixel = mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), glow(0x73eff7), [0, H - 0.53, -2.3], root);
  g.updaters.push((t) => (pixel.visible = Math.floor(t * 3) % 7 !== 0));
  g.tappable(pixel, () => say('Hai trovato il pixel perfetto.', 'zap', 'pixel'));

  // pallina incastrata in una lampada
  const tb = mesh(new THREE.SphereGeometry(0.035, 8, 6), M(0xa7f070), [3.9, H - 0.47, 2.8], root);
  g.tappable(tb, () => {
    const y0 = tb.position.y;
    g.tween(1.6, (p) => (tb.position.y = Math.max(0.035, y0 - p * p * 12 + (p > 0.6 ? Math.abs(Math.sin((p - 0.6) * 12)) * 0.5 * (1 - p) : 0))), () => g.tween(3, () => {}, () => (tb.position.y = y0)));
    say('Era incastrata lì da anni.', 'boing', 'tennis');
  });

  // telefono a muro
  const phone = group([W - 0.08, 1.5, -7.3], root, -Math.PI / 2);
  mesh(new THREE.BoxGeometry(0.2, 0.3, 0.08), M(0xef7d57), [0, 0, 0], phone);
  mesh(new THREE.BoxGeometry(0.06, 0.26, 0.06), M(0x1a1c2c), [-0.12, 0, 0.04], phone);
  let calls = 0;
  g.tappable(phone, () => { const c = CALLS[calls % CALLS.length]; calls++; say('☎️ ' + c, 'ring', calls >= CALLS.length && 'phone'); });

  // mappa "sei qui" con la X del tesoro
  const map = canvasTex(60, 44, (c) => {
    c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, 60, 44);
    c.fillStyle = '#94b0c2'; c.fillRect(2, 2, 56, 40);
    c.fillStyle = '#41a6f6'; c.fillRect(26, 18, 8, 8);
    c.fillStyle = '#333c57'; for (const [x, y] of [[15, 15], [45, 15], [15, 29], [45, 29]]) c.fillRect(x, y, 2, 2);
    c.fillStyle = '#b13e53'; c.fillRect(30, 40, 2, 2); text(c, 'TU', 33, 35, '#b13e53', 4);
    c.fillStyle = '#b13e53'; c.fillRect(6, 8, 1, 1); c.fillRect(8, 8, 1, 1); c.fillRect(7, 9, 1, 1); c.fillRect(6, 10, 1, 1); c.fillRect(8, 10, 1, 1);
  });
  const mapM = mesh(new THREE.PlaneGeometry(1.0, 0.75), new THREE.MeshBasicMaterial({ map }), [-2.25, 1.7, D - 0.03], root, [0, Math.PI, 0]);
  g.tappable(mapM, () => say('Mappa della palestra. C\'è una X rossa in un angolo… strano.', 'blip', 'map'));
  // il tesoro (si trova solo esplorando: saltando sulla X)
  const chest = group([-12, 0, -6.9], root, 0.4);
  mesh(new THREE.BoxGeometry(0.5, 0.3, 0.35), M(0x8b5a2b), [0, 0.15, 0], chest);
  const lid = mesh(new THREE.BoxGeometry(0.5, 0.08, 0.35), M(0xc28a52), [0, 0.34, 0], chest);
  mesh(new THREE.BoxGeometry(0.08, 0.1, 0.02), M(0xffcd75), [0, 0.25, 0.18], chest);
  chest.visible = false;
  const xm = mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: canvasTex(8, 8, (c) => { c.fillStyle = '#b13e53'; for (let i = 0; i < 8; i++) { c.fillRect(i, i, 1, 1); c.fillRect(7 - i, i, 1, 1); } }), transparent: true }), [-12, 0.006, -6.9], root, [-Math.PI / 2, 0, 0]);
  g.zones.push({ x: -12, z: -6.9, r: 0.35, enter: () => { g.flags.onX = true; }, leave: () => { g.flags.onX = false; } });
  g.onJump = () => {
    if (!g.flags.onX || chest.visible) return;
    chest.visible = true; xm.visible = false;
    g.tween(1, (p) => (lid.rotation.x = -p * 1.2));
    puff(new THREE.Vector3(-12, 0.5, -6.9), 0xffcd75, 60, 1, 1.5, 2);
    say('Hai trovato il tesoro! Dentro: un buono per un giorno di riposo.', 'fanfare', 'treasure');
  };

  // porta d'ingresso
  const exitDoor = mesh(new THREE.BoxGeometry(2.0, 2.4, 0.05), new THREE.MeshBasicMaterial({ visible: false }), [0, 1.2, D - 0.1], root);
  g.exitDoor = exitDoor;
  g.tappable(exitDoor, () => say(SAY(['Uscire? Prima finisci la serie.', 'La porta è chiusa dall\'interno. Dall\'allenamento.', 'Fuori piove. (Forse.)']), 'creak', 'exit'));

  // ---------------------------------------------------------- stanza segreta dietro la porta dello staff
  const reps = getN('fcg.reps');
  const SX = W + 0.3;
  b.box([4, 0.05, 3.4], [SX + 2, -0.02, -8.5], 0x5d275d);
  b.box([4, 3, 0.2], [SX + 2, 1.5, -10.2], 0x29366f);
  b.box([4, 3, 0.2], [SX + 2, 1.5, -6.8], 0x29366f);
  b.box([0.2, 3, 3.4], [SX + 4, 1.5, -8.5], 0x29366f);
  b.box([4, 0.2, 3.4], [SX + 2, 3, -8.5], 0x1a1c2c);
  const throne = group([SX + 3.3, 0, -8.5], root, -Math.PI / 2);
  mesh(new THREE.BoxGeometry(0.8, 0.5, 0.7), M(0xffcd75), [0, 0.25, 0], throne);
  mesh(new THREE.BoxGeometry(0.8, 1.4, 0.15), M(0xffcd75), [0, 0.7, -0.3], throne);
  mesh(new THREE.BoxGeometry(0.6, 0.08, 0.5), M(0xb13e53), [0, 0.52, 0.02], throne);
  const notes = canvasTex(48, 32, (c) => {
    c.fillStyle = '#ffcd75'; c.fillRect(0, 0, 48, 32);
    text(c, 'NOTE DEL', 24, 3, '#1a1c2c', 5, 'center'); text(c, 'MANICHINO', 24, 10, '#1a1c2c', 5, 'center');
    text(c, '100 REP', 24, 19, '#b13e53', 5, 'center'); text(c, 'GRAZIE!', 24, 25, '#b13e53', 5, 'center');
  });
  const notesM = mesh(new THREE.PlaneGeometry(0.8, 0.55), new THREE.MeshBasicMaterial({ map: notes }), [SX + 1.5, 1.6, -10.08], root);
  g.tappable(notesM, () => say('"Se sei arrivato qui, hai fatto almeno 100 ripetizioni. Sei incredibile."', 'fanfare', 'notes'));
  g.tappable(throne, () => say('Il trono dei campioni. Ti sta a pennello.', 'fanfare', 'throne'));
  const secretLight = new THREE.PointLight(0xffcd75, 3, 6, 1.5);
  secretLight.position.set(SX + 2, 2.5, -8.5);
  root.add(secretLight);
  let doorOpen = false;
  const openDoor = () => {
    if (doorOpen) return;
    doorOpen = true;
    const d = g.staffDoor!;
    const from = d.rotation.y;
    g.tween(1, (p) => (d.rotation.y = from - p * 1.5));
    g.colliders = g.colliders.filter((c) => c !== wallGap);
    g.bounds.maxX = Math.max(g.bounds.maxX, SX + 3.6);
  };
  // fessura del muro (chiusa finché la porta resta chiusa): oltre il muro si entra solo dalla porta
  const wallGap: [number, number, number, number] = [W - 0.4, -9.0, W + 1, -8.0];
  g.colliders.push(wallGap, [W - 0.3, -10.1, W + 0.3, -8.95], [W - 0.3, -8.05, W + 0.3, -6.9]);
  // corridoio nella stanza segreta: fuori dal muro solo tra z -10 e -7
  g.colliders.push([W - 0.3, -D, W + 5, -10.1], [W - 0.3, -6.9, W + 5, D]);
  if (g.staffDoor) {
    g.tappable(g.staffDoor, () => {
      const n = getN('fcg.reps');
      if (n >= 100) { openDoor(); say('La porta si apre. Te lo sei meritato.', 'fanfare', 'secret_door'); }
      else say(`Accesso negato. Prima 100 ripetizioni (ne hai ${n}).`, 'buzz', 'staff');
    });
  }
  g.zones.push({ x: SX + 2, z: -8.5, r: 1.2, enter: () => { g.ev.confetti?.(); say('Benvenuto nella stanza segreta.', 'fanfare', 'secret_room'); } });
  if (reps >= 100 && g.flags.autoOpen) openDoor();

  // ---------------------------------------------------------- date speciali
  const m = g.month, d = g.day, wd = g.now.getDay();
  if (m === 12 || (m === 1 && d <= 6)) {
    const sm = group([-2.2, 0, 8.6], root);
    mesh(new THREE.SphereGeometry(0.3, 10, 8), M(0xf4f4f4), [0, 0.28, 0], sm);
    mesh(new THREE.SphereGeometry(0.22, 10, 8), M(0xf4f4f4), [0, 0.7, 0], sm);
    mesh(new THREE.SphereGeometry(0.16, 10, 8), M(0xf4f4f4), [0, 1.02, 0], sm);
    mesh(new THREE.ConeGeometry(0.03, 0.14, 5), M(0xef7d57), [0, 1.02, 0.18], sm, [Math.PI / 2, 0, 0]);
    mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.18, 8), M(0x1a1c2c), [0, 1.22, 0], sm);
    col(-2.5, 8.3, -1.9, 8.9);
    g.tappable(sm, () => { hop(sm, 0.05, 0.3); say('Il pupazzo di neve fa squat da 0 gradi.', 'pop', 'snowman'); });
  }
  if ((m === 12 && d === 31) || (m === 1 && d === 1)) {
    const fw: { x: number; y: number; t0: number; c: string }[] = [];
    g.skyHooks.push((c, t, w) => {
      if (!g.night && !(m === 12 && d === 31 && g.hour > 18)) return;
      if (Math.random() < 0.05) fw.push({ x: Math.random() * w, y: 4 + Math.random() * 12, t0: t, c: ['#ef7d57', '#ffcd75', '#a7f070', '#73eff7', '#b13e53'][Math.floor(Math.random() * 5)] });
      for (const f of fw) {
        const p = t - f.t0;
        if (p > 1.2) continue;
        c.fillStyle = f.c;
        for (let i = 0; i < 8; i++) c.fillRect(f.x + Math.cos(i * 0.785) * p * 8, f.y + Math.sin(i * 0.785) * p * 8 + p * p * 2, 1, 1);
      }
      while (fw.length && t - fw[0].t0 > 1.2) fw.shift();
    });
    g.ach('newyear');
  }
  if (wd === 5 && d === 13 && g.catFur) {
    g.catFur.color.set(0x1a1c2c);
    const prev = g.cat!.userData.tap;
    g.tappable(g.cat!, (p) => { prev?.(p); g.emit({ ach: 'friday13' }); });
  }
  if (m === 2 && d === 29) {
    const frog = group([2.4, 0, 2.4], root);
    mesh(new THREE.SphereGeometry(0.07, 8, 6), M(0x38b764), [0, 0.05, 0], frog).scale.set(1.2, 0.7, 1);
    for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.02, 6, 4), M(0xf4f4f4), [sx * 0.04, 0.1, 0.04], frog);
    g.updaters.push((t) => { frog.position.y = Math.abs(Math.sin(t * 2)) * 0.2; frog.position.x = 2.4 * Math.cos(t * 0.3); frog.position.z = 2.4 * Math.sin(t * 0.3); });
    g.tappable(frog, () => say('Una rana bisestile. Si vede una volta ogni 4 anni.', 'boing', 'leap'));
  }
  // compleanno dell'app (anniversario del primo utilizzo)
  try {
    let first = localStorage.getItem('fcg.first');
    if (!first) { first = new Date().toISOString().slice(0, 10); localStorage.setItem('fcg.first', first); }
    const fd = new Date(first);
    if (fd.getMonth() + 1 === m && fd.getDate() === d && fd.getFullYear() < g.now.getFullYear()) {
      const cake = group([10.2, 1.16, 8.75], root);
      mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12), M(0xf4f4f4), [0, 0.06, 0], cake);
      mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.03, 12), M(0xb13e53), [0, 0.09, 0], cake);
      const flame = mesh(new THREE.ConeGeometry(0.015, 0.04, 5), glow(0xffcd75), [0, 0.19, 0], cake);
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 4), M(0x41a6f6), [0, 0.15, 0], cake);
      g.updaters.push((t) => (flame.scale.y = 1 + Math.sin(t * 20) * 0.2));
      g.tappable(cake, () => { flame.visible = false; say('Buon compleanno! È passato un anno dal tuo primo allenamento qui.', 'fanfare', 'birthday'); });
    }
  } catch { /* niente storage */ }

  // ---------------------------------------------------------- parole segrete
  const snowGeo = new THREE.BufferGeometry();
  const SN = 400;
  const snowArr = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) snowArr.set([(Math.random() - 0.5) * 2 * W, Math.random() * H, (Math.random() - 0.5) * 2 * D], i * 3);
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowArr, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xf4f4f4, size: 0.05 }));
  snow.visible = false;
  snow.frustumCulled = false;
  root.add(snow);
  g.updaters.push((t, dt) => {
    snow.visible = !!g.flags.snow;
    if (!snow.visible) return;
    for (let i = 0; i < SN; i++) { let y = snowArr[i * 3 + 1] - dt * 0.6; if (y < 0) y = H; snowArr[i * 3 + 1] = y; snowArr[i * 3] += Math.sin(t + i) * dt * 0.1; }
    snowGeo.attributes.position.needsUpdate = true;
  });
  const word = (ids: string[], fn: () => void) => { for (const id of ids) g.words[id] = fn; };
  word(['neve', 'snow'], () => { g.flags.snow = !g.flags.snow; say(g.flags.snow ? 'Nevica in palestra!' : 'Ha smesso di nevicare.', 'ding', g.flags.snow && 'w_snow'); });
  word(['miao', 'meow'], () => {
    const fur = M(0xef7d57);
    for (let i = 0; i < 18; i++) {
      const c = group([(Math.random() - 0.5) * 6, 6 + Math.random() * 3, (Math.random() - 0.5) * 6], root, Math.random() * 6);
      mesh(new THREE.SphereGeometry(0.1, 8, 6), fur, [0, 0, 0], c).scale.set(1.3, 0.8, 0.9);
      mesh(new THREE.SphereGeometry(0.06, 8, 6), fur, [0.12, 0.05, 0], c);
      for (const sz of [-1, 1]) mesh(new THREE.ConeGeometry(0.025, 0.05, 4), fur, [0.13, 0.11, sz * 0.03], c);
      const y0 = c.position.y;
      g.tween(2 + Math.random(), (p) => (c.position.y = Math.max(0.08, y0 - p * p * y0)), () => g.tween(3, () => {}, () => root.remove(c)));
    }
    say('Piovono gatti!', 'meow', 'w_cats');
  });
  word(['big', 'testone'], () => { const n = g.man.joint3('neck'); const on = n.scale.x < 1.5; n.scale.setScalar(on ? 1.8 : 1); say(on ? 'Modalità testone.' : 'Testa normale.', 'boing', on && 'w_big'); });
  word(['mini', 'tiny'], () => { const r = g.man.root; const on = r.scale.x > 0.7; r.scale.setScalar(on ? 0.5 : 1); say(on ? 'Tesoro, mi si è ristretto il manichino.' : 'Taglia normale.', 'zap', on && 'w_tiny'); });
  word(['luna', 'moon'], () => { g.flags.moon = !g.flags.moon; say(g.flags.moon ? 'Gravità lunare attivata.' : 'Gravità terrestre.', 'ufo', g.flags.moon && 'w_moon'); });
  word(['retro', 'crt'], () => { document.body.classList.toggle('crt'); say('Modalità retrò.', 'zap', 'crt'); });
  word(['ciao', 'hello'], () => { g.onEmote?.('wave'); say('Ciao anche a te!', 'blip', 'w_hello'); });
  word(['42'], () => say('La risposta. Ma qual era la domanda? Forse "quante ripetizioni?"', 'ding', 'w_42'));
  word(['disco'], () => g.setParty(!g.party));
  word(['notte', 'night'], () => { g.hourOverride = 23; say('Si è fatta notte.', 'blip', 'w_time'); });
  word(['giorno', 'day'], () => { g.hourOverride = 12; say('Buongiorno!', 'blip', 'w_time'); });
  word(['arcobaleno', 'rainbow'], () => { g.man.rainbow = !g.man.rainbow; say('Muscoli arcobaleno!', 'power', g.man.rainbow && 'w_rainbow'); });
  word(['boom'], () => { g.ev.confetti?.(); g.emit({ ach: 'w_boom' }); });
  word(['ufo'], () => { g.ufoAt = g.time; say('Guarda fuori.', 'ufo', 'contact'); });

  // ---------------------------------------------------------- sequenze sugli oggetti esistenti
  // orologio: 12 tocchi veloci = il tempo vola
  const clock = findTappable(g, (o) => Math.abs(o.position.x + 9) < 0.01 && Math.abs(o.position.y - 5.3) < 0.01);
  if (clock) {
    const prev = clock.userData.tap;
    let taps: number[] = [];
    g.tappable(clock, (p) => {
      const now = g.time;
      taps = taps.filter((x) => now - x < 5).concat(now);
      if (taps.length >= 12) {
        taps = [];
        const t0 = g.time;
        g.tween(10, () => (g.hourOverride = ((g.time - t0) * 2.4 + g.now.getHours()) % 24), () => (g.hourOverride = null));
        say('Il tempo vola quando ti alleni.', 'ufo', 'timewarp');
      } else prev?.(p);
    });
  }
  // sacco: 10 colpi di fila = K.O.
  const bag = findTappable(g, (o) => Math.abs(o.position.x - 5.5) < 0.01 && Math.abs(o.position.z - 6.2) < 0.01);
  if (bag) {
    const prev = bag.userData.tap;
    let hits: number[] = [];
    g.tappable(bag, (p) => {
      prev?.(p);
      const now = g.time;
      hits = hits.filter((x) => now - x < 6).concat(now);
      if (hits.length >= 10) {
        hits = [];
        const y0 = bag.position.y;
        g.tween(0.8, (q) => (bag.position.y = y0 - q * q * 3.3), () => g.tween(4, () => {}, () => (bag.position.y = y0)));
        say('K.O.! Il sacco è a terra.', 'thud', 'ko');
      }
    });
  }
  // paperella: 20 tocchi = esercito di papere
  const duck = findTappable(g, (o) => Math.abs(o.position.x + 3) < 0.01 && o.position.y > 1.3 && o.position.y < 1.6);
  if (duck) {
    const prev = duck.userData.tap;
    let n = 0;
    g.tappable(duck, (p) => {
      prev?.(p);
      if (++n % 20) return;
      for (let i = 0; i < 12; i++) {
        const c = duck.clone();
        c.userData = {};
        c.position.set(-3 + (Math.random() - 0.5) * 3, 0, D - 1 - Math.random() * 2);
        root.add(c);
        g.tween(4, (q) => { c.position.x += 0.01; c.position.y = Math.abs(Math.sin(q * 20)) * 0.05; }, () => root.remove(c));
      }
      say('Esercito di papere!', 'squeak', 'ducks');
    });
  }
  // distributore: 10 tocchi = jackpot
  const vend = findTappable(g, (o) => Math.abs(o.position.x + W - 0.55) < 0.01 && Math.abs(o.position.z - 5.5) < 0.01);
  if (vend) {
    const prev = vend.userData.tap;
    let n = 0;
    g.tappable(vend, (p) => { if (++n % 10 === 0) say('JACKPOT! Il distributore ti regala tutto.', 'coin', 'jackpot'); else prev?.(p); });
  }
  // cabinato: 10 gettoni = il cabinato è tuo
  const arcade = findTappable(g, (o) => Math.abs(o.position.x + W - 0.55) < 0.01 && Math.abs(o.position.z - 9.4) < 0.01);
  if (arcade) {
    const prev = arcade.userData.tap;
    let n = 0;
    g.tappable(arcade, (p) => { prev?.(p); if (++n === 10) say('Hai speso 10 gettoni. Il cabinato ti nomina divinità.', 'fanfare', 'arcade_god'); });
  }
  // interruttore: 10 tocchi veloci = stroboscopio
  const sw = findTappable(g, (o) => Math.abs(o.position.x - 1.9) < 0.01 && Math.abs(o.position.y - 1.3) < 0.01);
  if (sw) {
    const prev = sw.userData.tap;
    let taps: number[] = [];
    g.tappable(sw, (p) => {
      const now = g.time;
      taps = taps.filter((x) => now - x < 3).concat(now);
      if (taps.length >= 10) {
        taps = [];
        g.tween(3, (q) => { for (const l of g.lamps) l.visible = Math.floor(q * 30) % 2 === 0; if (g.hemi) g.hemi.intensity = Math.floor(q * 30) % 2 ? 0.2 : g.hemiBase; }, () => { for (const l of g.lamps) l.visible = true; if (g.hemi) g.hemi.intensity = g.party ? g.hemiBase * 0.45 : g.hemiBase; });
        say('Stroboscopio!', 'zap', 'strobe');
      } else prev?.(p);
    });
  }
  // insegna: 10 tocchi = cambia scritta
  const sign = findTappable(g, (o) => Math.abs(o.position.y - 5.6) < 0.01 && Math.abs(o.position.z + D - 0.02) < 0.01);
  if (sign) {
    const prev = sign.userData.tap;
    let n = 0;
    g.tappable(sign, (p) => { prev?.(p); if (++n === 10) say('L\'insegna sussurra: "finally cat gym".', 'meow', 'neon'); });
  }
  // gatto: in esplora, dopo 3 carezze ti segue
  if (g.cat) {
    const prev = g.cat.userData.tap;
    let pets = 0;
    g.tappable(g.cat, (p) => { prev?.(p); if (++pets === 3 && g.flags.free) { g.flags.catFollow = true; say('Il gatto ha deciso di seguirti.', 'purr', 'cat_follow'); } });
  }
}

function findTappable(g: Gym, pred: (o: THREE.Object3D) => boolean) {
  let found: THREE.Object3D | null = null;
  g.root.traverse((o) => { if (!found && o.userData.tap && pred(o)) found = o; });
  return found as THREE.Object3D | null;
}

