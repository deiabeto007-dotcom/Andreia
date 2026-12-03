// Procedural textures for the realistic circuits.
//  - GPU-baked (gpu.js): asphalt aggregate detail (albedo-mod/roughness) + normal map, grass detail, sky.
//  - Canvas: road macro (edge lines, patches, seams), curbs, wall banners, chain-link fence, crowd,
//    facades, foliage cards, gantry banner, boost strip.
import * as THREE from 'three';
import { bake } from './gpu.js';
import { mulberry32 } from './util.js';

let _aniso = 8;
export function setAniso(a) { _aniso = a; }

// ------------------------------------------------------------------ canvas helpers
const _canvasCache = new Map();
function cachedCanvas(key, w, h, draw) {
  let c = _canvasCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    _canvasCache.set(key, c);
  }
  return c;
}
function texFrom(canvas, { repeat = true, srgb = true, mips = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = _aniso;
  if (!mips) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  t.needsUpdate = true;
  return t;
}
export function canvasTex(key, w, h, draw, opts) { return texFrom(cachedCanvas(key, w, h, draw), opts); }

function radial(ctx, x, y, r, col, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = a; ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
}
// draw a blob wrapped vertically/horizontally (tileable)
function radialWrap(ctx, W, H, x, y, r, col, a) {
  for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
    if (x + ox + r < 0 || x + ox - r > W || y + oy + r < 0 || y + oy - r > H) continue;
    radial(ctx, x + ox, y + oy, r, col, a);
  }
}
function noiseFill(ctx, W, H, amount, seed, alpha = 1) {
  const img = ctx.getImageData(0, 0, W, H), d = img.data, r = mulberry32(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
    if (alpha !== 1) d[i + 3] = d[i + 3];
  }
  ctx.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ GPU detail maps
// Asphalt aggregate: one tile = 3 m. R = albedo modulation (0.5 = neutral), G = roughness, B = height.
const ASPHALT_H = /* glsl */`
uniform float uCells;
float aggH(vec2 uv){
  vec3 w = pworley(uv * uCells, vec2(uCells));
  float stone = smoothstep(0.75, 0.15, w.x) * (0.55 + 0.45 * w.z);
  vec3 w2 = pworley(uv * uCells * 2.0 + 3.7, vec2(uCells * 2.0));
  float fine = smoothstep(0.6, 0.1, w2.x) * w2.z;
  float pit = smoothstep(0.07, 0.0, w.y - w.x);
  return stone * 0.65 + fine * 0.3 - pit * 0.35 + pfbm(uv * 48.0, vec2(48.0), 3) * 0.2;
}`;
export function bakeAsphaltDetail(renderer, cells = 260) {
  return bake(renderer, {
    width: 1024, height: 1024, aniso: _aniso, uniforms: { uCells: { value: cells } },
    frag: ASPHALT_H + /* glsl */`
    vec4 bake(vec2 uv){
      vec3 w = pworley(uv * uCells, vec2(uCells));
      float stone = smoothstep(0.7, 0.2, w.x);
      float h = aggH(uv);
      float big = pfbm(uv * 4.0, vec2(4.0), 4);
      float mid = pfbm(uv * 24.0, vec2(24.0), 3);
      // stones of mixed mineral tone (dark basalt .. light granite/quartz) in a darker binder
      float stTone = mix(0.32, 0.78, w.z * w.z);
      float alb = mix(0.36, stTone, stone) + (h - 0.35) * 0.18 + (big - 0.5) * 0.24 + (mid - 0.5) * 0.14;
      // occasional bright quartz chips
      alb += step(0.93, w.z) * stone * 0.25;
      alb -= smoothstep(0.08, 0.0, w.y - w.x) * 0.18;
      float rough = clamp(0.93 - stone * w.z * 0.22 + (mid - 0.5) * 0.08, 0.55, 1.0);
      return vec4(clamp(alb, 0.0, 1.0), rough, clamp(h, 0.0, 1.0), 1.0);
    }`,
  });
}
export function bakeAsphaltNormal(renderer, cells = 260, strength = 4.2) {
  return bake(renderer, {
    width: 1024, height: 1024, aniso: _aniso, uniforms: { uCells: { value: cells }, uS: { value: strength } },
    frag: ASPHALT_H + /* glsl */`
    uniform float uS;
    vec4 bake(vec2 uv){
      float e = 1.0 / 1024.0;
      float h0 = aggH(uv), hx = aggH(uv + vec2(e, 0.0)), hy = aggH(uv + vec2(0.0, e));
      vec3 n = normalize(vec3((h0 - hx) * uS, (h0 - hy) * uS, 1.0));
      return vec4(n * 0.5 + 0.5, 1.0);
    }`,
  });
}
// Grass seen from above: tile = 4 m. Linear RGB albedo.
export function bakeGrass(renderer, { base, tip, dry, soil, dryAmt = 0.25 }) {
  const v3 = (c) => new THREE.Color(c); // Color() setters convert sRGB hex -> linear
  return bake(renderer, {
    width: 1024, height: 1024, aniso: _aniso,
    uniforms: { uBase: { value: v3(base) }, uTip: { value: v3(tip) }, uDry: { value: v3(dry) }, uSoil: { value: v3(soil) }, uDryAmt: { value: dryAmt } },
    frag: /* glsl */`
    uniform vec3 uBase, uTip, uDry, uSoil; uniform float uDryAmt;
    vec4 bake(vec2 uv){
      // blades: anisotropic noise in a few random directions
      float b = 0.0;
      for (int k = 0; k < 3; k++) {
        float a = float(k) * 2.1 + 0.4;
        mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
        vec2 q = R * (uv - 0.5);
        b += pnoise(vec2(q.x * 900.0, q.y * 160.0) + float(k) * 13.0, vec2(4096.0));
      }
      b /= 3.0;
      vec3 w = pworley(uv * 70.0, vec2(70.0));
      float clump = smoothstep(0.9, 0.2, w.x);
      float patchN = pfbm(uv * 5.0, vec2(5.0), 4);
      float dryN = smoothstep(0.55 - uDryAmt * 0.5, 0.85, pfbm(uv * 9.0 + 3.0, vec2(9.0), 4));
      vec3 c = mix(uBase, uTip, smoothstep(0.35, 0.8, b) * (0.5 + 0.5 * clump));
      c = mix(c, uDry, dryN * 0.7 * (0.4 + 0.6 * b));
      c *= 0.72 + 0.5 * b * (0.75 + 0.25 * clump);
      c *= 0.88 + 0.24 * patchN;
      float soilM = smoothstep(0.28, 0.12, b) * smoothstep(0.55, 0.7, pfbm(uv * 30.0, vec2(30.0), 2));
      c = mix(c, uSoil, soilM * 0.6);
      return vec4(c, 1.0);
    }`,
  });
}

// ------------------------------------------------------------------ road macro (canvas)
// u = across road (0 = left edge, 1 = right edge), v = along (one tile = tileLen metres).
export function roadMacro(theme) {
  const r = theme.road;
  return canvasTex('road:' + theme.key, 512, 2048, (ctx, W, H) => {
    const rnd = mulberry32(7 + theme.key.length);
    ctx.fillStyle = r.base; ctx.fillRect(0, 0, W, H);
    // large tone blotches (ageing / bitumen bleeding)
    for (let i = 0; i < 70; i++) radialWrap(ctx, W, H, rnd() * W, rnd() * H, 30 + rnd() * 140, rnd() < 0.5 ? r.light : r.dark, 0.12 + rnd() * 0.12);
    // paver lane joints (longitudinal seams)
    for (const u of [0.335, 0.667]) {
      ctx.fillStyle = 'rgba(20,20,22,0.18)';
      for (let y = 0; y < H; y += 4) ctx.fillRect(u * W + Math.sin(y * 0.01) * 1.5, y, 2.2, 4);
    }
    // repair patches: slightly darker/fresher rectangles with sealed edges
    for (let k = 0; k < 3; k++) {
      const pw = 60 + rnd() * 160, ph = 120 + rnd() * 380;
      const px = 30 + rnd() * (W - 60 - pw), py = rnd() * H;
      for (const oy of [0, -H, H]) {
        ctx.fillStyle = r.patch; ctx.globalAlpha = 0.22; ctx.fillRect(px, py + oy, pw, ph);
        ctx.globalAlpha = 0.18; ctx.strokeStyle = '#151515'; ctx.lineWidth = 1.5; ctx.strokeRect(px, py + oy, pw, ph);
      }
      ctx.globalAlpha = 1;
    }
    // crack sealant "tar snakes"
    ctx.strokeStyle = 'rgba(18,18,18,0.32)'; ctx.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      let x = rnd() * W, y = rnd() * H;
      ctx.lineWidth = 1.2 + rnd() * 1.5;
      ctx.beginPath(); ctx.moveTo(x, y);
      const horiz = rnd() < 0.5;
      for (let s = 0; s < 10; s++) {
        if (horiz) { x += 10 + rnd() * 25; y += (rnd() - 0.5) * 16; } else { x += (rnd() - 0.5) * 18; y += 12 + rnd() * 30; }
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // oil drips along the centre
    for (let i = 0; i < 40; i++) radialWrap(ctx, W, H, W * (0.3 + rnd() * 0.4), rnd() * H, 3 + rnd() * 9, '#0e0e0e', 0.18 + rnd() * 0.2);
    // fine grain
    noiseFill(ctx, W, H, 10, 3);
    // edge lines (worn white paint)
    const lineW = r.lineW || 9, lineX = r.lineX || 3;
    for (const x0 of [lineX, W - lineX - lineW]) {
      ctx.fillStyle = r.edge; ctx.fillRect(x0, 0, lineW, H);
      // wear: dark specks inside the paint
      for (let i = 0; i < 1600; i++) { ctx.fillStyle = `rgba(60,60,60,${0.15 + rnd() * 0.35})`; ctx.fillRect(x0 + rnd() * lineW, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 3); }
    }
  });
}

// ------------------------------------------------------------------ road data map (canvas, LINEAR data)
// Realistic kart-circuit asphalt: the colour is computed in the road shader; this map only carries
// large-scale *data*, one tile = tileLen metres along, full road width across (u 0 = left edge):
//   R = tone (0.5 neutral): ageing blotches, bitumen bleeding, fine hairline cracks (darker)
//   G = crack-sealant ("tar snake") mask: dark + glossy bitumen bands
//   B = repair-patch mask: fresher, darker, finer asphalt with sawn edges; transverse joints
export function roadData(theme) {
  return canvasTex('roadData:' + theme.key, 512, 2048, (ctx, W, H) => {
    const rnd = mulberry32(7 + theme.key.length * 13);
    const layer = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); return [c, x]; };
    // --- R: tone
    const [cR, xR] = layer();
    xR.fillStyle = 'rgb(128,128,128)'; xR.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const light = rnd() < 0.5;
      radialWrap(xR, W, H, rnd() * W, rnd() * H, 25 + rnd() * 150, light ? '#c8c8c8' : '#3a3a3a', 0.06 + rnd() * 0.1);
    }
    // bitumen-rich (darker, slightly bled) longitudinal bands where the paver joints are
    for (const u of [0.33, 0.67]) {
      const g = xR.createLinearGradient(u * W - 10, 0, u * W + 10, 0);
      g.addColorStop(0, 'rgba(70,70,70,0)'); g.addColorStop(0.5, 'rgba(70,70,70,0.35)'); g.addColorStop(1, 'rgba(70,70,70,0)');
      xR.fillStyle = g; xR.fillRect(u * W - 10, 0, 20, H);
    }
    // hairline cracks (thin, dark, branching)
    xR.lineCap = 'round';
    for (let k = 0; k < 26; k++) {
      let x = rnd() * W, y = rnd() * H; const horiz = rnd() < 0.45;
      xR.strokeStyle = `rgba(30,30,30,${0.35 + rnd() * 0.35})`; xR.lineWidth = 0.7 + rnd() * 0.6;
      xR.beginPath(); xR.moveTo(x, y);
      for (let s = 0, n = 5 + rnd() * 10; s < n; s++) {
        if (horiz) { x += 6 + rnd() * 14; y += (rnd() - 0.5) * 10; } else { x += (rnd() - 0.5) * 8; y += 8 + rnd() * 22; }
        xR.lineTo(x, y);
        if (rnd() < 0.15) { xR.moveTo(x, y); }
      }
      xR.stroke();
    }
    // --- G: crack sealant (meandering, ~6-10 cm wide)
    const [cG, xG] = layer();
    xG.strokeStyle = '#fff'; xG.lineCap = 'round'; xG.lineJoin = 'round';
    const snake = (R, x, y, steps, horiz, wid) => {
      xG.lineWidth = wid; xG.beginPath(); xG.moveTo(x, y);
      let dir = (R() - 0.5) * 0.6;
      for (let s = 0; s < steps; s++) {
        dir += (R() - 0.5) * 0.7; dir = Math.max(-1.1, Math.min(1.1, dir));
        const st = 7 + R() * 12;
        if (horiz) { x += st; y += dir * st * 0.6; } else { x += dir * st * 0.6; y += st; }
        xG.lineTo(x, y);
        if (R() < 0.08) { const bx = x, by = y; xG.moveTo(bx, by); xG.lineTo(bx + (R() - 0.5) * 40, by + R() * 30); xG.moveTo(x, y); }
      }
      xG.stroke();
    };
    for (let k = 0; k < 7; k++) {
      const horiz = rnd() < 0.55, x0 = rnd() * W, y0 = rnd() * H, steps = horiz ? 40 : 18 + Math.floor(rnd() * 30), wid = 1.6 + rnd() * 1.2, seed = 1000 + k * 97;
      for (const oy of [0, -H, H]) snake(mulberry32(seed), horiz ? -20 : x0, y0 + oy, steps, horiz, wid); // same seed -> wraps seamlessly
    }
    // a longitudinal sealed paver joint, partially
    for (const u of [0.33, 0.67]) {
      xG.lineWidth = 2.0;
      for (let y = 0; y < H; y += 80) if (rnd() < 0.55) { xG.beginPath(); xG.moveTo(u * W + (rnd() - 0.5) * 3, y); xG.lineTo(u * W + (rnd() - 0.5) * 3, y + 60 + rnd() * 40); xG.stroke(); }
    }
    // --- B: repair patches + transverse joints
    const [cB, xB] = layer();
    for (let k = 0; k < 3; k++) {
      const pw = 40 + rnd() * 120, ph = 50 + rnd() * 200;
      const px = 20 + rnd() * (W - 40 - pw), py = rnd() * H;
      const a = 0.55 + rnd() * 0.4;
      for (const oy of [0, -H, H]) {
        xB.fillStyle = `rgba(255,255,255,${a})`; xB.fillRect(px, py + oy, pw, ph);
        // sealed (bitumen) border around the patch -> G
        xG.globalAlpha = 0.55; xG.lineWidth = 1.0; xG.strokeRect(px, py + oy, pw, ph); xG.globalAlpha = 1;
      }
    }
    for (let k = 0; k < 2; k++) { // full-width transverse construction joint
      const y = rnd() * H;
      xG.lineWidth = 1.4; xG.beginPath(); xG.moveTo(0, y); for (let x = 0; x <= W; x += 32) xG.lineTo(x, y + (rnd() - 0.5) * 2); xG.stroke();
      xB.fillStyle = 'rgba(255,255,255,0.25)'; xB.fillRect(0, y, W, 120 + rnd() * 200);
    }
    // --- combine into one RGBA data image
    const dR = xR.getImageData(0, 0, W, H).data, dG = xG.getImageData(0, 0, W, H).data, dB = xB.getImageData(0, 0, W, H).data;
    const img = ctx.createImageData(W, H), d = img.data, r2 = mulberry32(99);
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.max(0, Math.min(255, dR[i] + (r2() - 0.5) * 6));
      d[i + 1] = dG[i]; d[i + 2] = dB[i]; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, { srgb: false });
}

