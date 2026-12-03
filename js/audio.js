// Turbo Kart — AudioManager (Agent UI)
// 100% synthesized WebAudio: SFX, engine, procedural music with a lookahead scheduler.
// API (ARCH): async init(); play(name, opts?); setEngine(speed01, boosting, drifting); startMusic(trackId);
//             stopMusic(); setMasterVolume(v). Extras: setMuted(b)/toggleMute()/muted, setFinalLap(b),
//             setMuffled(b), stopEngine(), setVolume({music,sfx}).
// Never throws when AudioContext is unavailable: every public method is guarded.

const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);

const dbg = (e) => { try { if (typeof window !== 'undefined' && window.__TK_AUDIO_DEBUG) console.error('[audio]', e); } catch (x) { /* */ } };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const CHORDS = { maj: [0, 4, 7], min: [0, 3, 7], dom7: [0, 4, 7, 10], min7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus: [0, 5, 7], add9: [0, 4, 7, 14] };

// Good-sounding 1-bar rhythms (16 steps; value = length in steps at an onset, 0 = nothing)
const RHYTHMS = [
  [2, 0, 2, 0, 1, 1, 2, 0, 2, 0, 2, 0, 4, 0, 0, 0],
  [3, 0, 0, 1, 2, 0, 2, 0, 3, 0, 0, 1, 4, 0, 0, 0],
  [1, 1, 2, 0, 1, 1, 2, 0, 2, 0, 1, 1, 4, 0, 0, 0],
  [4, 0, 0, 0, 2, 0, 2, 0, 3, 0, 0, 1, 2, 0, 2, 0],
  [2, 0, 1, 1, 2, 0, 1, 1, 2, 0, 2, 0, 2, 0, 2, 0],
  [3, 0, 0, 3, 0, 0, 2, 0, 3, 0, 0, 3, 0, 0, 2, 0],
  [1, 1, 1, 1, 2, 0, 2, 0, 1, 1, 1, 1, 4, 0, 0, 0],
];
const CADENCE = [2, 0, 2, 0, 2, 0, 2, 0, 8, 0, 0, 0, 0, 0, 0, 0];

