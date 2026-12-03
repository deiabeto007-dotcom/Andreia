// Turbo Kart — characters & kart models (Agent CHAR)
// Exports: preloadCharacterTextures(chars) (also loads assets/kart.glb), createKartWithDriver(character, opts {number?, pattern?,
//          castShadow?, blobShadow?, procedural?}), createShowroom(scene), createShowroomTurntable(opts) (menu ring used by main.js),
//          KART_STYLES, loadKartModel(), kartModelInfo, createStandingDriver(character, opts {scale?, castShadow?}) (podium driver).
// Karts: realistic GLB kart (shared geometry/texture, per-racer shader recolour + number decals + LED colour); the old
// procedural high-tech kart is kept as a fallback if the GLB fails to load. Drivers: realistic adult proportions.
// KartModel per ARCH.md plus: update(dt) — MUST be called once per frame (driver head bobble, arms on the
// steering wheel, emotes, exhaust flicker, star-mode rainbow cycling).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';

// ---------------------------------------------------------------------------
// Face calibration (measured from the user's photos).
// The supplied face crops (512×576) were resized from the portraits with a non-uniform
// scale, so they are horizontally stretched. `aspect` is the TRUE width/height of the crop
// region (template-matched against portrait*.jpg) so faces are rendered un-stretched.
// eyeV / chinV / hairV are normalised image rows (0 = top). Lens* only for glasses.
// Cartoon hand: palm + 4 slightly curled fingers + thumb. Local +Y = direction the fingers point.
let _handGeo = null;
function getHandGeo() {
  if (_handGeo) return _handGeo;
  const parts = [];
  const palm = new THREE.SphereGeometry(0.058, 10, 7); palm.scale(1, 0.95, 0.62); parts.push(palm);
  for (let f = 0; f < 4; f++) {
    const len = [0.042, 0.05, 0.048, 0.038][f];
    const g = new THREE.CapsuleGeometry(0.0155, len, 2, 6);
    const x = -0.036 + f * 0.024;
    g.translate(0, len / 2 + 0.012, 0);
    g.rotateX(0.55);                    // curl the fingers forward (gripping)
    g.rotateZ(-x * 1.6);                // slight fan
    g.translate(x, 0.04, 0.004);
    parts.push(g);
  }
  const th = new THREE.CapsuleGeometry(0.017, 0.036, 2, 6);
  th.translate(0, 0.03, 0); th.rotateZ(1.0); th.rotateX(0.35); th.translate(-0.048, -0.004, 0.012);
  parts.push(th);
  for (const g of parts) { g.deleteAttribute('uv'); }
  _handGeo = mergeGeometries(parts, false);
  _sharedGeos.set('hand', _handGeo);
  return _handGeo;
}

const FACE_CALIB = {
  p1: { aspect: 0.747, eyeV: 0.44, chinV: 0.95, hairV: 0.13, cx: 0.5, lensL: [0.25, 0.46, 0.20, 0.105], lensR: [0.775, 0.46, 0.19, 0.105] },
  p2: { aspect: 0.760, eyeV: 0.45, chinV: 0.97, hairV: 0.09, cx: 0.53 },
  p3: { aspect: 0.680, eyeV: 0.47, chinV: 0.95, hairV: 0.162, cx: 0.5 },  // new photo (ref/roberto_new.jpg)
  p4: { aspect: 0.864, eyeV: 0.37, chinV: 0.89, hairV: 0.07, cx: 0.5 },
  p5: { aspect: 0.663, eyeV: 0.42, chinV: 0.89, hairV: 0.12, cx: 0.5 },
};
const DEFAULT_CALIB = { aspect: 0.8, eyeV: 0.44, chinV: 0.94, hairV: 0.12, cx: 0.5 };

// Head metrics. Face / hair / helmet are modelled at HEAD_R and the head group is scaled by HEAD_SCALE × headK
// (seated: SEAT_*.headK ≈ 0.35 → head ≈ 0.24 wide, 0.26 chin→crown = 1/7.5 of a 1.98 stature).
const HEAD_R = 0.37;
const HEAD_SCALE = new THREE.Vector3(0.92, 1.07, 0.98);
const EYE_Y = 0.02;          // final eye height (× R) relative to head centre
const EYE_CHIN = 0.98;       // final eye→chin distance (× R)

// ---------------------------------------------------------------------------
// small utils
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function M(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function colorCss(hex) { return '#' + new THREE.Color(hex).getHexString(); }
function shade(hex, f) { const c = new THREE.Color(hex); if (f > 0) c.lerp(new THREE.Color(1, 1, 1), f); else c.multiplyScalar(1 + f); return c; }

// normalise geometry for merging: position + normal only, non-indexed
function prep(g, keepUV = false) {
  let out = g.index ? g.toNonIndexed() : g;
  if (!out.attributes.normal) out.computeVertexNormals();
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && !(keepUV && k === 'uv')) out.deleteAttribute(k);
  return out;
}

// Rounded box with proper radius distribution. deform(v) optionally edits vertices.
function rbox(w, h, d, r, deform = null, seg = 0) {
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  if (!seg) seg = r >= 0.06 ? 2 : 1;
  const n = seg * 2 + 1;
  const g = new THREE.BoxGeometry(2, 2, 2, n, n, n);
  const p = g.attributes.position;
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const remap = (c, half) => {
    const k = Math.round((c + 1) / 2 * n);
    if (k <= seg) return -half + r * (k / seg);
    return half - r * ((n - k) / seg);
  };
  const v = new THREE.Vector3(), inner = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(remap(p.getX(i), hx), remap(p.getY(i), hy), remap(p.getZ(i), hz));
    inner.set(clamp(v.x, -hx + r, hx - r), clamp(v.y, -hy + r, hy - r), clamp(v.z, -hz + r, hz - r));
    nn.subVectors(v, inner);
    if (nn.lengthSq() > 1e-12) nn.normalize().multiplyScalar(r);
    v.copy(inner).add(nn);
    if (deform) deform(v, w, h, d);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return m;
}
// taper helper: narrows x (and optionally lowers top) towards +z or -z
function taperFn({ front = 1, back = 1, topDropFront = 0, topDropBack = 0, liftFront = 0 }) {
  return (v, w, h, d) => {
    const t = v.z / (d / 2); // -1..1
    const s = t > 0 ? 1 + (front - 1) * t * t : 1 + (back - 1) * t * t;
    v.x *= s;
    if (v.y > 0) v.y -= (t > 0 ? topDropFront * t * t : topDropBack * t * t) * (v.y / (h / 2));
    if (t > 0) v.y += liftFront * t * t * (v.y < 0 ? -v.y / (h / 2) : 0);
  };
}

class Parts {
  constructor() { this.lists = new Map(); }
  add(key, geom, matrix, uvMode = null) {
    const g = prep(geom.clone());
    if (matrix) g.applyMatrix4(matrix);
    if (uvMode) atlasUV(g, uvMode);
    if (!this.lists.has(key)) this.lists.set(key, []);
    this.lists.get(key).push(g);
    return g;
  }
  build(key) { const l = this.lists.get(key); if (!l || !l.length) return null; const g = mergeGeometries(l, false); l.forEach(x => x.dispose()); return g; }
}

// ---------------------------------------------------------------------------
// Shared resources
let _envTex = null;
function envTexture() {
  if (_envTex) return _envTex;
  const c = mkCanvas(512, 256), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#f4f9ff'); g.addColorStop(0.35, '#b9d6f2'); g.addColorStop(0.5, '#dfe9f2');
  g.addColorStop(0.52, '#7c8794'); g.addColorStop(1, '#3a3d44');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  // soft boxes / sun
  x.fillStyle = 'rgba(255,255,255,0.95)'; x.fillRect(150, 20, 90, 34); x.fillRect(330, 40, 60, 26);
  const sg = x.createRadialGradient(300, 60, 2, 300, 60, 40); sg.addColorStop(0, 'rgba(255,250,235,1)'); sg.addColorStop(1, 'rgba(255,250,235,0)');
  x.fillStyle = sg; x.fillRect(250, 10, 100, 100);
  x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(0, 118, 512, 6);
  _envTex = new THREE.CanvasTexture(c);
  _envTex.mapping = THREE.EquirectangularReflectionMapping;
  _envTex.colorSpace = THREE.SRGBColorSpace;
  return _envTex;
}
const _mats = new Map();
function mat(key, factory) { if (!_mats.has(key)) _mats.set(key, factory()); return _mats.get(key); }
function paintMat(hex) {
  return mat('paint' + hex, () => new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06, envMap: envTexture(), envMapIntensity: 0.55 }));
}
function trimMat() { return mat('trim', () => new THREE.MeshStandardMaterial({ color: 0x24252c, roughness: 0.55, metalness: 0.2, envMap: envTexture(), envMapIntensity: 0.3 })); }
function chromeMat() { return mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xe8ebf0, roughness: 0.16, metalness: 1.0, envMap: envTexture(), envMapIntensity: 1.25, side: THREE.DoubleSide })); }
function tyreMat() { return mat('tyre', () => new THREE.MeshStandardMaterial({ color: 0x1d1d21, roughness: 0.82, metalness: 0.0 })); }
function rimMat(hex) { return mat('rim' + hex, () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.25, metalness: 0.85, envMap: envTexture(), envMapIntensity: 1.0 })); }
function lightMat() { return mat('tail', () => new THREE.MeshStandardMaterial({ color: 0xff5a2a, emissive: 0xff3311, emissiveIntensity: 1.6, roughness: 0.3 })); }
// small self-lift so faces stay readable when the head is in shadow (applied equally to face & skin)
const FACE_LIFT = 0.16;
function skinMat(color) { return new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.0, emissive: new THREE.Color(color).multiplyScalar(FACE_LIFT) }); }
function goldMat() { return mat('gold', () => new THREE.MeshStandardMaterial({ color: 0xffc94d, roughness: 0.2, metalness: 1.0, envMap: envTexture(), envMapIntensity: 1.4 })); }
function glassesMat() { return mat('glasses', () => new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.25, metalness: 0.3, envMap: envTexture(), envMapIntensity: 0.6 })); }

let _blobTex = null;
function blobTexture() {
  if (_blobTex) return _blobTex;
  const c = mkCanvas(128, 128), x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.55, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  _blobTex = new THREE.CanvasTexture(c);
  return _blobTex;
}

// hair streak textures (vertical streaks; with sphere / cylinder UVs → meridian strands)
const _hairTex = new Map();
function hairTexture(kind, baseHex) {
  const key = kind + baseHex;
  if (_hairTex.has(key)) return _hairTex.get(key);
  const W = 256, H = 256, c = mkCanvas(W, H), x = c.getContext('2d');
  const rnd = rng(hashStr(key));
  const base = new THREE.Color(baseHex);
  x.fillStyle = colorCss(baseHex); x.fillRect(0, 0, W, H);
  const n = kind === 'silver' || kind === 'blonde' ? 420 : kind === 'saltpepper' ? 520 : kind === 'crop' ? 0 : 260;
  for (let i = 0; i < n; i++) {
    const px = rnd() * W, wdt = 0.6 + rnd() * 2.2;
    let col;
    if (kind === 'silver') { const r = rnd(); col = r < 0.45 ? 'rgba(235,235,232,0.55)' : r < 0.75 ? 'rgba(120,118,115,0.5)' : 'rgba(60,55,52,0.45)'; }
    else if (kind === 'blonde') { const r = rnd(); col = r < 0.45 ? 'rgba(245,225,170,0.45)' : r < 0.8 ? 'rgba(200,165,100,0.4)' : 'rgba(140,105,60,0.3)'; }
    else if (kind === 'saltpepper') { const r = rnd(); col = r < 0.45 ? 'rgba(225,225,225,0.55)' : r < 0.8 ? 'rgba(30,30,30,0.55)' : 'rgba(150,150,150,0.5)'; }
    else { const r = rnd(); col = r < 0.5 ? `rgba(${Math.floor(base.r * 255 + 50)},${Math.floor(base.g * 255 + 45)},${Math.floor(base.b * 255 + 40)},0.35)` : 'rgba(0,0,0,0.35)'; }
    x.strokeStyle = col; x.lineWidth = wdt; x.beginPath();
    x.moveTo(px, 0); x.bezierCurveTo(px + (rnd() - 0.5) * 14, H * 0.33, px + (rnd() - 0.5) * 14, H * 0.66, px + (rnd() - 0.5) * 10, H); x.stroke();
  }
  if (kind === 'crop') { // short stubble-like texture: fine speckle instead of long strands
    for (let i = 0; i < 2600; i++) { const r = rnd(); x.fillStyle = r < 0.5 ? 'rgba(70,58,50,0.55)' : r < 0.8 ? 'rgba(0,0,0,0.5)' : 'rgba(110,95,85,0.4)'; x.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 2 + rnd() * 4); }
  }
  if (kind === 'silver') { // darker roots at the very top
    const g = x.createLinearGradient(0, 0, 0, H * 0.25); g.addColorStop(0, 'rgba(45,40,38,0.85)'); g.addColorStop(1, 'rgba(45,40,38,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H * 0.25);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  _hairTex.set(key, t);
  return t;
}

// ---------------------------------------------------------------------------
// Face textures
const _faces = new Map(); // id -> {texture, canvas, skin: Color, img, promise, ready}
function loadImage(url) {
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('img ' + url)); im.src = url; });
}
function getFace(character) {
  if (_faces.has(character.id)) return _faces.get(character.id);
  const canvas = mkCanvas(512, 576);
  const cx = canvas.getContext('2d');
  cx.fillStyle = colorCss(character.skinColor || 0xd0a080); cx.fillRect(0, 0, 512, 576);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  const skin = new THREE.Color(character.skinColor || 0xd0a080);
  const entry = { canvas, texture, skin, img: null, ready: false, listeners: [] };
  entry.promise = loadImage(character.faceUrl).then((img) => {
    entry.img = img;
    processFace(entry, img, FACE_CALIB[character.id] || DEFAULT_CALIB);
    entry.ready = true;
    texture.needsUpdate = true;
    entry.listeners.forEach(f => f(entry));
    return entry;
  }).catch((e) => { console.warn('[characters] face load failed', character.faceUrl, e.message); return entry; });
  _faces.set(character.id, entry);
  return entry;
}
function processFace(entry, img, cal) {
  const W = 512, H = 576, ctx = entry.canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  const id = ctx.getImageData(0, 0, W, H), d = id.data;
  // sample skin on both cheeks (below eyes, outside the nose/mouth)
  let r = 0, g = 0, b = 0, n = 0;
  const sampleBox = (u0, u1, v0, v1) => {
    for (let y = Math.floor(v0 * H); y < v1 * H; y += 2) for (let x = Math.floor(u0 * W); x < u1 * W; x += 2) {
      const i = (y * W + x) * 4; const s = d[i] + d[i + 1] + d[i + 2];
      if (s < 150 || s > 700) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
  };
  const ev = cal.eyeV, cv = cal.chinV;
  sampleBox(0.12, 0.24, ev + (cv - ev) * 0.3, ev + (cv - ev) * 0.5);
  sampleBox(0.76, 0.88, ev + (cv - ev) * 0.3, ev + (cv - ev) * 0.5);
  sampleBox(0.38, 0.62, cal.hairV + 0.06, cal.hairV + 0.14); // forehead
  // + the skin right where the photo fades out (cheek/jaw edge), weighted ×2, so the seam vanishes
  {
    const cu0 = cal.cx ?? 0.5, top0 = Math.max(0, cal.hairV - 0.14), bot0 = Math.min(1, cal.chinV + 0.05);
    const mid0 = (top0 + bot0) / 2, half0 = (bot0 - top0) / 2;
    for (let y = Math.floor(cal.eyeV * H); y < (cal.chinV - 0.08) * H; y += 3) for (let x = 0; x < W; x += 3) {
      const nx = Math.abs((x / W - cu0) / 0.47), ny = Math.abs((y / H - mid0) / half0);
      const dd = Math.pow(nx ** 3 + ny ** 3, 1 / 3);
      if (dd < 0.6 || dd > 0.8) continue;
      const i = (y * W + x) * 4, mn = Math.min(d[i], d[i + 1], d[i + 2]), mx = Math.max(d[i], d[i + 1], d[i + 2]);
      if (mx < 70 || (mn > 200 && mx - mn < 30) || d[i] < d[i + 2]) continue; // dark / white bg / non-skin
      r += d[i] * 2; g += d[i + 1] * 2; b += d[i + 2] * 2; n += 2;
    }
  }
  if (n > 0) { r /= n; g /= n; b /= n; } else { const c = entry.skin; r = c.r * 255; g = c.g * 255; b = c.b * 255; }
  entry.skin.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
  // hair colour (top centre of the crop) — the top edge fades into this instead of skin
  let hr = 0, hg = 0, hb = 0, hn = 0;
  for (let y = 2; y < Math.max(6, cal.hairV * 0.5 * H); y += 2) for (let x = Math.floor(0.3 * W); x < 0.7 * W; x += 2) { const i = (y * W + x) * 4; hr += d[i]; hg += d[i + 1]; hb += d[i + 2]; hn++; }
  hr /= hn; hg /= hn; hb /= hn;
  entry.hairRGB = [hr, hg, hb];
  // super-elliptical feather → blend RGB into skin/hair (opaque texture: no sorting / fringe problems)
  const cu = cal.cx ?? 0.5;
  const top = Math.max(0, cal.hairV - 0.14), bot = Math.min(1, cal.chinV + 0.05);
  const mid = (top + bot) / 2, half = (bot - top) / 2;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    const ny = Math.abs((v - mid) / half);
    const toHair = 1 - smooth(cal.hairV - 0.07, cal.hairV + 0.01, v);
    const tr = r + (hr - r) * toHair, tg = g + (hg - g) * toHair, tb = b + (hb - b) * toHair;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const nx = Math.abs((x / W - cu) / 0.47);
      const dd = Math.pow(Math.pow(nx, 3) + Math.pow(ny, 3), 1 / 3);
      let a = 1 - smooth(0.62, 1.0, dd);
      // remove white photo background near edges
      const mn = Math.min(d[i], d[i + 1], d[i + 2]), mx = Math.max(d[i], d[i + 1], d[i + 2]);
      if (dd > 0.5) { const wht = smooth(200, 236, mn) * (1 - smooth(18, 40, mx - mn)); a *= 1 - wht * smooth(0.5, 0.66, dd); }
      if (x < 3 || y < 3 || x > W - 4 || y > H - 4) a = 0;
      d[i] = d[i] * a + tr * (1 - a); d[i + 1] = d[i + 1] * a + tg * (1 - a); d[i + 2] = d[i + 2] * a + tb * (1 - a); d[i + 3] = 255;
    }
  }
  ctx.putImageData(id, 0, 0);
}

export function preloadCharacterTextures(characters) {
  const list = (characters || []).filter(c => c && c.faceUrl).map(c => getFace(c).promise);
  list.push(loadKartModel());
  return Promise.all(list).then(() => undefined);
}

// ---------------------------------------------------------------------------
// Portraits (HUD bubbles)
function drawBotPortrait(canvas, ch) {
  const x = canvas.getContext('2d'), S = canvas.width;
  x.clearRect(0, 0, S, S);
  const bg = x.createRadialGradient(S / 2, S * 0.4, 10, S / 2, S / 2, S / 2);
  bg.addColorStop(0, colorCss(shade(ch.kartColor, 0.35).getHex())); bg.addColorStop(1, colorCss(shade(ch.kartColor, -0.35).getHex()));
  x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 6, 0, Math.PI * 2); x.clip();
  x.fillStyle = bg; x.fillRect(0, 0, S, S);
  // shoulders
  x.fillStyle = colorCss(ch.shirtColor || 0x333333); x.beginPath(); x.ellipse(S / 2, S * 1.02, S * 0.42, S * 0.3, 0, 0, Math.PI * 2); x.fill();
  // helmet
  const hg = x.createRadialGradient(S * 0.4, S * 0.32, 8, S / 2, S * 0.48, S * 0.36);
  hg.addColorStop(0, colorCss(shade(ch.helmetColor, 0.5).getHex())); hg.addColorStop(0.5, colorCss(ch.helmetColor)); hg.addColorStop(1, colorCss(shade(ch.helmetColor, -0.45).getHex()));
  x.fillStyle = hg; x.beginPath(); x.arc(S / 2, S * 0.48, S * 0.33, 0, Math.PI * 2); x.fill();
  // stripe
  x.fillStyle = colorCss(ch.kartAccent || 0xffffff); x.fillRect(S / 2 - S * 0.035, S * 0.15, S * 0.07, S * 0.2);
  // visor
  const vg = x.createLinearGradient(0, S * 0.42, 0, S * 0.62); vg.addColorStop(0, '#2b3e66'); vg.addColorStop(0.5, '#0c1322'); vg.addColorStop(1, '#1d2b4a');
  x.fillStyle = vg; x.beginPath(); x.roundRect(S * 0.24, S * 0.42, S * 0.52, S * 0.19, S * 0.09); x.fill();
  x.fillStyle = 'rgba(255,255,255,0.55)'; x.beginPath(); x.roundRect(S * 0.3, S * 0.45, S * 0.16, S * 0.035, S * 0.02); x.fill();
  x.restore();
  ringBorder(x, S, ch.kartColor);
}
function ringBorder(x, S, hex) {
  x.lineWidth = 10; x.strokeStyle = '#ffffff'; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 7, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 4; x.strokeStyle = colorCss(hex); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 2.5, 0, Math.PI * 2); x.stroke();
}
function drawHumanPortrait(canvas, ch, img) {
  const x = canvas.getContext('2d'), S = canvas.width;
  x.clearRect(0, 0, S, S);
  x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 6, 0, Math.PI * 2); x.clip();
  x.fillStyle = colorCss(shade(ch.kartColor, 0.2).getHex()); x.fillRect(0, 0, S, S);
  if (img) {
    const cal = FACE_CALIB[ch.id] || DEFAULT_CALIB;
    // draw the face crop at its TRUE aspect, centred between hairline and chin
    const faceH = S * 1.18, faceW = faceH * cal.aspect * (576 / 576);
    const cy = (cal.hairV + cal.chinV) / 2;
    const ox = S / 2 - (cal.cx ?? 0.5) * faceW, oy = S * 0.52 - cy * faceH;
    x.drawImage(img, ox, oy, faceW, faceH);
    // soften sides into the backdrop
    const g = x.createRadialGradient(S / 2, S / 2, S * 0.36, S / 2, S / 2, S * 0.52);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  x.restore();
  ringBorder(x, S, ch.kartColor);
}

// ---------------------------------------------------------------------------
// KART — one futuristic high-tech kart shared by every racer (ref/kart_ref.jpg): angular carbon nose with a
// pointed spine and side blades, LED chevron "eyes", glowing splitter lip / side-skirt underglow, side pods
// with race-number plates, wide slicks with LED sidewall rings, black multi-spoke rims + brake calipers,
// coil-over shocks, coolant hoses, exposed rear engine with a glowing turbine fan, twin exhausts, a big rear
// wing on struts and a deep bucket seat with harness. ALL geometry is built once and shared (_sharedGeos);
// a kart only owns its livery atlas texture (colours, pattern, numbers) and a couple of small materials.
export const KART_STYLES = ['hightech'];
const KT = {
  wheelF: { r: 0.27, w: 0.22, x: 0.645, z: 0.76 },
  wheelR: { r: 0.32, w: 0.32, x: 0.625, z: -0.70 },
  seatZ: -0.14, driverY: 0.0,
  wing: { y: 0.94, z: -1.02, span: 1.44 },
  turbine: { y: 0.42, z: -1.02, r: 0.13 },
  exhaust: { x: 0.24, y: 0.31, z: -1.13, r: 0.045 },
};
// nose loft: [z, half-width, bottom y, height]
const NOSE = [[0.28, 0.34, 0.10, 0.36], [0.50, 0.34, 0.10, 0.33], [0.75, 0.29, 0.09, 0.26], [0.98, 0.20, 0.08, 0.17], [1.16, 0.06, 0.075, 0.07]];
// nose cross-section half profile (u = |x| / w, t = (y - yb) / h), from the bottom edge up to the spine
const NOSE_PROF = [[1, 0], [1.08, 0.15], [0.78, 0.55], [0.32, 0.86], [0, 1]];
// side pods: [z, outer x, top y]
const PODS = [[-0.34, 0.50, 0.34], [-0.24, 0.58, 0.44], [0.16, 0.58, 0.42], [0.40, 0.48, 0.30]];

