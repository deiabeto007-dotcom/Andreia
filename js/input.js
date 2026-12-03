// Turbo Kart — InputManager (Agent UI)
// Keyboard + Gamepad API + on-screen multitouch controls (phones/tablets).
// getInput() -> { throttle 0..1, brake 0..1, steer -1..1 (+ = right), drift (held), useItem (edge: true for ONE call),
//                 lookBack, pause (edge, extra) }
// constructor(uiOrRoot): pass the UI instance (preferred — links pause/auto-accel/touch visibility) or the #ui element.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const SVG = {
  drift: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 22c6 0 8-12 16-12h6" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M23 6l5 4-5 4" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="25" r="2.4" fill="currentColor"/><circle cx="11" cy="26.5" r="1.6" fill="currentColor" opacity=".6"/></svg>',
  gas: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 6l11 10L8 26z" fill="currentColor"/><path d="M18 6l9 10-9 10" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity=".7"/></svg>',
  brake: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 26V8M8 16l8-8 8 8" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" transform="rotate(180 16 16)"/></svg>',
  look: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 16s5-8 13-8 13 8 13 8-5 8-13 8S3 16 3 16z" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="16" cy="16" r="4" fill="currentColor"/></svg>',
  item: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="5" width="22" height="22" rx="6" fill="none" stroke="currentColor" stroke-width="3"/><path d="M12.5 12.5a3.6 3.6 0 1 1 5 3.3c-1 .5-1.5 1.1-1.5 2.2" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><circle cx="16" cy="22.2" r="1.8" fill="currentColor"/></svg>',
};

export class InputManager {
  constructor(uiOrRoot) {
    const isEl = uiOrRoot && typeof uiOrRoot === 'object' && uiOrRoot.nodeType === 1;
    this.ui = isEl ? null : (uiOrRoot || null);
    this.root = isEl ? uiOrRoot : (this.ui?.root || document.getElementById('ui') || document.body);
    if (this.ui) this.ui.input = this;
    this.keys = new Set();
    this._itemQueued = false;
    this._pauseQueued = false;
    this._padPrev = [];
    this.touch = { steer: 0, steerId: null, gas: false, brake: false, drift: false, look: false, left: false, right: false };
    this._btnPointers = new Map(); // pointerId -> button name
    this.lastSource = 'keyboard';
    this._touchVisible = false;
    this.autoAccelDefault = true;
    let coarse = false;
    try { coarse = matchMedia('(pointer: coarse)').matches || (('ontouchstart' in window) && navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches); } catch (e) { /* */ }
    this._isTouch = false;
    this._bindKeyboard();
    this._buildTouch();
    this.isTouch = coarse;
    if (coarse) this.lastSource = 'touch';
    this._bindGlobal();
  }

  get isTouch() { return this._isTouch; }
  set isTouch(v) {
    this._isTouch = !!v;
    document.documentElement.classList.toggle('is-touch', this._isTouch);
    this.root?.classList?.toggle('touch', this._isTouch);
    try { this.ui?._onTouchModeChange?.(this._isTouch); } catch (e) { /* */ }
  }

  /** Auto-accelerate on touch (default ON). Stored in ui.settings.autoAccel when a UI is linked. */
  get autoAccel() {
    const s = this.ui?.settings;
    return s && typeof s.autoAccel === 'boolean' ? s.autoAccel : this.autoAccelDefault;
  }
  set autoAccel(v) {
    if (this.ui?.settings) { this.ui.settings.autoAccel = !!v; this.ui._saveSettings?.(); } else this.autoAccelDefault = !!v;
    this._syncGasButton();
  }

  /** Show/hide on-screen controls (they only ever appear on touch devices). */
  setTouchVisible(on) {
    this._touchVisible = !!on;
    if (this.touchEl) this.touchEl.classList.toggle('on', this._touchVisible);
    if (!on) this._releaseTouch();
    this._syncGasButton();
  }

