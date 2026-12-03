// Turbo Kart — kart physics (Agent PHYS)
// Arcade model: horizontal velocity is split into forward / lateral parts relative to heading every substep.
// Substeps of <= 1/120 s for stability at any frame dt (dt clamped to 0.1). Visuals pushed to the KartModel once per frame.
import * as THREE from 'three';
import { CC_CLASSES } from './config.js';

const STEP = 1 / 120;
const GRAVITY = 30;
const KART_RADIUS = 0.85;
const HOP_VY = 4.3;
const DRIFT_LEVEL_TIMES = [0.7, 1.4, 2.2];           // seconds of (average) drift for blue / orange / purple
const MT = [null, { s: 0.7, d: 0.55 }, { s: 0.85, d: 0.95 }, { s: 1.0, d: 1.45 }]; // mini-turbo strength / duration

export const KART_TUNING = {
  baseTop: 34,          // u/s at 150cc with speed stat 3 (stat 5 ≈ 36.7, stat 1 ≈ 31.3)
  speedStatPct: 0.04,
  accelBase: 13,        // m/s² at standstill, + accelPerStat * stat
  accelPerStat: 2.6,
  brakeDecel: 38,
  reverseTop: 9,
  reverseAccel: 14,
  coastDrag: 4.5,
  offroadMul: 0.5,      // top-speed multiplier off-road (ignored while boosting / star)
  boostBonus: 0.34,     // +34% top speed at strength 1
  starMul: 1.15,
  shrinkMul: 0.78,
  shrinkScale: 0.6,
  yawRate: 1.9,         // rad/s at mid speed for handling 3 (±7% per handling point)
  gripNormal: 13,
  gripDrift: 4.5,
  driftSlide: 0.12,     // outward lateral velocity during drift as fraction of forward speed
};

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
function wrapAngle(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }
const fin = (v) => Number.isFinite(v);

export class Kart {
  /**
   * @param {object} o {character, model, track, ccClass (object {speedMul} or key 50|100|150), isPlayer, totalLaps=3, gridSlot?}
   */
  constructor({ character, model, track, ccClass = null, isPlayer = false, totalLaps = 3, gridSlot = null } = {}) {
    this.character = character || {};
    this.model = model || null;
    this.track = track;
    this.isPlayer = !!isPlayer;
    if (ccClass == null) ccClass = CC_CLASSES[150];
    else if (typeof ccClass !== 'object') ccClass = CC_CLASSES[ccClass] || CC_CLASSES[150];
    this.ccClass = ccClass;
    this.totalLaps = totalLaps;
    this.onEvent = null;               // (type, data) => {}

    const st = Object.assign({ speed: 3, accel: 3, handling: 3, weight: 3 }, this.character.stats || {});
    this.stats = st;
    const T = KART_TUNING;
    const cc = ccClass.speedMul || 1;
    this.baseMaxSpeed = T.baseTop * cc * (1 + (st.speed - 3) * T.speedStatPct);
    this.maxSpeed = this.baseMaxSpeed;
    this.accelForce = (T.accelBase + st.accel * T.accelPerStat) * (0.8 + 0.2 * cc);
    this.handling = T.yawRate * (1 + (st.handling - 3) * 0.07);
    this.mass = 1 + (st.weight - 1) * 0.3;    // 1.0 .. 2.2
    this.speedMul = 1;                        // external multiplier (AI rubber-banding)

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.right = new THREE.Vector3(-1, 0, 0);
    this.yaw = 0;
    this.rank = 1;
    this.item = null; this.itemCount = 0; this.itemRolling = false;
    this.autopilot = false;        // true after finishing; set kart.autopilotAI = AIController to drive with it
    this.autopilotAI = null;
    this._allKarts = null;         // remembered from resolveKartCollisions (context for autopilotAI)

    if (model && model.group) model.group.rotation.order = 'YXZ';
    let slot = null;
    if (gridSlot && typeof gridSlot === 'object') slot = gridSlot;
    else {
      const grid = getGrid(track, Math.max(8, (gridSlot | 0) + 1));
      slot = grid[gridSlot | 0] || grid[0];
    }
    this.reset(slot);
  }

