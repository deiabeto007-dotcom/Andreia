// Turbo Kart — AI driver (Agent PHYS)
// Smoothed min-curvature racing line (cached per track) + curvature speed profile + pure-pursuit steering,
// drift planner for long corners (earns mini-turbos), kart / hazard avoidance, item usage, rubber-banding, stuck recovery.
import * as THREE from 'three';

const lineCache = new WeakMap();

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
function wrapAngle(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
let _instance = 0;

// ---------------------------------------------------------------- racing line (shared per track)
export function getRacingLine(track) {
  let L = lineCache.get(track);
  if (L) return L;
  const P = track.points;
  const N = P.length;
  const HW = track.widths || track.halfWidths || new Array(N).fill(9);
  const spacing = (track.length || estimateLength(P)) / N;
  // own tangents / rights from the centreline (right = forward × up = (-tz, 0, tx))
  const TX = new Float32Array(N), TZ = new Float32Array(N), RX = new Float32Array(N), RZ = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = P[(i - 1 + N) % N], b = P[(i + 1) % N];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    TX[i] = tx; TZ[i] = tz; RX[i] = -tz; RZ[i] = tx;
  }
  const off = new Float32Array(N);
  const px = new Float32Array(N), pz = new Float32Array(N);
  const margin = 2.2;
  const relax = (stride, iters) => {
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < N; i++) { px[i] = P[i].x + RX[i] * off[i]; pz[i] = P[i].z + RZ[i] * off[i]; }
      for (let i = 0; i < N; i++) {
        const a = (i - stride + N) % N, b = (i + stride) % N;
        const mx = (px[a] + px[b]) * 0.5, mz = (pz[a] + pz[b]) * 0.5;
        const want = (mx - P[i].x) * RX[i] + (mz - P[i].z) * RZ[i];
        const lim = Math.max(0, HW[i] - margin);
        off[i] = clamp(off[i] + (want - off[i]) * 0.55, -lim, lim);
      }
    }
  };
  relax(Math.max(2, Math.round(30 / spacing)), 60);
  relax(Math.max(2, Math.round(15 / spacing)), 80);
  relax(Math.max(1, Math.round(6 / spacing)), 60);
  const tmp = new Float32Array(N);
  const sw = Math.max(1, Math.round(4 / spacing));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -sw; k <= sw; k++) s += off[(i + k + N) % N]; tmp[i] = s / (2 * sw + 1); }
    off.set(tmp);
  }
  for (let i = 0; i < N; i++) { px[i] = P[i].x + RX[i] * off[i]; pz[i] = P[i].z + RZ[i] * off[i]; }
  // signed curvature along the line (+ = left turn / yaw increasing)
  const kappa = new Float32Array(N), head = new Float32Array(N);
  const st = Math.max(1, Math.round(3 / spacing));
  for (let i = 0; i < N; i++) { const a = (i - st + N) % N, b = (i + st) % N; head[i] = Math.atan2(px[b] - px[a], pz[b] - pz[a]); }
  for (let i = 0; i < N; i++) {
    const a = (i - st + N) % N, b = (i + st) % N;
    const d = Math.hypot(px[b] - px[a], pz[b] - pz[a]) || 1;
    kappa[i] = wrapAngle(head[b] - head[a]) / d;
  }
  const kw = Math.max(1, Math.round(5 / spacing));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -kw; k <= kw; k++) s += kappa[(i + k + N) % N]; tmp[i] = s / (2 * kw + 1); }
    kappa.set(tmp);
  }
  L = { offset: off, kappa, spacing, N, HW, TX, TZ, RX, RZ };
  lineCache.set(track, L);
  return L;
}
function estimateLength(P) { let s = 0; for (let i = 0; i < P.length; i++) s += P[i].distanceTo(P[(i + 1) % P.length]); return s; }

