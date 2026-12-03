// Kart Família Buscapé — podium ceremony (end of cup).
// const c = createPodiumCeremony({ renderer, camera, podium: [first, second, third] /* character objects */, audio? });
// per frame: c.update(dt); renderer.render(c.scene, camera).   c.skip() jumps to the champagne; c.dispose(); c.phase.
// Owns its own THREE.Scene (concert stage: truss + moving beams, banners, checkered flags, giant glowing trophy,
// 3 podium blocks with laurel numbers + names, glossy floor, confetti) and drives the camera it is given.
// Sequence (~22 s, then loops the celebration): camera sweep → 3rd / 2nd / 1st jump onto their blocks under a
// spotlight → bronze / silver / gold trophies raised → bottles shaken, corks pop → champagne sprayed at each other.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStandingDriver } from './characters.js';

const PODS = [ // index = place - 1
  { x: 0, h: 1.4, w: 2.2, medal: 'gold' },
  { x: -2.3, h: 1.0, w: 1.95, medal: 'silver' },
  { x: 2.3, h: 0.72, w: 1.95, medal: 'bronze' },
];
const DEPTH = 1.7;
const MEDAL = {
  gold: { hex: 0xffc94d, emissive: 0x6a4300, css: ['#fff6b0', '#ffd23f', '#e89a10', '#7a4600'] },
  silver: { hex: 0xdfe5f2, emissive: 0x2a3040, css: ['#ffffff', '#dfe5f5', '#a8b2d0', '#4a5470'] },
  bronze: { hex: 0xe08a4c, emissive: 0x4a2008, css: ['#ffe2c6', '#f0a45e', '#c0662a', '#5a2a08'] },
};
const TROPHY_HAND = ['left', 'right', 'left'];   // hand holding the trophy (1st, 2nd, 3rd); the other one sprays
const BOTTLE_HAND = ['right', 'left', 'right'];
const REVEAL_T = [5.6, 4.3, 3.0];
const TROPHY_T = [9.4, 8.5, 7.6];
const POP_T = [14.5, 14.2, 13.9];
const LOOP_T = 22;
const FONT = '"TK Lilita", "Lilita One", "Arial Black", Impact, sans-serif';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const easeInOut = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const elastic = (x) => { x = clamp(x, 0, 1); return x === 0 ? 0 : x === 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3) + 1; };
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function canvasTex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function roundRect(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
function radialTexture(stops, size = 128) {
  const c = mkCanvas(size, size), x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return canvasTex(c);
}
function drawLaurel(x, cx, cy, R, col, dark, leaves = 9, spread = 1.0) {
  for (const s of [-1, 1]) {
    x.strokeStyle = dark; x.lineWidth = R * 0.05; x.beginPath();
    x.arc(cx, cy, R, Math.PI / 2 + s * 0.35, Math.PI / 2 + s * (0.35 + 2.3 * spread), s < 0); x.stroke();
    for (let i = 0; i < leaves; i++) {
      const a = Math.PI / 2 + s * (0.45 + i * (2.2 * spread / leaves));
      const px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
      const tang = a + s * Math.PI / 2;
      for (const k of [-1, 1]) {
        x.save(); x.translate(px, py); x.rotate(tang + k * 0.55 * s + Math.PI / 2);
        x.beginPath(); x.ellipse(0, -R * 0.13, R * 0.07, R * 0.16, 0, 0, Math.PI * 2);
        x.fillStyle = col; x.fill(); x.lineWidth = R * 0.018; x.strokeStyle = dark; x.stroke();
        x.restore();
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------- geometry
function trophyGeometry() { // unit trophy (height 1, base at y = 0)
  const prof = [[0, 0], [0.27, 0], [0.28, 0.03], [0.28, 0.1], [0.23, 0.125], [0.16, 0.145], [0.085, 0.2], [0.06, 0.3], [0.075, 0.355], [0.13, 0.38], [0.07, 0.41], [0.07, 0.45],
    [0.12, 0.5], [0.24, 0.6], [0.32, 0.74], [0.36, 0.9], [0.375, 0.985], [0.35, 1.0], [0.335, 0.91], [0.3, 0.76], [0.21, 0.63], [0.0, 0.6]].map(([r, y]) => new THREE.Vector2(r, y));
  const parts = [new THREE.LatheGeometry(prof, 28)];
  for (const s of [-1, 1]) {
    const t = new THREE.TorusGeometry(0.15, 0.028, 8, 18, Math.PI * 1.1);
    t.rotateZ(s > 0 ? -Math.PI / 2 - 0.15 : Math.PI / 2 + 0.15); t.scale(1, 1.15, 1); t.translate(s * 0.31, 0.79, 0); parts.push(t);
  }
  for (const p of parts) { p.deleteAttribute('uv'); if (p.index) { /* ok */ } }
  return mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p), false);
}
function bottleGeometry() { // champagne bottle, base at y = 0, mouth at y = 0.44; groups: 0 glass, 1 foil/label
  const glass = new THREE.LatheGeometry([[0, 0], [0.066, 0], [0.076, 0.012], [0.077, 0.2], [0.072, 0.24], [0.048, 0.29], [0.03, 0.33], [0.028, 0.43], [0.0, 0.43]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
  const foil = new THREE.LatheGeometry([[0.031, 0.3], [0.05, 0.3], [0.032, 0.335], [0.031, 0.44], [0.0, 0.445]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
  const label = new THREE.CylinderGeometry(0.0785, 0.0785, 0.1, 20, 1, true); label.translate(0, 0.12, 0);
  const g1 = glass.toNonIndexed(), g2 = mergeGeometries([foil.toNonIndexed(), label.toNonIndexed()], false);
  for (const g of [g1, g2]) g.deleteAttribute('uv');
  return mergeGeometries([g1, g2], true);
}
function corkGeometry() {
  const g = new THREE.LatheGeometry([[0, 0], [0.027, 0], [0.028, 0.035], [0.042, 0.045], [0.04, 0.065], [0, 0.07]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
  return g;
}
function beamCylinder(parts, a, b, r, seg = 5) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  g.deleteAttribute('uv');
  parts.push(g.toNonIndexed());
}
function trussBeam(parts, a, b, size = 0.42, bay = 0.6) { // square truss between a and b
  const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length(); dir.normalize();
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(dir, up).normalize(), v = new THREE.Vector3().crossVectors(u, dir).normalize();
  const h = size / 2;
  const corners = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([p, q]) => new THREE.Vector3().addScaledVector(u, p).addScaledVector(v, q));
  for (const c of corners) beamCylinder(parts, a.clone().add(c), b.clone().add(c), 0.035, 6);
  const n = Math.max(1, Math.round(len / bay));
  for (let i = 0; i < n; i++) {
    const p0 = a.clone().addScaledVector(dir, (i / n) * len), p1 = a.clone().addScaledVector(dir, ((i + 1) / n) * len);
    for (let k = 0; k < 4; k++) {
      const c0 = corners[k], c1 = corners[(k + 1) % 4];
      beamCylinder(parts, p0.clone().add(i % 2 ? c0 : c1), p1.clone().add(i % 2 ? c1 : c0), 0.016, 4);
    }
  }
}

// ---------------------------------------------------------------------------------------------- textures
function floorTexture() {
  const S = 1024, c = mkCanvas(S, S), x = c.getContext('2d');
  const N = 28, cell = S / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { x.fillStyle = (i + j) % 2 ? '#0c0a26' : '#22204f'; x.fillRect(i * cell, j * cell, cell + 1, cell + 1); }
  x.strokeStyle = 'rgba(120,110,255,0.25)'; x.lineWidth = 1.5;
  for (let i = 0; i <= N; i++) { x.beginPath(); x.moveTo(i * cell, 0); x.lineTo(i * cell, S); x.stroke(); x.beginPath(); x.moveTo(0, i * cell); x.lineTo(S, i * cell); x.stroke(); }
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(150,90,255,0.5)'); g.addColorStop(0.25, 'rgba(80,60,220,0.25)'); g.addColorStop(0.6, 'rgba(10,8,40,0.3)'); g.addColorStop(1, 'rgba(5,3,20,0.95)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return canvasTex(c);
}
function wallTexture() {
  const W = 1024, H = 512, c = mkCanvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#05041a'); g.addColorStop(0.35, '#16126a'); g.addColorStop(0.7, '#2a1aa8'); g.addColorStop(1, '#3a1e9e');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // LED columns
  for (let i = 0; i < 22; i++) {
    const px = (i + 0.5) * W / 22;
    const lg = x.createLinearGradient(px - 8, 0, px + 8, 0);
    const col = i % 3 === 0 ? '90,200,255' : i % 3 === 1 ? '160,110,255' : '255,90,220';
    lg.addColorStop(0, `rgba(${col},0)`); lg.addColorStop(0.5, `rgba(${col},0.55)`); lg.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = lg; x.fillRect(px - 8, H * 0.25, 16, H * 0.75);
  }
  // bokeh dots
  for (let i = 0; i < 160; i++) {
    const px = Math.random() * W, py = H * (0.15 + Math.random() * 0.8), r = 1 + Math.random() * 4;
    x.fillStyle = `rgba(${Math.random() < 0.5 ? '180,200,255' : '255,160,240'},${0.2 + Math.random() * 0.5})`;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
  // glow band near the floor
  const b = x.createLinearGradient(0, H * 0.75, 0, H); b.addColorStop(0, 'rgba(120,80,255,0)'); b.addColorStop(1, 'rgba(160,100,255,0.6)');
  x.fillStyle = b; x.fillRect(0, H * 0.75, W, H * 0.25);
  return canvasTex(c);
}
function drawBanner(c) {
  const x = c.getContext('2d'), W = c.width, H = c.height;
  x.clearRect(0, 0, W, H);
  const tipY = H * 0.86;
  const path = () => { x.beginPath(); x.moveTo(0, 0); x.lineTo(W, 0); x.lineTo(W, tipY); x.lineTo(W / 2, H - 4); x.lineTo(0, tipY); x.closePath(); };
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3a1690'); g.addColorStop(0.5, '#5a24c8'); g.addColorStop(1, '#3a1690');
  path(); x.fillStyle = g; x.fill();
  x.lineWidth = 10; x.strokeStyle = '#ffffff'; x.save(); x.clip(); x.stroke(); x.restore();
  x.lineWidth = 4; x.strokeStyle = '#a07cff';
  x.beginPath(); x.moveTo(14, 14); x.lineTo(W - 14, 14); x.lineTo(W - 14, tipY - 6); x.lineTo(W / 2, H - 26); x.lineTo(14, tipY - 6); x.closePath(); x.stroke();
  // checkered flag logo
  const s = 22;
  x.save(); x.translate(W / 2, 120); x.rotate(-0.18);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#141024' : '#ffffff'; x.fillRect(-66 + i * s, -44 + j * s + Math.sin(i * 0.9) * 6, s, s); }
  x.restore();
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const txt = (t, y, size, fill) => { x.font = `400 ${size}px ${FONT}`; x.lineWidth = size * 0.18; x.strokeStyle = '#1a0b45'; x.strokeText(t, W / 2, y); x.fillStyle = fill; x.fillText(t, W / 2, y); };
  txt('KART', 260, 72, '#ffffff');
  txt('DO', 330, 54, '#ffd23f');
  txt('BETÃO', 392, 58, '#ff8ad8');
}
function drawFlag(c) {
  const x = c.getContext('2d'), W = c.width, H = c.height, nx = 8, ny = 5;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { x.fillStyle = (i + j) % 2 ? '#15122a' : '#f4f4fa'; x.fillRect(i * W / nx, j * H / ny, W / nx + 1, H / ny + 1); }
}
function drawBlockFace(c, place, name, medal) {
  const x = c.getContext('2d'), W = c.width, H = c.height, M = MEDAL[medal].css;
  x.clearRect(0, 0, W, H);
  // name plate
  const ph = Math.min(H * 0.36, 130), pw = W * 0.94, px = (W - pw) / 2, py = 6;
  roundRect(x, px, py, pw, ph, 18);
  const pg = x.createLinearGradient(0, py, 0, py + ph); pg.addColorStop(0, '#2c2766'); pg.addColorStop(1, '#100c30');
  x.fillStyle = pg; x.fill(); x.lineWidth = 6; x.strokeStyle = M[1]; x.stroke();
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  let fs = ph * 0.7; x.font = `400 ${fs}px ${FONT}`;
  while (x.measureText(name).width > pw * 0.86 && fs > 12) { fs -= 2; x.font = `400 ${fs}px ${FONT}`; }
  x.fillStyle = '#ffffff'; x.fillText(name, W / 2, py + ph * 0.54);
  // laurel + number
  const top = py + ph + 8, avail = H - top - 8;
  const R = Math.min(avail * 0.46, W * 0.26), cy = top + avail * 0.5, cx = W / 2;
  drawLaurel(x, cx, cy + R * 0.05, R, M[1], M[3], 8, 0.95);
  const ns = R * 1.55; x.font = `400 ${ns}px ${FONT}`;
  const ng = x.createLinearGradient(0, cy - ns / 2, 0, cy + ns / 2); ng.addColorStop(0, M[0]); ng.addColorStop(0.5, M[1]); ng.addColorStop(1, M[2]);
  x.lineWidth = ns * 0.12; x.strokeStyle = M[3]; x.strokeText(String(place), cx, cy + ns * 0.06);
  x.fillStyle = ng; x.fillText(String(place), cx, cy + ns * 0.06);
}
function envTexture(renderer) {
  const c = mkCanvas(512, 256), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#2a1a70'); g.addColorStop(0.45, '#3a2aa0'); g.addColorStop(0.55, '#120a3a'); g.addColorStop(1, '#05030f');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  const blob = (px, py, r, col) => { const rg = x.createRadialGradient(px, py, 0, px, py, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = rg; x.fillRect(px - r, py - r, r * 2, r * 2); };
  blob(256, 30, 90, 'rgba(255,250,235,1)'); blob(120, 60, 60, 'rgba(255,90,220,0.9)'); blob(390, 60, 60, 'rgba(90,200,255,0.9)');
  blob(256, 110, 70, 'rgba(255,200,90,0.8)'); blob(30, 100, 50, 'rgba(160,100,255,0.8)'); blob(480, 100, 50, 'rgba(160,100,255,0.8)');
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  if (!renderer) return { texture: t, dispose() { t.dispose(); } };
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromEquirectangular(t);
  pm.dispose(); t.dispose();
  return { texture: rt.texture, dispose() { rt.dispose(); } };
}

// ---------------------------------------------------------------------------------------------- shaders
const BEAM_VS = `
varying float vV; varying vec3 vN; varying vec3 vView; varying vec3 vCol;
void main() {
  vV = uv.y;
  mat4 m = modelMatrix * instanceMatrix;
  vec4 wp = m * vec4(position, 1.0);
  vN = normalize(mat3(m) * normal);
  vView = normalize(cameraPosition - wp.xyz);
  vCol = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BEAM_FS = `
varying float vV; varying vec3 vN; varying vec3 vView; varying vec3 vCol;
void main() {
  float f = abs(dot(normalize(vN), normalize(vView)));
  float a = (0.12 + 0.88 * pow(vV, 2.2)) * pow(f, 1.6);
  gl_FragColor = vec4(vCol * a, 1.0);
}`;
const PART_VS = `
attribute float aSize; attribute float aAlpha; attribute float aTint;
uniform float uScale;
varying float vAlpha; varying float vTint;
void main() {
  vAlpha = aAlpha; vTint = aTint;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FOAM_FS = `
varying float vAlpha; varying float vTint;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p);
  if (d > 1.0 || vAlpha <= 0.0) discard;
  float hl = smoothstep(0.5, 0.0, length(p - vec2(-0.35, -0.35)));
  vec3 col = mix(vec3(1.0, 0.93, 0.62), vec3(1.0, 1.0, 0.97), vTint) + hl * 0.35;
  float a = vAlpha * (1.0 - smoothstep(0.55, 1.0, d));
  gl_FragColor = vec4(col, a);
}`;
const SPARK_FS = `
varying float vAlpha; varying float vTint;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p); if (vAlpha <= 0.0 || d > 1.0) discard;
  float core = exp(-d * d * 10.0);
  float star = max(0.0, 1.0 - abs(p.x) * 7.0) * max(0.0, 1.0 - abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 7.0) * max(0.0, 1.0 - abs(p.x));
  vec3 col = mix(vec3(1.0, 0.75, 0.25), vec3(1.0, 0.97, 0.85), vTint);
  gl_FragColor = vec4(col * (core + star * 0.6) * vAlpha, 1.0);
}`;

// ============================================================================================== ceremony
export function createPodiumCeremony({ renderer, camera, podium = [], audio = null, trophies = true } = {}) {
  // trophies:false (after a regular race) → no trophy handover: reveal, then straight to the champagne
  const SH = trophies ? 0 : -4.0;
  const POPT = POP_T.map(t => t + SH), LOOPT = LOOP_T + SH, BOTTLE_T = 11.8 + SH, SHAKE_T = 12.35 + SH;
  const FREE = trophies ? 'raise' : 'cheer'; // what the trophy hand does while spraying
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07051c);
  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };
  const env = envTexture(renderer);
  scene.environment = env.texture;
  const prev = renderer ? { exposure: renderer.toneMappingExposure } : null;
  const prevFov = camera ? camera.fov : 50;
  if (renderer) renderer.toneMappingExposure = 1.0;

  // ---------------- lights
  scene.add(new THREE.HemisphereLight(0x9aa6ff, 0x2a1050, 1.25));
  const key = new THREE.DirectionalLight(0xfff1de, 2.6); key.position.set(2.5, 9, 11); key.target.position.set(0, 1.5, 0); scene.add(key, key.target);
  const rimA = new THREE.PointLight(0xff4fd0, 60, 22, 1.6); rimA.position.set(-6, 6, -1); scene.add(rimA);
  const rimB = new THREE.PointLight(0x40c8ff, 60, 22, 1.6); rimB.position.set(6, 6, -1); scene.add(rimB);
  const front = new THREE.PointLight(0xffe2b0, 25, 16, 1.5); front.position.set(0, 3.5, 6); scene.add(front);

  // ---------------- floor + backdrop
  const floorTex = keep(floorTexture());
  const floorMat = keep(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.16, metalness: 0.55, envMapIntensity: 0.9 }));
  const floor = new THREE.Mesh(keep(new THREE.CircleGeometry(16, 64)), floorMat); floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const wallTex = keep(wallTexture());
  const wall = new THREE.Mesh(keep(new THREE.CylinderGeometry(15, 15, 18, 48, 1, true, Math.PI - 1.25, 2.5)), keep(new THREE.MeshBasicMaterial({ map: wallTex, side: THREE.BackSide })));
  wall.position.set(0, 7.0, 3); scene.add(wall);

  // ---------------- truss, poles, fixtures (one metal mesh + one dark mesh)
  const trussParts = [], darkParts = [];
  const TY = 8.6;
  trussBeam(trussParts, new THREE.Vector3(-10.5, TY, -1.6), new THREE.Vector3(10.5, TY, -1.6));
  trussBeam(trussParts, new THREE.Vector3(-9, TY - 0.9, 2.6), new THREE.Vector3(9, TY - 0.9, 2.6));
  for (const s of [-1, 1]) {
    trussBeam(trussParts, new THREE.Vector3(s * 10.5, 0, -1.6), new THREE.Vector3(s * 10.5, TY, -1.6));
    trussBeam(trussParts, new THREE.Vector3(s * 9, TY - 0.9, 2.6), new THREE.Vector3(s * 10.5, TY, -1.6), 0.36);
  }
  const fixtures = []; // {pos, kind}
  for (let i = 0; i < 6; i++) fixtures.push({ pos: new THREE.Vector3(-7.5 + i * 3, TY - 0.45, -1.6), kind: 'mover', i });
  for (let i = 0; i < 3; i++) fixtures.push({ pos: new THREE.Vector3(PODS[i].x, TY - 1.35, 2.6), kind: 'spot', i });
  for (const [px, pz] of [[-8.2, 3.2], [8.2, 3.2], [-6.4, -3.6], [6.4, -3.6]]) fixtures.push({ pos: new THREE.Vector3(px, 0.35, pz), kind: 'floor' });
  for (const f of fixtures) {
    const hang = f.kind !== 'floor';
    const yoke = new THREE.BoxGeometry(0.42, 0.12, 0.2); yoke.translate(f.pos.x, f.pos.y + (hang ? 0.3 : -0.25), f.pos.z); darkParts.push(yoke.toNonIndexed());
    const headG = new THREE.CylinderGeometry(0.2, 0.24, 0.42, 10); headG.translate(f.pos.x, f.pos.y, f.pos.z); darkParts.push(headG.toNonIndexed());
  }
  for (const g of darkParts) g.deleteAttribute('uv');
  // banner poles + flag poles
  const BANNER = [{ x: -7.4, z: -2.8 }, { x: 7.4, z: -2.8 }];
  for (const b of BANNER) {
    beamCylinder(trussParts, new THREE.Vector3(b.x - 1.25, 7.25, b.z), new THREE.Vector3(b.x + 1.25, 7.25, b.z), 0.05, 8);
    for (const s of [-1, 1]) beamCylinder(trussParts, new THREE.Vector3(b.x + s * 1.25, 0, b.z), new THREE.Vector3(b.x + s * 1.25, 7.4, b.z), 0.05, 8);
  }
  const FLAGS = [ // pole base, pole top, mirrored
    { a: new THREE.Vector3(-2.9, 0, -4.0), b: new THREE.Vector3(-3.5, 6.0, -4.0), m: true },
    { a: new THREE.Vector3(2.9, 0, -4.0), b: new THREE.Vector3(3.5, 6.0, -4.0), m: false },
  ];
  for (const f of FLAGS) beamCylinder(trussParts, f.a, f.b, 0.04, 8);
  const trussGeo = keep(mergeGeometries(trussParts, false));
  const metalMat = keep(new THREE.MeshStandardMaterial({ color: 0xb4bad0, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.1 }));
  scene.add(new THREE.Mesh(trussGeo, metalMat));
  const darkGeo = keep(mergeGeometries(darkParts, false));
  scene.add(new THREE.Mesh(darkGeo, keep(new THREE.MeshStandardMaterial({ color: 0x1c1c26, roughness: 0.4, metalness: 0.6 }))));
  // LED pillars
  const ledParts = [];
  for (const [px, pz, hh] of [[-8.6, -3.4, 7], [8.6, -3.4, 7], [-9.6, -0.8, 6], [9.6, -0.8, 6], [-5.0, -5.2, 6.5], [5.0, -5.2, 6.5]]) { const g = new THREE.BoxGeometry(0.16, hh, 0.16); g.translate(px, hh / 2, pz); g.deleteAttribute('uv'); ledParts.push(g.toNonIndexed()); }
  scene.add(new THREE.Mesh(keep(mergeGeometries(ledParts, false)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.3, 2.2), toneMapped: false }))));

  // ---------------- beams (instanced additive cones, one draw call)
  const beamGeo = keep(new THREE.CylinderGeometry(0.06, 1, 1, 18, 1, true)); beamGeo.translate(0, -0.5, 0);
  const beamMat = keep(new THREE.ShaderMaterial({ vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, fixtures.length);
  beams.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(fixtures.length * 3), 3);
  beams.frustumCulled = false; beams.renderOrder = 5; scene.add(beams);
  const BEAM_COLS = [new THREE.Color(0.25, 0.35, 1.0), new THREE.Color(0.7, 0.25, 1.0), new THREE.Color(1.0, 0.25, 0.8)];
  // lens flares + floor pools (instanced additive quads)
  const flareTex = keep(radialTexture([[0, 'rgba(255,255,255,1)'], [0.15, 'rgba(255,255,255,0.9)'], [0.4, 'rgba(160,170,255,0.25)'], [1, 'rgba(0,0,0,0)']]));
  const flares = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: flareTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), fixtures.length);
  flares.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(fixtures.length * 3), 3);
  flares.frustumCulled = false; flares.renderOrder = 6; scene.add(flares);
  const poolTex = keep(radialTexture([[0, 'rgba(255,255,255,0.9)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(0,0,0,0)']]));
  const POOLS = 6 + 3 + 3;
  const poolGeo = keep(new THREE.PlaneGeometry(1, 1)); poolGeo.rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeo, keep(new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 })), POOLS);
  pools.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(POOLS * 3), 3);
  pools.frustumCulled = false; pools.renderOrder = 4; scene.add(pools);

  // ---------------- banners (shared waving geometry)
  const bannerCanvas = mkCanvas(256, 640); drawBanner(bannerCanvas);
  const bannerTex = keep(canvasTex(bannerCanvas));
  const bannerGeo = keep(new THREE.PlaneGeometry(2.4, 6.0, 4, 12)); bannerGeo.translate(0, -3.0, 0);
  const bannerBase = Float32Array.from(bannerGeo.attributes.position.array);
  const bannerMat = keep(new THREE.MeshStandardMaterial({ map: bannerTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.35 }));
  for (const b of BANNER) { const m = new THREE.Mesh(bannerGeo, bannerMat); m.position.set(b.x, 7.2, b.z + 0.06); scene.add(m); }

  // ---------------- checkered flags (shared waving geometry)
  const flagCanvas = mkCanvas(256, 160); drawFlag(flagCanvas);
  const flagTex = keep(canvasTex(flagCanvas));
  const flagGeo = keep(new THREE.PlaneGeometry(1.9, 1.2, 14, 6)); flagGeo.translate(0.95, -0.6, 0);
  const flagBase = Float32Array.from(flagGeo.attributes.position.array);
  const flagMat = keep(new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.65 }));
  for (const f of FLAGS) {
    const m = new THREE.Mesh(flagGeo, flagMat); m.position.copy(f.b); m.position.y -= 0.05;
    m.scale.x = f.m ? -1 : 1; m.rotation.y = f.m ? 0.35 : -0.35; scene.add(m);
  }

  // ---------------- giant glowing trophy + laurel
  const trophyGeo = keep(trophyGeometry());
  const bigGold = keep(new THREE.MeshStandardMaterial({ color: 0xffe27a, roughness: 0.25, metalness: 1, emissive: 0x8a6a10, emissiveIntensity: 0.9, envMapIntensity: 1.1 }));
  const BIG = new THREE.Vector3(0, 3.0, -5.2);
  const bigTrophy = new THREE.Mesh(trophyGeo, bigGold); bigTrophy.position.copy(BIG); bigTrophy.scale.setScalar(3.9); scene.add(bigTrophy);
  {
    const lp = [], R = 2.75, C = new THREE.Vector3(0, BIG.y + 2.0, BIG.z + 0.2);
    for (const s of [-1, 1]) {
      const n = 13;
      const arcPts = [];
      for (let i = 0; i <= n; i++) {
        const th = -1.45 + i * (2.55 / n);
        const p = new THREE.Vector3(C.x + s * Math.cos(th) * R, C.y + Math.sin(th) * R, C.z); arcPts.push(p);
        const tang = Math.atan2(Math.cos(th), -Math.sin(th) * s); // direction along the arc (upwards)
        const sc = 1 - i / n * 0.45;
        for (const k of [-1, 1]) {
          const g = new THREE.SphereGeometry(1, 8, 6); g.scale(0.13 * sc, 0.36 * sc, 0.05);
          g.translate(0, 0.3 * sc, 0); g.rotateZ(tang - Math.PI / 2 + k * 0.6 * s * -1);
          g.translate(p.x, p.y, p.z + k * 0.02); g.deleteAttribute('uv'); lp.push(g.toNonIndexed());
        }
      }
      const curve = new THREE.CatmullRomCurve3(arcPts); const tube = new THREE.TubeGeometry(curve, 30, 0.05, 5, false); tube.deleteAttribute('uv'); lp.push(tube.toNonIndexed());
    }
    const laurel = new THREE.Mesh(keep(mergeGeometries(lp, false)), bigGold); scene.add(laurel);
  }
  const glowTex = keep(radialTexture([[0, 'rgba(255,220,140,0.95)'], [0.3, 'rgba(255,170,60,0.45)'], [0.65, 'rgba(200,80,255,0.12)'], [1, 'rgba(0,0,0,0)']], 256));
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(11, 11)), keep(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  glow.position.set(0, BIG.y + 2.1, BIG.z - 0.6); scene.add(glow);
  const raysCanvas = mkCanvas(512, 512);
  { const x = raysCanvas.getContext('2d'); x.translate(256, 256); for (let i = 0; i < 18; i++) { x.rotate(Math.PI * 2 / 18); const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(255,230,160,0.55)'); g.addColorStop(1, 'rgba(255,230,160,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(256, -22); x.lineTo(256, 22); x.closePath(); x.fill(); } }
  const rays = new THREE.Mesh(keep(new THREE.PlaneGeometry(16, 16)), keep(new THREE.MeshBasicMaterial({ map: keep(canvasTex(raysCanvas)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 })));
  rays.position.set(0, BIG.y + 2.1, BIG.z - 0.8); scene.add(rays);

  // ---------------- podium blocks
  const blockMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b1946, roughness: 0.22, metalness: 0.55, envMapIntensity: 1.0 }));
  const neonParts = [];
  const blocks = [];
  const shape = (w, d, r) => { const s = new THREE.Shape(); const hw = w / 2, hd = d / 2; s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r); s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd); s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd); return s; };
  const slab = (w, d, r, h) => { const g = new THREE.ExtrudeGeometry(shape(w, d, r), { depth: h, bevelEnabled: false, curveSegments: 6 }); g.rotateX(-Math.PI / 2); return g; };
  for (let i = 0; i < 3; i++) {
    const P = PODS[i], ch = podium[i];
    const g = new THREE.Group(); g.position.set(P.x, 0, 0); scene.add(g);
    const body = new THREE.Mesh(keep(slab(P.w, DEPTH, 0.28, P.h - 0.1)), blockMat); g.add(body);
    const medal = MEDAL[P.medal];
    const topMat = keep(new THREE.MeshStandardMaterial({ color: medal.hex, roughness: 0.25, metalness: 1, emissive: medal.emissive, emissiveIntensity: 0.6, envMapIntensity: 1.4 }));
    const top = new THREE.Mesh(keep(slab(P.w + 0.08, DEPTH + 0.08, 0.32, 0.12)), topMat); top.position.y = P.h - 0.12; g.add(top);
    // base neon outline
    { const s = shape(P.w + 0.3, DEPTH + 0.3, 0.4); s.holes.push(new THREE.Path(shape(P.w + 0.14, DEPTH + 0.14, 0.34).getPoints(8).reverse())); const ng = new THREE.ShapeGeometry(s, 8); ng.rotateX(-Math.PI / 2); ng.translate(P.x, 0.02, 0); ng.deleteAttribute('uv'); neonParts.push(ng.index ? ng.toNonIndexed() : ng); }
    // front decal (name plate + laurel number)
    const dw = P.w - 0.5, dh = P.h - 0.18;
    const fc = mkCanvas(512, Math.round(512 * dh / dw));
    const name = ch?.name || '—';
    drawBlockFace(fc, i + 1, name, P.medal);
    const ft = keep(canvasTex(fc));
    const fm = keep(new THREE.MeshBasicMaterial({ map: ft, transparent: true, alphaTest: 0.02, color: 0x555566 }));
    const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(dw, dh)), fm); face.position.set(0, (P.h - 0.12) / 2 - 0.01, DEPTH / 2 + 0.012); g.add(face);
    blocks.push({ group: g, topMat, faceMat: fm, faceCanvas: fc, faceTex: ft, name, medal: P.medal });
  }
  const neonMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1.2, 2.0), toneMapped: false }));
  scene.add(new THREE.Mesh(keep(mergeGeometries(neonParts, false)), neonMat));

  // blob shadows under the drivers
  const blobTex = keep(radialTexture([[0, 'rgba(0,0,0,0.7)'], [0.6, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0)']], 64));
  const blobGeo = keep(new THREE.PlaneGeometry(1, 1)); blobGeo.rotateX(-Math.PI / 2);
  const blobs = new THREE.InstancedMesh(blobGeo, keep(new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })), 3);
  blobs.frustumCulled = false; scene.add(blobs);

  // fonts → redraw canvas text once the web font is available
  if (document.fonts?.load) {
    document.fonts.load(`400 40px ${FONT}`).then(() => {
      if (disposed) return;
      drawBanner(bannerCanvas); bannerTex.needsUpdate = true;
      blocks.forEach((b, i) => { drawBlockFace(b.faceCanvas, i + 1, b.name, b.medal); b.faceTex.needsUpdate = true; });
    }).catch(() => {});
  }

  // ---------------- drivers, trophies, bottles, corks
  const medalMats = ['gold', 'silver', 'bronze'].map(m => keep(new THREE.MeshStandardMaterial({ color: MEDAL[m].hex, roughness: 0.18, metalness: 1, emissive: MEDAL[m].emissive, emissiveIntensity: 0.5, envMapIntensity: 1.7 })));
  const bottleGeo = keep(bottleGeometry());
  const glassMat = keep(new THREE.MeshStandardMaterial({ color: 0x1d5a2c, roughness: 0.12, metalness: 0.35, envMapIntensity: 1.6 }));
  const foilMat = keep(new THREE.MeshStandardMaterial({ color: 0xffd25a, roughness: 0.3, metalness: 1, envMapIntensity: 1.4 }));
  const corkGeo = keep(corkGeometry());
  const corkMat = keep(new THREE.MeshStandardMaterial({ color: 0xc89a62, roughness: 0.8 }));
  const BOTTLE_GRIP = 0.17; // bottle is held around this height
  const MOUTH = new THREE.Vector3(0, 0.44 - BOTTLE_GRIP, 0);
  const racers = [];
  for (let i = 0; i < 3; i++) {
    const ch = podium[i]; if (!ch) { racers.push(null); continue; }
    const d = createStandingDriver(ch);
    const P = PODS[i];
    d.group.position.set(P.x, P.h, 0.05);
    d.group.visible = false;
    scene.add(d.group);
    const trophy = new THREE.Mesh(trophyGeo, medalMats[i]); trophy.scale.setScalar(0.001); trophy.visible = false;
    trophy.position.y = -0.13; d.handAnchors[TROPHY_HAND[i]].add(trophy);
    const bottle = new THREE.Mesh(bottleGeo, [glassMat, foilMat]); bottle.position.y = -BOTTLE_GRIP; bottle.visible = false; bottle.scale.setScalar(0.001);
    const bottlePivot = new THREE.Group(); bottlePivot.add(bottle); d.handAnchors[BOTTLE_HAND[i]].add(bottlePivot);
    const cork = new THREE.Mesh(corkGeo, corkMat); cork.position.copy(MOUTH).add(new THREE.Vector3(0, -0.005, 0)); cork.visible = false; bottlePivot.add(cork);
    racers.push({ i, d, P, trophy, bottle, bottlePivot, cork, trophyT: -1, bottleT: -1, spraying: false, popped: false, corkFly: null, hitCool: 0, sprayK: 0, emitAcc: 0 });
  }

  // ---------------- confetti (instanced quads)
  const CONF = 380;
  const confMat = keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const confetti = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(0.07, 0.12)), confMat, CONF);
  confetti.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CONF * 3), 3);
  confetti.frustumCulled = false; scene.add(confetti);
  const CONF_COLS = [0xffc928, 0xff4fa3, 0x36e0ff, 0x8a6bff, 0xffffff, 0x3ccf5a, 0xff7a2f].map(c => new THREE.Color(c));
  const cf = { p: new Float32Array(CONF * 3), v: new Float32Array(CONF * 3), r: new Float32Array(CONF * 3), w: new Float32Array(CONF * 3), alive: new Uint8Array(CONF), rain: false, next: 0 };
  for (let k = 0; k < CONF; k++) { confetti.setColorAt(k, CONF_COLS[k % CONF_COLS.length]); cf.w[k * 3] = (Math.random() - 0.5) * 9; cf.w[k * 3 + 1] = (Math.random() - 0.5) * 7; cf.w[k * 3 + 2] = (Math.random() - 0.5) * 5; }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _z = new THREE.Vector3(0, 0, 0), _p = new THREE.Vector3();
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let k = 0; k < CONF; k++) confetti.setMatrixAt(k, zeroM);
  function spawnConfetti(k, x, y, z, vx, vy, vz) {
    cf.alive[k] = 1; cf.p[k * 3] = x; cf.p[k * 3 + 1] = y; cf.p[k * 3 + 2] = z; cf.v[k * 3] = vx; cf.v[k * 3 + 1] = vy; cf.v[k * 3 + 2] = vz;
    cf.r[k * 3] = Math.random() * 6; cf.r[k * 3 + 1] = Math.random() * 6; cf.r[k * 3 + 2] = Math.random() * 6;
  }
  let confCursor = 0;
  function confettiBurst(n = 160) { // two cannons at the sides of the podium + a shower from above
    for (let j = 0; j < n; j++) {
      const k = confCursor; confCursor = (confCursor + 1) % CONF;
      if (j % 3 === 2) spawnConfetti(k, (Math.random() - 0.5) * 9, 7 + Math.random() * 2, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 1, -1, 0);
      else { const s = j % 3 ? 1 : -1; spawnConfetti(k, s * 3.6, 0.6, 1.0, -s * (1.5 + Math.random() * 3), 8 + Math.random() * 5, (Math.random() - 0.3) * 2); }
    }
  }

  // ---------------- particles: champagne foam (normal blend) + gold sparkles (additive)
  function makePoints(N, fs, blending) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    const tint = new Float32Array(N); for (let k = 0; k < N; k++) tint[k] = Math.random();
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 40);
    const m = new THREE.ShaderMaterial({ vertexShader: PART_VS, fragmentShader: fs, uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false, blending });
    const pts = new THREE.Points(geo, m); pts.frustumCulled = false; scene.add(pts);
    keep(geo); keep(m);
    return { N, geo, m, pts, p: geo.attributes.position.array, size: geo.attributes.aSize.array, alpha: geo.attributes.aAlpha.array,
      v: new Float32Array(N * 3), life: new Float32Array(N), max: new Float32Array(N), base: new Float32Array(N), owner: new Int8Array(N).fill(-1), kind: new Uint8Array(N), cursor: 0 };
  }
  const foam = makePoints(2200, FOAM_FS, THREE.NormalBlending); foam.pts.renderOrder = 8;
  const spark = makePoints(500, SPARK_FS, THREE.AdditiveBlending); spark.pts.renderOrder = 9;
  function emit(P, x, y, z, vx, vy, vz, life, size, owner = -1, kind = 0) {
    const k = P.cursor; P.cursor = (P.cursor + 1) % P.N;
    P.p[k * 3] = x; P.p[k * 3 + 1] = y; P.p[k * 3 + 2] = z; P.v[k * 3] = vx; P.v[k * 3 + 1] = vy; P.v[k * 3 + 2] = vz;
    P.life[k] = life; P.max[k] = life; P.base[k] = size; P.owner[k] = owner; P.kind[k] = kind;
  }
  function sparkleBurst(pos, n = 40, spd = 2.5, size = 0.22) {
    for (let j = 0; j < n; j++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), s = spd * (0.4 + Math.random() * 0.6);
      emit(spark, pos.x, pos.y, pos.z, Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s + 1, Math.sin(b) * Math.sin(a) * s, 0.6 + Math.random() * 0.6, size * (0.6 + Math.random() * 0.8), -1, 1);
    }
  }

  // ---------------- state & helpers
  let T = 0, disposed = false, lastSkipT = -1;
  const camState = { az: 0, look: new THREE.Vector3(0, 2, 0) };
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), Yv = new THREE.Vector3(0, 1, 0);
  const headWorld = (r, out) => out.set(r.P.x, r.P.h + r.d.group.children[0].position.y + 1.55, 0.2);
  const events = [];
  const at = (t, fn) => events.push({ t, fn, done: false });
  const live = racers.filter(Boolean);

  // reveal: jump up onto the block from behind
  for (const r of live) at(REVEAL_T[r.i], () => {
    r.d.group.visible = true; r.revealT = REVEAL_T[r.i];
    r.d.setPose({ left: 'hip', right: 'hip' });
    audio?.play?.('whoosh', { volume: 0.5 });
    if (r.i === 0) confettiBurst(140);
  });
  for (const r of live) at(REVEAL_T[r.i] + 0.85, () => { r.d.setPose(r.i === 0 ? { left: 'cheer', right: 'cheer' } : { [TROPHY_HAND[r.i]]: 'wave', [BOTTLE_HAND[r.i]]: 'hip' }); r.d.jump(r.i === 0 ? 0.35 : 0.2); });
  at(6.9, () => { for (const r of live) r.d.setPose({ left: 'wave', right: 'hip' }); });
  // trophies
  if (trophies) for (const r of live) {
    at(TROPHY_T[r.i], () => {
      r.trophy.visible = true; r.trophyT = 0; r.d.setPose({ [TROPHY_HAND[r.i]]: 'hold', [BOTTLE_HAND[r.i]]: 'thumb' });
      r.trophy.getWorldPosition(tmpV); sparkleBurst(tmpV.setY(tmpV.y + 0.3), r.i === 0 ? 90 : 45, r.i === 0 ? 3.5 : 2.4, r.i === 0 ? 0.3 : 0.22);
      audio?.play?.(r.i === 0 ? 'itemGet' : 'pop', { volume: 0.7 });
      if (r.i === 0) confettiBurst(220);
    });
    at(TROPHY_T[r.i] + 0.4, () => { r.d.setPose({ [TROPHY_HAND[r.i]]: 'raise' }); r.d.jump(r.i === 0 ? 0.45 : 0.25); });
    at(TROPHY_T[r.i] + 1.4, () => r.d.setPose({ [BOTTLE_HAND[r.i]]: 'cheer' }));
  }
  at(trophies ? 10.6 : 6.4, () => { cf.rain = true; });
  // bottles: appear, shake, pop
  for (const r of live) {
    at(BOTTLE_T + r.i * 0.12, () => { r.bottle.visible = true; r.bottleT = 0; r.d.setPose({ [BOTTLE_HAND[r.i]]: 'hold' }); r.d.setBounce(0); });
    at(SHAKE_T, () => { r.d.setPose({ [BOTTLE_HAND[r.i]]: 'shake' }); r.d.setShake(BOTTLE_HAND[r.i], 1); });
    at(POPT[r.i] - 0.25, () => { r.d.setShake(BOTTLE_HAND[r.i], 0); aimRacer(r, true); r.d.setPose({ [BOTTLE_HAND[r.i]]: 'spray' }); });
    at(POPT[r.i], () => popCork(r));
    at(POPT[r.i] + 0.22, () => { r.spraying = true; r.d.setBounce(r.i === 0 ? 0.55 : 0.4); });
  }
  events.sort((a, b) => a.t - b.t);

  function popCork(r) {
    if (r.popped) return; r.popped = true;
    r.cork.getWorldPosition(tmpV); r.bottlePivot.getWorldQuaternion(tmpQ);
    const dir = tmpV2.set(0, 1, 0).applyQuaternion(tmpQ);
    r.bottlePivot.remove(r.cork); scene.add(r.cork); r.cork.position.copy(tmpV); r.cork.quaternion.copy(tmpQ);
    r.corkFly = { v: dir.clone().multiplyScalar(7.5).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 2.5, 0.8)), spin: new THREE.Vector3(Math.random() * 20, Math.random() * 20, 0), t: 0 };
    sparkleBurst(tmpV, 30, 2.2, 0.35);
    for (let j = 0; j < 60; j++) { const s = 2 + Math.random() * 4; emit(foam, tmpV.x, tmpV.y, tmpV.z, dir.x * s + (Math.random() - 0.5) * 2, dir.y * s + (Math.random() - 0.5) * 2, dir.z * s + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 0.4, 0.05 + Math.random() * 0.05, r.i); }
    audio?.play?.('pop', { pitch: 0.7 + r.i * 0.08, volume: 1 });
    if (r.i === 0) audio?.play?.('explosion', { volume: 0.25 });
  }

  // aiming: 2nd and 3rd spray toward 1st; 1st sweeps both sides
  const aimTarget = new THREE.Vector3();
  function aimRacer(r, upward = false) {
    const first = racers[0];
    if (r.i === 0) {
      const sw = Math.sin(T * 1.25);
      const L = racers[1] || racers[2], R = racers[2] || racers[1];
      if (L && R) { headWorld(sw < 0 ? L : R, aimTarget); aimTarget.y -= 0.45; }
      else aimTarget.set(sw * 3, 4, 1);
      r.d.setTurn(clamp(Math.sign(aimTarget.x) * 0.35, -0.4, 0.4));
    } else if (first) {
      headWorld(first, aimTarget); aimTarget.y -= 0.45 + Math.sin(T * 2.3 + r.i) * 0.15; aimTarget.x += r.P.x < 0 ? -0.15 : 0.15;
      r.d.setTurn(r.P.x < 0 ? 0.5 : -0.5);
    } else aimTarget.set(0, 4, 1);
    // ballistic launch direction from the bottle mouth
    r.bottlePivot.localToWorld(tmpV.copy(MOUTH));
    const dx = aimTarget.x - tmpV.x, dz = aimTarget.z - tmpV.z, dy = aimTarget.y - tmpV.y;
    const hd = Math.hypot(dx, dz), v = SPRAY_SPEED, g = GRAV;
    let ang = 0.6;
    const disc = v ** 4 - g * (g * hd * hd + 2 * dy * v * v);
    if (disc > 0 && hd > 0.1) ang = Math.atan((v * v - Math.sqrt(disc)) / (g * hd)) * 0.74 + Math.atan((v * v + Math.sqrt(disc)) / (g * hd)) * 0.26; // between flat and lob → visible arc
    if (upward) ang = Math.max(ang, 1.0);
    const dirW = tmpV2.set(hd > 0.01 ? dx / hd * Math.cos(ang) : 0, Math.sin(ang), hd > 0.01 ? dz / hd * Math.cos(ang) : 0).normalize();
    // → body-local
    r.d.body.getWorldQuaternion(tmpQ); tmpQ.invert();
    r.d.setAim(BOTTLE_HAND[r.i], dirW.applyQuaternion(tmpQ));
  }
  const SPRAY_SPEED = 6.4, GRAV = 6.5;

  function groundAt(x, z) {
    for (const P of PODS) if (Math.abs(x - P.x) < P.w / 2 && Math.abs(z) < DEPTH / 2) return P.h;
    return 0;
  }

  // ---------------- camera framing
  function frame(dt) {
    if (!camera) return;
    const aspect = camera.aspect || 1;
    const portrait = aspect < 0.9;
    const fov = portrait ? 56 : 44;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2)), tanH = tanV * aspect;
    const HW = portrait ? 3.4 : 3.6, HH = portrait ? 2.6 : 2.0;
    const dist0 = Math.max(HW / tanH, HH / (tanV * 0.7));
    const cy = portrait ? 3.0 : 2.0;
    // sweep in (0..3.2 s), then gentle reveal pans, then a slow orbit / dolly
    const sweep = easeInOut(T / 3.4);
    let az = (1 - sweep) * 0.95, dist = dist0 * (1 + (1 - sweep) * 0.9), up = (1 - sweep) * 5.5, lookX = 0;
    if (T > 3 && T < 7.4) { // follow the reveals a bit
      const idx = T < 4.3 ? 2 : T < 5.6 ? 1 : 0;
      lookX = PODS[idx].x * (portrait ? 0.25 : 0.18) * smooth((T - 3) / 0.6) * (1 - smooth((T - 6.6) / 0.8));
    }
    const T0 = 12 + SH, late = smooth((T - T0) / 3);
    az += late * Math.sin((T - T0) * 0.22) * 0.2;
    dist *= 1 - late * (0.04 + Math.sin((T - T0) * 0.31) * 0.04);
    const shake = T > POPT[2] && T < POPT[0] + 0.3 ? 0.015 : 0;
    camState.look.set(lookX, cy + (1 - sweep) * 0.8, 0);
    camera.position.set(lookX + Math.sin(az) * dist, cy + 0.75 + up + dist * 0.06, Math.cos(az) * dist);
    if (shake) camera.position.x += (Math.random() - 0.5) * shake;
    camera.lookAt(camState.look);
    const h = renderer ? renderer.getDrawingBufferSize(tmpV).y : innerHeight;
    foam.m.uniforms.uScale.value = spark.m.uniforms.uScale.value = h / (2 * tanV);
  }

  // ---------------- per-frame
  const lookTmp = new THREE.Vector3();
  function update(dt) {
    if (disposed) return;
    dt = Math.min(dt || 0, 0.1);
    T += dt;
    for (const e of events) if (!e.done && T >= e.t) { e.done = true; try { e.fn(); } catch (err) { console.warn('[podium]', err); } }
    const loopT = T - LOOPT;
    // celebration loop: spray 5 s, then 3 s of cheering / jumping, repeat
    if (loopT >= 0) {
      const c = loopT % 8, cycle = Math.floor(loopT / 8);
      const spraying = c < 5;
      for (const r of live) {
        if (r.spraying !== spraying) {
          r.spraying = spraying;
          if (spraying) { r.d.setPose({ [BOTTLE_HAND[r.i]]: 'spray', [TROPHY_HAND[r.i]]: FREE }); r.d.setBounce(r.i === 0 ? 0.55 : 0.4); }
          else { r.d.setPose({ [BOTTLE_HAND[r.i]]: 'cheer', [TROPHY_HAND[r.i]]: trophies ? 'raise' : 'wave' }); r.d.setTurn(0); r.d.setBounce(0.85); }
        }
      }
      if (c < dt * 1.01 && cycle > 0) confettiBurst(120);
    }

    // drivers
    for (const r of live) {
      const d = r.d;
      if (r.revealT !== undefined) { // jump arc from behind the block onto it
        const k = clamp((T - r.revealT) / 0.75, 0, 1);
        const z0 = -1.9, y0 = -r.P.h;
        d.group.position.set(r.P.x, r.P.h + (y0 * (1 - k)) + Math.sin(k * Math.PI) * 1.3, 0.05 + z0 * (1 - k));
        d.group.rotation.y = (1 - k) * Math.PI * (r.P.x < 0 ? -1 : 1) * 0.5;
        if (k >= 1 && !r.landed) { r.landed = true; sparkleBurst(tmpV.set(r.P.x, r.P.h + 0.1, 0.3), 25, 2, 0.2); }
      }
      if (r.trophyT >= 0 && r.trophyT < 1) { r.trophyT = Math.min(1, r.trophyT + dt / 0.6); r.trophy.scale.setScalar(Math.max(0.001, 0.52 * elastic(r.trophyT))); }
      if (r.bottleT >= 0 && r.bottleT < 1) { r.bottleT = Math.min(1, r.bottleT + dt / 0.45); r.bottle.scale.setScalar(Math.max(0.001, elastic(r.bottleT))); if (r.bottleT >= 1) r.cork.visible = true; }
      if (r.bottleT >= 0 && !r.cork.visible && !r.popped && r.bottleT > 0.5) r.cork.visible = true;
      if (r.spraying) aimRacer(r);
      d.update(dt);
      // cork flight
      if (r.corkFly) {
        const c = r.corkFly; c.t += dt; c.v.y -= 9.8 * dt;
        r.cork.position.addScaledVector(c.v, dt); r.cork.rotation.x += c.spin.x * dt; r.cork.rotation.y += c.spin.y * dt;
        if (c.t > 2.2 || r.cork.position.y < -0.5) { r.cork.visible = false; r.corkFly = null; }
      }
      if (r.hitCool > 0) r.hitCool -= dt;
    }
    // trophy sparkle twinkles while raised
    if (trophies && T > TROPHY_T[2] && Math.random() < dt * 14) {
      const r = live[(Math.random() * live.length) | 0];
      if (r && r.trophy.visible) { r.trophy.getWorldPosition(tmpV); tmpV.x += (Math.random() - 0.5) * 0.4; tmpV.y += 0.15 + Math.random() * 0.35; emit(spark, tmpV.x, tmpV.y, tmpV.z + 0.1, 0, 0.3, 0, 0.5, 0.18 + Math.random() * 0.14, -1, 1); }
    }
    // champagne emission
    for (const r of live) {
      if (!r.spraying) { r.sprayK = Math.max(0, r.sprayK - dt * 4); continue; }
      r.sprayK = Math.min(1, r.sprayK + dt * 3);
      const pulse = 0.65 + 0.35 * Math.sin(T * 9 + r.i * 2);
      r.emitAcc += dt * 520 * r.sprayK * pulse;
      r.bottlePivot.getWorldQuaternion(tmpQ);
      const ax = tmpV2.set(0, 1, 0).applyQuaternion(tmpQ);
      r.bottlePivot.localToWorld(lookTmp.copy(MOUTH));
      while (r.emitAcc >= 1) {
        r.emitAcc -= 1;
        const s = SPRAY_SPEED * (0.82 + Math.random() * 0.3);
        const sp = 0.06 * s;
        const vx = ax.x * s + (Math.random() - 0.5) * sp, vy = ax.y * s + (Math.random() - 0.5) * sp, vz = ax.z * s + (Math.random() - 0.5) * sp;
        const j = Math.random() * dt; // spread the emission over the frame → continuous stream, no clumps
        emit(foam, lookTmp.x + vx * j, lookTmp.y + vy * j - GRAV * j * j * 0.5, lookTmp.z + vz * j, vx, vy - GRAV * j, vz,
          0.9 + Math.random() * 0.45, 0.04 + Math.random() * 0.05, r.i, 0);
      }
    }
    // foam particles
    {
      const P = foam, g = GRAV, drag = Math.exp(-0.35 * dt);
      for (let k = 0; k < P.N; k++) {
        if (P.life[k] <= 0) { P.alpha[k] = 0; P.size[k] = 0; continue; }
        P.life[k] -= dt;
        const k3 = k * 3;
        P.v[k3] *= drag; P.v[k3 + 2] *= drag; P.v[k3 + 1] = P.v[k3 + 1] * drag - (P.kind[k] === 2 ? g * 1.4 : g) * dt;
        const x = P.p[k3] += P.v[k3] * dt, y = P.p[k3 + 1] += P.v[k3 + 1] * dt, z = P.p[k3 + 2] += P.v[k3 + 2] * dt;
        const age = 1 - P.life[k] / P.max[k];
        P.alpha[k] = P.life[k] <= 0 ? 0 : Math.min(1, P.life[k] * 4) * (P.kind[k] === 2 ? 0.7 : 0.85);
        P.size[k] = P.base[k] * (1 + age * (P.kind[k] === 2 ? 0.2 : 0.45));
        if (P.kind[k] === 0) {
          // hits another racer → splash
          for (const r of live) {
            if (r.i === P.owner[k] && age < 0.5) continue;
            if (!r.d.group.visible) continue;
            const bx = r.d.group.position.x, by = r.d.group.position.y + r.d.body.position.y, bz = r.d.group.position.z;
            const dx = x - bx, dz = z - bz;
            if (dx * dx + dz * dz < 0.12 && y > by + 0.3 && y < by + 1.3 && r.i !== P.owner[k]) {
              P.life[k] = 0; P.alpha[k] = 0;
              const n = Math.random() < 0.35 ? 2 : Math.random() < 0.5 ? 1 : 0;
              for (let j = 0; j < n; j++) emit(foam, x, y, z + 0.12, (Math.random() - 0.5) * 2.2 + dx * 3, 0.6 + Math.random() * 1.6, (Math.random() - 0.3) * 0.8, 0.35 + Math.random() * 0.25, 0.03 + Math.random() * 0.03, -1, 2);
              if (r.hitCool <= 0 && Math.random() < 0.05) { r.hitCool = 1.2; r.d.jump(0.12); }
              break;
            }
          }
          if (P.life[k] > 0 && y < groundAt(x, z)) {
            P.life[k] = 0; P.alpha[k] = 0;
            if (Math.random() < 0.25) emit(foam, x, groundAt(x, z) + 0.03, z, (Math.random() - 0.5) * 1.5, 0.8 + Math.random(), (Math.random() - 0.5) * 1.5, 0.3, 0.05, -1, 2);
          }
        } else if (y < groundAt(x, z)) { P.life[k] = 0; P.alpha[k] = 0; }
      }
      P.geo.attributes.position.needsUpdate = true; P.geo.attributes.aSize.needsUpdate = true; P.geo.attributes.aAlpha.needsUpdate = true;
    }
    // sparkles
    {
      const P = spark;
      for (let k = 0; k < P.N; k++) {
        if (P.life[k] <= 0) { P.alpha[k] = 0; continue; }
        P.life[k] -= dt; const k3 = k * 3;
        P.v[k3 + 1] -= 1.6 * dt; P.v[k3] *= 0.97; P.v[k3 + 2] *= 0.97;
        P.p[k3] += P.v[k3] * dt; P.p[k3 + 1] += P.v[k3 + 1] * dt; P.p[k3 + 2] += P.v[k3 + 2] * dt;
        const a = Math.max(0, P.life[k] / P.max[k]);
        P.alpha[k] = a * (0.6 + 0.4 * Math.sin(T * 30 + k));
        P.size[k] = P.base[k] * (0.5 + a * 0.7);
      }
      P.geo.attributes.position.needsUpdate = true; P.geo.attributes.aSize.needsUpdate = true; P.geo.attributes.aAlpha.needsUpdate = true;
    }
    // confetti
    {
      if (cf.rain) {
        cf.next -= dt;
        while (cf.next <= 0) { cf.next += 0.03; const k = confCursor; confCursor = (confCursor + 1) % CONF; if (!cf.alive[k] || cf.p[k * 3 + 1] < 0.2) spawnConfetti(k, (Math.random() - 0.5) * 12, 8 + Math.random(), (Math.random() - 0.5) * 4 - 0.5, 0, -1, 0); }
      }
      for (let k = 0; k < CONF; k++) {
        if (!cf.alive[k]) continue;
        const k3 = k * 3;
        cf.v[k3 + 1] = Math.max(cf.v[k3 + 1] - 9.8 * dt, -1.1); // terminal velocity (paper)
        cf.v[k3] *= Math.exp(-1.2 * dt); cf.v[k3 + 2] *= Math.exp(-1.2 * dt);
        cf.p[k3] += (cf.v[k3] + Math.sin(T * 2 + k) * 0.35) * dt; cf.p[k3 + 1] += cf.v[k3 + 1] * dt; cf.p[k3 + 2] += cf.v[k3 + 2] * dt;
        cf.r[k3] += cf.w[k3] * dt; cf.r[k3 + 1] += cf.w[k3 + 1] * dt; cf.r[k3 + 2] += cf.w[k3 + 2] * dt;
        const gy = groundAt(cf.p[k3], cf.p[k3 + 2]);
        if (cf.p[k3 + 1] < gy + 0.01) { cf.p[k3 + 1] = gy + 0.01; cf.v[k3] = cf.v[k3 + 1] = cf.v[k3 + 2] = 0; cf.w[k3] *= 0.9; cf.w[k3 + 1] *= 0.9; cf.w[k3 + 2] *= 0.9; cf.r[k3] = Math.PI / 2; }
        _e.set(cf.r[k3], cf.r[k3 + 1], cf.r[k3 + 2]); _q.setFromEuler(_e);
        _m.compose(_p.set(cf.p[k3], cf.p[k3 + 1], cf.p[k3 + 2]), _q, _s);
        confetti.setMatrixAt(k, _m);
      }
      confetti.instanceMatrix.needsUpdate = true;
    }
    // beams / flares / pools
    {
      let pi = 0;
      for (let f = 0; f < fixtures.length; f++) {
        const F = fixtures[f];
        let dir, len, col, inten;
        if (F.kind === 'mover') {
          const a = Math.sin(T * 0.55 + F.i * 1.3) * 0.55, b = Math.cos(T * 0.42 + F.i * 0.7) * 0.35;
          dir = tmpV.set(Math.sin(a) * 0.9, -1, 0.35 + b).normalize(); len = (F.pos.y) / -dir.y; col = BEAM_COLS[F.i % 3]; inten = 0.42;
        } else if (F.kind === 'floor') {
          const a = Math.sin(T * 0.6 + F.pos.x) * 0.35;
          dir = tmpV.set(-Math.sign(F.pos.x) * 0.45 + a, 1, F.pos.z > 0 ? -0.35 : 0.2).normalize(); len = 11; col = F.pos.z > 0 ? BEAM_COLS[0] : BEAM_COLS[2]; inten = 0.38;
        } else {
          const r = racers[F.i]; const on = r?.revealT !== undefined ? smooth((T - r.revealT) / 0.4) : 0;
          const tx = PODS[F.i].x, ty = PODS[F.i].h;
          dir = tmpV.set(tx - F.pos.x, ty - F.pos.y, 0 - F.pos.z); len = dir.length() + 0.4; dir.normalize();
          col = PODS[F.i].medal === 'gold' ? new THREE.Color(1, 0.85, 0.5) : PODS[F.i].medal === 'silver' ? new THREE.Color(0.8, 0.85, 1) : new THREE.Color(1, 0.7, 0.45);
          inten = on * (0.5 - 0.15 * smooth((T - 11) / 2));
          // pool on the block top
          pools.setMatrixAt(6 + F.i, _m.compose(_p.set(tx, ty + 0.012, 0.05), _q.identity(), _s.set(1.7, 1, 1.7)));
          pools.setColorAt(6 + F.i, tmpV2.set(col.r, col.g, col.b).multiplyScalar(on * 0.9));
          // reflection streak on the floor in front of the block
          pools.setMatrixAt(9 + F.i, _m.compose(_p.set(tx, 0.015, DEPTH / 2 + 1.0), _q.identity(), _s.set(PODS[F.i].w * 0.9, 1, 1.9)));
          const mc = new THREE.Color(MEDAL[PODS[F.i].medal].hex);
          pools.setColorAt(9 + F.i, tmpV2.set(mc.r, mc.g, mc.b).multiplyScalar(0.18 + on * 0.25));
          _s.set(1, 1, 1);
        }
        const spread = F.kind === 'spot' ? 0.15 : 0.11;
        _q.setFromUnitVectors(tmpV2.set(0, -1, 0), dir);
        _m.compose(F.pos, _q, _p.set(len * spread, len, len * spread));
        beams.setMatrixAt(f, _m);
        beams.setColorAt(f, tmpV2.set(col.r, col.g, col.b).multiplyScalar(inten));
        // flare (faces the camera)
        const fs = F.kind === 'spot' ? 0.4 + inten * 2 : 1.3;
        flares.setMatrixAt(f, _m.compose(F.pos, camera ? camera.quaternion : _q.identity(), _p.set(fs, fs, fs)));
        flares.setColorAt(f, tmpV2.set(col.r, col.g, col.b).multiplyScalar(F.kind === 'spot' ? inten * 2 : 1.2).addScalar(0.15));
        if (F.kind === 'mover' && pi < 6) { // pool where the beam hits the floor
          const hit = _p.copy(F.pos).addScaledVector(dir, len);
          pools.setMatrixAt(pi, _m.compose(hit.setY(0.012), _q.identity(), _s.set(2.6, 1, 2.6)));
          pools.setColorAt(pi, tmpV2.set(col.r, col.g, col.b).multiplyScalar(0.35));
          _s.set(1, 1, 1); pi++;
        }
      }
      beams.instanceMatrix.needsUpdate = true; beams.instanceColor.needsUpdate = true;
      flares.instanceMatrix.needsUpdate = true; flares.instanceColor.needsUpdate = true;
      pools.instanceMatrix.needsUpdate = true; pools.instanceColor.needsUpdate = true;
    }
    // block name plates light up on reveal
    blocks.forEach((b, i) => {
      const r = racers[i]; const on = r?.revealT !== undefined ? smooth((T - r.revealT) / 0.5) : (r ? 0 : 1);
      const v = 0.33 + on * 0.67; b.faceMat.color.setRGB(v, v, v);
      b.topMat.emissiveIntensity = 0.35 + on * 0.5 + (i === 0 ? Math.sin(T * 3) * 0.1 : 0);
    });
    // blob shadows
    for (let i = 0; i < 3; i++) {
      const r = racers[i];
      const s = r && r.d.group.visible && r.revealT !== undefined && T - r.revealT > 0.6 ? 0.9 / (1 + r.d.body.position.y * 2) : 0;
      blobs.setMatrixAt(i, _m.compose(_p.set(PODS[i].x, PODS[i].h + 0.008, 0.08), _q.identity(), _s.set(s * 0.9, 1, s * 0.7)));
      _s.set(1, 1, 1);
    }
    blobs.instanceMatrix.needsUpdate = true;
    // waving cloth
    {
      const pa = flagGeo.attributes.position.array;
      for (let k = 0; k < pa.length; k += 3) { const x = flagBase[k], y = flagBase[k + 1]; pa[k + 2] = Math.sin(x * 3.2 - T * 7 + y * 0.8) * 0.13 * (x / 1.9) + Math.sin(x * 1.3 - T * 3) * 0.05 * (x / 1.9); pa[k + 1] = y - x * x * 0.03; }
      flagGeo.attributes.position.needsUpdate = true; flagGeo.computeVertexNormals();
      const ba = bannerGeo.attributes.position.array;
      for (let k = 0; k < ba.length; k += 3) { const x = bannerBase[k], y = bannerBase[k + 1]; ba[k + 2] = Math.sin(y * 0.9 + T * 1.6 + x * 0.6) * 0.09 * (-y / 6); }
      bannerGeo.attributes.position.needsUpdate = true;
    }
    rays.rotation.z = T * 0.12;
    glow.material.opacity = 0.85 + Math.sin(T * 2.2) * 0.15;
    bigTrophy.rotation.y = Math.sin(T * 0.4) * 0.25;
    bigGold.emissiveIntensity = 0.8 + Math.sin(T * 2.2) * 0.2 + (T > TROPHY_T[0] && T < TROPHY_T[0] + 0.6 ? 0.8 : 0);
    rimA.intensity = 55 + Math.sin(T * 1.7) * 15; rimB.intensity = 55 + Math.cos(T * 1.5) * 15;
    frame(dt);
  }

  function skip() {
    if (T >= POPT[0] + 0.3) return;
    const target = POPT[0] + 0.3;
    // fast-forward through the timeline (events fire in order; motions settle)
    while (T < target) update(1 / 30);
  }

  function dispose() {
    if (disposed) return; disposed = true;
    for (const r of live) { r.d.dispose(); if (r.cork.parent) r.cork.parent.remove(r.cork); }
    for (const o of disposables) { try { o.dispose(); } catch (e) { /* */ } }
    for (const o of [beams, flares, pools, confetti, blobs]) { try { o.dispose(); } catch (e) { /* */ } }
    env.dispose();
    scene.clear();
    if (renderer && prev) renderer.toneMappingExposure = prev.exposure;
    if (camera) { camera.fov = prevFov; camera.updateProjectionMatrix(); }
  }

  update(0);
  return {
    scene, update, skip, dispose,
    get phase() { return T < 3 ? 'intro' : T < (trophies ? TROPHY_T[2] : BOTTLE_T) ? 'reveal' : T < BOTTLE_T ? 'trophies' : T < LOOPT ? 'champagne' : 'celebrate'; },
    trophies,
    get time() { return T; },
    racers: live.map(r => r.d),
  };
}
