// Shared helpers for track building: RNG, noise, canvas textures, geometry helpers.
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, y, oct = 4, seed = 0) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * valueNoise(x * f, y * f, seed + i * 17);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return s / norm;
}

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- canvas textures ----------
let _aniso = 4;
export function setAnisotropy(renderer) {
  try { _aniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4); } catch (e) { _aniso = 4; }
}

export function canvasTexture(w, h, draw, { repeat = true, srgb = true, mips = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.anisotropy = _aniso;
  if (!mips) { tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; }
  tex.needsUpdate = true;
  return tex;
}

// Per-pixel noise speckle over the whole canvas (fast via ImageData)
export function speckle(ctx, w, h, amount, seed = 1, mono = true) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const rnd = mulberry32(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    if (mono) { d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    else { d[i] += n; d[i + 1] += (rnd() - 0.5) * amount; d[i + 2] += (rnd() - 0.5) * amount; }
  }
  ctx.putImageData(img, 0, 0);
}

// Low-frequency blotches (tileable by wrapping draws)
export function blotches(ctx, w, h, count, colors, rMin, rMax, alpha, seed = 2) {
  const rnd = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h, r = rMin + rnd() * (rMax - rMin);
    const col = colors[Math.floor(rnd() * colors.length)];
    ctx.globalAlpha = alpha * (0.5 + rnd() * 0.5);
    ctx.fillStyle = col;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const gx = x + ox, gy = y + oy;
      if (gx + r < 0 || gx - r > w || gy + r < 0 || gy - r > h) continue;
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(gx, gy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ---------- geometry helpers ----------
export function colorize(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// colour by a function of vertex position (x,y,z) -> THREE.Color
export function colorizeFn(geo, fn) {
  const p = geo.attributes.position;
  const arr = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(p.getX(i), p.getY(i), p.getZ(i), c, i);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// strip to position/normal/color(/uv) so geometries can be merged
export function clean(geo, keepUV = false) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) {
    if (k === 'position' || k === 'normal' || k === 'color') continue;
    if (k === 'uv' && keepUV) continue;
    g.deleteAttribute(k);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

export function xform(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(m);
  return geo;
}

// Build an indexed ribbon geometry from rows of vertices.
// rows: array of arrays of {p:Vector3, u, v, c?:Color}; consecutive rows are joined.
export function ribbonFromRows(rows, withColor = false) {
  const cols = rows[0].length;
  const pos = new Float32Array(rows.length * cols * 3);
  const uv = new Float32Array(rows.length * cols * 2);
  const col = withColor ? new Float32Array(rows.length * cols * 3) : null;
  let k = 0, q = 0;
  for (const row of rows) {
    for (const v of row) {
      pos[k] = v.p.x; pos[k + 1] = v.p.y; pos[k + 2] = v.p.z;
      if (col) { col[k] = v.c.r; col[k + 1] = v.c.g; col[k + 2] = v.c.b; }
      k += 3;
      uv[q++] = v.u; uv[q++] = v.v;
    }
  }
  const idx = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Minimal mergeGeometries (no dependency on three/addons): all geometries must share the same attribute set.
// Index is kept if every input is indexed, otherwise non-indexed output.
export function mergeGeometries(geos) {
  if (!geos.length) return new THREE.BufferGeometry();
  const allIndexed = geos.every((g) => g.index);
  const src = allIndexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const names = Object.keys(src[0].attributes);
  const out = new THREE.BufferGeometry();
  let vCount = 0;
  for (const g of src) vCount += g.attributes.position.count;
  for (const n of names) {
    const a0 = src[0].attributes[n];
    const isz = a0.itemSize;
    const arr = new Float32Array(vCount * isz);
    let off = 0;
    for (const g of src) {
      const a = g.attributes[n];
      if (!a) throw new Error('mergeGeometries: missing attribute ' + n);
      if (a.isInterleavedBufferAttribute) { for (let i = 0; i < a.count; i++) for (let c = 0; c < isz; c++) arr[off + i * isz + c] = a.getComponent(i, c); }
      else arr.set(a.array, off);
      off += a.count * isz;
    }
    out.setAttribute(n, new THREE.BufferAttribute(arr, isz, a0.normalized));
  }
  if (allIndexed) {
    let iCount = 0;
    for (const g of src) iCount += g.index.count;
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    let io = 0, vo = 0;
    for (const g of src) {
      const ia = g.index.array;
      for (let i = 0; i < ia.length; i++) idx[io + i] = ia[i] + vo;
      io += ia.length; vo += g.attributes.position.count;
    }
    out.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (src !== geos) src.forEach((g, i) => { if (g !== geos[i]) g.dispose(); });
  return out;
}