// Livery atlas (canvas, laid out in a 1024 px reference space). Each region is an axis-aligned projection of
// two world axes (P, Q) → canvas px: cx = ax·P + bx, cy = ay·Q + by. Body parts get UVs from the region that
// matches their face normal, and the livery painter draws directly in world units with the same transforms.
const ATLAS = 1024;
const AREG = {
  top: { rect: [0, 0, 512, 540], P: 'x', Q: 'z', ax: -328.2, bx: 0.78 * 328.2, ay: -328.2, by: 1.22 * 328.2, p0: -0.78, p1: 0.78, q0: -0.42, q1: 1.22 },
  sideL: { rect: [512, 0, 512, 170], P: 'z', Q: 'y', ax: 312.2, bx: 512 + 0.42 * 312.2, ay: -312.2, by: 0.54 * 312.2, p0: -0.42, p1: 1.22, q0: 0, q1: 0.54 },
  sideR: { rect: [512, 180, 512, 170], P: 'z', Q: 'y', ax: 312.2, bx: 512 + 0.42 * 312.2, ay: -312.2, by: 180 + 0.54 * 312.2, p0: -0.42, p1: 1.22, q0: 0, q1: 0.54 },
  wing: { rect: [512, 360, 512, 128], P: 'x', Q: 'z', ax: 320, bx: 512 + 0.8 * 320, ay: -320, by: 360 - 0.82 * 320, p0: -0.8, p1: 0.8, q0: -1.22, q1: -0.82 },
  endL: { rect: [512, 500, 246, 364], P: 'z', Q: 'y', ax: 560, bx: 512 + 1.22 * 560, ay: -560, by: 500 + 1.22 * 560, p0: -1.22, p1: -0.78, q0: 0.57, q1: 1.22 },
  rear: { rect: [0, 560, 420, 455], P: 'x', Q: 'y', ax: 700, bx: 0.3 * 700, ay: -700, by: 560 + 1.1 * 700, p0: -0.3, p1: 0.3, q0: 0.45, q1: 1.1 },
  endR: { rect: [770, 500, 246, 364], P: 'z', Q: 'y', ax: 560, bx: 770 + 1.22 * 560, ay: -560, by: 500 + 1.22 * 560, p0: -1.22, p1: -0.78, q0: 0.57, q1: 1.22 },
};

function noseParams(z) {
  const N = NOSE;
  if (z <= N[0][0]) return { w: N[0][1], yb: N[0][2], h: N[0][3] };
  for (let i = 1; i < N.length; i++) if (z <= N[i][0]) {
    const t = (z - N[i - 1][0]) / (N[i][0] - N[i - 1][0]);
    return { w: N[i - 1][1] + (N[i][1] - N[i - 1][1]) * t, yb: N[i - 1][2] + (N[i][2] - N[i - 1][2]) * t, h: N[i - 1][3] + (N[i][3] - N[i - 1][3]) * t };
  }
  const l = N[N.length - 1]; return { w: l[1], yb: l[2], h: l[3] };
}
function noseY(x, z) { // nose upper surface height
  const { w, yb, h } = noseParams(z);
  const u = Math.min(Math.abs(x) / w, 1.08);
  const pr = [...NOSE_PROF].reverse(); // spine → bottom
  for (let i = 1; i < pr.length; i++) if (u <= pr[i][0]) { const t = (u - pr[i - 1][0]) / (pr[i][0] - pr[i - 1][0]); return yb + h * (pr[i - 1][1] + (pr[i][1] - pr[i - 1][1]) * t); }
  return yb;
}
function noseSection(w, yb, h) { // CCW seen from +Z
  const R = NOSE_PROF.map(([u, t]) => [u * w, yb + t * h]);
  return [[-w, yb], R[0], R[1], R[2], R[3], R[4], [-R[3][0], R[3][1]], [-R[2][0], R[2][1]], [-R[1][0], R[1][1]]];
}
function podSection(xo, yt) { return [[0.33, 0.09], [xo - 0.04, 0.09], [xo, 0.14], [xo, yt - 0.12], [xo - 0.07, yt - 0.04], [0.33, yt]]; }

// Faceted loft between cross-sections (same point count, CCW seen from +Z, z increasing). Flat normals.
function loft(sections, capStart = true, capEnd = true) {
  const pos = [], n = sections[0].pts.length;
  const P = (s, i) => [s.pts[i][0], s.pts[i][1], s.z];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let k = 0; k < sections.length - 1; k++) {
    const A = sections[k], B = sections[k + 1];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; const a = P(A, i), b = P(A, j), c = P(B, j), d = P(B, i); tri(a, b, c); tri(a, c, d); }
  }
  const cap = (S, flip) => {
    let cx = 0, cy = 0; for (const p of S.pts) { cx += p[0]; cy += p[1]; }
    const c = [cx / n, cy / n, S.z];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (flip) tri(c, P(S, j), P(S, i)); else tri(c, P(S, i), P(S, j)); }
  };
  if (capStart) cap(sections[0], true);
  if (capEnd) cap(sections[sections.length - 1], false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
// box spanning a → b (w across, h "up")
function beam(a, b, w, h) {
  const len = a.distanceTo(b), g = new THREE.BoxGeometry(w, h, len);
  const up = Math.abs(b.y - a.y) > 0.9 * len ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4().lookAt(a, b, up); m.setPosition(a.clone().add(b).multiplyScalar(0.5));
  g.applyMatrix4(m); return g;
}
function cyl(a, b, r, seg = 10, open = false) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r, r, len, seg, 1, open);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g;
}
function coil(a, b, r, turns, wire) {
  const dir = b.clone().sub(a), len = dir.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  const pts = []; const N = turns * 7;
  for (let i = 0; i <= N; i++) { const t = i / N, ang = t * turns * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, t * len).applyQuaternion(q).add(a)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, wire, 4, false);
}
function extrudeXZ(pts, y0, depth) { // top-view polygon (x, z) → plate from y0 to y0+depth
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, y0 + depth, 0); return g;
}
function extrudeZY(pts, xc, depth) { // side-view polygon (z, y) → plate centred on x = xc
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(xc + depth / 2, 0, 0); return g;
}

function regionUV(R, x, y, z, out, i) {
  const P = R.P === 'x' ? x : R.P === 'y' ? y : z, Q = R.Q === 'x' ? x : R.Q === 'y' ? y : z;
  const p = clamp(P, R.p0, R.p1), q = clamp(Q, R.q0, R.q1);
  out[i] = (R.ax * p + R.bx) / 1024; out[i + 1] = 1 - (R.ay * q + R.by) / 1024;
}
const _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tc = new THREE.Vector3(), _tn = new THREE.Vector3();
function atlasUV(g, mode) { // per-triangle projection into the livery atlas (geometry must be non-indexed)
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let t = 0; t < p.count; t += 3) {
    _ta.fromBufferAttribute(p, t); _tb.fromBufferAttribute(p, t + 1); _tc.fromBufferAttribute(p, t + 2);
    _tn.subVectors(_tb, _ta).cross(_tc.sub(_ta)).normalize();
    const side = Math.abs(_tn.x) > 0.7;
    const R = mode === 'rear' ? (Math.abs(_tn.z) > 0.6 ? AREG.rear : AREG.top) : mode === 'wing' ? (side ? (_tn.x > 0 ? AREG.endL : AREG.endR) : AREG.wing) : (side ? (_tn.x > 0 ? AREG.sideL : AREG.sideR) : AREG.top);
    for (let k = 0; k < 3; k++) regionUV(R, p.getX(t + k), p.getY(t + k), p.getZ(t + k), uv, (t + k) * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function boxUV(g, s) { // tri-planar-ish box projection for the carbon weave
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let t = 0; t < p.count; t += 3) {
    _ta.fromBufferAttribute(p, t); _tb.fromBufferAttribute(p, t + 1); _tc.fromBufferAttribute(p, t + 2);
    _tn.subVectors(_tb, _ta).cross(_tc.sub(_ta)); const ax = Math.abs(_tn.x), ay = Math.abs(_tn.y), az = Math.abs(_tn.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(t + k), y = p.getY(t + k), z = p.getZ(t + k), i = (t + k) * 2;
      if (ax >= ay && ax >= az) { uv[i] = z * s; uv[i + 1] = y * s; } else if (ay >= az) { uv[i] = x * s; uv[i + 1] = z * s; } else { uv[i] = x * s; uv[i + 1] = y * s; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function makeWheelGeometry(R, W, s) {
  // groups: 0 tyre, 1 gloss-black rim, 2 metal (brake disc / hub), 3 LED ring
  const Ri = R * 0.62, out = s * W * 0.3;
  const tyre = [], rim = [], metal = [], led = [];
  const pts = [[Ri * 0.98, -W * 0.44], [R * 0.8, -W * 0.5], [R * 0.95, -W * 0.47], [R * 0.995, -W * 0.36], [R, -W * 0.2], [R, W * 0.2],
    [R * 0.995, W * 0.36], [R * 0.95, W * 0.47], [R * 0.8, W * 0.5], [Ri * 0.98, W * 0.44]].map(([r, y]) => new THREE.Vector2(r, y));
  const lathe = new THREE.LatheGeometry(pts, 24); lathe.rotateZ(Math.PI / 2); tyre.push(prep(lathe));
  for (const [rr, tt] of [[R * 0.9, R * 0.018], [R * 0.68, R * 0.014]]) { // sidewall bead + rim protector (outer side)
    const ridge = new THREE.TorusGeometry(rr, tt, 3, 22); ridge.rotateY(Math.PI / 2); ridge.translate(s * W * (rr > R * 0.8 ? 0.475 : 0.47), 0, 0); tyre.push(prep(ridge));
  }
  const well = new THREE.CylinderGeometry(Ri, Ri, W * 0.8, 18, 1, true); well.rotateZ(Math.PI / 2); tyre.push(prep(well));
  const lip = new THREE.TorusGeometry(Ri * 0.96, R * 0.045, 6, 26); lip.rotateY(Math.PI / 2); lip.translate(out, 0, 0); rim.push(prep(lip));
  for (let k = 0; k < 10; k++) {
    const sp = new THREE.BoxGeometry(0.026, Ri * 0.82, 0.022); sp.translate(0, Ri * 0.5, 0); sp.rotateZ(-s * 0.12); sp.rotateX(k / 10 * Math.PI * 2); sp.translate(out - s * 0.01, 0, 0); rim.push(prep(sp));
  }
  const hubC = new THREE.CylinderGeometry(R * 0.16, R * 0.19, 0.04, 12); hubC.rotateZ(Math.PI / 2); hubC.translate(out - s * 0.012, 0, 0); rim.push(prep(hubC));
  const disc = new THREE.CylinderGeometry(Ri * 0.8, Ri * 0.8, 0.012, 22); disc.rotateZ(Math.PI / 2); disc.translate(s * W * 0.02, 0, 0); metal.push(prep(disc));
  const nut = new THREE.CylinderGeometry(R * 0.06, R * 0.06, 0.03, 6); nut.rotateZ(Math.PI / 2); nut.translate(out + s * 0.012, 0, 0); metal.push(prep(nut));
  const segs = 10;
  for (let k = 0; k < segs; k++) {
    const a0 = k / segs * Math.PI * 2 + 0.08, len = Math.PI * 2 / segs - 0.16;
    const rg = new THREE.RingGeometry(R * 0.74, R * 0.85, 3, 1, a0, len); rg.rotateY(s * Math.PI / 2); rg.translate(s * (W * 0.5 + 0.004), 0, 0); led.push(prep(rg));
  }
  return mergeGeometries([mergeGeometries(tyre), mergeGeometries(rim), mergeGeometries(metal), mergeGeometries(led)], true);
}

let _kartGeo = null;
function kartGeometry() {
  if (_kartGeo) return _kartGeo;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const P = new Parts();
  const sz = KT.seatZ;
  // ---- livery bodywork --------------------------------------------------
  P.add('livery', loft(NOSE.map(([z, w, yb, h]) => ({ z, pts: noseSection(w, yb, h) }))), null, 'body');
  for (const s of [-1, 1]) {
    P.add('livery', loft(PODS.map(([z, xo, yt]) => { let pts = podSection(xo, yt); if (s < 0) pts = pts.map(([x, y]) => [-x, y]).reverse(); return { z, pts }; })), null, 'body');
    // sharp front blades (wing end plates ahead of the front tyres)
    P.add('livery', extrudeZY([[1.04, 0.045], [1.185, 0.06], [1.12, 0.2], [1.05, 0.21]], s * 0.735, 0.026), null, 'body');
  }
  // front wing / splitter (arrow shaped)
  P.add('livery', extrudeXZ([[-0.74, 1.055], [-0.6, 1.045], [0, 1.08], [0.6, 1.045], [0.74, 1.055], [0.72, 1.115], [0, 1.19], [-0.72, 1.115]], 0.05, 0.04), null, 'body');
  // rear wing: angular airfoil + end plates
  const W = KT.wing;
  const foil = [[0.15, 0.0], [0.12, 0.03], [0.02, 0.046], [-0.15, 0.03], [-0.15, 0.0], [0.02, -0.014], [0.12, -0.012]].map(([u, v]) => [u, v - u * 0.15]);
  const wingG = extrudeZY(foil.map(([u, v]) => [u + W.z, v + W.y]), 0, W.span); P.add('livery', wingG, null, 'wing');
  for (const s of [-1, 1]) P.add('livery', extrudeZY([[-0.85, 0.70], [-0.83, 1.04], [-0.9, 1.12], [-1.19, 1.10], [-1.19, 0.82], [-1.06, 0.66]], s * 0.735, 0.03), null, 'wing');
  // rear number panel behind the seat (karts carry their number on the back) + wing gurney flap
  {
    const sh = new THREE.Shape([[-0.24, 0.5], [0.24, 0.5], [0.27, 0.84], [0.17, 0.98], [-0.17, 0.98], [-0.27, 0.84]].map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false }); g.translate(0, -0.5, 0); g.rotateX(-0.1); g.translate(0, 0.5, sz - 0.395);
    P.add('livery', g, null, 'rear');
  }
  P.add('livery', rbox(1.42, 0.045, 0.012, 0.004), M(0, W.y + 0.065, W.z - 0.148, -0.25), 'wing');
  // ---- carbon -------------------------------------------------------------
  P.add('carbon', rbox(0.72, 0.04, 1.96, 0.015), M(0, 0.07, -0.04));
  P.add('carbon', rbox(0.88, 0.035, 0.22, 0.012), M(0, 0.075, -1.06));
  for (let i = -2; i <= 2; i++) P.add('carbon', rbox(0.014, 0.12, 0.2, 0.005), M(i * 0.16, 0.13, -1.07));
  for (const s of [-1, 1]) {
    P.add('carbon', rbox(0.1, 0.035, 0.8, 0.012), M(s * 0.55, 0.075, 0.03));
    P.add('carbon', beam(V(s * 0.13, 0.48, -0.84), V(s * 0.17, 0.93, -0.98), 0.035, 0.08)); // wing struts
    P.add('carbon', beam(V(s * 0.43, 0.07, -1.0), V(s * 0.43, 0.2, -1.16), 0.02, 0.02));
  }
  // ---- bucket seat ----------------------------------------------------------
  P.add('seat', rbox(0.5, 0.08, 0.44, 0.035), M(0, 0.18, sz + 0.02));
  P.add('seat', rbox(0.54, 0.74, 0.09, 0.04), M(0, 0.58, sz - 0.31, -0.1));
  P.add('seat', rbox(0.36, 0.24, 0.1, 0.05), M(0, 0.99, sz - 0.36, -0.1));
  for (const s of [-1, 1]) {
    P.add('seat', rbox(0.09, 0.46, 0.42, 0.04), M(s * 0.29, 0.38, sz - 0.1));
    P.add('seat', rbox(0.09, 0.3, 0.16, 0.04), M(s * 0.27, 0.78, sz - 0.28, -0.1));
  }
  // ---- exposed mechanicals ------------------------------------------------
  P.add('dark', rbox(0.44, 0.26, 0.38, 0.05), M(0, 0.34, -0.78));
  P.add('dark', rbox(0.3, 0.1, 0.3, 0.03), M(0, 0.2, -0.78));
  const hous = new THREE.CylinderGeometry(0.155, 0.14, 0.1, 24, 1, true); hous.rotateX(Math.PI / 2); P.add('dark', hous, M(0, KT.turbine.y, -0.99));
  const back = new THREE.CircleGeometry(0.15, 20); P.add('dark', back, M(0, KT.turbine.y, -0.945, 0, Math.PI, 0));
  P.add('chrome', new THREE.TorusGeometry(0.143, 0.022, 6, 24), M(0, KT.turbine.y, -1.045));
  for (const s of [-1, 1]) {
    P.add('chrome', rbox(0.12, 0.07, 0.32, 0.03), M(s * 0.11, 0.5, -0.76));
    P.add('chrome', new THREE.CylinderGeometry(0.035, 0.045, 0.1, 10, 1, true), M(s * 0.11, 0.58, -0.64));
    // exhausts
    const E = KT.exhaust;
    P.add('chrome', tubeAlong([V(s * 0.18, 0.37, -0.86), V(s * 0.245, 0.33, -0.98), V(s * E.x, E.y, E.z + 0.01)], E.r, false, 10, 8));
    P.add('chrome', new THREE.TorusGeometry(E.r, 0.011, 6, 16), M(s * E.x, E.y, E.z + 0.005));
    // suspension arms (front), rear arms
    P.add('dark', beam(V(s * 0.28, 0.17, 0.76), V(s * 0.54, 0.24, 0.76), 0.03, 0.025));
    P.add('dark', beam(V(s * 0.27, 0.34, 0.70), V(s * 0.54, 0.33, 0.76), 0.03, 0.025));
    P.add('dark', beam(V(s * 0.2, 0.22, -0.62), V(s * 0.5, 0.3, -0.7), 0.03, 0.025));
    // coil-over shocks: red springs + chrome rods
    for (const [a, b] of [[V(s * 0.5, 0.27, 0.64), V(s * 0.25, 0.5, 0.47)], [V(s * 0.42, 0.21, -0.6), V(s * 0.22, 0.56, -0.6)]]) {
      P.add('chrome', cyl(a, b, 0.013, 6));
      const d = b.clone().sub(a); P.add('mech', coil(a.clone().addScaledVector(d, 0.12), a.clone().addScaledVector(d, 0.85), 0.034, 5, 0.01));
      P.add('chrome', cyl(b.clone().addScaledVector(d, -0.12), b.clone().addScaledVector(d, 0.04), 0.028, 10));
    }
    // coolant hoses (blue chrome)
    P.add('hose', tubeAlong([V(s * 0.4, 0.36, -0.3), V(s * 0.37, 0.47, -0.47), V(s * 0.2, 0.47, -0.62)], 0.022, false, 14, 6));
    P.add('hose', tubeAlong([V(s * 0.42, 0.2, -0.32), V(s * 0.34, 0.25, -0.52), V(s * 0.22, 0.3, -0.62)], 0.02, false, 12, 6));
    // red trim on the seat back + wing end plate edges
    P.add('mech', beam(V(s * 0.752, 1.04, -0.83), V(s * 0.752, 1.12, -0.9), 0.012, 0.03));
    P.add('mech', beam(V(s * 0.752, 1.12, -0.9), V(s * 0.752, 1.10, -1.19), 0.012, 0.03));
  }
  P.add('chrome', cyl(V(-0.5, 0.32, -0.70), V(0.5, 0.32, -0.70), 0.028, 10));     // rear axle
  P.add('chrome', cyl(V(-0.27, 0.5, 0.46), V(0.27, 0.5, 0.46), 0.018, 8));        // front shock tower bar
  // ---- LEDs: [primary (kart glow colour), secondary (lip / underglow)] --------
  const led = [], lip = [];
  const strip = (pts, w, h, list) => { for (let i = 1; i < pts.length; i++) list.push(prep(beam(pts[i - 1], pts[i], w, h))); };
  const onNose = (xx, zz, off = 0.006) => V(xx, noseY(xx, zz) + off, zz);
  strip([onNose(0, 1.085), onNose(0.06, 1.03), onNose(0.12, 0.965)], 0.022, 0.014, led);
  strip([onNose(0, 1.085), onNose(-0.06, 1.03), onNose(-0.12, 0.965)], 0.022, 0.014, led);
  for (const s of [-1, 1]) {
    strip([onNose(s * 0.09, 0.99, 0.008), onNose(s * 0.15, 0.93, 0.008), onNose(s * 0.21, 0.86, 0.008), onNose(s * 0.26, 0.76, 0.008)], 0.024, 0.014, led);
    strip([onNose(s * 0.26, 0.76, 0.008), onNose(s * 0.3, 0.64, 0.008)], 0.02, 0.014, led);
    strip([V(s * 0.548, 0.362, -0.2), V(s * 0.548, 0.356, 0.12)], 0.016, 0.016, led);   // side pod slit
    strip([V(0, 0.062, 1.198), V(s * 0.72, 0.062, 1.122), V(s * 0.745, 0.062, 1.06)], 0.016, 0.016, lip);  // splitter lip
    strip([V(s * 0.605, 0.07, -0.33), V(s * 0.605, 0.07, 0.42)], 0.016, 0.018, lip);    // side skirt underglow
    strip([V(s * 0.43, 0.2, -1.165), V(s * 0.43, 0.07, -1.165)], 0.016, 0.016, lip);
  }
  strip([V(-0.6, W.y + 0.06, W.z - 0.115), V(0.6, W.y + 0.06, W.z - 0.115)], 0.016, 0.014, led); // wing LED strip
  strip([V(-0.43, 0.2, -1.165), V(0.43, 0.2, -1.165)], 0.016, 0.018, lip);                       // diffuser outline
  led.push(prep(new THREE.TorusGeometry(0.108, 0.011, 6, 28).translate(0, KT.turbine.y, -1.05)));
  const tdisc = new THREE.CircleGeometry(0.115, 24); tdisc.rotateY(Math.PI); tdisc.translate(0, KT.turbine.y, -1.0); led.push(prep(tdisc));
  const ledGeo = mergeGeometries([mergeGeometries(led), mergeGeometries(lip)], true);
  // ---- exhaust glow discs (boost) -------------------------------------------
  const gl = [];
  for (const s of [-1, 1]) { const c = new THREE.CircleGeometry(KT.exhaust.r * 0.85, 14); c.rotateY(Math.PI); c.translate(s * KT.exhaust.x, KT.exhaust.y, KT.exhaust.z); gl.push(prep(c)); }
  const glowGeo = mergeGeometries(gl);
  // ---- turbine fan (spins) ---------------------------------------------------
  const fp = [prep(new THREE.CylinderGeometry(0.035, 0.04, 0.03, 12).rotateX(Math.PI / 2))];
  for (let k = 0; k < 8; k++) { const b = new THREE.BoxGeometry(0.034, 0.08, 0.008); b.translate(0, 0.07, 0); b.rotateY(0.6); b.rotateZ(k / 8 * Math.PI * 2); fp.push(prep(b)); }
  const fanGeo = mergeGeometries(fp);
  // ---- steering wheel (local: ring in XY plane, column towards +Z) ---------
  const swp = [];
  const ring = new THREE.TorusGeometry(0.13, 0.019, 8, 28); ring.scale(1, 0.92, 1); swp.push(prep(ring));
  for (const a of [Math.PI * 1.5, 0, Math.PI]) { const sp = rbox(0.11, 0.028, 0.02, 0.01); sp.translate(0.06, 0, 0); sp.rotateZ(a); swp.push(prep(sp)); }
  const hub = new THREE.CylinderGeometry(0.045, 0.045, 0.045, 14); hub.rotateX(Math.PI / 2); swp.push(prep(hub));
  const col = new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8); col.rotateX(Math.PI / 2); col.translate(0, 0, 0.18); swp.push(prep(col));
  const swGeo = mergeGeometries(swp);
  const swCapGeo = new THREE.CircleGeometry(0.032, 16);
  // ---- wheels & calipers ------------------------------------------------------
  const F = KT.wheelF, Rr = KT.wheelR;
  const wheelGeo = { fl: makeWheelGeometry(F.r, F.w, 1), fr: makeWheelGeometry(F.r, F.w, -1), rl: makeWheelGeometry(Rr.r, Rr.w, 1), rr: makeWheelGeometry(Rr.r, Rr.w, -1) };
  const caliper = (R) => { const g = rbox(0.045, R * 0.34, R * 0.22, 0.012); g.rotateX(0.7); return g; };
  const caliperGeo = { f: caliper(F.r), r: caliper(Rr.r) };
  // ---- build + register as shared -----------------------------------------
  const parts = [];
  for (const k of ['livery', 'carbon', 'seat', 'dark', 'chrome', 'mech', 'hose']) {
    const g = P.build(k); if (!g) continue;
    if (k === 'carbon') boxUV(g, 7);
    parts.push([k, g]);
  }
  _kartGeo = { parts, led: ledGeo, glow: glowGeo, fan: fanGeo, sw: swGeo, swCap: swCapGeo, wheel: wheelGeo, caliper: caliperGeo };
  let i = 0;
  for (const [, g] of parts) _sharedGeos.set('kart' + (i++), g);
  for (const [k, g] of Object.entries({ led: ledGeo, glow: glowGeo, fan: fanGeo, sw: swGeo, swCap: swCapGeo, ...wheelGeo, calF: caliperGeo.f, calR: caliperGeo.r })) _sharedGeos.set('kart-' + k, g);
  return _kartGeo;
}

// ---------------------------------------------------------------------------
// Liveries: base colour = kartColor, accent = kartAccent, own LED glow, graphic pattern and race number.
const LIVERIES = {
  p1: { pattern: 'chevrons', led: 0x36e0ff, lip: 0xff2a3a, mech: 0xe3262f, number: '01' },   // Caio: blue / white chevrons, cyan LEDs
  p2: { pattern: 'starburst', led: 0xff4fd8, lip: 0xffc928, mech: 0xffc928, number: '02' },  // Andreia: pink / gold star burst
  p3: { pattern: 'flames', led: 0xff6a1a, lip: 0xff2a1a, mech: 0xff5722, number: '03' },     // Roberto: black / orange flames
  p4: { pattern: 'hex', led: 0x3dff7a, lip: 0xc8ff3d, mech: 0xb6f03a, number: '04' },        // Cauê: green tech hexagons
  p5: { pattern: 'lightning', led: 0xb45cff, lip: 0xff3df0, mech: 0xd24dff, number: '05' },  // Nicolli: purple / white lightning bolt
  b1: { pattern: 'checker', led: 0xffd21f, lip: 0xffffff, mech: 0xff3b30, number: '07' },    // Faísca: yellow checkered band
  b3: { pattern: 'split', led: 0x2affea, lip: 0xff4081, mech: 0xff4081, number: '09' },      // Cometa: cyan / pink split two-tone
  b4: { pattern: 'stripes', led: 0xff3a1a, lip: 0xffeb3b, mech: 0xffeb3b, number: '11' },    // Brasa: orange diagonal racing stripes
};
const PATTERNS = ['chevrons', 'starburst', 'flames', 'hex', 'lightning', 'checker', 'split', 'stripes'];
let _autoNumber = 20;
function liveryFor(ch, opts = {}) {
  const d = LIVERIES[ch.id] || {};
  const kc = ch.kartColor ?? 0xe53935;
  const num = opts.number != null ? String(opts.number) : d.number || String(++_autoNumber % 100);
  return {
    id: ch.id, base: kc, accent: ch.kartAccent ?? 0xffffff,
    pattern: opts.pattern || d.pattern || PATTERNS[hashStr(ch.id || 'x') % PATTERNS.length],
    led: d.led ?? shade(kc, 0.4).getHex(), lip: d.lip ?? 0xff2a3a, mech: d.mech ?? 0xe3262f,
    number: num.length < 2 ? '0' + num : num,
    // realistic kart: white side panels (lightly tinted), number plates in the accent colour (white if too dark)
    panel: new THREE.Color(0xf2f2f2).lerp(new THREE.Color(ch.kartAccent ?? 0xffffff), d.panelTint ?? 0.0).getHex(),
    plate: d.plate ?? (lum(ch.kartAccent ?? 0xffffff) > 0.3 ? (ch.kartAccent ?? 0xffffff) : 0xf2f2f2),
  };
}

let _weave = null;
function weaveCanvas() { // 2×2 twill carbon weave tile
  if (_weave) return _weave;
  const c = mkCanvas(32, 32), x = c.getContext('2d');
  x.fillStyle = '#121316'; x.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const horiz = ((i + j) >> 1) % 2 === 0;
    const g = horiz ? x.createLinearGradient(0, j * 4, 0, j * 4 + 4) : x.createLinearGradient(i * 4, 0, i * 4 + 4, 0);
    g.addColorStop(0, '#1b1d22'); g.addColorStop(0.5, horiz ? '#3a3e47' : '#2c2f36'); g.addColorStop(1, '#16171b');
    x.fillStyle = g; x.fillRect(i * 4 + 0.3, j * 4 + 0.3, 3.4, 3.4);
  }
  _weave = c; return c;
}
let _carbonTex = null;
function carbonTexture() {
  if (_carbonTex) return _carbonTex;
  _carbonTex = new THREE.CanvasTexture(weaveCanvas()); _carbonTex.wrapS = _carbonTex.wrapT = THREE.RepeatWrapping; _carbonTex.colorSpace = THREE.SRGBColorSpace; _carbonTex.anisotropy = 4;
  return _carbonTex;
}
let _carbonNrm = null;
function carbonNormalTexture() { // normal map derived from the weave (each tow is a little bulge along its direction)
  if (_carbonNrm) return _carbonNrm;
  const N = 32, c = mkCanvas(N, N), x = c.getContext('2d'), img = x.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const ci = i >> 2, cj = j >> 2, horiz = ((ci + cj) >> 1) % 2 === 0;
    const t = ((horiz ? j : i) % 4 + 0.5) / 4 - 0.5;            // -0.5..0.5 across the tow
    const nx = horiz ? 0 : t * 1.1, ny = horiz ? -t * 1.1 : 0;  // bulge
    const k = (j * N + i) * 4, nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
    img.data[k] = (nx * 0.5 + 0.5) * 255; img.data[k + 1] = (ny * 0.5 + 0.5) * 255; img.data[k + 2] = nz * 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  _carbonNrm = new THREE.CanvasTexture(c); _carbonNrm.wrapS = _carbonNrm.wrapT = THREE.RepeatWrapping; _carbonNrm.anisotropy = 4;
  return _carbonNrm;
}
function lum(hex) { const c = new THREE.Color(hex); return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }
const NUM_FONT = 'italic 900 100px "Arial Black", "Lilita One", Impact, "Helvetica Neue", Arial, sans-serif';

function paintLivery(L) {
  const S = ATLAS, f = S / 1024;
  const c = mkCanvas(S, S), x = c.getContext('2d');
  const base = colorCss(L.base), acc = colorCss(L.accent), lip = colorCss(L.lip), led = colorCss(L.led);
  const silver = '#c9ced6', ink = '#121318';
  const rnd = rng(hashStr('livery' + L.id));
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const carbon = x.createPattern(weaveCanvas(), 'repeat');
  carbon.setTransform(new DOMMatrix().scale(0.0032));
  const region = (R, fn) => {
    x.save(); x.setTransform(f, 0, 0, f, 0, 0); x.beginPath(); x.rect(...R.rect); x.clip();
    x.setTransform(R.ax * f, 0, 0, R.ay * f, R.bx * f, R.by * f);
    fn(); x.restore();
  };
  const swap = () => x.transform(0, 1, 1, 0, 0, 0); // local (A = z along, C = across) for x/z regions
  const poly = (pts, fill, mirror = false) => {
    for (const m of mirror ? [1, -1] : [1]) { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b * m) : x.moveTo(a, b * m))); x.closePath(); x.fillStyle = fill; x.fill(); }
  };
  const line = (pts, col, w, mirror = false) => {
    for (const m of mirror ? [1, -1] : [1]) { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b * m) : x.moveTo(a, b * m))); x.strokeStyle = col; x.lineWidth = w; x.lineJoin = 'miter'; x.stroke(); }
  };
  const text = (str, p, q, size, r, u, fill, stroke, sw = 0.12) => { // r/u: reader's right / up in plane coords
    x.save(); x.translate(p, q); x.transform(r[0], r[1], -u[0], -u[1], 0, 0); const k = size / 100; x.scale(k, k);
    x.font = NUM_FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
    if (stroke) { x.lineWidth = sw * 100; x.strokeStyle = stroke; x.lineJoin = 'round'; x.strokeText(str, 0, 6); }
    x.fillStyle = fill; x.fillText(str, 0, 6); x.restore();
  };
  const pat = (kind, b) => drawPattern(x, L, kind, b, rnd);
  const numFill = lum(L.accent) > 0.55 ? ink : '#ffffff';

  // ---- TOP (nose spine, pods, front wing) ---------------------------------
  region(AREG.top, () => {
    swap();
    pat('top', { a0: -0.42, a1: 1.22, c0: -0.78, c1: 0.78 });
    // carbon: front wing outer, nose flanks, behind the cockpit
    poly([[1.25, 0.8], [1.03, 0.8], [1.0, 0.34], [1.1, 0.17], [1.25, 0.12]], carbon, true);
    poly([[0.26, 0.215], [0.5, 0.215], [0.75, 0.185], [0.98, 0.125], [1.12, 0.05], [1.12, 0.17], [1.0, 0.34], [0.6, 0.42], [0.26, 0.42]], carbon, true);
    poly([[-0.45, -0.8], [-0.36, -0.8], [-0.36, 0.8], [-0.45, 0.8]], carbon);
    // silver blades on the splitter + red/lip pinstripes
    poly([[1.07, 0.3], [1.13, 0.7], [1.105, 0.71], [1.04, 0.31]], silver, true);
    line([[0.26, 0.215], [0.5, 0.215], [0.75, 0.185], [0.98, 0.125], [1.12, 0.05]], lip, 0.014, true);
    line([[0.42, 0.35], [-0.34, 0.35]], lip, 0.012, true);
    poly([[0.4, 0.52], [-0.36, 0.52], [-0.36, 0.555], [0.4, 0.555]], acc, true);
    // silver number panel + number on the nose (readable from the front)
    x.save(); x.setTransform(R2(AREG.top, f)); poly([[-0.15, 0.42], [0.15, 0.42], [0.12, 0.62], [-0.12, 0.62]], silver); text(L.number, 0, 0.52, 0.16, [1, 0], [0, -1], ink); x.restore();
  });
  // ---- SIDES (pods + nose flanks) -------------------------------------------
  for (const [R, sgn] of [[AREG.sideL, 1], [AREG.sideR, -1]]) {
    region(R, () => {
      pat(sgn > 0 ? 'sideL' : 'sideR', { a0: -0.42, a1: 1.22, c0: 0, c1: 0.54 });
      poly([[-0.45, -0.01], [1.25, -0.01], [1.25, 0.12], [0.9, 0.13], [0.45, 0.15], [0.38, 0.135], [-0.45, 0.135]], carbon);
      poly([[0.45, 0.15], [1.2, 0.1], [1.2, 0.125], [0.47, 0.18]], silver);
      line([[-0.36, 0.385], [0.36, 0.385], [0.52, 0.33], [1.2, 0.2]], lip, 0.012);
      // number plate
      poly([[-0.27, 0.16], [0.21, 0.16], [0.3, 0.365], [-0.18, 0.365]], silver);
      const rd = sgn > 0 ? -1 : 1; // reader's right along Z
      text(L.number, -0.03, 0.262, 0.17, [rd, 0], [0, 1], ink);
      for (const k of [0, 1]) { const a = -0.03 + rd * (0.155 + k * 0.05); poly([[a - 0.012, 0.175], [a + 0.012, 0.175], [a + 0.042, 0.35], [a + 0.018, 0.35]], lip); }
    });
  }
  // ---- WING top (number readable from the chase camera) ---------------------
  region(AREG.wing, () => {
    x.save(); swap(); pat('wing', { a0: -1.22, a1: -0.82, c0: -0.8, c1: 0.8 });
    poly([[-0.8, 0.58], [-1.25, 0.58], [-1.25, 0.8], [-0.8, 0.8]], acc, true);
    line([[-0.875, -0.8], [-0.875, 0.8]], lip, 0.012);
    poly([[-1.08, -0.2], [-0.92, -0.2], [-0.92, 0.2], [-1.08, 0.2]], 'rgba(10,10,14,0.55)');
    poly([[-1.25, -0.8], [-1.158, -0.8], [-1.158, 0.8], [-1.25, 0.8]], acc);   // gurney flap
    x.restore();
    text(L.number, 0, -1.0, 0.17, [-1, 0], [0, 1], '#ffffff', ink, 0.1);
  });
  // ---- REAR number panel (read by the chase camera) --------------------------
  region(AREG.rear, () => {
    x.save(); swap(); pat('rear', { a0: 0.45, a1: 1.1, c0: -0.3, c1: 0.3 }); x.restore();
    poly([[-0.3, 0.45], [0.3, 0.45], [0.3, 0.53], [-0.3, 0.53]], carbon);
    poly([[-0.15, 0.6], [0.15, 0.6], [0.17, 0.86], [-0.17, 0.86]], 'rgba(10,10,14,0.72)');
    line([[-0.15, 0.6], [0.15, 0.6], [0.17, 0.86], [-0.17, 0.86], [-0.15, 0.6]], led, 0.012);
    text(L.number, 0, 0.73, 0.2, [-1, 0], [0, 1], '#ffffff', null);
  });
  // ---- WING end plates ----------------------------------------------------------
  for (const [R, rd] of [[AREG.endL, -1], [AREG.endR, 1]]) {
    region(R, () => {
      x.fillStyle = acc; x.fillRect(-1.3, 0.5, 0.6, 0.8);
      pat('end', { a0: -1.22, a1: -0.78, c0: 0.57, c1: 1.22 });
      poly([[-1.3, 0.5], [-0.7, 0.5], [-0.7, 0.8], [-1.3, 0.86]], carbon);
      text(L.number, -1.01, 0.97, 0.15, [rd, 0], [0, 1], numFill, lum(L.accent) > 0.55 ? null : ink, 0.08);
    });
  }
  return c;
}
function R2(R, f) { return new DOMMatrix([R.ax * f, 0, 0, R.ay * f, R.bx * f, R.by * f]); }

