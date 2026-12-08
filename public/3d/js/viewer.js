/**
 * Visualizador 3D (three.js): girar com o dedo, zoom com pinça, exportar
 * GLB/STL/OBJ e gerar miniaturas. Só desenha quando algo muda, para poupar bateria.
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/addons/OrbitControls.js';
import { GLTFLoader } from '../vendor/three/addons/GLTFLoader.js';
import { STLLoader } from '../vendor/three/addons/STLLoader.js';
import { OBJLoader } from '../vendor/three/addons/OBJLoader.js';
import { GLTFExporter } from '../vendor/three/addons/GLTFExporter.js';
import { STLExporter } from '../vendor/three/addons/STLExporter.js';
import { OBJExporter } from '../vendor/three/addons/OBJExporter.js';
import { FontLoader } from '../vendor/three/addons/FontLoader.js';
import { TextGeometry } from '../vendor/three/addons/TextGeometry.js';
import { h, icon } from './dom.js';
import { projectColors } from './paint.js';

export { THREE };

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export class Viewer {
  constructor() {
    this.meta = {};
    this.object = null;
    this.autoRotate = false;
    this.wire = false;
    this.el = h('div', { class: 'viewer' });
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.el.append(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', 'Visualização 3D: arraste para girar, use dois dedos para zoom');

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1e6);
    this.scene.add(new THREE.HemisphereLight(0xf2f0ff, 0x302a40, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(0.6, 1, 1.2);
    this.camera.add(key);
    const rim = new THREE.DirectionalLight(0x9fd8ff, 0.8);
    rim.position.set(-1, 0.3, -0.6);
    this.camera.add(rim);
    this.scene.add(this.camera);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.autoRotateSpeed = 2.4;
    this.controls.addEventListener('change', () => this.requestRender());

    this.empty = h('div', { class: 'viewer-empty' }, icon('cube', 'big'), h('p', null, 'O modelo 3D aparece aqui'));
    this.busy = h('div', { class: 'viewer-busy', hidden: true }, h('div', { class: 'spinner' }), h('p', { class: 'viewer-busy-text' }, 'Gerando…'));
    this.tools = h('div', { class: 'viewer-tools' },
      h('button', { class: 'chip-btn', type: 'button', title: 'Girar sozinho', 'aria-pressed': 'false', onclick: (e) => this.setAutoRotate(!this.autoRotate, e.currentTarget) }, icon('rotate')),
      h('button', { class: 'chip-btn', type: 'button', title: 'Ver a malha (arame)', 'aria-pressed': 'false', onclick: (e) => this.setWireframe(!this.wire, e.currentTarget) }, icon('grid')),
      h('button', { class: 'chip-btn', type: 'button', title: 'Centralizar', onclick: () => this.fit() }, icon('cube')));
    this.el.append(this.empty, this.busy, this.tools);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el);
    this.needsRender = true;
    this.renderer.setAnimationLoop(() => this.tick());
  }

  mount(parent) {
    parent.append(this.el);
    this.resize();
  }

  setBusy(text) {
    this.busy.hidden = !text;
    if (text) this.busy.querySelector('.viewer-busy-text').textContent = text;
  }

  resize() {
    const w = this.el.clientWidth, hgt = this.el.clientHeight;
    if (!w || !hgt) return;
    this.renderer.setSize(w, hgt, false);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  requestRender() { this.needsRender = true; }

  tick() {
    if (!this.el.isConnected) return;
    const moved = this.controls.update();
    if (moved || this.needsRender || this.autoRotate) {
      this.needsRender = false;
      this.renderer.render(this.scene, this.camera);
    }
  }

  clear() {
    if (this.object) {
      this.scene.remove(this.object);
      disposeObject(this.object);
    }
    this.object = null;
    this.meta = {};
    this.empty.hidden = false;
    this.requestRender();
  }

  /** Mostra um objeto. meta.upAxis: 'z' (relevo/letras, deitado) ou 'y' (modelos em pé). */
  setObject(obj, meta = {}, { keepCamera = false } = {}) {
    if (this.object && this.object !== obj) {
      this.scene.remove(this.object);
      disposeObject(this.object);
    }
    this.object = obj;
    this.meta = meta;
    this.scene.add(obj);
    this.empty.hidden = true;
    if (this.wire) applyWire(obj, true);
    // Mantém a câmera só se o tamanho do modelo quase não mudou.
    const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3()).length();
    const similar = this.fitSize && Math.abs(size - this.fitSize) / this.fitSize < 0.2;
    if (!keepCamera || !similar) this.fit();
    this.requestRender();
  }

  fit() {
    if (!this.object) return;
    const box = new THREE.Box3().setFromObject(this.object);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 1e-6);
    this.fitSize = size.length();
    // Usa o menor ângulo de visão (no celular em pé, o horizontal).
    const vHalf = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * Math.max(0.3, this.camera.aspect));
    const dist = radius / Math.sin(Math.min(vHalf, hHalf)) * 1.08;
    const dir = this.meta.upAxis === 'z' ? new THREE.Vector3(0.18, -0.42, 1) : new THREE.Vector3(0.7, 0.45, 1);
    dir.normalize();
    this.camera.near = dist / 100;
    this.camera.far = dist * 100;
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.camera.up.set(0, 1, 0);
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.controls.minDistance = radius * 0.3;
    this.controls.maxDistance = dist * 6;
    this.controls.update();
    this.requestRender();
  }

  setAutoRotate(on, btn) {
    this.autoRotate = on;
    this.controls.autoRotate = on;
    btn?.setAttribute('aria-pressed', String(on));
    this.requestRender();
  }

  setWireframe(on, btn) {
    this.wire = on;
    if (this.object) applyWire(this.object, on);
    btn?.setAttribute('aria-pressed', String(on));
    this.requestRender();
  }

  /** Miniatura PNG quadrada do modelo atual. */
  async thumbnail(size = 320) {
    const prevW = this.wire;
    if (prevW && this.object) applyWire(this.object, false);
    const { width, height } = this.renderer.domElement;
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    const side = Math.min(width, height);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#16131f';
    ctx.fillRect(0, 0, size, size);
    if (side > 0) ctx.drawImage(src, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    if (prevW && this.object) applyWire(this.object, true);
    return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
  }
}