// ---------------------------------------------------------------- controller
export class AIController {
  constructor(kart, track, { skill = 0.7 } = {}) {
    this.kart = kart;
    this.track = track;
    this.skill = clamp(skill, 0, 1);
    this.line = getRacingLine(track);
    const name = ((kart.character && (kart.character.id || kart.character.name)) || 'k') + ':' + (_instance++);
    const r = rng(hashStr(name) ^ 0x9e3779b9);
    this.rand = r;
    this.personality = {
      laneBias: (r() * 2 - 1) * 1.8,
      aggression: r(),
      driftAffinity: 0.65 + 0.35 * r(),
      speedJitter: (r() * 2 - 1) * 0.01,
      wobblePhase: r() * 10, wobbleFreq: 0.15 + r() * 0.15,
      wobbleAmp: 0.4 + (1 - this.skill) * 1.2 + r() * 0.4,
      itemPatience: 0.6 + r() * 0.8,
    };
    this.input = { throttle: 0, brake: 0, steer: 0, drift: false, useItem: false, lookBack: false };
    this._avoid = 0; this._hazAvoid = 0;
    this._steerNoise = 0; this._noiseTarget = 0; this._noiseT = 0;
    this._time = r() * 100;
    this._driftHold = false; this._driftDir = 0; this._driftOver = 0; this._driftCd = 0; this._hopWait = 0;
    this._stuckT = 0; this._reverseT = 0; this._reverseSteer = 0;
    this._noProgT = 0; this._lastProg = kart.progress;
    this.stuckCount = 0; this.respawnCount = 0;
    this._itemT = 0; this._itemCd = 0; this._lastItem = null;
    this._buildSpeedProfile();
  }

