// Kart Família Buscapé — realistic circuits. Owner: Agent TRACK.
// export TRACKS, createTrack(scene, trackId, renderer)
//
// Track API (ARCH.md) + extras:
//   getNearest(pos, hint), wallHalfWidth(i), startGrid(n)/getStartGrid(n), itemBoxSpots, boostPads,
//   introCamera, minimap, startLights {setLights(n), setGo(), reset()}, update(dt,time), setShadowFocus(v3),
//   dispose()  (restores scene.background / fog / environment)
//   theme.exposure (renderer.toneMappingExposure to use), fxTheme (Effects.setTheme id), music (AudioManager theme)
//   setWetness(w 0..1)  wet road look (darker, glossy, puddles)            — driven by js/weather.js
//   setOvercast(o 0..1) rain sky: sky blend, dimmer sun, denser fog, wet IBL — driven by js/weather.js
//   setFlash(f 0..1)    lightning flash
import * as THREE from 'three';
import { LAYOUTS } from './tracks/layouts.js';
import * as TX from './tracks/textures.js';
import { mulberry32, smoothstep, mergeGeometries } from './tracks/util.js';
import { createSky } from './tracks/sky.js';
import { buildScenery } from './tracks/scenery.js';

const S = (deg) => deg * Math.PI / 180;
const sunDir = (elevDeg, azDeg) => [Math.cos(S(elevDeg)) * Math.cos(S(azDeg)), Math.sin(S(elevDeg)), Math.cos(S(elevDeg)) * Math.sin(S(azDeg))];

export const TRACKS = [
  {
    id: 'sunshine', name: 'Autódromo Paulista', short: 'Autódromo Paulista', cup: 'Copa do Betão', accent: '#f2c500', music: 'sunshine', fxTheme: 'sunshine',
    theme: {
      key: 'sunshine', exposure: 0.95, rainChance: 0.33,
      road: { base: '#66686b', light: '#7c7e80', dark: '#4c4e51', patch: '#505255', edge: '#ecebe6' },
      curb: { colors: ['#1a8a3e', '#f2c400', '#1f4fae', '#efefea'], block: 1.2 },
      shoulder: { color: '#2b8a48', width: 1.5 },
      wall: {
        type: 'concrete', height: 1.05, concrete: '#a4a39e', fence: { height: 3.2, where: 'all' },
        panels: [
          { bg: '#c8102e', fg: '#ffffff', text: '*', reps: 3, size: 70 },
          { bg: '#efefea', fg: '#1a3a8a', text: '*', reps: 3, size: 70 },
          { bg: '#1a3a8a', fg: '#f2c400', text: '*', reps: 3, size: 70 },
          { bg: '#1a8a3e', fg: '#ffffff', text: '*', reps: 3, size: 70 },
          { bg: '#efefea', fg: '#c8102e', text: '*', reps: 3, size: 70 },
          { bg: '#202020', fg: '#ffffff', text: '*', reps: 3, size: 70 },
          { bg: '#b8b7b2' },
        ],
        rows: [0, 6, 1, 2, 6, 3, 4, 6, 5, 6],
      },
      grass: { base: '#3d6426', tip: '#6c8c3c', dry: '#958c58', soil: '#54473a', dryAmt: 0.25 },
      groundTint: ['#ffffff', '#e8efe0'], farLand: '#a4b494',
      sky: { turbidity: 2.4, rayleigh: 1.4, mie: 0.004, mieG: 0.82, gain: 0.9, cover: 0.17, cirrus: 0.8, cloudScale: 0.45, cloudDark: 0.66, haze: '#c5d6e8', ground: '#56603f', cloudTint: '#c0c7d0', seed: 3, rain: { cloudTint: '#8d939b', cloudDark: 0.5, haze: '#a3abb4', gain: 0.6 } },
      fog: { color: '#c3d3e2', density: 0.00105, rainColor: '#9aa2aa', rainDensity: 0.004 },
      hemi: { sky: '#bcd6f2', ground: '#5d6142', intensity: 0.25 },
      sun: { color: '#fff1dc', intensity: 3.3, dir: sunDir(52, 205), shadow: 1 },
      env: 0.9,
    },
  },
  {
    id: 'canyon', name: 'Circuito da Serra', short: 'Circuito da Serra', cup: 'Copa do Betão', accent: '#e0262c', music: 'canyon', fxTheme: 'canyon',
    theme: {
      key: 'canyon', exposure: 0.95, rainChance: 0.3,
      road: { base: '#6e7074', light: '#86888b', dark: '#525458', patch: '#56585b', edge: '#f2f2ee', lineW: 14 },
      curb: { colors: ['#cf1f2a', '#f2f0ea'], block: 1.0 },
      shoulder: { color: '#8f8a7c', width: 2.2 },
      wall: {
        type: 'armco', height: 1.0, concrete: '#a8a6a0', fence: { height: 3.0, where: 'start' },
        panels: [
          { bg: '#1d2a44', fg: '#ffffff', text: '*', reps: 3, size: 66 },
          { bg: '#efefea', fg: '#cf1f2a', text: '*', reps: 3, size: 66 },
          { bg: '#b8b7b2' },
        ],
        rows: [0, 1],
      },
      grass: { base: '#7d6c36', tip: '#b89c5c', dry: '#c4ad7c', soil: '#6a5638', dryAmt: 0.6 },
      groundTint: ['#ffffff', '#f0e2c0'], farLand: '#98a284',
      sky: { turbidity: 3.2, rayleigh: 1.1, mie: 0.006, mieG: 0.84, gain: 0.95, cover: 0.13, cirrus: 0.35, cloudScale: 0.42, cloudDark: 0.72, haze: '#cfe0ee', ground: '#5d6040', cloudTint: '#cbd2da', seed: 11, rain: { cloudTint: '#8d949c', cloudDark: 0.5, haze: '#a4acb5', gain: 0.6 } },
      fog: { color: '#c4d6e6', density: 0.0009, rainColor: '#9ea6ae', rainDensity: 0.0038 },
      hemi: { sky: '#c4dbf4', ground: '#7a6a44', intensity: 0.25 },
      sun: { color: '#ffe9cc', intensity: 3.4, dir: sunDir(34, 30), shadow: 1 },
      env: 0.9,
    },
  },
  {
    id: 'snow', name: 'Circuito Litoral', short: 'Circuito Litoral', cup: 'Copa do Betão', accent: '#36c6e0', music: 'neon', fxTheme: 'sunshine',
    theme: {
      key: 'snow', exposure: 0.95, rainChance: 0.37,
      road: { base: '#6c6662', light: '#827c77', dark: '#55504c', patch: '#58534f', edge: '#f2f2ee' },
      curb: { colors: ['#1f5fbf', '#f2f2ee'], block: 1.0 },
      shoulder: { color: '#56b8c8', width: 1.1 },
      wall: {
        type: 'concrete', height: 1.25, concrete: '#c9c6bd', fence: { height: 3.6, where: 'all' },
        panels: [
          { bg: '#f0cc12', fg: '#111111', text: '*', reps: 2, size: 64, arrow: true },
          { bg: '#f0cc12', fg: '#111111', text: '' },
          { bg: '#f0cc12', fg: '#111111', text: '' },
          { bg: '#f0cc12', fg: '#111111', text: '' },
          { bg: '#f0cc12', fg: '#111111', text: '*', reps: 2, size: 64, arrow: true },
          { bg: '#f0cc12', fg: '#111111', text: '' },
          { bg: '#f0cc12' },
        ],
        rows: [0, 1, 2, 4, 3, 5],
      },
      grass: { base: '#3a6224', tip: '#67893a', dry: '#8e8c56', soil: '#5e5040', dryAmt: 0.2 },
      groundTint: ['#ffffff', '#e4f0d8'], farLand: '#aec2a0',
      sky: { turbidity: 2.2, rayleigh: 1.5, mie: 0.0045, mieG: 0.8, gain: 0.9, cover: 0.4, cirrus: 0.1, cloudScale: 0.4, cloudDark: 0.6, haze: '#cfe0ef', ground: '#5a6650', cloudTint: '#c4cad3', seed: 21, rain: { cloudTint: '#8a9098', cloudDark: 0.48, haze: '#a1a9b2', gain: 0.6 } },
      fog: { color: '#cbdcea', density: 0.00095, rainColor: '#9ba3ab', rainDensity: 0.004 },
      hemi: { sky: '#c2dbf4', ground: '#62684a', intensity: 0.25 },
      sun: { color: '#fff4e2', intensity: 3.5, dir: sunDir(62, 150), shadow: 1 },
      env: 0.95,
    },
  },
  {
    id: 'neon', name: 'Circuito Metropolitano', short: 'Circuito Metropolitano', cup: 'Copa do Betão', accent: '#9aa4b0', music: 'canyon', fxTheme: 'sunshine',
    theme: {
      key: 'neon', exposure: 1.05, rainChance: 0.42,
      road: { base: '#5c5e61', light: '#6e7073', dark: '#45474a', patch: '#4a4c4f', edge: '#e8e8e4' },
      curb: { colors: ['#178a3c', '#efefea', '#f2c400', '#efefea'], block: 1.2 },
      shoulder: { color: '#2a8346', width: 1.4 },
      wall: {
        type: 'concrete', height: 1.15, concrete: '#8e8d88', fence: { height: 3.2, where: 'all' },
        panels: [
          { bg: '#141414', fg: '#f4f4f4', text: 'KART DO BETÃO', reps: 2, size: 84 },
          { bg: '#141414', fg: '#f4f4f4', text: 'BETÃO RACING', reps: 2, size: 84 },
          { bg: '#141414', fg: '#f2c400', text: 'BETÃO GP', reps: 3, size: 84 },
          { bg: '#141414', fg: '#f4f4f4', text: 'TURBO', reps: 4, size: 84 },
          { bg: '#141414', fg: '#f4f4f4', text: 'GRANDE PRÊMIO DO BETÃO', reps: 2, size: 80 },
          { bg: '#1a1a1a' },
          { bg: '#1a1a1a' },
        ],
        rows: [0, 5, 1, 5, 2, 3, 5, 4],
      },
      grass: { base: '#3c6028', tip: '#64843e', dry: '#828256', soil: '#4c4335', dryAmt: 0.18 },
      groundTint: ['#ffffff', '#e2eadb'], farLand: '#a4b09c',
      sky: { turbidity: 6, rayleigh: 0.8, mie: 0.008, mieG: 0.7, gain: 0.75, cover: 0.85, cirrus: 0, cloudScale: 0.55, cloudDark: 0.5, overcast: 0.82, haze: '#aeb5bd', ground: '#4e5448', cloudTint: '#b1b7bf', seed: 31, sunDisc: 0, rain: { cloudTint: '#868c94', cloudDark: 0.45, haze: '#9aa1a9', gain: 0.5 } },
      fog: { color: '#a9b0b8', density: 0.0016, rainColor: '#939aa2', rainDensity: 0.0042 },
      hemi: { sky: '#c4cad2', ground: '#55584a', intensity: 0.8 },
      sun: { color: '#e8ecf2', intensity: 1.15, dir: sunDir(48, 120), shadow: 0.45 },
      env: 1.25,
    },
  },
];