  // ---------------------------------------------------------------- reset
  reset(gridSlot) {
    const tr = this.track;
    if (gridSlot && gridSlot.position) { this.position.copy(gridSlot.position); this.yaw = fin(gridSlot.yaw) ? gridSlot.yaw : 0; }
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.grounded = true; this.airborne = false; this.airTime = 0;
    this.surface = 'road';
    this.lateral = 0;
    this.finished = false; this.finishTime = null;
    this.raceTime = 0; this.lapTimes = []; this.lastLapTime = null; this._lapStart = 0;
    this.item = null; this.itemCount = 0; this.itemRolling = false;
    this.drifting = false; this.driftDir = 1; this.driftLevel = 0; this.driftCharge = 0; this.driftTime = 0;
    this.boostTimer = 0; this.boostStrength = 0;
    this.starTimer = 0; this.spinTimer = 0; this._spinDur = 1; this.shrinkTimer = 0;
    this._hitGrace = 0;
    this.autopilot = false;
    this.wrongWay = false; this._wrongTimer = 0;
    this.steerSmoothed = 0; this.throttleAmount = 0;
    this._driftHeld = false; this._hopPending = false; this._hopDir = 0; this._landWindow = 0;
    this._wallCd = 0; this._bumpCd = 0; this._padCd = 0;
    this.wallContact = 0;          // >0 for a short while after touching a barrier (AI reads it)
    this.wallHits = 0;
    this._slope = 0;
    this._yawRate = 0;
    this._starVis = false; this._mood = 'normal';
    this._vis = { driftYaw: 0, spin: 0, pitch: 0, lean: 0, bounce: 0, bounceV: 0, scale: 1, lastSpeed: 0, accPitch: 0 };
    this._updateBasis();
    const near = tr.getNearest(this.position, -1);
    this.trackIndex = near.index;
    this.position.y = fin(near.groundY) ? near.groundY : this.position.y;
    this.lateral = near.lateral || 0;
    this._t = near.t;
    this.lap = 1;
    this._lineDebt = near.t > 0.5 ? 1 : 0;   // grid is behind the line: first forward crossing just repays this
    this._cp = 0;                             // checkpoint bits: 1 = passed 25-50%, 2 = passed 55-90% after 1
    this.progress = (this.lap - 1) + this._t - this._lineDebt;
    this._syncModel(0);
  }
  /** legacy alias */
  placeOnGrid(slot = 0) { const g = getGrid(this.track, Math.max(8, slot + 1)); this.reset(g[slot] || g[0]); }

  // ---------------------------------------------------------------- public API
  get invulnerable() { return this.starTimer > 0 || this._hitGrace > 0; }
  get isBoosting() { return this.boostTimer > 0; }

  _emit(type, data) { if (this.onEvent) { try { this.onEvent(type, data); } catch (e) { console.error(e); } } }

  applyBoost(strength = 1, duration = 1.2) { this._boost(strength, duration); this._emit('boost', { strength, duration }); }

  _boost(strength, duration) {
    if (this.boostTimer <= 0) this.boostStrength = strength;
    else this.boostStrength = Math.max(this.boostStrength, strength);
    this.boostTimer = Math.max(this.boostTimer, duration);
    const fs = this.velocity.dot(this.forward);
    const boostTop = this.baseMaxSpeed * this.speedMul * (1 + KART_TUNING.boostBonus * this.boostStrength);
    const kick = Math.min(boostTop, Math.max(fs, 0) + 7 * strength);
    if (kick > fs) this.velocity.addScaledVector(this.forward, kick - fs);
  }