// Song definitions per theme. prog = [semitones from root, chord] per bar (8 bars).
const SONGS = {
  menu: {
    bpm: 112, root: 60, seed: 11, lead: 'square', leadVol: 0.11, bassType: 'sawtooth', bass: 'octave', pad: true,
    prog: [[0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj'], [5, 'maj'], [7, 'dom7']],
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', arp: false, rA: 4, rB: 1, swing: 0.08,
  },
  sunshine: {
    bpm: 140, root: 67, seed: 21, lead: 'square', leadVol: 0.1, bassType: 'triangle', bass: 'pump', pad: false,
    prog: [[0, 'maj'], [5, 'maj'], [7, 'maj'], [0, 'maj'], [9, 'min'], [5, 'maj'], [7, 'sus'], [7, 'maj']],
    kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: true, arpType: 'square', arpVol: 0.03, rA: 0, rB: 2,
  },
  canyon: {
    bpm: 140, root: 64, seed: 37, lead: 'triangle', leadVol: 0.16, bassType: 'sawtooth', bass: 'gallop', pad: false,
    prog: [[0, 'min'], [-2, 'maj'], [-4, 'maj'], [-5, 'dom7'], [0, 'min'], [-2, 'maj'], [3, 'maj'], [-5, 'dom7']],
    kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', arp: true, arpType: 'triangle', arpVol: 0.035, rA: 5, rB: 3,
  },
  snow: {
    bpm: 136, root: 69, seed: 53, lead: 'sine', bell: true, leadVol: 0.16, bassType: 'triangle', bass: 'walk', pad: true,
    prog: [[0, 'min'], [-4, 'maj'], [3, 'maj'], [-2, 'maj'], [0, 'min'], [-4, 'maj7'], [-2, 'maj'], [-5, 'dom7']],
    kick: 'x.....x...x.....', snare: '....x.......x..x', hat: '..x...x...x...x.', arp: true, arpType: 'sine', arpVol: 0.05, rA: 2, rB: 0,
  },
  neon: {
    bpm: 132, root: 62, seed: 71, lead: 'sawtooth', leadVol: 0.07, bassType: 'sawtooth', bass: 'eighths', pad: true,
    prog: [[0, 'min'], [-4, 'maj'], [-2, 'maj'], [-5, 'maj'], [0, 'min'], [-4, 'maj'], [3, 'maj'], [-2, 'maj']],
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', arp: true, arpType: 'square', arpVol: 0.035, rA: 1, rB: 6, delay: true,
  },
  results: {
    bpm: 100, root: 65, seed: 89, lead: 'square', leadVol: 0.09, bassType: 'triangle', bass: 'walk', pad: true,
    prog: [[0, 'maj7'], [9, 'min7'], [5, 'maj7'], [7, 'dom7'], [0, 'maj7'], [9, 'min7'], [2, 'min7'], [7, 'dom7']],
    kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', arp: false, rA: 3, rB: 4, swing: 0.1,
  },
};

function buildMelody(song) {
  const r = rng(song.seed);
  const makeContour = (n) => { const c = []; let p = 3 + Math.floor(r() * 2); for (let i = 0; i < n; i++) { c.push(p); p += [-2, -1, -1, 1, 1, 2, 0][Math.floor(r() * 7)]; p = clamp(p, 1, 7); } return c; };
  const RA = RHYTHMS[song.rA % RHYTHMS.length], RB = RHYTHMS[song.rB % RHYTHMS.length];
  const cA = makeContour(16), cA2 = makeContour(16), cB = makeContour(16);
  // bars: A A A' cad | B B A cad
  const plan = [[RA, cA], [RA, cA], [RB, cA2], [CADENCE, cA], [RB, cB], [RB, cB], [RA, cA2], [CADENCE, cB]];
  const notes = []; // {bar, step, len, idx}
  plan.forEach(([rh, ct], bar) => {
    let k = 0;
    for (let s = 0; s < 16; s++) {
      if (!rh[s]) continue;
      let idx = ct[k++ % ct.length];
      if (rh === CADENCE && s === 8) idx = (bar === 7 ? 4 : 3);
      notes.push({ bar, step: s, len: rh[s], idx });
    }
  });
  return notes;
}

// =====================================================================================================
// Realistic racing-kart engine: single-cylinder 125cc 2-stroke (Rotax Max / IAME X30 style), direct drive.
//   idle ~2,700 rpm, centrifugal clutch engages ~5,600 rpm, max ~14,800 rpm (boost lets it over-rev to ~16,200).
//   Firing = 1 pulse per revolution -> fundamental = rpm/60 Hz (45..270 Hz).
// Signal chain (all native nodes, no ScriptProcessor/Worklet):
//   periodic-wave pulse osc (rich odd+even harmonics) + half-order osc (2-stroke "4-stroking" burble off-throttle)
//   -> pre gain (amplitude-modulated by low-passed noise = combustion irregularity)
//   -> drive gain -> asymmetric waveshaper (rasp)
//   -> peaking "exhaust chamber" formant (tracks rpm) -> peaking "intake/rasp" formant -> low-pass (opens with load)
//   -> high-pass 32 Hz (removes shaper DC) -> output gain (load dependent)
//   + intake roar: band-passed noise amplitude-modulated by the firing pulse (chuffy), grows with throttle*rpm
//   + lift-off crackle: short band-passed noise pops scheduled after closing the throttle at high rpm
//   + tyre scrub (band-passed noise 1-3 kHz) + squeal (narrow band, wobbling) while drifting; off-road rumble.
// =====================================================================================================
export const KART_ENGINE = { idle: 2700, clutch: 5600, max: 14800, boostMax: 16200 };
// 5-speed gearbox (shifter kart): speed01 at which each gear reaches max rpm, and the rpm the engine drops to after an upshift.
export const GEARS = { top: [0.19, 0.37, 0.56, 0.77, 1.0], shiftRpm: [5600, 9300, 10200, 10900, 11500] };
/** rpm for a given speed in a given gear (1..5); exported so opponents use the same curve */
export function gearRpm(s, g) {
  const E = KART_ENGINE, i = clamp(g, 1, 5) - 1;
  const lo = i === 0 ? 0 : GEARS.top[i - 1], hi = GEARS.top[i];
  const t = clamp((s - lo) / Math.max(1e-3, hi - lo), 0, 1.15);
  return GEARS.shiftRpm[i] + (E.max - GEARS.shiftRpm[i]) * t;
}
export function gearFor(s) { let g = 1; while (g < 5 && s > GEARS.top[g - 1]) g++; return g; }

function shaperCurve(n = 1024) {
  const c = new Float32Array(n), k = 0.18, t0 = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = (Math.tanh(x * 1.6 + k) - t0) / 1.05; }
  return c;
}
function engineWave(ctx, seed, nh = 56, tilt = 0.72) {
  const real = new Float32Array(nh), imag = new Float32Array(nh), r = rng(seed);
  for (let k = 1; k < nh; k++) {
    let a = Math.pow(k, -tilt);
    // exhaust-pulse comb: strong low orders, a bump around the 3rd-4th and 8th-10th harmonics
    a *= 1 + 0.9 * Math.exp(-((k - 3.5) ** 2) / 3) + 0.45 * Math.exp(-((k - 9) ** 2) / 10);
    a *= 0.75 + 0.5 * r();
    const ph = r() * 1.2 + (k % 2 ? 0 : 1.9);
    real[k] = a * Math.cos(ph); imag[k] = a * Math.sin(ph);
  }
  return ctx.createPeriodicWave(real, imag);
}

/** Pure rpm/load model (no audio). step(speed01, throttle|undefined, boosting, dt) -> {rpm, load, rpmN, liftoff} */
export class KartEngineModel {
  constructor() { this.rpm = KART_ENGINE.idle; this.load = 0; this.prevS = 0; this.thIn = 0; this.liftoff = 0; this.prevTh = 0; this.gear = 1; this.shiftT = 0; this.shifted = 0; }
  step(s, throttle, boost, dt) {
    const E = KART_ENGINE;
    let th = throttle;
    if (th == null) { // infer: speed rising/holding = on throttle, falling = lifted
      const ds = (s - this.prevS) / Math.max(dt, 1e-3);
      const want = s > 0.03 && ds > -0.06 ? 1 : 0;
      this.thIn += (want - this.thIn) * (1 - Math.exp(-dt / 0.08));
      th = this.thIn;
    }
    this.prevS = s;
    const ceil = boost ? E.boostMax : E.max;
    // 5-speed gearbox: upshift at the top of each gear (rpm falls back), downshift when slowing
    const prevGear = this.gear;
    if (this.gear < 5 && s > GEARS.top[this.gear - 1] * 0.985) this.gear++;
    else if (this.gear > 1 && s < (this.gear > 2 ? GEARS.top[this.gear - 3] : 0) + (GEARS.top[this.gear - 2] - (this.gear > 2 ? GEARS.top[this.gear - 3] : 0)) * 0.45) this.gear--;
    if (this.gear > prevGear) { this.shiftT = 0.14; this.shifted = 1; }
    this.shiftT = Math.max(0, this.shiftT - dt);
    let target = Math.min(ceil, gearRpm(s, this.gear) * (boost ? 1.06 : 1));
    const floor = E.idle + (E.clutch - E.idle) * clamp(th * 1.4, 0, 1); // centrifugal clutch slip below engagement
    target = Math.max(target, floor);
    const tau = target > this.rpm ? (th > 0.3 ? 0.07 : 0.18) : (th > 0.3 ? 0.1 : 0.16);
    this.rpm += (target - this.rpm) * (1 - Math.exp(-dt / tau));
    const thEff = this.shiftT > 0 ? th * 0.25 : th; // brief throttle cut while shifting
    this.load += (thEff - this.load) * (1 - Math.exp(-dt / (thEff > this.load ? 0.04 : 0.05)));
    if (this.prevTh > 0.5 && th < 0.25 && this.rpm > 6500) this.liftoff = 0.55 + 0.5 * Math.min(1, (this.rpm - 6500) / 7000);
    this.liftoff = Math.max(0, this.liftoff - dt);
    if (th > 0.5) this.liftoff = 0;
    this.prevTh = th;
    const shifted = this.shifted; this.shifted = 0;
    return { rpm: this.rpm, load: this.load, rpmN: clamp((this.rpm - E.idle) / (E.max - E.idle), 0, 1.2), liftoff: this.liftoff, gear: this.gear, shifted };
  }
}

/** The player's engine voice. update(state, t) with state {rpm, load, rpmN, liftoff, speed01, drift, offroad, boost}. */
export class KartEngineSynth {
  constructor(ctx, noiseBuf, dest) {
    this.ctx = ctx; this.noiseBuf = noiseBuf; this.r = rng(4242);
    const g = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const f = (type, freq, q, gain) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = q; if (gain != null) n.gain.value = gain; return n; };
    this.out = g(0); this.out.connect(dest);
    // tonal core
    this.osc = ctx.createOscillator(); this.osc.setPeriodicWave(engineWave(ctx, 1234)); this.osc.frequency.value = KART_ENGINE.idle / 60;
    this.sub = ctx.createOscillator(); this.sub.setPeriodicWave(engineWave(ctx, 777, 24, 0.9)); this.sub.frequency.value = KART_ENGINE.idle / 120;
    this.subG = g(0.2);
    this.pre = g(0.6);
    this.osc.connect(this.pre); this.sub.connect(this.subG); this.subG.connect(this.pre);
    this.drive = g(1.2);
    this.shaper = ctx.createWaveShaper(); this.shaper.curve = shaperCurve(); this.shaper.oversample = '2x';
    this.pk1 = f('peaking', 500, 1.6, 8);   // expansion-chamber / exhaust resonance
    this.pk2 = f('peaking', 2200, 1.2, 5);  // intake + metallic rasp
    this.lp = f('lowpass', 3000, 0.7);
    this.hp = f('highpass', 32, 0.7);
    this.pre.connect(this.drive); this.drive.connect(this.shaper); this.shaper.connect(this.pk1); this.pk1.connect(this.pk2);
    this.pk2.connect(this.lp); this.lp.connect(this.hp); this.hp.connect(this.out);
    // one shared looping noise source for every noisy layer
    this.noise = ctx.createBufferSource(); this.noise.buffer = noiseBuf; this.noise.loop = true;
    // combustion irregularity: slow random amplitude modulation of the core
    this.irrLP = f('lowpass', 22, 0.5); this.irrG = g(0);
    this.noise.connect(this.irrLP); this.irrLP.connect(this.irrG); this.irrG.connect(this.pre.gain);
    // intake roar / exhaust hiss, pulsed by the firing wave
    this.inBP = f('bandpass', 1200, 0.8); this.inG = g(0); this.inAM = g(0);
    this.noise.connect(this.inBP); this.inBP.connect(this.inG); this.inG.connect(this.lp);
    this.osc.connect(this.inAM); this.inAM.connect(this.inG.gain);
    // tyres: scrub + squeal (drift), rumble (off-road), boost whoosh — post engine filters, straight to out bus
    this.tyre = g(1); this.tyre.connect(dest);
    this.scrBP = f('bandpass', 1500, 0.9); this.scrG = g(0);
    this.sqBP = f('bandpass', 1900, 9); this.sqG = g(0);
    this.rumLP = f('lowpass', 260, 0.7); this.rumG = g(0);
    this.bstBP = f('bandpass', 900, 0.7); this.bstG = g(0);
    for (const [a, b] of [[this.scrBP, this.scrG], [this.sqBP, this.sqG], [this.rumLP, this.rumG], [this.bstBP, this.bstG]]) { this.noise.connect(a); a.connect(b); b.connect(this.tyre); }
    const t = ctx.currentTime;
    this.osc.start(t); this.sub.start(t); this.noise.start(t, 0.3);
    this._nextPop = 0; this._wasSilent = true;
  }

  update(st, t) {
    const r = this.r, E = KART_ENGINE;
    const rpmN = clamp(st.rpmN ?? (st.rpm - E.idle) / (E.max - E.idle), 0, 1.2), load = clamp(st.load ?? 1, 0, 1);
    const off = 1 - load;
    // small cycle-to-cycle rpm jitter (more when off-throttle / idling)
    const jit = 1 + (r() - 0.5) * (0.006 + off * 0.012 + (rpmN < 0.1 ? 0.01 : 0));
    const f0 = (st.rpm / 60) * jit;
    const T = 0.025;
    this.osc.frequency.setTargetAtTime(f0, t, T);
    this.sub.frequency.setTargetAtTime(f0 * 0.5, t, T);
    // half-order burble: idle and lift-off ("ring-ding"); gone at full load
    this.subG.gain.setTargetAtTime(0.05 + off * (0.3 + 0.25 * (1 - Math.min(1, rpmN * 1.5))), t, 0.05);
    // irregularity depth (noise lowpassed at 22 Hz has rms ~0.03 -> scale up)
    this.irrG.gain.setTargetAtTime((0.05 + off * 0.18 + (rpmN < 0.12 ? 0.1 : 0)) * 12, t, 0.1);
    this.pre.gain.setTargetAtTime(0.55, t, 0.1);
    this.drive.gain.setTargetAtTime(1.3 + load * 2.0 + rpmN * 0.7, t, 0.04);
    this.pk1.frequency.setTargetAtTime(260 + f0 * 2.2 + rpmN * 300, t, 0.05);
    this.pk1.gain.setTargetAtTime(6 + load * 4, t, 0.05);
    this.pk2.frequency.setTargetAtTime(1500 + rpmN * 2200, t, 0.05);
    this.pk2.gain.setTargetAtTime(2 + load * 6, t, 0.05);
    this.lp.frequency.setTargetAtTime(1300 + rpmN * 2600 + load * (1800 + rpmN * 3200), t, 0.04);
    // intake roar / hiss
    const inV = (0.012 + load * (0.05 + rpmN * 0.09)) * 1.0;
    this.inBP.frequency.setTargetAtTime(600 + rpmN * 2400, t, 0.05);
    this.inG.gain.setTargetAtTime(inV * 0.5, t, 0.04);
    this.inAM.gain.setTargetAtTime(inV * 0.5, t, 0.04);
    // overall level: louder on load, quieter on overrun
    let vol = ((0.085 + rpmN * 0.04) * (0.62 + 0.38 * load) + load * 0.022) * (st.toneMul ?? 1);
    if (this._wasSilent) { this.out.gain.cancelScheduledValues(t); this.out.gain.setValueAtTime(this.out.gain.value, t); this._wasSilent = false; }
    this.out.gain.setTargetAtTime(vol, t, 0.05);
    // lift-off crackle & pops
    if (st.liftoff > 0 && t >= this._nextPop) {
      this._pop(t + 0.005 + r() * 0.02, 0.5 + 0.5 * Math.min(1, st.liftoff));
      this._nextPop = t + 0.04 + r() * 0.14;
    }
    // tyres & surface
    const s = clamp(st.speed01 ?? 0, 0, 1.4);
    const dr = st.drift ? clamp((s - 0.15) * 1.6, 0, 1) : 0;
    this.scrG.gain.setTargetAtTime(dr * (0.09 + 0.03 * r()), t, 0.06);
    this.scrBP.frequency.setTargetAtTime(1100 + s * 900, t, 0.1);
    this.sqG.gain.setTargetAtTime(dr * (0.05 + 0.05 * r()), t, 0.05);
    this.sqBP.frequency.setTargetAtTime(1700 + s * 400 + (r() - 0.5) * 300, t, 0.04);
    this.rumG.gain.setTargetAtTime(st.offroad && s > 0.05 ? 0.12 + s * 0.14 : 0, t, 0.08);
    this.bstG.gain.setTargetAtTime(st.boost ? 0.05 : 0, t, 0.12);
  }

  _pop(t, k) {
    const ctx = this.ctx, r = this.r;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700 + r() * 1600; bp.Q.value = 1.1;
    const g = ctx.createGain(); const v = (0.035 + r() * 0.06) * k, d = 0.018 + r() * 0.035;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(bp); bp.connect(g); g.connect(this.tyre); // engine bus (muffle, sfx volume, mute)
    src.start(t, r() * 1.5); src.stop(t + d + 0.02);
  }

  silence(t) {
    this._wasSilent = true;
    for (const n of [this.out, this.scrG, this.sqG, this.rumG, this.bstG]) n.gain.setTargetAtTime(0, t, 0.08);
  }
}