// Graphic patterns, drawn in local livery coords: A = world Z (forward +), C = across (X on top / wing, Y on sides).
function drawPattern(x, L, kind, b, rnd) {
  const acc = colorCss(L.accent), lip = colorCss(L.lip), led = colorCss(L.led);
  const light = colorCss(shade(L.base, 0.3).getHex()), dark = colorCss(shade(L.base, -0.4).getHex());
  const top = kind === 'top', wing = kind === 'wing', side = kind === 'sideL' || kind === 'sideR', end = kind === 'end';
  const cMid = top || wing ? 0 : side ? 0.27 : (b.c0 + b.c1) / 2;
  const P = (pts, fill) => { x.beginPath(); pts.forEach(([a, c], i) => (i ? x.lineTo(a, c) : x.moveTo(a, c))); x.closePath(); x.fillStyle = fill; x.fill(); };
  x.save();
  switch (L.pattern) {
    case 'chevrons': {
      const lanes = top ? [[0, 0.21, 0.17, 0.58, 1.14], [0.47, 0.09, 0.13, -0.36, 0.1], [-0.47, 0.09, 0.13, -0.36, 0.1]]
        : side ? [[0.25, 0.1, 0.14, 0.4, 1.18]] : wing ? [[-0.45, 0.12, 0.09, -1.2, -0.84], [0.45, 0.12, 0.09, -1.2, -0.84]] : [[cMid, 0.18, 0.1, b.a0, b.a1]];
      for (const [c, span, step, a0, a1] of lanes) {
        let k = 0;
        for (let a = a1 - 0.02; a > a0; a -= step, k++) {
          const h = span * 0.55, t = step * 0.45;
          P([[a, c], [a - h, c + span], [a - h - t, c + span], [a - t, c], [a - h - t, c - span], [a - h, c - span]], k % 2 ? lip : acc);
        }
      }
      break;
    }
    case 'starburst': {
      const [ca, cc] = top ? [0.62, 0] : side ? [0.02, 0.27] : wing ? [-1.02, 0] : [(b.a0 + b.a1) / 2, cMid];
      const n = 28;
      for (let i = 0; i < n; i += 2) {
        const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, R = 2.5;
        P([[ca, cc], [ca + Math.cos(a0) * R, cc + Math.sin(a0) * R], [ca + Math.cos(a1) * R, cc + Math.sin(a1) * R]], i % 4 ? 'rgba(255,255,255,0.22)' : acc);
      }
      const star = (a, c, r, col) => { const pts = []; for (let i = 0; i < 10; i++) { const t = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; pts.push([a + Math.cos(t) * rr, c + Math.sin(t) * rr]); } P(pts, col); };
      star(ca, cc, top ? 0.12 : side ? 0.08 : 0.09, acc);
      for (let i = 0; i < 14; i++) star(b.a0 + rnd() * (b.a1 - b.a0), b.c0 + rnd() * (b.c1 - b.c0), 0.025 + rnd() * 0.03, i % 2 ? '#ffffff' : acc);
      break;
    }
    case 'flames': {
      const tongue = (a, c, len, w, col) => {
        const pts = [[a, c - w / 2]]; const N = 6;
        for (let i = 1; i <= N; i++) pts.push([a - len * i / N * 0.9, c - w / 2 * (1 - i / N) + Math.sin(i * 1.9 + c * 9) * w * 0.35]);
        pts.push([a - len, c + w * 0.1]);
        for (let i = N; i >= 1; i--) pts.push([a - len * i / N * 0.8, c + w / 2 * (1 - i / N) + Math.sin(i * 2.3 + c * 7) * w * 0.3]);
        pts.push([a, c + w / 2]);
        x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) { const p0 = pts[i - 1], p1 = pts[i]; x.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2); }
        x.closePath(); x.fillStyle = col; x.fill();
      };
      const lanes = top ? [[1.18, -0.12, 0.75], [1.18, 0, 0.95], [1.18, 0.12, 0.75], [0.42, 0.42, 0.55], [0.42, 0.5, 0.7], [0.42, -0.42, 0.55], [0.42, -0.5, 0.7]]
        : side ? [[1.2, 0.18, 1.3], [1.2, 0.27, 1.55], [1.2, 0.36, 1.25], [1.2, 0.44, 0.9], [0.42, 0.42, 0.6]]
          : wing ? [[-0.84, -0.6, 0.3], [-0.84, -0.3, 0.34], [-0.84, 0, 0.36], [-0.84, 0.3, 0.34], [-0.84, 0.6, 0.3]] : [[b.a1, cMid - 0.13, (b.a1 - b.a0) * 0.75], [b.a1, cMid, (b.a1 - b.a0) * 0.95], [b.a1, cMid + 0.13, (b.a1 - b.a0) * 0.75]];
      const wd = top ? 0.13 : side ? 0.11 : wing ? 0.2 : 0.12;
      for (const [a, c, len] of lanes) {
        const l = len * (0.85 + rnd() * 0.3);
        tongue(a, c, l, wd, acc); tongue(a, c, l * 0.78, wd * 0.62, lip); tongue(a, c, l * 0.52, wd * 0.32, '#ffd54a');
      }
      break;
    }
    case 'hex': {
      const r = top ? 0.06 : 0.055, hh = r * Math.sqrt(3) / 2;
      x.lineWidth = r * 0.16; x.strokeStyle = acc;
      for (let i = 0, a = b.a0 - r; a < b.a1 + r; a += r * 1.5, i++) {
        for (let c = b.c0 - hh + (i % 2 ? hh : 0); c < b.c1 + hh; c += hh * 2) {
          const pts = []; for (let k = 0; k < 6; k++) { const t = k / 6 * Math.PI * 2; pts.push([a + Math.cos(t) * r * 0.92, c + Math.sin(t) * r * 0.92]); }
          // denser towards the front (A) — fades out to the back
          const fade = clamp((a - b.a0) / (b.a1 - b.a0) * 1.3, 0.15, 1);
          const v = rnd();
          if (v < 0.22 * fade) P(pts, light); else if (v < 0.3 * fade) P(pts, lip); else if (v < 0.42) P(pts, dark);
          if (rnd() < 0.85 * fade + 0.1) { x.beginPath(); pts.forEach(([pa, pc], k) => (k ? x.lineTo(pa, pc) : x.moveTo(pa, pc))); x.closePath(); x.stroke(); }
        }
      }
      break;
    }
    case 'lightning': {
      const zig = [[0, 0.0], [0.3, 0.55], [0.36, -0.15], [0.66, 0.45], [0.72, -0.3], [1.0, 0.2]];
      const bolt = (map, wid, col, glow) => {
        const up = [], dn = [];
        for (const [n, m] of zig) { const w = wid * (1 - n * 0.85); up.push(map(n, m + w)); dn.push(map(n, m - w)); }
        x.save(); if (glow) { x.shadowColor = glow; x.shadowBlur = 18; }
        P([...up, ...dn.reverse()], col); x.restore();
      };
      const maps = top ? [(n, m) => [1.15 - n * 1.55, m * 0.12], (n, m) => [0.42 - n * 0.8, 0.46 + m * 0.07], (n, m) => [0.42 - n * 0.8, -0.46 + m * 0.07]]
        : side ? [(n, m) => [1.18 - n * 1.6, 0.27 + m * 0.13]] : wing ? [(n, m) => [-1.02 + m * 0.12, -0.75 + n * 1.5]] : [(n, m) => [b.a1 - n * (b.a1 - b.a0), cMid + m * 0.18]];
      for (const mp of maps) { bolt(mp, 0.42, lip, lip); bolt(mp, 0.28, acc, null); }
      break;
    }
    case 'checker': {
      const sq = 0.05;
      const band = (a0, a1, c0, c1) => {
        for (let i = 0, a = a0; a < a1 - 1e-6; a += sq, i++) for (let j = 0, c = c0; c < c1 - 1e-6; c += sq, j++) {
          x.fillStyle = (i + j) % 2 ? '#ffffff' : '#15151a'; x.fillRect(a, c, Math.min(sq, a1 - a), Math.min(sq, c1 - c));
        }
      };
      if (top) { band(0.62, 0.77, -0.78, 0.78); band(-0.05, 0.1, -0.78, 0.78); P([[0.79, -0.78], [0.81, -0.78], [0.81, 0.78], [0.79, 0.78]], acc); P([[0.58, -0.78], [0.6, -0.78], [0.6, 0.78], [0.58, 0.78]], acc); }
      else if (side) { band(0.32, 0.47, 0.14, 0.45); band(0.72, 0.87, 0.1, 0.45); }
      else if (wing) { band(-1.22, -0.82, -0.56, -0.41); band(-1.22, -0.82, 0.41, 0.56); }
      else { const a = b.a0 + (b.a1 - b.a0) * 0.55; band(a, a + 0.1, b.c0, b.c1); }
      break;
    }
    case 'split': {
      const white = 'rgba(255,255,255,0.95)';
      if (top || wing) { P([[b.a0 - 1, 0], [b.a1 + 1, 0], [b.a1 + 1, -2], [b.a0 - 1, -2]], acc); P([[b.a0 - 1, -0.018], [b.a1 + 1, -0.018], [b.a1 + 1, 0.018], [b.a0 - 1, 0.018]], white); }
      else if (side) {
        if (kind === 'sideR') x.fillStyle = acc, x.fillRect(-1, -1, 3, 3);
        P([[1.3, 0.05], [1.3, 0.1], [-0.5, 0.6], [-0.5, 0.55]], white);
        P([[1.3, 0.12], [1.3, 0.135], [-0.5, 0.635], [-0.5, 0.62]], kind === 'sideR' ? colorCss(L.base) : acc);
      } else { P([[b.a0 - 1, cMid + 0.25], [b.a1 + 1, cMid - 0.25], [b.a1 + 1, b.c0 - 1], [b.a0 - 1, b.c0 - 1]], kind === 'end' ? colorCss(L.base) : acc); }
      break;
    }
    case 'stripes': {
      const k = Math.tan(0.6); // band: A = a + C·k
      const bandAt = (a, w, col) => P([[a - 3 * k, -3], [a + w - 3 * k, -3], [a + w + 3 * k, 3], [a + 3 * k, 3]], col);
      const starts = top ? [0.95, 0.55, 0.12, -0.3] : side ? [0.95, 0.5, -0.02, -0.4] : wing ? [-1.25, -0.95] : [b.a0 + 0.08, b.a0 + 0.36];
      for (const a of starts) { const s0 = side ? a - cMid * k : a; bandAt(s0, 0.09, acc); bandAt(s0 + 0.11, 0.035, lip); bandAt(s0 - 0.05, 0.02, '#ffffff'); }
      break;
    }
  }
  x.restore();
}


// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Driver helpers
function tubeAlong(points, radius, closed = false, seg = 48, radial = 5) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  return new THREE.TubeGeometry(curve, seg, radius, radial, closed);
}

// face-related mapping (final head space, × R)
function faceMap(cal) {
  const Hf = EYE_CHIN / (cal.chinV - cal.eyeV);   // image height in R units (final)
  const Wf = Hf * cal.aspect;
  const ycF = EYE_Y - (0.5 - cal.eyeV) * Hf;       // image centre y (final)
  const xcF = (0.5 - (cal.cx ?? 0.5)) * Wf;        // shift so face centre sits at x=0
  return { Hf, Wf, ycF, xcF,
    toHead(u, v) { // image uv (v from top) → unscaled head-local (absolute units)
      const xf = xcF + (u - 0.5) * Wf, yf = ycF + (0.5 - v) * Hf;
      return new THREE.Vector2(xf * HEAD_R / HEAD_SCALE.x, yf * HEAD_R / HEAD_SCALE.y);
    },
  };
}

function facePatchGeometry(fm) {
  const R = HEAD_R * 1.004;
  const g = new THREE.SphereGeometry(R, 26, 20, Math.PI / 2 - 1.4, 2.8, 0.18, Math.PI - 0.3);
  const p = g.attributes.position, uv = g.attributes.uv;
  const Wu = fm.Wf * HEAD_R / HEAD_SCALE.x, Hu = fm.Hf * HEAD_R / HEAD_SCALE.y;
  const xc = fm.xcF * HEAD_R / HEAD_SCALE.x, yc = fm.ycF * HEAD_R / HEAD_SCALE.y;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (p.getX(i) - xc) / Wu + 0.5, (p.getY(i) - yc) / Hu + 0.5);
  }
  return g;
}

// Parametric hair shell: sphere-like cap whose lower edge follows tEnd(phiF) (phiF = angle from the
// face direction +Z). Past the equator (t > π/2) it continues as a straight curtain (long hair).
function hairShell({ rad, tEnd, ws = 44, hs = 12, flare = 0, tMaxRef = Math.PI, volume = 0.04, part = false, scallop = null }) {
  const pos = [], uv = [], idx = [];
  const rnd = scallop ? rng(scallop.seed) : null;
  const p0 = rnd ? rnd() * 6.28 : 0, p1 = rnd ? rnd() * 6.28 : 0;
  for (let i = 0; i <= ws; i++) {
    const phiF = -Math.PI + (i / ws) * Math.PI * 2; // seam at the back
    let te = tEnd(phiF);
    if (scallop) te += scallop.amp * (Math.pow(0.5 + 0.5 * Math.sin(phiF * scallop.freq + p0), 2) * 0.75 + 0.25 * (0.5 + 0.5 * Math.sin(phiF * scallop.freq * 2.3 + p1)));
    const dx = Math.sin(phiF), dz = Math.cos(phiF);
    for (let j = 0; j <= hs; j++) {
      const t = (j / hs) * te;
      let r = rad * (1 + volume * Math.sin(Math.min(t, Math.PI / 2) * 2) * 0.5 + volume * 0.5 * Math.cos(Math.min(t, Math.PI / 2)));
      if (part) r *= 1 - 0.035 * Math.exp(-((phiF / 0.07) ** 2)) * (t < 1.2 ? 1 : 0);
      let x, y, z;
      if (t <= Math.PI / 2) { x = Math.sin(t) * r * dx; y = Math.cos(t) * r; z = Math.sin(t) * r * dz; }
      else { const k = t - Math.PI / 2; const rr = r + k * flare * rad + Math.sin(phiF * 9 + k * 2) * 0.012 * rad * k; x = rr * dx; y = -k * rad; z = rr * dz; }
      pos.push(x, y, z); uv.push(i / ws * 3, 1 - t / tMaxRef);
    }
  }
  for (let i = 0; i < ws; i++) for (let j = 0; j < hs; j++) {
    const a = i * (hs + 1) + j, b = (i + 1) * (hs + 1) + j;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Human skull shape: the head primitives are spheres; bend them all the same way (so face, hair, glasses stay
// coherent): narrower jaw / cheeks (only outside the central face area), longer back of the skull, flatter sides.
function deformHeadGeo(g) {
  const p = g.attributes.position, R = HEAD_R;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) / R, y = p.getY(i) / R, z = p.getZ(i) / R;
    const jaw = smooth(-0.05, -0.95, y), ax = Math.abs(x);
    x *= 1 - 0.2 * jaw * smooth(0.2, 0.85, ax);
    if (z < 0) z *= 1 + 0.12 * smooth(-0.55, 0.25, y) * smooth(0.0, -0.7, z);
    if (z > 0.2 && y < -0.55) z += 0.05 * smooth(-0.55, -0.95, y) * (1 - smooth(0.0, 0.5, ax)); // chin
    x *= 1 - 0.04 * smooth(0.1, 0.7, y);                                                          // temples
    p.setXYZ(i, x * R, y * R, z * R);
  }
  p.needsUpdate = true; g.computeBoundingSphere();
  return g;
}
function buildHumanHead(ch, head, mats) {
  const cal = FACE_CALIB[ch.id] || DEFAULT_CALIB;
  const fm = faceMap(cal);
  const R = HEAD_R;
  const f = ch.features || {};
  const meshes = [];
  // head sphere + ears (skin)
  const hp = [prep(new THREE.SphereGeometry(R, 26, 18))];
  const hasEars = f.hair !== 'long-straight-silver' && f.hair !== 'long-straight-blonde';
  if (hasEars) for (const s of [-1, 1]) {
    const e = new THREE.SphereGeometry(R * 0.2, 12, 10); e.scale(0.55, 1.15, 0.8); e.rotateY(s * 0.35); e.translate(s * R * 0.97, -R * 0.27, -R * 0.06); hp.push(prep(e));
  }
  const headMesh = new THREE.Mesh(mergeGeometries(hp), mats.skin); meshes.push(headMesh); head.add(headMesh);
  const face = new THREE.Mesh(facePatchGeometry(fm), mats.face); head.add(face); meshes.push(face);

  // hairline in unscaled head coords (a bit above the photo's own hairline, so the real hairline shows)
  const hairY = fm.toHead(0.5, cal.hairV - 0.05).y;
  const hairMeshes = [];
  const hp2 = [];
  const seed = hashStr(ch.id);
  const thetaFor = (y, rad) => Math.acos(clamp(y / rad, -0.99, 0.99));
  // edge profile: front = hairline, sides = above the ears, back = nape
  const edgeFn = (rad, sideY, napeY) => {
    const tF = thetaFor(hairY, rad), tS = thetaFor(sideY, rad), tB = thetaFor(napeY, rad);
    return (phiF) => { const c = Math.cos(phiF); return c > 0 ? tS + (tF - tS) * Math.pow(c, 1.6) : tS + (tB - tS) * Math.pow(-c, 1.2); };
  };
  // keyed edge: keys = [[|phi|, y (× R) | 'F' (= photo hairline)], ...] → hairline that dips into
  // temples / sideburns, rises over the ear and drops to the nape (smooth interpolation).
  const keyEdge = (rad, keys) => {
    const ks = keys.map(([a, y]) => [a, thetaFor(y === 'F' ? hairY : y * R, rad)]);
    return (phiF) => {
      const a = Math.abs(phiF);
      for (let i = 1; i < ks.length; i++) {
        if (a <= ks[i][0]) { const t = smooth(ks[i - 1][0], ks[i][0], a); return ks[i - 1][1] + (ks[i][1] - ks[i - 1][1]) * t; }
      }
      return ks[ks.length - 1][1];
    };
  };
  let hairMat;
  const hc = ch.hairColor ?? 0x222222;
  if (f.hair === 'curly-short') {
    hairMat = new THREE.MeshStandardMaterial({ color: hc, roughness: 0.7, map: hairTexture('dark', hc), side: THREE.DoubleSide });
    const rad = R * 1.03, tEnd = edgeFn(rad, -R * 0.08, -R * 0.55);
    hp2.push(prep(hairShell({ rad, tEnd, scallop: { amp: 0.06, freq: 9, seed } }), true));
    const rnd = rng(seed);
    for (let i = 0; i < 26; i++) {
      const phiF = (rnd() * 2 - 1) * Math.PI;
      const te = tEnd(phiF) - 0.12;
      const t = Math.acos(1 - rnd() * (1 - Math.cos(te)));
      const dx = Math.sin(phiF), dz = Math.cos(phiF);
      const top = Math.cos(t);
      const r0 = R * (0.14 + rnd() * 0.07) * (0.85 + 0.35 * Math.max(0, top));
      const dist = R * (1.0 + 0.05 * Math.max(0, top));
      const b = new THREE.IcosahedronGeometry(r0, 1);
      b.translate(Math.sin(t) * dx * dist, Math.cos(t) * dist, Math.sin(t) * dz * dist);
      hp2.push(prep(b, true));
    }
  } else if (f.hair === 'long-straight-silver' || f.hair === 'long-straight-blonde') {
    hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, map: hairTexture(f.hair === 'long-straight-blonde' ? 'blonde' : 'silver', hc), side: THREE.DoubleSide });
    const rad = R * 1.04, L = 2.05;
    const tF = thetaFor(hairY, rad);
    const tEnd = (phiF) => { const a = Math.abs(phiF); const g = smooth(0.5, 0.9, a); return tF + (Math.PI / 2 + L - tF) * g; };
    hp2.push(prep(hairShell({ rad, tEnd, tMaxRef: Math.PI / 2 + L, flare: 0.14, part: true, scallop: { amp: 0.03, freq: 7, seed } }), true));
  } else if (f.hair === 'slicked-back-saltpepper' || f.hair === 'slicked-back-dark') {
    hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, map: hairTexture(f.hair === 'slicked-back-dark' ? 'dark' : 'saltpepper', hc), side: THREE.DoubleSide });
    const rad = R * 1.05;
    const tEnd = keyEdge(rad, [[0, 'F'], [0.45, 'F'], [0.8, 0.22], [1.12, -0.12], [1.32, -0.2], [1.5, 0.04], [1.8, 0.04], [2.15, -0.38], [Math.PI, -0.62]]);
    const g = hairShell({ rad, tEnd, volume: 0.07, scallop: { amp: 0.015, freq: 12, seed } });
    g.scale(1.0, 1.0, 1.05); g.translate(0, 0, -R * 0.03);
    // swept-back quiff volume on top/front
    const q = new THREE.SphereGeometry(R * 0.62, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    q.scale(1.15, 0.55, 1.2); q.translate(0, R * 0.76, R * 0.1);
    hp2.push(prep(q, true));
    hp2.push(prep(g, true));
  } else if (f.hair === 'short-crop') {
    hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, map: hairTexture('crop', 0x231d1a), side: THREE.DoubleSide });
    const rad = R * 1.035;
    const tEnd = keyEdge(rad, [[0, 'F'], [0.4, 'F'], [0.78, 0.26], [1.12, -0.05], [1.3, -0.12], [1.48, 0.06], [1.8, 0.06], [2.2, -0.3], [Math.PI, -0.48]]);
    hp2.push(prep(hairShell({ rad, tEnd, volume: 0.035, scallop: { amp: 0.02, freq: 16, seed } }), true));
  } else {
    hairMat = new THREE.MeshStandardMaterial({ color: hc, roughness: 0.6, side: THREE.DoubleSide });
    hp2.push(prep(hairShell({ rad: R * 1.04, tEnd: edgeFn(R * 1.04, 0, -R * 0.5) }), true));
  }
  const hair = new THREE.Mesh(mergeGeometries(hp2), hairMat); head.add(hair); meshes.push(hair); hairMeshes.push(hair);

  // accessories
  const acc = { gold: [], black: [] };
  const surf = (u, v, off) => { const p = fm.toHead(u, v); const z = Math.sqrt(Math.max(0, (R * 1.0) ** 2 - p.x * p.x - p.y * p.y)); const n = new THREE.Vector3(p.x, p.y, z).normalize(); return { pos: new THREE.Vector3(p.x, p.y, z).addScaledVector(n, off), n }; };
  if (f.glasses) {
    const lenses = [cal.lensL || [0.28, cal.eyeV + 0.02, 0.18, 0.1], cal.lensR || [0.72, cal.eyeV + 0.02, 0.18, 0.1]];
    const centers = [];
    for (const [u, v, ru, rv] of lenses) {
      const { pos, n } = surf(u, v, R * 0.07);
      const rx = ru * fm.Wf * R / HEAD_SCALE.x, ry = rv * fm.Hf * R / HEAD_SCALE.y;
      const t = new THREE.TorusGeometry(1, 0.11, 6, 28); t.scale(rx, ry, rx);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), n.clone().multiplyScalar(-1), new THREE.Vector3(0, 1, 0));
      t.applyMatrix4(m); t.translate(pos.x, pos.y, pos.z);
      acc.black.push(prep(t)); centers.push({ pos, rx });
    }
    // bridge
    const a = centers[0].pos.clone().add(new THREE.Vector3(centers[0].rx * 0.98, R * 0.02, 0));
    const b = centers[1].pos.clone().add(new THREE.Vector3(-centers[1].rx * 0.98, R * 0.02, 0));
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.z += R * 0.03;
    acc.black.push(prep(tubeAlong([a, mid, b], R * 0.025, false, 10)));
    // temples back to the ears
    for (const [i, s] of [[0, -1], [1, 1]]) {
      const c = centers[i].pos.clone().add(new THREE.Vector3(s * centers[i].rx, 0, -R * 0.02));
      const e = new THREE.Vector3(s * R * 1.0, c.y + R * 0.02, -R * 0.1);
      const m2 = new THREE.Vector3(s * R * 0.99, c.y + R * 0.03, (c.z + e.z) * 0.55);
      acc.black.push(prep(tubeAlong([c, m2, e], R * 0.028, false, 10)));
    }
  }
  if (f.earrings === 'gold-hoops') {
    for (const s of [-1, 1]) {
      const t = new THREE.TorusGeometry(R * 0.11, R * 0.022, 8, 20); t.rotateY(Math.PI / 2 + s * 0.4);
      t.translate(s * R * 0.9, -R * 0.42, R * 0.33); acc.gold.push(prep(t));
    }
  }
  if (f.earrings === 'small-left') {
    const t = new THREE.TorusGeometry(R * 0.05, R * 0.016, 6, 14); t.rotateY(Math.PI / 2);
    t.translate(R * 1.02, -R * 0.37, -R * 0.05); acc.gold.push(prep(t));
  }
  if (acc.black.length) { const m = new THREE.Mesh(mergeGeometries(acc.black), glassesMat()); head.add(m); meshes.push(m); }
  if (acc.gold.length) { const m = new THREE.Mesh(mergeGeometries(acc.gold), goldMat()); head.add(m); meshes.push(m); }
  for (const m of meshes) deformHeadGeo(m.geometry);
  return { meshes, hair: hairMeshes, face, fm };
}

function buildBotHead(ch, head) {
  const R = HEAD_R, meshes = [];
  const helmMat = new THREE.MeshPhysicalMaterial({ color: ch.helmetColor ?? 0xffffff, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, envMap: envTexture(), envMapIntensity: 0.7 });
  const helm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.1, 28, 18), helmMat); meshes.push(helm); head.add(helm);
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x141c30, roughness: 0.06, metalness: 0.7, envMap: envTexture(), envMapIntensity: 1.5 });
  const visor = new THREE.SphereGeometry(R * 1.125, 36, 12, Math.PI / 2 - 0.95, 1.9, 1.18, 0.62);
  const vm = new THREE.Mesh(visor, visorMat); meshes.push(vm); head.add(vm);
  // stripes over the top + chin guard rim
  const sp = [];
  for (const ph of [Math.PI / 2, Math.PI * 1.5]) { const g = new THREE.SphereGeometry(R * 1.112, 4, 18, ph - 0.11, 0.22, 0.05, ph < 3 ? 1.1 : 2.4); sp.push(prep(g)); }
  const rim = new THREE.TorusGeometry(R * 1.03, R * 0.05, 8, 40); rim.rotateX(Math.PI / 2 - 0.25); rim.translate(0, -R * 0.62, -R * 0.06); sp.push(prep(rim));
  const sm = new THREE.Mesh(mergeGeometries(sp), paintMat(ch.kartAccent ?? 0xffffff)); meshes.push(sm); head.add(sm);
  return { meshes, hair: [], face: null };
}

// ---------------------------------------------------------------------------
// Human body with realistic adult proportions (seated kart driver + standing podium driver share it).
// Reference stature S0 = 1.98 (≈ 7.5 heads; head ≈ 0.24 wide). Everything below is in S0 units and is
// scaled by k = S / S0. Torso = loft of super-elliptic rings along the spine (pelvis → waist → chest → neck),
// tapered lathe limbs, deltoid caps, collar, suit stripes, harness, gloves and boots.
const S0 = 1.98;
const BODY = {
  // [t along the spine from the hip-joint line, half width, half depth, forward offset]
  rings: [
    [-0.125, 0.10, 0.075, -0.01], [-0.095, 0.155, 0.112, -0.016], [-0.04, 0.182, 0.128, -0.014], [0.03, 0.186, 0.128, -0.008],
    [0.11, 0.172, 0.115, 0.0], [0.2, 0.156, 0.104, 0.006], [0.29, 0.163, 0.11, 0.012], [0.38, 0.18, 0.121, 0.018],
    [0.46, 0.194, 0.126, 0.018], [0.525, 0.2, 0.12, 0.01], [0.57, 0.19, 0.104, -0.002], [0.605, 0.155, 0.085, -0.01],
    [0.628, 0.105, 0.07, -0.012], [0.642, 0.068, 0.058, -0.01], [0.65, 0.05, 0.05, -0.01],
  ],
  shoulderX: 0.18, shoulderT: 0.565, neckT: 0.64, hipX: 0.094,
  upper: 0.335, fore: 0.29, grip: 0.07,
  thighR: [[0, 0.092], [0.12, 0.096], [0.5, 0.083], [0.85, 0.067], [1, 0.06]],
  shinR: [[0, 0.06], [0.18, 0.063], [0.35, 0.061], [0.75, 0.046], [1, 0.042]],
  upperR: [[0, 0.05], [0.2, 0.054], [0.6, 0.049], [1, 0.043]],
  foreR: [[0, 0.046], [0.22, 0.05], [0.65, 0.041], [1, 0.035]],
};
const SUPER_E = 2 / 2.7;
function torsoRing(k, t) { // interpolated ring at spine param t (already × k)
  const R = BODY.rings;
  if (t <= R[0][0] * k) return R[0].map(v => v * k);
  for (let i = 1; i < R.length; i++) if (t <= R[i][0] * k) {
    const a = R[i - 1], b = R[i], u = (t / k - a[0]) / (b[0] - a[0]);
    return a.map((v, j) => (v + (b[j] - v) * u) * k);
  }
  return R[R.length - 1].map(v => v * k);
}
// point on the torso surface in torso-local coords (x = left, y = spine, z = front); a = 0 front, ±π/2 sides
function torsoLocal(k, t, a, off = 0, out = new THREE.Vector3()) {
  const [, hw, hd, dz] = torsoRing(k, t);
  const s = Math.sin(a), c = Math.cos(a);
  const sx = Math.sign(s) * Math.pow(Math.abs(s), SUPER_E), cz = Math.sign(c) * Math.pow(Math.abs(c), SUPER_E);
  const nx = sx / hw, nz = cz / hd, nl = Math.hypot(nx, nz) || 1;
  return out.set(sx * hw + nx / nl * off, t, cz * hd + dz + nz / nl * off);
}
function torsoGeometry(k, N = 26) {
  const R = BODY.rings, pos = [], idx = [];
  for (const [t] of R) for (let j = 0; j < N; j++) { const p = torsoLocal(k, t * k, j / N * Math.PI * 2); pos.push(p.x, p.y, p.z); }
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < N; j++) {
    const a = i * N + j, b = i * N + (j + 1) % N, c = (i + 1) * N + (j + 1) % N, d = (i + 1) * N + j;
    idx.push(a, b, c, a, c, d);
  }
  const bot = pos.length / 3; { const r = torsoRing(k, R[0][0] * k); pos.push(0, R[0][0] * k - 0.02 * k, r[3]); }
  const top = pos.length / 3; { const r = torsoRing(k, R[R.length - 1][0] * k); pos.push(0, R[R.length - 1][0] * k + 0.01 * k, r[3]); }
  const L = (R.length - 1) * N;
  for (let j = 0; j < N; j++) { idx.push(bot, (j + 1) % N, j); idx.push(top, L + j, L + (j + 1) % N); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// tapered limb from a to b; prof = [[t 0..1, radius], ...]; rounded ends
function limbGeo(a, b, prof, k = 1, radial = 12) {
  const L = a.distanceTo(b), r0 = prof[0][1] * k, r1 = prof[prof.length - 1][1] * k, pts = [];
  for (let i = 0; i < 4; i++) { const th = -Math.PI / 2 + i / 4 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, r0 * Math.cos(th)), r0 * Math.sin(th) * 0.8)); }
  for (const [t, r] of prof) pts.push(new THREE.Vector2(r * k, t * L));
  for (let i = 1; i <= 4; i++) { const th = i / 4 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.cos(th)), L + r1 * Math.sin(th) * 0.8)); }
  const g = new THREE.LatheGeometry(pts, radial);
  g.deleteAttribute('uv');
  const d = b.clone().sub(a); if (d.lengthSq() > 1e-12) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