  spinOut(duration = 1.2) {
    if (this.starTimer > 0 || this.spinTimer > 0 || this._hitGrace > 0) return false;
    this.spinTimer = duration; this._spinDur = duration;
    this._endDrift(false);
    this.boostTimer = 0;
    this._setMood('hit');
    this._emit('spin', { duration });
    return true;
  }

  setStar(duration = 7) {
    this.starTimer = Math.max(this.starTimer, duration);
    this.spinTimer = 0; this.shrinkTimer = 0;
  }

  shrink(duration = 6) {
    if (this.starTimer > 0) return false;
    this.shrinkTimer = Math.max(this.shrinkTimer, duration);
    this._endDrift(false);
    return true;
  }

  /** put kart back on the centreline at its current track position (stuck / out of bounds recovery) */
  respawn() {
    const near = this.track.getNearest(this.position, this.trackIndex);
    this.position.set(near.point.x, near.groundY, near.point.z);
    this.yaw = Math.atan2(near.tangent.x, near.tangent.z);
    this.velocity.set(0, 0, 0);
    this.spinTimer = 0; this._endDrift(false);
    this._hitGrace = 1.5;
    this.grounded = true;
    this.trackIndex = near.index;
    this._updateBasis();
  }

  /** max yaw rate (rad/s) at a given forward speed — speed dependent: needs speed to turn, less agile at top speed */
  maxYawRate(speed = this.speed) {
    const a = Math.abs(speed);
    const lowF = clamp(a / 6, 0, 1);
    const hiF = 1.25 - 0.36 * clamp(a / Math.max(1, this.baseMaxSpeed), 0, 1.3);
    return this.handling * lowF * hiF;
  }

  // ---------------------------------------------------------------- main update
  update(dt, input, raceRunning = true) {
    if (!(dt > 0)) { this._syncModel(0); return; }
    dt = Math.min(dt, 0.1);
    if (this.autopilot) {
      if (this.autopilotAI && this.autopilotAI.update) input = this.autopilotAI.update(dt, { karts: this._allKarts || [this], playerKart: null });
      else if (this.isPlayer || !input) input = this._builtinAutopilot();
    }
    input = input || NO_INPUT;
    const running = raceRunning !== false;
    if (running && !this.finished) this.raceTime += dt;
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    const h = dt / n;
    for (let s = 0; s < n; s++) this._step(h, input, running);
    this._syncModel(dt);
  }

  _builtinAutopilot() {
    const near = this.track.getNearest(this.position, this.trackIndex);
    const N = this.track.N || this.track.points.length;
    const ia = (near.index + Math.max(3, Math.round(14 / (this.track.length / N)))) % N;
    const p = this.track.points[ia];
    const tx = p.x - this.position.x, tz = p.z - this.position.z;
    const lx = tx * this.right.x + tz * this.right.z, lz = tx * this.forward.x + tz * this.forward.z;
    const a = Math.atan2(lx, lz);
    return { throttle: Math.abs(this.speed) > this.baseMaxSpeed * 0.72 ? 0.2 : 0.85, brake: 0, steer: clamp(a * 2.2, -1, 1), drift: false, useItem: false };
  }

  _updateBasis() {
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
  }

  _endDrift(giveTurbo) {
    const lvl = this.driftLevel;
    this.drifting = false; this.driftLevel = 0; this.driftCharge = 0; this.driftTime = 0;
    this._hopPending = false; this._landWindow = 0;
    if (giveTurbo && lvl > 0) {
      this._emit('miniTurbo', { level: lvl });
      this._boost(MT[lvl].s, MT[lvl].d);
    }
  }

  _wallAt(near) {
    const tr = this.track;
    if (tr.wallHalfWidth) { const w = tr.wallHalfWidth(near.index); if (fin(w)) return w; }
    if (fin(near.wall)) return near.wall;
    return (near.halfWidth || 9) + 5;
  }

  _setMood(m) { if (this._mood !== m) { this._mood = m; this.model?.setExpression?.(m); } }