// ------------------------------------------------------------------ road material
// MeshStandardMaterial patched with a realistic race-asphalt shader. Geometry contract:
//   uv  = (u across 0..1, v = s / tileLen)          -> road data map
//   uv1 = (lateral m / DT, s m / DT)                 -> aggregate detail/normal maps (channel 1, DT-metre tile)
//   aRoad (vec4) = (racing-line lateral m, rubber 0..1, braking-zone 0..1, road half-width m)
// Techniques: 2 rotated detail samples blended by world noise + a coarse 3.4x sample (no visible tiling),
// rubbered racing line (dark, smoother, grain filled), braking-zone skid streaks, off-line dust,
// crack sealant (dark + glossy), repair patches, painted worn edge lines (analytic, AA via fwidth),
// wet: darker, glossy, puddles in dips (swept off the racing line), paint gets shiny.
export function roadMaterial({ detail, normal, data, wet, theme, DT = 3, normalScale = 1.0 }) {
  const r = theme.road;
  const base = new THREE.Color(r.base).multiplyScalar(r.baseMul ?? 0.86);
  const paint = new THREE.Color(r.edge || '#eeeeea').multiplyScalar(0.82);
  const lineW = ((r.lineW || 9) / 9) * 0.24;
  const m = new THREE.MeshStandardMaterial({ roughnessMap: detail, normalMap: normal, normalScale: new THREE.Vector2(normalScale, normalScale), roughness: 1, metalness: 0 });
  const U = { uWet: wet, uData: { value: data }, uBase: { value: base }, uPaint: { value: paint }, uLineW: { value: lineW } };
  m.userData.roadUniforms = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aRoad; varying vec4 vRoad; varying vec2 vRUv; varying vec2 vLS; varying vec3 vWP;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRoad = aRoad; vRUv = uv; vLS = uv1 * ${DT.toFixed(1)};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet; uniform sampler2D uData; uniform vec3 uBase, uPaint; uniform float uLineW;
        varying vec4 vRoad; varying vec2 vRUv; varying vec2 vLS; varying vec3 vWP;
        float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        const mat2 RROT = mat2(0.8, -0.6, 0.6, 0.8);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // ---- aggregate detail: two rotated samples blended by world noise + coarse sample
        vec2 uvA = vRoughnessMapUv;
        vec2 uvB = RROT * uvA + vec2(0.37, 0.71);
        float blendM = smoothstep(0.32, 0.68, vn(vWP.xz * 0.19 + 3.1));
        vec4 det = mix(texture2D(roughnessMap, uvA), texture2D(roughnessMap, uvB), blendM);
        vec4 detC = texture2D(roughnessMap, uvA * 0.293 + vec2(0.13, 0.52));
        vec4 dat = texture2D(uData, vRUv);
        float lat = vLS.x, sAl = vLS.y, hw = vRoad.w;
        float fwL = fwidth(lat);
        // ---- rubbered racing line (follows the ideal line, wider + blacker in corners)
        float dl = lat - vRoad.x;
        float lw = mix(0.85, 2.0, vRoad.y) * (1.0 + (vn(vec2(sAl * 0.045, 2.0)) - 0.5) * 0.5);
        float rl = exp(-pow(dl / lw, 2.0));
        float strk = vn(vec2(lat * 7.0, sAl * 0.025)) * 0.6 + vn(vec2(lat * 2.3, sAl * 0.06)) * 0.4;
        strk = mix(0.55, strk, clamp(1.0 - fwL * 5.0, 0.0, 1.0));
        float rub = clamp(rl * (0.38 + 0.8 * vRoad.y) * (0.6 + 0.8 * strk), 0.0, 1.0);
        // ---- braking-zone skid marks (tyre-width streaks around the line)
        float skid = 0.0;
        float skZone = max(vRoad.z, (vRoad.y - 0.35) * 0.55);
        if (skZone > 0.01) {
          float aaS = clamp(fwL / 0.17 * 1.5 - 0.3, 0.0, 1.0);
          for (int L = 0; L < 2; L++) {
            float fl = float(L);
            float dlw = dl + (vn(vec2(sAl * (0.03 + fl * 0.017), 5.0 + fl * 11.0)) - 0.5) * (1.0 + fl * 1.2);
            float x = dlw / 0.17; float ci = floor(x); float hh = h21(vec2(ci, 3.7 + fl * 5.1));
            float seg = smoothstep(0.45, 0.62, vn(vec2(ci * 7.31 + hh * 40.0, sAl * (0.06 + fl * 0.03))));
            float prof = smoothstep(0.1, 0.6, 1.0 - abs(fract(x) - 0.5) * 2.0);
            float pat = prof * seg * step(0.35, hh) * (0.45 + 0.55 * hh);
            skid = max(skid, mix(pat, 0.2, aaS));
          }
          skid *= skZone * exp(-pow(dl / 2.2, 2.0));
        }
        // ---- marbles / dust off the line (lighter, dusty, sparse rubber pellets)
        float offl = smoothstep(lw * 1.1, lw * 2.6, abs(dl));
        float edgeDust = smoothstep(2.5, 0.4, hw - abs(lat));
        vec2 mc = vec2(lat, sAl) / 0.05; float mh = h21(floor(mc));
        float marb = step(0.992, mh) * smoothstep(0.5, 0.1, length(fract(mc) - 0.5)) * offl * vRoad.y;
        marb *= clamp(1.0 - fwL * 12.0, 0.0, 1.0);
        // ---- albedo
        float macroN = vn(vWP.xz * 0.04) * 0.6 + vn(vWP.xz * 0.17) * 0.4;
        vec3 col = uBase;
        col *= 1.0 + (dat.r - 0.5) * 0.9;
        col *= 1.0 + (det.r - 0.5) * 1.15 + (detC.r - 0.5) * 0.4;
        col *= 1.0 + (macroN - 0.5) * 0.28;
        col *= mix(1.0, 0.8 + (det.b - 0.5) * 0.1, dat.b);            // repair patches: darker, finer
        col *= 1.0 + offl * 0.12 + edgeDust * 0.06;
        col *= 1.0 - rub * 0.68;
        col *= 1.0 - skid * 0.55;
        col *= 1.0 - marb * 0.6;
        float seal = dat.g;
        col = mix(col, uBase * 0.36, seal * 0.65);
        // ---- painted edge lines (analytic, AA; worn: aggregate tops + scuffs poke through)
        float ad = hw - abs(lat) + (det.b - 0.5) * 0.025;
        float pw = fwL * 0.7 + 0.004;
        float paint = smoothstep(0.12 - pw, 0.12 + pw, ad) * (1.0 - smoothstep(0.12 + uLineW - pw, 0.12 + uLineW + pw, ad));
        float wear = smoothstep(0.62, 0.9, det.b) * 0.55 + smoothstep(0.6, 0.8, vn(vec2(lat * 6.0, sAl * 0.7))) * 0.35 + smoothstep(0.55, 0.8, vn(vec2(sAl * 0.08, 9.0))) * 0.25;
        paint *= clamp(1.0 - wear, 0.0, 1.0);
        col = mix(col, uPaint * (0.9 + (det.r - 0.5) * 0.25), paint);
        // ---- wet: darker, puddles in dips (swept off the racing line)
        float puddle = smoothstep(0.62, 0.74, vn(vWP.xz * 0.11) * 0.7 + vn(vWP.xz * 0.47) * 0.3) * smoothstep(0.35, 0.8, uWet);
        puddle *= 1.0 - rl * 0.75;
        col *= mix(1.0, mix(0.5, 0.82, paint), uWet) * (1.0 - puddle * 0.3);
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = clamp(0.94 - (1.0 - det.g) * 0.55, 0.55, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.62, rub * 0.8);
        roughnessFactor = mix(roughnessFactor, 0.7, skid * 0.6);
        roughnessFactor = mix(roughnessFactor, 0.56, seal);
        roughnessFactor = mix(roughnessFactor, 0.58, paint);
        float wetR = 0.16 + (det.g - 0.75) * 0.35 - rub * 0.08 - paint * 0.06;
        roughnessFactor = mix(roughnessFactor, clamp(wetR, 0.05, 0.3), uWet * 0.9);
        roughnessFactor = mix(roughnessFactor, 0.02, puddle);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 nA = texture2D(normalMap, uvA).xyz * 2.0 - 1.0;
        vec3 nB = texture2D(normalMap, uvB).xyz * 2.0 - 1.0; nB.xy = nB.xy * RROT;
        vec3 mapN = normalize(mix(nA, nB, blendM));
        float nk = (1.0 - rub * 0.55) * (1.0 - paint * 0.5) * (1.0 - seal * 0.7) * (1.0 - uWet * 0.35) * (1.0 - puddle);
        mapN.xy *= normalScale * nk;
        normal = normalize(tbn * mapN);`);
  };
  m.customProgramCacheKey = () => 'raceAsphalt1';
  return m;
}

// ------------------------------------------------------------------ curbs
// u across curb (0 = road side), v along: one tile = colors.length blocks.
export function curbTexture(theme) {
  const cols = theme.curb.colors;
  return canvasTex('curb:' + theme.key, 256, 256 * cols.length, (ctx, W, H) => {
    const rnd = mulberry32(21);
    const bh = H / cols.length;
    cols.forEach((c, i) => {
      ctx.fillStyle = c; ctx.fillRect(0, i * bh, W, bh);
      // per block tone variation
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)'; ctx.fillRect(0, i * bh, W, bh);
      // grout line between blocks
      ctx.fillStyle = 'rgba(30,30,30,0.35)'; ctx.fillRect(0, i * bh, W, 3);
    });
    // chipped paint revealing concrete
    for (let i = 0; i < 900; i++) {
      const x = rnd() * W, y = rnd() * H, s = 1 + rnd() * 4;
      ctx.fillStyle = `rgba(150,148,140,${0.3 + rnd() * 0.5})`;
      ctx.fillRect(x, y, s, s * (0.5 + rnd()));
    }
    // rubber smudges from tyres riding the curb (mostly on the road side)
    for (let i = 0; i < 60; i++) {
      const x = Math.pow(rnd(), 1.8) * W * 0.8, y = rnd() * H;
      radialWrap(ctx, W, H, x, y, 10 + rnd() * 40, '#141414', 0.10 + rnd() * 0.18);
    }
    ctx.strokeStyle = 'rgba(15,15,15,0.25)'; ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = 6 + rnd() * 12;
      const x = rnd() * W * 0.7, y = rnd() * H;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + 10, y + 60, x + 30, y + 120, x + 20 + rnd() * 40, y + 200); ctx.stroke();
    }
    // dirt on the outer edge
    const g = ctx.createLinearGradient(W * 0.75, 0, W, 0);
    g.addColorStop(0, 'rgba(90,80,60,0)'); g.addColorStop(1, 'rgba(90,80,60,0.35)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    noiseFill(ctx, W, H, 14, 22);
  });
}

// ------------------------------------------------------------------ walls (banner atlas)
// 8 rows of 2048x128 => one panel = 16 m x ~1 m. rows 0..5 = themed panels, 6 = plain painted, 7 = plain concrete.
export const BANNER_TEXTS = ['KART DO BETÃO', 'BETÃO RACING', 'TURBO', 'BETÃO GP', 'GRANDE PRÊMIO DO BETÃO', 'VELOCIDADE MÁXIMA', 'PNEUS TURBO', 'BETÃO MOTORSPORT'];
export function wallAtlas(theme) {
  const wc = theme.wall;
  return canvasTex('wall:' + theme.key, 2048, 1024, (ctx, W, H) => {
    const rnd = mulberry32(31);
    const RH = H / 8;
    const font = (px, w = 900) => `${w} ${px}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    for (let row = 0; row < 8; row++) {
      const y0 = row * RH;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, y0, W, RH); ctx.clip();
      // concrete base
      ctx.fillStyle = wc.concrete; ctx.fillRect(0, y0, W, RH);
      if (row < 7) {
        const p = wc.panels[row % wc.panels.length];
        ctx.fillStyle = p.bg; ctx.fillRect(0, y0, W, RH);
        if (p.bg2) { ctx.fillStyle = p.bg2; ctx.fillRect(0, y0 + RH * 0.78, W, RH * 0.22); }
        if (row < 6 && p.text) {
          ctx.fillStyle = p.fg; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
          const px = p.size || 72;
          ctx.font = font(px);
          const reps = p.reps || 2;
          for (let k = 0; k < reps; k++) {
            const cx = (k + 0.5) * W / reps;
            // texels are 2x wider than tall on the wall -> draw text squashed horizontally
            ctx.save(); ctx.translate(cx, y0 + RH * (p.bg2 ? 0.42 : 0.52)); ctx.scale(0.5, 1);
            const label = p.text === '*' ? BANNER_TEXTS[(row * 3 + k) % BANNER_TEXTS.length] : p.text;
            if (p.arrow) {
              ctx.font = font(px);
              const tw = ctx.measureText(label).width;
              ctx.fillText('›', -tw / 2 - px * 0.7, -px * 0.06);
              ctx.fillText('›', tw / 2 + px * 0.7, -px * 0.06);
            }
            ctx.fillText(label, 0, 0);
            ctx.restore();
          }
        }
      }
      // grime: dark band at the bottom (tyre dust), water streaks from the top, tyre scuffs
      const gb = ctx.createLinearGradient(0, y0 + RH, 0, y0 + RH * 0.55);
      gb.addColorStop(0, 'rgba(25,22,18,0.55)'); gb.addColorStop(1, 'rgba(25,22,18,0)');
      ctx.fillStyle = gb; ctx.fillRect(0, y0, W, RH);
      for (let i = 0; i < 90; i++) {
        const x = rnd() * W, len = RH * (0.2 + rnd() * 0.6);
        const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
        g.addColorStop(0, `rgba(30,28,24,${0.12 + rnd() * 0.15})`); g.addColorStop(1, 'rgba(30,28,24,0)');
        ctx.fillStyle = g; ctx.fillRect(x, y0, 2 + rnd() * 6, len);
      }
      ctx.strokeStyle = 'rgba(10,10,10,0.5)'; ctx.lineCap = 'round';
      for (let i = 0; i < 10; i++) {
        ctx.lineWidth = 3 + rnd() * 6;
        const x = rnd() * W, y = y0 + RH * (0.45 + rnd() * 0.45);
        ctx.globalAlpha = 0.25 + rnd() * 0.45;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 60, y - 6 + rnd() * 12, x + 120 + rnd() * 200, y + (rnd() - 0.5) * 20); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // panel joints every 4 m (= 512 px)
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (let x = 0; x <= W; x += 512) ctx.fillRect(x - 2, y0, 4, RH);
      ctx.restore();
    }
    noiseFill(ctx, W, H, 12, 32);
  });
}

