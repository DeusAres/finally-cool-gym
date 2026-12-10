// Altre sorprese per parco e casa (modalità esplora). Alcune sono collegate fra loro.

import * as THREE from 'three';
import { Batch, canvasTex, glow, group, H, M, mesh, rng, SAY, text } from './gfx';
import type { Gym } from './gym';

type V3 = [number, number, number];
const HH = 3.6;

export function installOutdoorExtras(g: Gym) {
  const root = g.root;
  const b = new Batch();
  const say = (msg?: string, sfx?: string, ach?: string) => g.emit({ msg, sfx, ach });
  const col = (x0: number, z0: number, x1: number, z1: number) => g.colliders.push([x0, z0, x1, z1]);
  const zone = (x: number, z: number, r: number, enter: () => void, leave?: () => void) => g.zones.push({ x, z, r, enter, leave });
  const puff = (p: V3, c: number, n = 30, s = 0.6, l = 1, u = 1) => g.puff?.(new THREE.Vector3(...p), c, n, s, l, u);
  const tune = (notes: [number, number, number][], msg?: string, ach?: string) => g.emit({ notes, msg, ach });
  const store = <T>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } };
  const put = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
  const hit = (size: V3, pos: V3) => mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ visible: false }), pos, root);
  const hop = (o: THREE.Object3D, h = 0.15, d = 0.4) => { const y = o.position.y; g.tween(d, (p) => (o.position.y = y + Math.sin(p * Math.PI) * h)); };
  const prevJump = g.onJump;
  const jumpHooks: (() => void)[] = [];
  g.onJump = () => { prevJump?.(); jumpHooks.forEach((f) => f()); };

  // ================================================================== PARCO

  // briciole sulla panchina: arrivano i piccioni
  const bag = group([14.5, 0.48, 30], root, 0.4);
  mesh(new THREE.BoxGeometry(0.16, 0.2, 0.1), M(0xc28a52), [0, 0.1, 0], bag);
  const pigeons = group([15, 0, 28.9], root);
  for (let i = 0; i < 4; i++) {
    const p = group([Math.cos(i * 1.7) * 0.6, 0, Math.sin(i * 1.7) * 0.4], pigeons, i);
    mesh(new THREE.SphereGeometry(0.07, 6, 5), M(0x94b0c2), [0, 0.08, 0], p).scale.set(1, 0.9, 1.4);
    mesh(new THREE.SphereGeometry(0.04, 6, 5), M(0x566c86), [0, 0.15, 0.07], p);
    mesh(new THREE.ConeGeometry(0.012, 0.03, 4), M(0xffcd75), [0, 0.15, 0.12], p, [Math.PI / 2, 0, 0]);
  }
  pigeons.visible = false;
  g.updaters.push((t) => { if (pigeons.visible) pigeons.children.forEach((p, i) => { p.position.y = Math.abs(Math.sin(t * 6 + i)) * 0.03; p.rotation.y = i + Math.sin(t * 2 + i); }); });
  g.tappable(bag, () => {
    if (pigeons.visible) return say('I piccioni hanno già mangiato tutto.', 'coo');
    pigeons.visible = true;
    say('Briciole per tutti! Arrivano i piccioni.', 'coo', 'crumbs');
    g.tween(14, () => {}, () => { pigeons.visible = false; });
  });

  // fontanella per bere
  b.box([0.3, 0.9, 0.3], [-3, 0.45, 18], 0x566c86);
  b.cyl(0.18, 0.08, [-3, 0.94, 18], 0x94b0c2, undefined, 10);
  col(-3.16, 17.84, -2.84, 18.16);
  const arc = mesh(new THREE.TorusGeometry(0.12, 0.012, 4, 10, Math.PI), new THREE.MeshBasicMaterial({ color: 0x73eff7 }), [-3, 0.98, 18], root);
  arc.visible = false;
  g.tappable(hit([0.4, 0.3, 0.4], [-3, 1.0, 18]), () => { arc.visible = true; g.tween(2.5, () => {}, () => (arc.visible = false)); say('Glu glu. Idratazione: fatto.', 'glug', 'drink'); });

  // cestino (di notte c'è un ospite)
  b.cyl(0.25, 0.8, [-3, 0.4, 27], 0x333c57, undefined, 10);
  col(-3.26, 26.74, -2.74, 27.26);
  const racc = group([-3, 0.6, 27], root);
  mesh(new THREE.SphereGeometry(0.12, 8, 6), M(0x566c86), [0, 0.1, 0], racc);
  mesh(new THREE.BoxGeometry(0.2, 0.05, 0.02), M(0x1a1c2c), [0, 0.13, 0.1], racc);
  for (const s of [-1, 1]) mesh(new THREE.ConeGeometry(0.03, 0.06, 4), M(0x566c86), [s * 0.07, 0.22, 0], racc);
  racc.visible = false;
  g.tappable(hit([0.5, 0.85, 0.5], [-3, 0.42, 27]), () => {
    if (!g.night) return say('Un cestino pulitissimo. Sospetto.', 'crumple');
    racc.visible = true; racc.position.y = 0.6; g.tween(0.4, (p) => (racc.position.y = 0.6 + p * 0.15));
    say('Un procione esce dal cestino e ti fissa.', 'squeak', 'raccoon');
    g.tween(6, () => {}, () => (racc.visible = false));
  });

  // rastrelliera con bici
  b.box([2.4, 0.05, 0.05], [12.5, 0.5, 12.4], 0x94b0c2);
  for (const x of [11.4, 13.6]) b.box([0.05, 0.5, 0.05], [x, 0.25, 12.4], 0x94b0c2);
  col(11.3, 12.1, 13.7, 12.8);
  const bikes = group([0, 0, 0], root);
  for (const [x, c] of [[12.0, 0xb13e53], [13.0, 0x3b5dc9]] as const) {
    for (const dz of [-0.45, 0.45]) mesh(new THREE.TorusGeometry(0.3, 0.025, 4, 14), M(0x1a1c2c), [x, 0.3, 12.5 + dz], bikes, [0, Math.PI / 2, 0]);
    mesh(new THREE.BoxGeometry(0.04, 0.04, 0.85), M(c), [x, 0.55, 12.5], bikes);
    mesh(new THREE.BoxGeometry(0.4, 0.03, 0.03), M(0x333c57), [x, 0.85, 12.05], bikes);
    mesh(new THREE.BoxGeometry(0.04, 0.35, 0.04), M(c), [x, 0.7, 12.08], bikes);
  }
  g.tappable(bikes, () => say('Drin drin!', 'ring', 'bikebell'));

  // cabina telefonica
  b.box([0.9, 2.3, 0.9], [-12, 1.15, 12.4], 0xb13e53);
  b.box([0.7, 1.6, 0.02], [-12, 1.25, 12.86], 0x73eff7);
  col(-12.46, 11.94, -11.54, 12.86);
  let booth = 0;
  g.tappable(hit([0.95, 2.3, 0.95], [-12, 1.15, 12.4]), () => {
    booth++;
    say(['Squilla! "Pronto? Hai fatto stretching oggi?"', '"Qui è la palestra: il manichino ha dimenticato le scarpe."', '"Abbiamo un pacco per te: 20 kg di dischi."', 'Tu-tu-tu... hanno riattaccato.'][(booth - 1) % 4], 'ring', 'phonebooth');
  });

  // statua del culturista ignoto
  b.box([1.0, 1.0, 1.0], [10, 0.5, 27.5], 0x94b0c2);
  col(9.45, 26.95, 10.55, 28.05);
  const statue = group([10, 1.0, 27.5], root, Math.PI);
  const gold = M(0xffcd75);
  mesh(new THREE.BoxGeometry(0.34, 0.5, 0.2), gold, [0, 0.95, 0], statue);
  mesh(new THREE.BoxGeometry(0.3, 0.2, 0.18), gold, [0, 0.62, 0], statue);
  mesh(new THREE.SphereGeometry(0.12, 8, 6), gold, [0, 1.34, 0], statue);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.11, 0.62, 0.12), gold, [s * 0.09, 0.27, 0], statue);
  const arms = [-1, 1].map((s) => { const a = group([s * 0.22, 1.15, 0], statue); mesh(new THREE.BoxGeometry(0.1, 0.4, 0.1), gold, [0, -0.2, 0], a); a.rotation.z = s * 0.2; return a; });
  const plate = canvasTex(48, 10, (c) => { c.fillStyle = '#566c86'; c.fillRect(0, 0, 48, 10); text(c, 'IGNOTO', 24, 2, '#ffcd75', 5, 'center'); });
  mesh(new THREE.PlaneGeometry(0.7, 0.15), new THREE.MeshBasicMaterial({ map: plate }), [10, 0.7, 26.99], root, [0, Math.PI, 0]);
  let statueT = 0;
  g.tappable(statue, () => {
    statueT++;
    if (statueT === 5) { arms.forEach((a, i) => g.tween(1, (p) => (a.rotation.z = (i ? 1 : -1) * (0.2 + p * 2.6)))); say('La statua... si è mossa?! Doppio bicipite.', 'power', 'statue_flex'); }
    else say('"Al culturista ignoto, che non ha mai saltato il leg day."', 'ding', 'statue');
  });

  // laghetto con anatroccoli e rana
  const PX = 18, PZ = 19;
  b.add(new THREE.TorusGeometry(1.35, 0.12, 5, 20), 0x94b0c2, [PX, 0.05, PZ], [Math.PI / 2, 0, 0]);
  mesh(new THREE.CircleGeometry(1.3, 20), new THREE.MeshBasicMaterial({ color: 0x41a6f6 }), [PX, 0.02, PZ], root, [-Math.PI / 2, 0, 0]);
  col(PX - 1.45, PZ - 1.45, PX + 1.45, PZ + 1.45);
  const ducks = group([PX, 0.03, PZ], root);
  for (let i = 0; i < 4; i++) {
    const s = i === 0 ? 1 : 0.55;
    const d = group([0, 0, 0], ducks);
    mesh(new THREE.SphereGeometry(0.09 * s, 8, 6), M(i ? 0xffcd75 : 0xf4f4f4), [0, 0.05 * s, 0], d).scale.set(1, 0.8, 1.4);
    mesh(new THREE.SphereGeometry(0.05 * s, 8, 6), M(i ? 0xffcd75 : 0xf4f4f4), [0, 0.13 * s, 0.09 * s], d);
    mesh(new THREE.BoxGeometry(0.04 * s, 0.015, 0.05 * s), M(0xef7d57), [0, 0.12 * s, 0.14 * s], d);
  }
  g.updaters.push((t) => ducks.children.forEach((d, i) => { const a = t * 0.3 - i * 0.35; d.position.set(Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8); d.rotation.y = -a; }));
  g.tappable(ducks, () => say('Mamma anatra e tre anatroccoli in fila. Allenamento di gruppo.', 'squeak', 'ducklings'));
  mesh(new THREE.CircleGeometry(0.22, 10), M(0x38b764), [PX, 0.03, PZ], root, [-Math.PI / 2, 0, 0]);
  const frog = group([PX, 0.03, PZ], root, 2);
  mesh(new THREE.SphereGeometry(0.06, 8, 6), M(0xa7f070), [0, 0.05, 0], frog).scale.set(1.2, 0.8, 1);
  for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.02, 5, 4), M(0xf4f4f4), [s * 0.03, 0.1, 0.03], frog);
  g.tappable(frog, () => { hop(frog, 0.4, 0.6); say('Cra! La rana fa un salto verticale da 40 cm.', 'boing', 'lilypad'); });

  // cespugli: in uno si nasconde qualcuno
  const bushes: THREE.Group[] = [];
  for (const [x, z] of [[-17.5, 34.8], [-16.4, 35.0], [-15.3, 34.8]] as const) {
    const bu = group([x, 0, z], root);
    mesh(new THREE.SphereGeometry(0.55, 8, 6), M(0x257179), [0, 0.42, 0], bu).scale.set(1, 0.78, 0.9);
    col(x - 0.45, z - 0.45, x + 0.45, z + 0.45);
    bushes.push(bu);
  }
  const peek = group([-16.4, 0.5, 34.55], root);
  mesh(new THREE.ConeGeometry(0.07, 0.15, 6), M(0xb13e53), [0, 0.1, 0], peek);
  mesh(new THREE.SphereGeometry(0.06, 6, 5), M(0xf4f4f4), [0, 0, 0], peek);
  peek.visible = false;
  bushes.forEach((bu, i) => g.tappable(bu, () => {
    g.tween(0.5, (p) => (bu.rotation.z = Math.sin(p * 25) * 0.08 * (1 - p)));
    if (i === 1) { peek.visible = true; g.tween(4, () => {}, () => (peek.visible = false)); say('Uno gnomo! Era scappato dalla palestra.', 'squeak', 'bush'); }
    else say('Fruscio di foglie.', 'swish');
  }));

  // geocache dietro l'albero
  const cache = group([-21.3, 0, 31.7], root, 0.3);
  mesh(new THREE.BoxGeometry(0.25, 0.14, 0.18), M(0x38b764), [0, 0.07, 0], cache);
  mesh(new THREE.BoxGeometry(0.26, 0.03, 0.19), M(0x257179), [0, 0.15, 0], cache);
  g.tappable(cache, () => say(`Geocache trovata! Sul registro firmi come visitatore n. ${1337 + store('fcg.dist', 0) % 100}.`, 'fanfare', 'geocache'));

  // farfalla (di giorno)
  const fly = group([5, 1.2, 20], root);
  const wings = [-1, 1].map((s) => mesh(new THREE.PlaneGeometry(0.1, 0.08), new THREE.MeshBasicMaterial({ color: 0xef7d57, side: THREE.DoubleSide }), [s * 0.05, 0, 0], fly));
  let flyFast = 0;
  g.updaters.push((t, dt) => {
    fly.visible = !g.night;
    flyFast = Math.max(0, flyFast - dt);
    const k = flyFast > 0 ? 2.5 : 1;
    fly.position.set(5 + Math.sin(t * 0.4 * k) * 2.2, 1.1 + Math.sin(t * 1.3 * k) * 0.3, 20 + Math.sin(t * 0.27 * k) * 2.5);
    wings.forEach((w, i) => (w.rotation.y = (i ? -1 : 1) * Math.abs(Math.sin(t * 18)) * 1.2));
  });
  g.tappable(fly, () => { flyFast = 6; say('La farfalla fa un giro di campo. Cardio leggero.', 'swish', 'butterfly'); });

  // lucciole (di notte)
  const ffGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 40 }, (_, i) => { const r = rng(i + 99); return [-4.5 + r() * 3, 0.3 + r() * 1.5, 29.5 + r() * 4]; }).flat(), 3));
  const ff = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0xa7f070, size: 0.07 }));
  root.add(ff);
  g.updaters.push((t) => { ff.visible = g.night; (ff.material as THREE.PointsMaterial).opacity = 1; ff.position.y = Math.sin(t) * 0.1; ff.rotation.y = Math.sin(t * 0.2) * 0.05; });
  zone(-3, 31.5, 1.6, () => { if (g.night) say('Sei circondato dalle lucciole.', 'ding', 'fireflies'); });

  // gufo sull'albero (solo di notte)
  const owl = group([-20.25, 1.45, 31], root, Math.PI / 2);
  mesh(new THREE.SphereGeometry(0.11, 8, 6), M(0x8b5a2b), [0, 0, 0.05], owl).scale.set(1, 1.3, 0.8);
  for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.03, 6, 5), glow(0xffcd75), [s * 0.045, 0.05, 0.13], owl);
  g.updaters.push(() => (owl.visible = g.night));
  g.tappable(owl, () => say('Uuh uuh. Il gufo approva gli allenamenti notturni.', 'coo', 'nightowl'));

  // targa sulla panchina vicino alla fontana
  const plq = canvasTex(32, 8, (c) => { c.fillStyle = '#ffcd75'; c.fillRect(0, 0, 32, 8); c.fillStyle = '#8b5a2b'; c.fillRect(2, 3, 28, 1); });
  const plaque = mesh(new THREE.PlaneGeometry(0.3, 0.07), new THREE.MeshBasicMaterial({ map: plq }), [10, 0.78, 18.86], root);
  g.tappable(plaque, () => say('"In memoria di chi ha saltato il leg day. Era una brava persona."', 'pop', 'plaque'));

  // scritta col gesso sul tappeto in gomma
  const pbT = canvasTex(48, 16, (c) => { c.clearRect(0, 0, 48, 16); text(c, 'PB 42', 24, 4, '#f4f4f4', 8, 'center'); });
  const pbM = mesh(new THREE.PlaneGeometry(1.5, 0.5), new THREE.MeshBasicMaterial({ map: pbT, transparent: true }), [-12, 0.017, 31], root, [-Math.PI / 2, 0, Math.PI]);
  g.tappable(pbM, () => say('Record personale di qualcuno: 42 trazioni. Sfida accettata?', 'pop', 'pb'));

  // cronometro sull'erba: 10 salti in 15 secondi
  const watch = group([-4, 0.02, 23.6], root, 0.5);
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), M(0xf4f4f4), [0, 0.01, 0], watch);
  mesh(new THREE.TorusGeometry(0.06, 0.01, 4, 10), M(0x1a1c2c), [0, 0.02, 0], watch, [Math.PI / 2, 0, 0]);
  let swEnd = -1, swJumps = 0;
  jumpHooks.push(() => {
    if (g.time > swEnd) return;
    swJumps++;
    if (swJumps === 10) { swEnd = -1; say('10 salti in tempo! Cronometro fermato.', 'fanfare', 'stopwatch'); }
  });
  g.tappable(watch, () => { swEnd = g.time + 15; swJumps = 0; say('Cronometro avviato: 10 salti in 15 secondi. Via!', 'tick'); });

  // chiave sotto il lampione: apre qualcosa in casa
  const key = group([1.95, 0.01, 33.3], root, 0.8);
  mesh(new THREE.TorusGeometry(0.025, 0.008, 4, 8), M(0xffcd75), [0, 0.008, 0], key, [Math.PI / 2, 0, 0]);
  mesh(new THREE.BoxGeometry(0.08, 0.01, 0.012), M(0xffcd75), [0.06, 0.008, 0], key);
  g.flags.hasKey = store('fcg.key', false);
  key.visible = !g.flags.hasKey;
  g.tappable(key, () => { if (!key.visible) return; key.visible = false; g.flags.hasKey = true; put('fcg.key', true); say('Una chiave piccola e dorata. Chissà cosa apre.', 'coin', 'key'); });

  // irrigatore nel prato
  b.cyl(0.05, 0.1, [8.5, 0.05, 30.8], 0x333c57, undefined, 6);
  let sprayEnd = -1, lastSpray = -99;
  zone(8.5, 30.8, 1.2, () => {
    if (g.time - lastSpray < 20) return;
    lastSpray = g.time; sprayEnd = g.time + 5;
    say('Fssss! È partito l\'irrigatore.', 'splash', 'sprinkler');
  });
  g.updaters.push((t) => { if (t < sprayEnd && Math.floor(t * 8) % 2 === 0) puff([8.5, 0.15, 30.8], 0x73eff7, 6, 0.6, 0.7, 2.5); });

  // palloncino legato alla panchina laterale
  const bal = group([13.6, 0.5, 22.8], root);
  const strM = mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.5, 3), M(0xf4f4f4), [0, 0.75, 0], bal);
  const balM = mesh(new THREE.SphereGeometry(0.2, 10, 8), M(0xb13e53), [0, 1.65, 0], bal);
  balM.scale.set(1, 1.2, 1);
  g.updaters.push((t) => { if (strM.visible) bal.rotation.z = Math.sin(t * 1.3) * 0.06; });
  let balFree = false;
  g.tappable(bal, () => {
    if (balFree) return;
    balFree = true;
    const p0 = bal.position.clone();
    g.tween(10, (p) => bal.position.set(p0.x + p * 8, p0.y + p * 35, p0.z + p * 10), () => (bal.visible = false));
    say('Il palloncino vola via. Ciao palloncino!', 'pop', 'balloon');
  });

  // antenna sul tetto della palestra
  const ant = group([11, H + 0.3, 9.5], root);
  mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), M(0x94b0c2), [0, 0.6, 0], ant);
  mesh(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshToonMaterial({ color: 0xf4f4f4, side: THREE.DoubleSide }), [0, 1.35, 0], ant, [Math.PI + 0.5, 0, 0]);
  g.tappable(ant, () => say(SAY(['Segnale ricevuto: "...prossima serie... 10 ripetizioni..."', 'Bzzt. Gli alieni chiedono la scheda di allenamento.', 'Bip bip: il satellite conta i tuoi passi.']), 'ufo', 'antenna'));

  // cassetta della posta davanti a casa
  b.box([0.06, 1.0, 0.06], [3, 0.5, 35.0], 0x333c57);
  col(2.85, 34.85, 3.15, 35.15);
  const mail = group([3, 1.0, 35.0], root);
  mesh(new THREE.BoxGeometry(0.25, 0.22, 0.4), M(0x3b5dc9), [0, 0.11, 0], mail);
  const flag = mesh(new THREE.BoxGeometry(0.02, 0.15, 0.06), M(0xb13e53), [0.14, 0.18, 0.1], mail);
  const LETTERS = ['Bolletta della luce (delle lampade da palestra).', 'Cartolina dal gatto della palestra: "Torna presto".', 'Pubblicità: "Proteine in offerta, 3x2".', 'Lettera del manichino a se stesso: "Sei forte".'];
  g.tappable(mail, () => { flag.rotation.z = flag.rotation.z ? 0 : -1.5; say(SAY(LETTERS), 'crumple', 'mail'); });

  // ================================================================== CASA

  // armadio chiuso a chiave (la chiave è nel parco)
  b.box([0.6, 2.1, 1.5], [9.7, 1.05, 46.3], 0x8b5a2b);
  col(9.38, 45.52, 10, 47.08);
  const wd = group([9.39, 0, 45.57], root);
  mesh(new THREE.BoxGeometry(0.03, 2.0, 1.44), M(0xa8713f), [0, 1.03, 0.72], wd);
  mesh(new THREE.BoxGeometry(0.03, 0.1, 0.03), M(0xffcd75), [-0.03, 1.1, 1.35], wd);
  const cape = mesh(new THREE.BoxGeometry(0.05, 1.0, 0.6), M(0xb13e53), [9.75, 1.3, 46.3], root);
  cape.visible = false;
  let wardrobeOpen = false;
  g.tappable(wd, () => {
    if (!g.flags.hasKey) return say('È chiuso a chiave. Dove sarà la chiave?', 'thud');
    if (wardrobeOpen) return;
    wardrobeOpen = true; cape.visible = true;
    g.tween(0.8, (p) => (wd.rotation.y = -p * 1.7));
    say('La chiave gira! Dentro c\'è un mantello da supereroe.', 'fanfare', 'closet');
  });
  g.tappable(cape, () => say('Il mantello ti sta a pennello. +10 di stile.', 'power'));

  // scrivania con computer
  b.box([0.65, 0.05, 1.3], [9.65, 0.75, 44.3], 0xc28a52);
  for (const z of [43.7, 44.9]) b.box([0.6, 0.72, 0.04], [9.65, 0.36, z], 0x8b5a2b);
  col(9.3, 43.6, 10, 45.0);
  b.box([0.04, 0.45, 0.7], [9.85, 1.05, 44.3], 0x1a1c2c);
  let pcT = 0, bsod = false;
  const pc = canvasTex(48, 32, (c) => {
    c.fillStyle = bsod ? '#3b5dc9' : '#1a1c2c'; c.fillRect(0, 0, 48, 32);
    if (bsod) { text(c, ':(', 4, 4, '#f4f4f4', 8); text(c, 'TROPPI', 4, 16, '#f4f4f4', 5); text(c, 'TAB APERTI', 4, 23, '#f4f4f4', 5); return; }
    const lines = ['$ npm run gains', '> 100%', '> bicipiti ok', '> leg day: ??'];
    lines.slice(0, Math.min(4, pcT)).forEach((l, i) => text(c, l, 2, 2 + i * 7, '#a7f070', 4));
  });
  const screen = mesh(new THREE.PlaneGeometry(0.66, 0.42), new THREE.MeshBasicMaterial({ map: pc }), [9.82, 1.05, 44.3], root, [0, -Math.PI / 2, 0]);
  g.tappable(screen, () => {
    pcT++;
    if (pcT === 7) { bsod = true; say('Schermata blu. Il computer ha bisogno di riposo.', 'buzz', 'bsod'); }
    else if (pcT > 7) { bsod = false; pcT = 1; say('Riavvio...', 'blip'); }
    else say(undefined, 'blip', 'computer');
    pc.redraw();
  });

  // orologio a cucù
  const ck = group([-3.1, 2.4, 49.93], root);
  mesh(new THREE.BoxGeometry(0.5, 0.6, 0.12), M(0x8b5a2b), [0, 0, 0], ck);
  for (const sd of [-1, 1]) mesh(new THREE.BoxGeometry(0.36, 0.04, 0.12), M(0x5d3a1a), [sd * 0.14, 0.38, 0], ck, [0, 0, -sd * 0.5]);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 12), M(0xf4f4f4), [0, -0.05, -0.065], ck, [Math.PI / 2, 0, 0]);
  const bird = mesh(new THREE.SphereGeometry(0.05, 6, 5), M(0xffcd75), [0, 0.16, -0.02], ck);
  g.tappable(ck, () => {
    g.tween(1.2, (p) => (bird.position.z = -0.02 - Math.sin(p * Math.PI) * 0.15));
    tune([[1319, 0, 0.15], [1047, 0.2, 0.25], [1319, 0.6, 0.15], [1047, 0.8, 0.25]], 'Cucù! Cucù!', 'cuckoo');
  });

  // microonde sul bancone
  const mw = group([-9.62, 0.95, 41.55], root);
  mesh(new THREE.BoxGeometry(0.45, 0.28, 0.55), M(0xf4f4f4), [0, 0.14, 0], mw);
  const mwWin = mesh(new THREE.PlaneGeometry(0.3, 0.18), new THREE.MeshBasicMaterial({ color: 0x1a1c2c }), [0.226, 0.14, -0.05], mw, [0, Math.PI / 2, 0]);
  g.tappable(mw, () => {
    (mwWin.material as THREE.MeshBasicMaterial).color.set(0xffcd75);
    g.tween(3, () => {}, () => { (mwWin.material as THREE.MeshBasicMaterial).color.set(0x1a1c2c); tune([[1568, 0, 0.12], [1568, 0.25, 0.12], [1568, 0.5, 0.12]], 'Bip bip bip! Pranzo riscaldato.', 'microwave'); });
  });

  // bollitore sull'isola
  const kt = group([-6.6, 0.95, 40.1], root);
  mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 10), M(0xb13e53), [0, 0.09, 0], kt);
  mesh(new THREE.ConeGeometry(0.02, 0.1, 5), M(0xb13e53), [0.1, 0.12, 0], kt, [0, 0, -1.2]);
  g.tappable(kt, () => g.tween(2, () => {}, () => { puff([-6.48, 1.12, 40.1], 0xf4f4f4, 25, 0.15, 1.2, 1.5); tune([[1760, 0, 0.8, ], [1865, 0.1, 0.7]], 'Fiiii! Tè verde pronto.', 'kettle'); }));

  // batteria
  const kit = group([3.6, 0, 37.6], root);
  mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.3, 12), M(0xb13e53), [0, 0.3, 0], kit, [Math.PI / 2, 0, 0]);
  mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 10), M(0xf4f4f4), [-0.42, 0.55, -0.1], kit);
  mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 5), M(0x94b0c2), [-0.42, 0.24, -0.1], kit);
  mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 5), M(0x94b0c2), [0.45, 0.45, -0.15], kit);
  mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.01, 12), M(0xffcd75), [0.45, 0.9, -0.15], kit);
  col(2.95, 37.25, 4.15, 38.0);
  g.tappable(kit, () => tune(Array.from({ length: 12 }, (_, i) => [i % 4 === 3 ? 196 : 110 + (i % 2) * 40, i * 0.09, 0.08] as [number, number, number]), 'Ba-dum-tss!', 'drums'));

  // lampada lava sul comodino
  const lava = group([5.85, 0.5, 49.75], root);
  mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.06, 8), M(0x333c57), [0, 0.03, 0], lava);
  mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.24, 8), new THREE.MeshBasicMaterial({ color: 0x5d275d, transparent: true, opacity: 0.6 }), [0, 0.18, 0], lava);
  const blobs = [0, 1, 2].map((i) => mesh(new THREE.SphereGeometry(0.018, 6, 5), glow(0xef7d57), [0, 0.1 + i * 0.07, 0], lava));
  g.updaters.push((t) => blobs.forEach((bl, i) => (bl.position.y = 0.1 + ((t * 0.04 + i * 0.07) % 0.18))));
  g.tappable(lava, () => say('La lampada lava rilassa i muscoli. (Non è scientifico.)', 'bubble', 'lava'));

  // occhi sotto il letto (solo a luci spente)
  const eyes = group([7.2, 0.12, 47.38], root);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.05, 0.03, 0.01), glow(0xa7f070), [s * 0.06, 0, 0], eyes);
  g.updaters.push((t) => (eyes.visible = !!g.flags.houseDark && Math.floor(t * 0.7) % 5 !== 0));
  g.tappable(eyes, () => say('Il mostro sotto il letto chiede se hai fatto stretching.', 'rawr', 'monster'));

  // bagno: water, specchio appannato, lavandino
  b.cyl(0.2, 0.4, [6.0, 0.2, 36.65], 0xf4f4f4, undefined, 10);
  b.box([0.45, 0.4, 0.2], [6.0, 0.55, 36.3], 0xf4f4f4);
  col(5.75, 36.2, 6.25, 36.88);
  g.tappable(hit([0.5, 0.8, 0.7], [6.0, 0.4, 36.55]), () => say('Sciacquone. Un classico.', 'splash', 'toilet'));
  b.box([0.45, 0.12, 0.5], [5.3, 0.8, 38.3], 0xf4f4f4);
  b.box([0.1, 0.8, 0.1], [5.15, 0.4, 38.3], 0xf4f4f4);
  col(5.06, 38.05, 5.55, 38.55);
  let steam = false;
  const mirT = canvasTex(24, 32, (c) => { c.fillStyle = steam ? '#c9d8e0' : '#94b0c2'; c.fillRect(0, 0, 24, 32); if (steam) { text(c, 'SEI', 12, 9, '#566c86', 5, 'center'); text(c, 'FORTE', 12, 17, '#566c86', 5, 'center'); } });
  const mir = mesh(new THREE.PlaneGeometry(0.5, 0.7), new THREE.MeshBasicMaterial({ map: mirT }), [5.07, 1.4, 38.3], root, [0, Math.PI / 2, 0]);
  g.tappable(mir, () => { steam = !steam; mirT.redraw(); say(steam ? 'Qualcuno ha scritto sullo specchio appannato.' : undefined, 'swish', steam ? 'mirror_note' : undefined); });

  // appendiabiti e borsa della palestra all'ingresso
  b.cyl(0.03, 1.8, [-2.0, 0.9, 36.45], 0x8b5a2b, undefined, 6);
  b.cyl(0.18, 0.03, [-2.0, 0.015, 36.45], 0x8b5a2b, undefined, 8);
  for (let i = 0; i < 3; i++) b.box([0.18, 0.03, 0.03], [-2.0 + Math.cos(i * 2.1) * 0.08, 1.7, 36.45 + Math.sin(i * 2.1) * 0.08], 0x8b5a2b, [0, i * 2.1, 0]);
  col(-2.15, 36.3, -1.85, 36.6);
  const gbag = group([-2.6, 0, 36.55], root, 0.2);
  mesh(new THREE.BoxGeometry(0.55, 0.28, 0.28), M(0x257179), [0, 0.14, 0], gbag);
  mesh(new THREE.TorusGeometry(0.12, 0.02, 4, 10, Math.PI), M(0x1a1c2c), [0, 0.28, 0], gbag);
  g.tappable(gbag, () => say(SAY(['Nella borsa: asciugamano, borraccia e un calzino spaiato.', 'Una barretta proteica schiacciata. Ancora buona.', 'Le scarpe da palestra profumano di... impegno.']), 'swish', 'gymbag'));

  // ciabatte accanto al letto
  const sl = group([5.75, 0.005, 47.0], root, 0.2);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.1, 0.03, 0.26), M(0xef7d57), [s * 0.08, 0.015, 0], sl);
  g.tappable(sl, () => say('Ciabatte a forma di... manubrio? Comodissime.', 'pop', 'slippers'));

  // calendario in cucina
  const calT = canvasTex(24, 28, (c) => {
    c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, 24, 28); c.fillStyle = '#b13e53'; c.fillRect(0, 0, 24, 6);
    text(c, String(g.day), 12, 10, '#1a1c2c', 8, 'center');
    c.fillStyle = '#38b764'; for (let i = 0; i < Math.min(12, store('fcg.done', 0)); i++) c.fillRect(2 + (i % 6) * 3.5, 21 + Math.floor(i / 6) * 3, 2, 2);
  });
  const cal = mesh(new THREE.PlaneGeometry(0.4, 0.46), new THREE.MeshBasicMaterial({ map: calT }), [-9.98, 1.55, 43.6], root, [0, Math.PI / 2, 0]);
  g.tappable(cal, () => say(`Oggi è il ${g.day}. Allenamenti segnati: ${store('fcg.done', 0)}.`, 'pop', 'calendar_home'));

  // piantina sul tavolo: cresce con i giorni in cui vieni a trovarla
  const today = new Date().toISOString().slice(0, 10);
  const days: string[] = store('fcg.days', []);
  if (!days.includes(today)) { days.push(today); put('fcg.days', days.slice(-60)); }
  const pot = group([-0.4, 0.78, 40.3], root);
  mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.1, 8), M(0xb13e53), [0, 0.05, 0], pot);
  const stem = mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 4), M(0x38b764), [0, 0.1, 0], pot);
  const growth = Math.min(1, days.length / 5);
  stem.scale.y = 0.05 + growth * 0.2; stem.position.y = 0.1 + stem.scale.y / 2;
  const flower = mesh(new THREE.SphereGeometry(0.035, 8, 6), M(0xef7d57), [0, 0.1 + stem.scale.y, 0], pot);
  flower.visible = days.length >= 5;
  g.tappable(pot, () => {
    puff([-0.4, 1.0, 40.3], 0x41a6f6, 10, 0.1, 0.6, 0.5);
    if (flower.visible) say('La piantina è fiorita: sei passato a trovarla per tanti giorni.', 'fanfare', 'bloom');
    else say(`Innaffiata. Torna a trovarla nei prossimi giorni (giorni: ${days.length}/5).`, 'glug', 'water_plant');
  });

  // rilevatore di fumo
  const sd = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 10), M(0xf4f4f4), [0, HH - 0.02, 38.2], root);
  g.tappable(sd, () => say('Cip! La batteria del rilevatore è scarica. Da 3 anni.', 'tick', 'smoke'));

  // album sul tavolino
  const alb = group([-5.25, 0.43, 46.75], root, 0.3);
  mesh(new THREE.BoxGeometry(0.3, 0.04, 0.22), M(0x5d275d), [0, 0.02, 0], alb);
  let page = 0;
  g.tappable(alb, () => { page++; say(['Pagina 1: il manichino da piccolo (era già di plastica).', 'Pagina 2: primo squat. Profondità discutibile.', 'Pagina 3: vacanza al mare, anche lì in plank.', 'Pagina 4: foto con il gatto della palestra.'][(page - 1) % 4], 'crumple', 'album'); });

  // gioco da tavolo con dado
  const board = group([0.45, 0.78, 40.1], root, 0.2);
  mesh(new THREE.BoxGeometry(0.4, 0.015, 0.4), M(0xf4f4f4), [0, 0.008, 0], board);
  mesh(new THREE.BoxGeometry(0.36, 0.016, 0.06), M(0x38b764), [0, 0.009, -0.08], board);
  const die = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), M(0xf4f4f4), [0.12, 0.04, 0.12], board);
  let sixes = 0;
  g.tappable(board, () => {
    const n = 1 + Math.floor(Math.random() * 6);
    sixes = n === 6 ? sixes + 1 : 0;
    g.tween(0.5, (p) => die.rotation.set(p * 8, p * 5, 0));
    if (sixes === 3) say('Tre sei di fila! Fortuna sfacciata.', 'fanfare', 'lucky');
    else say(`Esce ${n}.`, 'pop', 'boardgame');
  });

  // orsetto sul letto
  const ted = group([6.5, 0.61, 49.1], root, 0.4);
  mesh(new THREE.SphereGeometry(0.09, 8, 6), M(0xc28a52), [0, 0.09, 0], ted);
  mesh(new THREE.SphereGeometry(0.065, 8, 6), M(0xc28a52), [0, 0.22, 0.02], ted);
  for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.025, 5, 4), M(0x8b5a2b), [s * 0.05, 0.28, 0.01], ted);
  g.tappable(ted, () => { hop(ted, 0.08); say('Abbraccio dell\'orsetto: recupero muscolare +5%.', 'squeak', 'teddy'); });

  // telescopio vicino alla vetrata
  const tel = group([-8.3, 0, 36.7], root, Math.PI);
  for (let i = 0; i < 3; i++) mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 4), M(0x333c57), [Math.cos(i * 2.1) * 0.15, 0.52, Math.sin(i * 2.1) * 0.15], tel, [Math.sin(i * 2.1) * 0.27, 0, -Math.cos(i * 2.1) * 0.27]);
  mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.7, 8), M(0xf4f4f4), [0, 1.15, 0.05], tel, [-1.0, 0, 0]);
  col(-8.5, 36.5, -8.1, 36.9);
  g.tappable(tel, () => say(g.night ? 'Nel telescopio: la luna, e un satellite che sembra un manubrio.' : 'Nel telescopio: la palestra. Qualcuno non sta facendo le serie complete.', 'zap', 'telescope'));

  // gatto di casa nella cesta
  b.cyl(0.32, 0.14, [2.2, 0.07, 36.7], 0xc28a52, undefined, 12);
  col(1.88, 36.38, 2.52, 37.02);
  const hc = group([2.2, 0.12, 36.7], root, 0.8);
  mesh(new THREE.SphereGeometry(0.16, 8, 6), M(0x333c57), [0, 0.06, 0], hc).scale.set(1.2, 0.6, 1);
  mesh(new THREE.SphereGeometry(0.08, 8, 6), M(0x333c57), [0.15, 0.08, 0], hc);
  for (const s of [-1, 1]) mesh(new THREE.ConeGeometry(0.025, 0.05, 4), M(0x333c57), [0.17, 0.16, s * 0.04], hc);
  g.updaters.push((t) => hc.scale.setScalar(1 + Math.sin(t * 1.5) * 0.02));
  g.tappable(hc, () => say(SAY(['Rrrrr... il gatto di casa dorme sereno.', 'Miao? (traduzione: oggi riposo attivo).']), 'purr', 'house_cat'));

  // lavagnetta della spesa sull'isola
  const grT = canvasTex(32, 24, (c) => { c.fillStyle = '#1a1c2c'; c.fillRect(0, 0, 32, 24); ['-UOVA', '-AVENA', '-BANANE', '-??'].forEach((l, i) => text(c, l, 2, 2 + i * 5.5, '#f4f4f4', 4)); });
  const gr = mesh(new THREE.PlaneGeometry(0.5, 0.38), new THREE.MeshBasicMaterial({ map: grT }), [-7.215, 0.6, 39.4], root, [0, -Math.PI / 2, 0]);
  g.tappable(gr, () => say('Lista della spesa. L\'ultima voce è stata cancellata: "cioccolato".', 'pop', 'grocery'));

  // monete nel divano
  g.tappable(hit([2.4, 0.1, 0.7], [-5.5, 0.5, 45.05]), () => say('Tra i cuscini del divano: 2 euro e un telecomando dimenticato.', 'coin', 'coins_sofa'));

  // parole segrete in casa
  g.words.pizza = () => say('Hai ordinato una pizza. Arriverà alla porta di casa (quando suoni cinque volte).', 'ring', 'pizza_word');

  b.build(root);
}