  _step(h, input, running) {
    const T = KART_TUNING;
    const tr = this.track;
    // ---- timers
    this.boostTimer = Math.max(0, this.boostTimer - h);
    this.starTimer = Math.max(0, this.starTimer - h);
    this.shrinkTimer = Math.max(0, this.shrinkTimer - h);
    this._hitGrace = Math.max(0, this._hitGrace - h);
    this._wallCd -= h; this._bumpCd -= h; this._padCd -= h;
    this.wallContact = Math.max(0, this.wallContact - h);
    if (this.spinTimer > 0) {
      this.spinTimer -= h;
      if (this.spinTimer <= 0) { this.spinTimer = 0; this._hitGrace = 0.8; this._setMood('normal'); }
    }
    const spinning = this.spinTimer > 0;
    const canControl = running && !spinning;

    // ---- input shaping
    const steerIn = canControl ? clamp(+input.steer || 0, -1, 1) : 0;
    const steerRate = Math.abs(steerIn) > Math.abs(this.steerSmoothed) ? 10 : 14;
    this.steerSmoothed = damp(this.steerSmoothed, steerIn, steerRate, h);
    const steer = this.steerSmoothed;
    const throttle = canControl ? clamp(+input.throttle || 0, 0, 1) : 0;
    const brake = canControl ? clamp(+input.brake || 0, 0, 1) : 0;
    const driftBtn = canControl && !!input.drift;
    this.throttleAmount = throttle;

    // ---- top speed
    const star = this.starTimer > 0, shrunk = this.shrinkTimer > 0, boosting = this.boostTimer > 0;
    const offroadImmune = star || boosting;
    const offroad = this.surface === 'offroad' && !offroadImmune && this.grounded;
    let top = this.baseMaxSpeed * this.speedMul;
    if (offroad) top *= T.offroadMul;
    if (star) top *= T.starMul;
    if (boosting) top = Math.max(top, this.baseMaxSpeed * this.speedMul * (1 + T.boostBonus * this.boostStrength));
    if (shrunk) top *= T.shrinkMul;
    this.maxSpeed = top;

    // ---- decompose velocity
    let fs = this.velocity.x * this.forward.x + this.velocity.z * this.forward.z;
    let ls = this.velocity.x * this.right.x + this.velocity.z * this.right.z;

    // ---- longitudinal
    if (this.grounded) {
      if (spinning) {
        fs *= Math.exp(-2.6 * h);
      } else if (brake > 0.05 && fs > 0.5) {
        fs = Math.max(0, fs - T.brakeDecel * brake * h);
      } else if (brake > 0.05 && throttle < 0.1) {
        if (fs > -T.reverseTop) fs = Math.max(-T.reverseTop, fs - T.reverseAccel * brake * h);
      } else if (throttle > 0.02 || boosting) {
        const thr = boosting ? 1 : throttle;
        if (fs < top) {
          const x = clamp(fs / top, 0, 1);
          let acc = this.accelForce * (1 - 0.7 * x * x) * (star ? 1.35 : 1);
          if (boosting) acc = Math.max(acc, 38);
          if (fs < 0) acc *= 2.2;
          fs = Math.min(top, fs + acc * thr * h);
        }
      } else {
        const d = T.coastDrag * h;
        fs = Math.abs(fs) <= d ? 0 : fs - Math.sign(fs) * d;
      }
      if (fs > top) fs = top + (fs - top) * Math.exp(-(offroad ? 4.5 : 1.6) * h);
      fs -= GRAVITY * 0.4 * this._slope * h;      // uphill slows, downhill speeds up
      if (this.drifting) fs -= 0.6 * h;          // drifting scrubs a little speed
    }

    // ---- hop / drift state machine
    if (driftBtn && !this._driftHeld && this.grounded && fs > 8 && !this.drifting) {
      this.velocity.y = HOP_VY; this.grounded = false; this.airTime = 0;
      this._hopPending = true;
      this._hopDir = Math.abs(steerIn) > 0.25 ? Math.sign(steerIn) : 0;
      this._vis.bounceV += 1.5;
      this._emit('hop', {});
    }
    if (this._hopPending && Math.abs(steerIn) > 0.25) this._hopDir = Math.sign(steerIn);
    if (!driftBtn && !this.drifting) { this._hopPending = false; this._landWindow = 0; }
    if (this._hopPending && this.grounded) {
      // landed: start drifting if a direction is given (short window to choose one)
      if (this._hopDir !== 0 && driftBtn && fs > 7) {
        this.drifting = true; this.driftDir = this._hopDir; this.driftCharge = 0; this.driftLevel = 0; this.driftTime = 0;
        this._hopPending = false; this._landWindow = 0;
        this._emit('driftStart', { dir: this.driftDir });
      } else {
        this._landWindow += h;
        if (this._landWindow > 0.25) { this._hopPending = false; this._landWindow = 0; }
      }
    }
    if (this.drifting) {
      if (spinning || fs < 6) this._endDrift(false);
      else if (!driftBtn) this._endDrift(true);
      else if (this.grounded) {
        const into = steer * this.driftDir;            // + = tighter
        const rate = (offroad ? 0.35 : 1) * (0.75 + 0.45 * clamp((into + 1) * 0.5, 0, 1));
        this.driftCharge += h * rate;
        this.driftTime += h;
        let lvl = 0;
        for (let i = 0; i < 3; i++) if (this.driftCharge >= DRIFT_LEVEL_TIMES[i]) lvl = i + 1;
        if (lvl !== this.driftLevel) { this.driftLevel = lvl; this._emit('driftLevel', { level: lvl }); }
      }
    }
    this._driftHeld = driftBtn;

    // ---- yaw
    let yawRate = 0;
    if (!spinning) {
      const ymax = this.maxYawRate(fs);
      if (this.drifting) {
        const into = steer * this.driftDir;              // -1 widen .. +1 tighten
        yawRate = -this.driftDir * ymax * (0.82 + 0.5 * into);
      } else {
        yawRate = -steer * ymax * (fs >= 0 ? 1 : -1);
      }
      if (!this.grounded) yawRate *= this._hopPending ? 0.75 : 0.45;
    }
    this._yawRate = yawRate;
    this.yaw = wrapAngle(this.yaw + yawRate * h);

    // ---- lateral grip
    if (this.grounded) {
      let grip = this.drifting ? T.gripDrift : T.gripNormal;
      if (spinning) grip = 2.5;
      if (offroad) grip *= 0.8;
    grip *= (this.gripMul ?? 1);
      const latTarget = this.drifting ? -this.driftDir * Math.abs(fs) * T.driftSlide : 0;
      ls = latTarget + (ls - latTarget) * Math.exp(-grip * h);
    } else ls *= Math.exp(-1.5 * h);

    this._updateBasis();
    this.velocity.x = this.forward.x * fs + this.right.x * ls;
    this.velocity.z = this.forward.z * fs + this.right.z * ls;

    // ---- integrate horizontal
    this.position.x += this.velocity.x * h;
    this.position.z += this.velocity.z * h;

    let near = tr.getNearest(this.position, this.trackIndex);
    if (!near || !fin(near.lateral)) near = tr.getNearest(this.position, -1);
    this.trackIndex = near.index;
    this.lateral = near.lateral;
    this.surface = near.surface || (near.onRoad === false ? 'offroad' : 'road');
    const gy = fin(near.groundY) ? near.groundY : this.position.y;

    // slope along heading (finite difference of ground along motion)
    const hs = Math.hypot(this.velocity.x, this.velocity.z) * h;
    if (this._lastGY !== undefined && hs > 0.01) {
      const along = fs >= 0 ? 1 : -1;
      const s = clamp((gy - this._lastGY) / hs * along, -0.5, 0.5);
      this._slope = damp(this._slope, s, 10, h);
    }
    this._lastGY = gy;

    // ---- vertical: follow ground, fly only when ground falls away faster than gravity
    if (this.grounded) {
      const predicted = this.position.y + this.velocity.y * h - GRAVITY * h * h;
      if (gy < predicted - 0.03) {
        this.grounded = false; this.airTime = 0;
      } else {
        const vyG = (gy - this.position.y) / h;
        this.velocity.y = clamp(vyG, -15, 15);
        this.position.y = gy;
        this.airTime = 0;
      }
    }
    if (!this.grounded) {
      this.velocity.y -= GRAVITY * h;
      this.position.y += this.velocity.y * h;
      this.airTime += h;
      if (this.position.y <= gy) {
        const impact = -this.velocity.y;
        this.position.y = gy; this.velocity.y = 0; this.grounded = true;
        this._vis.bounceV -= Math.min(5, Math.max(0, impact) * 0.5);
        if (this.airTime > 0.5) this._emit('land', { airTime: this.airTime, impact });
        this.airTime = 0;
      }
    }
    this.airborne = !this.grounded && this.airTime > 0.12 && !this._hopPending;

    // ---- boost pads
    if (this.surface === 'boost' && this._padCd <= 0 && this.grounded) {
      this._padCd = 0.4;
      this._boost(1, 1.2);
      this._emit('boost', { strength: 1, duration: 1.2, source: 'pad' });
    }

    // ---- walls (barrier at wallHalfWidth): push out, kill normal velocity, slide along
    const wall = this._wallAt(near);
    const limit = wall - KART_RADIUS * (this.shrinkTimer > 0 ? 0.65 : 1);
    const alat = Math.abs(near.lateral);
    if (alat > limit) {
      const side = Math.sign(near.lateral);
      const nx = near.right.x * side, nz = near.right.z * side;   // outward normal
      const pen = alat - limit;
      this.position.x -= nx * pen; this.position.z -= nz * pen;
      const vn = this.velocity.x * nx + this.velocity.z * nz;
      this.wallContact = 0.35;
      if (vn > 0) {
        const bounce = 0.25;
        this.velocity.x -= nx * vn * (1 + bounce); this.velocity.z -= nz * vn * (1 + bounce);
        const loss = 1 - 0.5 * clamp(vn / 28, 0, 1) - 0.004;   // glancing = light scrape, head-on = big loss
        this.velocity.x *= loss; this.velocity.z *= loss;
        // steer heading toward the barrier tangent (smooth slide)
        const tx = near.tangent.x, tz = near.tangent.z;
        const tanYaw = Math.atan2(tx, tz) + (this.forward.x * tx + this.forward.z * tz < 0 ? Math.PI : 0);
        this.yaw = wrapAngle(this.yaw + wrapAngle(tanYaw - this.yaw) * clamp(vn / 22, 0.04, 0.3));
        this._updateBasis();
        if (vn > 10 && this.drifting) this._endDrift(false);
        if (vn > 3 && this._wallCd <= 0) {
          this._wallCd = 0.35; this.wallHits++;
          const intensity = clamp(vn / 18, 0, 1);
          this._vis.bounceV -= intensity * 2.5;
          this._emit('wallHit', { intensity, speed: vn });
        }
      }
    }

    if (!fin(this.position.x + this.position.y + this.position.z + this.velocity.x + this.velocity.y + this.velocity.z)) {
      this.position.copy(tr.points[this.trackIndex] || tr.points[0]);
      this.velocity.set(0, 0, 0); this.respawn();
    }
    this.speed = this.velocity.x * this.forward.x + this.velocity.z * this.forward.z;

    this._lapLogic(near.t);

    // wrong way detection
    const tdot = this.forward.x * near.tangent.x + this.forward.z * near.tangent.z;
    if (running && !this.finished && tdot < -0.4 && this.speed > 3 && !spinning) this._wrongTimer += h;
    else this._wrongTimer = Math.max(0, this._wrongTimer - h * 2);
    this.wrongWay = this._wrongTimer > 1.0;
  }

