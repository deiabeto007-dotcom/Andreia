// Kart Família Buscapé — random rain. Owner: Agent TRACK.
//
//   import { Weather, rollWeather } from './weather.js';
//   const weather = new Weather(scene, renderer, camera, track);
//   weather.plan(rollWeather(track.id));            // or weather.start(0.8) / weather.stop()
//   weather.onChange = (raining) => ui.flash(raining ? 'CHUVA!' : 'PISTA SECANDO', ...);
//   each frame: weather.update(dt, camera, karts);  kart grip *= weather.gripMul
//   weather.dispose() before track.dispose().
//
// Visuals: GPU rain streaks around the camera (1 draw call, ≤3000 quads), ground splashes (1 call),
// pooled wheel spray behind karts (1 call), darker overcast sky / reduced sun / denser fog and wet
// road (via track.setOvercast / track.setWetness), occasional lightning (track.setFlash).
import * as THREE from 'three';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Random weather for a race. ~35% of races get rain; it may start mid-race and stop again. */
export function rollWeather(trackId, rnd = Math.random) {
  const chance = { sunshine: 0.33, canyon: 0.3, snow: 0.35, neon: 0.42 }[trackId] ?? 0.35;
  if (rnd() >= chance) return { rain: false, intensity: 0, startDelay: 0, duration: 0 };
  const fromStart = rnd() < 0.4;
  const endless = rnd() < 0.45;
  return {
    rain: true,
    intensity: +(0.45 + rnd() * 0.55).toFixed(2),
    startDelay: fromStart ? 0 : Math.round(20 + rnd() * 70),   // seconds after plan()
    duration: endless ? 9999 : Math.round(40 + rnd() * 80),    // seconds of rain, then it stops
  };
}