// ------------------------------------------------------------------ chain-link fence (alpha)
// one tile = 1 m x 1 m.
export function fenceTexture() {
  return canvasTex('fence', 256, 256, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const n = 16, s = W / n;
    ctx.strokeStyle = 'rgba(170,174,178,1)'; ctx.lineWidth = 1.4;
    for (let i = -n; i <= 2 * n; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s + H, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s - H, H); ctx.stroke();
    }
    // a darker shading on one side of the wires to fake roundness
    ctx.strokeStyle = 'rgba(90,92,95,0.8)'; ctx.lineWidth = 0.9;
    for (let i = -n; i <= 2 * n; i++) { ctx.beginPath(); ctx.moveTo(i * s + 1, 0); ctx.lineTo(i * s + 1 + H, H); ctx.stroke(); }
  }, { srgb: true });
}

// ------------------------------------------------------------------ crowd
export function crowdTexture(theme) {
  return canvasTex('crowd:' + theme.key, 1024, 512, (ctx, W, H) => {
    const rnd = mulberry32(41);
    const rows = 16, rh = H / rows;
    ctx.fillStyle = theme.seat || '#3a4f7a'; ctx.fillRect(0, 0, W, H);
    const shirts = theme.shirts || ['#f2d21b', '#1f8f3a', '#f4f4f4', '#2050b0', '#d62828', '#222222', '#f08c1a'];
    const skins = ['#f1c7a5', '#d9a47c', '#b07650', '#8a5636', '#5f3a22'];
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      // seat back / step
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, y + rh - 4, W, 4);
      for (let x = 2; x < W; x += 11 + rnd() * 3) {
        if (rnd() < (theme.empty ?? 0.12)) continue;
        const sh = shirts[Math.floor(rnd() * shirts.length)];
        const bw = 9 + rnd() * 3, by = y + rh * 0.42 + rnd() * 3;
        ctx.fillStyle = sh;
        ctx.beginPath(); ctx.ellipse(x + bw / 2, by + 8, bw / 2, 9, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, by + 10, bw, 7);
        ctx.fillStyle = skins[Math.floor(rnd() * skins.length)];
        ctx.beginPath(); ctx.arc(x + bw / 2, by - 1, 3.6, 0, Math.PI * 2); ctx.fill();
        if (rnd() < 0.35) { ctx.fillStyle = rnd() < 0.5 ? '#1a1a1a' : '#5a3a1a'; ctx.beginPath(); ctx.arc(x + bw / 2, by - 2.5, 3.6, Math.PI, 0); ctx.fill(); }
        if (rnd() < 0.06) { ctx.fillStyle = shirts[Math.floor(rnd() * 3)]; ctx.fillRect(x - 4, by - 14, 16, 10); } // flags
      }
    }
  });
}