  _lapLogic(t) {
    const prev = this._t;
    this._t = t;
    if (t > 0.25 && t < 0.5) this._cp |= 1;
    if (t > 0.6 && t < 0.9 && (this._cp & 1)) this._cp |= 2;
    if (prev > 0.8 && t < 0.2) {                       // forward crossing
      if (this._lineDebt > 0) this._lineDebt--;
      else if (this._cp & 2) {
        this._cp = 0;
        this.lastLapTime = this.raceTime - this._lapStart;
        this.lapTimes.push(this.lastLapTime);
        this._lapStart = this.raceTime;
        this.lap++;
        if (this.lap > this.totalLaps) {
          if (!this.finished) {
            this.finished = true; this.finishTime = this.raceTime; this.autopilot = true;
            this._setMood('happy');
            this._emit('finish', { time: this.finishTime, lapTime: this.lastLapTime });
          }
        } else {
          this._emit('lap', { lap: this.lap, lapTime: this.lastLapTime });
          if (this.lap === this.totalLaps) this._emit('finalLap', { lap: this.lap });
        }
      } // else: crossed without completing the checkpoints -> no credit
    } else if (prev < 0.2 && t > 0.8) {
      this._lineDebt++;                                // backwards over the line: must re-cross forward
    }
    this.progress = (this.lap - 1) + t - this._lineDebt;
  }

