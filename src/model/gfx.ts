// Utility grafiche condivise (texture da canvas, testo pixel, materiali, geometria statica unita).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toon } from './mannequin';

export type V = [number, number, number];
export const W = 15, D = 11, H = 6.5; // mezza larghezza, mezza profondità, altezza
export const FOG = 0x1f2440;
export const FONT = '"Press Start 2P", monospace';

// ------------------------------------------------------------ util

export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  const redraw = () => { g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; };
  // il font pixel può arrivare dopo: ridisegna quando è pronto
  document.fonts?.ready.then(redraw);
  return Object.assign(t, { redraw, ctx: g });
}

export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, size = 8, align: CanvasTextAlign = 'left') {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'top';
  g.fillStyle = color;
  g.fillText(s, x, y);
}

export const mats = new Map<number, THREE.Material>();
export const M = (c: number) => { let m = mats.get(c); if (!m) { m = toon(c); mats.set(c, m); } return m; };
export const glow = (c: number) => new THREE.MeshBasicMaterial({ color: c, fog: false });

/** Geometria statica raggruppata per colore, unita alla fine. */
export class Batch {
  private parts = new Map<number, THREE.BufferGeometry[]>();
  private o = new THREE.Object3D();

  add(geo: THREE.BufferGeometry, color: number, pos: V, rot: V = [0, 0, 0], scale: V = [1, 1, 1]) {
    this.o.position.set(...pos);
    this.o.rotation.set(...rot);
    this.o.scale.set(...scale);
    this.o.updateMatrix();
    const g = (geo.index ? geo : geo).clone().applyMatrix4(this.o.matrix);
    const dbg = (globalThis as any).__prims; if (dbg) { g.computeBoundingBox(); const st = (new Error().stack ?? '').split('\n').filter((l) => !l.includes('gfx.ts'))[1] ?? ''; dbg.push({ box: g.boundingBox!.clone(), color, kind: geo.type, pos, src: st.trim() }); } // hook di debug (analisi compenetrazioni), inattivo senza __prims
    let l = this.parts.get(color);
    if (!l) { l = []; this.parts.set(color, l); }
    l.push(g.index ? g : g);
  }
  box(size: V, pos: V, color: number, rot?: V) { this.add(new THREE.BoxGeometry(...size), color, pos, rot); }
  cyl(r: number, h: number, pos: V, color: number, rot?: V, seg = 10, r2 = r) { this.add(new THREE.CylinderGeometry(r, r2, h, seg), color, pos, rot); }
  ball(r: number, pos: V, color: number, scale?: V) { this.add(new THREE.SphereGeometry(r, 10, 8), color, pos, undefined, scale); }

  build(parent: THREE.Object3D) {
    for (const [color, list] of this.parts) {
      const geo = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, M(color));
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
    }
    this.parts.clear();
  }
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, pos: V, parent: THREE.Object3D, rot?: V) {
  const m = new THREE.Mesh(geo, mat);
  if ((globalThis as any).__prims) m.userData.src = ((new Error().stack ?? '').split('\n').filter((l) => !l.includes('gfx.ts'))[1] ?? '').trim(); // hook di debug (analisi compenetrazioni), inattivo senza __prims
  m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
}

export function group(pos: V, parent: THREE.Object3D, rotY = 0) {
  const g = new THREE.Group();
  if ((globalThis as any).__prims) g.userData.src = ((new Error().stack ?? '').split('\n').filter((l) => !l.includes('gfx.ts'))[1] ?? '').trim(); // hook di debug (analisi compenetrazioni), inattivo senza __prims
  g.position.set(...pos);
  g.rotation.y = rotY;
  parent.add(g);
  return g;
}

export function sprite(tex: THREE.Texture, w: number, h: number) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(w, h, 1);
  return s;
}

export const SAY = (list: string[]) => list[Math.floor(Math.random() * list.length)];