// ------------------------------------------------------------------ facades (one tile = 1 floor (3.5 m) x 3 bays (6 m))
export function facadeTexture(kind = 'office') {
  return canvasTex('facade:' + kind, 256, 256, (ctx, W, H) => {
    const rnd = mulberry32(kind.length * 7);
    ctx.fillStyle = kind === 'house' ? '#d8cfc0' : '#c9c9c6'; ctx.fillRect(0, 0, W, H);
    // slab band
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, W, 36);
    for (let b = 0; b < 3; b++) {
      const x = b * W / 3 + 10, w = W / 3 - 20;
      const g = ctx.createLinearGradient(0, 50, 0, H - 12);
      const lit = rnd();
      g.addColorStop(0, lit < 0.2 ? '#8a9bb0' : '#3d4a5a'); g.addColorStop(1, lit < 0.2 ? '#59697d' : '#1f2833');
      ctx.fillStyle = g; ctx.fillRect(x, 50, w, H - 64);
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(x, 50, w * 0.35, H - 64);
      ctx.strokeStyle = 'rgba(200,200,200,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(x, 50, w, H - 64);
      ctx.beginPath(); ctx.moveTo(x + w / 2, 50); ctx.lineTo(x + w / 2, H - 14); ctx.stroke();
    }
    noiseFill(ctx, W, H, 10, 5);
  });
}