  // ---------- keyboard ----------
  _bindKeyboard() {
    const isTyping = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
    this._onKeyDown = (e) => {
      if (isTyping(e)) return;
      const k = e.code || e.key;
      if (!this.keys.has(k)) {
        if (['KeyE', 'KeyX', 'ControlLeft', 'ControlRight', 'Enter', 'NumpadEnter', 'KeyK'].includes(k) && this._racing()) this._itemQueued = true;
        if ((k === 'Escape' || k === 'KeyP') && this._racing()) { this._requestPause(); e.preventDefault(); }
      }
      this.keys.add(k);
      this.lastSource = 'keyboard';
      if (this._racing() && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    };
    this._onKeyUp = (e) => { this.keys.delete(e.code || e.key); };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  _racing() {
    const ui = this.ui; if (!ui) return true;
    return !!ui.hudVisible && !ui.menuActive && !ui.paused;
  }

  _requestPause() {
    this.reset();
    if (this.ui && typeof this.ui.requestPause === 'function') { try { this.ui.requestPause(); } catch (e) { console.warn(e); } }
    else this._pauseQueued = true;
  }

  // ---------- global guards (no zoom / scroll / context menu) ----------
  _bindGlobal() {
    const prevent = (e) => e.preventDefault();
    document.addEventListener('gesturestart', prevent, { passive: false });
    document.addEventListener('gesturechange', prevent, { passive: false });
    document.addEventListener('dblclick', prevent, { passive: false });
    document.addEventListener('contextmenu', (e) => { if (!(e.target && e.target.tagName === 'INPUT')) e.preventDefault(); });
    window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    document.addEventListener('touchmove', (e) => {
      if (e.touches.length > 1) { e.preventDefault(); return; }
      let n = e.target; // allow scrolling inside explicitly scrollable panels only
      while (n && n !== document.body) { if (n.classList && n.classList.contains('scrollable')) return; n = n.parentNode; }
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.lastSource = 'touch'; if (!this._isTouch) this.isTouch = true; }
    }, { capture: true, passive: true });
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.reset(); if (this._racing()) this._requestPause(); }
    });
  }

  // ---------- touch controls ----------
  _buildTouch() {
    const el = document.createElement('div');
    el.className = 'touch-controls';
    el.innerHTML = `
      <div class="tc-steer" data-tc="steer" aria-label="Arraste para virar">
        <div class="tc-hint"><i>◀</i><span>ARRASTE</span><i>▶</i></div>
        <div class="tc-stick"><div class="tc-base"></div><div class="tc-knob"></div></div>
      </div>
      <div class="tc-buttons">
        <button class="tc-btn tc-item" data-tc="item" aria-label="Usar item">${SVG.item}<b>ITEM</b></button>
        <button class="tc-btn tc-drift" data-tc="drift" aria-label="Drift (segure)">${SVG.drift}<b>DRIFT</b></button>
        <button class="tc-btn tc-brake" data-tc="brake" aria-label="Freio / ré">${SVG.brake}<b>FREIO</b></button>
        <button class="tc-btn tc-gas" data-tc="gas" aria-label="Acelerar">${SVG.gas}<b>ACELERAR</b></button>
        <button class="tc-btn tc-look" data-tc="look" aria-label="Olhar para trás">${SVG.look}</button>
      </div>`;
    this.root.appendChild(el);
    this.touchEl = el;
    const zone = el.querySelector('.tc-steer');
    const stick = el.querySelector('.tc-stick');
    const knob = el.querySelector('.tc-knob');
    let cx = 0, cy = 0;
    const RANGE = () => clamp(Math.min(innerWidth, innerHeight) * 0.13, 44, 80);

    const updateSteer = (x) => {
      const R = RANGE();
      let dx = x - cx;
      // floating stick: if the finger runs past the rim, drag the centre along (always responsive on reversal)
      if (dx > R) { cx = x - R; dx = R; } else if (dx < -R) { cx = x + R; dx = -R; }
      let v = dx / R;
      const dead = 0.1;
      v = Math.abs(v) < dead ? 0 : Math.sign(v) * (Math.abs(v) - dead) / (1 - dead);
      this.touch.steer = clamp(v * 1.1, -1, 1);
      const zr = zone.getBoundingClientRect();
      stick.style.transform = `translate(${(cx - zr.left).toFixed(1)}px, ${(cy - zr.top).toFixed(1)}px)`;
      knob.style.transform = `translateX(${dx.toFixed(1)}px)`;
    };
    const endSteer = () => {
      this.touch.steer = 0; this.touch.steerId = null;
      knob.style.transform = 'translateX(0px)'; zone.classList.remove('active');
    };
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.touch.steerId !== null) return;
      this.touch.steerId = e.pointerId; this.lastSource = 'touch';
      try { zone.setPointerCapture(e.pointerId); } catch (er) { /* */ }
      cx = e.clientX; cy = e.clientY;
      zone.classList.add('active'); updateSteer(e.clientX);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.touch.steerId) updateSteer(e.clientX); });
    const up = (e) => { if (e.pointerId === this.touch.steerId) endSteer(); };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
    this._endSteer = endSteer;

    el.querySelectorAll('.tc-btn').forEach((b) => {
      const name = b.dataset.tc;
      const press = (e) => {
        e.preventDefault(); e.stopPropagation();
        try { b.setPointerCapture(e.pointerId); } catch (er) { /* */ }
        this._btnPointers.set(e.pointerId, name);
        b.classList.add('down'); this.lastSource = 'touch';
        if (name === 'item') this._itemQueued = true; else this.touch[name] = true;
        if (name === 'item' || name === 'drift') { try { navigator.vibrate && navigator.vibrate(name === 'item' ? 12 : 6); } catch (er) { /* */ } }
      };
      const release = (e) => {
        if (!this._btnPointers.has(e.pointerId)) return;
        this._btnPointers.delete(e.pointerId);
        let still = false; for (const v of this._btnPointers.values()) if (v === name) still = true;
        if (!still) { b.classList.remove('down'); if (name !== 'item') this.touch[name] = false; }
      };
      b.addEventListener('pointerdown', press);
      b.addEventListener('pointerup', release); b.addEventListener('pointercancel', release); b.addEventListener('lostpointercapture', release);
      b.addEventListener('click', (e) => e.preventDefault());
    });
    this._syncGasButton();
  }

  _syncGasButton() {
    if (this.touchEl) this.touchEl.classList.toggle('manual-gas', !this.autoAccel);
  }

  // ---------- gamepad ----------
  _readPad() {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return null; }
    for (const gp of pads || []) {
      if (!gp || !gp.connected) continue;
      const b = (i) => { const x = gp.buttons[i]; return x ? (typeof x === 'object' ? x.value : x) : 0; };
      const pressed = (i) => { const x = gp.buttons[i]; return !!(x && (x.pressed || x.value > 0.5)); };
      const ax = gp.axes[0] || 0;
      const dz = 0.18;
      let steer = Math.abs(ax) < dz ? 0 : Math.sign(ax) * (Math.abs(ax) - dz) / (1 - dz);
      if (pressed(14)) steer = -1; if (pressed(15)) steer = 1;
      const res = {
        steer,
        throttle: Math.max(pressed(0) ? 1 : 0, b(7)),
        brake: Math.max(pressed(1) ? 1 : 0, b(6) > 0.2 ? b(6) : 0),
        drift: pressed(5) || pressed(4),
        item: pressed(2),
        look: pressed(3),
        start: pressed(9),
      };
      const prev = this._padPrev[gp.index] || {};
      if (res.item && !prev.item && this._racing()) this._itemQueued = true;
      if (res.start && !prev.start && this._racing()) this._requestPause();
      this._padPrev[gp.index] = res;
      if (Math.abs(steer) > 0 || res.throttle > 0 || res.brake > 0 || res.drift || res.item || res.look) this.lastSource = 'gamepad';
      return res;
    }
    return null;
  }

  // ---------- main API ----------
  getInput() {
    const k = this.keys;
    const kb = {
      left: k.has('ArrowLeft') || k.has('KeyA'),
      right: k.has('ArrowRight') || k.has('KeyD'),
      up: k.has('ArrowUp') || k.has('KeyW'),
      down: k.has('ArrowDown') || k.has('KeyS'),
      drift: k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyL'),
      look: k.has('KeyC') || k.has('KeyQ'),
    };
    const gp = this._readPad();
    let steer = (kb.right ? 1 : 0) - (kb.left ? 1 : 0);
    let throttle = kb.up ? 1 : 0;
    let brake = kb.down ? 1 : 0;
    let drift = kb.drift;
    let lookBack = kb.look;
    if (gp) {
      if (Math.abs(gp.steer) > Math.abs(steer)) steer = gp.steer;
      throttle = Math.max(throttle, gp.throttle); brake = Math.max(brake, gp.brake);
      drift = drift || gp.drift; lookBack = lookBack || gp.look;
    }
    const T = this.touch;
    if (this._isTouch) {
      if (Math.abs(T.steer) > Math.abs(steer)) steer = T.steer;
      drift = drift || T.drift; lookBack = lookBack || T.look;
      if (T.gas) throttle = 1;
      else if (this.autoAccel && this.lastSource === 'touch' && !T.brake) throttle = Math.max(throttle, 1);
      if (T.brake) { brake = 1; throttle = 0; }
    }
    const useItem = this._itemQueued; this._itemQueued = false;
    const pause = this._pauseQueued; this._pauseQueued = false;
    return { throttle: clamp(throttle, 0, 1), brake: clamp(brake, 0, 1), steer: clamp(steer, -1, 1), drift: !!drift, useItem, lookBack: !!lookBack, pause };
  }

  _releaseTouch() {
    this.touch.gas = this.touch.brake = this.touch.drift = this.touch.look = false;
    this._btnPointers.clear();
    if (this._endSteer) this._endSteer();
    if (this.touchEl) this.touchEl.querySelectorAll('.tc-btn.down').forEach((b) => b.classList.remove('down'));
  }

  /** Clear all held state (call on pause/resume/race start). */
  reset() {
    this.keys.clear();
    this._itemQueued = false;
    this._pauseQueued = false;
    this._releaseTouch();
  }
}

export default InputManager;