  // ---------------------------------------------------------------- visuals
  _syncModel(dt) {
    const m = this.model;
    const V = this._vis;
    if (dt > 0) {
      V.driftYaw = damp(V.driftYaw, this.drifting ? -this.driftDir * 0.38 : 0, 9, dt);
      if (this.spinTimer > 0) {
        const p = 1 - this.spinTimer / this._spinDur;
        V.spin = (1 - (1 - p) * (1 - p)) * Math.PI * 2 * (this._spinDur > 1.4 ? 2 : 1);  // one (or two) full turns, easing out
      } else V.spin = 0;
      // pitch: slope + accel squat
      const along = (this.speed - V.lastSpeed) / dt; V.lastSpeed = this.speed;
      V.accPitch = damp(V.accPitch, clamp(-along * 0.004, -0.07, 0.07), 6, dt);
      V.pitch = damp(V.pitch, -Math.atan(this._slope), 8, dt);
      const latAcc = this.speed * this._yawRate;              // + = turning left at speed
      const leanT = this.drifting ? this.driftDir * 0.9 : clamp(-latAcc / 45, -0.7, 0.7);
      V.lean = damp(V.lean, leanT, 7, dt);
      // suspension spring
      V.bounceV += (-220 * V.bounce - 13 * V.bounceV) * dt;
      V.bounce = clamp(V.bounce + V.bounceV * dt, -0.18, 0.18);
      V.scale = damp(V.scale, this.shrinkTimer > 0 ? KART_TUNING.shrinkScale : 1, 7, dt);
    }
    if (!m) return;
    const g = m.group;
    if (g) {
      g.position.copy(this.position);
      g.rotation.order = 'YXZ';
      g.rotation.y = this.yaw + V.driftYaw + V.spin;
      g.rotation.x = V.pitch + V.accPitch;
      g.rotation.z = 0;
      g.scale.setScalar(V.scale);
      g.visible = this._hitGrace > 0 && this.spinTimer <= 0 ? (Math.floor(this._hitGrace * 14) % 2 === 0) : true;
    }
    const star = this.starTimer > 0;
    if (star !== this._starVis) { this._starVis = star; m.setStarMode?.(star); }
    if (dt > 0) {
      const steerVis = this.drifting ? (-this.driftDir * 0.3 + this.steerSmoothed * 0.2) * -1 : this.steerSmoothed * -0.45;
      // setSteer(rad): positive = wheels turned left (rotation about +Y), so negate our +right steer
      m.setSteer?.(steerVis);
      m.setWheelSpin?.(this.speed * dt / 0.34);
      m.setLean?.(clamp(V.lean, -1, 1));
      m.setBodyBounce?.(V.bounce);
      m.update?.(dt);
    }
  }
}
const NO_INPUT = Object.freeze({ throttle: 0, brake: 0, steer: 0, drift: false, useItem: false, lookBack: false });