// ------------------------------------------------------------------ foliage cards (alpha)
export function leafCard(kind = 'broad') {
  return canvasTex('leaf:' + kind, 512, 512, (ctx, W, H) => {
    const rnd = mulberry32(kind === 'broad' ? 51 : kind === 'pine' ? 52 : 53);
    ctx.clearRect(0, 0, W, H);
    if (kind === 'palm') {
      // one palm frond: rib along the vertical centre, leaflets drooping out
      ctx.strokeStyle = '#6b6a3a'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(W / 2, H); ctx.quadraticCurveTo(W / 2 + 10, H / 2, W / 2, 6); ctx.stroke();
      for (let i = 0; i < 70; i++) {
        const t = i / 70, y = H - t * (H - 10);
        const len = (Math.sin(t * Math.PI) * 0.9 + 0.15) * W * 0.46;
        for (const s of [-1, 1]) {
          const g = 72 + Math.floor(rnd() * 40);
          ctx.strokeStyle = `rgb(${48 + rnd() * 26},${g},${34 + rnd() * 18})`;
          ctx.lineWidth = 4 + rnd() * 3;
          ctx.beginPath(); ctx.moveTo(W / 2, y);
          ctx.quadraticCurveTo(W / 2 + s * len * 0.6, y - 10, W / 2 + s * len, y + 26 + rnd() * 20);
          ctx.stroke();
        }
      }
      return;
    }
    const pine = kind === 'pine';
    const n = pine ? 2600 : 2200;
    for (let i = 0; i < n; i++) {
      // denser in the middle, ragged edge
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.48 * (0.75 + 0.25 * Math.sin(a * 5 + 1.3));
      const x = W / 2 + Math.cos(a) * rr * W, y = H / 2 + Math.sin(a) * rr * H * (pine ? 0.7 : 0.9);
      const shade = 1 - rr * 0.9 + (rnd() - 0.5) * 0.35; // brighter near the edge = outer leaves catch light
      const dk = 1 - shade * 0.5;
      const base = pine ? [38, 70, 40] : [62, 98, 38];
      const lit = pine ? [70, 110, 60] : [120, 160, 60];
      const t = Math.max(0, Math.min(1, 1 - dk + (rnd() - 0.5) * 0.3));
      const c = base.map((v, k) => Math.round(v + (lit[k] - v) * t));
      ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rnd() * Math.PI);
      ctx.beginPath();
      if (pine) ctx.ellipse(0, 0, 1.4, 7 + rnd() * 5, 0, 0, Math.PI * 2);
      else ctx.ellipse(0, 0, 3.5 + rnd() * 3, 6 + rnd() * 4, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.restore();
    }
    // a few twigs
    ctx.strokeStyle = 'rgba(70,50,30,0.8)'; ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const a = rnd() * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.lineTo(W / 2 + Math.cos(a) * W * 0.3, H / 2 + Math.sin(a) * H * 0.3); ctx.stroke();
    }
  });
}