  _buildSpeedProfile() {
    const k = this.kart, L = this.line, N = L.N, ds = L.spacing;
    const cap = 0.97 * (0.88 + 0.12 * this.skill);
    const top = k.baseMaxSpeed * 1.5;
    const prof = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const kap = Math.abs(L.kappa[i]);
      let v = top;
      while (v > 7 && v * kap > k.maxYawRate(v) * cap) v -= 0.5;
      prof[i] = v;
    }
    const decel = 18 + 10 * this.skill;
    for (let pass = 0; pass < 2; pass++) {
      for (let j = N - 1; j >= 0; j--) {
        const lim = Math.sqrt(prof[(j + 1) % N] ** 2 + 2 * decel * ds);
        if (prof[j] > lim) prof[j] = lim;
      }
    }
    this.profile = prof;
  }

  _turnAhead(i, fromM, toM) {
    const L = this.line, N = L.N, ds = L.spacing;
    const a = Math.round(fromM / ds), b = Math.round(toM / ds);
    let sum = 0, maxAbs = 0;
    for (let j = a; j <= b; j++) {
      const kp = L.kappa[((i + j) % N + N) % N];
      sum += kp * ds;
      if (Math.abs(kp) > maxAbs) maxAbs = Math.abs(kp);
    }
    return { sum, maxAbs };
  }

  /** legacy alias */
  getInput(dt, karts = []) { return this.update(dt, { karts }); }

  /**
   * @param {number} dt
   * @param {{karts?:Kart[], playerKart?:Kart, hazards?:{position:THREE.Vector3, radius:number}[]}} ctx
   */
  update(dt, ctx = {}) {
    const k = this.kart, tr = this.track, L = this.line, N = L.N, ds = L.spacing;
    const karts = ctx.karts || [];
    const inp = this.input;
    inp.useItem = false; inp.lookBack = false;
    if (!(dt > 0)) return inp;
    dt = Math.min(dt, 0.1);
    this._time += dt;
    const sk = this.skill;
    const v = Math.max(0, k.speed || 0);
    const i = k.trackIndex | 0;
    const trackLen = tr.length || N * ds;

    // ---------------- rubber-banding (subtle, skill scaled)
    let mul = 0.93 + 0.07 * sk + this.personality.speedJitter;
    const player = ctx.playerKart || karts.find(o => o.isPlayer && o !== k) || null;
    if (k.finished) mul = 0.9;
    else if (player && player !== k && !player.finished) {
      const diff = (k.progress - player.progress) * trackLen; // + = AI ahead of player
      if (diff > 0) mul *= 1 - clamp((diff - 25) / 260, 0, 1) * (0.15 - 0.08 * sk);
      else mul *= 1 + clamp((-diff - 25) / 240, 0, 1) * (0.04 + 0.07 * sk);
    }
    if (!k.isPlayer || k.autopilot) k.speedMul = mul;

    // ---------------- other karts: avoidance / targets for items
    const myLat = k.lateral || 0;
    const myProgM = k.progress * trackLen;
    let avoidTarget = 0, behindClose = null, aheadInCone = null, aheadAny = null;
    for (const o of karts) {
      if (o === k) continue;
      let dAlong = o.progress * trackLen - myProgM;
      dAlong -= Math.round(dAlong / trackLen) * trackLen; // same-lap relative distance
      const dLat = (o.lateral || 0) - myLat;
      if (dAlong > 0 && dAlong < 4 + v * 0.5) {
        const closing = v - Math.max(0, o.speed || 0) > -0.5;
        if (Math.abs(dLat) < 2.6 && closing && !(k.starTimer > 0)) {
          const hw = (L.HW[i] || 9) - 1.5;
          let side = dLat > 0 ? -1 : 1;
          if (Math.abs(dLat) < 0.4) side = myLat > 0 ? -1 : 1;
          if (Math.abs(myLat + side * 3) > hw) side = -side;
          const strength = (2.8 - Math.abs(dLat)) * (1 - dAlong / (5 + v * 0.5));
          avoidTarget += side * strength * (1.15 - 0.5 * this.personality.aggression);
        }
      }
      if (dAlong > 2 && dAlong < 60) {
        const rx = o.position.x - k.position.x, rz = o.position.z - k.position.z;
        const lz = rx * k.forward.x + rz * k.forward.z, lx = rx * k.right.x + rz * k.right.z;
        const ang = Math.abs(Math.atan2(lx, lz));
        if (!aheadAny || dAlong < aheadAny.d) aheadAny = { kart: o, d: dAlong, ang };
        if (ang < 0.2 && lz > 0 && (!aheadInCone || dAlong < aheadInCone.d)) aheadInCone = { kart: o, d: dAlong, ang };
      } else if (dAlong < 0 && dAlong > -22 && Math.abs(dLat) < 5) {
        if (!behindClose || dAlong > behindClose.d) behindClose = { kart: o, d: dAlong };
      }
    }
    this._avoid = damp(this._avoid, clamp(avoidTarget, -4, 4), 3.5, dt);

    // ---------------- target point on racing line
    const look = 5 + v * (0.33 + 0.08 * (1 - sk));
    const ia = (i + Math.max(2, Math.round(look / ds))) % N;
    const hw = L.HW[ia] || 9;
    const wob = Math.sin(this._time * this.personality.wobbleFreq * 6.283 + this.personality.wobblePhase) * this.personality.wobbleAmp;
    const lineOff = L.offset[ia];
    const apexW = 1 - clamp(Math.abs(lineOff) / Math.max(1, hw - 2.2), 0, 1) * 0.85; // keep the apex, vary on straights
    let lat = lineOff + (this.personality.laneBias + wob) * apexW + this._avoid;

    // ---------------- hazard avoidance (bananas etc.)
    let hazShift = 0;
    const hz = ctx.hazards;
    if (hz && hz.length) {
      const reach = 8 + v * 1.1;
      for (const hzd of hz) {
        if (!hzd || !hzd.position) continue;
        const rx = hzd.position.x - k.position.x, rz = hzd.position.z - k.position.z;
        if (rx * rx + rz * rz > reach * reach) continue;
        const lz = rx * k.forward.x + rz * k.forward.z;
        if (lz < -1) continue;
        const hn = tr.getNearest(hzd.position, i);
        const hLat = hn.lateral;
        const clear = (hzd.radius || 1) + 1.9;
        const dl = lat + hazShift - hLat;
        if (Math.abs(dl) < clear) {
          let side = dl >= 0 ? 1 : -1;
          const hwH = (hn.halfWidth || hw) - 1.3;
          if (Math.abs(hLat + side * clear) > hwH) side = -side;
          hazShift += (hLat + side * clear) - (lat + hazShift);
        }
      }
      hazShift *= 0.55 + 0.45 * sk;
    }
    this._hazAvoid = damp(this._hazAvoid, hazShift, 6, dt);
    lat += this._hazAvoid;
    lat = clamp(lat, -(hw - 1.3), hw - 1.3);

    const P = tr.points[ia];
    const tx = P.x + L.RX[ia] * lat - k.position.x, tz = P.z + L.RZ[ia] * lat - k.position.z;
    const lx = tx * k.right.x + tz * k.right.z;   // + = target to the right
    const lz = tx * k.forward.x + tz * k.forward.z;
    const alpha = Math.atan2(lx, lz);
    const dist = Math.max(2, Math.hypot(lx, lz));
    const desiredRight = 2 * Math.max(v, 5) * Math.sin(alpha) / dist;   // rad/s to the right
    const ymax = Math.max(0.3, k.maxYawRate(Math.max(v, 5)));

    // steering noise (lower skill = sloppier)
    this._noiseT -= dt;
    if (this._noiseT <= 0) { this._noiseT = 0.4 + this.rand() * 0.8; this._noiseTarget = (this.rand() * 2 - 1) * (1 - sk) * 0.35; }
    this._steerNoise = damp(this._steerNoise, this._noiseTarget, 2.5, dt);

    // ---------------- drift planning
    this._driftCd -= dt;
    const canDrift = k.grounded && v > 16 && !(k.spinTimer > 0) && k.surface !== 'offroad';
    if (!this._driftHold && canDrift && this._driftCd <= 0) {
      const t = this._turnAhead(i, v * 0.1, v * 0.1 + 40);
      const needRate = v * t.maxAbs;
      if (Math.abs(t.sum) > 0.75 && needRate > 0.5 * ymax) {
        const prob = (0.15 + 0.85 * sk) * this.personality.driftAffinity;
        if (this.rand() < prob) { this._driftHold = true; this._driftDir = t.sum < 0 ? 1 : -1; this._driftOver = 0; this._hopWait = 0; }
        else this._driftCd = 2.0;
      }
    }
    let steer;
    if (this._driftHold) {
      const dir = k.drifting ? k.driftDir : this._driftDir;
      const into = ((desiredRight * dir) / ymax - 0.82) / 0.5;
      steer = clamp(into, -1, 1) * dir;
      if (!k.drifting) steer = dir * 0.8;            // hop, choose direction
      if (into < -1.1) this._driftOver += dt; else this._driftOver = Math.max(0, this._driftOver - dt);
      const rest = this._turnAhead(i, 0, 12 + v * 0.3);
      const ending = Math.abs(rest.sum) < 0.12 || Math.sign(rest.sum) === dir; // kappa sign opposite of drift dir while turning
      const wideOut = into > 1.3 && Math.abs(myLat) > (L.HW[i] || 9) - 1.2;
      if (k.drifting && (this._driftOver > 0.25 || ending || wideOut || k.surface === 'offroad')) { this._driftHold = false; this._driftCd = 0.8; }
      if (!k.drifting) { this._hopWait += dt; if (this._hopWait > 0.6) { this._driftHold = false; this._driftCd = 1.2; } }
      else this._hopWait = 0;
      if (k.spinTimer > 0) this._driftHold = false;
    } else {
      steer = desiredRight / ymax;
      if (Math.abs(alpha) > 1.1) steer = Math.sign(alpha);
      steer = clamp(steer * 1.1 + this._steerNoise, -1, 1);
    }

    // ---------------- speed control
    const ip = (i + Math.round((v * 0.25 + 2) / ds)) % N;
    let target = this.profile[ip] * (0.95 + 0.05 * sk);
    if (k.drifting) target *= 1.15;
    let throttle = 1, brake = 0;
    if (v > target + 2.5) { throttle = 0; brake = clamp((v - target) / 9, 0.15, 1); }
    else if (v > target + 0.5) throttle = 0.3;
    if (Math.abs(alpha) > 1.3 && v > 12) throttle = 0.3;
    if (Math.abs(alpha) > 1.0 && v < 7) { throttle = 1; brake = 0; }
    if (k.drifting) { brake = 0; throttle = 1; }

    // ---------------- stuck recovery
    const prog = k.progress;
    if (prog > this._lastProg + 3 / trackLen) { this._lastProg = prog; this._noProgT = 0; }
    else { if (prog < this._lastProg - 0.02) this._lastProg = prog; if (!(k.spinTimer > 0)) this._noProgT += dt; }
    if (this._reverseT > 0) {
      this._reverseT -= dt;
      throttle = 0; brake = 1; steer = this._reverseSteer; this._driftHold = false;
    } else if (!(k.spinTimer > 0) && k.grounded && throttle > 0.2 &&
               (Math.abs(k.speed) < 2 || (k.wallContact > 0 && v < 7 && Math.abs(alpha) > 0.8))) {
      this._stuckT += dt;
      if (this._stuckT > 0.7) {
        this._stuckT = 0; this._reverseT = 0.85; this.stuckCount++;
        this._reverseSteer = -Math.sign(alpha || 1);
      }
    } else this._stuckT = Math.max(0, this._stuckT - dt * 0.5);
    if (this._noProgT > 6 && !k.finished) {
      this._noProgT = 0; this.respawnCount++;
      k.respawn?.();
      this._lastProg = k.progress;
    }

    // ---------------- items
    this._itemCd -= dt;
    const it = k.itemRolling ? null : k.item;
    if (it !== this._lastItem) { this._itemT = 0; this._lastItem = it; }
    if (it) {
      this._itemT += dt;
      const wait = (0.3 + 1.1 * (1 - sk)) * this.personality.itemPatience;
      let use = false;
      if (this._itemT > wait && this._itemCd <= 0 && !(k.spinTimer > 0)) {
        const straight = Math.abs(this._turnAhead(i, 0, 50).sum) < 0.35;
        const rank = k.rank || 4;
        switch (it) {
          case 'boost':
          case 'tripleBoost':
            use = (straight && k.surface !== 'offroad' && !this._driftHold) || this._itemT > 7; break;
          case 'banana':
            use = (behindClose && behindClose.d > -15) || this._itemT > 12; break;
          case 'bouncer':
            use = !!(aheadInCone && aheadInCone.d < 45) || this._itemT > 10; break;
          case 'homing':
            use = (rank > 1 && (aheadAny || this._itemT > 3)) || this._itemT > 14; break;
          case 'bomb':
            use = !!(aheadAny && aheadAny.d > 8 && aheadAny.d < 32 && aheadAny.ang < 0.4) || (behindClose && behindClose.d > -6) || this._itemT > 12; break;
          case 'star':
            use = this._itemT > wait + 0.4 || k.surface === 'offroad'; break;
          case 'lightning':
            use = rank >= 3 ? this._itemT > wait + 0.3 : this._itemT > 4; break;
          default:
            use = this._itemT > 4;
        }
      }
      if (use) {
        inp.useItem = true;
        this._itemCd = it === 'tripleBoost' ? 1.1 : 0.5;
        if (it !== 'tripleBoost' || (k.itemCount | 0) <= 1) this._itemT = 0;
      }
    }

    inp.throttle = throttle;
    inp.brake = brake;
    inp.steer = clamp(steer, -1, 1);
    inp.drift = this._driftHold;
    return inp;
  }
}