function bootGeo(ankle, dir, k) { // racing boot: rounded box from the heel forward along dir (+ sole)
  const g = rbox(0.112 * k, 0.105 * k, 0.29 * k, 0.045 * k);
  g.translate(0, -0.02 * k, 0.085 * k);
  const m = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); m.setPosition(ankle);
  g.applyMatrix4(m); return g;
}
// two-bone IK: shoulder S → target T; writes elbow / wrist (wrist = clamped target)
const _ikD = new THREE.Vector3(), _ikP = new THREE.Vector3();
function solveIK(S, T, L1, L2, pole, elbow, wrist) {
  _ikD.subVectors(T, S); let dist = _ikD.length();
  const maxR = L1 + L2 - 0.002; if (dist > maxR) { _ikD.multiplyScalar(maxR / dist); dist = maxR; }
  if (dist < 0.05) { _ikD.set(0, -0.05, 0); dist = 0.05; }
  const n = _ikD.normalize();
  const x = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
  _ikP.copy(pole).addScaledVector(n, -pole.dot(n)); if (_ikP.lengthSq() < 1e-8) _ikP.set(1, 0, 0); _ikP.normalize();
  elbow.copy(S).addScaledVector(n, x).addScaledVector(_ikP, h);
  wrist.copy(S).addScaledVector(n, dist);
}
// glove = cartoon hand (fingers) + gauntlet cuff. Local +Y = fingers.
let _gloveGeo = null;
function getGloveGeo() {
  if (_gloveGeo) return _gloveGeo;
  const cuff = new THREE.CylinderGeometry(0.047, 0.042, 0.075, 12, 1, false); cuff.translate(0, -0.075, 0); cuff.deleteAttribute('uv');
  const rim = new THREE.TorusGeometry(0.047, 0.008, 4, 12); rim.rotateX(Math.PI / 2); rim.translate(0, -0.112, 0); rim.deleteAttribute('uv');
  _gloveGeo = mergeGeometries([prep(getHandGeo()), prep(cuff), prep(rim)], false);
  _sharedGeos.set('glove', _gloveGeo);
  return _gloveGeo;
}
// arm segment geometries (along +Y, unit = segment length L), cached per k
function armGeos(k) {
  const key = 'arm' + k.toFixed(3);
  if (_sharedGeos.has(key + 'u')) return { upper: _sharedGeos.get(key + 'u'), fore: _sharedGeos.get(key + 'f') };
  const o = new THREE.Vector3();
  const upper = limbGeo(o, new THREE.Vector3(0, BODY.upper * k, 0), BODY.upperR, k, 12);
  const fore = limbGeo(o, new THREE.Vector3(0, BODY.fore * k, 0), BODY.foreR, k, 12);
  _sharedGeos.set(key + 'u', upper); _sharedGeos.set(key + 'f', fore);
  return { upper, fore };
}

// Static body geometry for a pose. P = { k, hip, spine (unit), fwd (unit ⟂ spine), knee:[x,y,z], ankle:[x,y,z], foot:[x,y,z] }
// Returns geometry lists by material + joint positions (all in the frame where hip = P.hip).
function buildBodyParts(P, opts = {}) {
  const k = P.k, X = new THREE.Vector3(1, 0, 0);
  const M = new THREE.Matrix4().makeBasis(X, P.spine, P.fwd).setPosition(P.hip);
  const W = (v) => v.clone().applyMatrix4(M);               // torso-local → frame
  const N = (v) => v.clone().transformDirection(M);
  const out = { suit: [], legs: [], accent: [], dark: [], sole: [], harness: [], gold: [], logo: null };
  const torso = torsoGeometry(k); torso.applyMatrix4(M); out.suit.push(prep(torso));
  // deltoids + trapezius slope
  const shoulders = [];
  for (const s of [-1, 1]) {
    const sh = W(new THREE.Vector3(s * BODY.shoulderX * k, BODY.shoulderT * k, -0.005 * k)); shoulders.push(sh);
    const d = new THREE.SphereGeometry(0.054 * k, 14, 10); d.scale(1.0, 0.95, 1.12);
    d.applyMatrix4(new THREE.Matrix4().makeBasis(X, P.spine, P.fwd)); d.translate(sh.x + s * 0.006 * k, sh.y, sh.z); out.suit.push(prep(d));
  }
  // legs (thigh + shin) and boots
  const legs = opts.legsSeparate ? out.legs : out.suit;
  const hips = [], knees = [];
  for (const s of [-1, 1]) {
    const hip = W(new THREE.Vector3(s * BODY.hipX * k, 0, 0));
    const knee = new THREE.Vector3(s * P.knee[0], P.knee[1], P.knee[2]);
    const ankle = new THREE.Vector3(s * P.ankle[0], P.ankle[1], P.ankle[2]);
    legs.push(prep(limbGeo(hip, knee, BODY.thighR, k, 14)), prep(limbGeo(knee, ankle, BODY.shinR, k, 12)));
    const kc = new THREE.SphereGeometry(0.064 * k, 12, 8); kc.translate(knee.x, knee.y, knee.z); legs.push(prep(kc));
    const fd = new THREE.Vector3(...P.foot).normalize();
    out.dark.push(prep(bootGeo(ankle, fd, k)));
    const cuff = new THREE.CylinderGeometry(0.052 * k, 0.05 * k, 0.04 * k, 12, 1, true); cuff.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), knee.clone().sub(ankle).normalize())); cuff.translate(ankle.x, ankle.y + 0.025 * k, ankle.z); out.accent.push(prep(cuff));
    if (opts.sole) { const so = rbox(0.118 * k, 0.03 * k, 0.3 * k, 0.012 * k); so.translate(0, -0.075 * k, 0.085 * k); const m = new THREE.Matrix4().lookAt(fd, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); m.setPosition(ankle); so.applyMatrix4(m); out.sole.push(prep(so)); }
    // outer leg stripe (accent)
    const sideOff = (p, r) => p.clone().add(new THREE.Vector3(s * r, 0, 0));
    out.accent.push(prep(tubeAlong([sideOff(hip.clone().lerp(knee, 0.1), 0.096 * k), sideOff(hip.clone().lerp(knee, 0.5), 0.085 * k), sideOff(knee, 0.066 * k), sideOff(knee.clone().lerp(ankle, 0.4), 0.061 * k), sideOff(ankle.clone().lerp(knee, 0.12), 0.046 * k)], 0.01 * k, false, 20, 4)));
    hips.push(hip); knees.push(knee);
  }
  // suit details: collar, side panels, belt, zip
  const along = (t, a, off) => W(torsoLocal(k, t * k, a, off * k));
  {
    const neck = W(new THREE.Vector3(0, BODY.neckT * k, -0.01 * k));
    const col = new THREE.CylinderGeometry(0.066 * k, 0.074 * k, 0.07 * k, 18, 1, true);
    col.applyMatrix4(new THREE.Matrix4().makeBasis(X, P.spine, P.fwd)); col.translate(neck.x, neck.y + 0.012 * k, neck.z); out.accent.push(prep(col));
    const rim = new THREE.TorusGeometry(0.068 * k, 0.009 * k, 6, 20); rim.rotateX(Math.PI / 2);
    rim.applyMatrix4(new THREE.Matrix4().makeBasis(X, P.spine, P.fwd)); rim.translate(neck.x + P.spine.x * 0.048 * k, neck.y + P.spine.y * 0.048 * k, neck.z + P.spine.z * 0.048 * k); out.accent.push(prep(rim));
  }
  for (const s of [-1, 1]) {
    const pts = []; for (let i = 0; i <= 8; i++) pts.push(along(-0.03 + i * 0.065, s * Math.PI / 2, 0.003));
    out.accent.push(prep(tubeAlong(pts, 0.02 * k, false, 16, 5)));
  }
  { const pts = []; for (let i = 0; i <= 20; i++) pts.push(along(0.045, -Math.PI + i / 20 * Math.PI * 2, 0.006)); out.accent.push(prep(tubeAlong(pts, 0.016 * k, true, 30, 4))); } // belt
  { const pts = []; for (let i = 0; i <= 6; i++) pts.push(along(0.08 + i * 0.085, 0, 0.004)); out.accent.push(prep(tubeAlong(pts, 0.0045 * k, false, 12, 4))); } // zip
  // harness (seated only): shoulder straps + lap belt + buckle
  if (opts.harness) {
    for (const s of [-1, 1]) {
      const pts = [W(new THREE.Vector3(s * 0.1 * k, 0.6 * k, -0.11 * k))];
      for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(along(0.6 - 0.52 * t, s * (0.62 - 0.36 * t), 0.012)); }
      out.harness.push(prep(tubeAlong(pts, 0.019 * k, false, 18, 4)));
    }
    const pts = []; for (let i = 0; i <= 10; i++) pts.push(along(0.06, -1.2 + 2.4 * i / 10, 0.016)); out.harness.push(prep(tubeAlong(pts, 0.02 * k, false, 16, 4)));
    const b = new THREE.CylinderGeometry(0.035 * k, 0.035 * k, 0.014 * k, 14); b.rotateX(Math.PI / 2); const bp = along(0.1, 0, 0.02);
    b.applyMatrix4(new THREE.Matrix4().makeBasis(X, P.spine, P.fwd)); b.translate(bp.x, bp.y, bp.z); out.gold.push(prep(b));
  }
  // chest logo patch (KART DO BETÃO) on the left chest / centre
  {
    const t0 = opts.harness ? 0.37 : 0.39, t1 = t0 + 0.085, a0 = -0.34, a1 = 0.34, NU = 8, NV = 4, pos = [], uv = [], idx = [];
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const p = along(t0 + (t1 - t0) * j / NV, a0 + (a1 - a0) * i / NU, 0.006); pos.push(p.x, p.y, p.z); uv.push(i / NU, j / NV); }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 2, d = a + NU + 1; idx.push(a, d, c, a, c, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    out.logo = g;
  }
  out.shoulders = shoulders;
  out.neck = W(new THREE.Vector3(0, BODY.neckT * k, -0.01 * k));
  out.along = along; out.M = M;
  return out;
}
function mergeList(list) { return list.length ? mergeGeometries(list, false) : null; }

// Seated driver layout (kart body space). GLB kart: seat measured from the model (pan y≈0.16, back z≈-0.37).
const SEAT_GLB = {
  hip: new THREE.Vector3(0, 0.205, -0.30), recline: 0.42, k: 0.9, headK: 0.33,
  knee: [0.19, 0.48, 0.2], ankle: [0.165, 0.215, 0.61], foot: [0, 0.4, 1],
  sw: { pos: new THREE.Vector3(0, 0.562, 0.209), tilt: 0.6, scale: 1.15 },
};
const SEAT_PROC = { // fallback procedural kart
  hip: new THREE.Vector3(0, 0.3, -0.2), recline: 0.2, k: 0.95, headK: 0.34,
  knee: [0.18, 0.5, 0.22], ankle: [0.15, 0.26, 0.62], foot: [0, 0.35, 1],
  sw: { pos: new THREE.Vector3(0, 0.66, 0.24), tilt: 0.55, scale: 1.1 },
};
function headOffset(hk) { return new THREE.Vector3(0, 0.19 * hk / 0.35, 0.055 * hk / 0.35); }

function buildDriver(ch, L, S) {
  const driver = new THREE.Group(); driver.name = 'driver';
  const human = !!ch.faceUrl;
  const meshes = [], own = [];
  let skinColor = new THREE.Color(ch.skinColor ?? 0xd0a080);
  let faceEntry = null;
  if (human) { faceEntry = getFace(ch); if (faceEntry.ready) skinColor = faceEntry.skin.clone(); }
  const skin = skinMat(skinColor); own.push(skin);
  const faceMaterial = human ? new THREE.MeshStandardMaterial({ map: faceEntry.texture, roughness: 0.62, metalness: 0, emissiveMap: faceEntry.texture, emissive: new THREE.Color(FACE_LIFT, FACE_LIFT, FACE_LIFT) }) : null;
  if (faceMaterial) own.push(faceMaterial);
  const onFace = (e) => { skin.color.copy(e.skin); skin.emissive.copy(e.skin).multiplyScalar(FACE_LIFT); };
  if (human && !faceEntry.ready) faceEntry.listeners.push(onFace);
  const k = S.k;
  const spine = new THREE.Vector3(0, Math.cos(S.recline), -Math.sin(S.recline));
  const fwd = new THREE.Vector3(0, Math.sin(S.recline), Math.cos(S.recline));
  // geometry is built with the hip at the origin (driver group sits at S.hip, leans around it)
  const key = 'seat' + (S === SEAT_GLB ? 'G' : 'P');
  let G = _sharedGeos.get(key + '-geo');
  const origin = new THREE.Vector3();
  const rel = (a) => [a[0], a[1] - S.hip.y, a[2] - S.hip.z];
  const P = { k, hip: origin, spine, fwd, knee: rel(S.knee), ankle: rel(S.ankle), foot: S.foot };
  const parts = buildBodyParts(P, { harness: true });
  if (!G) {
    G = { suit: mergeList(parts.suit), accent: mergeList(parts.accent), dark: mergeList(parts.dark), harness: mergeList(parts.harness), gold: mergeList(parts.gold), logo: parts.logo };
    for (const [n, g] of Object.entries(G)) if (g) _sharedGeos.set(key + '-' + n, g);
    _sharedGeos.set(key + '-geo', G);
  } else { for (const l of ['suit', 'accent', 'dark', 'harness', 'gold']) parts[l].forEach(g => g.dispose()); parts.logo.dispose(); }
  // racing suit in the character's shirt colour (satin), accent colour for collar / stripes / pads
  let suitCol = new THREE.Color(ch.shirtColor ?? 0x444444);
  { const hs = {}, hk = {}; suitCol.getHSL(hs); new THREE.Color(ch.skinColor ?? 0xd0a080).getHSL(hk);
    if (Math.abs(hs.h - hk.h) < 0.06 && Math.abs(hs.l - hk.l) < 0.2 && hs.s > 0.15 && ch.kartColor != null) suitCol = new THREE.Color(ch.kartColor); }
  const shirt = new THREE.MeshPhysicalMaterial({ color: suitCol, roughness: 0.6, metalness: 0, sheen: 0.6, sheenRoughness: 0.5, sheenColor: suitCol.clone().lerp(new THREE.Color(1, 1, 1), 0.35), emissive: suitCol.clone().multiplyScalar(0.04) });
  const accentMat = new THREE.MeshStandardMaterial({ color: human ? (ch.accentColor ?? 0x333333) : (ch.kartAccent ?? 0xffffff), roughness: 0.5 });
  own.push(shirt, accentMat);
  const gloveMat = mat('glove', () => new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.55 }));
  const logoMat = mat('sd-logo', () => new THREE.MeshStandardMaterial({ map: chestLogoTexture(), alphaTest: 0.5, transparent: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  const add = (g, m, parent = driver) => { if (!g) return null; const o = new THREE.Mesh(g, m); parent.add(o); meshes.push(o); return o; };
  add(G.suit, shirt); add(G.accent, accentMat); add(G.dark, gloveMat); add(G.harness, paintMat(L.mech)); add(G.gold, goldMat()); add(G.logo, logoMat);
  // necklace over the collar
  const f = ch.features || {};
  if (f.necklace) {
    const pts = []; for (let i = 0; i <= 16; i++) { const a = -0.95 + 1.9 * i / 16; pts.push(parts.along(0.6 - 0.045 * Math.cos(a * 1.4) ** 2, a, 0.012)); }
    const g = tubeAlong(pts, (f.necklace === 'gold' ? 0.005 : 0.0035) * k, false, 24, 4); own.push(g); add(g, goldMat());
  }
  // neck (skin) + head on a bobble pivot at the base of the neck
  const headPivot = new THREE.Group(); headPivot.position.copy(parts.neck); driver.add(headPivot);
  const hOff = headOffset(S.headK);
  const neckGeo = sharedGeo('neck' + S.headK, () => limbGeo(new THREE.Vector3(0, -0.04 * k, -0.005), new THREE.Vector3(0, hOff.y * 0.72, hOff.z * 0.4), [[0, 0.066], [0.6, 0.06], [1, 0.058]], k, 12));
  add(neckGeo, skin, headPivot);
  const head = new THREE.Group(); head.position.copy(hOff); head.scale.copy(HEAD_SCALE).multiplyScalar(S.headK);
  headPivot.add(head);
  const H = human ? buildHumanHead(ch, head, { skin, face: faceMaterial }) : buildBotHead(ch, head);
  meshes.push(...H.meshes);
  for (const m of H.meshes) { if (!_isSharedGeo(m.geometry)) own.push(m.geometry); if (!_isShared(m.material) && !own.includes(m.material)) own.push(m.material); }
  // arms (upper + fore, two-bone IK every frame) + gloves
  const AG = armGeos(k);
  const uppers = [], fores = [], hands = [];
  for (let i = 0; i < 2; i++) {
    uppers.push(add(AG.upper, shirt)); fores.push(add(AG.fore, shirt));
    const h = add(getGloveGeo(), gloveMat); const hk = 0.95 * k; h.scale.set(i === 0 ? hk : -hk, hk, hk); hands.push(h);
  }
  return { driver, headPivot, head, meshes, own, uppers, fores, hands, shoulders: parts.shoulders, hair: H.hair, skin, human, faceEntry, onFace,
    L1: BODY.upper * k, L2: BODY.fore * k, grip: BODY.grip * k, k, headK: S.headK, hOff };
}

// ---------------------------------------------------------------------------
const _starCol = new THREE.Color();
const _sharedGeos = new Map(); // kart body / wheel / hand / body-part geometries shared by every kart (never disposed per kart)
function sharedGeo(key, make) { if (!_sharedGeos.has(key)) _sharedGeos.set(key, make()); return _sharedGeos.get(key); }
function _isSharedGeo(g) { for (const v of _sharedGeos.values()) if (v === g) return true; return false; }
const _sharedTex = new Set(); // GLB textures (shared by all karts)
function carbonMat() { return mat('carbon', () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: carbonTexture(), normalMap: carbonNormalTexture(), normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.42, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, envMap: envTexture(), envMapIntensity: 0.6 })); }
// Materials ship with the small built-in studio env map (menu / showroom). When the kart is in a scene that has
// its own scene.environment (PMREM sky on the tracks), drop the per-material envMap so PBR reflects the real sky.
function syncEnvMaps(root, useScene) {
  const env = useScene ? null : envTexture();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || !('envMap' in m) || m.isMeshBasicMaterial) continue;
      if (m.userData.studioEnv === undefined) m.userData.studioEnv = !!m.envMap;
      if (!m.userData.studioEnv) continue;
      if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; }
    }
  });
}
function darkMetalMat() { return mat('darkmetal', () => new THREE.MeshStandardMaterial({ color: 0x30333b, roughness: 0.36, metalness: 0.75, envMap: envTexture(), envMapIntensity: 0.9 })); }
function hoseMat() { return mat('hose', () => new THREE.MeshStandardMaterial({ color: 0x2f7dff, roughness: 0.2, metalness: 0.85, envMap: envTexture(), envMapIntensity: 1.2 })); }
function seatMat() { return mat('seat', () => new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.55, metalness: 0.1, envMap: envTexture(), envMapIntensity: 0.35 })); }
function rimBlackMat() { return mat('rimblack', () => new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.28, metalness: 0.7, envMap: envTexture(), envMapIntensity: 0.9 })); }
function ledMat(hex) { return mat('led' + hex, () => new THREE.MeshBasicMaterial({ color: hex, toneMapped: false })); }

// ---------------------------------------------------------------------------
// Realistic kart: optimised Meshy GLB (assets/kart.glb, built by tests/tools/build_kart_glb.mjs from
// ref/kart_meshy_original.glb: baked driver + steering wheel removed, wheels split into 4 nodes, game units:
// nose +Z, wheels on y = 0). ONE shared geometry set + ONE shared base/ORM texture pair for every kart; each kart
// only owns a recolour material (shader tint keyed by the texel colour: red paint → kartColor, white panels →
// panel colour, yellow plate → plate colour), a small decal texture (race numbers / name) and LED materials.
const KART_GLB_URL = new URL('../assets/kart.gltf.json', import.meta.url).href;
const GLB = { // measured on the built asset (game units)
  wheelR: { f: 0.161, r: 0.177 },
  exhaust: [new THREE.Vector3(-0.205, 0.285, -1.06)],
  led: { x: 0.772, y: 0.152, z0: -0.33, z1: 0.27 },
};
let _glb = null, _glbPromise = null;
export const kartModelInfo = { loaded: false, loadMs: 0, error: null, decals: {} };
export function loadKartModel() {
  if (_glbPromise) return _glbPromise;
  const t0 = performance.now();
  // The model ships as .gltf JSON with the binary buffer embedded as base64 (the artifact host does not serve .glb).
  // Re-pack it into a GLB in memory so GLTFLoader never has to fetch() a data: URI (blocked by CSP on some hosts).
  _glbPromise = fetch(KART_GLB_URL).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((json) => {
    const buf0 = json.buffers && json.buffers[0];
    if (!buf0 || (!buf0.x_file && !(buf0.uri && buf0.uri.startsWith('data:')))) return new GLTFLoader().loadAsync(KART_GLB_URL);
    const rel = (f) => new URL(f, KART_GLB_URL).href;
    // geometry: base64 text file (or legacy embedded data: URI); textures: separate image files patched into the buffer
    const b64P = buf0.x_file ? fetch(rel(buf0.x_file)).then((r) => r.text()) : Promise.resolve(buf0.uri.slice(buf0.uri.indexOf(',') + 1));
    const imgP = Promise.all((json.images || []).map((im) => im.x_file ? fetch(rel(im.x_file)).then((r) => r.arrayBuffer()) : null));
    return Promise.all([b64P, imgP]).then(([b64, imgs]) => {
    const bs = atob(b64.trim()), bin = new Uint8Array(bs.length);
    for (let i = 0; i < bs.length; i++) bin[i] = bs.charCodeAt(i);
    (json.images || []).forEach((im, i) => { if (imgs[i]) { const bv = json.bufferViews[im.bufferView]; bin.set(new Uint8Array(imgs[i]), bv.byteOffset || 0); } delete im.x_file; });
    delete buf0.uri; delete buf0.x_file;
    let jb = new TextEncoder().encode(JSON.stringify(json));
    const jPad = (4 - (jb.length % 4)) % 4, bPad = (4 - (bin.length % 4)) % 4;
    const total = 12 + 8 + jb.length + jPad + 8 + bin.length + bPad;
    const out = new ArrayBuffer(total), dv = new DataView(out), u8 = new Uint8Array(out);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jb.length + jPad, true); dv.setUint32(16, 0x4E4F534A, true); u8.set(jb, 20); u8.fill(0x20, 20 + jb.length, 20 + jb.length + jPad);
    let o = 20 + jb.length + jPad;
    dv.setUint32(o, bin.length + bPad, true); dv.setUint32(o + 4, 0x004E4942, true); u8.set(bin, o + 8);
    // force <img>-based texture decoding: ImageBitmapLoader fetch()es blob: URLs, which connect-src CSP blocks
    const cib = self.createImageBitmap;
    try { self.createImageBitmap = undefined; return new GLTFLoader().parseAsync(out, ''); }
    finally { self.createImageBitmap = cib; }
    });
  }).then((gltf) => {
    const out = { wheels: {} };
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name === 'body') { out.body = o.geometry; out.srcMat = o.material; }
      else if (o.name === 'body_lod1') { out.bodyLod = o.geometry; out.lodSrcMat = o.material; }
      else if (o.name.startsWith('wheel_')) out.wheels[o.name.slice(6)] = { geo: o.geometry, pos: o.position.clone() };
    });
    if (!out.body || Object.keys(out.wheels).length !== 4) throw new Error('kart.glb: unexpected structure');
    const sm = out.srcMat;
    out.map = sm.map; out.orm = sm.roughnessMap || sm.metalnessMap || null;
    for (const t of [out.map, out.orm]) if (t) { t.anisotropy = 4; _sharedTex.add(t); }
    _sharedGeos.set('glb-body', out.body);
    if (out.bodyLod) { _sharedGeos.set('glb-body-lod1', out.bodyLod); out.lodSrcMat.dispose(); }
    for (const [k, w] of Object.entries(out.wheels)) _sharedGeos.set('glb-wheel-' + k, w.geo);
    out.decals = buildDecalGeometry(out.body); _sharedGeos.set('glb-decals', out.decals);
    sm.dispose();
    _glb = out;
    kartModelInfo.loaded = true; kartModelInfo.loadMs = performance.now() - t0;
    return out;
  }).catch((e) => { kartModelInfo.error = String(e && e.message || e); console.warn('[characters] kart.glb failed, using the procedural kart', e); return null; });
  return _glbPromise;
}