function applyWire(obj, on) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) { m.wireframe = on; m.needsUpdate = true; }
  });
}

export function disposeObject(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose?.();
    for (const m of [].concat(o.material || [])) {
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose?.();
    }
  });
}

/* ---------------- Construção de objetos ---------------- */

/** Malha a partir do sólido de mesh.js (cima com a foto como textura, laterais neutras). */
export function meshFromSolid(solid, { image = null, color = '#d9d4e8', sideColor = '#8d86a3' } = {}) {
  const geo = new THREE.BufferGeometry();
  const topCount = solid.top.position.length / 3;
  const sideCount = solid.sides.position.length / 3;
  const pos = new Float32Array((topCount + sideCount) * 3);
  pos.set(solid.top.position, 0);
  pos.set(solid.sides.position, topCount * 3);
  const uv = new Float32Array((topCount + sideCount) * 2);
  uv.set(solid.top.uv, 0);
  const index = new Uint32Array(solid.top.index.length + sideCount);
  index.set(solid.top.index, 0);
  for (let i = 0; i < sideCount; i++) index[solid.top.index.length + i] = topCount + i;
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.addGroup(0, solid.top.index.length, 0);
  geo.addGroup(solid.top.index.length, sideCount, 1);
  geo.computeVertexNormals();
  let map = null;
  if (image) {
    map = new THREE.CanvasTexture(image);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }
  const top = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : color, map, roughness: 0.78, metalness: 0.02 });
  const side = new THREE.MeshStandardMaterial({ color: sideColor, roughness: 0.85, metalness: 0.02 });
  const mesh = new THREE.Mesh(geo, [top, side]);
  mesh.name = 'relevo';
  // Centraliza no plano X/Y (o fundo continua em z = 0).
  mesh.position.set(-solid.size.x / 2, -solid.size.y / 2, 0);
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

const fontCache = new Map();
async function loadFont(name) {
  if (!fontCache.has(name)) {
    fontCache.set(name, fetch(new URL(`../vendor/fonts/${name}.typeface.json`, import.meta.url))
      .then((r) => { if (!r.ok) throw new Error('Fonte não encontrada'); return r.json(); })
      .then((json) => new FontLoader().parse(json))
      .catch((err) => { fontCache.delete(name); throw err; }));
  }
  return fontCache.get(name);
}

