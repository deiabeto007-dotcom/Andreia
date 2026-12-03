// Turbo Kart — visual effects (Agent FX)
// Pooled, GPU-friendly particle systems (one draw call per system), skid-mark ribbons,
// pooled ring/bolt flashes. No post-processing.
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Shared sprite atlas: 4x4 tiles of 128px
// 0 soft glow · 1 4-point sparkle · 2 smoke puff · 3 rounded rect
// 4 5-point star · 5 glass shard · 6 ring · 7 hot core (sharper glow)
// 8 streak (velocity-aligned in the shader) · 9 flame lick · 10 snowflake
// ---------------------------------------------------------------------------
export const SHAPE = { GLOW: 0, SPARKLE: 1, SMOKE: 2, RECT: 3, STAR: 4, SHARD: 5, RING: 6, CORE: 7, STREAK: 8, FLAME: 9, FLAKE: 10 };

let _atlas = null;
function getAtlas() {
  if (_atlas) return _atlas;
  const T = 128;
  const c = document.createElement('canvas');
  c.width = T * 4; c.height = T * 4;
  const g = c.getContext('2d');
  const tile = (i, fn) => { g.save(); g.translate((i % 4) * T, Math.floor(i / 4) * T); fn(g); g.restore(); };
  const h = T / 2;
  // 0 soft glow
  tile(0, (g) => {
    const gr = g.createRadialGradient(h, h, 0, h, h, h);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.2, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.25)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, T, T);
  });
  // 1 sparkle (4 point twinkle)
  tile(1, (g) => {
    const gr = g.createRadialGradient(h, h, 0, h, h, h * 0.45);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, T, T);
    g.fillStyle = '#fff';
    const ray = (ang, len, w) => {
      g.save(); g.translate(h, h); g.rotate(ang);
      g.beginPath(); g.moveTo(0, -len); g.quadraticCurveTo(w * 0.25, -w * 0.25, w, 0);
      g.quadraticCurveTo(w * 0.25, w * 0.25, 0, len); g.quadraticCurveTo(-w * 0.25, w * 0.25, -w, 0);
      g.quadraticCurveTo(-w * 0.25, -w * 0.25, 0, -len); g.fill(); g.restore();
    };
    ray(0, h * 0.98, h * 0.16);
    ray(Math.PI / 2, h * 0.98, h * 0.16);
    g.globalAlpha = 0.6; ray(Math.PI / 4, h * 0.5, h * 0.1); ray(-Math.PI / 4, h * 0.5, h * 0.1);
  });
  // 2 smoke puff (lumpy soft blob)
  tile(2, (g) => {
    const blobs = [[0.5, 0.5, 0.42], [0.36, 0.42, 0.26], [0.62, 0.38, 0.26], [0.4, 0.62, 0.25], [0.64, 0.62, 0.25], [0.5, 0.3, 0.2]];
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x * T, y * T, 0, x * T, y * T, r * T);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.3)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, T, T);
    }
  });
  // 3 rounded rect (confetti)
  tile(3, (g) => {
    g.fillStyle = '#fff';
    const x = T * 0.28, y = T * 0.12, w = T * 0.44, hh = T * 0.76, r = 10;
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r);
    g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.fill();
  });
  // 4 five-point star (with soft glow)
  tile(4, (g) => {
    const gr = g.createRadialGradient(h, h, 0, h, h, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, T, T);
    g.fillStyle = '#fff'; g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? h * 0.36 : h * 0.82;
      const px = h + Math.cos(a) * rr, py = h + 4 + Math.sin(a) * rr;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath(); g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#fff'; g.stroke(); g.fill();
  });
  // 5 glass shard
  tile(5, (g) => {
    const gr = g.createLinearGradient(0, 0, T, T);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0.9)');
    g.fillStyle = gr; g.beginPath();
    g.moveTo(T * 0.5, T * 0.06); g.lineTo(T * 0.86, T * 0.7); g.lineTo(T * 0.42, T * 0.94); g.lineTo(T * 0.16, T * 0.4); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 5; g.stroke();
  });
  // 6 ring
  tile(6, (g) => {
    const gr = g.createRadialGradient(h, h, h * 0.55, h, h, h);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, T, T);
  });
  // 7 hot core
  tile(7, (g) => {
    const gr = g.createRadialGradient(h, h, 0, h, h, h);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, T, T);
  });
  // 8 streak: thin bright line with soft falloff, along +x
  tile(8, (g) => {
    const gr = g.createLinearGradient(0, 0, T, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.75, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(h, h, h * 0.96, T * 0.06, 0, 0, Math.PI * 2); g.fill();
    const gg = g.createRadialGradient(h * 1.45, h, 0, h * 1.45, h, T * 0.16);
    gg.addColorStop(0, 'rgba(255,255,255,0.9)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gg; g.fillRect(0, 0, T, T);
  });
  // 9 flame lick (teardrop, soft)
  tile(9, (g) => {
    const gr = g.createRadialGradient(h, h * 1.25, 0, h, h * 1.1, h * 0.85);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(h, T * 0.06);
    g.bezierCurveTo(h + T * 0.36, h * 0.9, h + T * 0.36, T * 0.92, h, T * 0.94);
    g.bezierCurveTo(h - T * 0.36, T * 0.92, h - T * 0.36, h * 0.9, h, T * 0.06); g.fill();
  });
  // 10 snowflake
  tile(10, (g) => {
    g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 7; g.translate(h, h);
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -h * 0.82);
      g.moveTo(0, -h * 0.5); g.lineTo(h * 0.2, -h * 0.68); g.moveTo(0, -h * 0.5); g.lineTo(-h * 0.2, -h * 0.68); g.stroke();
    }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, h * 0.4); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(-h, -h, T, T);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  _atlas = tex;
  return tex;
}

const PARTICLE_VS = /* glsl */`
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
attribute float aRot;
attribute float aShape;
attribute vec3 aVel;
uniform float uScale;
uniform float uMaxSize;
varying vec3 vColor;
varying float vAlpha;
varying float vRot;
varying vec2 vTile;
varying float vFogDepth;
void main(){
  vColor = aColor; vAlpha = aAlpha; vRot = aRot;
  float s = floor(aShape + 0.5);
  vTile = vec2(mod(s, 4.0), floor(s / 4.0));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
  if (s > 7.5 && s < 8.5) {
    // streak: orient along the projected velocity
    vec4 c2 = projectionMatrix * (modelViewMatrix * vec4(position + aVel * 0.05, 1.0));
    vec2 d = c2.xy / max(0.001, c2.w) - gl_Position.xy / max(0.001, gl_Position.w);
    vRot = (dot(d, d) > 1e-10) ? atan(d.y, d.x) : 0.0;
  }
  float ps = aSize * uScale / max(0.05, -mv.z);
  gl_PointSize = (aAlpha <= 0.001) ? 0.0 : min(ps, uMaxSize);
}`;

const PARTICLE_FS = /* glsl */`
uniform sampler2D uMap;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogDensity;
uniform float uAdditive;
varying vec3 vColor;
varying float vAlpha;
varying float vRot;
varying vec2 vTile;
varying float vFogDepth;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
  vec2 uv = vec2((vTile.x + p.x) * 0.25, 1.0 - (vTile.y + p.y) * 0.25);
  float a = texture2D(uMap, uv).a * vAlpha;
  if (a < 0.004) discard;
  float f = 0.0;
  if (uFogDensity > 0.0) f = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  else if (uFogFar > 0.0) f = smoothstep(uFogNear, uFogFar, vFogDepth);
  vec3 col = vColor;
  if (uAdditive > 0.5) { a *= (1.0 - f); }
  else { col = mix(col, uFogColor, f); }
  gl_FragColor = vec4(col, a);
}`;

const _v2 = new THREE.Vector2();
const _fc = new THREE.Color();

function makeFogUpdater(uniforms) {
  return function (renderer, scene, camera) {
    renderer.getDrawingBufferSize(_v2);
    uniforms.uScale.value = _v2.y * 0.5 * camera.projectionMatrix.elements[5];
    uniforms.uMaxSize.value = Math.max(64, _v2.y * 0.6);
    const fog = scene.fog;
    if (fog && fog.isFogExp2) {
      uniforms.uFogDensity.value = fog.density; uniforms.uFogFar.value = 0;
    } else if (fog) {
      uniforms.uFogDensity.value = 0; uniforms.uFogNear.value = fog.near; uniforms.uFogFar.value = fog.far;
    } else { uniforms.uFogDensity.value = 0; uniforms.uFogFar.value = 0; }
    if (fog) { _fc.copy(fog.color).convertLinearToSRGB(); uniforms.uFogColor.value.set(_fc.r, _fc.g, _fc.b); }
  };
}

// Reusable spawn spec (avoids allocations)
function makeSpec() {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 1, size1: 1, r: 1, g: 1, b: 1, r2: -1, g2: 0, b2: 0,
    alpha: 1, shape: 0, drag: 0, grav: 0, rot: 0, rotSpeed: 0, floor: -1e9, fadeIn: 0.06 };
}