/** Pool of quiet opponent engine voices (osc -> shaper-free lowpass -> gain -> panner). */
export class OpponentEngines {
  constructor(ctx, dest, n = 3, buf = null) {
    this.ctx = ctx; this.voices = []; this.buf = buf;
    const wave = engineWave(ctx, 999, 40, 0.8);
    for (let i = 0; i < n; i++) {
      const v = { id: null };
      if (buf) { v.osc = ctx.createBufferSource(); v.osc.buffer = buf; v.osc.loop = true; v.osc.playbackRate.value = 0.5; v.isSample = true; }
      else { v.osc = ctx.createOscillator(); v.osc.setPeriodicWave(wave); v.osc.frequency.value = 60; }
      v.lp = ctx.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.frequency.value = 1200; v.lp.Q.value = 0.9;
      v.g = ctx.createGain(); v.g.gain.value = 0;
      v.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      v.osc.connect(v.lp); v.lp.connect(v.g);
      if (v.pan) { v.g.connect(v.pan); v.pan.connect(dest); } else v.g.connect(dest);
      if (v.isSample) v.osc.start(ctx.currentTime, Math.random() * buf.duration); else v.osc.start(ctx.currentTime);
      v.jit = rng(31 + i * 7);
      this.voices.push(v);
    }
  }
  update(list, t) {
    const E = KART_ENGINE;
    const near = list.filter((o) => o && isFinite(o.distance)).sort((a, b) => a.distance - b.distance).slice(0, this.voices.length);
    const used = new Set();
    const assign = near.map((o, k) => { const key = o.id ?? k; let v = this.voices.find((x) => x.id === key && !used.has(x)); if (v) used.add(v); return [o, key, v]; });
    for (const a of assign) if (!a[2]) { const v = this.voices.find((x) => !used.has(x)); if (v) { used.add(v); a[2] = v; v.fresh = true; v.id = a[1]; } }
    for (const v of this.voices) if (!used.has(v)) { v.id = null; v.g.gain.setTargetAtTime(0, t, 0.15); }
    for (const [o, , v] of assign) {
      if (!v) continue;
      const s = clamp(o.speed01 ?? 0, 0, 1.3);
      const rpm = Math.max(E.clutch * 0.9, Math.min(o.boosting ? E.boostMax : E.max, gearRpm(s, gearFor(s)))) * (1 + (v.jit() - 0.5) * 0.01);
      const dop = 340 / (340 - clamp(o.closing || 0, -60, 60));
      const f0 = (rpm / 60) * dop;
      const d = Math.max(1, o.distance);
      const vol = (v.isSample ? 0.45 : 0.07) * (0.55 + 0.45 * s) / (1 + (d / 7) ** 2);
      const cut = 500 + 3000 * (0.4 + 0.6 * s) / (1 + d / 18);
      const P = v.isSample ? v.osc.playbackRate : v.osc.frequency, pv = v.isSample ? clamp(f0 / REC_F0, 0.16, 1.3) : f0;
      if (v.fresh) { P.setValueAtTime(pv, t); v.lp.frequency.setValueAtTime(cut, t); v.fresh = false; }
      P.setTargetAtTime(pv, t, 0.06);
      v.lp.frequency.setTargetAtTime(cut, t, 0.08);
      v.g.gain.setTargetAtTime(vol, t, 0.1);
      if (v.pan) v.pan.pan.setTargetAtTime(clamp((o.pan || 0) * 0.8, -0.9, 0.9), t, 0.1);
    }
  }
  silence(t) { for (const v of this.voices) { v.id = null; v.g.gain.setTargetAtTime(0, t, 0.1); } }
}