function roundedRect(w, hgt, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -hgt / 2;
  r = Math.min(r, w / 2, hgt / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + hgt - r);
  s.quadraticCurveTo(x + w, y + hgt, x + w - r, y + hgt);
  s.lineTo(x + r, y + hgt);
  s.quadraticCurveTo(x, y + hgt, x, y + hgt - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * Letras 3D (mm). plate: 'none' | 'placa' | 'chaveiro' (placa com furo para argola).
 */
export async function textObject({ text, font = 'sans', size = 12, depth = 4, bevel = true, plate = 'placa', plateDepth = 2, color = '#ffb347', plateColor = '#5b4b8a' }) {
  const f = await loadFont(font);
  // Remove símbolos que a fonte não tem (eles virariam "?").
  const glyphs = f.data?.glyphs || {};
  const clean = [...String(text || '').replace(/\r/g, '')].filter((ch) => ch === '\n' || ch === ' ' || glyphs[ch]).join('').trim() || 'Faísca';
  const geo = new TextGeometry(clean, {
    font: f, size, depth, curveSegments: 6,
    bevelEnabled: bevel, bevelThickness: Math.min(0.6, depth * 0.15), bevelSize: Math.min(0.4, size * 0.03), bevelSegments: 2,
  });
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const tw = bb.max.x - bb.min.x, th = bb.max.y - bb.min.y;
  geo.translate(-(bb.min.x + tw / 2), -(bb.min.y + th / 2), -bb.min.z);
  const group = new THREE.Group();
  const textMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05 });
  const letters = new THREE.Mesh(geo, textMat);
  letters.name = 'letras';
  group.add(letters);
  if (plate !== 'none') {
    const margin = Math.max(2, size * 0.3);
    const ring = plate === 'chaveiro' ? Math.max(8, size * 0.8) : 0;
    const pw = tw + margin * 2 + ring, ph = th + margin * 2;
    const shape = roundedRect(pw, ph, Math.min(ph / 2, margin * 1.6));
    if (ring) {
      const hole = new THREE.Path();
      const hr = Math.max(2, ring * 0.24);
      hole.absarc(-pw / 2 + ring * 0.55, 0, hr, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    const pg = new THREE.ExtrudeGeometry(shape, { depth: plateDepth, bevelEnabled: false, curveSegments: 16 });
    const plateMesh = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: plateColor, roughness: 0.7 }));
    plateMesh.name = 'placa';
    // A placa fica centrada; as letras ficam no meio da área sem a argola.
    letters.position.set(ring / 2, 0, plateDepth - 0.01);
    group.add(plateMesh);
  }
  return group;
}

/** O modelo tem cor (textura ou cores por vértice)? */
export function hasColors(obj) {
  let found = false;
  obj.traverse((o) => {
    if (found || !o.isMesh) return;
    if (o.geometry?.getAttribute('color')) found = true;
    for (const m of [].concat(o.material || [])) if (m?.map || m?.emissiveMap) found = true;
  });
  return found;
}

/**
 * Pinta o modelo com a foto projetada de frente (cores por vértice).
 * @param {HTMLCanvasElement} photo
 * @param {{front?:string, mirror?:boolean}} o
 */
