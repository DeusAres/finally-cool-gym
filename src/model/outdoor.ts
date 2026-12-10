// Fuori dalla palestra (solo in modalità esplora): un parco con le sbarre da calisthenics e,
// in fondo al vialetto, una casa open space. Anche qui: tante piccole sorprese.

import * as THREE from 'three';
import { Batch, canvasTex, D, FOG, glow, group, H, M, mesh, rng, SAY, text, W } from './gfx';
import { installOutdoorExtras } from './outdoor2';
import type { Gym } from './gym';

const PZ0 = D + 0.3; // facciata esterna della palestra
const PZ1 = 36; // inizio della casa
const PX = 22; // mezza larghezza del parco
const HX = 10, HZ1 = 50, HH = 3.6; // casa

type V3 = [number, number, number];

export function installOutdoor(g: Gym) {
  if (g.flags.outdoor) return;
  g.flags.outdoor = true;
  const root = g.root;
  const b = new Batch();
  const say = (msg?: string, sfx?: string, ach?: string) => g.emit({ msg, sfx, ach });
  const col = (x0: number, z0: number, x1: number, z1: number) => { const c: [number, number, number, number] = [x0, z0, x1, z1]; g.colliders.push(c); return c; };
  const zone = (x: number, z: number, r: number, enter: () => void, leave?: () => void) => g.zones.push({ x, z, r, enter, leave });
  const puff = (p: V3, c: number, n = 30, s = 0.6, l = 1, u = 1) => g.puff?.(new THREE.Vector3(...p), c, n, s, l, u);
  const plDist = (x: number, z: number) => (g.player ? Math.hypot(g.player.x - x, g.player.y - z) : 99);
  const count = (key: string) => { try { const n = parseInt(localStorage.getItem(key) ?? '0') + 1; localStorage.setItem(key, String(n)); return n; } catch { return 1; } };
  const seen = (key: string, id: string) => {
    try { const s = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]')); s.add(id); localStorage.setItem(key, JSON.stringify([...s])); return s.size; } catch { return 1; }
  };
  /** Pezzo ruotato attorno a (cx, cz) di rotY. */
  const rot = (cx: number, cz: number, ry: number) => (lx: number, ly: number, lz: number): V3 =>
    [cx + lx * Math.cos(ry) + lz * Math.sin(ry), ly, cz - lx * Math.sin(ry) + lz * Math.cos(ry)];

  // ---------------------------------------------------------- limiti, muri, camera
  g.bounds.minX = -PX + 0.35;
  g.bounds.maxX = Math.max(g.bounds.maxX, PX - 0.35);
  g.bounds.maxZ = HZ1 - 0.35;
  col(-PX - 1, -D - 1, -W, PZ0); // fuori a sinistra della palestra
  col(W + 4.2, -D - 1, PX + 1, D); // fuori a destra (oltre la stanza segreta)
  col(-W - 1, D, -1.02, PZ0); col(1.02, D, PX + 1, PZ0); // parete d'ingresso, vano libero
  g.regions.push(
    { x0: W - 0.6, x1: W + 4.2, z0: -10.1, z1: -6.9, y1: 3 },
    { x0: -W, x1: W, z0: -D, z1: D, y1: H },
    { x0: -PX, x1: PX, z0: D, z1: PZ1, y1: 40 },
    { x0: -HX, x1: HX, z0: PZ1, z1: HZ1, y1: HH },
  );
  if (g.exitDoor) g.exitDoor.visible = false;

  /** Porta automatica: si apre quando il manichino è vicino, il collider c'è solo se chiusa. */
  const autoDoor = (x: number, z: number, r: number, cAt: [number, number, number, number], move: (k: number) => void, sfx = 'swish') => {
    let k = 0, wasOpen = false;
    const c = cAt;
    g.colliders.push(c);
    g.updaters.push((_t, dt) => {
      const want = plDist(x, z) < r ? 1 : 0;
      k = THREE.MathUtils.clamp(k + Math.sign(want - k) * dt * 2.5, 0, 1);
      move(k * k * (3 - 2 * k));
      const open = k > 0.7;
      if (open !== wasOpen) {
        wasOpen = open;
        if (open) g.colliders = g.colliders.filter((q) => q !== c); else g.colliders.push(c);
        if (open) g.emit({ sfx });
      }
    });
  };
  /** Vicino a un vano aperto il manichino viene accompagnato al centro: niente incastri sugli stipiti. */
  const funnel = (x: number, z: number, half: number) => g.updaters.push((_t, dt) => {
    const p = g.player;
    if (!p || Math.abs(p.y - z) > 0.75 || Math.abs(p.x - x) > half + 0.5) return;
    const lim = half - 0.3, tx = THREE.MathUtils.clamp(p.x, x - lim, x + lim);
    p.x += (tx - p.x) * Math.min(1, dt * 10);
  });
  funnel(0, D + 0.15, 1.0);
  funnel(0, PZ1 - 0.1, 0.8);
  autoDoor(0, D + 0.15, 2.6, [-1.1, D - 0.1, 1.1, PZ0], (k) => g.frontDoors.forEach((d, i) => (d.position.x = (i ? 1 : -1) * (0.5 + 0.95 * k))));

  // ---------------------------------------------------------- cielo, nebbia, terreno
  const skyC = document.createElement('canvas');
  skyC.width = 4; skyC.height = 64;
  const sg = skyC.getContext('2d')!;
  const skyTex = new THREE.CanvasTexture(skyC);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyCols = () => {
    const h = g.hour;
    return h < 5.5 || h >= 21 ? ['#0d0f1e', '#29366f'] : h < 7.5 ? ['#3b5dc9', '#ef7d57'] : h < 18 ? ['#3b5dc9', '#94e7f7'] : h < 20 ? ['#5d275d', '#ef7d57'] : ['#1a1c2c', '#5d275d'];
  };
  const drawSky = () => {
    const [top, bot] = skyCols();
    const gr = sg.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, top); gr.addColorStop(0.55, bot); gr.addColorStop(1, bot);
    sg.fillStyle = gr; sg.fillRect(0, 0, 4, 64);
    skyTex.needsUpdate = true;
  };
  drawSky();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(140, 16, 12), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.position.set(0, 0, 25);
  sky.renderOrder = -10;
  root.add(sky);
  const sun = mesh(new THREE.SphereGeometry(4, 10, 8), glow(0xffcd75), [0, 0, 0], root);
  const moon = mesh(new THREE.SphereGeometry(3, 10, 8), glow(0xf4f4f4), [0, 0, 0], root);
  for (const m of [sun, moon]) (m.material as THREE.MeshBasicMaterial).fog = false;
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 300 }, (_, i) => { const r = rng(i + 7); const a = r() * Math.PI * 2, e = 0.15 + r() * 1.3; return [Math.cos(a) * Math.cos(e) * 120, Math.sin(e) * 120, 25 + Math.sin(a) * Math.cos(e) * 120]; }).flat(), 3)),
    new THREE.PointsMaterial({ color: 0xf4f4f4, size: 1.2, sizeAttenuation: true, fog: false }),
  );
  root.add(stars);
  const clouds: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) {
    const r = rng(i * 13 + 1);
    const c = mesh(new THREE.BoxGeometry(6 + r() * 8, 1.2, 3 + r() * 4), new THREE.MeshBasicMaterial({ color: 0xf4f4f4, transparent: true, opacity: 0.85, fog: false }), [-80 + r() * 160, 28 + r() * 14, -20 + r() * 90], root);
    clouds.push(c);
  }
  const fogIn = new THREE.Color(FOG), fogOut = new THREE.Color();
  let lastSky = -1;
  g.updaters.push((t, dt) => {
    if (Math.floor(t / 20) !== lastSky) { lastSky = Math.floor(t / 20); drawSky(); }
    const h = g.hour;
    const a = ((h - 6) / 12) * Math.PI; // 6→0, 12→π/2, 18→π
    sun.position.set(Math.cos(a) * 110, Math.sin(a) * 90, 25 + 60);
    sun.visible = !g.night && Math.sin(a) > -0.05;
    moon.position.set(-Math.cos(a) * 110, Math.max(25, -Math.sin(a) * 90), 25 + 70);
    moon.visible = stars.visible = g.night;
    for (const c of clouds) { c.position.x += dt * 0.8; if (c.position.x > 90) c.position.x = -90; (c.material as THREE.MeshBasicMaterial).color.set(g.night ? 0x566c86 : 0xf4f4f4); }
    const out = (g.cam?.position.z ?? 0) > PZ0 - 0.05 || (g.player?.y ?? 0) > PZ0;
    const fog = g.scene.fog as THREE.Fog;
    fogOut.set(skyCols()[1]);
    if (g.night) fogOut.multiplyScalar(0.8);
    fog.color.copy(out ? fogOut : fogIn);
    fog.near = out ? 30 : 9; fog.far = out ? 110 : 34;
    (g.scene.background as THREE.Color).copy(fog.color);
  });

  const grassTex = canvasTex(32, 32, (c) => {
    const r = rng(5);
    c.fillStyle = '#38b764'; c.fillRect(0, 0, 32, 32);
    for (let i = 0; i < 90; i++) { c.fillStyle = r() < 0.5 ? '#2f9e57' : '#4cc671'; c.fillRect(Math.floor(r() * 32), Math.floor(r() * 32), 1, 2); }
  });
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(60, 60);
  mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshToonMaterial({ map: grassTex }), [0, -0.03, 25], root, [-Math.PI / 2, 0, 0]).receiveShadow = true;
  const stoneTex = canvasTex(16, 16, (c) => {
    c.fillStyle = '#94b0c2'; c.fillRect(0, 0, 16, 16);
    c.fillStyle = '#7f98aa'; c.fillRect(0, 7, 16, 1); c.fillRect(7, 0, 1, 7); c.fillRect(12, 8, 1, 8); c.fillRect(3, 8, 1, 8);
  });
  stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
  const path = (x: number, z: number, w: number, d: number) => {
    const t = stoneTex.clone(); t.needsUpdate = true; t.repeat.set(w / 1.1, d / 1.1);
    mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshToonMaterial({ map: t }), [x, -0.012, z], root, [-Math.PI / 2, 0, 0]).receiveShadow = true;
  };
  path(0, (PZ0 + PZ1) / 2, 2.2, PZ1 - PZ0);
  path(0, 22, 26, 1.6);
  path(0, D, 2.2, 0.6); // soglia sotto il vano della porta
  zone(0, PZ0 + 1.2, 1.0, () => say(undefined, undefined, 'outside'));

  // ---------------------------------------------------------- facciata della palestra
  const brickTex = canvasTex(32, 16, (c) => {
    c.fillStyle = '#b13e53'; c.fillRect(0, 0, 32, 16);
    c.fillStyle = '#8f2f44';
    for (let y = 0; y < 16; y += 4) { c.fillRect(0, y, 32, 1); for (let x = (y / 4) % 2 ? 4 : 0; x < 32; x += 8) c.fillRect(x, y, 1, 4); }
  });
  brickTex.wrapS = brickTex.wrapT = THREE.RepeatWrapping;
  const facade = (x0: number, x1: number, y0: number, y1: number) => {
    const t = brickTex.clone(); t.needsUpdate = true; t.repeat.set((x1 - x0) / 2, (y1 - y0) / 1);
    mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), new THREE.MeshToonMaterial({ map: t }), [(x0 + x1) / 2, (y0 + y1) / 2, PZ0 + 0.01], root);
  };
  facade(-W - 0.3, -1.1, 0, H + 0.3); facade(1.1, W + 0.3, 0, H + 0.3); facade(-1.1, 1.1, 2.6, H + 0.3);
  const signTex = canvasTex(128, 16, (c) => { c.fillStyle = '#1a1c2c'; c.fillRect(0, 0, 128, 16); text(c, 'FINALLY COOL GYM', 64, 4, '#73eff7', 8, 'center'); });
  mesh(new THREE.PlaneGeometry(7, 0.9), new THREE.MeshBasicMaterial({ map: signTex, fog: false }), [0, 4.1, PZ0 + 0.03], root);
  b.box([3.2, 0.1, 1.2], [0, 2.95, PZ0 + 0.6], 0x1a1c2c); // pensilina
  for (const s of [-1, 1]) b.cyl(0.04, 2.9, [s * 1.5, 1.45, PZ0 + 1.1], 0x333c57, undefined, 6);
  // graffiti
  const tags = ['NO PAIN', '1 REP+', 'LEG DAY', '♥ GYM'];
  let tagI = 0;
  const graf = canvasTex(64, 32, (c) => {
    c.clearRect(0, 0, 64, 32);
    const cols = ['#ffcd75', '#73eff7', '#a7f070', '#ef7d57'];
    c.fillStyle = cols[tagI % 4]; c.font = '10px "Press Start 2P", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(tags[tagI % 4], 32, 14);
    c.fillStyle = cols[(tagI + 1) % 4]; c.fillRect(6, 24, 52, 2); c.fillRect(10, 27, 30, 1);
  });
  const grafM = mesh(new THREE.PlaneGeometry(3.4, 1.7), new THREE.MeshBasicMaterial({ map: graf, transparent: true }), [9.5, 1.4, PZ0 + 0.02], root);
  g.tappable(grafM, () => { tagI++; graf.redraw(); const n = seen('fcg.tags', String(tagI % 4)); say('Un nuovo tag sul muro.', 'swish', n >= 4 ? 'graffiti' : undefined); });
  // frisbee sul tetto
  const fris = group([-6, H + 0.33, PZ0 - 0.1], root);
  mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 12), M(0xef7d57), [0, 0, 0], fris);
  let frisDown = false;
  g.tappable(fris, () => {
    if (frisDown) return say('Un frisbee. Ora è tuo.', 'pop');
    frisDown = true;
    const p0 = fris.position.clone();
    g.tween(1.4, (p) => { fris.position.set(p0.x + p * 1.5, p0.y + (0.02 - p0.y) * p * p + Math.sin(p * Math.PI) * 0.8, p0.z + p * 2.6); fris.rotation.z = p * 6; }, () => (fris.rotation.z = 0));
    say('Era sul tetto da anni.', 'swish', 'frisbee');
  });

  // ---------------------------------------------------------- recinzione e alberi
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2));
    const ry = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) b.box([0.1, 1.0, 0.1], [x0 + (x1 - x0) * i / n, 0.5, z0 + (z1 - z0) * i / n], 0xc28a52);
    for (const y of [0.4, 0.85]) b.box([0.05, 0.08, len], [(x0 + x1) / 2, y, (z0 + z1) / 2], 0xc28a52, [0, ry, 0]);
    col(Math.min(x0, x1) - 0.08, Math.min(z0, z1) - 0.08, Math.max(x0, x1) + 0.08, Math.max(z0, z1) + 0.08);
  };
  fence(-PX, PZ0, -PX, PZ1); fence(PX, PZ0, PX, PZ1);
  fence(-PX, PZ0, -W - 0.3, PZ0); fence(W + 0.3, PZ0, PX, PZ0);
  fence(-PX, PZ1, -HX - 0.3, PZ1); fence(HX + 0.3, PZ1, PX, PZ1);
  const tree = (x: number, z: number, s = 1, blocking = true) => {
    b.cyl(0.14 * s, 2.2 * s, [x, 1.1 * s, z], 0x8b5a2b, undefined, 7);
    b.ball(0.95 * s, [x, 2.6 * s, z], 0x257179);
    b.ball(0.75 * s, [x + 0.45 * s, 2.3 * s, z + 0.2 * s], 0x38b764);
    b.ball(0.65 * s, [x - 0.3 * s, 3.25 * s, z - 0.2 * s], 0x38b764);
    if (blocking) col(x - 0.2 * s, z - 0.2 * s, x + 0.2 * s, z + 0.2 * s);
  };
  for (const [x, z, s] of [[-20, 13.5, 1], [-20.5, 31, 1.2], [-3.5, 33.5, 0.9], [20, 13.5, 1.1], [18, 31, 1.2], [6, 32.5, 1], [-6, 13, 0.8], [13.5, 34, 0.9], [20.3, 24, 1]] as const) tree(x, z, s);
  // bosco di sfondo: solo fuori dal rettangolo palestra + parco + casa
  for (let i = 0, placed = 0; placed < 30 && i < 400; i++) {
    const r = rng(i * 31 + 3);
    const x = -60 + r() * 120, z = -35 + r() * 110;
    if (x > -PX - 3 && x < PX + 3 && z > -D - 4 && z < HZ1 + 3) continue;
    tree(x, z, 1 + r() * 0.8, false);
    placed++;
  }
  // lampioni lungo il vialetto
  const lampHeads: THREE.Mesh[] = [];
  for (const z of [15, 21, 27, 33]) for (const s of [-1, 1]) {
    b.cyl(0.05, 3, [s * 1.6, 1.5, z], 0x1a1c2c, undefined, 6);
    lampHeads.push(mesh(new THREE.BoxGeometry(0.3, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0x566c86 }), [s * 1.6, 3.1, z], root));
    col(s * 1.6 - 0.08, z - 0.08, s * 1.6 + 0.08, z + 0.08);
  }
  g.updaters.push(() => { for (const l of lampHeads) (l.material as THREE.MeshBasicMaterial).color.set(g.night ? 0xffcd75 : 0x94b0c2); });

  // ---------------------------------------------------------- zona calisthenics (sinistra)
  b.box([15, 0.02, 17], [-12.5, 0.005, 23.5], 0x5d275d);
  const signC = canvasTex(64, 16, (c) => { c.fillStyle = '#257179'; c.fillRect(0, 0, 64, 16); text(c, 'STREET', 32, 2, '#f4f4f4', 5, 'center'); text(c, 'WORKOUT', 32, 9, '#ffcd75', 5, 'center'); });
  b.box([0.08, 1.4, 0.08], [-5.6, 0.7, 14.6], 0x333c57);
  mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshBasicMaterial({ map: signC }), [-5.6, 1.6, 14.55], root, [0, Math.PI, 0]);
  // sbarre per trazioni a 3 altezze
  let underBar = -1, pulls = 0;
  [2.0, 2.3, 2.6].forEach((hgt, i) => {
    const x = -18 + i * 2.6, z = 15;
    for (const s of [-1, 1]) { b.cyl(0.05, hgt + 0.1, [x + s * 0.65, (hgt + 0.1) / 2, z], 0x333c57, undefined, 8); col(x + s * 0.65 - 0.06, z - 0.06, x + s * 0.65 + 0.06, z + 0.06); }
    b.cyl(0.025, 1.4, [x, hgt, z], 0x94b0c2, [0, 0, Math.PI / 2], 6);
    zone(x, z, 0.5, () => (underBar = i), () => { if (underBar === i) underBar = -1; });
  });
  const prevJump = g.onJump;
  g.onJump = () => {
    prevJump?.();
    if (underBar >= 0) {
      pulls++;
      if (pulls === 10) say('Dieci trazioni! Schiena di granito.', 'fanfare', 'pullups');
      else if (pulls % 3 === 1) say(`Trazione n. ${pulls}`, 'blip');
    }
  };
  // parallele
  const dips = group([-9, 0, 15], root);
  for (const s of [-1, 1]) {
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 2, 6), M(0x94b0c2), [s * 0.3, 1.2, 0], dips, [Math.PI / 2, 0, 0]);
    for (const e of [-1, 1]) mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), M(0x333c57), [s * 0.3, 0.6, e * 0.9], dips);
  }
  col(-9.4, 14, -8.6, 16);
  g.tappable(dips, () => say(SAY(['Dip! Tricipiti in fiamme.', 'Spalle basse, petto alto.', 'Le parallele ti giudicano.']), 'thud', 'dips'));
  // monkey bars con uccellini
  const mbY = 2.4;
  for (const s of [-1, 1]) {
    b.cyl(0.03, 7.4, [-14.5, mbY, 20 + s * 0.35], 0x94b0c2, [0, 0, Math.PI / 2], 6);
    for (const e of [-1, 1]) { b.cyl(0.05, mbY, [-14.5 + e * 3.7, mbY / 2, 20 + s * 0.35], 0x333c57, undefined, 6); col(-14.5 + e * 3.7 - 0.07, 20 + s * 0.35 - 0.07, -14.5 + e * 3.7 + 0.07, 20 + s * 0.35 + 0.07); }
  }
  for (let i = 0; i < 18; i++) b.cyl(0.018, 0.7, [-18.1 + i * 0.42, mbY, 20], 0xa7f070, [Math.PI / 2, 0, 0], 5);
  let mbA = -99, mbB = -99;
  zone(-18.6, 20, 0.6, () => { mbA = g.time; if (g.time - mbB < 7) say('Traversata da scimmia completata!', 'fanfare', 'monkey'); });
  zone(-10.4, 20, 0.6, () => { mbB = g.time; if (g.time - mbA < 7) say('Traversata da scimmia completata!', 'fanfare', 'monkey'); });
  const birds = group([0, 0, 0], root);
  const birdHome: THREE.Vector3[] = [];
  for (let i = 0; i < 4; i++) {
    const bd = group([-17 + i * 1.7, mbY + 0.06, 20.35], birds, i % 2 ? 0.3 : -0.3);
    mesh(new THREE.SphereGeometry(0.05, 6, 5), M(0x566c86), [0, 0.03, 0], bd).scale.set(1, 0.9, 1.4);
    mesh(new THREE.SphereGeometry(0.03, 6, 5), M(0x333c57), [0, 0.08, 0.04], bd);
    mesh(new THREE.ConeGeometry(0.01, 0.025, 4), M(0xffcd75), [0, 0.08, 0.075], bd, [Math.PI / 2, 0, 0]);
    birdHome.push(bd.position.clone());
  }
  let birdsAway = false;
  g.tappable(birds, () => {
    if (birdsAway) return;
    birdsAway = true;
    birds.children.forEach((bd, i) => { const h = birdHome[i]; g.tween(3, (p) => bd.position.set(h.x + p * (8 + i * 3), h.y + p * p * 14, h.z + p * (6 - i * 4)), () => (bd.visible = false)); });
    say('Frrrr! Volano via.', 'coo', 'birds');
    g.tween(25, () => {}, () => { birdsAway = false; birds.children.forEach((bd, i) => { bd.visible = true; bd.position.copy(birdHome[i]); }); });
  });
  // spalliera svedese
  const ladder = group([-21.3, 0, 26], root, Math.PI / 2);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.08, 2.6, 0.08), M(0x8b5a2b), [s * 0.5, 1.3, 0], ladder);
  for (let i = 0; i < 9; i++) mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), M(0xc28a52), [0, 0.25 + i * 0.27, 0], ladder, [0, 0, Math.PI / 2]);
  col(-21.5, 25.4, -21.1, 26.6);
  g.tappable(ladder, () => say('Spalliera svedese: elegante e un po\' scricchiolante.', 'creak', 'ladder'));
  // portale con anelli
  const rings = group([-14, 2.8, 27], root);
  const ringFrame: V3[] = [[-1.2, 0, 0], [1.2, 0, 0]];
  for (const [x] of ringFrame) { b.cyl(0.06, 2.9, [-14 + x, 1.45, 27], 0x333c57, undefined, 8); col(-14 + x - 0.08, 26.92, -14 + x + 0.08, 27.08); }
  b.cyl(0.05, 2.5, [-14, 2.85, 27], 0x333c57, [0, 0, Math.PI / 2], 8);
  for (const s of [-1, 1]) {
    mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.1, 4), M(0xc28a52), [s * 0.25, -0.55, 0], rings);
    mesh(new THREE.TorusGeometry(0.1, 0.015, 5, 14), M(0x8b5a2b), [s * 0.25, -1.2, 0], rings);
  }
  let rgV = 0, rgA = 0;
  g.updaters.push((_t, dt) => { rgV += -rgA * 3 * dt - rgV * 0.4 * dt; rgA += rgV * dt; rings.rotation.x = rgA; });
  g.tappable(rings, () => { rgV += 0.8; say(undefined, 'swish', 'park_rings'); });
  // panca per addominali bassa
  b.box([0.4, 0.35, 1.6], [-9, 0.175, 25], 0x333c57);
  col(-9.2, 24.2, -8.8, 25.8);

  // ---------------------------------------------------------- zona relax (destra)
  // fontana
  const FX = 10, FZ = 22;
  b.cyl(1.6, 0.5, [FX, 0.25, FZ], 0x94b0c2, undefined, 18);
  b.cyl(0.18, 1.1, [FX, 0.55, FZ], 0x94b0c2, undefined, 8);
  b.cyl(0.5, 0.12, [FX, 1.1, FZ], 0x94b0c2, undefined, 12);
  const water = mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.02, 18), new THREE.MeshBasicMaterial({ color: 0x41a6f6, transparent: true, opacity: 0.85 }), [FX, 0.46, FZ], root);
  const jet = mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.6, 6), new THREE.MeshBasicMaterial({ color: 0x73eff7, transparent: true, opacity: 0.7 }), [FX, 1.45, FZ], root);
  col(FX - 1.55, FZ - 1.55, FX + 1.55, FZ + 1.55);
  g.updaters.push((t) => { jet.scale.y = 1 + Math.sin(t * 6) * 0.15; water.scale.setScalar(1 + Math.sin(t * 2) * 0.004); });
  g.tappable(water, () => { puff([FX, 0.6, FZ], 0x73eff7, 40, 0.9, 0.8, 2); say(SAY(['Hai lanciato una moneta. Desiderio: bicipiti.', 'Plin! Il desiderio è in elaborazione.', 'La fontana accetta il tuo desiderio (e la moneta).']), 'splash', 'wish'); });
  // panchine con sedute (attorno alla fontana e nel verde)
  const bench = (x: number, z: number, ry: number, ach = 'bench') => {
    const p = rot(x, z, ry);
    b.box([1.6, 0.06, 0.45], p(0, 0.45, 0), 0xc28a52, [0, ry, 0]);
    b.box([1.6, 0.4, 0.06], p(0, 0.75, -0.22), 0xc28a52, [0, ry, 0]);
    for (const s of [-1, 1]) b.box([0.08, 0.45, 0.4], p(s * 0.7, 0.22, 0), 0x333c57, [0, ry, 0]);
    const c0 = p(-0.8, 0, -0.25), c1 = p(0.8, 0, 0.25);
    col(Math.min(c0[0], c1[0]), Math.min(c0[2], c1[2]), Math.max(c0[0], c1[0]), Math.max(c0[2], c1[2]));
    const f0 = p(-0.5, 0, 0.5), f1 = p(0.5, 0, 0.95), s = p(0, 0, 0.0);
    g.seats.push({ x0: Math.min(f0[0], f1[0]), x1: Math.max(f0[0], f1[0]), z0: Math.min(f0[2], f1[2]), z1: Math.max(f0[2], f1[2]), seat: 0.48, heading: ry, x: s[0], z: s[2], emote: 'sofa', ach });
  };
  bench(FX, FZ - 3.4, Math.PI); bench(FX + 3.4, FZ, -Math.PI / 2); bench(15, 30, Math.PI);
  // giornale sulla prima panchina
  const paper = group([FX + 0.45, 0.49, FZ - 3.4], root, 0.3);
  mesh(new THREE.BoxGeometry(0.3, 0.015, 0.22), M(0xf4f4f4), [0, 0, 0], paper);
  mesh(new THREE.BoxGeometry(0.24, 0.016, 0.03), M(0x333c57), [0, 0, -0.07], paper);
  const NEWS = ['"Manichino batte record di plank: 3 giorni"', '"Scoperto il muscolo del divano"', '"Il leg day non è più facoltativo"', '"Gatto di palestra eletto sindaco"', '"Le proteine: amiche o nemiche?"', '"Avvistato UFO sopra la palestra"', '"Il piccione del davanzale rilascia un\'intervista"'];
  g.tappable(paper, () => { const i = Math.floor(Math.random() * NEWS.length); say(NEWS[i], 'crumple', seen('fcg.news', String(i)) >= 6 ? 'news' : undefined); });
  // carretto dei gelati
  const cart = group([16, 0, 15.5], root, -0.4);
  mesh(new THREE.BoxGeometry(1.4, 0.9, 0.8), M(0xf4f4f4), [0, 0.65, 0], cart);
  mesh(new THREE.BoxGeometry(1.42, 0.2, 0.82), M(0xef7d57), [0, 0.95, 0], cart);
  for (const s of [-1, 1]) mesh(new THREE.TorusGeometry(0.2, 0.05, 5, 12), M(0x1a1c2c), [s * 0.45, 0.2, 0.42], cart);
  mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 4), M(0x333c57), [0, 1.7, 0], cart);
  mesh(new THREE.ConeGeometry(0.9, 0.35, 8), M(0xffcd75), [0, 2.4, 0], cart);
  col(15.2, 14.9, 16.8, 16.1);
  const FLAV = ['pistacchio', 'cioccolato', 'fragola', 'proteico al cartone', 'limone', 'fiordilatte', 'puffo'];
  g.tappable(cart, () => { const i = Math.floor(Math.random() * FLAV.length); say(`Un gelato al gusto ${FLAV[i]}. Te lo sei meritato.`, 'ding', seen('fcg.gelato', String(i)) >= 5 ? 'gelato' : undefined); });
  // scoiattolo sull'albero
  const sq = group([18.18, 0.35, 31], root, Math.PI / 2);
  mesh(new THREE.BoxGeometry(0.08, 0.14, 0.07), M(0xc28a52), [0, 0, 0], sq);
  mesh(new THREE.SphereGeometry(0.045, 6, 5), M(0xc28a52), [0, 0.1, 0.02], sq);
  mesh(new THREE.BoxGeometry(0.05, 0.16, 0.06), M(0xef7d57), [0, 0.02, -0.07], sq, [-0.5, 0, 0]);
  let sqUp = false;
  g.tappable(sq, () => {
    if (sqUp) return;
    sqUp = true;
    g.tween(1.2, (p) => (sq.position.y = 0.35 + p * 2.4), () => g.tween(12, () => {}, () => g.tween(1.5, (p) => (sq.position.y = 2.75 - p * 2.4), () => (sqUp = false))));
    say('Lo scoiattolo scappa in cima all\'albero.', 'squeak', 'squirrel');
  });
  // aquilone incastrato
  const kite = group([6.6, 3.4, 32.1], root, 0.4);
  mesh(new THREE.OctahedronGeometry(0.35, 0), M(0xb13e53), [0, 0, 0], kite).scale.set(1, 1.3, 0.08);
  for (let i = 0; i < 5; i++) mesh(new THREE.BoxGeometry(0.06, 0.06, 0.01), M(i % 2 ? 0xffcd75 : 0x41a6f6), [0, -0.5 - i * 0.15, 0], kite, [0, 0, i * 0.4]);
  let kiteFree = false;
  g.tappable(kite, () => {
    if (kiteFree) return;
    kiteFree = true;
    const p0 = kite.position.clone();
    g.tween(9, (p) => { kite.position.set(p0.x - p * 30, p0.y + p * 30 + Math.sin(p * 20) * 1.5, p0.z + p * 20); kite.rotation.z = Math.sin(p * 14) * 0.5; }, () => (kite.visible = false));
    say('L\'aquilone si libera e vola via!', 'swish', 'kite');
  });
  // campana disegnata a terra
  const hop: THREE.Mesh[] = [];
  let hopNext = 1;
  for (let i = 1; i <= 8; i++) {
    const t = canvasTex(8, 8, (c) => { c.clearRect(0, 0, 8, 8); c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, 8, 1); c.fillRect(0, 7, 8, 1); c.fillRect(0, 0, 1, 8); c.fillRect(7, 0, 1, 8); c.font = '5px monospace'; c.fillText(String(i), 2, 6); });
    const z = 13.6 + (i - 1) * 0.65;
    hop.push(mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: t, transparent: true }), [3.2, 0.004, z], root, [-Math.PI / 2, 0, Math.PI]));
    zone(3.2, z, 0.25, () => {
      if (i === hopNext) { hopNext++; if (hopNext > 8) { hopNext = 1; say('Campana completata senza pestare le righe!', 'fanfare', 'hopscotch'); } }
      else hopNext = i === 1 ? 2 : 1;
    });
  }
  // meridiana
  b.cyl(0.25, 0.9, [5.5, 0.45, 28.5], 0x94b0c2, undefined, 8);
  b.cyl(0.4, 0.05, [5.5, 0.92, 28.5], 0xf4f4f4, undefined, 16);
  b.box([0.02, 0.3, 0.3], [5.5, 1.05, 28.5], 0x333c57, [0.6, 0, 0]);
  col(5.25, 28.25, 5.75, 28.75);
  const sundialHit = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10), new THREE.MeshBasicMaterial({ visible: false }), [5.5, 1.0, 28.5], root);
  g.tappable(sundialHit, () => {
    const h = g.now.getHours(), m = g.now.getMinutes();
    say(g.night ? 'La meridiana di notte non funziona. Prova con la luna.' : `La meridiana dice: le ${h} e ${m < 15 ? 'poco' : m < 45 ? 'mezza' : 'quasi ' + (h + 1)}.`, 'blip', 'sundial');
  });
  // cerchio di funghi (di notte succede qualcosa)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, x = 17.5 + Math.cos(a) * 1.1, z = 26 + Math.sin(a) * 1.1;
    b.cyl(0.03, 0.12, [x, 0.06, z], 0xf4f4f4, undefined, 5);
    b.cyl(0.09, 0.06, [x, 0.14, z], 0xb13e53, undefined, 8, 0.02);
  }
  zone(17.5, 26, 0.8, () => {
    if (g.night) { for (let i = 0; i < 4; i++) puff([17.5, 0.4, 26], [0xa7f070, 0x73eff7, 0xffcd75, 0xf4f4f4][i], 25, 0.9, 2.5, 1.2); say('Le fate ballano attorno a te.', 'ufo', 'fairy'); }
    else say('Un cerchio di funghi. Forse di notte è diverso.');
  });
  // cane che passeggia attorno alla fontana
  const dog = group([FX, 0, FZ + 3], root);
  mesh(new THREE.BoxGeometry(0.22, 0.18, 0.45), M(0xc28a52), [0, 0.3, 0], dog);
  mesh(new THREE.BoxGeometry(0.18, 0.18, 0.2), M(0xc28a52), [0, 0.45, 0.28], dog);
  mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), M(0x1a1c2c), [0, 0.42, 0.4], dog);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.04, 0.1, 0.06), M(0x8b5a2b), [s * 0.08, 0.57, 0.26], dog);
  const legs = [-1, 1].flatMap((s) => [-1, 1].map((e) => mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), M(0x8b5a2b), [s * 0.08, 0.11, e * 0.16], dog)));
  const tail = mesh(new THREE.BoxGeometry(0.04, 0.04, 0.2), M(0x8b5a2b), [0, 0.42, -0.28], dog, [0.6, 0, 0]);
  let dogTaps = 0, dogFollow = false, dogA = 0;
  g.updaters.push((t, dt) => {
    const prev = dog.position.clone();
    if (dogFollow && g.player) {
      const tx = g.player.x - 0.8, tz = g.player.y - 0.6;
      const d = Math.hypot(tx - dog.position.x, tz - dog.position.z);
      if (d > 0.3) { const k = Math.min(1, dt * 2.2); dog.position.x += (tx - dog.position.x) * k; dog.position.z += (tz - dog.position.z) * k; }
    } else {
      dogA += dt * 0.25;
      dog.position.set(FX + Math.cos(dogA) * 2.6, 0, FZ + Math.sin(dogA) * 2.6);
    }
    const v = dog.position.clone().sub(prev);
    const moving = v.lengthSq() > 1e-6;
    if (moving) dog.rotation.y = Math.atan2(v.x, v.z);
    legs.forEach((l, i) => (l.rotation.x = moving ? Math.sin(t * 12 + i * Math.PI) * 0.5 : 0));
    tail.rotation.y = Math.sin(t * (dogFollow ? 18 : 8)) * 0.5;
  });
  g.tappable(dog, () => {
    dogTaps++;
    if (dogTaps === 5) { dogFollow = true; say('Il cane ha deciso: ora vieni con lui. Cioè, lui con te.', 'bark', 'goodboy'); }
    else say(SAY(['Bau!', 'Bau bau!', 'Il cane scodinzola.', 'Wof!']), 'bark', 'dog');
  });

  // ---------------------------------------------------------- casa open space
  const HZ0 = PZ1;
  const woodTex = canvasTex(32, 32, (c) => {
    c.fillStyle = '#c28a52'; c.fillRect(0, 0, 32, 32);
    c.fillStyle = '#a8713f'; for (let y = 0; y < 32; y += 4) c.fillRect(0, y, 32, 1);
    for (let y = 0; y < 32; y += 4) c.fillRect((y * 7) % 32, y, 1, 4);
  });
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.repeat.set(10, 7);
  mesh(new THREE.PlaneGeometry(HX * 2, HZ1 - HZ0), new THREE.MeshToonMaterial({ map: woodTex }), [0, 0.002, (HZ0 + HZ1) / 2], root, [-Math.PI / 2, 0, 0]).receiveShadow = true;
  const WALL = 0xd8dee9;
  // pareti
  b.box([HX * 2 + 0.4, HH, 0.2], [0, HH / 2, HZ1 + 0.1], WALL);
  for (const s of [-1, 1]) b.box([0.2, HH, HZ1 - HZ0 + 0.2], [s * (HX + 0.1), HH / 2, (HZ0 + HZ1) / 2], WALL);
  b.box([HX * 2 + 0.6, 0.25, HZ1 - HZ0 + 0.6], [0, HH + 0.125, (HZ0 + HZ1) / 2], 0x333c57); // tetto
  // facciata: zoccolo basso + vetrate + fascia alta, vano porta x ±0.8
  for (const s of [-1, 1]) {
    const x0 = 0.8, x1 = HX + 0.2, cx = s * (x0 + x1) / 2, w = x1 - x0;
    b.box([w, 0.8, 0.2], [cx, 0.4, HZ0 - 0.1], WALL);
    b.box([w, 0.6, 0.2], [cx, HH - 0.3, HZ0 - 0.1], WALL);
    const glass = mesh(new THREE.PlaneGeometry(w, HH - 1.4), new THREE.MeshBasicMaterial({ color: 0x73eff7, transparent: true, opacity: 0.22, depthWrite: false }), [cx, 0.8 + (HH - 1.4) / 2, HZ0 - 0.1], root);
    glass.renderOrder = 2;
    for (let i = 0; i <= 4; i++) b.box([0.06, HH - 1.4, 0.22], [s * (x0 + (w * i) / 4), 0.8 + (HH - 1.4) / 2, HZ0 - 0.1], 0x333c57);
    col(Math.min(s * x0, s * x1), HZ0 - 0.2, Math.max(s * x0, s * x1), HZ0);
  }
  b.box([1.6, HH - 2.4, 0.2], [0, 2.4 + (HH - 2.4) / 2, HZ0 - 0.1], WALL);
  col(-HX - 0.2, HZ0, -HX, HZ1 + 0.2); col(HX, HZ0, HX + 0.2, HZ1 + 0.2); col(-HX - 0.2, HZ1, HX + 0.2, HZ1 + 0.2);
  // porta scorrevole a vetri
  const hdoor = mesh(new THREE.BoxGeometry(1.58, 2.38, 0.04), new THREE.MeshBasicMaterial({ color: 0x73eff7, transparent: true, opacity: 0.35, depthWrite: false }), [0, 1.19, HZ0 + 0.05], root);
  mesh(new THREE.BoxGeometry(0.04, 0.6, 0.06), M(0x333c57), [-0.65, 0, 0], hdoor);
  autoDoor(0, HZ0, 2.2, [-0.8, HZ0 - 0.2, 0.8, HZ0 + 0.1], (k) => (hdoor.position.x = k * 1.6));
  // zerbino e campanello
  const matTex = canvasTex(32, 12, (c) => { c.fillStyle = '#8b5a2b'; c.fillRect(0, 0, 32, 12); text(c, 'CIAO', 16, 2, '#ffcd75', 8, 'center'); });
  mesh(new THREE.PlaneGeometry(1.2, 0.5), new THREE.MeshToonMaterial({ map: matTex }), [0, 0.006, HZ0 - 0.6], root, [-Math.PI / 2, 0, Math.PI]);
  const bell = mesh(new THREE.BoxGeometry(0.1, 0.14, 0.03), M(0xf4f4f4), [1.1, 1.35, HZ0 - 0.22], root);
  mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 8), M(0xffcd75), [0, 0, -0.02], bell, [Math.PI / 2, 0, 0]);
  const pizza = group([-0.9, 0.03, HZ0 - 0.7], root, 0.3);
  mesh(new THREE.BoxGeometry(0.45, 0.05, 0.45), M(0xf4f4f4), [0, 0, 0], pizza);
  mesh(new THREE.BoxGeometry(0.2, 0.052, 0.05), M(0xb13e53), [0, 0, 0], pizza);
  pizza.visible = false;
  let rings5 = 0;
  g.tappable(bell, () => {
    rings5++;
    if (rings5 === 5) { pizza.visible = true; say('Nessuno apre... ma qualcuno ha lasciato una pizza.', 'dingdong', 'doorbell'); }
    else say(rings5 < 5 ? SAY(['Din don. Nessuno risponde.', 'Din don... c\'è qualcuno?', 'Din don. Sei tu quello di casa.']) : 'Din don.', 'dingdong');
  });
  g.tappable(pizza, () => say('Pizza post-allenamento: carboidrati strategici.', 'pop'));
  zone(0, HZ0 + 1.2, 0.8, () => say(undefined, undefined, 'home'));

  // cucina (lato sinistro, verso l'ingresso)
  b.box([0.7, 0.9, 5.2], [-HX + 0.35, 0.45, 39.4], 0xf4f4f4);
  b.box([0.74, 0.05, 5.24], [-HX + 0.37, 0.925, 39.4], 0x333c57);
  b.box([0.4, 0.7, 5.2], [-HX + 0.2, 2.3, 39.4], 0xf4f4f4);
  b.box([0.5, 0.02, 0.4], [-HX + 0.35, 0.952, 40.4], 0x94b0c2); // lavello
  col(-HX, 36.8, -HX + 0.72, 43.4);
  // frigo con sportello
  b.box([0.8, 1.9, 0.8], [-HX + 0.42, 0.95, 42.6], 0xf4f4f4);
  const fridgeDoor = group([-HX + 0.83, 0, 42.2], root);
  mesh(new THREE.BoxGeometry(0.04, 1.86, 0.78), M(0xe4e8ef), [0, 0.95, 0.39], fridgeDoor);
  mesh(new THREE.BoxGeometry(0.03, 0.4, 0.04), M(0x566c86), [0.03, 1.1, 0.7], fridgeDoor);
  const fridgeMag = canvasTex(16, 16, (c) => { c.fillStyle = '#ffcd75'; c.fillRect(0, 0, 16, 16); text(c, String(g.day), 8, 4, '#b13e53', 8, 'center'); });
  mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: fridgeMag }), [0.025, 1.4, 0.4], fridgeDoor, [0, Math.PI / 2, 0]);
  col(-HX, 42.1, -HX + 0.85, 43.1);
  let fridgeOpen = false;
  g.tappable(fridgeDoor, () => {
    fridgeOpen = !fridgeOpen;
    const a = fridgeDoor.rotation.y, to = fridgeOpen ? -1.6 : 0;
    g.tween(0.5, (p) => (fridgeDoor.rotation.y = a + (to - a) * p));
    if (fridgeOpen) say(SAY(['Dentro: 12 uova, broccoli e un budino nascosto dietro.', 'La lucina del frigo ti illumina il volto.', 'Petto di pollo. Tanto petto di pollo.', 'Un post-it: "NON MANGIARE IL MIO YOGURT".']), 'creak', 'fridge');
  });
  // tostapane
  const toaster = group([-HX + 0.35, 0.95, 37.4], root);
  mesh(new THREE.BoxGeometry(0.22, 0.18, 0.3), M(0x94b0c2), [0, 0.09, 0], toaster);
  const toasts = [-1, 1].map((s) => mesh(new THREE.BoxGeometry(0.03, 0.12, 0.11), M(0xc28a52), [s * 0.04, 0.12, 0], toaster));
  let toasting = false;
  g.tappable(toaster, () => {
    if (toasting) return;
    toasting = true;
    toasts.forEach((t) => (t.position.y = 0.08));
    say('Tostatura in corso...', 'blip');
    g.tween(2.5, () => {}, () => { g.tween(0.3, (p) => toasts.forEach((t) => (t.position.y = 0.08 + Math.sin(p * Math.PI) * 0.25 + p * 0.04))); toasting = false; say('DING! Toast perfetto.', 'ding', 'toaster'); });
  });
  // barattolo dei biscotti
  const jar = group([-HX + 0.35, 0.95, 38.3], root);
  mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 10), new THREE.MeshToonMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.6 }), [0, 0.1, 0], jar);
  mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.03, 10), M(0xb13e53), [0, 0.21, 0], jar);
  const cookies = Array.from({ length: 5 }, (_, i) => mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.015, 8), M(0x8b5a2b), [Math.sin(i) * 0.03, 0.02 + i * 0.03, Math.cos(i) * 0.03], jar));
  let ate = 0;
  g.tappable(jar, () => {
    if (ate < 5) { cookies[4 - ate].visible = false; ate++; }
    say(ate < 5 ? 'Crunch. Solo uno.' : 'Il barattolo è vuoto. Chi è stato?!', 'crumple', ate === 5 ? 'cookies' : undefined);
  });
  // isola con boccia del pesce rosso
  b.box([1.1, 0.9, 2.2], [-6.6, 0.45, 39.4], 0x566c86);
  b.box([1.2, 0.05, 2.3], [-6.6, 0.925, 39.4], 0xf4f4f4);
  col(-7.2, 38.25, -6.0, 40.55);
  for (const z of [38.7, 40.1]) { b.cyl(0.18, 0.04, [-5.75, 0.7, z], 0x333c57, undefined, 10); b.cyl(0.03, 0.68, [-5.75, 0.34, z], 0x333c57, undefined, 6); }
  const bowl = group([-6.6, 0.95, 39.0], root);
  mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0x73eff7, transparent: true, opacity: 0.4, depthWrite: false }), [0, 0.15, 0], bowl);
  const fish = mesh(new THREE.ConeGeometry(0.03, 0.08, 5), M(0xef7d57), [0.06, 0.14, 0], bowl, [0, 0, Math.PI / 2]);
  g.updaters.push((t) => { fish.position.set(Math.cos(t * 0.8) * 0.07, 0.13 + Math.sin(t * 1.7) * 0.02, Math.sin(t * 0.8) * 0.07); fish.rotation.y = -t * 0.8; });
  g.tappable(bowl, () => say(SAY(['Il pesce rosso ti guarda. Ha già dimenticato chi sei.', 'Blub.', 'Il pesce fa un giro completo della boccia. Cardio.']), 'bubble', 'goldfish'));

  // tavolo da pranzo
  b.box([2.0, 0.06, 1.1], [0, 0.75, 40.2], 0x8b5a2b);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([0.06, 0.72, 0.06], [sx * 0.9, 0.36, 40.2 + sz * 0.45], 0x5d3a1a);
  for (const sx of [-0.5, 0.5]) for (const sz of [-1, 1]) {
    const cz = 40.2 + sz * 0.8;
    b.box([0.42, 0.05, 0.42], [sx, 0.46, cz], 0x333c57);
    b.box([0.42, 0.5, 0.05], [sx, 0.73, cz + sz * 0.19], 0x333c57);
    for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) b.box([0.03, 0.44, 0.03], [sx + lx, 0.22, cz + lz], 0x1a1c2c);
  }
  col(-1.05, 39.2, 1.05, 41.25);

  // salotto (fondo a sinistra): divano, tavolino, TV, caminetto
  b.box([3.2, 0.006, 2.4], [-5.5, 0.006, 46.6], 0x5d275d);
  b.box([2.6, 0.45, 0.9], [-5.5, 0.225, 45.0], 0x3b5dc9);
  b.box([2.6, 0.55, 0.25], [-5.5, 0.6, 44.62], 0x29366f);
  for (const s of [-1, 1]) b.box([0.25, 0.65, 0.9], [-5.5 + s * 1.3, 0.33, 45.0], 0x29366f);
  col(-6.95, 44.45, -4.05, 45.45);
  g.seats.push({ x0: -6.3, x1: -4.7, z0: 45.5, z1: 46.1, seat: 0.47, heading: 0, x: -5.5, z: 45.05, emote: 'sofa', ach: 'couch' });
  b.box([1.2, 0.06, 0.6], [-5.5, 0.4, 46.7], 0xc28a52);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([0.05, 0.37, 0.05], [-5.5 + sx * 0.55, 0.185, 46.7 + sz * 0.25], 0x5d3a1a);
  col(-6.1, 46.4, -4.9, 47.0);
  b.box([2.6, 0.5, 0.45], [-5.5, 0.25, HZ1 - 0.23], 0x333c57);
  col(-6.8, HZ1 - 0.5, -4.2, HZ1);
  b.box([0.3, 0.06, 0.2], [-4.8, 0.53, HZ1 - 0.25], 0xf4f4f4); // console
  let tvOn = false, tvT = 0;
  const tvTex = canvasTex(64, 36, (c) => {
    c.fillStyle = tvOn ? '#1a1c2c' : '#0d0f1e'; c.fillRect(0, 0, 64, 36);
    if (!tvOn) return;
    c.fillStyle = '#38b764'; c.fillRect(0, 30, 64, 6);
    const x = Math.floor(tvT * 20) % 80 - 8;
    c.fillStyle = '#ffcd75'; c.fillRect(x, 22 - Math.abs(Math.sin(tvT * 5)) * 8, 4, 8);
    c.fillStyle = '#b13e53'; c.fillRect(60 - ((Math.floor(tvT * 30)) % 70), 26, 4, 4);
    text(c, 'P2', 4, 3, '#73eff7', 5);
  });
  const tv = mesh(new THREE.PlaneGeometry(2.0, 1.12), new THREE.MeshBasicMaterial({ map: tvTex }), [-5.5, 1.45, HZ1 - 0.02], root, [0, Math.PI, 0]);
  b.box([2.1, 1.2, 0.04], [-5.5, 1.45, HZ1 - 0.005], 0x1a1c2c);
  g.updaters.push((_t, dt) => { if (tvOn) { tvT += dt; tvTex.redraw(); } });
  g.tappable(tv, () => { tvOn = !tvOn; tvTex.redraw(); say(tvOn ? 'Player 2 si è unito alla partita.' : 'Game over.', tvOn ? 'power' : 'blip', tvOn ? 'console' : undefined); });
  // caminetto sulla parete sinistra
  b.box([0.5, 1.3, 1.6], [-HX + 0.25, 0.65, 47.2], 0x566c86);
  b.box([0.52, 0.12, 1.8], [-HX + 0.26, 1.36, 47.2], 0x333c57);
  b.box([0.05, 0.7, 0.9], [-HX + 0.505, 0.45, 47.2], 0x1a1c2c);
  col(-HX, 46.4, -HX + 0.55, 48.0);
  const flames = group([-HX + 0.35, 0.15, 47.2], root);
  for (let i = 0; i < 3; i++) mesh(new THREE.ConeGeometry(0.1, 0.35, 5), glow([0xef7d57, 0xffcd75, 0xb13e53][i]), [0, 0.17, (i - 1) * 0.18], flames);
  flames.visible = false;
  g.updaters.push((t) => { if (flames.visible) flames.children.forEach((f, i) => (f.scale.y = 0.8 + Math.abs(Math.sin(t * 9 + i * 2)) * 0.5)); });
  const fireHit = mesh(new THREE.BoxGeometry(0.2, 0.7, 0.9), new THREE.MeshBasicMaterial({ visible: false }), [-HX + 0.55, 0.45, 47.2], root);
  g.tappable(fireHit, () => { flames.visible = !flames.visible; say(flames.visible ? 'Crepitio accogliente.' : 'Fuoco spento.', flames.visible ? 'power' : 'blip', flames.visible ? 'fire' : undefined); });

  // giradischi e libreria (parete di fondo)
  b.box([1.0, 0.7, 0.45], [-1.6, 0.35, HZ1 - 0.23], 0x8b5a2b);
  col(-2.1, HZ1 - 0.47, -1.1, HZ1);
  const deck = group([-1.6, 0.71, HZ1 - 0.25], root);
  mesh(new THREE.BoxGeometry(0.5, 0.06, 0.4), M(0x333c57), [0, 0.03, 0], deck);
  const disc = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.01, 16), M(0x1a1c2c), [-0.05, 0.065, 0], deck);
  mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 8), M(0xb13e53), [0, 0.001, 0], disc);
  let spin = 0;
  g.updaters.push((_t, dt) => { if (spin > 0) { spin -= dt; disc.rotation.y += dt * 4; } });
  const TUNE: [number, number, number][] = [[392, 0, 0.2], [440, 0.22, 0.2], [494, 0.44, 0.2], [587, 0.66, 0.4], [494, 1.1, 0.2], [587, 1.32, 0.6], [392, 2, 0.2], [440, 2.22, 0.2], [494, 2.44, 0.2], [440, 2.66, 0.2], [392, 2.88, 0.6]];
  g.tappable(deck, () => { spin = 3.6; g.emit({ notes: TUNE, msg: 'Un vinile di musica da allenamento anni \'80.', ach: 'vinyl' }); });
  // libreria che scorre (libro rosso) e cassaforte
  const shelf = group([2.0, 0, HZ1 - 0.2], root);
  mesh(new THREE.BoxGeometry(1.6, 2.2, 0.36), M(0x8b5a2b), [0, 1.1, 0], shelf);
  const cols = [0x3b5dc9, 0x38b764, 0xffcd75, 0x5d275d, 0xef7d57, 0x257179];
  let redBook: THREE.Mesh | null = null;
  for (let row = 0; row < 4; row++) {
    mesh(new THREE.BoxGeometry(1.5, 0.03, 0.3), M(0x5d3a1a), [0, 0.3 + row * 0.5, -0.03], shelf);
    for (let i = 0; i < 9; i++) {
      const red = row === 2 && i === 6;
      const bk = mesh(new THREE.BoxGeometry(0.1, 0.3 + ((i * 7 + row) % 3) * 0.04, 0.24), M(red ? 0xb13e53 : cols[(i + row) % cols.length]), [-0.6 + i * 0.15, 0.48 + row * 0.5, -0.06], shelf);
      if (red) redBook = bk;
    }
  }
  col(1.1, HZ1 - 0.42, 4.5, HZ1);
  const safe = group([2.0, 0.9, HZ1 - 0.02], root);
  mesh(new THREE.BoxGeometry(0.6, 0.6, 0.04), M(0x333c57), [0, 0, 0], safe);
  mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12), M(0x94b0c2), [0, 0, -0.03], safe, [Math.PI / 2, 0, 0]);
  let shelfOpen = false;
  const bookFn = () => {
    if (shelfOpen) return say('Il libro rosso: "Come aprire librerie, vol. 1".', 'pop');
    shelfOpen = true;
    if (redBook) g.tween(0.3, (p) => (redBook!.rotation.x = -p * 0.4));
    g.tween(2.2, (p) => (shelf.position.x = 2.0 + p * 1.75));
    say('Clic... la libreria si sposta!', 'creak', 'bookshelf');
  };
  g.tappable(shelf, bookFn);
  g.tappable(safe, () => { if (shelfOpen) say(`Combinazione: ${String(g.day).padStart(2, '0')}-${String(g.month).padStart(2, '0')}. Dentro: la ricetta segreta dei pancake proteici.`, 'fanfare', 'safe'); });

  // zona notte (fondo a destra)
  b.box([2.0, 0.35, 2.4], [7.2, 0.175, HZ1 - 1.4], 0x5d3a1a);
  b.box([1.9, 0.2, 2.3], [7.2, 0.45, HZ1 - 1.4], 0xf4f4f4);
  b.box([1.9, 0.06, 1.5], [7.2, 0.58, HZ1 - 1.9], 0x41a6f6);
  for (const s of [-1, 1]) b.box([0.7, 0.12, 0.35], [7.2 + s * 0.45, 0.61, HZ1 - 0.45], 0xf4f4f4);
  b.box([2.0, 1.0, 0.08], [7.2, 0.5, HZ1 - 0.04], 0x5d3a1a);
  col(6.2, HZ1 - 2.6, 8.2, HZ1);
  for (const s of [-1, 1]) { b.box([0.45, 0.5, 0.4], [7.2 + s * 1.35, 0.25, HZ1 - 0.25], 0x8b5a2b); col(7.2 + s * 1.35 - 0.23, HZ1 - 0.45, 7.2 + s * 1.35 + 0.23, HZ1); }
  b.cyl(0.04, 0.35, [8.55, 0.68, HZ1 - 0.25], 0x333c57, undefined, 6);
  mesh(new THREE.ConeGeometry(0.15, 0.2, 8), glow(0xffcd75), [8.55, 0.92, HZ1 - 0.25], root);
  g.seats.push({ x0: 5.6, x1: 6.15, z0: HZ1 - 2.4, z1: HZ1 - 0.8, seat: 0.56, heading: Math.PI, x: 7.2, z: HZ1 - 1.2, emote: 'sleep', ach: 'nap', msg: 'Zzz… un pisolino di recupero.' });
  // muro dei ricordi
  for (let i = 0; i < 3; i++) {
    const ph = canvasTex(16, 12, (c) => {
      c.fillStyle = ['#41a6f6', '#38b764', '#ef7d57'][i]; c.fillRect(0, 0, 16, 12);
      c.fillStyle = '#94b0c2'; c.fillRect(7, 3, 2, 2); c.fillRect(6, 5, 4, 4); c.fillRect(6, 9, 1, 3); c.fillRect(9, 9, 1, 3);
      if (i === 1) { c.fillStyle = '#333c57'; c.fillRect(2, 6, 12, 1); }
      if (i === 2) { c.fillStyle = '#ffcd75'; c.fillRect(11, 1, 3, 3); }
    });
    const f = mesh(new THREE.PlaneGeometry(0.5, 0.38), new THREE.MeshBasicMaterial({ map: ph }), [HX - 0.02, 1.6 + (i % 2) * 0.3, 41.5 + i * 0.7], root, [0, -Math.PI / 2, 0]);
    b.box([0.02, 0.44, 0.56], [HX - 0.01, 1.6 + (i % 2) * 0.3, 41.5 + i * 0.7], 0x1a1c2c);
    g.tappable(f, () => say(['Prima volta in palestra. Che emozione.', 'Il giorno del primo plank da un minuto.', 'Vacanze: anche lì, leg day.'][i], 'pop', 'memories'));
  }

  // bagno (davanti a destra): vasca con paperella, lavatrice
  b.box([0.12, 2.2, 3.4], [5.0, 1.1, 37.9], 0xa7c4d4); // separé
  col(4.94, 36.2, 5.06, 39.6);
  b.box([2.0, 0.55, 0.9], [8.7, 0.275, 37.0], 0xf4f4f4);
  col(7.7, 36.55, HX, 37.45);
  mesh(new THREE.PlaneGeometry(1.8, 0.7), new THREE.MeshBasicMaterial({ color: 0x73eff7, transparent: true, opacity: 0.8 }), [8.7, 0.5, 37.0], root, [-Math.PI / 2, 0, 0]);
  const rduck = group([8.4, 0.5, 37.0], root, 0.6);
  mesh(new THREE.SphereGeometry(0.07, 8, 6), M(0xffcd75), [0, 0.04, 0], rduck).scale.set(1, 0.8, 1.3);
  mesh(new THREE.SphereGeometry(0.045, 8, 6), M(0xffcd75), [0, 0.11, 0.06], rduck);
  mesh(new THREE.BoxGeometry(0.04, 0.015, 0.04), M(0xef7d57), [0, 0.1, 0.11], rduck);
  g.updaters.push((t) => { rduck.position.y = 0.5 + Math.sin(t * 2) * 0.008; });
  g.tappable(rduck, () => say('Squeak! La paperella del bagno saluta quella della palestra.', 'squeak', 'bath'));
  b.box([0.62, 0.9, 0.62], [HX - 0.35, 0.45, 39.0], 0xf4f4f4);
  col(HX - 0.68, 38.68, HX, 39.32);
  const drum = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 12), M(0x94b0c2), [HX - 0.66, 0.5, 39.0], root, [0, 0, Math.PI / 2]);
  const drumIn = mesh(new THREE.BoxGeometry(0.03, 0.06, 0.3), M(0x566c86), [0, 0.012, 0], drum, [Math.PI / 2, 0, 0]);
  drumIn.rotation.set(0, 0, 0);
  let wash = 0;
  g.updaters.push((_t, dt) => { if (wash > 0) { wash -= dt; drum.rotation.x += dt * 12; } });
  g.tappable(drum, () => { wash = 4; say('Centrifuga! Esce un calzino solo. L\'altro è in palestra.', 'whir', 'laundry'); });

  // robot aspirapolvere
  const vac = group([0, 0, 43.5], root);
  mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 12), M(0x333c57), [0, 0.04, 0], vac);
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 6), glow(0x38b764), [0, 0.085, 0.08], vac);
  let vdir = 0.6;
  g.updaters.push((_t, dt) => {
    const nx = vac.position.x + Math.sin(vdir) * dt * 0.35, nz = vac.position.z + Math.cos(vdir) * dt * 0.35;
    const blocked = nx < -3 || nx > 4.5 || nz < 41.7 || nz > 46.8 || plDist(nx, nz) < 0.5;
    if (blocked) vdir += 1.9 + Math.random(); else vac.position.set(nx, 0, nz);
    vac.rotation.y = vdir;
  });
  g.tappable(vac, () => { vdir += Math.PI; say(SAY(['Bip bop. Il robottino cambia strada.', 'Il robottino ti ha aspirato un lacciolo.', 'Bip! Pulizia in corso, non disturbare.']), 'blip', 'vacuum'); });

  // piante e luci di casa
  for (const [x, z] of [[-HX + 0.5, HZ1 - 0.5], [HX - 0.5, 41.0], [-HX + 0.5, 44.2], [4.6, 36.5]] as const) {
    b.cyl(0.22, 0.45, [x, 0.225, z], 0xb13e53, undefined, 8, 0.17);
    b.ball(0.35, [x, 0.75, z], 0x38b764);
    col(x - 0.24, z - 0.24, x + 0.24, z + 0.24);
  }
  const houseLamps = [[-6, 40], [0, 43], [6, 40], [-5, 47], [7, 46]].map(([x, z]) => mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 12), glow(0xfff4d6), [x, HH - 0.04, z], root));
  const starsC = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 70 }, (_, i) => { const r = rng(i * 3 + 11); return [-9 + r() * 18, HH - 0.02, HZ0 + 0.5 + r() * 13]; }).flat(), 3)),
    new THREE.PointsMaterial({ color: 0xa7f070, size: 0.08 }),
  );
  starsC.visible = false;
  root.add(starsC);
  let lightsOn = true;
  const sw = mesh(new THREE.BoxGeometry(0.09, 0.14, 0.02), M(0xf4f4f4), [-1.2, 1.3, HZ0 + 0.01], root);
  const setLights = (on: boolean) => {
    lightsOn = on;
    g.flags.houseDark = !on;
    houseLamps.forEach((l) => (l.visible = on));
    starsC.visible = !on;
    if (g.hemi && !g.party) g.hemi.intensity = on ? g.hemiBase : g.hemiBase * 0.3;
  };
  g.tappable(sw, () => { setLights(!lightsOn); say(lightsOn ? undefined : 'Le stelline fosforescenti sul soffitto si accendono.', 'blip', lightsOn ? undefined : 'stars'); });
  g.updaters.push(() => { if (!lightsOn && (g.player?.y ?? 0) < HZ0 - 0.5) setLights(true); });

  // ---------------------------------------------------------- scorciatoie (parole segrete)
  const tp = (x: number, z: number, name: string) => () => { if (!g.player) return; g.player.set(x, z); say(`Teletrasporto: ${name}.`, 'ufo', 'teleport'); };
  g.words.casa = g.words.home = tp(0, HZ0 + 1.4, 'casa');
  g.words.parco = g.words.park = tp(0, 17, 'parco');
  g.words.palestra = g.words.gym = tp(0, 1.2, 'palestra');
  g.words.luce = g.words.light = () => { if ((g.player?.y ?? 0) > HZ0) { setLights(!lightsOn); say(lightsOn ? 'Luci accese.' : 'Luci spente.', 'blip', 'clap_light'); } };

  installOutdoorExtras(g);

  b.build(root);
  count('fcg.outdoor');
}