const TMP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------------------------
// Ribbon builder. rows: arrays of vertices {p, u, v, u1, v1, c?: Color, line?: number}
function ribbon(rows, { color = false, line = false } = {}) {
  const cols = rows[0].length, n = rows.length * cols;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2);
  const col = color ? new Float32Array(n * 3) : null, ln = line ? new Float32Array(n) : null;
  let k = 0;
  for (const row of rows) for (const v of row) {
    pos[k * 3] = v.p.x; pos[k * 3 + 1] = v.p.y; pos[k * 3 + 2] = v.p.z;
    uv[k * 2] = v.u; uv[k * 2 + 1] = v.v; uv1[k * 2] = v.u1 ?? v.u; uv1[k * 2 + 1] = v.v1 ?? v.v;
    if (col) { col[k * 3] = v.c.r; col[k * 3 + 1] = v.c.g; col[k * 3 + 2] = v.c.b; }
    if (ln) ln[k] = v.line;
    k++;
  }
  const idx = [];
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
    idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (ln) g.setAttribute('aLine', new THREE.BufferAttribute(ln, 1));
  g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------------------------
// PBR surface material with: detail albedo (roughnessMap.r), wetness (darken + gloss + puddles),
// optional racing-line rubber (aLine attribute), optional mowing stripes (aNear attribute).
function surfaceMaterial(params, hooks) {
  const { wet, detailAmp = 0, puddles = false, rubber = false, stripes = false, wetDark = 0.5, wetGloss = 0.15, antiTile = 0.12 } = hooks;
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = wet;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP;
        ${rubber ? 'attribute float aLine; varying float vLine;' : ''}
        ${stripes ? 'attribute float aNear; varying float vNear;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        ${rubber ? 'vLine = aLine;' : ''}
        ${stripes ? 'vNear = aNear;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet;
        varying vec3 vWP;
        ${rubber ? 'varying float vLine;' : ''}
        ${stripes ? 'varying float vNear;' : ''}
        float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float macroN = vn(vWP.xz * 0.045) * 0.65 + vn(vWP.xz * 0.21) * 0.35;
        diffuseColor.rgb *= 1.0 + (macroN - 0.5) * ${(antiTile * 2).toFixed(3)};
        ${detailAmp > 0 ? `diffuseColor.rgb *= 1.0 + (texture2D(roughnessMap, vRoughnessMapUv).r - 0.5) * ${(detailAmp * 2).toFixed(3)};` : ''}
        ${rubber ? `float rl = exp(-pow((vMapUv.x - vLine) / 0.085, 2.0)) * (0.75 + 0.25 * vn(vWP.xz * 0.3));
          diffuseColor.rgb *= 1.0 - 0.32 * rl;` : 'float rl = 0.0;'}
        ${stripes ? `{ float st = step(0.5, fract(dot(vWP.xz, vec2(0.8, 0.6)) / 14.0)) - 0.5;
          diffuseColor.rgb *= 1.0 + st * 0.16 * vNear; }` : ''}
        float puddle = 0.0;
        ${puddles ? `puddle = smoothstep(0.62, 0.72, vn(vWP.xz * 0.11) * 0.7 + vn(vWP.xz * 0.47) * 0.3) * smoothstep(0.35, 0.8, uWet);` : ''}
        diffuseColor.rgb *= mix(1.0, ${wetDark.toFixed(3)}, uWet) * (1.0 - puddle * 0.25);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - rl * 0.12, 0.04, 1.0);
        roughnessFactor = mix(roughnessFactor, ${wetGloss.toFixed(3)}, uWet * 0.85);
        roughnessFactor = mix(roughnessFactor, 0.02, puddle);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(puddle, uWet * 0.35)));`);
  };
  m.customProgramCacheKey = () => `surf${detailAmp}${puddles}${rubber}${stripes}${wetDark}${wetGloss}${antiTile}`;
  return m;
}

// Copy a non-indexed template (position/normal/color) N times with per-instance transforms -> 1 geometry.
function stamp(tpl, mats) {
  const P = tpl.attributes.position.array, Nn = tpl.attributes.normal.array, C = tpl.attributes.color.array;
  const n = P.length / 3, pos = new Float32Array(n * 3 * mats.length), nor = new Float32Array(n * 3 * mats.length), col = new Float32Array(n * 3 * mats.length);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  mats.forEach((m, k) => {
    nm.getNormalMatrix(m);
    const e = m.elements, ne = nm.elements, o = k * n * 3;
    for (let i = 0; i < n * 3; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      pos[o + i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pos[o + i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pos[o + i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = Nn[i], b = Nn[i + 1], c = Nn[i + 2];
      v.set(ne[0] * a + ne[3] * b + ne[6] * c, ne[1] * a + ne[4] * b + ne[7] * c, ne[2] * a + ne[5] * b + ne[8] * c).normalize();
      nor[o + i] = v.x; nor[o + i + 1] = v.y; nor[o + i + 2] = v.z;
    }
    col.set(C, o);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const _Y = new THREE.Vector3(0, 1, 0);
const postMatrix = (p, yaw) => new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x, p.y, p.z);

// ---------------------------------------------------------------------------------------------
export function createTrack(scene, trackId, renderer) {
  const id = trackId === 'frost' ? 'snow' : trackId; // legacy alias
  const def = TRACKS.find((t) => t.id === id) || TRACKS[0];
  const theme = def.theme;
  const layout = LAYOUTS[def.id];
  let aniso = 8;
  try { aniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4); } catch (e) { /* */ }
  TX.setAniso(aniso);
  const t0 = performance.now();

  const root = new THREE.Group();
  root.name = 'track:' + def.id;
  scene.add(root);
  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };
  const animators = [];
  const shared = { time: { value: 0 } };
  const wetU = { value: 0 };

  // =====================================================================
  // 1. Centreline
  // =====================================================================
  const sc = layout.scale || 1;
  const curve = new THREE.CatmullRomCurve3(layout.ctrl.map((p) => new THREE.Vector3(p[0] * sc, 0, p[1] * sc)), true, 'centripetal', 0.5);
  curve.arcLengthDivisions = 6000;
  const L = curve.getLength();
  const N = Math.round(L / 1.0);
  const ds = L / N;
  let raw = curve.getSpacedPoints(N).slice(0, N);
  {
    const sp = new THREE.Vector3(layout.ctrl[1][0] * sc, 0, layout.ctrl[1][1] * sc);
    let bi = 0, bd = Infinity;
    raw.forEach((p, i) => { const d = p.distanceToSquared(sp); if (d < bd) { bd = d; bi = i; } });
    raw = raw.slice(bi).concat(raw.slice(0, bi));
  }
  const ys = new Float32Array(N);
  {
    let amp = 1;
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < N; i++) {
        const s = i * ds;
        const w = smoothstep(30, 170, Math.min(s, L - s));
        let y = 0, y0 = 0;
        for (const [A, k, ph] of layout.hills) { y += A * Math.sin((2 * Math.PI * k * s) / L + ph); y0 += A * Math.sin(ph); }
        ys[i] = (y - y0 * (1 - w)) * w * amp;
      }
      let maxSlope = 0;
      for (let i = 0; i < N; i++) maxSlope = Math.max(maxSlope, Math.abs(ys[(i + 1) % N] - ys[i]) / ds);
      if (maxSlope < 0.11) break;
      amp *= 0.1 / maxSlope;
    }
  }
  const points = raw.map((p, i) => new THREE.Vector3(p.x, ys[i], p.z));
  const tangents = [], rights = [];
  for (let i = 0; i < N; i++) {
    const a = points[(i - 1 + N) % N], b = points[(i + 1) % N];
    const t = new THREE.Vector3().subVectors(b, a).normalize();
    tangents.push(t);
    const h = Math.hypot(t.x, t.z) || 1;
    rights.push(new THREE.Vector3(-t.z / h, 0, t.x / h));
  }
  const curvRaw = new Float32Array(N), curv = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = tangents[(i - 4 + N) % N], b = tangents[(i + 4) % N];
    curvRaw[i] = -Math.atan2(a.z * b.x - a.x * b.z, a.x * b.x + a.z * b.z) / (8 * ds);
  }
  for (let i = 0; i < N; i++) { let s = 0; for (let o = -6; o <= 6; o++) s += curvRaw[(i + o + N) % N]; curv[i] = s / 13; }
  const street = def.id === 'snow';
  const halfWidths = new Array(N), wallOffset = new Array(N);
  {
    const hwRaw = new Float32Array(N);
    for (let i = 0; i < N; i++) hwRaw[i] = layout.halfWidth + 0.8 * Math.min(1, Math.abs(curv[i]) * 35);
    const woRaw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let s = 0; for (let o = -15; o <= 15; o++) s += hwRaw[(i + o + N) % N];
      halfWidths[i] = s / 31;
      // street circuit: walls tight to the road; permanent circuits: more run-off on corners
      woRaw[i] = street ? 4.3 : 5.2 + 2.2 * Math.min(1, Math.abs(curv[i]) * 40);
    }
    for (let i = 0; i < N; i++) { let s = 0; for (let o = -20; o <= 20; o++) s += woRaw[(i + o + N) % N]; wallOffset[i] = halfWidths[i] + s / 41; }
  }
  const kerb = new Uint8Array(N);
  {
    const k0 = new Uint8Array(N);
    for (let i = 0; i < N; i++) k0[i] = Math.abs(curv[i]) > 1 / 95 ? 1 : 0;
    for (let i = 0; i < N; i++) { if (!k0[i]) continue; for (let o = -10; o <= 10; o++) kerb[(i + o + N) % N] = 1; }
    for (let i = 0; i < N; i++) { const s = i * ds; if (Math.min(s, L - s) < 40) kerb[i] = 0; }
  }
  // racing line (lateral fraction -1..1): inside of corners
  const lineLat = new Float32Array(N);
  {
    const tmp = new Float32Array(N);
    for (let i = 0; i < N; i++) tmp[i] = -Math.max(-0.72, Math.min(0.72, curv[i] * 32));
    const R = 22;
    for (let i = 0; i < N; i++) { let s = 0, w = 0; for (let o = -R; o <= R; o++) { const k = Math.exp(-(o * o) / (2 * 10 * 10)); s += tmp[(i + o + N) % N] * k; w += k; } lineLat[i] = s / w; }
  }
  // Visual racing line for the rubber (lateral metres): elastic-band minimum-curvature relaxation
  // -> outside at entry, inside at the apex, outside at exit. Plus rubber intensity + braking zones.
  const rLineX = new Float32Array(N), rubAmt = new Float32Array(N), brakeAmt = new Float32Array(N);
  {
    for (let i = 0; i < N; i++) rLineX[i] = lineLat[i] * halfWidths[i] * 0.6;
    for (const k of [30, 20, 12, 7]) {
      for (let it = 0; it < 40; it++) {
        for (let i = 0; i < N; i++) {
          const a = (i - k + N) % N, b = (i + k) % N;
          const mx = (points[a].x + rights[a].x * rLineX[a] + points[b].x + rights[b].x * rLineX[b]) * 0.5;
          const mz = (points[a].z + rights[a].z * rLineX[a] + points[b].z + rights[b].z * rLineX[b]) * 0.5;
          const x = (mx - points[i].x) * rights[i].x + (mz - points[i].z) * rights[i].z;
          const lim = halfWidths[i] - 1.6;
          rLineX[i] = x < -lim ? -lim : x > lim ? lim : x;
        }
      }
    }
    const kc = new Float32Array(N);
    for (let i = 0; i < N; i++) kc[i] = smoothstep(1 / 140, 1 / 40, Math.abs(curv[i]));
    const tmpR = new Float32Array(N), tmpB = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let ahead = 0; for (let o = 5; o <= 40; o += 1) ahead = Math.max(ahead, kc[(i + o) % N] * (1 - (o - 5) / 60));
      tmpB[i] = Math.max(0, ahead - kc[i] * 0.8);
      let m = 0; for (let o = -20; o <= 20; o += 2) m = Math.max(m, kc[(i + o + N) % N]);
      tmpR[i] = 0.3 + 0.7 * m;
    }
    for (let i = 0; i < N; i++) {
      let sr = 0, sb = 0; for (let o = -6; o <= 6; o++) { sr += tmpR[(i + o + N) % N]; sb += tmpB[(i + o + N) % N]; }
      rubAmt[i] = sr / 13; brakeAmt[i] = Math.min(1, (sb / 13) * 1.3);
      const s = i * ds; if (Math.min(s, L - s) < 25) brakeAmt[i] *= 0; // keep the grid clean
    }
  }

  const PX = new Float32Array(N), PZ = new Float32Array(N);
  for (let i = 0; i < N; i++) { PX[i] = points[i].x; PZ[i] = points[i].z; }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < N; i++) { minX = Math.min(minX, PX[i]); maxX = Math.max(maxX, PX[i]); minZ = Math.min(minZ, PZ[i]); maxZ = Math.max(maxZ, PZ[i]); }
  const center = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);

  // =====================================================================
  // 2. Boost pads, item boxes
  // =====================================================================
  const wrapS = (d) => { d %= L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; };
  const maxCurvAround = (i, r) => { let m = 0; for (let o = -r; o <= r; o++) m = Math.max(m, Math.abs(curv[(i + o + N) % N])); return m; };
  const boostPads = [];
  {
    const fr = [0.27, 0.55, 0.8], lats = [-0.38, 0.38, 0];
    fr.forEach((f, k) => {
      let best = -1, bestScore = Infinity;
      for (let i = 0; i < N; i += 2) {
        const s = i * ds;
        if (Math.min(s, L - s) < 90) continue;
        const score = Math.abs(wrapS(s - f * L)) + maxCurvAround(i, 25) * 20000;
        if (score < bestScore) { bestScore = score; best = i; }
      }
      const lateral = lats[k] * halfWidths[best];
      const position = points[best].clone().addScaledVector(rights[best], lateral);
      boostPads.push({ index: best, lateral, position, yaw: Math.atan2(tangents[best].x, tangents[best].z), length: 9, width: 4.2 });
    });
  }
  const itemBoxSpots = [], itemRows = [];
  for (const f of [0.14, 0.4, 0.66, 0.9]) {
    let best = -1, bestScore = Infinity;
    for (let i = 0; i < N; i += 2) {
      const s = i * ds;
      if (Math.min(s, L - s) < 60) continue;
      let near = false;
      for (const p of boostPads) if (Math.abs(wrapS(s - p.index * ds)) < 45) near = true;
      if (near) continue;
      const score = Math.abs(wrapS(s - f * L)) + maxCurvAround(i, 10) * 2500;
      if (score < bestScore) { bestScore = score; best = i; }
    }
    itemRows.push(best);
    const hw = halfWidths[best];
    for (const fl of [-0.62, -0.31, 0, 0.31, 0.62]) {
      const p = points[best].clone().addScaledVector(rights[best], fl * hw);
      p.y = points[best].y + 1.0;
      itemBoxSpots.push(p);
    }
  }

  // =====================================================================
  // 3. Queries
  // =====================================================================
  function fullScan(px, pz) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < N; i++) { const dx = PX[i] - px, dz = PZ[i] - pz; const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function getNearest(pos, hintIndex = -1) {
    const px = pos.x, pz = pos.z;
    let best = -1;
    if (hintIndex >= 0 && hintIndex < N) {
      let bd = Infinity, bo = 0;
      for (let o = -40; o <= 40; o++) {
        let i = hintIndex + o;
        if (i < 0) i += N; else if (i >= N) i -= N;
        const dx = PX[i] - px, dz = PZ[i] - pz;
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = i; bo = o; }
      }
      const w = wallOffset[best] + 12;
      if (bo === -40 || bo === 40 || bd > w * w) best = fullScan(px, pz);
    } else best = fullScan(px, pz);
    let a = best, b = (best + 1) % N;
    let fx = PX[b] - PX[a], fz = PZ[b] - PZ[a];
    let f = ((px - PX[a]) * fx + (pz - PZ[a]) * fz) / (fx * fx + fz * fz);
    if (f < 0) {
      b = a; a = (best - 1 + N) % N;
      fx = PX[b] - PX[a]; fz = PZ[b] - PZ[a];
      f = ((px - PX[a]) * fx + (pz - PZ[a]) * fz) / (fx * fx + fz * fz);
    }
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const g = 1 - f;
    const pa = points[a], pb = points[b], ta = tangents[a], tb = tangents[b];
    const point = new THREE.Vector3(pa.x * g + pb.x * f, pa.y * g + pb.y * f, pa.z * g + pb.z * f);
    const tangent = new THREE.Vector3(ta.x * g + tb.x * f, ta.y * g + tb.y * f, ta.z * g + tb.z * f).normalize();
    const h = Math.hypot(tangent.x, tangent.z) || 1;
    const right = new THREE.Vector3(-tangent.z / h, 0, tangent.x / h);
    const lateral = (px - point.x) * right.x + (pz - point.z) * right.z;
    const halfWidth = halfWidths[a] * g + halfWidths[b] * f;
    const wall = wallOffset[a] * g + wallOffset[b] * f;
    const sPos = (a + f) * ds;
    let surface;
    const alat = Math.abs(lateral);
    if (alat <= halfWidth + (kerb[a] ? 1.6 : 0.3)) {
      surface = 'road';
      for (let k = 0; k < boostPads.length; k++) {
        const p = boostPads[k];
        let d = sPos - p.index * ds;
        if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
        if (d > -p.length / 2 && d < p.length / 2 && Math.abs(lateral - p.lateral) < p.width / 2) { surface = 'boost'; break; }
      }
    } else surface = 'offroad';
    let t = (a + f) / N; if (t >= 1) t -= 1;
    return { index: f < 0.5 ? a : b, t, point, tangent, right, lateral, halfWidth, wall, wallHalfWidth: wall, groundY: point.y, onRoad: surface !== 'offroad', surface };
  }
  function sampleAt(s) {
    s = ((s % L) + L) % L;
    const fi = s / ds;
    const a = Math.floor(fi) % N, b = (a + 1) % N, f = fi - Math.floor(fi);
    return {
      a, f,
      p: new THREE.Vector3().lerpVectors(points[a], points[b], f),
      t: new THREE.Vector3().lerpVectors(tangents[a], tangents[b], f).normalize(),
      r: new THREE.Vector3().lerpVectors(rights[a], rights[b], f).normalize(),
      hw: halfWidths[a] * (1 - f) + halfWidths[b] * f,
      wo: wallOffset[a] * (1 - f) + wallOffset[b] * f,
    };
  }
  const GRID_LAT = 0.36;
  function getStartGrid(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const back = 7 + i * 3.8;
      const sm = sampleAt(L - back);
      const lat = (i % 2 === 0 ? -1 : 1) * sm.hw * GRID_LAT;
      out.push({ position: sm.p.clone().addScaledVector(sm.r, lat), yaw: Math.atan2(sm.t.x, sm.t.z) });
    }
    return out;
  }
  function wallHalfWidth(index) { return wallOffset[((Math.round(index) % N) + N) % N]; }
  const introCamera = (() => {
    const at = (s, lat, h, lookS, lookLat = 0, lookH = 1) => {
      const q = sampleAt(s), lq = sampleAt(lookS);
      return { pos: q.p.clone().addScaledVector(q.r, lat).add(new THREE.Vector3(0, h, 0)), look: lq.p.clone().addScaledVector(lq.r, lookLat).add(new THREE.Vector3(0, lookH, 0)) };
    };
    return [at(80, -22, 24, 0, 0, 5), at(22, 16, 10, -14, 0, 3), at(-4, -12, 5.5, -30, 0, 1.5), at(-58, 0, 5.5, -20, 0, 1)];
  })();
  const minimap = { points2D: [], bounds: { minX, maxX, minZ, maxZ } };
  for (let k = 0; k < 200; k++) { const p = points[Math.floor(k / 200 * N)]; minimap.points2D.push([p.x, p.z]); }

  // spatial grid for scenery/ground queries
  const CELL = 24, STEP = 3;
  const gOX = minX - 200, gOZ = minZ - 200;
  const gW = Math.ceil((maxX - minX + 400) / CELL), gH = Math.ceil((maxZ - minZ + 400) / CELL);
  const buckets = new Array(gW * gH);
  for (let i = 0; i < N; i += STEP) {
    const k = Math.floor((PZ[i] - gOZ) / CELL) * gW + Math.floor((PX[i] - gOX) / CELL);
    (buckets[k] || (buckets[k] = [])).push(i);
  }
  const _nr = { d: Infinity, i: -1 };
  function nearTrack(x, z, maxR = 96) {
    _nr.d = Infinity; _nr.i = -1;
    const cx = Math.floor((x - gOX) / CELL), cz = Math.floor((z - gOZ) / CELL);
    const r = Math.ceil(maxR / CELL);
    let bd = maxR * maxR;
    for (let j = cz - r; j <= cz + r; j++) {
      if (j < 0 || j >= gH) continue;
      for (let i = cx - r; i <= cx + r; i++) {
        if (i < 0 || i >= gW) continue;
        const b = buckets[j * gW + i];
        if (!b) continue;
        for (let k = 0; k < b.length; k++) {
          const s = b[k], dx = PX[s] - x, dz = PZ[s] - z, d = dx * dx + dz * dz;
          if (d < bd) { bd = d; _nr.i = s; }
        }
      }
    }
    if (_nr.i >= 0) _nr.d = Math.sqrt(bd);
    return _nr;
  }
  const terrainAmp = { sunshine: 18, canyon: 34, snow: 6, neon: 12 }[def.id];
  const coastZ = street ? maxZ + 220 : Infinity; // Litoral: the sea lies beyond +Z
  const terrainFn = (x, z) => {
    const n = Math.sin(x * 0.0061 + 1.3) * Math.cos(z * 0.0053 + 0.4) * 0.5 + 0.5;
    let h = n * terrainAmp + Math.sin(x * 0.019 + 0.7) * Math.cos(z * 0.016) * terrainAmp * 0.18;
    if (street) h = h * (1 - smoothstep(coastZ - 160, coastZ - 40, z)) + 0.3 - 6 * smoothstep(coastZ - 30, coastZ + 40, z);
    return h;
  };
  function groundHeight(x, z) {
    const nt = nearTrack(x, z, 110);
    const ty = nt.i >= 0 ? points[nt.i].y : 0;
    const wall = nt.i >= 0 ? wallOffset[nt.i] : 15;
    const d = nt.d;
    const near = ty - 0.3;
    if (d < wall + 8) return near;
    const t = smoothstep(wall + 12, wall + 150, d);
    const far = terrainFn(x, z) + ty * (1 - smoothstep(60, 110, d));
    return near * (1 - t) + far * t;
  }

  // =====================================================================
  // 4. Textures & materials
  // =====================================================================
  const prof = {}; let tp = performance.now(); const mark = (k) => { const n = performance.now(); prof[k] = Math.round(n - tp); tp = n; };
  mark('centreline');
  const asphaltDetail = keep(TX.bakeAsphaltDetail(renderer)).texture;
  const asphaltNormal = keep(TX.bakeAsphaltNormal(renderer)).texture;
  asphaltDetail.channel = 1; asphaltNormal.channel = 1;
  const grassRT = keep(TX.bakeGrass(renderer, theme.grass));
  const grassTex = grassRT.texture; grassTex.channel = 1;
  mark('gpuBakes');
  const roadTex = keep(TX.roadData(theme));
  const roadTiles = Math.max(1, Math.round(L / 90));
  const roadTileLen = L / roadTiles;
  const DT = 3; // asphalt detail tile (m)

  const matRoad = keep(TX.roadMaterial({ detail: asphaltDetail, normal: asphaltNormal, data: roadTex, wet: wetU, theme, DT: 3 }));
  const curbTex = keep(TX.curbTexture(theme));
  const matCurb = keep(surfaceMaterial({ map: curbTex, roughnessMap: asphaltDetail, normalMap: asphaltNormal, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.78 },
    { wet: wetU, detailAmp: 0.18, wetDark: 0.75, wetGloss: 0.08 }));
  const matPaint = keep(surfaceMaterial({ vertexColors: true, roughnessMap: asphaltDetail, normalMap: asphaltNormal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.9 },
    { wet: wetU, detailAmp: 0.3, wetDark: 0.65, wetGloss: 0.12, puddles: true }));
  const matGround = keep(surfaceMaterial({ map: grassTex, vertexColors: true, roughness: 0.97 }, { wet: wetU, stripes: true, wetDark: 0.78, wetGloss: 0.45, antiTile: 0.18 }));
  const matMetal = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.45, roughness: 0.45, vertexColors: true }));
  const matVC = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }));

  mark('canvasTex');
  // =====================================================================
  // 5. Road, curbs, paint, verges, rubber, walls, fences
  // =====================================================================
  const rowAt = (i, prof, vScale, extra) => {
    const ii = ((i % N) + N) % N;
    const p = points[ii], r = rights[ii];
    const s = i * ds;
    return prof.map(([lat, dy, u, c]) => {
      const l = typeof lat === 'function' ? lat(ii) : lat;
      return { p: new THREE.Vector3(p.x + r.x * l, p.y + dy, p.z + r.z * l), u, v: s / vScale, u1: l / DT, v1: s / DT, c, ...(extra ? extra(ii) : null) };
    });
  };
  // road
  {
    const rows = [];
    const prof = [-1, -0.5, 0, 0.5, 1].map((f) => [(ii) => f * halfWidths[ii], 0.04, (f + 1) / 2]);
    for (let i = 0; i <= N; i++) rows.push(rowAt(i, prof, roadTileLen, (ii) => ({ line: 0.5 + 0.5 * lineLat[ii] * 0.92 })));
    const rg = ribbon(rows);
    const cols = prof.length, ar = new Float32Array((N + 1) * cols * 4);
    for (let i = 0, k = 0; i <= N; i++) {
      const ii = i % N;
      for (let c = 0; c < cols; c++, k += 4) { ar[k] = rLineX[ii]; ar[k + 1] = rubAmt[ii]; ar[k + 2] = brakeAmt[ii]; ar[k + 3] = halfWidths[ii]; }
    }
    rg.setAttribute('aRoad', new THREE.BufferAttribute(ar, 4));
    const m = new THREE.Mesh(keep(rg), matRoad);
    m.receiveShadow = true; m.name = 'road';
    root.add(m);
  }
  // kerb runs
  const runs = [];
  {
    let i0 = -1, startI = 0;
    while (kerb[startI] && startI < N) startI++;
    for (let k = 0; k <= N; k++) {
      const i = (startI + k) % N;
      if (kerb[i] && i0 < 0 && k < N) i0 = startI + k;
      if ((!kerb[i] || k === N) && i0 >= 0) { runs.push([i0, startI + k]); i0 = -1; }
    }
  }
  {
    const geos = [];
    const cw = 1.55;
    const profR = [[(ii) => halfWidths[ii] - 0.05, 0.042, 0], [(ii) => halfWidths[ii] + 0.12, 0.085, 0.08], [(ii) => halfWidths[ii] + cw * 0.75, 0.1, 0.75], [(ii) => halfWidths[ii] + cw, 0.06, 1], [(ii) => halfWidths[ii] + cw + 0.12, -0.08, 1]];
    const profL = profR.slice().reverse().map(([f, dy, u]) => [(ii) => -f(ii), dy, u]);
    const vS = theme.curb.colors.length * theme.curb.block;
    for (const [a, b] of runs) for (const prof of [profR, profL]) {
      const rows = [];
      for (let i = a; i <= b; i++) rows.push(rowAt(i, prof, vS));
      if (rows.length > 1) geos.push(ribbon(rows));
    }
    if (geos.length) {
      const m = new THREE.Mesh(keep(mergeGeometries(geos)), matCurb);
      geos.forEach((x) => x.dispose());
      m.receiveShadow = true; m.name = 'curbs';
      root.add(m);
    }
  }
  // painted shoulder (run-off band beyond the white line) + grass verge up to behind the wall
  {
    const sh = theme.shoulder;
    const cs = new THREE.Color(sh.color);
    const geos = [];
    for (const side of [1, -1]) {
      const rows = [];
      const prof = side > 0
        ? [[(ii) => halfWidths[ii] - 0.02, 0.03, 0, cs], [(ii) => halfWidths[ii] + sh.width, 0.03, 1, cs]]
        : [[(ii) => -halfWidths[ii] - sh.width, 0.03, 0, cs], [(ii) => -halfWidths[ii] + 0.02, 0.03, 1, cs]];
      for (let i = 0; i <= N; i++) rows.push(rowAt(i, prof, 4));
      geos.push(ribbon(rows, { color: true }));
    }
    const m = new THREE.Mesh(keep(mergeGeometries(geos)), matPaint);
    geos.forEach((x) => x.dispose());
    m.receiveShadow = true; m.name = 'shoulder';
    root.add(m);
    // verge (grass) from the shoulder to beyond the wall
    const vg = [];
    const cg = new THREE.Color(1, 1, 1);
    for (const side of [1, -1]) {
      const rows = [];
      const lats = [(ii) => halfWidths[ii] + sh.width - 0.05, (ii) => wallOffset[ii], (ii) => wallOffset[ii] + 3, (ii) => wallOffset[ii] + 9];
      const dys = [0.0, -0.06, -0.12, -0.3];
      for (let i = 0; i <= N; i++) {
        const ii = i % N;
        const row = lats.map((f, k) => {
          const l = side * f(ii);
          const p = points[ii], r = rights[ii];
          return { p: new THREE.Vector3(p.x + r.x * l, p.y + dys[k], p.z + r.z * l), u: 0, v: 0, u1: (p.x + r.x * l) / 4, v1: (p.z + r.z * l) / 4, c: cg };
        });
        rows.push(side > 0 ? row : row.reverse());
      }
      const g = ribbon(rows, { color: true });
      g.setAttribute('aNear', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
      vg.push(g);
    }
    const vm = new THREE.Mesh(keep(mergeGeometries(vg)), matGround);
    vg.forEach((x) => x.dispose());
    vm.receiveShadow = true; vm.name = 'verge';
    root.add(vm);
  }
  // rubber / skid marks: now drawn analytically in the road shader (TX.roadMaterial). Legacy decals off.
  if (false) {
    const geos = [];
    const rnd = mulberry32(77);
    const peaks = [];
    for (let i = 0; i < N; i++) {
      const c = Math.abs(curv[i]);
      if (c < 1 / 70) continue;
      let isPeak = true;
      for (let o = -25; o <= 25; o++) if (Math.abs(curv[(i + o + N) % N]) > c) { isPeak = false; break; }
      if (isPeak) peaks.push(i);
    }
    const strip = (s0, s1, lat0, lat1, w) => {
      const rows = [];
      const n = Math.max(2, Math.ceil((s1 - s0) / 1.5));
      for (let k = 0; k <= n; k++) {
        const f = k / n, s = s0 + (s1 - s0) * f;
        const q = sampleAt(s);
        const lat = lat0 + (lat1 - lat0) * (f * f * (3 - 2 * f)) + Math.sin(f * 7 + s0) * 0.15;
        rows.push([
          { p: q.p.clone().addScaledVector(q.r, lat - w / 2).add(TMP.set(0, 0.052, 0)), u: 0, v: f },
          { p: q.p.clone().addScaledVector(q.r, lat + w / 2).add(TMP.set(0, 0.052, 0)), u: 1, v: f },
        ]);
      }
      geos.push(ribbon(rows));
    };
    for (const pk of peaks) {
      const sA = pk * ds;
      for (let m = 0; m < 3; m++) {
        const hwp = halfWidths[pk];
        const startS = sA - 45 + rnd() * 20, endS = sA - 6 + rnd() * 6;
        const qa = sampleAt(startS), lA = lineLat[qa.a] * hwp * 0.85 + (rnd() - 0.5) * 3;
        const lB = lineLat[pk] * hwp * 0.85 + (rnd() - 0.5) * 2;
        for (const off of [-0.62, 0.62]) strip(startS, endS, lA + off, lB + off, 0.24 + rnd() * 0.08);
      }
      for (let m = 0; m < 2; m++) {
        const hwp = halfWidths[pk];
        const startS = sA + rnd() * 6, endS = sA + 25 + rnd() * 25;
        const qb = sampleAt(endS);
        const lA = lineLat[pk] * hwp * 0.8 + (rnd() - 0.5) * 2, lB = -Math.sign(curv[pk]) * -hwp * 0.6 + (rnd() - 0.5) * 3 + lineLat[qb.a] * 0;
        for (const off of [-0.62, 0.62]) strip(startS, endS, lA + off, Math.max(-hwp + 0.5, Math.min(hwp - 0.5, lB)) + off, 0.22);
      }
    }
    if (geos.length) {
      const g = keep(mergeGeometries(geos));
      geos.forEach((x) => x.dispose());
      const mat = keep(new THREE.MeshBasicMaterial({ map: keep(TX.skidTexture()), blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      const m = new THREE.Mesh(g, mat);
      m.name = 'rubber'; m.renderOrder = 1;
      root.add(m);
      animators.push(() => { mat.color.setScalar(1 - wetU.value * 0.0); });
    }
  }
  // walls
  const wallH = theme.wall.height;
  const wallMetal = [];
  {
    const W = theme.wall;
    if (W.type === 'concrete') {
      const tex = keep(TX.wallAtlas(theme));
      const mat = keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0 }));
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uWet = wetU;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;')
          .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(1.0, 0.7, uWet);')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.35, uWet);');
      };
      const rowsPat = W.rows;
      const PANEL = 16, SUB = 8, T = 0.32, B = 0.55;
      const pos = [], uv = [], idx = [];
      const pushQuad = (a, b, c, d, ua, ub, va, vb) => {
        const base = pos.length / 3;
        for (const p of [a, b, c, d]) pos.push(p.x, p.y, p.z);
        uv.push(ua, va, ub, va, ub, vb, ua, vb);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };
      const nPanels = Math.max(1, Math.round(L / PANEL));
      const pl = L / nPanels;
      const rowV = (r) => [1 - (r + 1) / 8 + 0.002, 1 - r / 8 - 0.002];
      for (const side of [1, -1]) {
        for (let k = 0; k < nPanels; k++) {
          const row = rowsPat[(k * 7 + (side > 0 ? 0 : 3)) % rowsPat.length];
          const [v0, v1] = rowV(row);
          const [c0, c1] = rowV(7);
          for (let j = 0; j < SUB; j++) {
            const sA = k * pl + (j / SUB) * pl, sB = k * pl + ((j + 1) / SUB) * pl;
            const qa = sampleAt(sA), qb = sampleAt(sB);
            const P = (q, lat, y) => q.p.clone().addScaledVector(q.r, side * lat).add(TMP.set(0, y, 0));
            const ua = j / SUB, ub = (j + 1) / SUB;
            // road-facing face (slight batter), top, back
            const fa0 = P(qa, qa.wo, -0.3), fb0 = P(qb, qb.wo, -0.3), fa1 = P(qa, qa.wo + 0.12, wallH), fb1 = P(qb, qb.wo + 0.12, wallH);
            const ta1 = P(qa, qa.wo + 0.12 + T, wallH), tb1 = P(qb, qb.wo + 0.12 + T, wallH);
            const ba0 = P(qa, qa.wo + B + 0.12, -0.3), bb0 = P(qb, qb.wo + B + 0.12, -0.3);
            if (side < 0) {
              pushQuad(fa0, fb0, fb1, fa1, ua, ub, v0, v1);
              pushQuad(fa1, fb1, tb1, ta1, ua, ub, c0, c0 + 0.02);
              pushQuad(ta1, tb1, bb0, ba0, ua, ub, c1, c0);
            } else {
              pushQuad(fb0, fa0, fa1, fb1, 1 - ub, 1 - ua, v0, v1);
              pushQuad(fb1, fa1, ta1, tb1, 1 - ub, 1 - ua, c0, c0 + 0.02);
              pushQuad(tb1, ta1, ba0, bb0, 1 - ub, 1 - ua, c1, c0);
            }
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(keep(g), mat);
      m.castShadow = true; m.receiveShadow = true; m.name = 'walls';
      root.add(m);
    } else {
      // armco: double W-beam guardrail on I-posts, plus banner boards on the start straight
      const prof = [[0, 0], [0.07, 0.07], [0.02, 0.155], [0.07, 0.24], [0, 0.31]];
      const geos = [];
      const cMetal = new THREE.Color(1, 1, 1);
      for (const side of [1, -1]) for (const y0 of [0.38, 0.72]) {
        const rows = [];
        const idxs = []; for (let i = 0; i < N; i += 2) idxs.push(i); idxs.push(N);
        for (const i of idxs) {
          const ii = i % N, p = points[ii], r = rights[ii];
          const row = prof.map(([d, y]) => {
            const l = side * (wallOffset[ii] + 0.12 - d);
            return { p: new THREE.Vector3(p.x + r.x * l, p.y + y0 + y, p.z + r.z * l), u: 0, v: 0, c: cMetal };
          });
          rows.push(side > 0 ? row : row.slice().reverse());
        }
        const g = ribbon(rows, { color: true });
        g.deleteAttribute('uv1'); g.deleteAttribute('uv');
        geos.push(g);
      }
      for (const g of geos) wallMetal.push(g.index ? g.toNonIndexed() : g);
      // posts every 2 m
      const post = new THREE.BoxGeometry(0.12, 1.25, 0.1); post.translate(0, 0.32, 0);
      const tpl = colorGeo(post, 0x9a9ea3), ms = [];
      for (const side of [1, -1]) for (let s = 0; s < L; s += 2) {
        const q = sampleAt(s);
        ms.push(postMatrix(q.p.clone().addScaledVector(q.r, side * (q.wo + 0.3)), Math.atan2(q.t.x, q.t.z)));
      }
      wallMetal.push(stamp(tpl, ms)); tpl.dispose();
    }
  }
  // catch fences
  {
    const F = theme.wall.fence;
    if (F) {
      const fenceTex = keep(TX.fenceTexture());
      const mat = keep(new THREE.MeshStandardMaterial({ map: fenceTex, transparent: true, alphaTest: 0.01, side: THREE.DoubleSide, depthWrite: false, metalness: 0.6, roughness: 0.45 }));
      // chain-link all but disappears with distance (thin wires); fade it like the real thing
      mat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', 'diffuseColor.a *= 0.85 * (1.0 - smoothstep(12.0, 75.0, length(vViewPosition)));\n#include <alphatest_fragment>');
      };
      const geos = [];
      const inRange = (s) => F.where === 'all' || Math.abs(wrapS(s)) < 150;
      const base = theme.wall.type === 'armco' ? 1.1 : wallH;
      const fo = theme.wall.type === 'armco' ? 0.6 : 0.4;
      for (const side of [1, -1]) {
        let rows = [];
        const flush = () => { if (rows.length > 1) geos.push(ribbon(rows)); rows = []; };
        const idxs = []; for (let i = 0; i < N; i += 2) idxs.push(i); idxs.push(N);
        for (const i of idxs) {
          const s = i * ds;
          if (!inRange(s)) { flush(); continue; }
          const ii = i % N, p = points[ii], r = rights[ii];
          const l = side * (wallOffset[ii] + fo);
          const a = { p: new THREE.Vector3(p.x + r.x * l, p.y + base, p.z + r.z * l), u: s, v: 0 };
          const b = { p: new THREE.Vector3(p.x + r.x * l, p.y + base + F.height, p.z + r.z * l), u: s, v: F.height };
          rows.push(side > 0 ? [a, b] : [b, a]);
        }
        flush();
        // posts every 4 m with a cantilevered top bent toward the track
        const H = base + F.height + 0.4;
        const pg = new THREE.CylinderGeometry(0.05, 0.05, H, 6); pg.translate(0, H / 2 - 0.3, 0);
        const top = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 5); top.rotateZ(Math.PI / 2); top.translate(side * 0.45, base + F.height + 0.3, 0);
        const tpl = mergeGeometries([colorGeo(pg, 0xb4b8bc), colorGeo(top, 0xb4b8bc)]);
        const ms = [];
        for (let s = 0; s < L; s += 4) {
          if (!inRange(s)) continue;
          const q = sampleAt(s);
          ms.push(postMatrix(q.p.clone().addScaledVector(q.r, side * (q.wo + fo + 0.06)), Math.atan2(q.t.x, q.t.z)));
        }
        if (ms.length) wallMetal.push(stamp(tpl, ms));
        tpl.dispose();
      }
      if (geos.length) {
        const g = keep(mergeGeometries(geos));
        geos.forEach((x) => x.dispose());
        const m = new THREE.Mesh(g, mat);
        m.name = 'fence'; m.renderOrder = 2;
        root.add(m);
      }
    }
  }
  function colorGeo(g, hex) {
    const gg = g.index ? g.toNonIndexed() : g;
    if (gg !== g) g.dispose();
    for (const k of Object.keys(gg.attributes)) if (k !== 'position' && k !== 'normal') gg.deleteAttribute(k);
    const c = new THREE.Color(hex), n = gg.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    gg.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return gg;
  }

  // start/finish line, grid slots, boost strips
  {
    const chk = keep(TX.canvasTex('checker', 256, 64, (ctx, W, H) => {
      for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) { ctx.fillStyle = (x + y) % 2 ? '#1a1a1a' : '#efefea'; ctx.fillRect(x * 32, y * 32, 32, 32); }
    }));
    const rows = [];
    for (let k = 0; k <= 4; k++) {
      const s = -0.9 + k * 0.45, sm = sampleAt(s);
      rows.push([
        { p: sm.p.clone().addScaledVector(sm.r, -sm.hw).add(TMP.set(0, 0.048, 0)), u: 0, v: k / 4, u1: -sm.hw / DT, v1: s / DT },
        { p: sm.p.clone().addScaledVector(sm.r, sm.hw).add(TMP.set(0, 0.048, 0)), u: Math.round(sm.hw * 2 / 1.8), v: k / 4, u1: sm.hw / DT, v1: s / DT },
      ]);
    }
    const m = new THREE.Mesh(keep(ribbon(rows)), keep(new THREE.MeshStandardMaterial({ map: chk, roughness: 0.75, roughnessMap: asphaltDetail, normalMap: asphaltNormal, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    m.receiveShadow = true;
    root.add(m);
    // grid boxes (white paint)
    const quads = [];
    const white = new THREE.Color('#e8e8e2');
    const quad = (lat0, lat1, s0, s1) => {
      const rr = [];
      for (const s of [s0, s1]) {
        const q = sampleAt(s);
        rr.push([
          { p: q.p.clone().addScaledVector(q.r, lat0).add(TMP.set(0, 0.046, 0)), u: 0, v: 0, u1: lat0 / DT, v1: s / DT, c: white },
          { p: q.p.clone().addScaledVector(q.r, lat1).add(TMP.set(0, 0.046, 0)), u: 1, v: 0, u1: lat1 / DT, v1: s / DT, c: white },
        ]);
      }
      quads.push(ribbon(rr, { color: true }));
    };
    for (let i = 0; i < 8; i++) {
      const back = 7 + i * 3.8, sm = sampleAt(L - back);
      const lat = (i % 2 === 0 ? -1 : 1) * sm.hw * GRID_LAT;
      const sF = L - back + 1.7;
      quad(lat - 1.35, lat + 1.35, sF - 0.18, sF);
      quad(lat - 1.35, lat - 1.17, sF - 2.2, sF);
      quad(lat + 1.17, lat + 1.35, sF - 2.2, sF);
    }
    const gq = keep(mergeGeometries(quads));
    quads.forEach((x) => x.dispose());
    const mq = new THREE.Mesh(gq, keep(surfaceMaterial({ vertexColors: true, roughnessMap: asphaltDetail, normalMap: asphaltNormal, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, { wet: wetU, detailAmp: 0.2, wetDark: 0.8, wetGloss: 0.1 })));
    mq.receiveShadow = true;
    root.add(mq);
    // boost strips: painted chevrons with embedded amber LEDs (emissive pulse)
    const bt = keep(TX.boostTexture());
    const pads = [];
    for (const p of boostPads) {
      const rr = [];
      for (let k = 0; k <= 6; k++) {
        const s = p.index * ds - p.length / 2 + (k / 6) * p.length;
        const q = sampleAt(s);
        rr.push([
          { p: q.p.clone().addScaledVector(q.r, p.lateral - p.width / 2).add(TMP.set(0, 0.05, 0)), u: 0, v: (k / 6) * 3, u1: (p.lateral - p.width / 2) / DT, v1: s / DT },
          { p: q.p.clone().addScaledVector(q.r, p.lateral + p.width / 2).add(TMP.set(0, 0.05, 0)), u: 1, v: (k / 6) * 3, u1: (p.lateral + p.width / 2) / DT, v1: s / DT },
        ]);
      }
      pads.push(ribbon(rr));
    }
    const gp = keep(mergeGeometries(pads));
    pads.forEach((x) => x.dispose());
    const padMat = keep(new THREE.MeshStandardMaterial({ map: bt, emissiveMap: bt, emissive: 0xff8a20, emissiveIntensity: 0.6, roughness: 0.5, roughnessMap: asphaltDetail, normalMap: asphaltNormal, normalScale: new THREE.Vector2(0.4, 0.4), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const mp = new THREE.Mesh(gp, padMat);
    mp.name = 'boostPads'; mp.receiveShadow = true;
    root.add(mp);
    animators.push((dt, time) => {
      const ph = (time * 2.2) % 1;
      padMat.emissiveIntensity = 0.45 + 0.9 * Math.pow(Math.max(0, Math.sin(time * 9)), 4) + overcastLevel * 0.4;
      bt.offset.y = 0; void ph;
    });
  }

  mark('roadGeo');
  // =====================================================================
  // 6. Ground (big terrain)
  // =====================================================================
  {
    const size = Math.max(maxX - minX, maxZ - minZ) + 3000;
    const seg = 200;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    g.translate(center.x, 0, center.z);
    const pos = g.attributes.position;
    const uv1 = new Float32Array(pos.count * 2), col = new Float32Array(pos.count * 3), near = new Float32Array(pos.count);
    const sand = new THREE.Color('#d8c9a0').multiplyScalar(1.6), lush = new THREE.Color(0.78, 0.95, 0.72), dry = new THREE.Color(1.25, 1.12, 0.78), darkP = new THREE.Color(0.66, 0.74, 0.62), c0 = new THREE.Color(theme.groundTint[0]), c1 = new THREE.Color(theme.groundTint[1]), cf = new THREE.Color(theme.farLand), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const inBox = !(x < minX - 260 || x > maxX + 260 || z < minZ - 260 || z > maxZ + 260);
      const nt = inBox ? nearTrack(x, z, 110) : { d: Infinity };
      const h = inBox ? groundHeight(x, z) : terrainFn(x, z);
      pos.setY(i, h);
      uv1[i * 2] = x / 4; uv1[i * 2 + 1] = z / 4;
      const n = Math.sin(x * 0.013) * Math.cos(z * 0.011) * 0.5 + 0.5 + Math.sin(x * 0.041 + z * 0.03) * 0.15;
      c.copy(c0).lerp(c1, Math.min(1, Math.max(0, n)));
      // field-scale patches: lush / dry / dark
      const n2 = Math.sin(x * 0.021 + 2.1) * Math.sin(z * 0.017 + 0.3) + Math.sin(x * 0.047 - z * 0.039) * 0.5;
      const n3 = Math.sin(x * 0.009 - 1.0) * Math.cos(z * 0.012 + 2.4);
      c.lerp(lush, smoothstep(0.4, 1.2, n2) * 0.6).lerp(dry, smoothstep(0.3, 0.9, n3) * 0.45).lerp(darkP, smoothstep(0.5, 1.3, -n2) * 0.5);
      const dist = Math.hypot(x - center.x, z - center.z);
      // far: fields/forest tone so the landscape doesn't read as a lawn
      const fl = smoothstep(320, 900, Math.min(dist, nt.d === Infinity ? dist : nt.d + 250));
      c.lerp(cf.clone().multiplyScalar(0.9 + 0.2 * (Math.sin(x * 0.007) * Math.cos(z * 0.009) * 0.5 + 0.5)), fl);
      if (street) c.lerp(sand, smoothstep(coastZ - 70, coastZ - 20, z));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      near[i] = 1 - smoothstep(40, 140, nt.d);
    }
    g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aNear', new THREE.BufferAttribute(near, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(keep(g), matGround);
    m.receiveShadow = true; m.name = 'ground';
    root.add(m);
  }

  // =====================================================================
  // 7. Sky, IBL, fog, lights
  // =====================================================================
  const prev = { background: scene.background, fog: scene.fog, environment: scene.environment, envI: scene.environmentIntensity ?? 1 };
  mark('ground');
  const sky = createSky(renderer, theme);
  mark('sky+pmrem');
  root.add(sky.mesh);
  // aerial perspective: fog colour = measured horizon radiance of the baked sky
  const fogC0 = sky.horizonDry.clone().multiplyScalar(theme.fog.k ?? 0.95), fogC1 = sky.horizonWet.clone().multiplyScalar(theme.fog.k ?? 0.95);
  scene.background = fogC0.clone();
  const fog = new THREE.FogExp2(fogC0.clone(), theme.fog.density);
  scene.fog = fog;
  scene.environment = sky.env.dry.texture;
  scene.environmentIntensity = theme.env;
  const hemi = new THREE.HemisphereLight(theme.hemi.sky, theme.hemi.ground, theme.hemi.intensity);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
  const sunOffset = sky.sunDir.clone().multiplyScalar(150);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const shc = sun.shadow.camera;
  shc.left = -70; shc.right = 70; shc.top = 70; shc.bottom = -70; shc.near = 20; shc.far = 400;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.04;
  sun.shadow.intensity = theme.sun.shadow ?? 1;
  root.add(sun); root.add(sun.target);
  const followSun = (p) => {
    const texel = 140 / sun.shadow.mapSize.x;
    const x = Math.round(p.x / texel) * texel, z = Math.round(p.z / texel) * texel;
    sun.target.position.set(x, p.y, z);
    sun.position.set(x + sunOffset.x, p.y + sunOffset.y, z + sunOffset.z);
    sun.target.updateMatrixWorld();
  };
  followSun(points[0]);

  // weather hooks
  let overcastLevel = 0, flashLevel = 0;
  const hemiSky0 = new THREE.Color(theme.hemi.sky), hemiSkyRain = new THREE.Color('#a8b0ba');
  function applyWeather() {
    const o = overcastLevel;
    sky.uniforms.uMix.value = o;
    sky.uniforms.uBright.value = (1 - 0.3 * o) * (1 + flashLevel * 1.5);
    sky.uniforms.uSunDisc.value = (theme.sky.sunDisc ?? 1) * Math.max(0, 1 - o * 1.6);
    sky.uniforms.uFlash.value = flashLevel;
    sun.intensity = theme.sun.intensity * (1 - 0.82 * o) + flashLevel * 2;
    sun.shadow.intensity = (theme.sun.shadow ?? 1) * (1 - 0.75 * o);
    hemi.intensity = theme.hemi.intensity * (1 + 0.6 * o) + flashLevel * 2.5;
    hemi.color.copy(hemiSky0).lerp(hemiSkyRain, o);
    fog.color.copy(fogC0).lerp(fogC1, o);
    fog.density = theme.fog.density + (theme.fog.rainDensity - theme.fog.density) * o;
    scene.background && scene.background.isColor && scene.background.copy(fog.color);
    scene.environment = o > 0.5 ? sky.env.wet.texture : sky.env.dry.texture;
    scene.environmentIntensity = theme.env * (1 - 0.25 * o) + flashLevel * 1.5;
  }

  // =====================================================================
  // 8. Start/finish gantry + start lights
  // =====================================================================
  const startLights = (() => {
    const p0 = points[0], t0 = tangents[0];
    const yaw = Math.atan2(t0.x, t0.z);
    const grp = new THREE.Group();
    grp.position.copy(p0); grp.rotation.y = yaw;
    root.add(grp);
    const span = wallOffset[0] + 1.6;
    const parts = [];
    const box = (w, h, d, x, y, z, col, ry = 0, rz = 0) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      parts.push(colorGeo(g, col));
    };
    const TOP = 8.4, BOT = 6.9, D = 1.0; // truss top/bottom chord heights, depth
    // towers: 4 corner tubes + bracing
    for (const sx of [-1, 1]) {
      const x = sx * span;
      for (const dx of [-0.45, 0.45]) for (const dz of [-0.45, 0.45]) box(0.14, TOP + 0.4, 0.14, x + dx, (TOP + 0.4) / 2, dz, 0x9da1a6);
      for (let y = 0.6; y < TOP; y += 1.0) {
        box(0.9, 0.06, 0.06, x, y, -0.45, 0x9da1a6); box(0.9, 0.06, 0.06, x, y, 0.45, 0x9da1a6);
        box(0.06, 0.06, 0.9, x - 0.45, y, 0, 0x9da1a6); box(0.06, 0.06, 0.9, x + 0.45, y, 0, 0x9da1a6);
        box(0.05, 1.3, 0.05, x, y + 0.5, -0.45, 0x9da1a6, 0, 0.73 * (y % 2 > 1 ? 1 : -1));
        box(0.05, 1.3, 0.05, x, y + 0.5, 0.45, 0x9da1a6, 0, 0.73 * (y % 2 > 1 ? -1 : 1));
      }
      box(1.6, 0.3, 1.6, x, 0.05, 0, 0x7b7d80); // footing
    }
    // horizontal truss
    for (const y of [BOT, TOP]) for (const z of [-D / 2, D / 2]) box(span * 2 + 1.0, 0.16, 0.16, 0, y, z, 0xb9bdc2);
    const nb = Math.round(span * 2 / 1.5);
    for (let k = 0; k <= nb; k++) {
      const x = -span + (k / nb) * span * 2;
      box(0.07, TOP - BOT, 0.07, x, (TOP + BOT) / 2, -D / 2, 0xb9bdc2); box(0.07, TOP - BOT, 0.07, x, (TOP + BOT) / 2, D / 2, 0xb9bdc2);
      box(0.07, 0.07, D, x, TOP, 0, 0xb9bdc2); box(0.07, 0.07, D, x, BOT, 0, 0xb9bdc2);
      if (k < nb) {
        const len = Math.hypot(span * 2 / nb, TOP - BOT), ang = Math.atan2(TOP - BOT, span * 2 / nb) * (k % 2 ? 1 : -1);
        box(len, 0.06, 0.06, x + span / nb, (TOP + BOT) / 2, -D / 2, 0xb9bdc2, 0, ang);
        box(len, 0.06, 0.06, x + span / nb, (TOP + BOT) / 2, D / 2, 0xb9bdc2, 0, ang);
      }
    }
    // light pod (hangs below the truss) + hangers
    box(4.2, 1.5, 0.5, 0, BOT - 1.05, 0, 0x16171a);
    box(0.1, 0.5, 0.1, -1.6, BOT - 0.15, 0, 0x55585c); box(0.1, 0.5, 0.1, 1.6, BOT - 0.15, 0, 0x55585c);
    // visor hoods above each lamp column
    for (let c = 0; c < 5; c++) for (const z of [-0.36, 0.36]) box(0.6, 0.05, 0.22, (c - 2) * 0.78, BOT - 0.55, z, 0x0d0d0f);
    const g = keep(mergeGeometries(parts));
    parts.forEach((x) => x.dispose());
    const frame = new THREE.Mesh(g, matMetal);
    frame.castShadow = true;
    grp.add(frame);
    // banner boards both faces (on the truss)
    const btex = keep(TX.gantryBanner());
    const bw = span * 2 - 1.2, bh = (TOP - BOT) * 0.86;
    const bf = new THREE.PlaneGeometry(bw, bh); bf.rotateY(Math.PI); bf.translate(0, (TOP + BOT) / 2, -D / 2 - 0.1);
    const bb = new THREE.PlaneGeometry(bw, bh); bb.translate(0, (TOP + BOT) / 2, D / 2 + 0.1);
    const bmat = keep(new THREE.MeshStandardMaterial({ map: btex, emissiveMap: btex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.5 }));
    const banner = new THREE.Mesh(keep(mergeGeometries([bf, bb])), bmat);
    banner.castShadow = true;
    grp.add(banner);
    // lamps: 5 columns x 2 rows (red), + 1 green row, on both faces
    const OFF = new THREE.Color(0x1c0c0c), RED = new THREE.Color(0xff1a0a).multiplyScalar(2.2), GREEN = new THREE.Color(0x18ff4a).multiplyScalar(2.0), GOFF = new THREE.Color(0x0a1a0e);
    const lampGeo = keep(new THREE.CircleGeometry(0.2, 14));
    const lampMat = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));
    const lampPos = [];
    for (const face of [-1, 1]) for (let c = 0; c < 5; c++) for (let r = 0; r < 3; r++) lampPos.push({ face, c, r, x: (c - 2) * 0.78, y: BOT - 0.8 - r * 0.45, z: face * 0.26 });
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampPos.length);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion();
    lampPos.forEach((l, k) => {
      q.setFromAxisAngle(UP, l.face < 0 ? Math.PI : 0);
      mm.compose(new THREE.Vector3(l.x, l.y, l.z), q, new THREE.Vector3(1, 1, 1));
      lamps.setMatrixAt(k, mm);
      lamps.setColorAt(k, OFF);
    });
    grp.add(lamps);
    // glow halos (additive points)
    const gpos = new Float32Array(lampPos.length * 3), gcol = new Float32Array(lampPos.length * 3);
    lampPos.forEach((l, k) => { gpos[k * 3] = l.x; gpos[k * 3 + 1] = l.y; gpos[k * 3 + 2] = l.z * 1.6; });
    const gg = keep(new THREE.BufferGeometry());
    gg.setAttribute('position', new THREE.BufferAttribute(gpos, 3));
    gg.setAttribute('color', new THREE.BufferAttribute(gcol, 3));
    const glow = new THREE.Points(gg, keep(new THREE.PointsMaterial({ map: keep(TX.glowTexture()), size: 0.8, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    glow.frustumCulled = false;
    grp.add(glow);
    const set = (fn) => {
      lampPos.forEach((l, k) => {
        const c = fn(l);
        lamps.setColorAt(k, c);
        const on = c === RED || c === GREEN;
        const gc = on ? (c === RED ? [1, 0.12, 0.05] : [0.1, 1, 0.3]) : [0, 0, 0];
        gcol[k * 3] = gc[0]; gcol[k * 3 + 1] = gc[1]; gcol[k * 3 + 2] = gc[2];
      });
      lamps.instanceColor.needsUpdate = true;
      gg.attributes.color.needsUpdate = true;
    };
    const api = {
      setLights(n) {
        const cols = n <= 0 ? 0 : n === 1 ? 2 : n === 2 ? 4 : 5;
        set((l) => (l.r < 2 ? (l.c < cols ? RED : OFF) : GOFF));
      },
      setGo() { set((l) => (l.r < 2 ? OFF : GREEN)); },
      reset() { api.setLights(0); },
    };
    api.reset();
    return api;
  })();

  // =====================================================================
  // 9. Scenery
  // =====================================================================
  const ctx = {
    THREE, root, theme, def, renderer, rng: mulberry32(1234 + def.id.length * 77),
    points, tangents, rights, halfWidths, wallOffset, curv, kerb, N, ds, L, wrapS,
    bounds: { minX, maxX, minZ, maxZ }, center,
    nearTrack, groundHeight, terrainFn, sampleAt, keep, animators, shared, itemRows, boostPads,
    occupied: [], matVC, matMetal, matGravel: matPaint, wallMetal, colorGeo, wetU, sky, sunDir: sky.sunDir,
  };
  mark('gantry');
  buildScenery(ctx);
  mark('scenery');
  // all metal bits (posts, guardrails, fence posts, scenery steel) in one draw call
  if (wallMetal.length) {
    const g = keep(mergeGeometries(wallMetal));
    wallMetal.forEach((x) => x.dispose());
    const m = new THREE.Mesh(g, matMetal);
    m.castShadow = true; m.receiveShadow = true; m.name = 'metal';
    root.add(m);
  }
  const buildMs = performance.now() - t0;

  // =====================================================================
  // Track object
  // =====================================================================
  const track = {
    id: def.id, name: def.name, music: def.music, fxTheme: def.fxTheme, accent: def.accent, theme,
    length: L, N, sampleSpacing: ds, buildMs, buildProfile: prof,
    points, tangents, rights, halfWidths, wallOffset, curvature: curv,
    widths: halfWidths, racingLine: rLineX,
    getNearest, getStartGrid, startGrid: getStartGrid, wallHalfWidth, itemBoxSpots, boostPads, minimap, introCamera,
    startLights, sun, hemi, sunOffset, root, landmarks: ctx.landmarks || {},
    followSun,
    setShadowFocus: followSun,
    get wetness() { return wetU.value; },
    get overcast() { return overcastLevel; },
    setWetness(w) { wetU.value = Math.max(0, Math.min(1, w)); },
    setOvercast(o) { overcastLevel = Math.max(0, Math.min(1, o)); applyWeather(); },
    setFlash(f) { flashLevel = Math.max(0, f); applyWeather(); },
    update(dt, time) {
      shared.time.value = time;
      sky.uniforms.uRot.value = (time * 0.00025) % 1;
      for (const a of animators) a(dt, time);
    },
    dispose() {
      scene.remove(root);
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); }
        }
        if (o.isInstancedMesh) o.dispose();
      });
      for (const d of disposables) d && d.dispose && d.dispose();
      sky.dispose();
      if (sun.shadow.map) sun.shadow.map.dispose();
      scene.background = prev.background && prev.background.isTexture ? prev.background : null;
      scene.fog = null;
      scene.environment = null;
      scene.environmentIntensity = 1;
    },
  };
  applyWeather();
  return track;
}