const RAIN_VS = /* glsl */`
uniform float uTime, uInt, uCount, uBox, uH, uWidth, uLenK;
uniform vec3 uCam, uRel; uniform vec2 uRes, uWind;
attribute vec4 aSeed; attribute vec3 aCorner;
varying float vA; varying float vX;
void main(){
  float id = aCorner.z;
  if (id > uInt * uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vX = 0.0; return; }
  float spd = 1.0 + aSeed.w * 0.35;
  vec3 p;
  p.xz = aSeed.xz * uBox + uWind * uTime;
  p.x = uCam.x + mod(p.x - uCam.x + uBox * 0.5, uBox) - uBox * 0.5;
  p.z = uCam.z + mod(p.z - uCam.z + uBox * 0.5, uBox) - uBox * 0.5;
  p.y = uCam.y + mod(aSeed.y * uH - uTime * 11.0 * spd - uCam.y, uH) - uH * 0.35;
  vec3 dir = normalize(uRel);
  float len = clamp(length(uRel) * uLenK, 0.35, 1.8) * (0.8 + aSeed.w * 0.4);
  vec4 A = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec4 B = projectionMatrix * viewMatrix * vec4(p + dir * len, 1.0);
  if (A.w < 0.2 || B.w < 0.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vX = 0.0; return; }
  vec2 sa = A.xy / A.w, sb = B.xy / B.w;
  vec2 d = (sb - sa) * uRes; d = length(d) > 1e-4 ? normalize(d) : vec2(0.0, 1.0);
  vec2 n = vec2(-d.y, d.x);
  vec4 P = mix(A, B, aCorner.y);
  P.xy += n * aCorner.x * (uWidth / uRes) * P.w * 2.0;
  gl_Position = P;
  float dist = length(p - uCam);
  vA = smoothstep(0.6, 2.5, dist) * (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, dist)) * (0.55 + 0.45 * aSeed.w);
  vX = aCorner.x;
}`;
const RAIN_FS = /* glsl */`
uniform vec3 uColor; uniform float uAlpha;
varying float vA; varying float vX;
void main(){
  float a = vA * (1.0 - abs(vX)) * uAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;

const SPLASH_VS = /* glsl */`
uniform float uTime, uInt, uCount, uR, uScale; uniform vec3 uCam; uniform vec4 uPlane; // y = plane.w + dot(xz - cam.xz, plane.xz)
attribute vec4 aSeed;
varying float vA;
void main(){
  float id = aSeed.w * uCount;
  float T = 0.45;
  float t = fract(uTime / T + aSeed.z);
  float cyc = floor(uTime / T + aSeed.z);
  vec2 r = fract(aSeed.xy + vec2(cyc * 0.6180339, cyc * 0.4142135)) - 0.5;
  vec3 p = vec3(uCam.x + r.x * uR * 2.0, 0.0, uCam.z + r.y * uR * 2.0);
  p.y = uPlane.w + dot(p.xz - uCam.xz, uPlane.xz) + 0.04 + t * 0.12;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float on = step(id, uInt * uCount);
  gl_PointSize = on * clamp(uScale * (0.03 + t * 0.07) / -mv.z, 0.0, 14.0);
  vA = on * (1.0 - t) * smoothstep(uR, uR * 0.5, length(r) * uR * 2.0);
}`;
const SPLASH_FS = /* glsl */`
uniform vec3 uColor; varying float vA;
void main(){ vec2 d = gl_PointCoord - 0.5; float rr = length(d) * 2.0;
  float ring = smoothstep(1.0, 0.75, rr) * (0.35 + 0.65 * smoothstep(0.1, 0.6, rr));
  float a = ring * vA * 0.28; if (a < 0.01) discard; gl_FragColor = vec4(uColor, a); }`;

const SPRAY_VS = /* glsl */`
uniform float uScale; attribute float aSize; attribute float aAlpha; varying float vA;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uScale * aSize / -mv.z, 0.0, 256.0); vA = aAlpha; }`;
const SPRAY_FS = /* glsl */`
uniform vec3 uColor; varying float vA;
void main(){ vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 9.0) * vA; if (a < 0.004) discard; gl_FragColor = vec4(uColor, a); }`;

export class Weather {
  constructor(scene, renderer, camera, track) {
    this.scene = scene; this.renderer = renderer; this.camera = camera; this.track = track;
    this.onChange = null;      // (raining:boolean) => {}
    this.onLightning = null;   // () => {}  (e.g. thunder sound)
    this.gripMul = 1;
    this.wetness = 0;          // road wetness 0..1 (lags behind the rain)
    this.overcast = 0;
    this.raining = false;
    this.target = 0;
    this._int = 0;
    this._time = 0;
    this._plan = null;
    this._camPrev = new THREE.Vector3();
    this._camVel = new THREE.Vector3();
    this._flashT = 0; this._nextBolt = 12; this._flash = 0;
    this.root = new THREE.Group();
    this.root.name = 'weather';
    scene.add(this.root);

    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    this._res = size;

    // ---- rain streaks
    const COUNT = 3000;
    this.count = COUNT;
    const seed = new Float32Array(COUNT * 4 * 4), corner = new Float32Array(COUNT * 4 * 3), idx = new Uint16Array(COUNT * 6);
    for (let i = 0; i < COUNT; i++) {
      const s = [Math.random(), Math.random(), Math.random(), Math.random()];
      const id = (i + Math.random()) ; // order of appearance when intensity rises
      const cs = [[-1, 0], [1, 0], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) {
        seed.set(s, (i * 4 + k) * 4);
        corner.set([cs[k][0], cs[k][1], id], (i * 4 + k) * 3);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 4 * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.rainU = {
      uTime: { value: 0 }, uInt: { value: 0 }, uCount: { value: COUNT }, uBox: { value: 34 }, uH: { value: 18 },
      uWidth: { value: 0.9 }, uLenK: { value: 0.045 }, uCam: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3(0, -12, 0) },
      uRes: { value: size.clone() }, uWind: { value: new THREE.Vector2(1.2, 0.6) },
      uColor: { value: new THREE.Color(0.72, 0.76, 0.8) }, uAlpha: { value: 0.55 },
    };
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.rainU, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.rain.frustumCulled = false; this.rain.renderOrder = 20; this.rain.visible = false;
    this.root.add(this.rain);

    // ---- ground splashes
    const SPL = 900;
    const ss = new Float32Array(SPL * 4);
    for (let i = 0; i < SPL; i++) ss.set([Math.random(), Math.random(), Math.random(), i / SPL], i * 4);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPL * 3), 3));
    sg.setAttribute('aSeed', new THREE.BufferAttribute(ss, 4));
    this.splU = {
      uTime: { value: 0 }, uInt: { value: 0 }, uCount: { value: 1 }, uR: { value: 14 }, uScale: { value: 600 },
      uCam: { value: new THREE.Vector3() }, uPlane: { value: new THREE.Vector4(0, 0, 0, 0) }, uColor: { value: new THREE.Color(0.8, 0.84, 0.88) },
    };
    this.splash = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: this.splU, vertexShader: SPLASH_VS, fragmentShader: SPLASH_FS, transparent: true, depthWrite: false }));
    this.splash.frustumCulled = false; this.splash.renderOrder = 19; this.splash.visible = false;
    this.root.add(this.splash);

    // ---- wheel spray (CPU pool)
    const SP = 700;
    this.sprayN = SP;
    this.sp = { pos: new Float32Array(SP * 3), vel: new Float32Array(SP * 3), life: new Float32Array(SP), max: new Float32Array(SP), size: new Float32Array(SP), alpha: new Float32Array(SP), s0: new Float32Array(SP), s1: new Float32Array(SP) };
    this.spNext = 0;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(this.sp.pos, 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('aSize', new THREE.BufferAttribute(this.sp.size, 1).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('aAlpha', new THREE.BufferAttribute(this.sp.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.sprayU = { uScale: { value: 600 }, uColor: { value: new THREE.Color(0.78, 0.8, 0.83) } };
    this.spray = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: this.sprayU, vertexShader: SPRAY_VS, fragmentShader: SPRAY_FS, transparent: true, depthWrite: false }));
    this.spray.frustumCulled = false; this.spray.renderOrder = 18; this.spray.visible = false;
    this.root.add(this.spray);
    this._emitAcc = new Map();
    this._fwd = new THREE.Vector3();
  }

  /** smoothed rain intensity 0..1 */
  get intensity() { return this._int; }

  start(intensity = 0.8) {
    this.target = clamp01(intensity);
    if (!this.raining) { this.raining = true; try { this.onChange && this.onChange(true); } catch (e) { console.warn(e); } }
  }
  stop() {
    this.target = 0;
    if (this.raining) { this.raining = false; try { this.onChange && this.onChange(false); } catch (e) { console.warn(e); } }
  }
  /** schedule from rollWeather(): timers count from this call (include intro/countdown) */
  plan(roll) {
    this._plan = roll && roll.rain ? { ...roll, t: 0, started: false, stopped: false } : null;
  }
  /** jump straight to a state (tests / restarts) */
  setImmediate(intensity) {
    this.target = this._int = clamp01(intensity);
    this.overcast = this._int > 0 ? 1 : 0;
    this.wetness = this._int > 0 ? Math.min(1, 0.4 + this._int) : 0;
    this.raining = this._int > 0;
    this._apply();
  }

  update(dt, camera = this.camera, karts = []) {
    dt = Math.min(dt, 0.1);
    this._time += dt;
    const cam = camera || this.camera;
    // schedule
    const pl = this._plan;
    if (pl) {
      pl.t += dt;
      if (!pl.started && pl.t >= pl.startDelay) { pl.started = true; this.start(pl.intensity); }
      if (pl.started && !pl.stopped && pl.t >= pl.startDelay + pl.duration) { pl.stopped = true; this.stop(); }
    }
    // smoothing: clouds roll in first, rain follows, the road wets/dries slowly
    const ovT = this.target > 0 ? 1 : 0;
    this.overcast += Math.sign(ovT - this.overcast) * Math.min(Math.abs(ovT - this.overcast), dt / (ovT ? 6 : 14));
    const rainT = this.target * Math.min(1, this.overcast * 1.6 - 0.3);
    const rk = rainT > this._int ? dt / 5 : dt / 4;
    this._int += Math.sign(rainT - this._int) * Math.min(Math.abs(rainT - this._int), rk);
    this._int = clamp01(this._int);
    const wetT = this._int > 0.05 ? Math.min(1, 0.35 + this._int) : 0;
    const wk = wetT > this.wetness ? dt * (0.04 + this._int * 0.12) : dt / 45;
    this.wetness += Math.sign(wetT - this.wetness) * Math.min(Math.abs(wetT - this.wetness), wk);
    this.wetness = clamp01(this.wetness);
    this.gripMul = 1 - 0.15 * this.wetness;
    // lightning (heavy rain only)
    this._flash = 0;
    if (this._int > 0.6) {
      this._nextBolt -= dt;
      if (this._nextBolt <= 0) { this._flashT = 0.55; this._nextBolt = 9 + Math.random() * 18; try { this.onLightning && this.onLightning(); } catch (e) { /* */ } }
    }
    if (this._flashT > 0) {
      this._flashT -= dt;
      const t = 0.55 - this._flashT;
      this._flash = Math.max(0, 1 - t / 0.08) * 0.9 + (t > 0.16 && t < 0.3 ? 0.6 * (1 - (t - 0.16) / 0.14) : 0);
    }
    this._apply();
    // camera velocity (for slanted streaks)
    if (cam) {
      const v = this._camVel.subVectors(cam.position, this._camPrev).multiplyScalar(1 / Math.max(dt, 1e-3));
      if (v.lengthSq() > 70 * 70) v.set(0, 0, 0); // teleport
      this._camPrev.copy(cam.position);
    }
    const on = this._int > 0.01;
    this.rain.visible = this.splash.visible = on;
    if (on && cam) {
      this.renderer.getDrawingBufferSize(this._res);
      const u = this.rainU;
      u.uTime.value = this._time; u.uInt.value = this._int; u.uCam.value.copy(cam.position);
      u.uRes.value.copy(this._res);
      u.uRel.value.set(u.uWind.value.x - this._camVel.x * 0.9, -11 - this._camVel.y, u.uWind.value.y - this._camVel.z * 0.9);
      u.uWidth.value = Math.max(1.1, this._res.y / 520);
      const lum = 1 - 0.35 * this.overcast;
      u.uColor.value.setRGB(0.7 * lum + this._flash, 0.74 * lum + this._flash, 0.79 * lum + this._flash);
      const s = this.splU;
      s.uTime.value = this._time; s.uInt.value = this._int; s.uCam.value.copy(cam.position);
      const fov = cam.fov ? THREE.MathUtils.degToRad(cam.fov) : 1.2;
      s.uScale.value = this._res.y / (2 * Math.tan(fov / 2));
      this.sprayU.uScale.value = s.uScale.value;
      // local ground plane under the camera from the track
      if (this.track && this.track.getNearest) {
        const n = this.track.getNearest(cam.position, this._hint ?? -1);
        this._hint = n.index;
        const t = n.tangent, h = Math.hypot(t.x, t.z) || 1, slope = t.y / h;
        s.uPlane.value.set((t.x / h) * slope, 0, (t.z / h) * slope, n.groundY);
      }
    }
    this._spray(dt, karts);
  }

  _apply() {
    const tr = this.track;
    if (!tr) return;
    tr.setOvercast && tr.setOvercast(this.overcast * (0.55 + 0.45 * Math.max(this._int, this.target * 0.6)));
    tr.setWetness && tr.setWetness(this.wetness);
    tr.setFlash && tr.setFlash(this._flash);
  }

  _spray(dt, karts) {
    const S = this.sp, N = this.sprayN;
    const wet = this.wetness;
    let alive = 0;
    if (wet > 0.12 && karts) {
      for (const k of karts) {
        if (!k || !k.position) continue;
        const spd = Math.abs(k.speed || 0);
        if (spd < 6 || k.airborne) continue;
        const rate = (spd - 5) * 1.6 * wet; // particles per second per wheel
        const acc = (this._emitAcc.get(k) || 0) + rate * dt;
        let n = Math.floor(acc);
        this._emitAcc.set(k, acc - n);
        const yaw = k.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
        const gy = k.position.y;
        while (n-- > 0) for (const side of [-1, 1]) {
          const i = this.spNext; this.spNext = (this.spNext + 1) % N;
          const lx = side * 0.62, lz = -0.85;
          S.pos[i * 3] = k.position.x + rx * lx + fx * lz;
          S.pos[i * 3 + 1] = gy + 0.15;
          S.pos[i * 3 + 2] = k.position.z + rz * lx + fz * lz;
          const back = spd * (0.25 + Math.random() * 0.2);
          S.vel[i * 3] = -fx * back + rx * side * (0.5 + Math.random()) + (k.velocity ? k.velocity.x * 0.6 : 0);
          S.vel[i * 3 + 1] = 1.2 + Math.random() * 1.8;
          S.vel[i * 3 + 2] = -fz * back + rz * side * (0.5 + Math.random()) + (k.velocity ? k.velocity.z * 0.6 : 0);
          S.max[i] = S.life[i] = 0.5 + Math.random() * 0.45;
          S.s0[i] = 0.35; S.s1[i] = 1.6 + spd * 0.04;
        }
      }
    }
    for (let i = 0; i < N; i++) {
      if (S.life[i] <= 0) { S.alpha[i] = 0; S.size[i] = 0; continue; }
      S.life[i] -= dt;
      const f = 1 - Math.max(0, S.life[i]) / S.max[i];
      const drag = Math.exp(-dt * 2.2);
      S.vel[i * 3] *= drag; S.vel[i * 3 + 2] *= drag; S.vel[i * 3 + 1] -= 4 * dt;
      S.pos[i * 3] += S.vel[i * 3] * dt; S.pos[i * 3 + 1] += S.vel[i * 3 + 1] * dt; S.pos[i * 3 + 2] += S.vel[i * 3 + 2] * dt;
      S.size[i] = S.s0[i] + (S.s1[i] - S.s0[i]) * Math.sqrt(f);
      S.alpha[i] = (1 - f) * (1 - f) * 0.32 * Math.min(1, wet * 1.5);
      alive++;
    }
    this.spray.visible = alive > 0;
    if (alive || this._sprayDirty) {
      const g = this.spray.geometry;
      g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true;
      this._sprayDirty = alive > 0;
    }
    const lum = 1 - 0.3 * this.overcast;
    this.sprayU.uColor.value.setRGB(0.8 * lum, 0.82 * lum, 0.85 * lum);
  }

  dispose() {
    this.scene.remove(this.root);
    for (const o of [this.rain, this.splash, this.spray]) { o.geometry.dispose(); o.material.dispose(); }
    try { this.track && this.track.setOvercast && this.track.setOvercast(0); this.track.setWetness && this.track.setWetness(0); this.track.setFlash && this.track.setFlash(0); } catch (e) { /* track may be disposed */ }
    this._emitAcc.clear();
  }
}
