/**
 * Utilitários de malha mesclada com cores por vértice (um material para muitos objetos).
 */
import * as THREE from 'three';
import { DERIVADAS, cor } from './paleta.js';

export const MAT_PESSOA = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 });
export const MAT_VC = MAT_PESSOA;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function comoCor(c) {
  if (c instanceof THREE.Color) return c;
  if (typeof c === 'string' && c in DERIVADAS) return DERIVADAS[c];
  return cor(c);
}

/** Uma parte: geometria transformada e pintada (não indexada, sem uv). */
export function parte(geo, c, pos = [0, 0, 0], rot = [0, 0, 0], esc = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...esc));
  g.applyMatrix4(_m);
  const col = comoCor(c);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

/** Junta partes numa única BufferGeometry. */
export function mesclar(partes) {
  let total = 0;
  for (const g of partes) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const g of partes) {
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    col.set(g.attributes.color.array, o);
    o += g.attributes.position.array.length;
    g.dispose();
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  r.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  r.setAttribute('color', new THREE.BufferAttribute(col, 3));
  r.computeBoundingSphere();
  return r;
}

export const Cil = (rt, rb, h, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s);
export const Esf = (r, w = 12, h = 8, tl = Math.PI) => new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, tl);
export const Cx = (x, y, z) => new THREE.BoxGeometry(x, y, z);
export const Cone = (r, h, s = 6) => new THREE.ConeGeometry(r, h, s);