// ------------------------------------------------------------------ gantry banner
export function gantryBanner() {
  return canvasTex('gantryBanner', 2048, 256, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1a3a'); g.addColorStop(1, '#060b1c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // checkered ends
    const cs = 32;
    for (const x0 of [0, W - 256]) for (let y = 0; y < H / cs; y++) for (let x = 0; x < 256 / cs; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#111' : '#f0f0f0'; ctx.fillRect(x0 + x * cs, y * cs, cs, cs);
    }
    ctx.fillStyle = '#f2c500'; ctx.fillRect(256, 0, W - 512, 10); ctx.fillRect(256, H - 10, W - 512, 10);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 150px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    let s = 1; const tw = ctx.measureText('KART DO BETÃO').width; if (tw > W - 600) s = (W - 600) / tw;
    ctx.save(); ctx.translate(W / 2, H / 2 + 6); ctx.scale(s, 1);
    ctx.fillStyle = '#ffffff'; ctx.fillText('KART DO BETÃO', 0, 0);
    ctx.restore();
  }, { repeat: false });
}
export function signTexture(text, bg = '#101820', fg = '#ffffff', w = 1024, h = 256) {
  return canvasTex('sign:' + text + bg, w, h, (ctx, W, H) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(H * 0.5)}px "Arial Black", Arial, sans-serif`;
    const tw = ctx.measureText(text).width; const s = Math.min(1, (W * 0.9) / tw);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, 1); ctx.fillText(text, 0, 0); ctx.restore();
  }, { repeat: false });
}

// ------------------------------------------------------------------ boost strip (painted + lit, v along)
export function boostTexture() {
  return canvasTex('boost', 128, 256, (ctx, W, H) => {
    ctx.fillStyle = '#1a1206'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 3; i++) {
      const y0 = i * H / 3;
      const g = ctx.createLinearGradient(0, y0, 0, y0 + H / 3);
      g.addColorStop(0, '#ffb300'); g.addColorStop(1, '#ff6a00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(8, y0 + 12); ctx.lineTo(W / 2, y0 + 52); ctx.lineTo(W - 8, y0 + 12);
      ctx.lineTo(W - 8, y0 + 36); ctx.lineTo(W / 2, y0 + 78); ctx.lineTo(8, y0 + 36);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#f4f4f4'; ctx.fillRect(0, 0, 6, H); ctx.fillRect(W - 6, 0, 6, H);
    noiseFill(ctx, W, H, 18, 9);
  });
}

// rubber / skid mark strip (u across the mark, v along). White = no effect (multiply blending).
export function skidTexture() {
  return canvasTex('skid', 64, 512, (ctx, W, H) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    const rnd = mulberry32(61);
    for (let i = 0; i < 26; i++) {
      const x = W * (0.2 + rnd() * 0.6);
      ctx.strokeStyle = `rgba(30,30,30,${0.018 + rnd() * 0.035})`;
      ctx.lineWidth = 2 + rnd() * 5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rnd() - 0.5) * 4, H); ctx.stroke();
    }
    // fade the ends + edges
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const g2 = ctx.createLinearGradient(0, 0, 0, H);
    g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(0.25, 'rgba(255,255,255,0)'); g2.addColorStop(0.7, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
  }, { repeat: false });
}

export function glowTexture() {
  return canvasTex('glow', 64, 64, (ctx, W, H) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }, { repeat: false });
}