// shader recolour (shared program for all karts: only uniforms differ)
const RECOLOR_GLSL = `
{
  vec3 c = diffuseColor.rgb;
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float sat = (mx - mn) / max(mx, 1e-4);
  float red = smoothstep(0.55, 0.8, 1.0 - max(c.g, c.b) / max(c.r, 1e-4)) * smoothstep(0.02, 0.07, c.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, uPaint * clamp(c.r / 0.6, 0.0, 1.35), red);
  float yel = smoothstep(0.6, 0.85, 1.0 - c.b / max(min(c.r, c.g), 1e-4)) * smoothstep(0.7, 0.85, c.g / max(c.r, 1e-4)) * smoothstep(0.12, 0.25, c.g);
  diffuseColor.rgb = mix(diffuseColor.rgb, uPlate * clamp(c.g / 0.7, 0.0, 1.2), yel);
  float wht = smoothstep(0.38, 0.6, mn) * (1.0 - smoothstep(0.1, 0.22, sat));
  diffuseColor.rgb = mix(diffuseColor.rgb, uPanel * clamp(mx / 0.78, 0.6, 1.08), wht);
}`;
function applyRecolor(m, U) {
  m.userData.recolorU = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uPaint;\nuniform vec3 uPanel;\nuniform vec3 uPlate;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + RECOLOR_GLSL);
  };
  m.customProgramCacheKey = () => 'kart-recolor-1';
  return m;
}

// Decals (race number plates / side panels): conformed copies of the body triangles inside a box, offset along
// the normal; UVs into a 1024×512 per-kart canvas. c = box centre, n = outward normal, u = reader's right.
const DECALS = [
  { id: 'sideL', c: [0.7, 0.228, 0.0], n: [1, 0, 0], u: [0, 0, -1], w: 0.48, h: 0.12, cell: [0, 0, 512, 128] },
  { id: 'sideR', c: [-0.7, 0.222, 0.19], n: [-1, 0, 0], u: [0, 0, 1], w: 0.27, h: 0.0675, cell: [512, 0, 512, 128], d: 0.645 },
  { id: 'plate', c: [0, 0.553, 0.47], n: [0, 0.887, 0.463], u: [1, 0, 0], w: 0.3, h: 0.3, cell: [0, 128, 256, 256] },
  { id: 'rear', c: [0, 0.45, -0.46], n: [0, 0.17, -0.985], u: [-1, 0, 0], w: 0.26, h: 0.26, cell: [256, 128, 256, 256] },
  { id: 'frontL', c: [0.37, 0.214, 0.925], n: [0.15, 0.9, 0.42], u: [0.87, 0, -0.5], w: 0.52, h: 0.13, cell: [512, 128, 512, 128] },
  { id: 'frontR', c: [-0.3, 0.216, 0.945], n: [-0.12, 0.9, 0.42], u: [0.87, 0, 0.5], w: 0.52, h: 0.13, cell: [512, 256, 512, 128] },
];
const DECAL_W = 1024, DECAL_H = 512;
function buildDecalGeometry(src) {
  const pos = src.attributes.position, nor = src.attributes.normal, index = src.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const vi = (t, k) => (index ? index.getX(t * 3 + k) : t * 3 + k);
  const P = [], N = [], UV = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (const D of DECALS) {
    const C = new THREE.Vector3(...D.c), n = new THREE.Vector3(...D.n).normalize();
    const u = new THREE.Vector3(...D.u); u.addScaledVector(n, -u.dot(n)).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    // candidate triangles: facing n, overlapping the box; keep only the outermost layer
    const cand = [];
    let dMax = -Infinity;
    for (let t = 0; t < triCount; t++) {
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let k2 = 0; k2 < 3; k2++) { p.fromBufferAttribute(pos, vi(t, k2)).sub(C); const pu = p.dot(u), pv = p.dot(v); u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); v0 = Math.min(v0, pv); v1 = Math.max(v1, pv); }
      if (u1 < -D.w / 2 || u0 > D.w / 2 || v1 < -D.h / 2 || v0 > D.h / 2) continue;
      a.fromBufferAttribute(pos, vi(t, 0)); b.fromBufferAttribute(pos, vi(t, 1)); c.fromBufferAttribute(pos, vi(t, 2));
      fn.subVectors(b, a).cross(q.subVectors(c, a)); const area = fn.length(); if (area < 1e-10) continue; fn.divideScalar(area);
      if (fn.dot(n) < 0.3) continue;
      const d = (a.dot(n) + b.dot(n) + c.dot(n)) / 3;
      cand.push([t, d, area]);
    }
    // the decal goes on the depth layer that covers the most area inside the box (skips bumpers / tubes in front)
    const bins = new Map();
    for (const [, d, ar] of cand) { const k2 = Math.round(d / 0.02); bins.set(k2, (bins.get(k2) || 0) + ar); }
    // smoothed area per depth bin; take the OUTERMOST layer that still has a good share of the area
    const tots = [...bins.keys()].map((k2) => [k2, bins.get(k2) + (bins.get(k2 - 1) || 0) * 0.5 + (bins.get(k2 + 1) || 0) * 0.5]);
    const maxT = Math.max(...tots.map(t2 => t2[1]));
    let best = 0; tots.sort((x2, y2) => y2[0] - x2[0]); for (const [k2, tt] of tots) if (tt >= maxT * (D.share ?? 0.3)) { best = k2; break; }
    dMax = D.d ?? best * 0.02; // (explicit depth where the automatic pick is ambiguous)
    const [cx, cy, cw, ch] = D.cell;
    let count = 0;
    for (const [t, d] of cand) {
      if (d < dMax - (D.depth ?? 0.06) || d > dMax + 0.05) continue;
      // clip the triangle against the 4 box planes (Sutherland–Hodgman in the decal's u/v frame)
      let poly = [0, 1, 2].map((k2) => { const i = vi(t, k2); const pp = new THREE.Vector3().fromBufferAttribute(pos, i), nn = new THREE.Vector3().fromBufferAttribute(nor, i); const r = pp.clone().sub(C); return { p: pp, n: nn, u: r.dot(u), v: r.dot(v) }; });
      for (const [key, sign, lim] of [['u', 1, D.w / 2], ['u', -1, D.w / 2], ['v', 1, D.h / 2], ['v', -1, D.h / 2]]) {
        const outP = [];
        for (let i = 0; i < poly.length; i++) {
          const A = poly[i], B = poly[(i + 1) % poly.length];
          const da = lim - sign * A[key], db = lim - sign * B[key];
          if (da >= 0) outP.push(A);
          if ((da >= 0) !== (db >= 0)) { const f = da / (da - db); outP.push({ p: A.p.clone().lerp(B.p, f), n: A.n.clone().lerp(B.n, f), u: A.u + (B.u - A.u) * f, v: A.v + (B.v - A.v) * f }); }
        }
        poly = outP; if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;
      const emit = (V) => {
        const nn = V.n.clone().normalize(); if (nn.dot(n) < 0) nn.copy(n);
        const w = V.p.clone().addScaledVector(nn, 0.004);
        P.push(w.x, w.y, w.z); N.push(nn.x, nn.y, nn.z);
        UV.push((cx + (V.u / D.w + 0.5) * cw) / DECAL_W, 1 - (cy + (0.5 - V.v / D.h) * ch) / DECAL_H);
      };
      for (let i = 1; i < poly.length - 1; i++) { emit(poly[0]); emit(poly[i]); emit(poly[i + 1]); count++; }
    }
    kartModelInfo.decals[D.id] = count + '@' + dMax.toFixed(2) + '/' + cand.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  return g;
}
function paintDecals(L, ch) {
  const c = mkCanvas(DECAL_W, DECAL_H), x = c.getContext('2d');
  x.clearRect(0, 0, DECAL_W, DECAL_H);
  const panel = colorCss(L.panel), paint = colorCss(L.base), acc = colorCss(L.accent), plate = colorCss(L.plate), ink = '#14151a';
  const numCol = lum(L.base) > 0.75 || lum(L.base) < 0.08 ? (lum(L.accent) > 0.85 ? '#d81f2a' : acc) : paint;
  const feather = (X, Y, W, H, col, fx = 0.1, fy = 0.16) => { // opaque core with soft edges (so the panel seam vanishes)
    x.save(); x.fillStyle = col;
    for (let i = 0; i < 8; i++) { const k = i / 8; x.globalAlpha = 0.16 + k * 0.12; x.beginPath(); x.roundRect(X + W * fx * k * 0.7, Y + H * fy * k * 0.7, W * (1 - fx * k * 1.4), H * (1 - fy * k * 1.4), H * 0.2); x.fill(); }
    x.globalAlpha = 1; x.beginPath(); x.roundRect(X + W * fx * 0.75, Y + H * fy * 0.75, W * (1 - fx * 1.5), H * (1 - fy * 1.5), H * 0.15); x.fill(); x.restore();
  };
  const text = (str, cx, cy, size, fill, stroke, sw, font = NUM_FONT, maxW = 0) => {
    x.save(); x.translate(cx, cy); const k = size / 100; x.scale(k, k);
    x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
    if (maxW) { const m = x.measureText(str).width * k; if (m > maxW) x.scale(maxW / m, 1); }
    if (stroke) { x.lineWidth = sw; x.strokeStyle = stroke; x.lineJoin = 'round'; x.strokeText(str, 0, 4); }
    x.fillStyle = fill; x.fillText(str, 0, 4); x.restore();
  };
  const NAME_FONT = 'italic 900 100px "Lilita One", "Arial Black", Impact, sans-serif';
  // side panels: number box + name, accent slash
  for (const [cx0, cy0] of [[0, 0], [512, 0]]) {
    feather(cx0, cy0, 512, 128, panel, 0.06, 0.12);
    x.save(); x.beginPath(); x.rect(cx0 + 36, cy0 + 22, 440, 84); x.clip();
    x.fillStyle = acc; x.beginPath(); x.moveTo(cx0 + 330, cy0 + 106); x.lineTo(cx0 + 372, cy0 + 22); x.lineTo(cx0 + 476, cy0 + 22); x.lineTo(cx0 + 476, cy0 + 106); x.fill();
    x.fillStyle = paint; x.beginPath(); x.moveTo(cx0 + 352, cy0 + 106); x.lineTo(cx0 + 394, cy0 + 22); x.lineTo(cx0 + 406, cy0 + 22); x.lineTo(cx0 + 364, cy0 + 106); x.fill();
    x.restore();
    x.fillStyle = plate; x.beginPath(); x.roundRect(cx0 + 52, cy0 + 26, 120, 76, 12); x.fill();
    x.lineWidth = 4; x.strokeStyle = ink; x.stroke();
    text(L.number, cx0 + 112, cy0 + 64, 64, lum(L.plate) > 0.5 ? ink : '#ffffff', null, 0);
    text((ch.name || '').toUpperCase(), cx0 + 255, cy0 + 64, 44, ink, null, 0, NAME_FONT, 150);
  }
  // nose number plate (like a real kart plate) and rear plate
  for (const [cx0, cy0, sz] of [[0, 128, 256], [256, 128, 256]]) {
    x.fillStyle = plate; x.beginPath(); x.roundRect(cx0 + 18, cy0 + 30, sz - 36, sz - 60, 34); x.fill();
    x.lineWidth = 8; x.strokeStyle = ink; x.stroke();
    text(L.number, cx0 + sz / 2, cy0 + sz / 2, 150, lum(L.plate) > 0.5 ? ink : '#ffffff', null, 0);
  }
  // front fairing panels: cover the old branding with a clean stripe + "BETÃO"
  for (const [cx0, cy0] of [[512, 128], [512, 256]]) {
    feather(cx0, cy0, 512, 128, panel, 0.06, 0.12);
    x.fillStyle = acc; x.fillRect(cx0 + 40, cy0 + 86, 432, 12);
    x.fillStyle = numCol; x.fillRect(cx0 + 40, cy0 + 100, 432, 6);
    text('KART DO BETÃO', cx0 + 256, cy0 + 56, 40, ink, null, 0, NAME_FONT, 380);
  }
  return c;
}

// Formula-style sim wheel (like the reference photo): carbon plate with 4 hand openings, rubber side grips,
// shift-light row (rpm) above an orange 3-digit speed display, racer name in the middle.
// Local: face in XY plane facing -Z toward the driver, column towards +Z.
const F1W = { w: 0.30, h: 0.165, t: 0.026, x0: -0.15, y0: -0.0825 };
function wheelShape() {
  const w = 0.15, top = 0.068, bot = -0.0825, sh = new THREE.Shape();
  sh.moveTo(-0.118, top + 0.006);
  sh.quadraticCurveTo(0, top + 0.016, 0.118, top + 0.006);           // gently curved top edge
  sh.quadraticCurveTo(w, top + 0.002, w, top - 0.03);                 // top-right corner
  sh.lineTo(w, bot + 0.03); sh.quadraticCurveTo(w, bot, w - 0.03, bot); // right grip down
  sh.lineTo(0.095, bot); sh.quadraticCurveTo(0.082, bot, 0.075, bot + 0.012);
  sh.quadraticCurveTo(0, bot + 0.04, -0.075, bot + 0.012);            // concave bottom
  sh.quadraticCurveTo(-0.082, bot, -0.095, bot);
  sh.lineTo(-w + 0.03, bot); sh.quadraticCurveTo(-w, bot, -w, bot + 0.03);
  sh.lineTo(-w, top - 0.03); sh.quadraticCurveTo(-w, top + 0.002, -0.118, top + 0.006);
  const hole = (cx, cy, rx, ry, flip) => { // rounded "D" openings for the hands
    const h = new THREE.Path(), k = flip ? -1 : 1;
    h.moveTo(cx - k * rx, cy); h.quadraticCurveTo(cx - k * rx, cy + ry, cx, cy + ry); h.quadraticCurveTo(cx + k * rx, cy + ry, cx + k * rx, cy);
    h.quadraticCurveTo(cx + k * rx, cy - ry, cx, cy - ry); h.quadraticCurveTo(cx - k * rx, cy - ry, cx - k * rx, cy);
    return h;
  };
  sh.holes.push(hole(-0.098, 0.022, 0.03, 0.023, false), hole(0.098, 0.022, 0.03, 0.023, true),
                hole(-0.1, -0.046, 0.026, 0.016, false), hole(0.1, -0.046, 0.026, 0.016, true));
  return sh;
}
function f1WheelGeo() {
  return sharedGeo('kart-f1wheel2', () => {
    const parts = [];
    const body = new THREE.ExtrudeGeometry(wheelShape(), { depth: F1W.t, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2, curveSegments: 8 });
    body.translate(0, 0, -F1W.t / 2); body.deleteAttribute('uv'); parts.push(prep(body));
    for (const s of [-1, 1]) { // chunky rubber grips on the outer edges
      const g = new THREE.CapsuleGeometry(0.024, 0.095, 4, 10); g.translate(s * 0.138, -0.012, 0.006); g.deleteAttribute('uv'); parts.push(prep(g));
    }
    const col = new THREE.CylinderGeometry(0.02, 0.02, 0.34, 8); col.rotateX(Math.PI / 2); col.translate(0, 0, 0.17); col.deleteAttribute('uv'); parts.push(prep(col));
    return mergeGeometries(parts);
  });
}
function f1FaceGeo() {
  return sharedGeo('kart-f1face2', () => {
    const g = new THREE.ShapeGeometry(wheelShape(), 10), pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - F1W.x0) / F1W.w, (pos.getY(i) - F1W.y0) / F1W.h);
    g.rotateY(Math.PI); return g;
  });
}
function seg7(x, ch, cx, cy, sz, on, off) { // 7-segment digit
  const S = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' }[ch] ?? '';
  const w = sz * 0.55, h = sz, t = sz * 0.13;
  const seg = { a: [cx - w / 2, cy - h / 2, w, t], d: [cx - w / 2, cy + h / 2 - t, w, t], g: [cx - w / 2, cy - t / 2, w, t],
    f: [cx - w / 2 - t / 2, cy - h / 2 + t / 2, t, h / 2 - t / 2], b: [cx + w / 2 - t / 2, cy - h / 2 + t / 2, t, h / 2 - t / 2],
    e: [cx - w / 2 - t / 2, cy + t / 2, t, h / 2 - t], c: [cx + w / 2 - t / 2, cy + t / 2, t, h / 2 - t] };
  for (const k of 'abcdefg') { x.fillStyle = S.includes(k) ? on : off; const r = seg[k]; x.fillRect(r[0], r[1], r[2], r[3]); }
}
/** wheel face: carbon, buttons, rpm shift lights, orange 3-digit speed, racer name */
function drawDash(cv, d) {
  const x = cv.getContext('2d'), W = cv.width, H = cv.height;
  const px = (u) => u * W, py = (v) => (1 - v) * H; // uv -> canvas
  const mx = (m) => px((m - F1W.x0) / F1W.w), my = (m) => py((m - F1W.y0) / F1W.h); // metres -> canvas
  x.fillStyle = '#121316'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < W; i += 8) for (let j = 0; j < H; j += 8) { x.fillStyle = ((i + j) / 8) % 2 ? '#1b1c21' : '#141519'; x.fillRect(i, j, 8, 4); x.fillStyle = ((i + j) / 8) % 2 ? '#151619' : '#1d1e23'; x.fillRect(i, j + 4, 8, 4); }
  // rubber grips (side areas)
  x.fillStyle = '#2a2b30'; x.fillRect(0, 0, mx(-0.122), H); x.fillRect(mx(0.122), 0, W - mx(0.122), H);
  // shift lights = rpm: 3 orange, 3 red, 3 blue
  const n = 9, lit = Math.round(clamp(d.shift ?? 0, 0, 1) * n), flash = (d.shift ?? 0) > 0.97 && (Math.floor(performance.now() / 90) % 2 === 0);
  for (let i = 0; i < n; i++) {
    const cx = mx(-0.034 + i * 0.0085), cy = my(0.058), on = flash || i < lit;
    const col = flash ? '#45c8ff' : i < 3 ? '#ff8a1a' : i < 6 ? '#ff2626' : '#36c8ff';
    x.beginPath(); x.arc(cx, cy, W * 0.0085, 0, Math.PI * 2); x.fillStyle = on ? col : '#3a1d10'; x.fill();
    if (on) { x.globalAlpha = 0.3; x.beginPath(); x.arc(cx, cy, W * 0.015, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1; }
  }
  // 3-digit speed display (orange 7-segment)
  const dx0 = mx(-0.03), dy0 = my(0.047), dw = mx(0.03) - dx0, dh = my(0.018) - dy0;
  x.fillStyle = '#050505'; x.fillRect(dx0, dy0, dw, dh); x.strokeStyle = '#333'; x.lineWidth = 3; x.strokeRect(dx0, dy0, dw, dh);
  const sp = String(Math.max(0, Math.min(999, Math.round(d.speed ?? 0)))).padStart(3, '0');
  for (let i = 0; i < 3; i++) seg7(x, sp[i], dx0 + dw * (0.2 + i * 0.3), dy0 + dh / 2, dh * 0.72, '#ff7a14', '#2a1408');
  // buttons
  const btn = (bx, by, r, fill, rim) => { x.beginPath(); x.arc(mx(bx), my(by), W * r, 0, Math.PI * 2); x.fillStyle = rim; x.fill(); x.beginPath(); x.arc(mx(bx), my(by), W * r * 0.7, 0, Math.PI * 2); x.fillStyle = fill; x.fill(); };
  for (const s of [-1, 1]) {
    btn(s * 0.1, 0.06, 0.018, '#0d0d0f', '#3a3b40'); btn(s * 0.076, 0.062, 0.018, '#bfc3c8', '#55585e'); btn(s * 0.124, 0.054, 0.016, '#0d0d0f', '#3a3b40');
    btn(s * 0.058, 0.024, 0.014, '#0d0d0f', '#3a3b40'); btn(s * 0.06, -0.064, 0.014, '#0d0d0f', '#3a3b40'); btn(s * 0.022, -0.068, 0.014, '#0d0d0f', '#3a3b40');
  }
  btn(0.058, 0.0, 0.019, '#ff4a1a', '#16171b'); btn(0, -0.048, 0.013, '#c9ccd0', '#4a4d52');
  // racer name where the logo goes
  const name = String(d.name || '').toUpperCase().slice(0, 10);
  let fs = H * 0.13; x.font = `900 ${fs}px "Arial Black", Impact, sans-serif`;
  while (fs > 10 && x.measureText(name).width > mx(0.045) - mx(-0.045)) { fs -= 2; x.font = `900 ${fs}px "Arial Black", Impact, sans-serif`; }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#e9ebee'; x.fillText(name, mx(0), my(-0.012));
}

// steering wheel (local: ring in XY plane, column towards +Z)
function steeringWheelGeo() {
  return sharedGeo('kart-swheel', () => {
    const swp = [];
    const ring = new THREE.TorusGeometry(0.13, 0.017, 8, 32); ring.scale(1, 0.86, 1); swp.push(prep(ring));
    for (const a of [Math.PI * 1.5, 0, Math.PI]) { const sp = rbox(0.11, 0.028, 0.02, 0.01); sp.translate(0.06, 0, 0); sp.rotateZ(a); swp.push(prep(sp)); }
    const hub = new THREE.CylinderGeometry(0.045, 0.045, 0.045, 14); hub.rotateX(Math.PI / 2); swp.push(prep(hub));
    const col = new THREE.CylinderGeometry(0.02, 0.02, 0.34, 8); col.rotateX(Math.PI / 2); col.translate(0, 0, 0.17); swp.push(prep(col));
    for (const s of [-1, 1]) { const grip = new THREE.CylinderGeometry(0.022, 0.022, 0.09, 10); grip.rotateZ(Math.PI / 2 - s * 1.2); grip.translate(s * 0.115, -0.04, 0); swp.push(prep(grip)); }
    return mergeGeometries(swp);
  });
}
let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const cv = mkCanvas(128, 128), x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); _glowTex = new THREE.CanvasTexture(cv); return _glowTex;
}