class ParticleSystem {
  constructor(capacity, additive) {
    this.cap = capacity;
    this.additive = additive;
    const n = capacity;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.rot = new Float32Array(n);
    this.shape = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.col0 = new Float32Array(n * 3);
    this.col1 = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.rotSpd = new Float32Array(n);
    this.floor = new Float32Array(n);
    this.fadeIn = new Float32Array(n);
    this.cursor = 0;
    this.alive = 0;
    const geo = new THREE.BufferGeometry();
    const mk = (arr, size) => { const a = new THREE.BufferAttribute(arr, size); a.setUsage(THREE.DynamicDrawUsage); return a; };
    geo.setAttribute('position', mk(this.pos, 3));
    geo.setAttribute('aColor', mk(this.col, 3));
    geo.setAttribute('aSize', mk(this.size, 1));
    geo.setAttribute('aAlpha', mk(this.alpha, 1));
    geo.setAttribute('aRot', mk(this.rot, 1));
    geo.setAttribute('aShape', mk(this.shape, 1));
    geo.setAttribute('aVel', mk(this.vel, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.geo = geo;
    const uniforms = {
      uMap: { value: getAtlas() }, uScale: { value: 400 }, uMaxSize: { value: 512 },
      uFogColor: { value: new THREE.Vector3(1, 1, 1) }, uFogNear: { value: 0 }, uFogFar: { value: 0 }, uFogDensity: { value: 0 },
      uAdditive: { value: additive ? 1 : 0 },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      transparent: true, depthWrite: false, depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 12 : 10;
    this.points.onBeforeRender = makeFogUpdater(uniforms);
  }
  emit(p) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.cap;
    const i3 = i * 3;
    this.pos[i3] = p.x; this.pos[i3 + 1] = p.y; this.pos[i3 + 2] = p.z;
    this.vel[i3] = p.vx; this.vel[i3 + 1] = p.vy; this.vel[i3 + 2] = p.vz;
    this.col0[i3] = p.r; this.col0[i3 + 1] = p.g; this.col0[i3 + 2] = p.b;
    if (p.r2 >= 0) { this.col1[i3] = p.r2; this.col1[i3 + 1] = p.g2; this.col1[i3 + 2] = p.b2; }
    else { this.col1[i3] = p.r; this.col1[i3 + 1] = p.g; this.col1[i3 + 2] = p.b; }
    this.col[i3] = p.r; this.col[i3 + 1] = p.g; this.col[i3 + 2] = p.b;
    this.life[i] = p.life; this.maxLife[i] = p.life;
    this.s0[i] = p.size0; this.s1[i] = p.size1; this.a0[i] = p.alpha;
    this.drag[i] = p.drag; this.grav[i] = p.grav; this.rot[i] = p.rot; this.rotSpd[i] = p.rotSpeed;
    this.shape[i] = p.shape; this.floor[i] = p.floor; this.fadeIn[i] = p.fadeIn;
    this.size[i] = p.size0; this.alpha[i] = p.fadeIn > 0 ? 0 : p.alpha;
    this._dirty = true;
  }
  update(dt) {
    const n = this.cap;
    let alive = 0;
    const pos = this.pos, vel = this.vel;
    for (let i = 0; i < n; i++) {
      let l = this.life[i];
      if (l <= 0) { if (this.alpha[i] !== 0) this.alpha[i] = 0; continue; }
      l -= dt;
      this.life[i] = l;
      if (l <= 0) { this.alpha[i] = 0; continue; }
      alive++;
      const i3 = i * 3;
      const d = this.drag[i];
      if (d > 0) { const k = Math.max(0, 1 - d * dt); vel[i3] *= k; vel[i3 + 1] *= k; vel[i3 + 2] *= k; }
      vel[i3 + 1] += this.grav[i] * dt;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      if (pos[i3 + 1] < this.floor[i]) {
        pos[i3 + 1] = this.floor[i];
        if (vel[i3 + 1] < 0) vel[i3 + 1] *= -0.35;
        vel[i3] *= 0.7; vel[i3 + 2] *= 0.7;
        this.rotSpd[i] *= 0.6;
      }
      const t = 1 - l / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const fi = this.fadeIn[i];
      const fin = fi > 0 ? Math.min(1, t / fi) : 1;
      this.alpha[i] = this.a0[i] * fin * (1 - t * t);
      this.rot[i] += this.rotSpd[i] * dt;
      const c0 = this.col0, c1 = this.col1;
      this.col[i3] = c0[i3] + (c1[i3] - c0[i3]) * t;
      this.col[i3 + 1] = c0[i3 + 1] + (c1[i3 + 1] - c0[i3 + 1]) * t;
      this.col[i3 + 2] = c0[i3 + 2] + (c1[i3 + 2] - c0[i3 + 2]) * t;
    }
    const was = this.alive;
    this.alive = alive;
    if (alive === 0 && was === 0 && !this._dirty) return; // nothing to upload
    this._dirty = false;
    const a = this.geo.attributes;
    a.position.needsUpdate = true; a.aColor.needsUpdate = true; a.aSize.needsUpdate = true;
    a.aAlpha.needsUpdate = true; a.aRot.needsUpdate = true; a.aShape.needsUpdate = true; a.aVel.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); this.geo.attributes.aAlpha.needsUpdate = true; this.alive = 0; this._dirty = true; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------------------
// Skid-mark ribbons
// ---------------------------------------------------------------------------
const SKID_VS = /* glsl */`
attribute float aBirth;
attribute float aSide;
uniform float uTime;
uniform float uLife;
varying float vA;
varying float vSide;
varying float vFogDepth;
void main(){
  float age = uTime - aBirth;
  vA = clamp(1.0 - age / uLife, 0.0, 1.0);
  vA *= smoothstep(0.0, 0.08, age);
  vSide = aSide;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const SKID_FS = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogDensity;
varying float vA;
varying float vSide;
varying float vFogDepth;
void main(){
  float e = abs(vSide * 2.0 - 1.0);
  float a = uOpacity * vA * (1.0 - e * e * e * e);
  float f = 0.0;
  if (uFogDensity > 0.0) f = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  else if (uFogFar > 0.0) f = smoothstep(uFogNear, uFogFar, vFogDepth);
  a *= 1.0 - f;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;

class SkidMarks {
  constructor(maxQuads = 900) {
    this.max = maxQuads;
    const nv = maxQuads * 4;
    this.posArr = new Float32Array(nv * 3).fill(0);
    this.birth = new Float32Array(nv).fill(-1e6);
    const side = new Float32Array(nv);
    const idx = new Uint32Array(maxQuads * 6);
    for (let q = 0; q < maxQuads; q++) {
      const v = q * 4;
      side[v] = 0; side[v + 1] = 1; side[v + 2] = 0; side[v + 3] = 1;
      idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], q * 6);
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage);
    this.birthAttr = new THREE.BufferAttribute(this.birth, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aBirth', this.birthAttr);
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.uniforms = {
      uTime: { value: 0 }, uLife: { value: 7 }, uColor: { value: new THREE.Vector3(0.08, 0.08, 0.1) }, uOpacity: { value: 0.5 },
      uFogNear: { value: 0 }, uFogFar: { value: 0 }, uFogDensity: { value: 0 },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: SKID_VS, fragmentShader: SKID_FS,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    const u = this.uniforms;
    this.mesh.onBeforeRender = (r, scene) => {
      const fog = scene.fog;
      u.uFogDensity.value = fog && fog.isFogExp2 ? fog.density : 0;
      u.uFogNear.value = fog && !fog.isFogExp2 ? fog.near : 0;
      u.uFogFar.value = fog && !fog.isFogExp2 ? fog.far : 0;
    };
    this.geo = geo;
    this.cursor = 0;
    this.minQ = Infinity; this.maxQ = -1;
  }
  addQuad(l0, r0, l1, r1, time) {
    const q = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    const v = q * 4, p = this.posArr;
    const set = (k, s) => { p[(v + k) * 3] = s.x; p[(v + k) * 3 + 1] = s.y; p[(v + k) * 3 + 2] = s.z; this.birth[v + k] = time; };
    set(0, l0); set(1, r0); set(2, l1); set(3, r1);
    this.minQ = Math.min(this.minQ, q); this.maxQ = Math.max(this.maxQ, q);
  }
  flush(time) {
    this.uniforms.uTime.value = time;
    if (this.maxQ >= 0) {
      const off = this.minQ * 4;
      const cnt = (this.maxQ - this.minQ + 1) * 4;
      this.posAttr.clearUpdateRanges(); this.posAttr.addUpdateRange(off * 3, cnt * 3); this.posAttr.needsUpdate = true;
      this.birthAttr.clearUpdateRanges(); this.birthAttr.addUpdateRange(off, cnt); this.birthAttr.needsUpdate = true;
      this.minQ = Infinity; this.maxQ = -1;
    }
  }
  clear() {
    this.birth.fill(-1e6);
    this.birthAttr.clearUpdateRanges(); this.birthAttr.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------------------
// Ring flashes & lightning bolts (small mesh pools)
// ---------------------------------------------------------------------------
function makeRingTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 30, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.15)');
  gr.addColorStop(0.82, 'rgba(255,255,255,1)');
  gr.addColorStop(0.9, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeBoltTexture() {
  const W = 64, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const pts = [];
  let x = W / 2;
  for (let y = 0; y <= H; y += 32) { pts.push([x, y]); x = W / 2 + (Math.random() - 0.5) * W * 0.55; }
  const path = () => { g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); };
  g.lineJoin = 'miter'; g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,220,60,0.25)'; g.lineWidth = 28; path(); g.stroke();
  g.strokeStyle = 'rgba(255,170,20,1)'; g.lineWidth = 15; path(); g.stroke();
  g.strokeStyle = 'rgba(255,225,60,1)'; g.lineWidth = 10; path(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 5; path(); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------------------
// Theme data
// ---------------------------------------------------------------------------
const THEMES = {
  sunshine: { dust: [0.62, 0.55, 0.36], dust2: [0.45, 0.6, 0.3], dustAdd: false, skid: [0.06, 0.06, 0.07], skidOpacity: 0.5 },
  canyon: { dust: [0.93, 0.62, 0.36], dust2: [0.82, 0.48, 0.26], dustAdd: false, skid: [0.09, 0.06, 0.05], skidOpacity: 0.5 },
  snow: { dust: [0.97, 0.98, 1.0], dust2: [0.82, 0.9, 1.0], dustAdd: false, skid: [0.12, 0.14, 0.2], skidOpacity: 0.42, snowy: true },
  neon: { dust: [0.2, 0.95, 1.0], dust2: [1.0, 0.25, 0.85], dustAdd: true, skid: [0.02, 0.0, 0.05], skidOpacity: 0.6, smoke: [0.45, 0.32, 0.75], smokeAlpha: 0.2 },
};
THEMES.frost = THEMES.snow;
// level 0 (white-ish), 1 blue #3db8ff, 2 orange #ff9a1f, 3 purple/pink #d14bff
const DRIFT_COLORS = [[0.85, 0.85, 0.9], [0.24, 0.72, 1.0], [1.0, 0.6, 0.12], [0.82, 0.29, 1.0]];

const FALLBACK = {
  exhaust: [new THREE.Vector3(0.28, 0.45, -1.1), new THREE.Vector3(-0.28, 0.45, -1.1)],
  wheels: [new THREE.Vector3(0.68, 0.02, -0.72), new THREE.Vector3(-0.68, 0.02, -0.72)],
  head: new THREE.Vector3(0, 1.45, 0.05),
};
const _hx = new THREE.Vector3();

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _col = new THREE.Color();
const rnd = (a, b) => a + Math.random() * (b - a);
const rs = () => Math.random() * 2 - 1;

function hsl(h, s, l, out) { _col.setHSL(((h % 1) + 1) % 1, s, l); out[0] = _col.r; out[1] = _col.g; out[2] = _col.b; return out; }

export class Effects {
  constructor(scene, camera = null) {
    this.scene = scene;
    this.camera = camera || null;   // also accepted per-frame in update(dt, karts, camera)
    this.time = 0;
    this.quality = 1;          // emission multiplier (setQuality)
    this.autoEvents = true;
    this.kartFx = false;       // colourful kart effects (drift sparks, exhaust flames/puffs, star rainbow, mini-turbo) — off: realistic look    // auto-detect landing / miniTurbo / star start / shrink from kart state
    this.handleShrinkScale = true; // scale kart.model.group while shrinkTimer > 0 (auto-yields if physics already scales it)
    this.useLight = true;          // one pooled PointLight for explosion flashes (kept in scene, intensity 0 when idle)
    this.add = new ParticleSystem(1800, true);
    this.norm = new ParticleSystem(1200, false);
    this.skids = new SkidMarks(900);
    this.root = new THREE.Group();
    this.root.name = 'effects';
    this.root.add(this.skids.mesh, this.norm.points, this.add.points);
    scene.add(this.root);
    this.spec = makeSpec();
    this.kstate = new Map();
    this.theme = THEMES.sunshine;
    this.themeId = 'sunshine';
    // ring pool
    this.ringTex = makeRingTexture();
    this.ringGeo = new THREE.PlaneGeometry(1, 1);
    this.rings = [];
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
        map: this.ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      }));
      m.visible = false; m.renderOrder = 13; m.frustumCulled = false;
      m.userData = { life: 0, max: 1, r0: 1, r1: 5, flat: true, alpha: 1 };
      this.root.add(m); this.rings.push(m);
    }
    // bolt pool
    this.boltTexes = [makeBoltTexture(), makeBoltTexture()];
    this.boltGeo = new THREE.PlaneGeometry(2.2, 16); this.boltGeo.translate(0, 8, 0);
    this.bolts = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(this.boltGeo, new THREE.MeshBasicMaterial({
        map: this.boltTexes[i % 2], transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      }));
      m.visible = false; m.renderOrder = 14; m.frustumCulled = false;
      m.userData = { life: 0, max: 0.5 };
      this.root.add(m); this.bolts.push(m);
    }
    this._tmp3 = [0, 0, 0];
    // explosion flash light (always in the scene so the light count never changes -> no shader recompiles)
    this.light = new THREE.PointLight(0xffa040, 0, 28, 1.6);
    this.light.position.set(0, -1000, 0);
    this.lightLife = 0; this.lightMax = 1; this.lightPeak = 0;
    if (this.useLight) this.root.add(this.light);
  }

  /** total live particles (both pools) */
  get particleCount() { return this.add.alive + this.norm.alive; }

  setTheme(trackId) { this.themeId = trackId; this.theme = THEMES[trackId] || THEMES.sunshine; const t = this.theme; this.skids.uniforms.uColor.value.set(...t.skid); this.skids.uniforms.uOpacity.value = t.skidOpacity; }
  setQuality(q) { this.quality = q === 'baixa' ? 0.45 : q === 'média' || q === 'media' ? 0.7 : (typeof q === 'number' ? q : 1); }

  // -------------------------------------------------------------------------
  _state(kart) {
    let s = this.kstate.get(kart);
    if (!s) {
      s = {
        acc: { spark: 0, flame: 0, puff: 0, dust: 0, star: 0, smoke: 0 },
        skid: [{ has: false, l: new THREE.Vector3(), r: new THREE.Vector3(), c: new THREE.Vector3() }, { has: false, l: new THREE.Vector3(), r: new THREE.Vector3(), c: new THREE.Vector3() }],
        wasGrounded: true, air: 0, prevDrifting: false, prevLevel: 0, prevStar: 0, prevShrink: 0, scale: 1,
        starMats: null, starOn: false, hue: Math.random(),
      };
      this.kstate.set(kart, s);
    }
    return s;
  }

  _pts(kart) {
    const m = kart.model || {};
    const ex = Array.isArray(m.exhaustPoints) && m.exhaustPoints.length ? m.exhaustPoints : FALLBACK.exhaust;
    const wh = Array.isArray(m.driftSparkPoints) && m.driftSparkPoints.length ? m.driftSparkPoints
      : Array.isArray(m.rearWheelGroundPoints) && m.rearWheelGroundPoints.length ? m.rearWheelGroundPoints : FALLBACK.wheels;
    return { ex, wh };
  }

  _toWorld(kart, local, out) {
    const g = kart.model && kart.model.group;
    if (g) return g.localToWorld(out.copy(local));
    // fallback: from position/yaw
    const yaw = kart.yaw || 0, c = Math.cos(yaw), s = Math.sin(yaw);
    const p = kart.position || _d.set(0, 0, 0);
    return out.set(p.x + local.x * c + local.z * s, p.y + local.y, p.z - local.x * s + local.z * c);
  }

  update(dt, karts, camera) {
    if (camera) this.camera = camera;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.1);
    this.time += dt;
    if (this.lightLife > 0) {
      this.lightLife -= dt;
      const t = Math.max(0, this.lightLife / this.lightMax);
      this.light.intensity = this.lightPeak * t * t;
      if (this.lightLife <= 0) { this.light.intensity = 0; this.light.position.y = -1000; }
    }
    if (karts) for (const k of karts) { try { this._updateKart(k, dt); } catch (e) { /* keep running even if a kart is half-built */ if (!this._warned) { this._warned = true; console.warn('[effects] kart update', e); } } }
    this.add.update(dt);
    this.norm.update(dt);
    this.skids.flush(this.time);
    this._updateRings(dt);
    this._updateBolts(dt);
  }

  _updateKart(kart, dt) {
    if (!kart || !kart.position) return;
    const st = this._state(kart);
    const g = kart.model && kart.model.group;
    if (g) g.updateMatrixWorld();
    const { ex, wh } = this._pts(kart);
    const yaw = kart.yaw || 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    const vel = kart.velocity || _c.set(0, 0, 0);
    const vx = vel.x || 0, vy = vel.y || 0, vz = vel.z || 0;
    const speed = Math.abs(kart.speed || 0);
    const grounded = kart.grounded !== false;
    const q = this.quality;
    const P = this.spec;
    const visible = !g || g.visible !== false;

    // ---- shrink scale
    const shrink = kart.shrinkTimer || 0;
    // If something else (physics/model) writes the group scale, yield to it.
    if (g && st._scaled && Math.abs(g.scale.x - st.lastSet) > 1e-4) st.extScale = true;
    if (this.handleShrinkScale && g && !st.extScale) {
      const target = shrink > 0 ? 0.55 : 1;
      st.scale += (target - st.scale) * Math.min(1, dt * 8);
      if (Math.abs(st.scale - target) < 0.002) st.scale = target;
      if (st.scale !== 1 || st._scaled) { g.scale.setScalar(st.scale); st._scaled = st.scale !== 1; st.lastSet = st.scale; if (st._scaled) g.updateMatrixWorld(); }
    } else if (g) st.scale = g.scale.x || 1;
    if (this.autoEvents && shrink > 0 && st.prevShrink <= 0) this.burst('shrink', kart.position);
    if (this.autoEvents && shrink <= 0 && st.prevShrink > 0) this.burst('shrink', kart.position, { grow: true });
    st.prevShrink = shrink;
    const sc = st.scale;
    if (!visible) return;

    // ---- drift sparks + skid marks
    const drifting = !!kart.drifting && grounded;
    const level = kart.driftLevel | 0;
    for (let w = 0; w < wh.length && w < 2; w++) {
      const wp = this._toWorld(kart, wh[w], _a);
      const sk = st.skid[w];
      const onRoad = kart.surface !== 'offroad';
      if (drifting && onRoad && speed > 4) {
        const hw = 0.19 * sc;
        const y = wp.y + 0.03;
        _b.set(wp.x + rx * hw, y, wp.z + rz * hw);
        _d.set(wp.x - rx * hw, y, wp.z - rz * hw);
        if (!sk.has) { sk.has = true; sk.l.copy(_b); sk.r.copy(_d); sk.c.copy(wp); }
        else if (sk.c.distanceToSquared(wp) > 0.36) {
          if (sk.c.distanceToSquared(wp) < 16) this.skids.addQuad(sk.l, sk.r, _b, _d, this.time);
          sk.l.copy(_b); sk.r.copy(_d); sk.c.copy(wp);
        }
      } else sk.has = false;

      if (drifting && speed > 3) {
        const col = DRIFT_COLORS[Math.min(3, level)];
        if (level > 0 && this.kartFx) {
          // halo at wheel
          P.x = wp.x; P.y = wp.y + 0.15; P.z = wp.z;
          P.vx = vx; P.vy = vy; P.vz = vz;
          P.life = 0.07; P.size0 = (1.5 + level * 0.35 + Math.random() * 0.3) * sc; P.size1 = P.size0 * 0.85;
          P.r = col[0]; P.g = col[1]; P.b = col[2]; P.r2 = -1; P.alpha = 0.85; P.shape = SHAPE.GLOW; P.drag = 0; P.grav = 0; P.rot = 0; P.rotSpeed = 0; P.floor = -1e9; P.fadeIn = 0;
          this.add.emit(P);
          P.size0 = (0.55 + level * 0.08) * sc; P.size1 = 0.5 * sc; P.r = 0.5 + col[0] * 0.5; P.g = 0.5 + col[1] * 0.5; P.b = 0.5 + col[2] * 0.5; P.alpha = 1; P.shape = SHAPE.CORE;
          this.add.emit(P);
          st.acc.spark += dt * (40 + level * 30) * q;
          while (st.acc.spark >= 1) {
            st.acc.spark -= 1;
            const side = -(kart.driftDir || 1);
            const out = rnd(1, 4) * side;
            const back = rnd(2, 6);
            P.x = wp.x + rs() * 0.1; P.y = wp.y + 0.08; P.z = wp.z + rs() * 0.1;
            P.vx = vx * 0.85 - fx * back + rx * out + rs() * 1.2;
            P.vy = rnd(2, 5.5);
            P.vz = vz * 0.85 - fz * back + rz * out + rs() * 1.2;
            const hot = Math.random() < 0.35;
            P.r = hot ? 1 : col[0]; P.g = hot ? 1 : col[1]; P.b = hot ? 1 : col[2];
            P.r2 = col[0]; P.g2 = col[1]; P.b2 = col[2];
            P.alpha = 1; P.rot = Math.random() * 6; P.drag = 0.5; P.grav = -20; P.floor = wp.y + 0.02; P.fadeIn = 0;
            const kind = Math.random();
            if (kind < 0.45) {
              // little streak flying out (velocity-aligned): relative motion matters, so exaggerate the outward kick
              P.vx += rx * out * 0.8 - fx * 2; P.vz += rz * out * 0.8 - fz * 2; P.vy += 1.5;
              P.life = rnd(0.18, 0.32); P.size0 = rnd(0.7, 1.0) * (0.85 + level * 0.12) * sc; P.size1 = 0.25 * sc;
              P.shape = SHAPE.STREAK; P.rotSpeed = 0;
            } else {
              P.life = rnd(0.25, 0.5); P.size0 = rnd(0.26, 0.42) * (0.85 + level * 0.15) * sc; P.size1 = 0.03;
              P.shape = kind < 0.7 ? SHAPE.SPARKLE : SHAPE.CORE; P.rotSpeed = rs() * 8;
            }
            this.add.emit(P);
          }
        } else {
          st.acc.spark = 0;
        }
        // tyre smoke (light)
        if (kart.surface !== 'offroad') {
          st.acc.smoke += dt * 9 * q;
          while (st.acc.smoke >= 1) {
            st.acc.smoke -= 1;
            P.x = wp.x; P.y = wp.y + 0.2; P.z = wp.z;
            P.vx = vx * 0.25 + rs(); P.vy = rnd(0.5, 1.4); P.vz = vz * 0.25 + rs();
            P.life = rnd(0.5, 0.8); P.size0 = 0.4 * sc; P.size1 = 1.6 * sc;
            const sm = this.theme.smoke;
            if (sm) { P.r = sm[0]; P.g = sm[1]; P.b = sm[2]; } else { P.r = 0.88; P.g = 0.88; P.b = 0.9; }
            P.r2 = -1; P.alpha = this.theme.smokeAlpha || 0.27; P.shape = SHAPE.SMOKE;
            P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 2; P.grav = 0.4; P.floor = -1e9; P.fadeIn = 0.1;
            this.norm.emit(P);
          }
        }
      }

      // ---- offroad dust
      if (kart.surface === 'offroad' && grounded && speed > 5) {
        const th = this.theme;
        st.acc.dust += dt * (10 + speed * 0.9) * q * 0.5;
        while (st.acc.dust >= 1) {
          st.acc.dust -= 1;
          const c = Math.random() < 0.6 ? th.dust : th.dust2;
          P.x = wp.x + rs() * 0.2; P.y = wp.y + 0.15; P.z = wp.z + rs() * 0.2;
          if (th.dustAdd) {
            P.vx = vx * 0.4 + rs() * 1.5; P.vy = rnd(1.5, 4); P.vz = vz * 0.4 + rs() * 1.5;
            P.life = rnd(0.3, 0.6); P.size0 = rnd(0.35, 0.6); P.size1 = 0.03;
            P.r = c[0]; P.g = c[1]; P.b = c[2]; P.r2 = -1; P.alpha = 0.9; P.shape = Math.random() < 0.5 ? SHAPE.CORE : SHAPE.SPARKLE;
            P.rot = Math.random() * 6; P.rotSpeed = rs() * 4; P.drag = 1; P.grav = -8; P.floor = wp.y; P.fadeIn = 0;
            this.add.emit(P);
          } else {
            P.vx = vx * 0.35 - fx * 1.5 + rs() * 1.6; P.vy = rnd(1, 2.6); P.vz = vz * 0.35 - fz * 1.5 + rs() * 1.6;
            P.life = rnd(0.55, 0.95); P.size0 = rnd(0.35, 0.6) * sc; P.size1 = rnd(1.4, 2.2) * sc;
            P.r = c[0]; P.g = c[1]; P.b = c[2]; P.r2 = -1; P.alpha = th.snowy ? 0.75 : 0.6; P.shape = SHAPE.SMOKE;
            P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 2.2; P.grav = -1.2; P.floor = wp.y + 0.1; P.fadeIn = 0.08;
            this.norm.emit(P);
            if (th.snowy && Math.random() < 0.3) {
              P.size0 = 0.18; P.size1 = 0.02; P.alpha = 0.9; P.shape = SHAPE.SPARKLE; P.r = 0.8; P.g = 0.9; P.b = 1; P.life = 0.5; P.grav = -4; P.fadeIn = 0;
              this.add.emit(P);
            }
          }
        }
      }
    }

    // ---- exhausts: boost flames / idle puffs
    const boosting = (kart.boostTimer || 0) > 0;
    for (let e = 0; e < ex.length && e < 3 && this.kartFx; e++) {
      const ep = this._toWorld(kart, ex[e], _a);
      if (boosting) {
        // heat glow
        P.x = ep.x - fx * 0.15 * sc; P.y = ep.y; P.z = ep.z - fz * 0.15 * sc;
        P.vx = vx; P.vy = vy; P.vz = vz; P.life = 0.06; P.size0 = 2.4 * sc; P.size1 = 2.2 * sc;
        P.r = 1; P.g = 0.45; P.b = 0.12; P.r2 = -1; P.alpha = 0.6; P.shape = SHAPE.GLOW; P.rot = 0; P.rotSpeed = 0; P.drag = 0; P.grav = 0; P.floor = -1e9; P.fadeIn = 0;
        this.add.emit(P);
        // blue-hot nozzle tip
        P.size0 = 0.55 * sc; P.size1 = 0.5 * sc; P.r = 0.35; P.g = 0.6; P.b = 1; P.alpha = 1; P.shape = SHAPE.CORE;
        this.add.emit(P);
        P.size0 = 0.28 * sc; P.size1 = 0.26 * sc; P.r = 0.9; P.g = 0.95; P.b = 1;
        this.add.emit(P);
        st.acc.flame += dt * 110 * q;
        while (st.acc.flame >= 1) {
          st.acc.flame -= 1;
          const back = rnd(6, 11);
          P.x = ep.x + rs() * 0.05 - fx * 0.15 * sc; P.y = ep.y + rs() * 0.05; P.z = ep.z + rs() * 0.05 - fz * 0.15 * sc;
          P.vx = vx - fx * back + rs() * 0.8; P.vy = vy + rnd(0, 1.2); P.vz = vz - fz * back + rs() * 0.8;
          P.life = rnd(0.1, 0.19); P.size0 = rnd(0.8, 1.1) * sc; P.size1 = 0.2 * sc;
          // yellow-white core -> orange -> red tail
          P.r = 1; P.g = 0.9; P.b = 0.45; P.r2 = 1; P.g2 = 0.25; P.b2 = 0.04; P.alpha = 0.95;
          P.shape = Math.random() < 0.5 ? SHAPE.FLAME : SHAPE.CORE; P.rot = Math.random() * 6; P.rotSpeed = 0; P.drag = 3; P.grav = 2; P.fadeIn = 0;
          this.add.emit(P);
        }
      } else if (speed < 40) {
        st.acc.puff += dt * (speed < 10 ? 5 : 2.5) * q;
        while (st.acc.puff >= 1) {
          st.acc.puff -= 1;
          P.x = ep.x; P.y = ep.y; P.z = ep.z;
          P.vx = vx * 0.3 - fx * 1.2 + rs() * 0.3; P.vy = rnd(0.5, 1.1); P.vz = vz * 0.3 - fz * 1.2 + rs() * 0.3;
          P.life = rnd(0.6, 0.9); P.size0 = 0.22 * sc; P.size1 = 0.95 * sc;
          P.r = 0.72; P.g = 0.72; P.b = 0.76; P.r2 = -1; P.alpha = 0.28; P.shape = SHAPE.SMOKE;
          P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 1.5; P.grav = 0.5; P.floor = -1e9; P.fadeIn = 0.15;
          this.norm.emit(P);
        }
      }
    }

    // ---- star: rainbow sparkles + hue cycling
    const star = kart.starTimer || 0;
    const tmp = this._tmp3;
    if (star > 0 && this.kartFx) {
      st.hue = (st.hue + dt * 1.6) % 1;
      const hp = this._headPos(kart, _b);
      const cx = kart.position.x, cz = kart.position.z, cy = kart.position.y;
      // aura
      for (let k = 0; k < 2; k++) {
        hsl(st.hue + k * 0.5, 1, 0.6, tmp);
        P.x = cx + fx * (k ? -0.6 : 0.4); P.y = cy + 0.8 * sc; P.z = cz + fz * (k ? -0.6 : 0.4);
        P.vx = vx; P.vy = vy; P.vz = vz; P.life = 0.07; P.size0 = 3.4 * sc; P.size1 = 3.2 * sc;
        P.r = tmp[0]; P.g = tmp[1]; P.b = tmp[2]; P.r2 = -1; P.alpha = 0.2; P.shape = SHAPE.GLOW; P.rot = 0; P.rotSpeed = 0; P.drag = 0; P.grav = 0; P.floor = -1e9; P.fadeIn = 0;
        this.add.emit(P);
      }
      st.acc.star += dt * 45 * q;
      while (st.acc.star >= 1) {
        st.acc.star -= 1;
        const a = Math.random() * Math.PI * 2, r = rnd(0.7, 1.5) * sc;
        hsl(st.hue + Math.random() * 0.6, 1, 0.62, tmp);
        P.x = cx + Math.cos(a) * r; P.y = cy + rnd(0.2, 1.9) * sc; P.z = cz + Math.sin(a) * r;
        P.vx = vx * 0.8 + rs() * 0.6; P.vy = rnd(0.4, 1.6); P.vz = vz * 0.8 + rs() * 0.6;
        P.life = rnd(0.35, 0.65); P.size0 = rnd(0.55, 0.9) * sc; P.size1 = 0.03;
        P.r = tmp[0]; P.g = tmp[1]; P.b = tmp[2]; P.r2 = 1; P.g2 = 1; P.b2 = 1; P.alpha = 1;
        P.shape = Math.random() < 0.7 ? SHAPE.SPARKLE : SHAPE.CORE; P.rot = Math.random() * 6; P.rotSpeed = rs() * 3; P.drag = 1; P.grav = 0; P.fadeIn = 0.1;
        this.add.emit(P);
      }
      if (Math.random() < dt * 14 * q) { // twinkles stuck near the head/kart, like the reference
        hsl(st.hue + 0.3, 1, 0.75, tmp);
        P.x = hp.x + rs() * 0.9 * sc; P.y = hp.y + rs() * 0.6 * sc; P.z = hp.z + rs() * 0.9 * sc;
        P.vx = vx; P.vy = vy; P.vz = vz; P.life = 0.35; P.size0 = 1.3 * sc; P.size1 = 0.05;
        P.r = 1; P.g = 1; P.b = 1; P.r2 = tmp[0]; P.g2 = tmp[1]; P.b2 = tmp[2]; P.alpha = 1; P.shape = SHAPE.SPARKLE;
        P.rot = Math.random(); P.rotSpeed = 1; P.drag = 0; P.grav = 0; P.fadeIn = 0.2;
        this.add.emit(P);
      }
      this._starTint(kart, st, true, star);
      if (this.autoEvents && st.prevStar <= 0) this.burst('sparkle', _hx.set(cx, cy + 1, cz), { count: 24, rainbow: true });
    } else if (st.starOn) {
      this._starTint(kart, st, false, 0);
    }
    st.prevStar = star;
    const spin = kart.spinTimer || 0;
    if (this.autoEvents && this.kartFx && spin > 0 && !(st.prevSpin > 0)) this.burst('spin', kart.position, { velocity: vel });
    st.prevSpin = spin;

    // ---- auto events: landing / mini-turbo
    if (!grounded) st.air += dt;
    if (this.autoEvents && grounded && !st.wasGrounded && st.air > 0.3) {
      this.burst('landing', kart.position, { intensity: Math.min(1.5, st.air) });
    }
    if (grounded) st.air = 0;
    st.wasGrounded = grounded;
    const isDrift = !!kart.drifting;
    if (this.autoEvents && this.kartFx && st.prevDrifting && !isDrift && st.prevLevel > 0) {
      const ep = this._toWorld(kart, _d.set(0, 0.5, -1.1), _a);
      this.burst('miniTurbo', ep, { level: st.prevLevel, velocity: vel });
    }
    st.prevDrifting = isDrift;
    st.prevLevel = isDrift ? level : 0;
  }

  _headPos(kart, out) {
    const m = kart.model || {};
    if (m.headAnchor && m.headAnchor.getWorldPosition) return m.headAnchor.getWorldPosition(out);
    if (m.headPoint && m.headPoint.isVector3) return this._toWorld(kart, m.headPoint, out);
    return this._toWorld(kart, FALLBACK.head, out);
  }

  // Rainbow shimmer while star is active. Prefer the model's own setStarMode(bool) (CHAR);
  // otherwise fall back to per-kart material clones (originals restored after).
  _starTint(kart, st, on, timer) {
    const m = kart.model;
    if (m && typeof m.setStarMode === 'function') {
      if (on !== st.starOn) { st.starOn = on; try { m.setStarMode(on); } catch (e) { /* ignore */ } }
      return;
    }
    const g = m && m.group;
    if (!g) return;
    if (on) {
      if (!st.starOn) {
        st.starOn = true;
        st.starMats = [];
        g.traverse((o) => {
          if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
          const m = o.material;
          if (!m.emissive || m.transparent && m.opacity < 0.5) return;
          const c = m.clone();
          c.emissiveIntensity = 1;
          st.starMats.push({ mesh: o, orig: m, clone: c, base: m.emissive.clone(), col: m.color ? m.color.clone() : null, tex: !!m.map });
          o.material = c;
        });
      }
      const flick = timer < 1.5 ? (Math.sin(this.time * 30) > 0 ? 1 : 0.2) : 1;
      for (let i = 0; i < st.starMats.length; i++) {
        const e = st.starMats[i];
        _col.setHSL((st.hue + i * 0.09) % 1, 1, 0.5);
        if (e.col && !e.tex) e.clone.color.copy(e.col).lerp(_col, 0.8 * flick);
        e.clone.emissive.copy(_col).multiplyScalar((e.tex ? 0.18 : 0.3) * flick).add(e.base);
      }
    } else {
      if (m && typeof m.setStarMode === 'function') return;
      if (st.starMats) for (const e of st.starMats) { if (e.mesh.material === e.clone) e.mesh.material = e.orig; e.clone.dispose(); }
      st.starMats = null; st.starOn = false;
    }
  }

  // -------------------------------------------------------------------------
  _ring(pos, { color = 0xffffff, r0 = 0.5, r1 = 6, life = 0.5, flat = true, alpha = 1, y = 0 } = {}) {
    let best = this.rings[0];
    for (const r of this.rings) { if (!r.visible) { best = r; break; } if (r.userData.life < best.userData.life) best = r; }
    const u = best.userData;
    u.life = life; u.max = life; u.r0 = r0; u.r1 = r1; u.flat = flat; u.alpha = alpha;
    best.material.color.set(color);
    best.material.depthTest = flat;
    best.position.set(pos.x, pos.y + y, pos.z);
    best.visible = true;
    best.scale.setScalar(r0 * 2);
    if (flat) best.rotation.set(-Math.PI / 2, 0, 0);
    return best;
  }
  _updateRings(dt) {
    for (const r of this.rings) {
      if (!r.visible) continue;
      const u = r.userData;
      u.life -= dt;
      if (u.life <= 0) { r.visible = false; continue; }
      const t = 1 - u.life / u.max;
      const e = 1 - Math.pow(1 - t, 3);
      r.scale.setScalar((u.r0 + (u.r1 - u.r0) * e) * 2);
      r.material.opacity = u.alpha * (1 - t);
      if (!u.flat && this.camera) r.quaternion.copy(this.camera.quaternion);
    }
  }
  _bolt(pos) {
    let best = this.bolts[0];
    for (const b of this.bolts) { if (!b.visible) { best = b; break; } if (b.userData.life < best.userData.life) best = b; }
    best.userData.life = best.userData.max = 0.55;
    best.position.copy(pos);
    best.material.map = this.boltTexes[(Math.random() * 2) | 0];
    best.visible = true;
    return best;
  }
  _updateBolts(dt) {
    const cp = this.camera ? this.camera.position : _hx.set(0, 0, 0);
    for (const b of this.bolts) {
      if (!b.visible) continue;
      const u = b.userData;
      u.life -= dt;
      if (u.life <= 0) { b.visible = false; continue; }
      b.rotation.set(0, Math.atan2(cp.x - b.position.x, cp.z - b.position.z), 0);
      const t = 1 - u.life / u.max;
      b.material.opacity = (t < 0.6 ? (Math.random() < 0.8 ? 1 : 0.3) : (1 - t) / 0.4);
      b.scale.set(1 + Math.random() * 0.2, 1, 1);
    }
  }

  // -------------------------------------------------------------------------
  // Generic continuous emitters for items (missile trails etc.)
  trail(kind, pos, vel) {
    const P = this.spec, q = this.quality;
    const vx = vel ? vel.x : 0, vy = vel ? vel.y : 0, vz = vel ? vel.z : 0;
    if (kind === 'missile') {
      P.x = pos.x; P.y = pos.y; P.z = pos.z; P.vx = rs() * 0.5; P.vy = rs() * 0.5; P.vz = rs() * 0.5;
      P.life = 0.16; P.size0 = 0.7; P.size1 = 0.15; P.r = 1; P.g = 0.9; P.b = 0.5; P.r2 = 1; P.g2 = 0.25; P.b2 = 0.05;
      P.alpha = 1; P.shape = SHAPE.CORE; P.rot = 0; P.rotSpeed = 0; P.drag = 2; P.grav = 0; P.floor = -1e9; P.fadeIn = 0;
      this.add.emit(P);
      if (Math.random() < 0.5 * q) {
        P.vx = vx * 0.1 + rs() * 0.4; P.vy = rnd(0.3, 0.9); P.vz = vz * 0.1 + rs() * 0.4;
        P.life = rnd(0.6, 1.0); P.size0 = 0.5; P.size1 = 1.8; P.r = 0.85; P.g = 0.85; P.b = 0.88; P.r2 = -1;
        P.alpha = 0.45; P.shape = SHAPE.SMOKE; P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 1.5; P.grav = 0.3; P.fadeIn = 0.1;
        this.norm.emit(P);
      }
    } else if (kind === 'bouncer') {
      if (Math.random() < 0.6 * q) {
        P.x = pos.x + rs() * 0.2; P.y = pos.y + rs() * 0.2; P.z = pos.z + rs() * 0.2;
        P.vx = rs() * 0.5; P.vy = rnd(0.2, 1); P.vz = rs() * 0.5;
        P.life = rnd(0.25, 0.45); P.size0 = 0.35; P.size1 = 0.02; P.r = 0.55; P.g = 1; P.b = 0.4; P.r2 = 1; P.g2 = 1; P.b2 = 0.6;
        P.alpha = 0.9; P.shape = SHAPE.SPARKLE; P.rot = Math.random() * 6; P.rotSpeed = rs() * 4; P.drag = 1; P.grav = 0; P.floor = -1e9; P.fadeIn = 0;
        this.add.emit(P);
      }
    } else if (kind === 'glow') {
      // single-frame glow (opts via vel.color not supported: cyan)
      P.x = pos.x; P.y = pos.y; P.z = pos.z; P.vx = vx; P.vy = vy; P.vz = vz;
      P.life = 0.06; P.size0 = 1.2; P.size1 = 1.2; P.r = 0.4; P.g = 0.85; P.b = 1; P.r2 = -1;
      P.alpha = 0.6; P.shape = SHAPE.GLOW; P.rot = 0; P.rotSpeed = 0; P.drag = 0; P.grav = 0; P.floor = -1e9; P.fadeIn = 0;
      this.add.emit(P);
    }
  }

  // -------------------------------------------------------------------------
  // Bursts (ARCH): 'itemBox','hit','explosion','confetti','dust','snow','sparkle','spin'
  // extras: 'landing','miniTurbo','lightning','shieldPop','shrink','spark','boostPad'
  // opts: {velocity, groundY, scale, count, color, rainbow, level, intensity, spread}
  burst(type, position, opts = {}) {
    if (!position) return;
    const P = this.spec;
    const px = position.x, py = position.y, pz = position.z;
    const q = Math.max(0.5, this.quality);
    const tmp = this._tmp3;
    const base = () => { P.rot = 0; P.rotSpeed = 0; P.drag = 0; P.grav = 0; P.floor = -1e9; P.fadeIn = 0; P.r2 = -1; };
    const ivx = opts.velocity ? opts.velocity.x : 0, ivy = opts.velocity ? opts.velocity.y : 0, ivz = opts.velocity ? opts.velocity.z : 0;
    const flash = (size, r, g, b, life = 0.18, alpha = 1, y = 0) => {
      base(); P.x = px; P.y = py + y; P.z = pz; P.vx = ivx; P.vy = ivy; P.vz = ivz;
      P.life = life; P.size0 = size * 0.6; P.size1 = size; P.r = r; P.g = g; P.b = b; P.alpha = alpha; P.shape = SHAPE.GLOW;
      this.add.emit(P);
    };
    switch (type) {
      case 'itemBox': {
        const ground = opts.groundY !== undefined ? opts.groundY : py - 1;
        flash(5, 1, 1, 1, 0.22, 0.9);
        this._ring(position, { color: 0xbfe8ff, r0: 0.4, r1: 3.2, life: 0.35, flat: false, alpha: 0.9 });
        const n = Math.round(22 * q);
        for (let i = 0; i < n; i++) {
          base();
          hsl(i / n + Math.random() * 0.1, 0.95, 0.65, tmp);
          const a = Math.random() * Math.PI * 2, s = rnd(3, 8);
          P.x = px + rs() * 0.5; P.y = py + rs() * 0.5; P.z = pz + rs() * 0.5;
          P.vx = Math.cos(a) * s + ivx * 0.6; P.vy = rnd(2.5, 8); P.vz = Math.sin(a) * s + ivz * 0.6;
          P.life = rnd(0.7, 1.2); P.size0 = rnd(0.35, 0.6); P.size1 = 0.15;
          P.r = tmp[0]; P.g = tmp[1]; P.b = tmp[2]; P.alpha = 0.95; P.shape = SHAPE.SHARD;
          P.rot = Math.random() * 6; P.rotSpeed = rs() * 14; P.drag = 0.8; P.grav = -18; P.floor = ground + 0.05;
          this.add.emit(P);
        }
        for (let i = 0; i < Math.round(14 * q); i++) {
          base();
          P.x = px + rs() * 0.8; P.y = py + rs() * 0.8; P.z = pz + rs() * 0.8;
          P.vx = rs() * 3 + ivx * 0.7; P.vy = rnd(0.5, 3); P.vz = rs() * 3 + ivz * 0.7;
          P.life = rnd(0.4, 0.8); P.size0 = rnd(0.4, 0.8); P.size1 = 0.02; P.r = 1; P.g = 0.95; P.b = 0.75;
          P.alpha = 1; P.shape = SHAPE.SPARKLE; P.rot = Math.random() * 6; P.rotSpeed = rs() * 3; P.drag = 2;
          this.add.emit(P);
        }
        break;
      }
      case 'hit': {
        flash(3.2, 1, 0.95, 0.7, 0.2, 0.9, 0.8);
        const n = 7;
        for (let i = 0; i < n; i++) {
          base();
          const a = (i / n) * Math.PI * 2;
          P.x = px; P.y = py + 1.3; P.z = pz;
          P.vx = Math.cos(a) * 3.2 + ivx * 0.5; P.vy = rnd(3, 5); P.vz = Math.sin(a) * 3.2 + ivz * 0.5;
          P.life = rnd(0.8, 1.0); P.size0 = 0.65; P.size1 = 0.3; P.r = 1; P.g = 0.88; P.b = 0.2; P.r2 = 1; P.g2 = 0.55; P.b2 = 0.1;
          P.alpha = 1; P.shape = SHAPE.STAR; P.rot = Math.random() * 6; P.rotSpeed = rs() * 6; P.drag = 1.2; P.grav = -7;
          this.add.emit(P);
        }
        for (let i = 0; i < Math.round(10 * q); i++) {
          base();
          P.x = px + rs() * 0.6; P.y = py + 0.5 + Math.random() * 0.6; P.z = pz + rs() * 0.6;
          P.vx = rs() * 2.5 + ivx * 0.3; P.vy = rnd(0.8, 2.5); P.vz = rs() * 2.5 + ivz * 0.3;
          P.life = rnd(0.7, 1.1); P.size0 = 0.8; P.size1 = 2.4; P.r = 0.82; P.g = 0.82; P.b = 0.85;
          P.alpha = 0.55; P.shape = SHAPE.SMOKE; P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 2.5; P.fadeIn = 0.08;
          this.norm.emit(P);
        }
        for (let i = 0; i < Math.round(12 * q); i++) {
          base();
          P.x = px; P.y = py + 0.7; P.z = pz;
          P.vx = rs() * 7; P.vy = rnd(2, 7); P.vz = rs() * 7;
          P.life = rnd(0.25, 0.45); P.size0 = 0.22; P.size1 = 0.02; P.r = 1; P.g = 1; P.b = 0.8; P.r2 = 1; P.g2 = 0.6; P.b2 = 0.1;
          P.alpha = 1; P.shape = SHAPE.CORE; P.grav = -18; P.drag = 1; P.floor = py;
          this.add.emit(P);
        }
        break;
      }
      case 'explosion': {
        const s = opts.scale || 1;
        if (this.useLight) {
          this.light.position.set(px, py + 2.5, pz); this.light.distance = 30 * s;
          this.lightPeak = 40 * s; this.lightLife = this.lightMax = 0.5; this.light.intensity = this.lightPeak;
        }
        // short bright flash (additive, small so it doesn't white-out the screen)
        flash(6 * s, 1, 0.8, 0.45, 0.16, 0.8, 1);
        this._ring(position, { color: 0xffa040, r0: 0.5, r1: 8 * s, life: 0.5, flat: true, alpha: 0.8, y: 0.15 });
        // smoke first (drawn underneath the fire), it takes over as the fireball fades
        for (let i = 0; i < Math.round(18 * q); i++) {
          base();
          P.x = px + rs() * 1.6 * s; P.y = py + 1 + Math.random() * 1.5 * s; P.z = pz + rs() * 1.6 * s;
          P.vx = rs() * 2.5 * s + ivx * 0.2; P.vy = rnd(1.5, 3.5) * s; P.vz = rs() * 2.5 * s + ivz * 0.2;
          P.life = rnd(1.4, 2.1); P.size0 = 3 * s; P.size1 = rnd(5.5, 7) * s;
          P.r = 0.3; P.g = 0.26; P.b = 0.26; P.r2 = 0.6; P.g2 = 0.58; P.b2 = 0.6;
          P.alpha = 0.65; P.shape = SHAPE.SMOKE; P.rot = Math.random() * 6; P.rotSpeed = rs() * 0.6; P.drag = 2.2; P.grav = 0.8; P.fadeIn = 0.22;
          this.norm.emit(P);
        }
        // fireball dome: opaque-ish orange puffs (normal blending) on a hemisphere, yellow -> orange
        for (let i = 0; i < Math.round(30 * q); i++) {
          base();
          _a.set(rs(), Math.random() * 0.9 + 0.12, rs()).normalize();
          const r = rnd(0.4, 2.4) * s;
          P.x = px + _a.x * r; P.y = py + 0.2 + _a.y * r * 1.1; P.z = pz + _a.z * r;
          const sp = rnd(3, 6.5) * s;
          P.vx = _a.x * sp + ivx * 0.3; P.vy = _a.y * sp * 0.9; P.vz = _a.z * sp + ivz * 0.3;
          P.life = rnd(0.6, 0.95); P.size0 = rnd(2.6, 3.6) * s; P.size1 = rnd(4.5, 6) * s;
          const hot = Math.random() < 0.4;
          P.r = 1; P.g = hot ? 0.93 : 0.78; P.b = hot ? 0.6 : 0.3; P.r2 = 1; P.g2 = 0.42; P.b2 = 0.1;
          P.alpha = 1; P.shape = SHAPE.SMOKE; P.rot = Math.random() * 6; P.rotSpeed = rs() * 1.5; P.drag = 3.5; P.grav = 2; P.fadeIn = 0.02;
          this.norm.emit(P);
        }
        // hot additive cores inside the dome
        for (let i = 0; i < Math.round(10 * q); i++) {
          base();
          _a.set(rs(), Math.random() * 0.8 + 0.2, rs()).normalize().multiplyScalar(rnd(1, 4) * s);
          P.x = px; P.y = py + 1; P.z = pz; P.vx = _a.x; P.vy = _a.y; P.vz = _a.z;
          P.life = rnd(0.25, 0.4); P.size0 = rnd(2, 3) * s; P.size1 = 0.8 * s;
          P.r = 1; P.g = 0.75; P.b = 0.35; P.r2 = 0.8; P.g2 = 0.25; P.b2 = 0.02;
          P.alpha = 0.55; P.shape = SHAPE.CORE; P.drag = 3;
          this.add.emit(P);
        }
        // embers / debris sparks
        for (let i = 0; i < Math.round(26 * q); i++) {
          base();
          _a.set(rs(), Math.random() + 0.3, rs()).normalize().multiplyScalar(rnd(8, 15) * s);
          P.x = px; P.y = py + 0.8; P.z = pz; P.vx = _a.x; P.vy = _a.y; P.vz = _a.z;
          P.life = rnd(0.5, 0.9); P.size0 = 0.45; P.size1 = 0.1; P.r = 1; P.g = 0.95; P.b = 0.6; P.r2 = 1; P.g2 = 0.4; P.b2 = 0.1;
          P.alpha = 1; P.shape = SHAPE.STREAK; P.drag = 1.2; P.grav = -16; P.floor = py + 0.05;
          this.add.emit(P);
        }
        break;
      }
      case 'confetti': {
        const n = Math.round((opts.count || 90) * q);
        for (let i = 0; i < n; i++) {
          base();
          hsl(Math.random(), 0.9, 0.58, tmp);
          const a = Math.random() * Math.PI * 2, sp = rnd(1, 5);
          P.x = px + rs() * 1.5; P.y = py + Math.random(); P.z = pz + rs() * 1.5;
          P.vx = Math.cos(a) * sp; P.vy = rnd(7, 14); P.vz = Math.sin(a) * sp;
          P.life = rnd(2.4, 3.6); P.size0 = rnd(0.28, 0.42); P.size1 = P.size0;
          P.r = tmp[0]; P.g = tmp[1]; P.b = tmp[2]; P.alpha = 1; P.shape = SHAPE.RECT;
          P.rot = Math.random() * 6; P.rotSpeed = rs() * 12; P.drag = 1.8; P.grav = -7; P.floor = py; P.fadeIn = 0;
          this.norm.emit(P);
        }
        break;
      }
      case 'sparkle': {
        const n = Math.round((opts.count || 16) * q);
        const col = opts.color !== undefined ? new THREE.Color(opts.color) : null;
        for (let i = 0; i < n; i++) {
          base();
          if (opts.rainbow) hsl(Math.random(), 1, 0.65, tmp);
          else if (col) { tmp[0] = col.r; tmp[1] = col.g; tmp[2] = col.b; }
          else { tmp[0] = 1; tmp[1] = rnd(0.82, 1); tmp[2] = rnd(0.4, 0.9); }
          const sp = opts.spread || 1.2;
          P.x = px + rs() * sp; P.y = py + rs() * sp; P.z = pz + rs() * sp;
          P.vx = rs() * 2 + ivx; P.vy = rnd(0, 2.5); P.vz = rs() * 2 + ivz;
          P.life = rnd(0.5, 0.9); P.size0 = rnd(0.5, 0.9); P.size1 = 0.02;
          P.r = tmp[0]; P.g = tmp[1]; P.b = tmp[2]; P.r2 = 1; P.g2 = 1; P.b2 = 1; P.alpha = 1;
          P.shape = SHAPE.SPARKLE; P.rot = Math.random() * 6; P.rotSpeed = rs() * 2; P.drag = 2; P.fadeIn = 0.15;
          this.add.emit(P);
        }
        break;
      }
      case 'landing': {
        const k = opts.intensity || 1;
        const th = this.theme;
        const n = Math.round(18 * q * Math.min(1.5, 0.6 + k));
        for (let i = 0; i < n; i++) {
          base();
          const a = (i / n) * Math.PI * 2 + Math.random() * 0.3, sp = rnd(3, 5.5) * Math.min(1.4, 0.6 + k * 0.6);
          const c = Math.random() < 0.6 ? th.dust : th.dust2;
          P.x = px + Math.cos(a) * 0.9; P.y = py + 0.15; P.z = pz + Math.sin(a) * 0.9;
          P.vx = Math.cos(a) * sp + ivx * 0.5; P.vy = rnd(0.4, 1.4); P.vz = Math.sin(a) * sp + ivz * 0.5;
          P.life = rnd(0.45, 0.75); P.size0 = 0.5; P.size1 = 1.7;
          if (th.dustAdd) {
            P.r = c[0]; P.g = c[1]; P.b = c[2]; P.alpha = 0.6; P.shape = SHAPE.GLOW; P.drag = 3; P.size1 = 0.8;
            this.add.emit(P);
          } else {
            P.r = c[0]; P.g = c[1]; P.b = c[2]; P.alpha = 0.6; P.shape = SHAPE.SMOKE; P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 3; P.fadeIn = 0.05;
            this.norm.emit(P);
          }
        }
        break;
      }
      case 'miniTurbo': {
        const lv = Math.max(1, Math.min(3, opts.level || 1));
        const col = DRIFT_COLORS[lv];
        const hex = new THREE.Color(col[0], col[1], col[2]).getHex();
        flash(3 + lv, col[0], col[1], col[2], 0.22, 1);
        flash(1.6, 1, 1, 1, 0.12, 1);
        this._ring(position, { color: hex, r0: 0.3, r1: 2 + lv * 0.8, life: 0.35, flat: false, alpha: 1 });
        for (let i = 0; i < Math.round((12 + lv * 8) * q); i++) {
          base();
          _a.set(rs(), rs() * 0.6 + 0.3, rs()).normalize().multiplyScalar(rnd(4, 9));
          P.x = px; P.y = py; P.z = pz; P.vx = _a.x + ivx; P.vy = _a.y + ivy; P.vz = _a.z + ivz;
          P.life = rnd(0.25, 0.45); P.size0 = 0.3; P.size1 = 0.02; P.r = 1; P.g = 1; P.b = 1; P.r2 = col[0]; P.g2 = col[1]; P.b2 = col[2];
          P.alpha = 1; P.shape = Math.random() < 0.4 ? SHAPE.SPARKLE : SHAPE.CORE; P.rot = Math.random() * 6; P.drag = 2.5; P.grav = -6;
          this.add.emit(P);
        }
        break;
      }
      case 'lightning': {
        this._bolt(position);
        flash(5, 1, 0.95, 0.5, 0.3, 1, 1);
        this._ring(position, { color: 0xffe066, r0: 0.3, r1: 4, life: 0.4, flat: true, alpha: 1, y: 0.1 });
        for (let i = 0; i < Math.round(16 * q); i++) {
          base();
          P.x = px; P.y = py + 0.5; P.z = pz; P.vx = rs() * 6; P.vy = rnd(2, 6); P.vz = rs() * 6;
          P.life = rnd(0.3, 0.6); P.size0 = 0.35; P.size1 = 0.02; P.r = 1; P.g = 1; P.b = 0.7; P.r2 = 1; P.g2 = 0.8; P.b2 = 0.2;
          P.alpha = 1; P.shape = SHAPE.SPARKLE; P.rot = Math.random() * 6; P.drag = 1.5; P.grav = -10; P.floor = py;
          this.add.emit(P);
        }
        break;
      }
      case 'shieldPop': {
        flash(4.5, 0.5, 0.9, 1, 0.25, 1, 0.8);
        this._ring(position, { color: 0x7fdcff, r0: 1, r1: 4.5, life: 0.4, flat: false, alpha: 1, y: 0.8 });
        for (let i = 0; i < Math.round(20 * q); i++) {
          base();
          _a.set(rs(), rs(), rs()).normalize();
          P.x = px + _a.x * 1.5; P.y = py + 0.8 + _a.y * 1.2; P.z = pz + _a.z * 1.5;
          P.vx = _a.x * rnd(3, 6) + ivx * 0.6; P.vy = _a.y * 4 + 2; P.vz = _a.z * rnd(3, 6) + ivz * 0.6;
          P.life = rnd(0.5, 0.8); P.size0 = rnd(0.35, 0.55); P.size1 = 0.1; P.r = 0.6; P.g = 0.92; P.b = 1;
          P.alpha = 0.9; P.shape = SHAPE.SHARD; P.rot = Math.random() * 6; P.rotSpeed = rs() * 10; P.drag = 1; P.grav = -14; P.floor = py + 0.05;
          this.add.emit(P);
        }
        break;
      }
      case 'shrink': {
        flash(3.5, 0.95, 0.85, 1, 0.25, 0.8, 0.7);
        for (let i = 0; i < Math.round(14 * q); i++) {
          base();
          P.x = px + rs() * 0.8; P.y = py + 0.4 + Math.random() * 0.8; P.z = pz + rs() * 0.8;
          P.vx = rs() * 2; P.vy = rnd(0.5, 2); P.vz = rs() * 2;
          P.life = rnd(0.5, 0.8); P.size0 = 0.8; P.size1 = 2.2; P.r = 0.95; P.g = 0.95; P.b = 1;
          P.alpha = 0.6; P.shape = SHAPE.SMOKE; P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 2.5; P.fadeIn = 0.05;
          this.norm.emit(P);
        }
        if (!opts.grow) this.burst('sparkle', _c.set(px, py + 1, pz), { count: 8, color: 0xfff27a });
        break;
      }
      case 'spark': { // small bump / wall scrape sparks
        const n = Math.round((opts.count || 10) * q);
        for (let i = 0; i < n; i++) {
          base();
          P.x = px; P.y = py + 0.3; P.z = pz; P.vx = rs() * 5 + ivx * 0.6; P.vy = rnd(1.5, 5); P.vz = rs() * 5 + ivz * 0.6;
          P.life = rnd(0.2, 0.4); P.size0 = 0.2; P.size1 = 0.02; P.r = 1; P.g = 0.95; P.b = 0.7; P.r2 = 1; P.g2 = 0.5; P.b2 = 0.1;
          P.alpha = 1; P.shape = SHAPE.CORE; P.grav = -18; P.floor = py;
          this.add.emit(P);
        }
        break;
      }
      case 'boostPad': {
        flash(3, 1, 0.7, 0.2, 0.2, 0.7, 0.4);
        this._ring(position, { color: 0xffa640, r0: 0.4, r1: 3, life: 0.3, flat: true, alpha: 0.9, y: 0.1 });
        break;
      }
      case 'dust': { // generic dust puff (landing on dirt, offroad burst)
        const th = this.theme;
        const n = Math.round((opts.count || 14) * q);
        const k = opts.intensity || 1;
        for (let i = 0; i < n; i++) {
          base();
          const a = Math.random() * Math.PI * 2, sp = rnd(1.5, 4) * k;
          const c = opts.color ? (_col.set(opts.color), [_col.r, _col.g, _col.b]) : (Math.random() < 0.6 ? th.dust : th.dust2);
          P.x = px + Math.cos(a) * 0.5; P.y = py + 0.2; P.z = pz + Math.sin(a) * 0.5;
          P.vx = Math.cos(a) * sp + ivx * 0.4; P.vy = rnd(0.6, 2.2) * k; P.vz = Math.sin(a) * sp + ivz * 0.4;
          P.life = rnd(0.6, 1.0); P.size0 = 0.6; P.size1 = rnd(1.8, 2.6) * Math.min(1.5, k);
          P.r = c[0]; P.g = c[1]; P.b = c[2]; P.alpha = 0.6; P.shape = SHAPE.SMOKE;
          P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 2.5; P.grav = -0.8; P.fadeIn = 0.06;
          if (th.dustAdd && !opts.color) { P.shape = SHAPE.GLOW; P.alpha = 0.5; P.size1 = 0.9; this.add.emit(P); } else this.norm.emit(P);
        }
        break;
      }
      case 'snow': { // snow puff: white clouds + flakes
        const n = Math.round((opts.count || 16) * q);
        for (let i = 0; i < n; i++) {
          base();
          const a = Math.random() * Math.PI * 2, sp = rnd(1.5, 4.5);
          P.x = px + Math.cos(a) * 0.4; P.y = py + 0.2; P.z = pz + Math.sin(a) * 0.4;
          P.vx = Math.cos(a) * sp + ivx * 0.4; P.vy = rnd(1.5, 4); P.vz = Math.sin(a) * sp + ivz * 0.4;
          P.life = rnd(0.6, 1.0); P.size0 = 0.6; P.size1 = rnd(1.8, 2.6);
          P.r = 0.97; P.g = 0.98; P.b = 1; P.alpha = 0.8; P.shape = SHAPE.SMOKE;
          P.rot = Math.random() * 6; P.rotSpeed = rs(); P.drag = 2.5; P.grav = -3; P.floor = py + 0.1; P.fadeIn = 0.05;
          this.norm.emit(P);
        }
        for (let i = 0; i < Math.round(n * 0.8); i++) {
          base();
          P.x = px + rs() * 0.6; P.y = py + 0.4; P.z = pz + rs() * 0.6;
          P.vx = rs() * 4 + ivx * 0.4; P.vy = rnd(2, 6); P.vz = rs() * 4 + ivz * 0.4;
          P.life = rnd(0.8, 1.3); P.size0 = rnd(0.25, 0.4); P.size1 = 0.15;
          P.r = 0.9; P.g = 0.95; P.b = 1; P.alpha = 1; P.shape = SHAPE.FLAKE;
          P.rot = Math.random() * 6; P.rotSpeed = rs() * 4; P.drag = 1.5; P.grav = -6; P.floor = py + 0.05;
          this.norm.emit(P);
        }
        break;
      }
      case 'spin': { // spin-out: swirl ring of smoke + dizzy stars orbit
        const n = Math.round(16 * q);
        for (let i = 0; i < n; i++) {
          base();
          const a = (i / n) * Math.PI * 2;
          P.x = px + Math.cos(a) * 1.1; P.y = py + 0.35; P.z = pz + Math.sin(a) * 1.1;
          // tangential swirl
          P.vx = -Math.sin(a) * 5 + Math.cos(a) * 1.5 + ivx * 0.5; P.vy = rnd(0.3, 1.2); P.vz = Math.cos(a) * 5 + Math.sin(a) * 1.5 + ivz * 0.5;
          P.life = rnd(0.5, 0.8); P.size0 = 0.6; P.size1 = 2.0; P.r = 0.9; P.g = 0.9; P.b = 0.92;
          P.alpha = 0.5; P.shape = SHAPE.SMOKE; P.rot = Math.random() * 6; P.rotSpeed = rs() * 2; P.drag = 3; P.fadeIn = 0.05;
          this.norm.emit(P);
        }
        for (let i = 0; i < 5; i++) {
          base();
          const a = (i / 5) * Math.PI * 2;
          P.x = px + Math.cos(a) * 0.7; P.y = py + 1.9; P.z = pz + Math.sin(a) * 0.7;
          P.vx = -Math.sin(a) * 3 + ivx; P.vy = 0.4; P.vz = Math.cos(a) * 3 + ivz;
          P.life = 0.9; P.size0 = 0.55; P.size1 = 0.25; P.r = 1; P.g = 0.92; P.b = 0.3; P.r2 = 1; P.g2 = 0.6; P.b2 = 0.1;
          P.alpha = 1; P.shape = SHAPE.STAR; P.rot = a; P.rotSpeed = 6; P.drag = 0.5; P.fadeIn = 0.1;
          this.add.emit(P);
        }
        break;
      }
      default: break;
    }
  }

  reset() {
    this.add.clear(); this.norm.clear(); this.skids.clear();
    for (const r of this.rings) r.visible = false;
    for (const b of this.bolts) b.visible = false;
    this.lightLife = 0; this.light.intensity = 0;
    for (const [kart, st] of this.kstate) {
      if (st.starOn) this._starTint(kart, st, false, 0);
      if (st._scaled && kart.model && kart.model.group) kart.model.group.scale.setScalar(1);
    }
    this.kstate.clear();
  }

  dispose() {
    this.reset();
    this.scene.remove(this.root);
    this.add.dispose(); this.norm.dispose(); this.skids.dispose();
    for (const r of this.rings) r.material.dispose();
    for (const b of this.bolts) b.material.dispose();
    this.ringGeo.dispose(); this.boltGeo.dispose(); this.ringTex.dispose();
    this.light.dispose?.();
    for (const t of this.boltTexes) t.dispose();
  }
}