export function paintWithPhoto(obj, photo, { front = '+z', mirror = false } = {}) {
  const k = Math.min(1, 512 / Math.max(photo.width, photo.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(photo.width * k));
  c.height = Math.max(1, Math.round(photo.height * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(photo, 0, 0, c.width, c.height);
  const img = { rgba: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  obj.updateMatrixWorld(true);
  const meshes = [];
  obj.traverse((o) => { if (o.isMesh && o.geometry?.getAttribute('position')) meshes.push(o); });
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const parts = meshes.map((m) => {
    if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
    const pos = m.geometry.getAttribute('position');
    const nor = m.geometry.getAttribute('normal');
    nm.getNormalMatrix(m.matrixWorld);
    const positions = new Float32Array(pos.count * 3);
    const normals = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      positions.set([v.x, v.y, v.z], i * 3);
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      normals.set([v.x, v.y, v.z], i * 3);
    }
    return { positions, normals };
  });
  const colors = projectColors(parts, img, { front, mirror });
  const col = new THREE.Color();
  meshes.forEach((m, j) => {
    const srgb = colors[j];
    const lin = new Float32Array(srgb.length);
    for (let i = 0; i < srgb.length; i += 3) {
      col.setRGB(srgb[i], srgb[i + 1], srgb[i + 2], THREE.SRGBColorSpace);
      lin[i] = col.r; lin[i + 1] = col.g; lin[i + 2] = col.b;
    }
    m.geometry.setAttribute('color', new THREE.BufferAttribute(lin, 3));
    for (const old of [].concat(m.material || [])) old?.dispose?.();
    m.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
  });
  return obj;
}

/* ---------------- Abrir e exportar arquivos ---------------- */

/** Abre um arquivo 3D. meta.unit 'mm': o GLB foi salvo em metros e volta para mm. */
export async function loadModel(blob, ext, meta = {}) {
  const e = String(ext || '').toLowerCase();
  if (e === 'glb' || e === 'gltf') {
    const data = e === 'glb' ? await blob.arrayBuffer() : await blob.text();
    const gltf = await new GLTFLoader().parseAsync(data, '');
    if (meta.unit === 'mm') gltf.scene.scale.multiplyScalar(1000);
    return gltf.scene;
  }
  if (e === 'stl') {
    const geo = new STLLoader().parse(await blob.arrayBuffer());
    geo.computeVertexNormals();
    const mat = geo.hasColors
      ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })
      : new THREE.MeshStandardMaterial({ color: 0xcfc8e6, roughness: 0.7 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo, mat));
    return g;
  }
  if (e === 'obj') {
    const obj = new OBJLoader().parse(await blob.text());
    obj.traverse((o) => {
      if (!o.isMesh) return;
      const hasColor = !!o.geometry.getAttribute('color');
      o.material = new THREE.MeshStandardMaterial({ color: hasColor ? 0xffffff : 0xcfc8e6, vertexColors: hasColor, roughness: 0.7 });
    });
    return obj;
  }
  throw new Error('Formato não suportado. Use GLB, GLTF, STL ou OBJ.');
}

/** GLB binário. Modelos em milímetros são gravados em metros (padrão glTF). */
export async function exportGLB(obj, meta = {}) {
  const root = new THREE.Group();
  const clone = obj.clone(true);
  if (meta.unit === 'mm') clone.scale.multiplyScalar(0.001);
  root.add(clone);
  const out = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true });
  return new Blob([out], { type: 'model/gltf-binary' });
}

/**
 * STL binário para impressão: Z para cima, apoiado em z = 0 e centralizado.
 * Modelos em mm (relevo, letras, litofania) saem no tamanho real; os demais
 * são escalados para o maior lado = printSize (mm).
 */
export function exportSTL(obj, meta = {}, printSize = 80) {
  const g = new THREE.Group();
  const clone = obj.clone(true);
  clone.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial(); });
  const inner = new THREE.Group();
  inner.add(clone);
  if (meta.upAxis !== 'z') inner.rotation.x = Math.PI / 2;
  g.add(inner);
  g.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(g);
  const size = box.getSize(new THREE.Vector3());
  const maxSide = Math.max(size.x, size.y, size.z) || 1;
  g.scale.setScalar(meta.unit === 'mm' ? 1 : printSize / maxSide);
  g.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(g);
  const c = box.getCenter(new THREE.Vector3());
  g.position.set(-c.x, -c.y, -box.min.z);
  g.updateMatrixWorld(true);
  const data = new STLExporter().parse(g, { binary: true });
  return new Blob([data], { type: 'model/stl' });
}

export function exportOBJ(obj) {
  return new Blob([new OBJExporter().parse(obj)], { type: 'model/obj' });
}

/** Medidas (mm) do objeto como seria impresso. */
export function measure(obj, meta = {}, printSize = 80) {
  const box = new THREE.Box3().setFromObject(obj);
  const s = box.getSize(new THREE.Vector3());
  const dims = meta.upAxis === 'z' ? [s.x, s.y, s.z] : [s.x, s.z, s.y];
  const k = meta.unit === 'mm' ? 1 : printSize / (Math.max(...dims) || 1);
  return dims.map((d) => d * k);
}