function getGrid(track, n) {
  if (track.startGrid) return track.startGrid(n);
  if (track.getStartGrid) return track.getStartGrid(n);
  const p = track.points[0];
  return Array.from({ length: n }, () => ({ position: p.clone(), yaw: 0 }));
}

// ---------------------------------------------------------------- kart vs kart
/** Circle-vs-circle separation + impulses weighted by mass (weight stat). Star karts plough through and spin others. */
export function resolveKartCollisions(karts) {
  const n = karts.length;
  for (let i = 0; i < n; i++) karts[i]._allKarts = karts;
  for (let i = 0; i < n; i++) {
    const a = karts[i];
    for (let j = i + 1; j < n; j++) {
      const b = karts[j];
      const ra = a.shrinkTimer > 0 ? 0.55 : 0.9, rb = b.shrinkTimer > 0 ? 0.55 : 0.9;
      const minD = ra + rb;
      const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
      if (Math.abs(b.position.y - a.position.y) > 1.5) continue;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      let d = Math.sqrt(d2), nx, nz;
      if (d < 1e-4) { nx = a.right.x; nz = a.right.z; d = 0; } else { nx = dx / d; nz = dz / d; }
      const aStar = a.starTimer > 0, bStar = b.starTimer > 0;
      const aSmall = a.shrinkTimer > 0, bSmall = b.shrinkTimer > 0;
      if (aStar && !bStar) b.spinOut(1.2);
      if (bStar && !aStar) a.spinOut(1.2);
      if (aSmall && !bSmall && !bStar && !aStar) a.spinOut(0.9);   // tiny karts get flattened by normal ones
      if (bSmall && !aSmall && !aStar && !bStar) b.spinOut(0.9);
      const ma = a.mass * (aStar ? 8 : 1) * (aSmall ? 0.35 : 1);
      const mb = b.mass * (bStar ? 8 : 1) * (bSmall ? 0.35 : 1);
      const inv = 1 / (ma + mb);
      const pen = minD - d;
      a.position.x -= nx * pen * mb * inv; a.position.z -= nz * pen * mb * inv;
      b.position.x += nx * pen * ma * inv; b.position.z += nz * pen * ma * inv;
      const rvn = (b.velocity.x - a.velocity.x) * nx + (b.velocity.z - a.velocity.z) * nz;
      if (rvn < 0) {
        const e = 0.5;
        const jimp = -(1 + e) * rvn / (1 / ma + 1 / mb);
        const shove = 2.0 + ((aStar || bStar) ? 6 : 0);   // arcade sideways pop
        const sa = jimp / ma + shove * mb * inv, sb = jimp / mb + shove * ma * inv;
        a.velocity.x -= sa * nx; a.velocity.z -= sa * nz;
        b.velocity.x += sb * nx; b.velocity.z += sb * nz;
        const intensity = clamp(-rvn / 12, 0, 1);
        if (-rvn > 1.5) {
          if (a._bumpCd <= 0) { a._bumpCd = 0.35; a._emit('bump', { other: b, intensity }); }
          if (b._bumpCd <= 0) { b._bumpCd = 0.35; b._emit('bump', { other: a, intensity }); }
          a._vis.bounceV -= 0.8 * intensity; b._vis.bounceV -= 0.8 * intensity;
        }
      }
    }
  }
  for (const k of karts) if (k.model && k.model.group) k.model.group.position.copy(k.position);
}