function buildGlbKart(G, group, body, L, ch, castShadow, opts = {}) {
  const own = [];
  const U = { uPaint: { value: new THREE.Color(L.base) }, uPanel: { value: new THREE.Color(L.panel) }, uPlate: { value: new THREE.Color(L.plate) } };
  // original Meshy paint (no per-racer recolour) — the user asked for the kart exactly as modelled
  const bodyMat = new THREE.MeshStandardMaterial({ map: G.map, roughnessMap: G.orm, metalnessMap: G.orm, metalness: 1, roughness: 1, envMap: envTexture(), envMapIntensity: 0.9 });
  own.push(bodyMat);
  const bm = new THREE.Mesh(G.body, bodyMat); bm.castShadow = castShadow; bm.receiveShadow = true; bm.name = 'kart-body';
  if (G.bodyLod) { // far LOD (≈6.7k tris, vertex colours) — most rivals are > 11 m away in a race
    const lodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25, envMap: envTexture(), envMapIntensity: 0.7 }); own.push(lodMat);
    const lm = new THREE.Mesh(G.bodyLod, lodMat); lm.castShadow = castShadow; lm.receiveShadow = true;
    const lod = new THREE.LOD(); lod.name = 'kart-body-lod'; lod.addLevel(bm, 0); lod.addLevel(lm, opts.lodDistance ?? 11); body.add(lod);
  } else body.add(bm);
  // (no decals, LED strips or underglow: plain original kart)
  // exhaust glow (boost)
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x220800, emissive: 0xff7a2a, emissiveIntensity: 0.6, roughness: 1 }); own.push(glowMat);
  const eg = new THREE.Mesh(sharedGeo('glb-exglow', () => new THREE.CircleGeometry(0.024, 14).rotateY(Math.PI)), glowMat); eg.position.copy(GLB.exhaust[0]).add(new THREE.Vector3(0, 0, 0.01)); eg.visible = false; body.add(eg);
  // wheels: pivot (steers) → spin (rolls) → shared GLB wheel mesh
  const wheels = {};
  for (const key of ['fl', 'fr', 'rl', 'rr']) {
    const w = G.wheels[key];
    const pivot = new THREE.Group(); pivot.position.copy(w.pos); group.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    // clean procedural kart slick in place of the scanned wheel (the decimated scan looked torn/peeling)
    const front = key[0] === 'f', R = front ? GLB.wheelR.f : GLB.wheelR.r, Wd = front ? 0.135 : 0.205, side = w.pos.x >= 0 ? 1 : -1;
    const wg = sharedGeo('glb-slick-' + key, () => makeWheelGeometry(R, Wd, side));
    const wm = new THREE.Mesh(wg, [tyreMat(), rimBlackMat(), chromeMat(), tyreMat()]); wm.castShadow = castShadow; wm.receiveShadow = true; spin.add(wm);
    spin.userData.radius = key[0] === 'f' ? GLB.wheelR.f : GLB.wheelR.r; spin.userData.pivot = pivot;
    wheels[key] = spin;
  }
  const exhaustPoints = GLB.exhaust.map(p => p.clone().add(new THREE.Vector3(0, 0, -0.03)));
  const rr = G.wheels.rl.pos, rearWheelGroundPoints = [new THREE.Vector3(rr.x, 0.02, rr.z), new THREE.Vector3(-rr.x, 0.02, G.wheels.rr.pos.z)];
  return { own, wheels, exhaustPoints, rearWheelGroundPoints, wheelRadius: GLB.wheelR.f, rearR: GLB.wheelR.r, glowMat, fan: null, layout: SEAT_GLB, mainMat: bodyMat };
}

function buildProcKart(group, body, L, castShadow) {
  const KG = kartGeometry();
  const own = [];
  const liveryTex = new THREE.CanvasTexture(paintLivery(L));
  liveryTex.colorSpace = THREE.SRGBColorSpace; liveryTex.anisotropy = 4;
  const liveryMat = new THREE.MeshPhysicalMaterial({ map: liveryTex, roughness: 0.3, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.07, envMap: envTexture(), envMapIntensity: 0.6 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x220800, emissive: 0xff7a2a, emissiveIntensity: 0.6, roughness: 1 });
  own.push(liveryTex, liveryMat, glowMat);
  const matFor = { livery: liveryMat, carbon: carbonMat(), seat: seatMat(), dark: darkMetalMat(), chrome: chromeMat(), mech: paintMat(L.mech), hose: hoseMat() };
  for (const [k, g] of KG.parts) { const mesh = new THREE.Mesh(g, matFor[k]); mesh.castShadow = castShadow; mesh.receiveShadow = true; body.add(mesh); }
  body.add(new THREE.Mesh(KG.led, [ledMat(L.led), ledMat(L.lip)]));
  body.add(new THREE.Mesh(KG.glow, glowMat));
  const fan = new THREE.Mesh(KG.fan, darkMetalMat()); fan.position.set(0, KT.turbine.y, KT.turbine.z - 0.015); body.add(fan);
  const exhaustPoints = [-1, 1].map(s => new THREE.Vector3(s * KT.exhaust.x, KT.exhaust.y, KT.exhaust.z - 0.04));
  const wheels = {};
  const wheelMats = [tyreMat(), rimBlackMat(), chromeMat(), ledMat(L.led)];
  for (const [key, spec, s, cal] of [['fl', KT.wheelF, 1, 'f'], ['fr', KT.wheelF, -1, 'f'], ['rl', KT.wheelR, 1, 'r'], ['rr', KT.wheelR, -1, 'r']]) {
    const pivot = new THREE.Group(); pivot.position.set(s * spec.x, spec.r, spec.z); group.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    const wm = new THREE.Mesh(KG.wheel[key], wheelMats); wm.castShadow = castShadow; spin.add(wm);
    const cm = new THREE.Mesh(KG.caliper[cal], paintMat(L.mech)); cm.position.set(s * spec.w * 0.1, spec.r * 0.3, -spec.r * 0.22); pivot.add(cm);
    spin.userData.radius = spec.r; spin.userData.pivot = pivot;
    wheels[key] = spin;
  }
  const rearWheelGroundPoints = [new THREE.Vector3(KT.wheelR.x, 0.02, KT.wheelR.z), new THREE.Vector3(-KT.wheelR.x, 0.02, KT.wheelR.z)];
  return { own, wheels, exhaustPoints, rearWheelGroundPoints, wheelRadius: KT.wheelF.r, rearR: KT.wheelR.r, glowMat, fan, layout: SEAT_PROC, mainMat: liveryMat };
}

export function createKartWithDriver(character, opts = {}) {
  const ch = character;
  const L = liveryFor(ch, opts);
  const number = parseInt(L.number, 10);
  const castShadow = opts.castShadow !== false;
  const group = new THREE.Group(); group.name = 'kart-' + ch.id;
  const body = new THREE.Group(); body.name = 'body'; group.add(body);
  const K = _glb && !opts.procedural ? buildGlbKart(_glb, group, body, L, ch, castShadow, opts) : buildProcKart(group, body, L, castShadow);
  const S = K.layout;
  const { wheels, exhaustPoints, rearWheelGroundPoints, wheelRadius, rearR, glowMat, fan } = K;

  // steering wheel on its column (turns with setSteer; the driver's gloves follow it)
  const swGroup = new THREE.Group(); swGroup.position.copy(S.sw.pos); swGroup.rotation.x = S.sw.tilt;
  const swSpin = new THREE.Group(); swGroup.add(swSpin); body.add(swGroup);
  const swMesh = new THREE.Mesh(f1WheelGeo(), trimMat()); swMesh.castShadow = castShadow; swMesh.scale.setScalar(S.sw.scale); swSpin.add(swMesh);
  // digital face (canvas): static for rivals, live for the player via model.setDash()
  const dashCv = mkCanvas(600, 330); drawDash(dashCv, { speed: 0, shift: 0, name: ch.name });
  const dashTex = new THREE.CanvasTexture(dashCv); dashTex.colorSpace = THREE.SRGBColorSpace; dashTex.anisotropy = 4;
  const dashMat = new THREE.MeshBasicMaterial({ map: dashTex, toneMapped: false }); K.own.push(dashTex, dashMat);
  const dash = new THREE.Mesh(f1FaceGeo(), dashMat);
  dash.position.z = -(F1W.t / 2 + 0.0058) * S.sw.scale; dash.scale.setScalar(S.sw.scale); swSpin.add(dash);
  let dashT = 0;
  const gripR = 0.124 * S.sw.scale;

  // driver in the seat (group origin = hip joint, leans around it)
  const D = buildDriver(ch, L, S);
  D.driver.position.copy(S.hip);
  body.add(D.driver);
  for (const m of D.meshes) { m.castShadow = castShadow; m.receiveShadow = false; }

  // blob shadow (helps on 'baixa' quality where shadow maps are off)
  let blob = null;
  if (opts.blobShadow !== false) {
    blob = new THREE.Mesh(sharedGeo('kart-blob', () => new THREE.PlaneGeometry(1.8, 2.6)), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: opts.blobOpacity ?? 0.7 }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.renderOrder = -1; group.add(blob);
  }

  // portrait
  const portraitCanvas = mkCanvas(256, 256);
  if (D.human) {
    drawHumanPortrait(portraitCanvas, ch, D.faceEntry.img);
    if (!D.faceEntry.ready) D.faceEntry.listeners.push((e) => drawHumanPortrait(portraitCanvas, ch, e.img));
  } else drawBotPortrait(portraitCanvas, ch);

  const headHalfH = HEAD_R * HEAD_SCALE.y * D.headK;
  // headAnchor: follows head bob/tilt; sits just above the top of the head (for name tags, item icons, stars)
  const headAnchor = new THREE.Object3D(); headAnchor.name = 'headAnchor';
  headAnchor.position.set(0, D.hOff.y + headHalfH * (D.human ? 1.12 : 1.15) + 0.04, D.hOff.z);
  D.headPivot.add(headAnchor);
  // eyeAnchor: driver's eye point (for the in-kart / cockpit camera)
  const eyeAnchor = new THREE.Object3D(); eyeAnchor.name = 'eyeAnchor';
  eyeAnchor.position.set(0, D.hOff.y + headHalfH * 0.05, D.hOff.z - headHalfH * 0.15);
  D.headPivot.add(eyeAnchor);
  const headPoint = new THREE.Vector3(0, S.hip.y + D.headPivot.position.y + D.hOff.y + headHalfH + 0.25, S.hip.z + D.headPivot.position.z + D.hOff.z);

  // ---- state & animation ----
  const st = { steer: 0, drift: 0, pitch: 0, roll: 0, squash: 1, boost: 0, emote: 'none', emoteT: 0, t: Math.random() * 10,
    bobZ: 0, bobZV: 0, lastSteer: 0, celebrate: 0, lean: 0, bounce: 0, star: false, starT: 0, starMats: null, sceneEnv: undefined };
  const tmpM = new THREE.Matrix4(), inv = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), grip = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3(), dir = new THREE.Vector3(), pole = new THREE.Vector3();

  function applyBody() {
    body.rotation.set(st.pitch, st.drift * 0.05, st.roll + st.lean * 0.07);
    body.position.y = st.bounce;
    const sq = st.squash; body.scale.set(1 + (1 - sq) * 0.5, sq, 1 + (1 - sq) * 0.5);
  }
  const model = {
    group, body, wheels, driver: D.driver, style: _glb && !opts.procedural ? 'realistic' : 'hightech', number, numberLabel: L.number, livery: L, wheelRadius, rearWheelRadius: rearR,
    exhaustPoints, rearWheelGroundPoints, driftSparkPoints: rearWheelGroundPoints, headPoint, headAnchor, portraitCanvas, shadowBlob: blob,
    steeringWheel: swSpin, turbineFan: fan,
    eyeAnchor, steeringWheelGroup: swGroup,
    setFirstPerson(on) { st.fp = !!on; if (D.head) D.head.visible = !on; for (const u of D.uppers || []) u.visible = !on; },
    /** live steering-wheel display: {speed (km/h), gear, rpmN 0..1, shift 0..1, pos, lap, laps}; redrawn at ~15 Hz */
    setDash(d) { const now = performance.now(); if (now - dashT < 66) return; dashT = now; drawDash(dashCv, { name: ch.name, ...(d || {}) }); dashTex.needsUpdate = true; },
    setSteer(angle) {
      const a = clamp(angle || 0, -0.7, 0.7); st.steer = a;
      wheels.fl.userData.pivot.rotation.y = -a; wheels.fr.userData.pivot.rotation.y = -a;
      swSpin.rotation.z = -a * 1.6; // wheel turns the same way as the kart
    },
    // ARCH: setWheelSpin(deltaRad) (angle of a 0.34-radius reference wheel). Legacy/physics form: setWheelSpin(radPerSec, dt).
    setWheelSpin(a, dt) {
      const d = (dt === undefined ? (a || 0) : (a || 0) * (dt || 0)) * 0.34;
      const df = d / wheelRadius, dr = d / rearR;
      wheels.fl.rotation.x += df; wheels.fr.rotation.x += df; wheels.rl.rotation.x += dr; wheels.rr.rotation.x += dr;
    },
    setDriftLean(x) { st.drift = clamp(x || 0, -1, 1); applyBody(); },
    // ARCH: roll -1..1 (+ = leaning to the kart's right / into a right turn): body rolls, driver leans more
    setLean(roll) { st.lean = clamp(roll || 0, -1, 1); applyBody(); },
    // ARCH: vertical body offset (suspension bounce / hop), metres
    setBodyBounce(y) { st.bounce = clamp(y || 0, -0.2, 0.6); applyBody(); },
    // ARCH: 'normal' | 'hit' | 'happy'
    setExpression(mood) { model.setEmote(mood === 'hit' ? 'hurt' : mood === 'happy' ? 'happy' : 'none'); },
    // ARCH: rainbow emissive shimmer, animated by update(dt)
    setStarMode(on) {
      on = !!on; if (on === st.star) return; st.star = on;
      if (this.style === 'realistic') return; // realistic kart: no rainbow tint
      if (on) {
        st.starMats = [];
        const seen = new Map();
        group.traverse((o) => {
          if (!o.isMesh || o === blob || !o.material || Array.isArray(o.material) || !o.material.emissive) return;
          const orig = o.material;
          let e = seen.get(orig);
          if (!e) {
            const c = orig.clone();
            if (orig.userData.recolorU) applyRecolor(c, orig.userData.recolorU);
            e = { meshes: [], orig, clone: c, base: orig.emissive.clone(), col: orig.color ? orig.color.clone() : null, tex: !!orig.map };
            seen.set(orig, e); st.starMats.push(e);
          }
          e.meshes.push(o); o.material = e.clone;
        });
      } else if (st.starMats) {
        for (const e of st.starMats) { for (const m of e.meshes) if (m.material === e.clone) m.material = e.orig; e.clone.dispose(); }
        st.starMats = null;
      }
    },
    get starMode() { return st.star; },
    setBodyTilt(pitch, roll) { st.pitch = pitch || 0; st.roll = roll || 0; applyBody(); },
    setSquash(s) { st.squash = clamp(s ?? 1, 0.5, 1.5); applyBody(); },
    setBoostGlow(v) {
      st.boost = clamp(v || 0, 0, 1);
      glowMat.emissiveIntensity = 0.6 + st.boost * 7;
      glowMat.emissive.setRGB(1, 0.48 + st.boost * 0.35, 0.16 + st.boost * 0.5);
    },
    celebrate() { st.emote = 'happy'; st.emoteT = 2.6; },
    setEmote(e) { st.emote = e || 'none'; st.emoteT = e === 'hurt' ? 1.2 : e === 'happy' ? 2.6 : 0; },
    update(dt) {
      dt = Math.min(dt || 0, 0.1); st.t += dt;
      let root = group; while (root.parent) root = root.parent;
      const sceneEnv = !!(root.isScene && root.environment);
      if (sceneEnv !== st.sceneEnv) { st.sceneEnv = sceneEnv; syncEnvMaps(group, sceneEnv); }
      if (st.star && st.starMats) {
        st.starT += dt;
        for (let i = 0; i < st.starMats.length; i++) {
          const e = st.starMats[i];
          _starCol.setHSL((st.starT * 1.4 + i * 0.07) % 1, 1, 0.45);
          if (e.col && !e.tex) e.clone.color.copy(e.col).lerp(_starCol, 0.6);
          e.clone.emissive.copy(_starCol).multiplyScalar(e.tex ? 0.22 : 0.32).add(e.base);
        }
      }
      if (st.emoteT > 0) { st.emoteT -= dt; if (st.emoteT <= 0) st.emote = 'none'; }
      const happy = st.emote === 'happy', hurt = st.emote === 'hurt';
      st.celebrate += ((happy ? 1 : 0) - st.celebrate) * Math.min(1, dt * 8);
      // head: small spring driven by steering changes (realistic driver: subtle)
      const steerVel = (st.steer - st.lastSteer) / Math.max(dt, 1e-3); st.lastSteer = st.steer;
      const targetZ = st.steer * 0.12 + st.drift * 0.1;
      st.bobZV += ((targetZ - st.bobZ) * 60 - st.bobZV * 9 - steerVel * 0.15) * dt; st.bobZ += st.bobZV * dt;
      const lean = st.steer * 0.2 + st.drift * 0.14 + st.lean * 0.22;
      D.driver.rotation.z = lean * 0.4;
      const hp = D.headPivot;
      hp.rotation.z = st.bobZ * 0.4 - D.driver.rotation.z * 0.5 + Math.sin(st.t * 1.7) * 0.01;
      hp.rotation.y = -st.steer * 0.35;
      hp.rotation.x = Math.sin(st.t * 2.3) * 0.012 + (happy ? Math.sin(st.t * 9) * 0.06 : 0);
      if (hurt) { hp.rotation.y += Math.sin(st.t * 28) * 0.3 * Math.max(0, st.emoteT); hp.rotation.z += Math.sin(st.t * 17) * 0.12; }
      D.driver.position.y = S.hip.y + Math.sin(st.t * 3.1) * 0.003 + (happy ? Math.abs(Math.sin(st.t * 9)) * 0.025 : 0);
      for (const h of D.hair) h.rotation.x = Math.sin(st.t * 2.1) * 0.008;
      if (fan) fan.rotation.z -= dt * (9 + st.boost * 35);
      // arms: two-bone IK from the shoulders to the steering-wheel grips (or up in the air when celebrating)
      swGroup.updateMatrix(); swSpin.updateMatrix(); D.driver.updateMatrix();
      tmpM.multiplyMatrices(swGroup.matrix, swSpin.matrix);
      inv.copy(D.driver.matrix).invert();
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        grip.set(s * gripR, 0.012, -0.012).applyMatrix4(tmpM).applyMatrix4(inv);
        const sh = D.shoulders[i];
        if (st.celebrate > 0.001) {
          const wave = Math.sin(st.t * 10 + i * 1.5) * 0.06;
          _v.set(sh.x + s * (0.13 + wave), sh.y + 0.62 + Math.cos(st.t * 10 + i) * 0.03, sh.z + 0.12);
          grip.lerp(_v, st.celebrate);
        }
        if (hurt) grip.y += Math.sin(st.t * 25 + i) * 0.02;
        dir.subVectors(grip, sh).normalize();
        const tgt = _s.copy(grip).addScaledVector(dir, -D.grip);
        pole.set(s * 1.0, -0.7, -0.35);
        solveIK(sh, tgt, D.L1, D.L2, pole, elbow, wrist);
        const U = D.uppers[i], F = D.fores[i], Hd = D.hands[i];
        U.position.copy(sh); U.quaternion.setFromUnitVectors(up, dir.subVectors(elbow, sh).normalize());
        F.position.copy(elbow); dir.subVectors(wrist, elbow); const fl = dir.length(); dir.divideScalar(fl || 1);
        F.quaternion.setFromUnitVectors(up, dir); const fk = st.fp ? 0.5 : 1; F.scale.set(fk, Math.max(0.3, fl / D.L2), fk);
        Hd.position.copy(wrist).addScaledVector(dir, 0.06 * D.k);
        Hd.quaternion.setFromUnitVectors(up, dir);
      }
      // exhaust idle flicker
      if (st.boost < 0.01) glowMat.emissiveIntensity = (fan ? 0.55 : 0.3) + Math.sin(st.t * 31) * 0.06 + Math.sin(st.t * 13) * 0.05;
    },
    dispose() {
      model.setStarMode(false);
      if (group.parent) group.parent.remove(group);
      group.traverse((o) => { if (o.isMesh && !_isSharedGeo(o.geometry)) o.geometry.dispose(); });
      for (const r of K.own) r.dispose?.();
      for (const r of D.own) if (!_isShared(r)) r.dispose?.();
      if (D.faceEntry) { const i = D.faceEntry.listeners.indexOf(D.onFace); if (i >= 0) D.faceEntry.listeners.splice(i, 1); }
      if (blob) blob.material.dispose();
    },
    get meshCount() { let n = 0; group.traverse(o => { if (o.isMesh) n++; }); return n; },
  };
  model.setSteer(0); model.setBoostGlow(0); model.update(0);
  return model;
}

function _isShared(m) { for (const v of _mats.values()) if (v === m) return true; return false; }