// Real recorded kart engine (assets/kart-engine.mp3: seamless loop recorded at ~REC_F0 Hz firing frequency).
// Pitch follows rpm through playbackRate; throttle opens the filter and raises the level.
const ENGINE_SAMPLE_URL = new URL('../assets/kart-engine2.mp3', import.meta.url).href;
const REC_F0 = 238; // measured firing frequency of the loop (~14,300 rpm)
class SampleEngine {
  constructor(ctx, buf, dest) {
    this.ctx = ctx;
    this.src = ctx.createBufferSource(); this.src.buffer = buf; this.src.loop = true;
    this.src.playbackRate.value = 0.3;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 4000; this.lp.Q.value = 0.6;
    this.g = ctx.createGain(); this.g.gain.value = 0;
    this.src.connect(this.lp); this.lp.connect(this.g); this.g.connect(dest);
    this.src.start(ctx.currentTime, Math.random() * buf.duration);
  }
  update(m, t) {
    const rpmN = clamp(m.rpmN ?? 0, 0, 1.2), load = clamp(m.load ?? 1, 0, 1);
    this.w = (this.w || 0) + 0.016; // slow random-ish wobble so the loop never sounds identical
    const wob = 1 + Math.sin(this.w * 1.7) * 0.006 + Math.sin(this.w * 0.43 + 1.3) * 0.009;
    const rate = clamp((m.rpm / 60) / REC_F0 * wob, 0.16, 1.25);
    this.src.playbackRate.setTargetAtTime(rate, t, m.shifted ? 0.012 : 0.03);
    this.lp.frequency.setTargetAtTime(900 + rpmN * 2500 + load * (2500 + rpmN * 9000), t, 0.05);
    const sp = clamp(m.speed01 ?? 0, 0, 1.2);
    const vol = (0.35 + 0.35 * rpmN + 0.4 * sp) * (0.45 + 0.55 * load) * 0.9; // louder as the kart goes faster
    this.g.gain.setTargetAtTime(vol, t, 0.05);
  }
  silence(t) { this.g.gain.setTargetAtTime(0, t, 0.08); }
}

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.volumes = { music: 0.42, sfx: 0.9 };
    this.masterVolume = 1;
    this.muted = false;
    this._last = Object.create(null);
    this._theme = null;
    this._wantTheme = null;
    this._finalLap = false;
    this._tempoMul = 1;
    this._engine = null;
    this._engineLastCall = 0;
    this._timer = null;
    try {
      const saved = JSON.parse(localStorage.getItem('turbokart.audio') || 'null');
      if (saved) {
        if (typeof saved.music === 'number') this.volumes.music = saved.music;
        if (typeof saved.sfx === 'number') this.volumes.sfx = saved.sfx;
        if (typeof saved.master === 'number') this.masterVolume = saved.master;
        this.muted = !!saved.muted;
      }
    } catch (e) { /* ignore */ }
    if (typeof window !== 'undefined') {
      const auto = () => this.unlock();
      try {
        window.addEventListener('pointerdown', auto, { capture: true, passive: true });
        window.addEventListener('keydown', auto, { capture: true });
        window.addEventListener('touchend', auto, { capture: true, passive: true });
        document.addEventListener('visibilitychange', () => {
          if (!this.ctx) return;
          try { if (document.hidden) this.ctx.suspend(); else if (this.unlocked) this.ctx.resume(); } catch (e) { /* */ }
        });
      } catch (e) { /* */ }
    }
  }

  get available() { return !!this.ctx; }

  /** Create/resume the AudioContext. Call from a user gesture (also auto-hooked on first pointer/key). */
  async init() {
    this.unlock();
    try { if (this.ctx && this.ctx.state !== 'running') await this.ctx.resume(); } catch (e) { /* */ }
    return !!this.ctx;
  }

  setMasterVolume(v) {
    this.masterVolume = clamp(Number(v) || 0, 0, 1);
    this._applyMaster(); this._save();
  }
  setMuted(on) { this.muted = !!on; this._applyMaster(); this._save(); return this.muted; }
  toggleMute() { return this.setMuted(!this.muted); }
  mute(on) { return this.setMuted(on); }
  _applyMaster() {
    try { if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05); } catch (e) { /* */ }
  }
  _save() {
    try { localStorage.setItem('turbokart.audio', JSON.stringify({ music: this.volumes.music, sfx: this.volumes.sfx, master: this.masterVolume, muted: this.muted })); } catch (e) { /* */ }
  }

  _init() {
    if (this.ctx || !AC) return !!this.ctx;
    try {
      const ctx = new AC({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.masterVolume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      this.master.connect(comp); comp.connect(ctx.destination);
      this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.volumes.sfx; this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.volumes.music * 0.7;
      this.musicFilter = ctx.createBiquadFilter(); this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 18000;
      this.musicBus.connect(this.musicFilter); this.musicFilter.connect(this.master);
      this.songGain = ctx.createGain(); this.songGain.gain.value = 1; this.songGain.connect(this.musicBus);
      // echo for leads
      this.delay = ctx.createDelay(1.5); this.delay.delayTime.value = 0.32;
      this.delayFb = ctx.createGain(); this.delayFb.gain.value = 0.32;
      this.delayOut = ctx.createGain(); this.delayOut.gain.value = 0.35;
      this.delay.connect(this.delayFb); this.delayFb.connect(this.delay); this.delay.connect(this.delayOut); this.delayOut.connect(this.songGain);
      // noise buffer
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._timer = setInterval(() => this._tick(), 25);
      return true;
    } catch (e) {
      this.ctx = null;
      return false;
    }
  }

  unlock() {
    try {
      if (!this.ctx) this._init();
      if (!this.ctx) return;
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      if (!this.unlocked) {
        this.unlocked = true;
        // iOS: play a silent buffer inside the gesture
        const b = this.ctx.createBuffer(1, 1, 22050); const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0);
        if (this._wantTheme) { const t = this._wantTheme; this._wantTheme = null; this._theme = null; this.startMusic(t); }
      }
    } catch (e) { dbg(e); }
  }

  // ---------- low level helpers ----------
  _out(pan, dest) {
    const target = dest || this.sfxBus;
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(target); return p; }
    return target;
  }

  _tone(o) {
    const ctx = this.ctx; const t = o.t ?? ctx.currentTime; const dur = o.dur ?? 0.15;
    const osc = ctx.createOscillator(); osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.freq, t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t + (o.glide ?? dur));
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain(); const vol = o.vol ?? 0.2; const a = o.attack ?? 0.005; const rel = o.release ?? Math.min(0.12, dur * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
    if (o.sustain !== false) g.gain.setValueAtTime(Math.max(0.0002, vol * (o.sustainLevel ?? 0.8)), t + Math.max(a, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.vibrato) {
      const l = ctx.createOscillator(); l.frequency.value = o.vibrato; const lg = ctx.createGain(); lg.gain.value = o.vibratoDepth ?? 6;
      l.connect(lg); lg.connect(osc.detune); l.start(t); l.stop(t + dur + 0.05);
    }
    if (o.filter) { const f = ctx.createBiquadFilter(); f.type = o.filterType || 'lowpass'; f.frequency.setValueAtTime(o.filter, t); if (o.filterEnd) f.frequency.exponentialRampToValueAtTime(o.filterEnd, t + dur); f.Q.value = o.q ?? 1; node.connect(f); node = f; }
    node.connect(g); g.connect(o.dest || this._out(o.pan));
    if (o.send) g.connect(o.send);
    osc.start(t); osc.stop(t + dur + 0.05);
    return osc;
  }

  _noise(o) {
    const ctx = this.ctx; const t = o.t ?? ctx.currentTime; const dur = o.dur ?? 0.2;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.freq ?? 1000, t); f.Q.value = o.q ?? 1;
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + dur);
    const g = ctx.createGain(); const vol = o.vol ?? 0.2; const a = o.attack ?? 0.003;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.dest || this._out(o.pan));
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  _seq(notes, o = {}) { // notes: [[midi, startOffset, dur]]
    const t0 = this.ctx.currentTime + 0.01;
    for (const [m, st, du] of notes) this._tone({ type: o.type || 'square', freq: mtof(m + (o.transpose || 0)), t: t0 + st, dur: du, vol: o.vol ?? 0.12, pan: o.pan, filter: o.filter, vibrato: o.vibrato });
  }

  // ---------- public SFX ----------
  play(name, opts = {}) {
    try {
      if (!this.ctx || !this.unlocked || this.muted) return;
      if (name === 'itemRoll') name = 'roulette';
      const now = this.ctx.currentTime;
      const minGap = name === 'roulette' ? 0.05 : (name === 'finish' || name === 'finalLap' || name === 'lap' || name === 'win' || name === 'pause') ? 0.9 : 0.03;
      if (this._last[name] && now - this._last[name] < minGap) return;
      this._last[name] = now;
      const v = opts.volume ?? 1; const p = opts.pitch ?? 1; const pan = opts.pan || 0;
      const t = now + 0.005;
      switch (name) {
        case 'blip': case 'menuMove': case 'focus': case 'select':
          this._tone({ type: 'square', freq: 1046 * p, dur: 0.05, vol: 0.06 * v, filter: 3500 }); break;
        case 'confirm': case 'menuSelect':
          this._tone({ type: 'square', freq: 784 * p, t, dur: 0.07, vol: 0.09 * v, filter: 4000 });
          this._tone({ type: 'square', freq: 1175 * p, t: t + 0.06, dur: 0.12, vol: 0.09 * v, filter: 4000 }); break;
        case 'back': case 'menuBack':
          this._tone({ type: 'square', freq: 880 * p, t, dur: 0.06, vol: 0.08 * v, filter: 3000 });
          this._tone({ type: 'square', freq: 587 * p, t: t + 0.06, dur: 0.1, vol: 0.08 * v, filter: 3000 }); break;
        case 'error':
          this._tone({ type: 'square', freq: 180, dur: 0.18, vol: 0.08 * v, filter: 1200 }); break;
        case 'pause':
          this._seq([[76, 0, 0.08], [72, 0.08, 0.14]], { vol: 0.08 * v }); this.setMuffled(true); break;
        case 'unpause':
          this._seq([[72, 0, 0.08], [79, 0.08, 0.14]], { vol: 0.08 * v }); this.setMuffled(false); break;
        case 'countLow': case 'beep':
          this._tone({ type: 'square', freq: 523, dur: 0.32, vol: 0.13 * v, filter: 3000, sustainLevel: 0.9 }); break;
        case 'countHigh': case 'go':
          this._tone({ type: 'square', freq: 1046, dur: 0.75, vol: 0.14 * v, filter: 4000, sustainLevel: 0.9 });
          this._tone({ type: 'sawtooth', freq: 523, dur: 0.75, vol: 0.05 * v, filter: 2000 }); break;
        case 'countdown':
          this.play((opts.n ?? 1) > 0 ? 'countLow' : 'countHigh', opts); break;
        case 'lap':
          this._seq([[72, 0, 0.1], [76, 0.09, 0.1], [79, 0.18, 0.1], [84, 0.27, 0.3]], { vol: 0.1 * v, type: 'square', filter: 5000 }); break;
        case 'finalLap':
          this._seq([[67, 0, 0.12], [67, 0.13, 0.12], [67, 0.26, 0.12], [72, 0.4, 0.5], [71, 0.95, 0.1], [72, 1.06, 0.1], [76, 1.17, 0.5]], { vol: 0.1 * v, type: 'square', filter: 4500, vibrato: 6 });
          this._seq([[48, 0, 0.36], [48, 0.4, 0.5], [55, 0.95, 0.7]], { vol: 0.09 * v, type: 'triangle' }); break;
        case 'finish':
          this._seq([[72, 0, 0.14], [76, 0.14, 0.14], [79, 0.28, 0.14], [84, 0.42, 0.3], [79, 0.74, 0.14], [84, 0.88, 0.9]], { vol: 0.1 * v, type: 'square', filter: 5000, vibrato: 5 });
          this._seq([[76, 0.42, 0.3], [76, 0.88, 0.9]], { vol: 0.06 * v, type: 'sawtooth', filter: 3000 });
          this._seq([[48, 0, 0.4], [43, 0.42, 0.3], [48, 0.88, 0.9]], { vol: 0.1 * v, type: 'triangle' });
          this._noise({ t: t + 0.88, dur: 1.2, type: 'highpass', freq: 5000, vol: 0.05 * v }); break;
        case 'lose':
          this._seq([[67, 0, 0.3], [66, 0.32, 0.3], [65, 0.64, 0.3], [64, 0.96, 1.0]], { vol: 0.09 * v, type: 'sawtooth', filter: 1400, vibrato: 5 });
          this._seq([[43, 0, 0.3], [42, 0.32, 0.3], [41, 0.64, 0.3], [40, 0.96, 1.0]], { vol: 0.1 * v, type: 'triangle' }); break;
        case 'win': case 'cheer': {
          this._seq([[72, 0, 0.12], [72, 0.12, 0.12], [72, 0.24, 0.12], [77, 0.36, 0.5], [81, 0.86, 0.2], [84, 1.06, 1.0]], { vol: 0.1 * v, type: 'square', filter: 5000, vibrato: 5 });
          for (let i = 0; i < 10; i++) this._noise({ t: t + i * 0.12, dur: 0.6, type: 'bandpass', freq: 1200 + Math.random() * 1800, q: 0.6, vol: 0.03 * v });
          break; }
        case 'boost': case 'boostPad':
          this._noise({ dur: 0.7, type: 'bandpass', freq: 500, freqEnd: 3500, q: 1.5, vol: 0.22 * v, pan });
          this._tone({ type: 'sawtooth', freq: 120, freqEnd: 420, dur: 0.6, vol: 0.06 * v, filter: 1500, pan }); break;
        case 'miniTurbo': {
          const lvl = clamp(opts.level ?? 1, 1, 3);
          for (let i = 0; i < lvl + 1; i++) this._noise({ t: t + i * 0.05, dur: 0.06, type: 'bandpass', freq: 900 + i * 300, q: 2, vol: 0.2 * v, pan });
          this._tone({ type: 'sawtooth', freq: 200 + lvl * 80, freqEnd: 600 + lvl * 200, dur: 0.35 + lvl * 0.1, vol: 0.06 * v, filter: 2500, pan });
          this._noise({ t: t + 0.05, dur: 0.4 + lvl * 0.15, type: 'bandpass', freq: 700, freqEnd: 3000, q: 1.2, vol: 0.15 * v, pan });
          break; }
        case 'driftLevel': {
          const lvl = clamp(opts.level ?? 1, 1, 3);
          this._tone({ type: 'sine', freq: [0, 1200, 1500, 1900][lvl], dur: 0.1, vol: 0.07 * v, pan }); break; }
        case 'hop': case 'driftStart': case 'drift':
          this._tone({ type: 'sine', freq: 180, freqEnd: 90, dur: 0.12, vol: 0.12 * v, pan });
          this._noise({ dur: 0.12, type: 'bandpass', freq: 2200, q: 3, vol: 0.06 * v, pan }); break;
        case 'land':
          this._tone({ type: 'sine', freq: 120, freqEnd: 50, dur: 0.16, vol: 0.18 * v, pan });
          this._noise({ dur: 0.1, type: 'lowpass', freq: 600, vol: 0.12 * v, pan }); break;
        case 'itemBox':
          this._seq([[84, 0, 0.08], [88, 0.05, 0.08], [91, 0.1, 0.08], [96, 0.15, 0.2]], { vol: 0.06 * v, type: 'triangle', pan });
          this._noise({ dur: 0.25, type: 'highpass', freq: 6000, vol: 0.08 * v, pan }); break;
        case 'roulette':
          this._tone({ type: 'square', freq: 1500 + Math.random() * 400, dur: 0.03, vol: 0.035 * v, filter: 4000, sustain: false }); break;
        case 'itemGet':
          this._seq([[79, 0, 0.07], [91, 0.06, 0.18]], { vol: 0.08 * v, type: 'square', filter: 5000 }); break;
        case 'throw':
          this._noise({ dur: 0.25, type: 'bandpass', freq: 800, freqEnd: 2500, q: 2, vol: 0.12 * v, pan }); break;
        case 'banana':
          this._tone({ type: 'sine', freq: 300, freqEnd: 120, dur: 0.18, vol: 0.12 * v, pan });
          this._noise({ dur: 0.12, type: 'lowpass', freq: 900, vol: 0.08 * v, pan }); break;
        case 'hit': case 'spin':
          this._noise({ dur: 0.35, type: 'lowpass', freq: 2500, freqEnd: 300, vol: 0.3 * v, pan });
          this._tone({ type: 'square', freq: 220, freqEnd: 60, dur: 0.4, vol: 0.08 * v, filter: 1200, pan });
          if (name === 'spin') this._tone({ type: 'sine', freq: 700, freqEnd: 300, dur: 0.6, vol: 0.06 * v, vibrato: 14, vibratoDepth: 80, pan });
          break;
        case 'explosion':
          this._noise({ dur: 1.0, type: 'lowpass', freq: 3000, freqEnd: 120, vol: 0.45 * v, pan, attack: 0.002 });
          this._tone({ type: 'sine', freq: 110, freqEnd: 30, dur: 0.8, vol: 0.35 * v, pan }); break;
        case 'wall': case 'hitWall': {
          const k = clamp(opts.intensity ?? 0.6, 0.15, 1);
          this._noise({ dur: 0.18, type: 'lowpass', freq: 900, vol: 0.25 * v * k, pan });
          this._tone({ type: 'sine', freq: 90, freqEnd: 45, dur: 0.2, vol: 0.3 * v * k, pan }); break; }
        case 'bump':
          this._tone({ type: 'sine', freq: 140, freqEnd: 70, dur: 0.12, vol: 0.18 * v, pan });
          this._noise({ dur: 0.08, type: 'lowpass', freq: 1500, vol: 0.1 * v, pan }); break;
        case 'star': this._starJingle(opts.duration ?? 7, v); break;
        case 'starStop': this._stopStar(); break;
        case 'lightning':
          this._noise({ dur: 0.7, type: 'highpass', freq: 2000, freqEnd: 300, vol: 0.3 * v });
          this._tone({ type: 'sawtooth', freq: 1600, freqEnd: 80, dur: 0.7, vol: 0.08 * v, vibrato: 30, vibratoDepth: 300 });
          this._tone({ type: 'sine', freq: 70, freqEnd: 35, dur: 0.9, vol: 0.3 * v, t: t + 0.05 }); break;
        case 'shrink':
          this._tone({ type: 'square', freq: 900, freqEnd: 200, dur: 0.5, vol: 0.06 * v, filter: 2500, vibrato: 20, vibratoDepth: 60 }); break;
        case 'shield':
          this._tone({ type: 'sine', freq: 400, freqEnd: 1200, dur: 0.5, vol: 0.1 * v, vibrato: 12, vibratoDepth: 40 });
          this._tone({ type: 'triangle', freq: 800, freqEnd: 2400, dur: 0.5, vol: 0.04 * v }); break;
        case 'positionUp': this._tone({ type: 'square', freq: 988, freqEnd: 1318, dur: 0.12, vol: 0.05 * v, filter: 4000 }); break;
        case 'positionDown': this._tone({ type: 'square', freq: 660, freqEnd: 440, dur: 0.12, vol: 0.04 * v, filter: 3000 }); break;
        case 'wrongWay': this._seq([[70, 0, 0.12], [65, 0.14, 0.2]], { vol: 0.07 * v, type: 'square', filter: 2500 }); break;
        case 'whoosh': this._noise({ dur: 0.5, type: 'bandpass', freq: 400, freqEnd: 2000, q: 1, vol: 0.12 * v }); break;
        case 'pop': this._tone({ type: 'sine', freq: 600 * p, freqEnd: 1200 * p, dur: 0.08, vol: 0.12 * v }); break;
        default: break; // unknown: silent
      }
    } catch (e) { dbg(e); }
  }

  _starJingle(duration, v) {
    this._stopStar();
    const ctx = this.ctx; const g = ctx.createGain(); g.gain.value = 0.07 * v; g.connect(this.sfxBus); this._starGain = g;
    const seq = [72, 76, 79, 84, 79, 76, 74, 77, 81, 86, 81, 77];
    const step = 0.085; const n = Math.floor(duration / step); const t0 = ctx.currentTime + 0.02;
    for (let i = 0; i < n; i++) this._tone({ type: 'square', freq: mtof(seq[i % seq.length] + (Math.floor(i / 24) % 2 ? 2 : 0)), t: t0 + i * step, dur: step * 0.9, vol: 1, dest: g, filter: 4000, sustain: false });
    this._starTimer = setTimeout(() => this._stopStar(), duration * 1000 + 200);
  }
  _stopStar() {
    if (this._starTimer) clearTimeout(this._starTimer);
    if (this._starGain) { try { const g = this._starGain; g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); setTimeout(() => { try { g.disconnect(); } catch (e) { /* */ } }, 400); } catch (e) { /* */ } }
    this._starGain = null;
  }

  // ---------- engine (realistic 125cc 2-stroke racing kart, see KartEngineSynth below) ----------
  _buildEngine() {
    const ctx = this.ctx;
    this._engineBus = ctx.createBiquadFilter(); // pause muffling for engine/opponents
    this._engineBus.type = 'lowpass'; this._engineBus.frequency.value = 20000; this._engineBus.Q.value = 0.5;
    this._engineBus.connect(this.sfxBus);
    this._engine = new KartEngineSynth(ctx, this.noiseBuf, this._engineBus);
    this._engineModel = new KartEngineModel();
    this._opp = null;
    if (!this._sampleReq) {
      this._sampleReq = fetch(ENGINE_SAMPLE_URL).then((r) => r.arrayBuffer()).then((ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
        .then((buf) => { this._engineBuf = buf; this._sample = new SampleEngine(ctx, buf, this._engineBus); if (this._opp) this._opp.silence(ctx.currentTime); this._opp = null; })
        .catch((e) => dbg(e));
    } else if (this._engineBuf && !this._sample) this._sample = new SampleEngine(ctx, this._engineBuf, this._engineBus);
  }

  /** setEngine(speed01, boosting, drifting, throttle?) — also accepts setEngine(speed01, {boosting, drifting, offroad, throttle}).
   *  throttle (0..1) is optional: when omitted, load is inferred from the speed trend (lift-off when slowing). */
  setEngine(speed01, boosting = false, drifting = false, throttle) {
    try {
      if (!this.ctx || !this.unlocked) return;
      let state;
      if (boosting && typeof boosting === 'object') {
        state = boosting;
        // legacy: setEngine(0, {}) from menus means "engine off"
        if (Object.keys(state).length === 0 && !speed01) { this.stopEngine(); return; }
      } else state = { boosting: !!boosting, drifting: !!drifting, throttle };
      if (speed01 == null) { this.stopEngine(); return; }
      if (!this._engine) this._buildEngine();
      const now = performance.now();
      const dt = clamp((now - (this._engineLastCall || now)) / 1000 || 1 / 60, 1 / 240, 0.1);
      this._engineLastCall = now;
      const s = clamp(Math.abs(speed01 || 0), 0, 1.4);
      const th = (typeof state.throttle === 'number' && isFinite(state.throttle)) ? clamp(state.throttle, 0, 1) : undefined;
      const m = this._engineModel.step(s, th, !!state.boosting, dt);
      const E = KART_ENGINE; const rpmN = clamp(m.rpmN ?? (m.rpm - E.idle) / (E.max - E.idle), 0, 1.2);
      if (this._sample) this._sample.update({ ...m, rpmN, speed01: s }, this.ctx.currentTime);
      if (m.shifted && this._engine && this._engine._pop) { try { this._engine._pop(this.ctx.currentTime + 0.01, 0.35); } catch (e) { /* */ } }
      this._engine.update({ ...m, speed01: s, drift: state.drifting ? 1 : 0, offroad: state.offroad ? 1 : 0, boost: state.boosting ? 1 : 0, toneMul: this._sample ? 0 : 1 }, this.ctx.currentTime);
    } catch (e) { dbg(e); }
  }

  /** Opponent engines: list of {distance (m), speed01, id?, pan? (-1..1), closing? (m/s, + = approaching)}.
   *  The 3 nearest are mixed in, quieter and duller with distance, with a gentle doppler shift. Call at ~10 Hz. */
  setOpponents(list) {
    try {
      if (!this.ctx || !this.unlocked || !Array.isArray(list)) return;
      if (!this._engine) this._buildEngine();
      if (!this._opp) this._opp = new OpponentEngines(this.ctx, this._engineBus, 3, this._engineBuf);
      this._oppLastCall = performance.now();
      this._opp.update(list, this.ctx.currentTime);
    } catch (e) { dbg(e); }
  }

  /** Helper for the game loop: opponent list from Kart objects (positions/velocities relative to the player). */
  static opponentsFrom(player, karts) {
    const out = [];
    if (!player || !player.position || !karts) return out;
    const p = player.position, yaw = player.yaw || 0, rx = -Math.cos(yaw), rz = Math.sin(yaw), pv = player.velocity;
    for (const k of karts) {
      if (k === player || !k.position) continue;
      const dx = k.position.x - p.x, dz = k.position.z - p.z, d = Math.hypot(dx, dz) || 1e-3;
      if (d > 90) continue;
      const ux = dx / d, uz = dz / d;
      const closing = (k.velocity && pv) ? -((k.velocity.x - pv.x) * ux + (k.velocity.z - pv.z) * uz) : 0;
      out.push({ id: k, distance: d, speed01: clamp(Math.abs(k.speed || 0) / (k.maxSpeed || 30), 0, 1.2), pan: ux * rx + uz * rz, closing, boosting: (k.boostTimer || 0) > 0 });
    }
    return out;
  }

  stopEngine() {
    try {
      if (!this._engine) return; const t = this.ctx.currentTime;
      this._engine.silence(t);
      if (this._sample) this._sample.silence(t);
      if (this._opp) this._opp.silence(t);
    } catch (e) { /* */ }
  }

  // ---------- music ----------
  startMusic(theme) {
    try {
      const ALIAS = { frost: 'snow', ice: 'snow', desert: 'canyon', city: 'neon', synth: 'neon', podium: 'results', cupEnd: 'results' };
      if (ALIAS[theme]) theme = ALIAS[theme];
      if (!SONGS[theme]) theme = 'sunshine';
      if (!this.ctx || !this.unlocked) { this._wantTheme = theme; return; }
      if (this._theme === theme && this._song) return;
      const ctx = this.ctx; const t = ctx.currentTime;
      if (this._song) { // fade the old song out
        const old = this.songGain; old.gain.setTargetAtTime(0, t, 0.12); setTimeout(() => { try { old.disconnect(); } catch (e) { /* */ } }, 1200);
        this.songGain = ctx.createGain(); this.songGain.connect(this.musicBus);
        this.delayOut.disconnect(); this.delayOut.connect(this.songGain);
      }
      this.songGain.gain.cancelScheduledValues(t); this.songGain.gain.setValueAtTime(0.0001, t); this.songGain.gain.exponentialRampToValueAtTime(1, t + 0.4);
      const song = SONGS[theme];
      this._theme = theme; this._song = song; this._melody = song._mel || (song._mel = buildMelody(song));
      this._step = 0; this._nextTime = t + 0.12; this._finalLap = false; this._tempoMul = 1;
      this.delay.delayTime.value = (60 / song.bpm) * 0.75;
      this.delayOut.gain.value = song.delay ? 0.45 : 0.22;
    } catch (e) { dbg(e); }
  }

  stopMusic() {
    try {
      this._wantTheme = null;
      if (!this.ctx || !this._song) { this._theme = null; this._song = null; return; }
      const old = this.songGain; old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      setTimeout(() => { try { old.disconnect(); } catch (e) { /* */ } }, 1200);
      this.songGain = this.ctx.createGain(); this.songGain.connect(this.musicBus);
      this.delayOut.disconnect(); this.delayOut.connect(this.songGain);
      this._song = null; this._theme = null;
    } catch (e) { /* */ }
  }

  setFinalLap(on) {
    on = !!on; if (on === this._finalLap) return;
    this._finalLap = on; this._tempoMul = on ? 1.14 : 1;
  }

  setMuffled(on) {
    try {
      if (!this.ctx) return;
      this.musicFilter.frequency.setTargetAtTime(on ? 900 : 18000, this.ctx.currentTime, 0.1);
      if (this._engineBus) this._engineBus.frequency.setTargetAtTime(on ? 700 : 20000, this.ctx.currentTime, 0.1);
    } catch (e) { /* */ }
  }

  setVolume({ music, sfx } = {}) {
    if (typeof music === 'number') this.volumes.music = clamp(music, 0, 1);
    if (typeof sfx === 'number') this.volumes.sfx = clamp(sfx, 0, 1);
    try {
      if (!this.ctx) return; const t = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(this.volumes.music * 0.7, t, 0.05);
      this.sfxBus.gain.setTargetAtTime(this.volumes.sfx, t, 0.05);
    } catch (e) { /* */ }
  }


  _tick() {
    try {
      const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
      // engine auto-fade when the game stops calling setEngine (menus)
      if (this._engine && performance.now() - this._engineLastCall > 300 && !this._engineIdle) { this.stopEngine(); this._engineIdle = true; }
      if (performance.now() - this._engineLastCall < 300) this._engineIdle = false;
      if (this._opp && performance.now() - (this._oppLastCall || 0) > 600 && !this._oppIdle) { this._opp.silence(ctx.currentTime); this._oppIdle = true; }
      if (performance.now() - (this._oppLastCall || 0) < 600) this._oppIdle = false;
      if (!this._song) return;
      if (this._nextTime < ctx.currentTime - 0.3) this._nextTime = ctx.currentTime + 0.05; // recovered from a stall
      while (this._nextTime < ctx.currentTime + 0.14) {
        this._playStep(this._step, this._nextTime);
        const spb = 60 / (this._song.bpm * this._tempoMul) / 4;
        this._nextTime += spb; this._step++;
      }
    } catch (e) { dbg(e); }
  }

  _playStep(step, t) {
    const S = this._song; const dest = this.songGain; const spb = 60 / (S.bpm * this._tempoMul) / 4;
    const s16 = step % 16; const bar = Math.floor(step / 16) % 8; const loop = Math.floor(step / 128);
    if (S.swing && s16 % 2 === 1) t += spb * S.swing;
    const [rootOff, q] = S.prog[bar]; const chord = CHORDS[q]; const root = S.root + rootOff;
    const intro = loop === 0 && bar < 1; // gentle 1 bar intro: no lead
    // drums
    if (S.kick[s16] === 'x') {
      const o = this.ctx.createOscillator(); const g = this.ctx.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.25);
    }
    if (S.snare[s16] === 'x') {
      this._noise({ t, dur: 0.16, type: 'bandpass', freq: 1800, q: 0.7, vol: 0.16, dest });
      this._tone({ t, type: 'triangle', freq: 190, freqEnd: 140, dur: 0.08, vol: 0.12, dest });
    }
    if (S.hat[s16] === 'x') this._noise({ t, dur: 0.04, type: 'highpass', freq: 8000, vol: s16 % 4 === 2 ? 0.07 : 0.045, dest });
    if (this._finalLap && s16 % 2 === 1 && S.hat[s16] !== 'x') this._noise({ t, dur: 0.03, type: 'highpass', freq: 9000, vol: 0.03, dest });
    // bass
    const bm = root - 24 + (rootOff > 6 ? -12 : 0);
    let bn = null; let bl = 2;
    switch (S.bass) {
      case 'octave': if (s16 % 2 === 0) { bn = (s16 / 2) % 2 ? bm + 12 : bm; bl = 1.6; } break;
      case 'pump': if (s16 % 2 === 0) { bn = s16 === 14 ? bm + 7 : bm; bl = 1.5; } break;
      case 'gallop': if ([0, 3, 4, 8, 11, 12].includes(s16)) { bn = s16 === 12 ? bm + 7 : bm; bl = 1.4; } break;
      case 'walk': if (s16 % 4 === 0) { bn = bm + [0, chord[1], chord[2], 12][s16 / 4]; bl = 3.5; } break;
      case 'eighths': if (s16 % 2 === 0) { bn = s16 >= 12 ? bm + 12 : bm; bl = 1.3; } break;
      default: if (s16 % 4 === 0) bn = bm;
    }
    if (bn !== null) this._tone({ t, type: S.bassType, freq: mtof(bn), dur: spb * bl, vol: S.bassType === 'sawtooth' ? 0.11 : 0.2, filter: S.bassType === 'sawtooth' ? 700 : 2000, filterEnd: 250, q: 3, dest });
    // pad
    if (S.pad && s16 === 0) {
      for (const iv of chord.slice(0, 3)) {
        this._tone({ t, type: 'sawtooth', freq: mtof(root - 12 + iv), dur: spb * 16, vol: 0.022, attack: 0.15, release: 0.4, filter: 1200, detune: 7, dest });
        this._tone({ t, type: 'sawtooth', freq: mtof(root - 12 + iv), dur: spb * 16, vol: 0.016, attack: 0.15, release: 0.4, filter: 1200, detune: -7, dest });
      }
    }
    // arpeggio
    if (S.arp && !intro) {
      const pat = [0, 1, 2, 1, 0, 1, 2, 3];
      const tones = [...chord, 12]; const n = tones[pat[s16 % 8] % tones.length];
      this._tone({ t, type: S.arpType, freq: mtof(root + n + (s16 >= 8 ? 12 : 0)), dur: spb * 0.9, vol: S.arpVol, filter: 3500, dest, sustain: false });
    }
    // lead melody
    if (!intro) {
      for (const nt of this._melody) {
        if (nt.bar !== bar || nt.step !== s16) continue;
        const ladder = []; for (let o = 0; o < 3; o++) for (const iv of chord) ladder.push(root + iv + o * 12 - 12);
        ladder.sort((a, b) => a - b);
        const m = ladder[clamp(nt.idx + 2, 0, ladder.length - 1)];
        const dur = spb * nt.len * 0.92;
        this._tone({ t, type: S.lead, freq: mtof(m), dur, vol: S.leadVol, filter: S.lead === 'sawtooth' ? 2600 : 5000, vibrato: nt.len >= 3 ? 5.5 : 0, vibratoDepth: 12, dest, send: this.delay, attack: 0.008 });
        if (S.bell) this._tone({ t, type: 'sine', freq: mtof(m + 12), dur: dur * 0.8, vol: S.leadVol * 0.35, dest, sustain: false });
        if (S.lead === 'sawtooth') this._tone({ t, type: 'sawtooth', freq: mtof(m), detune: 10, dur, vol: S.leadVol * 0.7, filter: 2600, dest });
      }
    }
  }
}

export default AudioManager;
