// Turbo Kart — chase camera (Agent PHYS)
// Chase cam with yaw lag + drift swing, speed/boost FOV, shake, intro fly-by (keyframes), look-back, finish orbit.
import * as THREE from 'three';

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
function wrapAngle(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

const _look = new THREE.Vector3();
const _des = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q1 = new THREE.Quaternion();

export const CAMERA_TUNING = {
  dist: 4.6, height: 1.95, lookAhead: 4.5, lookHeight: 0.95,
  fovMin: 68, fovMax: 80,
  cockpitBack: 0.36, cockpitUp: 0.17, cockpitDrop: 1.5, // in-kart camera offsets from the steering wheel
  yawLag: 6.0,          // higher = tighter follow on turns
  driftSwing: 0.5,      // fraction of the drift visual angle / slide the camera swings with
  introSegment: 2.6,    // seconds per keyframe segment
  introBlend: 1.4,      // seconds blending last keyframe into the chase pose
};

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.position = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.lookPoint = new THREE.Vector3();
    this.yaw = 0;
    this.dist = CAMERA_TUNING.dist;
    this.height = CAMERA_TUNING.height;
    this.fov = CAMERA_TUNING.fovMin;
    this.roll = 0;
    this.shakeAmount = 0;
    this._shakeT = 0;
    this._hint = -1;
    this._intro = null;
    this._introDone = true;
    this._orbitKart = null; this._orbitAng = 0;
    this._groundY = 0;
    this._snapped = false;
    this.mode = 'chase';
  }

  // ---------------------------------------------------------------- public API
  /** keyframes: [{pos: Vector3, look: Vector3}], opts.segment seconds per segment */
  setIntro(keyframes, opts = {}) {
    if (!keyframes || !keyframes.length) { this._intro = null; this._introDone = true; return; }
    const pos = keyframes.map(k => (k.pos || k.position).clone());
    const look = keyframes.map(k => (k.look || k.target).clone());
    if (pos.length === 1) { pos.push(pos[0].clone().add(new THREE.Vector3(0, 0.01, 0))); look.push(look[0].clone()); }
    const seg = opts.segment || CAMERA_TUNING.introSegment;
    this._intro = {
      pc: new THREE.CatmullRomCurve3(pos, false, 'centripetal'),
      lc: new THREE.CatmullRomCurve3(look, false, 'centripetal'),
      flyDur: (pos.length - 1) * seg, blend: opts.blend ?? CAMERA_TUNING.introBlend, t: 0,
    };
    this._introDone = false;
  }
  isIntroDone() { return this._introDone; }
  skipIntro() { this._intro = null; this._introDone = true; }
  /** total intro duration in seconds (fly + blend) */
  get introDuration() { return this._intro ? this._intro.flyDur + this._intro.blend : 0; }

  shake(amount = 0.3) { this.shakeAmount = Math.min(1.5, this.shakeAmount + amount); }

  /** start (kart) / stop (null) the cinematic finish orbit */
  setOrbit(kart) {
    this._orbitKart = kart || null;
    if (kart) this._orbitAng = Math.atan2(this.position.x - kart.position.x, this.position.z - kart.position.z);
  }

  snapTo(kart) {
    if (!kart) return;
    this.yaw = kart.yaw;
    this.focus.copy(kart.position);
    this._groundY = kart.position.y;
    this.dist = CAMERA_TUNING.dist; this.height = CAMERA_TUNING.height;
    this.roll = 0; this.shakeAmount = 0; this._hint = -1;
    this.fov = CAMERA_TUNING.fovMin;
    this._chasePose(kart, false, _des, _look);
    this._apply(_des, _look, 0);
    this._snapped = true;
  }
  reset(kart) { this.snapTo(kart); }   // legacy alias

  /** returns true when the intro is finished (always true outside the intro) */
  update(dt, kart, opts = {}) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const lookBack = !!(opts && opts.lookBack);
    if (this._intro && !this._introDone) return this._updateIntro(dt, kart);
    if (!kart) return true;
    if (this._orbitKart) { this._setFP(null); this._updateOrbit(dt, this._orbitKart); return true; }
    if (this.mode === 'cockpit' && kart.model && kart.model.eyeAnchor && !lookBack) { this._updateCockpit(dt, kart); return true; }
    this._setFP(null);
    if (!this._snapped || this.focus.distanceToSquared(kart.position) > 900) { this.snapTo(kart); return true; }

    // yaw: follows heading with lag; swings with drift (visual nose angle + slide direction)
    const vis = kart._vis || {};
    let targetYaw = kart.yaw;
    const vx = kart.velocity ? kart.velocity.x : 0, vz = kart.velocity ? kart.velocity.z : 0;
    const vh = Math.hypot(vx, vz);
    if (vh > 4 && (kart.speed || 0) > 0) {
      const velYaw = Math.atan2(vx, vz);
      targetYaw += wrapAngle(velYaw - kart.yaw) * (kart.drifting ? 0.25 : 0.15);
    }
    targetYaw += (vis.driftYaw || 0) * CAMERA_TUNING.driftSwing;
    const lag = kart.spinTimer > 0 ? 1.2 : CAMERA_TUNING.yawLag;
    this.yaw = wrapAngle(this.yaw + wrapAngle(targetYaw - this.yaw) * (1 - Math.exp(-lag * dt)));

    this.focus.x = damp(this.focus.x, kart.position.x, 30, dt);
    this.focus.z = damp(this.focus.z, kart.position.z, 30, dt);
    this.focus.y = damp(this.focus.y, kart.position.y, kart.grounded === false ? 4 : 9, dt);

    const top = Math.max(1, kart.baseMaxSpeed || 30);
    const sp = clamp(Math.abs(kart.speed || 0) / top, 0, 1.4);
    const boosting = (kart.boostTimer || 0) > 0;
    const small = (kart.shrinkTimer || 0) > 0;
    const far = this.mode === 'far' ? 1.75 : 1;
    this.dist = damp(this.dist, (CAMERA_TUNING.dist * (small ? 0.8 : 1) - 0.4 + sp * 0.5 + (boosting ? 0.45 : 0)) * far, 3, dt);
    this.height = damp(this.height, CAMERA_TUNING.height * (small ? 0.8 : 1) * (far > 1 ? 1.9 : 1), 3, dt);
    const { fovMin, fovMax } = CAMERA_TUNING;
    const fovT = clamp(fovMin + (fovMax - fovMin) * (0.65 * clamp(sp, 0, 1) + (boosting ? 0.5 : 0) + ((kart.starTimer || 0) > 0 ? 0.2 : 0)), fovMin, fovMax);
    this.fov = damp(this.fov, fovT, boosting ? 5 : 2.5, dt);
    this.roll = damp(this.roll, kart.drifting ? -(kart.driftDir || 0) * 0.04 : 0, 4, dt);

    this._chasePose(kart, lookBack, _des, _look);
    this._apply(_des, _look, dt);
    return true;
  }

  // ---------------------------------------------------------------- camera modes
  /** 'chase' (default), 'cockpit' (inside the kart, driver's eyes), 'far' (high, wide). */
  setMode(m) { this.mode = ['chase', 'cockpit', 'far'].includes(m) ? m : 'chase'; this._fpBlend = 0; return this.mode; }
  cycleMode() { const L = ['chase', 'cockpit', 'far']; return this.setMode(L[(L.indexOf(this.mode || 'chase') + 1) % L.length]); }
  _setFP(kart) {
    if (this._fpKart && this._fpKart !== kart) { try { this._fpKart.model.setFirstPerson?.(false); } catch (e) { /* */ } this.camera.near = this._near0 ?? this.camera.near; this.camera.updateProjectionMatrix(); }
    if (kart && this._fpKart !== kart) { this._near0 = this.camera.near; try { kart.model.setFirstPerson?.(true); } catch (e) { /* */ } this.camera.near = 0.04; this.camera.updateProjectionMatrix(); }
    this._fpKart = kart || null;
  }
  _updateCockpit(dt, kart) {
    this._setFP(kart);
    const m = kart.model, cam = this.camera;
    m.group.updateMatrixWorld(true);
    m.group.getWorldQuaternion(_q1);
    if (m.steeringWheelGroup) {
      // onboard-camera framing (like a helmet/chest cam): just behind and above the wheel, wheel in the lower middle
      m.steeringWheelGroup.getWorldPosition(_a);
      _b.set(0, 0, 1).applyQuaternion(_q1); // kart forward
      const sc = m.group.scale.x || 1;
      _des.copy(_a).addScaledVector(_b, -CAMERA_TUNING.cockpitBack * sc);
      _des.y += CAMERA_TUNING.cockpitUp * sc;
      _look.copy(_des).addScaledVector(_b, 10); _look.y -= CAMERA_TUNING.cockpitDrop;
    } else {
      m.eyeAnchor.getWorldPosition(_des);
      _look.set(0, -0.3, 1).applyQuaternion(_q1).multiplyScalar(10).add(_des);
    }
    cam.position.copy(_des);
    cam.up.set(0, 1, 0);
    cam.lookAt(_look);
    const top = Math.max(1, kart.baseMaxSpeed || 30);
    const sp = clamp(Math.abs(kart.speed || 0) / top, 0, 1.4);
    const fovT = 80 + 8 * clamp(sp, 0, 1) + ((kart.boostTimer || 0) > 0 ? 6 : 0);
    this.fov = damp(this.fov, fovT, 3, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    if (this.shakeAmount > 0.002) { const a = this.shakeAmount * 0.04; cam.rotation.x += (Math.random() - 0.5) * a; cam.rotation.y += (Math.random() - 0.5) * a; this.shakeAmount *= Math.exp(-5 * dt); }
    this.position.copy(cam.position); this.focus.copy(kart.position); this.yaw = kart.yaw;
  }

  // ---------------------------------------------------------------- internals
  _chasePose(kart, lookBack, outPos, outLook) {
    const yaw = this.yaw + (lookBack ? Math.PI : 0);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const dist = lookBack ? 5.0 : this.dist;
    outPos.set(this.focus.x - fx * dist, this.focus.y + this.height, this.focus.z - fz * dist);
    const la = CAMERA_TUNING.lookAhead;
    outLook.set(this.focus.x + fx * la, this.focus.y + CAMERA_TUNING.lookHeight, this.focus.z + fz * la);
    this._constrain(kart.track, outPos);
  }

  _constrain(tr, p, dtForGround = 0) {
    if (!tr || !tr.getNearest) return;
    const n = tr.getNearest(p, this._hint);
    if (!n) return;
    this._hint = n.index;
    let wall = tr.wallHalfWidth ? tr.wallHalfWidth(n.index) : n.wall;
    if (!Number.isFinite(wall)) wall = (n.halfWidth || 9) + 5;
    const lim = wall - 0.6;
    if (Math.abs(n.lateral) > lim && n.right) p.addScaledVector(n.right, -Math.sign(n.lateral) * (Math.abs(n.lateral) - lim));
    const gy = Number.isFinite(n.groundY) ? n.groundY : 0;
    if (p.y < gy + 0.9) p.y = gy + 0.9;
  }

  _apply(pos, look, dt) {
    const cam = this.camera;
    this.position.copy(pos);
    this.lookPoint.copy(look);
    cam.position.copy(pos);
    let shRoll = 0;
    if (this.shakeAmount > 0.002 && dt > 0) {
      this._shakeT += dt;
      const t = this._shakeT * 38, a = this.shakeAmount * 0.22;
      cam.position.x += (Math.sin(t * 1.31) + Math.sin(t * 2.7 + 1.1) * 0.5) * a;
      cam.position.y += (Math.sin(t * 1.93 + 0.4) + Math.sin(t * 3.1) * 0.4) * a * 0.7;
      cam.position.z += (Math.cos(t * 1.71) + Math.cos(t * 2.3 + 2) * 0.5) * a;
      shRoll = Math.sin(t * 1.4) * this.shakeAmount * 0.02;
      this.shakeAmount *= Math.exp(-5 * dt);
    } else if (this.shakeAmount <= 0.002) this.shakeAmount = 0;
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    if (this.roll || shRoll) cam.rotateZ(this.roll + shRoll);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }

  _updateIntro(dt, kart) {
    const I = this._intro;
    I.t += dt;
    const u = I.flyDur > 0 ? clamp(I.t / I.flyDur, 0, 1) : 1;
    const e = u < 1 ? (0.5 - 0.5 * Math.cos(u * Math.PI)) * 0.25 + u * 0.75 : 1; // gentle ease, keeps moving
    I.pc.getPoint(e, _a);
    I.lc.getPoint(e, _b);
    let fov = THREE.MathUtils.lerp(55, CAMERA_TUNING.fovMin, smooth(u));
    if (I.t > I.flyDur && kart) {
      // blend into the chase pose behind the kart
      const w = smooth((I.t - I.flyDur) / Math.max(0.01, I.blend));
      this.yaw = kart.yaw; this.focus.copy(kart.position);
      this.dist = CAMERA_TUNING.dist; this.height = CAMERA_TUNING.height;
      this._chasePose(kart, false, _des, _look);
      _a.lerp(_des, w); _b.lerp(_look, w);
      fov = THREE.MathUtils.lerp(fov, CAMERA_TUNING.fovMin, w);
    }
    this.fov = fov;
    this._apply(_a, _b, dt);
    if (I.t >= I.flyDur + (kart ? I.blend : 0)) {
      this._introDone = true; this._intro = null;
      if (kart) this.snapTo(kart);
    }
    return this._introDone;
  }

  _updateOrbit(dt, kart) {
    this._orbitAng += dt * 0.42;
    if (this.focus.distanceToSquared(kart.position) > 900) this.focus.copy(kart.position);
    this.focus.x = damp(this.focus.x, kart.position.x, 10, dt);
    this.focus.y = damp(this.focus.y, kart.position.y, 6, dt);
    this.focus.z = damp(this.focus.z, kart.position.z, 10, dt);
    const r = 7.2, hgt = 2.4 + 0.6 * Math.sin(this._orbitAng * 0.7);
    _des.set(this.focus.x + Math.sin(this._orbitAng) * r, this.focus.y + hgt, this.focus.z + Math.cos(this._orbitAng) * r);
    this._constrain(kart.track, _des);
    // smooth the camera position itself so the switch from chase cam is seamless
    if (dt > 0) _des.set(damp(this.position.x, _des.x, 4, dt), damp(this.position.y, _des.y, 4, dt), damp(this.position.z, _des.z, 4, dt));
    _look.set(this.focus.x, this.focus.y + 0.9, this.focus.z);
    this.fov = damp(this.fov, 58, 2, dt);
    this.roll = damp(this.roll, 0, 4, dt);
    this.yaw = Math.atan2(_look.x - _des.x, _look.z - _des.z);
    this._apply(_des, _look, dt);
  }
}