// ---------------------------------------------------------------------------
// Showroom turntable (menu backdrop)
export function createShowroomTurntable(opts = {}) {
  const group = new THREE.Group(); group.name = 'turntable';
  const stage = new THREE.Group(); group.add(stage);
  const R = opts.radius ?? 4.6;
  const spinSpeed = opts.spinSpeed ?? 0.12;
  // base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.45, R + 0.7, 0.32, 96), new THREE.MeshStandardMaterial({ color: 0x241c5c, roughness: 0.35, metalness: 0.4, envMap: envTexture(), envMapIntensity: 0.4 }));
  base.position.y = -0.17; base.receiveShadow = true; group.add(base);
  // top surface texture: deep purple, grid & star
  const tc = mkCanvas(1024, 1024), x = tc.getContext('2d');
  const g = x.createRadialGradient(512, 512, 40, 512, 512, 512); g.addColorStop(0, '#4b2f9e'); g.addColorStop(0.7, '#2c1f72'); g.addColorStop(1, '#1d1655');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
  x.strokeStyle = 'rgba(140,120,255,0.18)'; x.lineWidth = 2;
  for (let r = 80; r < 512; r += 70) { x.beginPath(); x.arc(512, 512, r, 0, Math.PI * 2); x.stroke(); }
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; x.beginPath(); x.moveTo(512 + Math.cos(a) * 80, 512 + Math.sin(a) * 80); x.lineTo(512 + Math.cos(a) * 512, 512 + Math.sin(a) * 512); x.stroke(); }
  // star
  const star = (cx, cy, ro, ri, fill) => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? ri : ro; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.closePath(); x.fillStyle = fill; x.fill(); };
  x.shadowColor = 'rgba(255,200,60,0.8)'; x.shadowBlur = 30; star(512, 512, 190, 82, '#ffc62e'); x.shadowBlur = 0; star(512, 512, 150, 64, '#ffd95a');
  // yellow ring
  x.strokeStyle = '#f5b82e'; x.lineWidth = 10; x.beginPath(); x.arc(512, 512, 470, 0, Math.PI * 2); x.stroke();
  const topTex = new THREE.CanvasTexture(tc); topTex.colorSpace = THREE.SRGBColorSpace; topTex.anisotropy = 8;
  const top = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.38, metalness: 0.2, envMap: envTexture(), envMapIntensity: 0.25 }));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.002; top.receiveShadow = true; stage.add(top);
  // checkered rim (polar)
  const cc = mkCanvas(1024, 1024), y = cc.getContext('2d');
  const N = 64, r0 = 512 * (R / (R + 0.45)), r1 = 512 * ((R + 0.22) / (R + 0.45)), r2 = 512;
  for (let i = 0; i < N; i++) {
    const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
    for (const [ra, rb, odd] of [[r0, r1, 0], [r1, r2, 1]]) {
      y.beginPath(); y.arc(512, 512, rb, a0, a1); y.arc(512, 512, ra, a1, a0, true); y.closePath();
      y.fillStyle = (i + odd) % 2 ? '#15122a' : '#f4f4fa'; y.fill();
    }
  }
  const ckTex = new THREE.CanvasTexture(cc); ckTex.colorSpace = THREE.SRGBColorSpace; ckTex.anisotropy = 8;
  const rimGeo = new THREE.RingGeometry(R, R + 0.45, 128, 1);
  // RingGeometry UVs are planar over its outer radius → matches canvas
  const rim = new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({ map: ckTex, roughness: 0.4 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.004; rim.receiveShadow = true; stage.add(rim);
  // neon rings
  const neon = (color, rad, tube, yy) => {
    const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const t = new THREE.Mesh(new THREE.TorusGeometry(rad, tube, 10, 160), m); t.rotation.x = -Math.PI / 2; t.position.y = yy; group.add(t); return t;
  };
  const rings = [neon(new THREE.Color(0.55, 1.6, 2.2), R + 0.5, 0.045, 0.0), neon(new THREE.Color(0.55, 1.6, 2.2), R + 0.95, 0.03, -0.25), neon(new THREE.Color(2.2, 0.55, 1.5), R + 2.1, 0.04, -0.3)];
  // glow halos (additive)
  const hc = mkCanvas(512, 512), h = hc.getContext('2d');
  const hgr = h.createRadialGradient(256, 256, 0, 256, 256, 256);
  const rIn = (R + 0.2) / (R + 2.6), rMid = (R + 0.5) / (R + 2.6), rOut = (R + 1.4) / (R + 2.6);
  hgr.addColorStop(0, 'rgba(0,0,0,0)'); hgr.addColorStop(rIn, 'rgba(60,200,255,0)'); hgr.addColorStop(rMid, 'rgba(90,220,255,0.85)'); hgr.addColorStop(rOut, 'rgba(70,120,255,0.12)');
  hgr.addColorStop((R + 2.1) / (R + 2.6), 'rgba(255,90,200,0.35)'); hgr.addColorStop(1, 'rgba(255,90,200,0)');
  h.fillStyle = hgr; h.fillRect(0, 0, 512, 512);
  const haloTex = new THREE.CanvasTexture(hc); haloTex.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry((R + 2.6) * 2, (R + 2.6) * 2), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.rotation.x = -Math.PI / 2; halo.position.y = -0.32; group.add(halo);
  let t = 0;
  return {
    group, stage, radius: R,
    update(dt) {
      t += dt || 0;
      stage.rotation.y += (dt || 0) * spinSpeed;
      const p = 0.85 + Math.sin(t * 2.2) * 0.15;
      rings[0].material.color.setRGB(0.55 * p, 1.6 * p, 2.2 * p);
      rings[2].material.color.setRGB(2.2 * (1.15 - p * 0.3), 0.55, 1.5);
      halo.material.opacity = 0.75 + Math.sin(t * 2.2) * 0.2;
    },
    dispose() {
      if (group.parent) group.parent.remove(group);
      group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
    },
  };
}

// ---------------------------------------------------------------------------
// Character-select showroom: one kart on a glowing (cyan / pink) turntable that slowly spins.
// const sr = createShowroom(scene); sr.setCharacter(char); per frame sr.update(dt); sr.dispose().
// sr.group is placed at the origin; move it (sr.group.position) to frame it with your camera.
// the realistic kart + driver is lower / smaller than the old chibi one: show it a bit larger on the turntable so the
// photo face reads on the title / select screens (camera framing in main.js unchanged)
const SHOWROOM_SCALE = 1.3;
export function createShowroom(scene, opts = {}) {
  const group = new THREE.Group(); group.name = 'showroom';
  const turntable = createShowroomTurntable({ radius: opts.radius ?? 2.0, spinSpeed: opts.spinSpeed ?? 0.45 });
  group.add(turntable.group);
  if (scene) scene.add(group);
  let model = null, current = null, pop = 1, t = 0;
  const api = {
    group, turntable,
    get model() { return model; },
    get character() { return current; },
    setCharacter(character) {
      if (!character || (current && current.id === character.id)) return model;
      if (model) model.dispose();
      current = character;
      model = createKartWithDriver(character, { showroom: true, blobOpacity: 0.55 });
      model.group.rotation.y = 0;
      turntable.stage.add(model.group);
      model.setExpression('happy');
      pop = 0;
      return model;
    },
    update(dt) {
      dt = Math.min(dt || 0, 0.1); t += dt;
      turntable.update(dt);
      if (model) {
        pop = Math.min(1, pop + dt * 3.5);
        const k = pop < 1 ? 1 + Math.sin(pop * Math.PI) * 0.12 - (1 - pop) * 0.5 : 1; // springy pop-in
        model.group.scale.setScalar(Math.max(0.3, k) * SHOWROOM_SCALE);
        model.setBodyBounce(Math.abs(Math.sin(t * 2.2)) * 0.015);
        model.setWheelSpin(dt * 1.5);
        // keep the driver's face toward the camera: gentle sway instead of a full spin
        model.group.rotation.y = -turntable.stage.rotation.y - 0.35 + Math.sin(t * 0.7) * 0.4;
        model.update(dt);
      }
    },
    dispose() {
      if (model) model.dispose(); model = null; current = null;
      turntable.dispose();
      if (group.parent) group.parent.remove(group);
    },
  };
  return api;
}

function chestLogoTexture() {
  return mat('chestLogoTex', () => {
    const c = mkCanvas(256, 128), x = c.getContext('2d');
    // checkered flag
    const s = 10;
    x.save(); x.translate(128, 30); x.rotate(-0.12);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(-30 + i * s, -12 + j * s + Math.sin(i * 0.9) * 3, s, s); }
    x.restore();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    const txt = (t, y, size, fill) => { x.font = `900 ${size}px "TK Lilita", "Arial Black", Impact, sans-serif`; x.lineWidth = 7; x.strokeStyle = '#141024'; x.strokeText(t, 128, y); x.fillStyle = fill; x.fillText(t, 128, y); };
    txt('KART', 70, 34, '#ffffff'); txt('DO BETÃO', 104, 30, '#ffd23f');
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (document.fonts?.load) document.fonts.load('400 30px "TK Lilita"').then(() => { /* redraw with the real font */
      x.clearRect(0, 0, 256, 128);
      x.save(); x.translate(128, 30); x.rotate(-0.12);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(-30 + i * s, -12 + j * s + Math.sin(i * 0.9) * 3, s, s); }
      x.restore(); txt('KART', 70, 34, '#ffffff'); txt('DO BETÃO', 104, 30, '#ffd23f'); t.needsUpdate = true;
    }).catch(() => {});
    return t;
  });
}
// ---------------------------------------------------------------------------
// Standing driver (podium ceremony): same head / photo face / hair / suit colours as the kart driver, full body
// standing in a two-tone racing suit with boots and gloves. Realistic proportions (≈ 6.5 heads: the head is kept
// a little larger than life so the photo face reads from the podium camera).
// const d = createStandingDriver(character, {scale?});  scene.add(d.group); per frame d.update(dt);
//   d.setPose({left, right})  poses: 'down' | 'hip' | 'hold' | 'raise' | 'wave' | 'cheer' | 'thumb' | 'shake' | 'spray'
//   d.setAim(side, dirVec3 /*body-local*/)  (for 'spray'),  d.setShake(side, 0..1),  d.jump(h), d.setBounce(0..1),
//   d.setTurn(yaw)  (body yaw; head counter-rotates so the face stays toward +Z),
//   d.raiseTrophy(side), d.holdBottle(side), d.spray(side, dir), d.wave(side)  (convenience wrappers)
//   d.handAnchors.left/right: Object3D at the palm; local +Y = "up" of the held object (trophy upright / bottle neck).
//   d.headAnchor, d.height, d.dispose().   Character's LEFT = +X (faces +Z).
const SD_S = 1.84, SD_K = SD_S / S0;
const SD = {
  k: SD_K, headK: 0.43,
  hipY: 0.525 * SD_S, kneeY: 0.285 * SD_S, ankleY: 0.085,
};
// palm targets relative to the shoulder joint (character's LEFT hand, +X; the right hand mirrors x); u = held-object up
const SD_POSES = {
  down: { t: [0.07, -0.56, 0.06], u: [0, 1, 0.2] },
  hip: { t: [0.1, -0.42, 0.0], u: [0, 1, 0] },
  hold: { t: [-0.06, -0.2, 0.31], u: [0, 1, 0] },
  raise: { t: [0.09, 0.58, 0.13], u: [0, 1, 0] },
  cheer: { t: [0.15, 0.5, 0.09], u: [0, 1, 0] },
  wave: { t: [0.3, 0.38, 0.13], u: [0, 1, 0] },
  thumb: { t: [0.05, -0.22, 0.31], u: [0, 1, 0] },
  shake: { t: [-0.06, -0.12, 0.33], u: [0, 1, 0.15] },
  spray: { t: [0.0, 0.05, 0.46], u: [0, 0.6, 0.8] },
};
function standingGeometries() {
  const KEYS = ['suit', 'legs', 'accent', 'dark', 'sole', 'logo'];
  if (_sharedGeos.has('sd-suit')) { const o = Object.fromEntries(KEYS.map(k => [k, _sharedGeos.get('sd-' + k)])); o.joints = _sharedGeos.get('sd-joints'); return o; }
  const k = SD.k;
  const P = { k, hip: new THREE.Vector3(0, SD.hipY, 0), spine: new THREE.Vector3(0, 1, -0.03).normalize(), fwd: new THREE.Vector3(0, 0.03, 1).normalize(),
    knee: [0.1 * k, SD.kneeY, 0.02], ankle: [0.098 * k, SD.ankleY, -0.01], foot: [0.06, -0.02, 1] };
  const parts = buildBodyParts(P, { legsSeparate: true, sole: true });
  const out = { suit: mergeList(parts.suit), legs: mergeList(parts.legs), accent: mergeList(parts.accent), dark: mergeList(parts.dark), sole: mergeList(parts.sole), logo: parts.logo };
  for (const [n, g] of Object.entries(out)) _sharedGeos.set('sd-' + n, g);
  out.joints = { shoulders: parts.shoulders, neck: parts.neck };
  _sharedGeos.set('sd-joints', out.joints);
  return out;
}

export function createStandingDriver(character, opts = {}) {
  const ch = character;
  const G = standingGeometries();
  const group = new THREE.Group(); group.name = 'standing-' + ch.id;
  const body = new THREE.Group(); group.add(body);
  const human = !!ch.faceUrl;
  const own = []; // per-driver materials / geometries to dispose
  let skinColor = new THREE.Color(ch.skinColor ?? 0xd0a080);
  let faceEntry = null;
  if (human) { faceEntry = getFace(ch); if (faceEntry.ready) skinColor = faceEntry.skin.clone(); }
  const skin = skinMat(skinColor); own.push(skin);
  const faceMaterial = human ? new THREE.MeshStandardMaterial({ map: faceEntry.texture, roughness: 0.62, metalness: 0, emissiveMap: faceEntry.texture, emissive: new THREE.Color(FACE_LIFT, FACE_LIFT, FACE_LIFT) }) : null;
  if (faceMaterial) own.push(faceMaterial);
  const onFace = (e) => { skin.color.copy(e.skin); skin.emissive.copy(e.skin).multiplyScalar(FACE_LIFT); };
  if (human && !faceEntry.ready) faceEntry.listeners.push(onFace);
  let suitCol = new THREE.Color(ch.shirtColor ?? 0x444444);
  { const hs = {}, hk = {}; suitCol.getHSL(hs); new THREE.Color(ch.skinColor ?? 0xd0a080).getHSL(hk);
    if (Math.abs(hs.h - hk.h) < 0.06 && Math.abs(hs.l - hk.l) < 0.2 && hs.s > 0.15 && ch.kartColor != null) suitCol = new THREE.Color(ch.kartColor); }
  const suit = new THREE.MeshPhysicalMaterial({ color: suitCol, roughness: 0.55, metalness: 0, sheen: 0.7, sheenRoughness: 0.45, sheenColor: suitCol.clone().lerp(new THREE.Color(1, 1, 1), 0.4), emissive: suitCol.clone().multiplyScalar(0.06) });
  const accentHex = human ? (ch.accentColor ?? 0x333333) : (ch.kartAccent ?? ch.helmetColor ?? 0xffffff);
  const accent = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.45, metalness: 0.1 });
  // two-tone suit (like real race suits): legs in a dark shade of the suit colour
  const dark = new THREE.Color(0x17171f), lm = 0.3 * suitCol.r + 0.59 * suitCol.g + 0.11 * suitCol.b;
  const legCol = lm < 0.08 ? suitCol.clone() : suitCol.clone().lerp(dark, 0.72);
  const legs = new THREE.MeshPhysicalMaterial({ color: legCol, roughness: 0.55, sheen: 0.6, sheenRoughness: 0.45, sheenColor: suitCol.clone().lerp(new THREE.Color(1, 1, 1), 0.2) });
  own.push(suit, accent, legs);
  const soleMat = mat('sd-sole', () => new THREE.MeshStandardMaterial({ color: 0xf2f2f5, roughness: 0.5 }));
  const logoMat = mat('sd-logo', () => new THREE.MeshStandardMaterial({ map: chestLogoTexture(), alphaTest: 0.5, transparent: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  const gloveMat = mat('glove', () => new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.55 }));
  const meshes = [];
  const add = (geo, m, parent = body) => { const o = new THREE.Mesh(geo, m); parent.add(o); meshes.push(o); return o; };
  add(G.suit, suit); add(G.legs, legs); add(G.accent, accent); add(G.dark, gloveMat); add(G.sole, soleMat); add(G.logo, logoMat);
  const f = ch.features || {};
  if (f.necklace) {
    const pts = [], k = SD.k, M = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, -0.03).normalize(), new THREE.Vector3(0, 0.03, 1).normalize()).setPosition(0, SD.hipY, 0);
    for (let i = 0; i <= 16; i++) { const a = -0.95 + 1.9 * i / 16; pts.push(torsoLocal(k, (0.6 - 0.045 * Math.cos(a * 1.4) ** 2) * k, a, 0.012 * k).applyMatrix4(M)); }
    const g = tubeAlong(pts, 0.006, false, 24, 4); own.push(g); add(g, goldMat());
  }
  // neck + head
  const J = G.joints;
  const headPivot = new THREE.Group(); headPivot.position.copy(J.neck); body.add(headPivot);
  const hOff = headOffset(SD.headK).multiplyScalar(0.95);
  add(sharedGeo('sd-neck', () => limbGeo(new THREE.Vector3(0, -0.04 * SD.k, -0.005), new THREE.Vector3(0, hOff.y * 0.72, hOff.z * 0.4), [[0, 0.066], [0.6, 0.06], [1, 0.058]], SD.k, 12)), skin, headPivot);
  const head = new THREE.Group(); head.position.copy(hOff); head.scale.copy(HEAD_SCALE).multiplyScalar(SD.headK); headPivot.add(head);
  const H = human ? buildHumanHead(ch, head, { skin, face: faceMaterial }) : buildBotHead(ch, head);
  meshes.push(...H.meshes);
  for (const m of H.meshes) { if (!own.includes(m.geometry) && !_isSharedGeo(m.geometry)) own.push(m.geometry); if (!_isShared(m.material) && !own.includes(m.material)) own.push(m.material); }
  const headHalfH = HEAD_R * HEAD_SCALE.y * SD.headK;
  const headAnchor = new THREE.Object3D(); headAnchor.position.set(0, hOff.y + headHalfH * 1.15, hOff.z); headPivot.add(headAnchor);
  // arms (upper + forearm, two-bone IK) + gloved hands + anchors
  const AG = armGeos(SD.k), L1 = BODY.upper * SD.k, L2 = BODY.fore * SD.k, handK = 0.95 * SD.k;
  const arms = {};
  for (const side of ['left', 'right']) {
    const s = side === 'left' ? 1 : -1;
    const upper = add(AG.upper, suit), fore = add(AG.fore, suit);
    const hand = add(getGloveGeo(), gloveMat); hand.scale.set(s > 0 ? -handK : handK, handK, handK);
    const anchor = new THREE.Object3D(); anchor.name = 'hand-' + side; body.add(anchor);
    const sh = J.shoulders[s > 0 ? 1 : 0].clone();
    const P = SD_POSES.down;
    arms[side] = { s, upper, fore, hand, anchor, shoulder: sh,
      pose: 'down', target: new THREE.Vector3(sh.x + s * P.t[0], sh.y + P.t[1], sh.z + P.t[2]), up: new THREE.Vector3(...P.u).normalize(), aim: new THREE.Vector3(0, 0.5, 1).normalize(), shake: 0, shakeT: Math.random() * 6 };
  }
  for (const m of meshes) { m.castShadow = !!opts.castShadow; }
  const scale = opts.scale ?? 1;
  group.scale.setScalar(scale);

  const st = { t: Math.random() * 10, y: 0, vy: 0, grounded: true, squash: 1, squashV: 0, bounce: 0, nextHop: 0.3, turn: 0, turnTarget: 0, bobX: 0, bobXV: 0, bobZ: 0, bobZV: 0, lean: 0 };
  const Y = new THREE.Vector3(0, 1, 0), tgt = new THREE.Vector3(), upT = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3(), foreDir = new THREE.Vector3(), pole = new THREE.Vector3(), tmp = new THREE.Vector3();

  function desired(a, out, outUp) {
    const s = a.s, S = a.shoulder;
    if (a.pose === 'spray') {
      const hx = a.aim.x, hz = a.aim.z, hl = Math.hypot(hx, hz) || 1;
      out.copy(S); out.x += hx / hl * 0.36; out.z += hz / hl * 0.36 + 0.14; out.y -= 0.12;
      outUp.copy(a.aim);
    } else {
      const P = SD_POSES[a.pose] || SD_POSES.down;
      out.set(S.x + s * P.t[0], S.y + P.t[1], S.z + P.t[2]); outUp.set(s * P.u[0], P.u[1], P.u[2]).normalize();
      if (a.pose === 'wave') { out.x += s * Math.sin(st.t * 9 + s) * 0.09; out.y += Math.cos(st.t * 9) * 0.03; outUp.x += Math.sin(st.t * 9 + s) * 0.3; }
      if (a.pose === 'cheer') { const kk = Math.abs(Math.sin(st.t * 6 + (s > 0 ? 0 : 1.3))); out.y -= kk * 0.16; }
      if (a.pose === 'raise') { out.y += Math.sin(st.t * 3.2 + s) * 0.03; }
    }
    if (a.shake > 0.001) {
      const w = st.t * 38;
      out.y += Math.sin(w) * 0.07 * a.shake; out.z += Math.sin(w * 0.5 + 1) * 0.03 * a.shake; out.x += Math.cos(w * 0.7) * 0.02 * a.shake;
      outUp.x += Math.sin(w) * 0.25 * a.shake; outUp.normalize();
    }
  }
  function solveArm(a, dt) {
    desired(a, tgt, upT);
    const kk = Math.min(1, dt * (a.shake > 0.01 ? 30 : 10));
    a.target.lerp(tgt, kk); a.up.lerp(upT, kk).normalize();
    // the palm sits ~grip beyond the wrist: aim the wrist a bit short of the target
    tmp.subVectors(a.target, a.shoulder).normalize();
    const wT = _v.copy(a.target).addScaledVector(tmp, -0.06 * SD.k);
    pole.set(a.s * 0.9, -0.55, -0.45);
    solveIK(a.shoulder, wT, L1, L2, pole, elbow, wrist);
    a.upper.position.copy(a.shoulder); a.upper.quaternion.setFromUnitVectors(Y, tmp.subVectors(elbow, a.shoulder).normalize());
    foreDir.subVectors(wrist, elbow); const fl = foreDir.length(); foreDir.divideScalar(fl || 1);
    a.fore.position.copy(elbow); a.fore.quaternion.setFromUnitVectors(Y, foreDir); a.fore.scale.set(1, Math.max(0.3, fl / L2), 1);
    a.hand.position.copy(wrist).addScaledVector(foreDir, 0.06 * SD.k); a.hand.quaternion.setFromUnitVectors(Y, foreDir);
    // anchor: in the palm, object up = a.up
    a.anchor.position.copy(wrist).addScaledVector(foreDir, 0.1 * SD.k);
    a.anchor.quaternion.setFromUnitVectors(Y, a.up);
  }

  const api = {
    group, body, headPivot, head, headAnchor, character: ch, height: (J.neck.y + hOff.y + headHalfH) * scale,
    handAnchors: { left: arms.left.anchor, right: arms.right.anchor },
    setPose(p = {}) { for (const side of ['left', 'right']) if (p[side]) arms[side].pose = p[side]; return api; },
    getPose(side) { return arms[side].pose; },
    setAim(side, dir) { if (dir) arms[side].aim.copy(dir).normalize(); return api; },
    setShake(side, v) { arms[side].shake = clamp(v || 0, 0, 1); return api; },
    jump(h = 0.35) { if (st.grounded) { st.vy = Math.sqrt(2 * 14 * h); st.grounded = false; st.squash = 0.9; } return api; },
    setBounce(v) { st.bounce = clamp(v || 0, 0, 1); return api; },
    setTurn(yaw) { st.turnTarget = yaw || 0; return api; },
    raiseTrophy(side = 'right') { return api.setPose({ [side]: 'raise' }); },
    holdBottle(side = 'left') { return api.setPose({ [side]: 'shake' }); },
    spray(side = 'left', dir) { if (dir) api.setAim(side, dir); return api.setPose({ [side]: 'spray' }); },
    wave(side = 'right') { return api.setPose({ [side]: 'wave' }); },
    get grounded() { return st.grounded; },
    update(dt) {
      dt = Math.min(dt || 0, 0.1); st.t += dt;
      const prevVy = st.vy;
      if (!st.grounded) { st.vy -= 14 * dt; st.y += st.vy * dt; if (st.y <= 0) { st.y = 0; st.vy = 0; st.grounded = true; st.squashV -= 1.6; } }
      else if (st.bounce > 0) { st.nextHop -= dt; if (st.nextHop <= 0) { api.jump(0.1 + 0.16 * st.bounce * (0.6 + Math.random() * 0.6)); st.nextHop = 0.15 + Math.random() * 0.5 / st.bounce; } }
      st.squashV += ((1 - st.squash) * 160 - st.squashV * 11) * dt; st.squash += st.squashV * dt;
      const sq = clamp(st.squash, 0.85, 1.1);
      body.position.y = st.y; body.scale.set(1 + (1 - sq) * 0.4, sq, 1 + (1 - sq) * 0.4);
      st.turn += (st.turnTarget - st.turn) * Math.min(1, dt * 5);
      body.rotation.y = st.turn;
      const breathe = Math.sin(st.t * 2.2) * 0.012;
      body.rotation.z = Math.sin(st.t * 1.3) * 0.015; body.rotation.x = breathe * 0.5;
      const acc = (st.vy - prevVy) / Math.max(dt, 1e-3);
      st.bobXV += ((-st.bobX) * 90 - st.bobXV * 8 - acc * 0.002) * dt; st.bobX += st.bobXV * dt;
      st.bobZV += ((-st.bobZ) * 70 - st.bobZV * 6) * dt; st.bobZ += st.bobZV * dt;
      if (Math.random() < dt * 0.6) st.bobZV += (Math.random() - 0.5) * 0.6;
      headPivot.rotation.x = clamp(st.bobX, -0.2, 0.2) + Math.sin(st.t * 2.3) * 0.015 - 0.03;
      headPivot.rotation.z = st.bobZ * 0.5 + Math.sin(st.t * 1.7) * 0.02;
      headPivot.rotation.y = -st.turn * 0.75; // keep the face toward the camera
      for (const h of H.hair) h.rotation.x = Math.sin(st.t * 2.1) * 0.008;
      solveArm(arms.left, dt); solveArm(arms.right, dt);
    },
    dispose() {
      if (group.parent) group.parent.remove(group);
      if (faceEntry) { const i = faceEntry.listeners.indexOf(onFace); if (i >= 0) faceEntry.listeners.splice(i, 1); }
      for (const o of own) o.dispose?.();
    },
  };
  for (const side of ['left', 'right']) { const a = arms[side]; desired(a, a.target, a.up); }
  api.update(0);
  return api;
}
