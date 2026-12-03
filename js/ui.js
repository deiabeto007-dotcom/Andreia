// Turbo Kart — UI (Agent UI). DOM screens + HUD over the WebGL canvas. All text pt-BR.
// See ARCH.md "ui.js". Public API:
//   new UI(root, {characters, bots, tracks, ccClasses, audio?})
//   async runMenu({onCharacterFocus}) -> {character, ccClass, playerName}
//   showRaceIntro(cupLabel, trackName) / hideRaceIntro()
//   async countdown(audio)            -> resolves at "JÁ!"
//   showHUD(bool) / updateHUD({player, karts, raceTime, totalLaps, track, itemRolling, item, itemCount})
//   flash(text, kind)
//   async showRaceResults({cupLabel, trackName, standings, isLastRace}) -> 'next'|'standings'
//   async showCupStandings(rows) / async showCupEnd({podium, rows, playerPlace}) -> 'menu'
//   showPause(bool) / onPause(cb)  — cb(action): 'pause' | 'resume' | 'restart' | 'menu'
// Extras: requestPause(), updateRaceResults(standings), hideAll(), displayName(char), setAudio(audio),
//         toggleFullscreen(), itemIconSVG(id) (export), formatTime(sec) (export), flags hudVisible/menuActive/paused/inCountdown.
import { CUP_NAME } from './config.js';

// ---------------------------------------------------------------- helpers
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (n, fb = '#7a5cff') => (typeof n === 'number' ? '#' + n.toString(16).padStart(6, '0') : (typeof n === 'string' && n ? n : fb));
function mix(hexStr, amt) { // amt>0 → toward white, <0 → toward black
  const n = parseInt(hex(hexStr).slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => clamp(Math.round(amt > 0 ? c + (255 - c) * amt : c * (1 + amt)), 0, 255);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
/** chunky outlined text: dark outer stroke + white inner stroke + gradient fill */
const ot = (text, cls = '') => `<span class="ot ${cls}" data-text="${esc(text)}"><span class="otf">${esc(text)}</span></span>`;
function setOt(el, text) { if (!el) return; text = String(text); if (el.dataset.text === text) return; el.dataset.text = text; el.firstElementChild.textContent = text; }

export function formatTime(sec) {
  if (sec == null || !isFinite(sec)) return '--:--.---';
  sec = Math.max(0, sec);
  const m = Math.floor(sec / 60); const s = Math.floor(sec % 60); const ms = Math.floor((sec * 1000) % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
function formatGap(g) {
  if (g == null || !isFinite(g)) return '';
  if (g < 60) return '+' + g.toFixed(3);
  return '+' + formatTime(g);
}
const LS = {
  get(k, fb) { try { const v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return fb; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode etc. */ } },
};

// ---------------------------------------------------------------- SVG art (original)
const INK = '#1d1b4b';
const ITEM_SVG = {
  boost: `<path d="M32 5c3 9 13 14 13 27a13 13 0 0 1-26 0c0-7 4-10 6-15 1 4 3 6 5 6-1-7 0-12 2-18z" fill="#ff5a2a" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M32 24c2 5 7 8 7 14a7 7 0 0 1-14 0c0-4 2-6 3-9 1 2 2 3 3 3 0-3 0-5 1-8z" fill="#ffd23f"/>
    <path d="M24 46h16l-2 12h-12z" fill="#c9d3e6" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M27 51h10" stroke="#ff4fa3" stroke-width="3"/>`,
  banana: `<path d="M14 40c8 2 22-2 30-14 3-5 4-11 3-16l5-2c3 9 1 19-5 27-9 12-25 17-36 12-3-1-2-6 3-7z" fill="#ffd93a" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M47 10l2-6 5 2-2 5z" fill="#7a4a1d" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M30 44c-2 6-8 12-14 13 2-5 4-9 3-13M38 39c3 6 3 13 0 18-1-6-4-10-7-12" fill="#fff3a6" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M20 39c9-1 18-6 23-14" fill="none" stroke="#fff7c2" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>`,
  bouncer: `<circle cx="32" cy="33" r="21" fill="#3ccf5a" stroke="${INK}" stroke-width="3.4"/>
    <path d="M12 30c12 6 28 6 40 0M14 41c11 5 25 5 36 0" fill="none" stroke="#1f8f3a" stroke-width="3.2"/>
    <path d="M32 12v42" stroke="#1f8f3a" stroke-width="3" opacity=".55"/>
    <ellipse cx="24" cy="21" rx="7" ry="4.5" fill="#fff" opacity=".85" transform="rotate(-30 24 21)"/>`,
  homing: `<g transform="rotate(-40 32 32)"><path d="M32 4c7 6 9 15 9 24v18H23V28c0-9 2-18 9-24z" fill="#ff3d4f" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M23 34l-9 10v6l9-4zM41 34l9 10v6l-9-4z" fill="#c21d3a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="32" cy="22" r="5" fill="#bdf3ff" stroke="${INK}" stroke-width="2.6"/>
    <path d="M26 46h12l-2 6h-8z" fill="#5b6c8f" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M28 53c1 5 2 7 4 10 2-3 3-5 4-10z" fill="#ffb02e" stroke="#ff6a00" stroke-width="2"/></g>`,
  star: `<path d="M32 5l7.6 15.6 17.2 2.5-12.4 12.1 2.9 17.1L32 44.2l-15.3 8.1 2.9-17.1L7.2 23.1l17.2-2.5z" fill="#ffd23f" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>
    <path d="M32 13l5 10.5 11.5 1.7" fill="none" stroke="#fff6b8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <ellipse cx="27" cy="31" rx="2.4" ry="4" fill="${INK}"/><ellipse cx="37" cy="31" rx="2.4" ry="4" fill="${INK}"/>`,
  lightning: `<path d="M38 4L13 36h15l-6 24 29-35H35z" fill="#ffe14a" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>
    <path d="M34 11l-12 17" stroke="#fffbd0" stroke-width="3" stroke-linecap="round"/>`,
  bomb: `<circle cx="29" cy="37" r="19" fill="#2c2f5a" stroke="${INK}" stroke-width="3.4"/>
    <rect x="34" y="14" width="10" height="9" rx="2" transform="rotate(35 39 18)" fill="#6b7090" stroke="${INK}" stroke-width="3"/>
    <path d="M44 14c3-5 8-6 11-4" fill="none" stroke="#7a4a1d" stroke-width="3" stroke-linecap="round"/>
    <path d="M56 6l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#ffd23f" stroke="#ff6a00" stroke-width="1.6" stroke-linejoin="round"/>
    <ellipse cx="21" cy="29" rx="6" ry="3.6" fill="#fff" opacity=".55" transform="rotate(-35 21 29)"/>`,
  shield: `<circle cx="32" cy="32" r="22" fill="#36e0ff" fill-opacity=".35" stroke="${INK}" stroke-width="3.2"/><circle cx="32" cy="32" r="16" fill="none" stroke="#bdf6ff" stroke-width="3"/><ellipse cx="24" cy="22" rx="6" ry="3.5" fill="#fff" opacity=".8" transform="rotate(-35 24 22)"/>`,
  unknown: `<rect x="10" y="10" width="44" height="44" rx="10" fill="#7a5cff" stroke="${INK}" stroke-width="3.2"/><text x="32" y="44" text-anchor="middle" font-family="TK Lilita, Lilita One, Arial Black, sans-serif" font-size="32" fill="#fff" stroke="${INK}" stroke-width="1.5">?</text>`,
};
ITEM_SVG.tripleBoost = `<g transform="translate(14 -2) scale(.6)">${ITEM_SVG.boost}</g><g transform="translate(-2 24) scale(.6)">${ITEM_SVG.boost}</g><g transform="translate(28 24) scale(.6)">${ITEM_SVG.boost}</g>`;
ITEM_SVG.boost3 = ITEM_SVG.tripleBoost;
const ROULETTE_IDS = ['boost', 'banana', 'bouncer', 'homing', 'star', 'lightning', 'bomb', 'tripleBoost'];
export function itemIconSVG(id) { return `<svg viewBox="0 0 64 64" class="item-svg" aria-hidden="true">${ITEM_SVG[id] || ITEM_SVG.unknown}</svg>`; }

function trophySVG(tier = 1) {
  const P = { 1: ['#fff1a8', '#ffc928', '#e08a00', '#a85a00'], 2: ['#ffffff', '#d6dcef', '#9aa3c2', '#6a7396'], 3: ['#ffd7b0', '#e59a5f', '#b8642c', '#7d3e14'] }[tier] || ['#fff1a8', '#ffc928', '#e08a00', '#a85a00'];
  return `<svg viewBox="0 0 120 130" class="trophy" aria-hidden="true"><defs>
    <linearGradient id="tg${tier}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P[0]}"/><stop offset=".45" stop-color="${P[1]}"/><stop offset="1" stop-color="${P[2]}"/></linearGradient></defs>
    <path d="M30 22H14c0 22 8 34 22 36M90 22h16c0 22-8 34-22 36" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>
    <path d="M30 22H14c0 22 8 34 22 36M90 22h16c0 22-8 34-22 36" fill="none" stroke="url(#tg${tier})" stroke-width="6" stroke-linecap="round"/>
    <path d="M28 10h64v26c0 24-14 40-32 40S28 60 28 36z" fill="url(#tg${tier})" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M36 16v18c0 14 6 26 16 30" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".6"/>
    <path d="M60 25l5.3 10.8 11.9 1.7-8.6 8.4 2 11.8L60 52l-10.6 5.6 2-11.8-8.6-8.4 11.9-1.7z" fill="#fff" stroke="${P[3]}" stroke-width="2"/>
    <path d="M52 76h16v14H52z" fill="${P[2]}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M38 90h44l4 14H34z" fill="url(#tg${tier})" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <rect x="28" y="104" width="64" height="18" rx="4" fill="#3a2a6a" stroke="${INK}" stroke-width="5"/>
    <rect x="44" y="109" width="32" height="8" rx="2" fill="${P[1]}"/></svg>`;
}
const HELMET_SVG = (c) => `<svg viewBox="0 0 64 64" class="helmet" aria-hidden="true"><path d="M8 38C8 20 19 9 34 9s24 11 24 27v9c0 4-3 7-7 7H15c-4 0-7-3-7-7z" fill="${c}" stroke="${INK}" stroke-width="3.5"/>
  <path d="M28 27h26c2 0 4 2 4 4v8c0 2-2 4-4 4H30c-4 0-7-3-7-7v-4c0-3 2-5 5-5z" fill="#1d2a55" stroke="${INK}" stroke-width="3"/>
  <path d="M33 31h14" stroke="#8fe8ff" stroke-width="3" stroke-linecap="round" opacity=".9"/><path d="M14 22c4-6 10-9 16-10" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none" opacity=".55"/></svg>`;
const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5 3 12l7 7M4 12h17" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L15.5 4.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L9 19z" fill="#ffc928" stroke="#1d1b4b" stroke-width="2.2" stroke-linejoin="round"/><path d="M13.5 6.5l4 4" stroke="#1d1b4b" stroke-width="2.2"/><path d="M4 20l1-5 4 4z" fill="#ffe7b8" stroke="#1d1b4b" stroke-width="2.2" stroke-linejoin="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4l11 8-11 8z" fill="currentColor"/><rect x="17" y="4" width="3.2" height="16" rx="1" fill="currentColor"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect x="3" y="4.5" width="3" height="3" rx="1"/><rect x="3" y="10.5" width="3" height="3" rx="1"/><rect x="3" y="16.5" width="3" height="3" rx="1"/><rect x="8" y="4.5" width="13" height="3" rx="1.5"/><rect x="8" y="10.5" width="13" height="3" rx="1.5"/><rect x="8" y="16.5" width="13" height="3" rx="1.5"/></g></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v5a5 5 0 0 1-10 0zM7 5H3c0 4 2 6 4.5 6.3M17 5h4c0 4-2 6-4.5 6.3M10 14h4v3h-4zM7 18h10v3H7z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.7l1.3-1.8h5l1.3 1.8h1.7A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" fill="currentColor"/><circle cx="12" cy="12.5" r="3.6" fill="#1d1b4b"/><circle cx="12" cy="12.5" r="2" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.4" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.4" fill="currentColor"/></svg>',
  restart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  rotate: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="6" width="24" height="40" rx="5" fill="none" stroke="currentColor" stroke-width="4" transform="rotate(-90 32 32) translate(0 8)"/><path d="M14 18a22 22 0 0 1 30-8M44 4l1 7-7 1" fill="none" stroke="#ffc928" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  gauge: '<svg viewBox="0 0 48 32" aria-hidden="true"><path d="M5 28a19 19 0 0 1 38 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" opacity=".35"/><path d="M5 28a19 19 0 0 1 38 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" class="g-arc" pathLength="100"/><path d="M24 28l-11-9" stroke="#fff" stroke-width="4" stroke-linecap="round" class="g-needle"/><circle cx="24" cy="28" r="4" fill="#fff"/></svg>',
  auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 5 13h6l-1 9 8-11h-6z" fill="currentColor"/></svg>',
};
// Tiny closed track-shape thumbnails for the cup card (stylised, not exact layouts).
const TRACK_SHAPES = [
  'M14 40c-6 0-8-6-8-12V16c0-6 4-10 10-10h30c6 0 10 4 10 10v8c0 5-4 8-9 8H34c-4 0-6 3-6 6s2 6 6 6h10c4 0 6 2 6 4s-2 4-6 4H14z',
  'M10 30c-4-8 0-20 10-22 8-2 12 6 20 4s14-2 16 6-2 10-6 14-2 10-10 12-14-2-18-4-10-2-12-10z',
  'M8 14c0-5 4-8 9-8h8c4 0 5 4 9 4h12c5 0 9 3 9 8v20c0 5-4 8-9 8H17c-5 0-9-3-9-8v-6c0-3 3-4 6-4h10c3 0 4-2 4-4s-2-4-5-4H12c-3 0-4-2-4-6z',
  'M6 36c4-12 14-6 20-14s6-16 16-16c8 0 16 6 14 12s-12 6-14 12 8 6 10 12-6 10-14 8-10-8-18-6-16 0-14-8z',
];
const TRACK_COLORS = { sunshine: ['#4fd66a', '#2f9e47'], canyon: ['#f0a94a', '#c0682a'], snow: ['#9fe0ff', '#4b9de0'], frost: ['#9fe0ff', '#4b9de0'], neon: ['#c77dff', '#7b2cf0'] };
const TRACK_COLOR_LIST = [TRACK_COLORS.sunshine, TRACK_COLORS.canyon, TRACK_COLORS.snow, TRACK_COLORS.neon];
const MAP_COLORS = { sunshine: '#2f7d3f', canyon: '#9a4a1f', snow: '#3a6ea8', frost: '#3a6ea8', neon: '#9b2cf0' };

const QUOTES = [
  'Curva fechada? Eu chamo de atalho!',
  'Elegância na pista, poeira para os rivais.',
  'Experiência não se freia.',
  'Pé no fundo e sorriso no rosto!',
];
const STAT_ROWS = [['speed', 'VELOCIDADE', '#ff5d8f'], ['accel', 'ACELERAÇÃO', '#3ccf5a'], ['handling', 'CONTROLE', '#36e0ff'], ['weight', 'PESO', '#a38bff']];
const CC_INFO = {
  50: ['Tranquilo', 'Velocidade leve e rivais gentis. Ótimo para aprender o drift.'],
  100: ['Desafio', 'Rivais espertos e corridas disputadas.'],
  150: ['Insano', 'Velocidade máxima. Só para os corajosos!'],
};

// ---------------------------------------------------------------- UI
export class UI {
  constructor(root, opts = {}) {
    this.root = root || document.getElementById('ui');
    this.characters = opts.characters || [];
    this.bots = opts.bots || [];
    this.tracks = opts.tracks || [];
    this.ccClasses = opts.ccClasses || { 50: { label: '50cc' }, 100: { label: '100cc' }, 150: { label: '150cc' } };
    this.audio = opts.audio || null;
    this.input = null; // set by InputManager
    this.rouletteSound = true; // UI plays 'itemRoll' ticks + 'itemGet' on reveal (set false if items.js does it)

    this.hudVisible = false; this.menuActive = false; this.paused = false; this.inCountdown = false;
    this._pauseCbs = [];
    this._nav = null;
    this._titleShown = false;
    this._ccKey = null;

    // persisted settings + custom names (applied onto character objects so every module shows them)
    this.settings = Object.assign({ autoAccel: true, ccKey: 100, lastChar: null }, LS.get('turbokart.settings', {}) || {});
    this.names = LS.get('kfb.names', {}) || {};
    for (const c of this.characters) {
      c._defaultName = c._defaultName || c.name;
      const n = this.names[c.id]; if (typeof n === 'string' && n.trim()) c.name = n.trim().slice(0, 16);
    }

    this.root.classList.add('tk-ui');
    this.root.innerHTML = '';
    this.L = {};
    for (const k of ['screen', 'intro', 'hud', 'count', 'flash', 'modal', 'sys']) {
      this.L[k] = h(`<div class="layer layer-${k}"></div>`); this.root.appendChild(this.L[k]);
    }
    this._buildHUD();
    this._buildSys();
    this._bindNavKeys();
  }

  // ============================================================ generic
  setAudio(a) { this.audio = a; }
  _sfx(n, o) { try { this.audio?.play?.(n, o); } catch (e) { /* */ } }
  _saveSettings() { LS.set('turbokart.settings', this.settings); }
  displayName(c) { return (c && (this.names[c.id] || c.name)) || '???'; }
  _onTouchModeChange() { /* CSS handles it via html.is-touch */ }

  _bindNavKeys() {
    const map = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back' };
    window.addEventListener('keydown', (e) => {
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!this._nav) return;
      const a = map[e.code] || map[e.key]; if (!a) return;
      // Space/Enter on a focused button: let the browser click it (avoid double activation)
      e.preventDefault(); e.stopImmediatePropagation(); // menu owns this key (don't let InputManager re-pause etc.)
      // Enter/Space on a focused secondary button (back, pencil, confirm…) activates that button
      if (a === 'ok' && t && t.tagName === 'BUTTON' && this.root.contains(t) && !t.classList.contains('tile') && !t.classList.contains('cc-card')) { t.click(); return; }
      this._nav(a, e);
    });
    // gamepad navigation in menus
    this._padPrev = {};
    setInterval(() => {
      if (!this._nav) return;
      let pads; try { pads = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { return; }
      if (!pads) return;
      for (const gp of pads) {
        if (!gp) continue;
        const p = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
        const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
        const st = { left: p(14) || ax < -0.6, right: p(15) || ax > 0.6, up: p(12) || ay < -0.6, down: p(13) || ay > 0.6, ok: p(0) || p(9), back: p(1) };
        const prev = this._padPrev[gp.index] || {};
        for (const k in st) if (st[k] && !prev[k]) { this._nav?.(k); break; }
        this._padPrev[gp.index] = st;
      }
    }, 50);
  }

  /** Spatial navigation among buttons inside a container (results / pause / cup end). */
  _btnNav(container, a) {
    const btns = [...container.querySelectorAll('button:not([disabled]):not(.no-nav)')].filter((b) => b.offsetParent !== null);
    if (!btns.length) return;
    let cur = btns.indexOf(document.activeElement);
    if (a === 'ok') { (btns[cur] || btns[0]).click(); return; }
    if (a === 'back') return;
    if (cur < 0) { btns[0].focus(); return; }
    const r0 = btns[cur].getBoundingClientRect();
    const c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
    const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[a];
    let best = null, bd = 1e9;
    btns.forEach((b, i) => {
      if (i === cur) return; const r = b.getBoundingClientRect();
      const dx = r.left + r.width / 2 - c0.x, dy = r.top + r.height / 2 - c0.y;
      const along = dx * dir[0] + dy * dir[1]; if (along <= 4) return;
      const d = along + Math.abs(dx * dir[1] + dy * dir[0]) * 2.5; if (d < bd) { bd = d; best = b; }
    });
    if (best) { best.focus(); this._sfx('select'); }
  }

  _setScreen(el) {
    const old = this.L.screen.firstElementChild;
    if (old) { old.classList.add('out'); setTimeout(() => old.remove(), 260); }
    if (el) this.L.screen.appendChild(el);
  }

  hideAll() {
    this._nav = null;
    this.L.screen.innerHTML = ''; this.L.modal.innerHTML = ''; this.L.intro.innerHTML = ''; this.L.count.innerHTML = ''; this.L.flash.innerHTML = '';
    this._stopConfetti();
    this.showHUD(false);
    this.paused = false;
  }

  // ============================================================ system (rotate hint, fullscreen)
  _buildSys() {
    const rh = h(`<div class="rotate-hint" role="dialog" aria-label="Gire o celular">
      <div class="rh-card">${ICON.rotate}<p>Gire o celular para jogar na <b>horizontal</b></p>
      <div class="rh-btns"><button class="btn btn-yellow rh-full">${ICON.full}<span>Tela cheia</span></button><button class="btn btn-ghost rh-ok">Continuar assim</button></div></div></div>`);
    rh.querySelector('.rh-ok').addEventListener('click', () => { this.root.classList.add('rh-dismissed'); });
    rh.querySelector('.rh-full').addEventListener('click', () => { this.toggleFullscreen(true); this.root.classList.add('rh-dismissed'); });
    this.L.sys.appendChild(rh);
    const fsChange = () => this.root.classList.toggle('is-fullscreen', !!(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', fsChange); document.addEventListener('webkitfullscreenchange', fsChange);
  }

  /** Request fullscreen (+ landscape lock on phones). Refusals are swallowed. */
  toggleFullscreen(forceOn = false) {
    try {
      const d = document; const el = d.documentElement;
      const isFs = d.fullscreenElement || d.webkitFullscreenElement;
      if (isFs && !forceOn) { (d.exitFullscreen || d.webkitExitFullscreen)?.call(d)?.catch?.(() => {}); return; }
      if (isFs) return;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) return;
      const p = req.call(el, { navigationUI: 'hide' });
      const lock = () => { try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch (e) { /* */ } };
      if (p && p.then) p.then(lock).catch(() => {}); else lock();
    } catch (e) { /* refused */ }
  }

  // ============================================================ MENU FLOW
  async runMenu(callbacks = {}) {
    this.menuActive = true;
    this.showHUD(false); this.showPause(false);
    this.L.modal.innerHTML = ''; this._stopConfetti();
    this._menuCb = callbacks || {};
    let step = (this._titleShown && !callbacks.showTitle) ? 'select' : 'title';
    let character = null, ccKey = null;
    for (;;) {
      if (step === 'title') { await this._titleScreen(); this._titleShown = true; step = 'select'; }
      else if (step === 'select') { const r = await this._selectScreen(); if (r === 'back') step = 'title'; else { character = r; step = 'cc'; } }
      else { const r = await this._ccScreen(character); if (r === 'back') step = 'select'; else { ccKey = r; break; } }
    }
    this._nav = null;
    this._setScreen(null);
    this.menuActive = false;
    this._ccKey = ccKey;
    this.settings.lastChar = character.id; this.settings.ccKey = ccKey; this._saveSettings();
    return { character, ccClass: ccKey, playerName: this.displayName(character) };
  }

  // ---------------- title
  _titleScreen() {
    return new Promise((resolve) => {
      const el = h(`<section class="scr scr-title" aria-label="Tela inicial">
        <div class="title-glow"></div>
        <h1 class="logo" aria-label="Kart do Betão">
          <span class="logo-l1">${ot('KART', 'ot-logo ot-yellow')}</span>
          <span class="logo-l3"><span class="logo-gp"><span>DO</span></span></span>
          <span class="logo-l2">${ot('BETÃO', 'ot-logo ot-cyan')}</span>
        </h1>
        <button class="start-pill" autofocus>Toque para começar</button>
        <button class="icon-btn fs-btn touch-only" aria-label="Tela cheia">${ICON.full}</button>
        <p class="title-foot">UM KART ORIGINAL · TUDO PROCEDURAL · V1.0</p>
      </section>`);
      this._setScreen(el);
      const startBtn = el.querySelector('.start-pill');
      const isTouch = document.documentElement.classList.contains('is-touch');
      startBtn.textContent = isTouch ? 'Toque para começar' : 'Pressione qualquer tecla';
      let done = false;
      const go = (e) => {
        if (done) return;
        if (e && e.target && e.target.closest && e.target.closest('.fs-btn')) return;
        done = true;
        try { this.audio?.init?.(); } catch (er) { /* */ }
        if (document.documentElement.classList.contains('is-touch')) this.toggleFullscreen(true);
        this._sfx('confirm');
        el.classList.add('leaving');
        window.removeEventListener('keydown', onKey, true);
        setTimeout(resolve, 240);
      };
      const onKey = (e) => { if (['Tab', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'MetaLeft', 'ControlLeft'].includes(e.code)) return; e.preventDefault(); go(e); };
      el.addEventListener('pointerup', go);
      el.querySelector('.fs-btn').addEventListener('click', (e) => { e.stopPropagation(); this.toggleFullscreen(); });
      setTimeout(() => window.addEventListener('keydown', onKey, true), 150);
      this._nav = null;
    });
  }

  _header(title, crumbs) {
    return `<header class="mhead"><div class="checker"></div>
      <button class="mback" aria-label="Voltar">${ICON.back}</button>
      <div class="minilogo">KART DO <b>BETÃO</b></div>
      <div class="mtitle"><span>${esc(title)}</span></div>
      <div class="crumbs">${crumbs.map((c) => `<span>${esc(c)}</span>`).join('')}</div></header>`;
  }
  _footer(confirmLabel) {
    return `<footer class="mfoot"><div class="hints"><span class="hint"><kbd>Enter</kbd><i class="pad-a">A</i>Selecionar</span><span class="hint"><kbd>Esc</kbd><i class="pad-b">B</i>Voltar</span></div>
      <button class="btn btn-yellow btn-confirm">${esc(confirmLabel)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l9 8-9 8" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button></footer>
      <div class="checker checker-bottom"></div>`;
  }

  // ---------------- character select
  _selectScreen() {
    return new Promise((resolve) => {
      const humans = this.characters.filter((c) => c.isHuman !== false);
      const roster = [...humans, ...this.bots];
      let idx = Math.max(0, humans.findIndex((c) => c.id === this.settings.lastChar));
      const el = h(`<section class="scr scr-select" aria-label="Escolha seu piloto">
        ${this._header('Escolha seu Piloto', ['GRANDE PRÊMIO', CUP_NAME.toUpperCase()])}
        <div class="sel-shade"></div>
        <div class="sel-grid" role="listbox" aria-label="Pilotos"></div>
        <div class="sel-info">
          <div class="sel-namewrap"><span class="sel-name"></span><button class="pencil" aria-label="Editar nome">${ICON.pencil}</button></div>
          <div class="sel-tags"></div>
          <p class="sel-quote"></p>
          <div class="sel-stats"></div>
        </div>
        ${this._footer('Confirmar')}
      </section>`);
      const grid = el.querySelector('.sel-grid');
      roster.forEach((c, i) => {
        const human = i < humans.length;
        const col = hex(c.kartColor);
        const t = h(`<button class="tile ${human ? '' : 'locked'}" role="option" ${human ? '' : 'disabled aria-disabled="true" tabindex="-1"'} style="--c:${col};--cl:${mix(col, 0.55)};--cd:${mix(col, -0.35)}">
          <span class="tile-art">${human ? `<img src="${esc(c.portraitUrl || c.faceUrl || '')}" alt="" draggable="false">` : HELMET_SVG(hex(c.helmetColor ?? c.kartColor))}</span>
          <span class="tile-name">${esc(this.displayName(c))}</span>${human ? '' : '<span class="tile-cpu">CPU</span>'}</button>`);
        if (human) {
          t.addEventListener('click', () => { if (idx === i) confirm(); else { focus(i); } });
        }
        grid.appendChild(t);
      });
      const tiles = [...grid.children];
      const stats = el.querySelector('.sel-stats');
      stats.innerHTML = STAT_ROWS.map(([k, label, color]) => `<div class="st-row" data-k="${k}" style="--sc:${color}"><span class="st-lbl">${label}</span><span class="st-bar">${'<i></i>'.repeat(5)}</span></div>`).join('');
      const nameEl = el.querySelector('.sel-name');
      const info = el.querySelector('.sel-info');

      const render = () => {
        const c = humans[idx];
        tiles.forEach((t, i) => { t.classList.toggle('sel', i === idx); t.setAttribute('aria-selected', i === idx ? 'true' : 'false'); });
        nameEl.innerHTML = ot(this.displayName(c), 'ot-name');
        const nl = this.displayName(c).length; nameEl.style.fontSize = nl > 9 ? (9 / nl).toFixed(3) + 'em' : '';
        const w = c.stats?.weight ?? 3;
        const cls = w <= 2 ? 'CLASSE LEVE' : w >= 4 ? 'CLASSE PESADA' : 'CLASSE MÉDIA';
        el.querySelector('.sel-tags').innerHTML = `<span class="tag tag-r">${cls}</span>`;
        el.querySelector('.sel-quote').textContent = `“${c.quote || QUOTES[idx % QUOTES.length]}”`;
        stats.querySelectorAll('.st-row').forEach((row) => {
          const v = clamp(Math.round(c.stats?.[row.dataset.k] ?? 3), 0, 5);
          [...row.querySelectorAll('i')].forEach((seg, j) => { seg.classList.toggle('on', j < v); seg.style.transitionDelay = `${j * 40}ms`; });
        });
        info.style.setProperty('--c', hex(c.kartColor));
        info.classList.remove('pop'); void info.offsetWidth; info.classList.add('pop');
      };
      const focus = (i) => {
        if (i === idx && nameEl.dataset.init) return;
        idx = (i + humans.length) % humans.length; nameEl.dataset.init = '1';
        render(); this._sfx('select');
        try { this._menuCb.onCharacterFocus?.(humans[idx]); } catch (e) { console.warn(e); }
        tiles[idx].focus({ preventScroll: true });
      };
      let finished = false;
      const confirm = () => { if (finished || editing) return; finished = true; this._sfx('confirm'); tiles[idx].classList.add('chosen'); setTimeout(() => resolve(humans[idx]), 280); };
      const back = () => { if (finished || editing) return; finished = true; this._sfx('back'); resolve('back'); };

      // ---- name editing
      let editing = false;
      const startEdit = () => {
        if (editing) return; editing = true;
        const c = humans[idx];
        const inp = h(`<input class="name-input" maxlength="14" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="Nome do piloto">`);
        inp.value = this.displayName(c);
        nameEl.innerHTML = ''; nameEl.appendChild(inp);
        inp.focus(); inp.select();
        let closed = false;
        const close = (save) => {
          if (closed) return; closed = true;
          if (save) {
            const v = inp.value.replace(/\s+/g, ' ').trim().slice(0, 14);
            if (v) { this.names[c.id] = v; c.name = v; } else { delete this.names[c.id]; c.name = c._defaultName || c.name; }
            LS.set('kfb.names', this.names);
            tiles[idx].querySelector('.tile-name').textContent = this.displayName(c);
            this._sfx('confirm');
            try { this._menuCb.onCharacterFocus?.(c); } catch (e) { /* */ }
          }
          setTimeout(() => { editing = false; }, 60);
          render(); tiles[idx].focus({ preventScroll: true });
        };
        inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); close(true); } else if (e.key === 'Escape') { e.preventDefault(); close(false); } });
        inp.addEventListener('blur', () => close(true));
      };
      el.querySelector('.pencil').addEventListener('click', startEdit);
      nameEl.addEventListener('dblclick', startEdit);

      el.querySelector('.mback').addEventListener('click', back);
      el.querySelector('.btn-confirm').addEventListener('click', confirm);
      this._setScreen(el);
      this._nav = (a) => {
        if (editing) return;
        if (a === 'left' || a === 'up') focus(idx - 1);
        else if (a === 'right' || a === 'down') focus(idx + 1);
        else if (a === 'ok') confirm();
        else if (a === 'back') back();
      };
      focus(idx);
    });
  }

  // ---------------- cc / cup select
  _ccScreen(character) {
    return new Promise((resolve) => {
      const keys = Object.keys(this.ccClasses).sort((a, b) => Number(a) - Number(b));
      let idx = Math.max(0, keys.indexOf(String(this.settings.ccKey ?? 100)));
      const tracks = this.tracks.length ? this.tracks : [{ name: 'Pista 1' }, { name: 'Pista 2' }, { name: 'Pista 3' }, { name: 'Pista 4' }];
      const el = h(`<section class="scr scr-cc" aria-label="Escolha a cilindrada">
        ${this._header('Escolha a Copa', ['GRANDE PRÊMIO', this.displayName(character).toUpperCase()])}
        <div class="cup-card">
          <div class="cup-trophy">${trophySVG(1)}</div>
          <div class="cup-body">
            <h2 class="cup-title">${ot(CUP_NAME, 'ot-cup')}</h2>
            <div class="cup-tracks">${tracks.slice(0, 4).map((t, i) => {
              const col = TRACK_COLORS[t.id] || TRACK_COLOR_LIST[i % 4];
              return `<div class="trk" style="--t1:${col[0]};--t2:${col[1]}"><span class="trk-img"><svg viewBox="0 0 64 52" aria-hidden="true"><path d="${TRACK_SHAPES[i % 4]}" fill="none" stroke="#1d1b4b" stroke-opacity=".35" stroke-width="8" stroke-linejoin="round"/><path d="${TRACK_SHAPES[i % 4]}" fill="none" stroke="#fff" stroke-width="4.5" stroke-linejoin="round"/></svg></span><span class="trk-name">${i + 1}. ${esc(t.name)}</span></div>`;
            }).join('')}</div>
            <div class="cc-row" role="radiogroup" aria-label="Cilindrada">${keys.map((k, i) => {
              const inf = CC_INFO[k] || ['', ''];
              return `<button class="cc-card" role="radio" data-i="${i}" style="--lvl:${i}"><span class="cc-gauge">${ICON.gauge}</span><span class="cc-label">${esc(this.ccClasses[k].label || k + 'cc')}</span><span class="cc-sub">${esc(inf[0])}</span><span class="cc-desc">${esc(inf[1])}</span></button>`;
            }).join('')}</div>
          </div>
        </div>
        ${this._footer('Começar!')}
      </section>`);
      const cards = [...el.querySelectorAll('.cc-card')];
      const render = () => cards.forEach((c, i) => { c.classList.toggle('sel', i === idx); c.setAttribute('aria-checked', i === idx ? 'true' : 'false'); });
      const focus = (i) => { idx = clamp(i, 0, cards.length - 1); render(); cards[idx].focus({ preventScroll: true }); this._sfx('select'); };
      let finished = false;
      const confirm = () => { if (finished) return; finished = true; this._sfx('confirm'); cards[idx].classList.add('chosen'); setTimeout(() => resolve(Number(keys[idx])), 260); };
      const back = () => { if (finished) return; finished = true; this._sfx('back'); resolve('back'); };
      cards.forEach((c, i) => c.addEventListener('click', () => { if (i === idx) confirm(); else focus(i); }));
      el.querySelector('.mback').addEventListener('click', back);
      el.querySelector('.btn-confirm').addEventListener('click', confirm);
      this._setScreen(el);
      this._nav = (a) => {
        if (a === 'left' || a === 'up') focus(idx - 1);
        else if (a === 'right' || a === 'down') focus(idx + 1);
        else if (a === 'ok') confirm();
        else if (a === 'back') back();
      };
      render(); setTimeout(() => cards[idx]?.focus({ preventScroll: true }), 30);
    });
  }

  // ============================================================ RACE INTRO / COUNTDOWN
  showRaceIntro(cupLabel, trackName) {
    this._nav = null;
    this.L.intro.innerHTML = '';
    const el = h(`<div class="race-intro"><div class="ri-tag">${esc(String(cupLabel || '').toUpperCase())}</div><div class="ri-name">${ot(trackName || '', 'ot-track')}</div></div>`);
    this.L.intro.appendChild(el);
  }
  hideRaceIntro() {
    const el = this.L.intro.firstElementChild; if (!el) return;
    el.classList.add('out'); setTimeout(() => { if (el.parentNode) el.remove(); }, 400);
  }

  async countdown(audio) {
    if (audio) this.audio = audio;
    const a = audio || this.audio;
    this.inCountdown = true;
    const show = (txt, cls) => {
      this.L.count.innerHTML = '';
      this.L.count.appendChild(h(`<div class="cd ${cls}">${ot(txt, 'ot-cd')}</div>`));
    };
    for (const n of [3, 2, 1]) {
      show(String(n), 'cd' + n);
      try { a?.play?.('countdown', { n }); } catch (e) { /* */ }
      try { this.onCountdownTick?.(n); } catch (e) { /* */ }
      await sleep(1000);
    }
    show('JÁ!', 'cdgo');
    try { a?.play?.('go', { n: 0 }); } catch (e) { /* */ }
    try { this.onCountdownTick?.(0); } catch (e) { /* */ }
    this.inCountdown = false;
    const node = this.L.count.firstElementChild;
    setTimeout(() => { if (node && node.parentNode) { node.classList.add('out'); setTimeout(() => node.remove(), 350); } }, 750);
  }

  // ============================================================ HUD
  _buildHUD() {
    const hud = h(`<div class="hud" aria-hidden="true">
      <div class="hud-lap"><div class="lapbadge"><small>VOLTA</small><b class="lap-n">1</b><i class="lap-t">/3</i></div><div class="hud-time">0:00.000</div></div>
      <div class="hud-ranks"></div>
      <div class="hud-item"><div class="slot"><div class="reel"></div><span class="count"></span></div></div>
      <canvas class="hud-map"></canvas>
      <div class="hud-pos"><span class="pos-n">${ot('8', 'ot-pos')}</span><span class="pos-s">${ot('º', 'ot-pos ot-sup')}</span></div>
      <div class="speedlines"></div>
      <div class="wrongway">${ot('CONTRAMÃO!', 'ot-flash ot-red')}</div>
    </div>`);
    const pauseBtn = h(`<button class="hud-pause icon-btn" aria-label="Pausar">${ICON.pause}</button>`);
    pauseBtn.addEventListener('click', () => this.requestPause());
    hud.appendChild(pauseBtn);
    const camBtn = h(`<button class="hud-cam icon-btn" aria-label="Trocar câmera">${ICON.camera}</button>`);
    camBtn.addEventListener('click', (e) => { e.stopPropagation(); this.onCameraCycle?.(); camBtn.blur(); });
    hud.appendChild(camBtn);
    this.L.hud.appendChild(hud);
    this.hud = {
      el: hud, lapN: hud.querySelector('.lap-n'), lapT: hud.querySelector('.lap-t'), badge: hud.querySelector('.lapbadge'), time: hud.querySelector('.hud-time'),
      ranks: hud.querySelector('.hud-ranks'), slot: hud.querySelector('.slot'), reel: hud.querySelector('.reel'), count: hud.querySelector('.count'),
      map: hud.querySelector('.hud-map'), pos: hud.querySelector('.hud-pos'), posN: hud.querySelector('.pos-n .ot'), speed: hud.querySelector('.speedlines'), wrong: hud.querySelector('.wrongway'),
      last: {}, rankEls: new Map(), rankKey: '', mapTrack: null, mapBase: null, rollT: 0, rollI: 0,
    };
  }

  showHUD(on) {
    on = !!on;
    this.hudVisible = on;
    this.L.hud.classList.toggle('on', on);
    try { this.input?.setTouchVisible?.(on && !this.paused); } catch (e) { /* */ }
    if (on) { this._nav = null; this.L.screen.innerHTML = ''; }
    if (!on) { this.hud.last = {}; this.hud.speed.classList.remove('on'); }
  }

  _avatarData(entry) {
    const k = entry?.kart || (entry?.character && entry?.position ? entry : null);
    const c = entry?.character || k?.character || (entry && entry.portraitUrl !== undefined ? entry : null) || null;
    const color = hex(entry?.color ?? c?.kartColor ?? c?.helmetColor, '#7a5cff');
    const isPlayer = !!(entry?.isPlayer || k?.isPlayer);
    const img = c && c.isHuman !== false && (c.portraitUrl || c.faceUrl) ? (c.portraitUrl || c.faceUrl) : null;
    return { c, color, isPlayer, img, helmet: hex(c?.helmetColor ?? color), name: entry?.name || this.displayName(c) };
  }
  _avatarHTML(entry, cls = '') {
    const d = this._avatarData(entry);
    return `<span class="av ${cls} ${d.img ? '' : 'bot'} ${d.isPlayer ? 'me' : ''}" style="--c:${d.color};--cl:${mix(d.color, 0.5)}">${d.img ? `<img src="${esc(d.img)}" alt="" draggable="false">` : HELMET_SVG(d.helmet)}</span>`;
  }

  updateHUD(s = {}) {
    if (!this.hudVisible) return;
    const H = this.hud; const L = H.last;
    const p = s.player || {};
    const total = s.totalLaps || p.totalLaps || 3;
    // lap + timer
    const lap = clamp(p.lap || 1, 1, total);
    if (L.lap !== lap || L.total !== total) {
      L.lap = lap; L.total = total;
      H.lapN.textContent = lap; H.lapT.textContent = '/' + total;
      H.badge.classList.toggle('final', lap === total && total > 1);
      H.badge.classList.remove('bump'); void H.badge.offsetWidth; H.badge.classList.add('bump');
    }
    const tt = formatTime(s.raceTime || 0);
    if (L.time !== tt) { L.time = tt; H.time.textContent = tt; }
    // standings column
    const karts = s.karts || [];
    if (karts.length) {
      if (H.rankKey !== karts.length + ':' + (karts.map((k) => k.character?.id).sort().join())) {
        H.rankKey = karts.length + ':' + (karts.map((k) => k.character?.id).sort().join());
        H.ranks.innerHTML = ''; H.rankEls = new Map();
        for (const k of karts) {
          const e = h(`<div class="rk ${k.isPlayer ? 'me' : ''}">${this._avatarHTML({ kart: k })}<b class="rk-n">1</b></div>`);
          H.ranks.appendChild(e); H.rankEls.set(k, e);
        }
      }
      const order = karts.map((k) => H.rankEls.get(k));
      karts.forEach((k, i) => {
        const e = H.rankEls.get(k); if (!e) return;
        if (e._i !== i) { e._i = i; e.style.setProperty('--i', i); e.querySelector('.rk-n').textContent = i + 1; }
      });
      void order;
    }
    // position
    let rank = p.rank || (karts.indexOf(p) + 1) || 1;
    rank = clamp(rank, 1, 99);
    if (L.rank !== rank) {
      L.rank = rank; setOt(H.posN, rank);
      H.pos.classList.toggle('gold', rank === 1); H.pos.classList.toggle('silver', rank === 2); H.pos.classList.toggle('bronze', rank === 3);
      H.pos.classList.remove('pop'); void H.pos.offsetWidth; H.pos.classList.add('pop');
    }
    // item slot
    const rolling = !!(s.itemRolling ?? p.itemRolling);
    const item = s.item !== undefined ? s.item : p.item;
    const count = s.itemCount ?? p.itemCount ?? 0;
    const now = performance.now();
    if (rolling) {
      if (!L.rolling) { L.rolling = true; H.slot.classList.add('rolling'); H.rollT = 0; }
      if (now - H.rollT > 85) {
        H.rollT = now; H.rollI = (H.rollI + 1 + Math.floor(Math.random() * 3)) % ROULETTE_IDS.length;
        H.reel.innerHTML = `<span class="ic roll">${itemIconSVG(ROULETTE_IDS[H.rollI])}</span>`;
        if (this.rouletteSound) this._sfx('itemRoll');
      }
      L.item = '__roll'; H.count.textContent = '';
    } else {
      if (L.rolling) { L.rolling = false; H.slot.classList.remove('rolling'); }
      const key = item ? item + ':' + count : '';
      if (L.item !== key) {
        const wasRoll = L.item === '__roll';
        const prevId = (L.item || '').split(':')[0];
        L.item = key;
        if (item) {
          const isNew = prevId !== item;
          H.reel.innerHTML = `<span class="ic ${isNew ? 'got' : ''}">${itemIconSVG(item)}</span>`;
          if (wasRoll && this.rouletteSound) this._sfx('itemGet');
        } else H.reel.innerHTML = '';
        H.count.textContent = item && count > 1 ? '×' + count : '';
        H.slot.classList.toggle('has', !!item);
      }
    }
    // boost speed lines / wrong way
    const boosting = (p.boostTimer > 0) || (p.starTimer > 0);
    if (L.boost !== boosting) { L.boost = boosting; H.speed.classList.toggle('on', boosting); }
    const ww = !!p.wrongWay;
    if (L.ww !== ww) { L.ww = ww; H.wrong.classList.toggle('on', ww); }
    // minimap
    this._drawMap(s.track || p.track, karts.length ? karts : [p], p);
  }

  _buildMapBase(track) {
    const H = this.hud; const cv = H.map;
    const rect = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(40, Math.round((rect.width || 150) * dpr)), Ht = Math.max(40, Math.round((rect.height || 150) * dpr));
    cv.width = W; cv.height = Ht;
    let pts = [];
    if (track?.points?.length) pts = track.points.map((v) => [v.x, v.z]);
    else if (track?.minimap?.points2D?.length) pts = track.minimap.points2D.map((q) => [q[0], q[1]]);
    if (pts.length < 3) { H.mapBase = null; H.mapXf = null; return; }
    const step = Math.max(1, Math.floor(pts.length / 360));
    const sp = []; for (let i = 0; i < pts.length; i += step) sp.push(pts[i]);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of sp) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const pad = 9 * dpr;
    const sc = Math.min((W - pad * 2) / Math.max(1, x1 - x0), (Ht - pad * 2) / Math.max(1, z1 - z0));
    const ox = (W - (x1 - x0) * sc) / 2, oz = (Ht - (z1 - z0) * sc) / 2;
    // view from above: screen x = world x, screen down = world -z (not mirrored)
    const X = (x) => ox + (x - x0) * sc; const Y = (z) => oz + (z1 - z) * sc;
    H.mapXf = { X, Y, dpr };
    const base = document.createElement('canvas'); base.width = W; base.height = Ht;
    const g = base.getContext('2d');
    g.lineJoin = 'round'; g.lineCap = 'round';
    const path = () => { g.beginPath(); sp.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.closePath(); };
    path(); g.strokeStyle = 'rgba(20,16,60,.55)'; g.lineWidth = 11 * dpr; g.stroke();
    path(); g.strokeStyle = '#ffffff'; g.lineWidth = 8 * dpr; g.stroke();
    path(); g.strokeStyle = MAP_COLORS[track.id] || '#2f7d3f'; g.lineWidth = 4.2 * dpr; g.stroke();
    // start line
    const a = pts[0], b = pts[Math.min(pts.length - 1, step * 2)];
    const ang = Math.atan2(Y(b[1]) - Y(a[1]), X(b[0]) - X(a[0]));
    g.save(); g.translate(X(a[0]), Y(a[1])); g.rotate(ang);
    g.fillStyle = '#fff'; g.fillRect(-1.5 * dpr, -5 * dpr, 3 * dpr, 10 * dpr);
    g.fillStyle = '#1d1b4b'; g.fillRect(-1.5 * dpr, -5 * dpr, 3 * dpr, 2.5 * dpr); g.fillRect(-1.5 * dpr, 0, 3 * dpr, 2.5 * dpr);
    g.restore();
    H.mapBase = base; H.mapTrack = track; H.mapSize = rect.width + 'x' + rect.height;
  }

  _drawMap(track, karts, player) {
    const H = this.hud; if (!track) return;
    const rect = H.map.getBoundingClientRect();
    if (H.mapTrack !== track || H.mapSize !== rect.width + 'x' + rect.height) this._buildMapBase(track);
    if (!H.mapBase) return;
    const g = H.map.getContext('2d'); const { X, Y, dpr } = H.mapXf;
    g.clearRect(0, 0, H.map.width, H.map.height);
    g.drawImage(H.mapBase, 0, 0);
    for (let i = karts.length - 1; i >= 0; i--) {
      const k = karts[i]; if (!k?.position || k === player) continue;
      const c = hex(k.character?.kartColor, '#ccc');
      g.beginPath(); g.arc(X(k.position.x), Y(k.position.z), 3.6 * dpr, 0, Math.PI * 2);
      g.fillStyle = c; g.fill(); g.lineWidth = 1.6 * dpr; g.strokeStyle = '#1d1b4b'; g.stroke();
    }
    if (player?.position) {
      const x = X(player.position.x), y = Y(player.position.z);
      const yaw = player.yaw || 0; const ang = Math.atan2(-Math.cos(yaw), Math.sin(yaw));
      g.save(); g.translate(x, y); g.rotate(ang);
      g.beginPath(); g.moveTo(8 * dpr, 0); g.lineTo(-5 * dpr, 5.5 * dpr); g.lineTo(-2.5 * dpr, 0); g.lineTo(-5 * dpr, -5.5 * dpr); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 3 * dpr; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#6b4dff'; g.fill();
      g.restore();
    }
  }

  // ============================================================ FLASH
  /** small toast under the top HUD (e.g. camera mode name) */
  toast(text) {
    let t = this._toastEl;
    if (!t) { t = this._toastEl = document.createElement('div'); t.className = 'hud-toast'; this.root.appendChild(t); }
    t.textContent = text; t.classList.add('on');
    clearTimeout(this._toastT); this._toastT = setTimeout(() => t.classList.remove('on'), 1400);
  }

  flash(text, kind = '') {
    const kinds = { final: 'ot-red', 'VOLTA FINAL!': 'ot-red', lap: 'ot-cyan', miniTurbo: 'ot-orange', boost: 'ot-orange', hit: 'ot-red', good: 'ot-green', item: 'ot-yellow' };
    const cls = kinds[kind] || (/(FINAL|ÚLTIMA)/i.test(text) ? 'ot-red' : /TURBO/i.test(text) ? 'ot-orange' : 'ot-yellow');
    this.L.flash.innerHTML = '';
    const el = h(`<div class="flash k-${esc(kind || 'default')}">${ot(text, 'ot-flash ' + cls)}</div>`);
    this.L.flash.appendChild(el);
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, kind === 'final' ? 1900 : 1300);
  }

  // ============================================================ PAUSE
  onPause(cb) { if (typeof cb === 'function') this._pauseCbs.push(cb); }
  _emitPause(a) { for (const cb of this._pauseCbs) { try { cb(a); } catch (e) { console.error(e); } } }
  /** Called by Esc / Start / HUD pause button. Shows the pause menu and emits 'pause'. */
  requestPause() {
    if (this.paused) { this._pauseAction('resume'); return; }
    if (!this.hudVisible || this.menuActive) return;
    this.showPause(true);
    this._emitPause('pause');
  }
  _pauseAction(a) {
    this.showPause(false);
    this._sfx(a === 'resume' ? 'confirm' : 'back');
    try { this.audio?.setMuffled?.(false); } catch (e) { /* */ }
    this._emitPause(a);
  }

  showPause(on) {
    on = !!on;
    const cur = this.L.modal.querySelector('.pause');
    if (!on) {
      if (cur) { cur.classList.add('out'); setTimeout(() => cur.remove(), 220); }
      if (this.paused) { this.paused = false; this._nav = null; try { this.input?.setTouchVisible?.(this.hudVisible); this.input?.reset?.(); } catch (e) { /* */ } }
      return;
    }
    if (this.paused && cur) return;
    this.paused = true;
    try { this.input?.setTouchVisible?.(false); this.input?.reset?.(); this.audio?.setMuffled?.(true); } catch (e) { /* */ }
    const muted = !!this.audio?.muted;
    const el = h(`<div class="modal pause" role="dialog" aria-label="Pausa"><div class="pause-card">
      <h2>${ot('PAUSA', 'ot-title')}</h2>
      <button class="btn btn-yellow" data-a="resume">${ICON.play}<span>Continuar</span></button>
      <button class="btn btn-blue" data-a="restart">${ICON.restart}<span>Reiniciar</span></button>
      <button class="btn btn-pink" data-a="menu">${ICON.home}<span>Menu</span></button>
      <div class="pause-toggles">
        <button class="toggle t-sound ${muted ? '' : 'on'}" aria-pressed="${!muted}">${muted ? ICON.mute : ICON.sound}<span>Som</span></button>
        <button class="toggle t-auto touch-only ${this.settings.autoAccel ? 'on' : ''}" aria-pressed="${!!this.settings.autoAccel}">${ICON.auto}<span>Acelerar auto</span></button>
        <button class="toggle t-full touch-only">${ICON.full}<span>Tela cheia</span></button>
      </div></div></div>`);
    el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => this._pauseAction(b.dataset.a)));
    const ts = el.querySelector('.t-sound');
    ts.addEventListener('click', () => {
      const m = this.audio ? (this.audio.toggleMute ? this.audio.toggleMute() : (this.audio.mute?.(!this.audio.muted), this.audio.muted)) : false;
      ts.classList.toggle('on', !m); ts.setAttribute('aria-pressed', String(!m));
      ts.querySelector('svg').outerHTML = m ? ICON.mute : ICON.sound;
    });
    const ta = el.querySelector('.t-auto');
    ta.addEventListener('click', () => {
      this.settings.autoAccel = !this.settings.autoAccel; this._saveSettings();
      try { this.input?._syncGasButton?.(); } catch (e) { /* */ }
      ta.classList.toggle('on', this.settings.autoAccel); ta.setAttribute('aria-pressed', String(this.settings.autoAccel));
    });
    el.querySelector('.t-full').addEventListener('click', () => this.toggleFullscreen());
    if (cur) cur.remove();
    this.L.modal.appendChild(el);
    this._nav = (a) => { if (a === 'back') this._pauseAction('resume'); else this._btnNav(el, a); };
    setTimeout(() => el.querySelector('[data-a="resume"]').focus({ preventScroll: true }), 30);
  }

  // ============================================================ RESULTS
  _resultRows(standings) {
    return standings.map((s, i) => {
      const pos = i + 1;
      const isMe = !!(s.isPlayer || s.kart?.isPlayer);
      let t;
      if (!s.finished) t = '<span class="rr-run">correndo</span>';
      else if (i === 0 || s.gap == null || s.gap <= 0) t = formatTime(s.time);
      else t = formatGap(s.gap);
      return `<div class="rr ${isMe ? 'me' : ''} p${Math.min(pos, 4)}" style="--d:${i * 55}ms">
        <span class="rr-pos">${ot(String(pos), 'ot-rpos')}<small>º</small></span>
        ${this._avatarHTML(s, 'av-sm')}
        <span class="rr-name">${esc(s.name || this._avatarData(s).name)}</span>
        <span class="rr-time">${t}</span>
        <span class="pts">+${s.points ?? 0}</span></div>`;
    }).join('');
  }

  showRaceResults({ cupLabel = '', trackName = '', standings = [], isLastRace = false } = {}) {
    this.showHUD(false); this.L.flash.innerHTML = '';
    return new Promise((resolve) => {
      const el = h(`<div class="modal results" role="dialog" aria-label="Resultado da corrida"><div class="res-shade"></div>
        <div class="res-panel">
          <h2 class="res-title">${ot('ÓTIMA CORRIDA!', 'ot-title')}</h2>
          <p class="res-sub">${esc([cupLabel, trackName].filter(Boolean).join(' · ').toUpperCase())}</p>
          <div class="res-rows">${this._resultRows(standings)}</div>
          <div class="res-btns">
            <button class="btn btn-yellow" data-r="next">${isLastRace ? ICON.trophy : ICON.play}<span>${isLastRace ? 'Premiação' : 'Pódio'}</span></button>
            <button class="btn btn-blue" data-r="standings">${ICON.list}<span>Classificação</span></button>
          </div></div></div>`);
      this._resultsEl = el;
      this.L.modal.innerHTML = ''; this.L.modal.appendChild(el);
      let done = false;
      const fin = (r) => { if (done) return; done = true; this._sfx('confirm'); this._nav = null; this._resultsEl = null; el.classList.add('out'); setTimeout(() => { el.remove(); resolve(r); }, 260); };
      el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => fin(b.dataset.r)));
      this._nav = (a) => { if (a !== 'back') this._btnNav(el, a); };
      setTimeout(() => el.querySelector('[data-r="next"]')?.focus({ preventScroll: true }), 400);
    });
  }
  /** Extra: refresh the open results list (e.g. as CPU karts keep finishing). */
  updateRaceResults(standings) {
    const box = this._resultsEl?.querySelector('.res-rows'); if (!box) return;
    box.innerHTML = this._resultRows(standings); box.classList.add('no-anim');
  }

  showCupStandings(rows = []) {
    this.showHUD(false);
    return new Promise((resolve) => {
      const r = rows.map((s, i) => {
        const isMe = !!(s.isPlayer || s.kart?.isPlayer);
        return `<div class="rr ${isMe ? 'me' : ''} p${Math.min(i + 1, 4)}" style="--d:${i * 55}ms">
          <span class="rr-pos">${ot(String(i + 1), 'ot-rpos')}<small>º</small></span>${this._avatarHTML(s, 'av-sm')}
          <span class="rr-name">${esc(s.name || this._avatarData(s).name)}</span>
          <span class="rr-time">${s.points != null ? `<span class="pts pts-small">+${s.points}</span>` : ''}</span>
          <span class="total">${s.totalPoints ?? s.total ?? 0}<small>pts</small></span></div>`;
      }).join('');
      const el = h(`<div class="modal results standings" role="dialog" aria-label="Classificação"><div class="res-shade"></div>
        <div class="res-panel"><h2 class="res-title">${ot('CLASSIFICAÇÃO', 'ot-title ot-cyan')}</h2>
        <p class="res-sub">${esc(CUP_NAME.toUpperCase())}${this._ccKey ? ' · ' + esc(this.ccClasses[this._ccKey]?.label || '') : ''}</p>
        <div class="res-rows">${r}</div>
        <div class="res-btns"><button class="btn btn-yellow" data-r="ok">${ICON.play}<span>Continuar</span></button></div></div></div>`);
      this.L.modal.innerHTML = ''; this.L.modal.appendChild(el);
      let done = false;
      const fin = () => { if (done) return; done = true; this._sfx('confirm'); this._nav = null; el.classList.add('out'); setTimeout(() => { el.remove(); resolve('continue'); }, 260); };
      el.querySelector('[data-r]').addEventListener('click', fin);
      this._nav = (a) => { if (a === 'back') fin(); else this._btnNav(el, a); };
      setTimeout(() => el.querySelector('[data-r]')?.focus({ preventScroll: true }), 400);
    });
  }

  // Transparent overlay over the 3D podium ceremony: title on top, compact standings + buttons at the bottom.
  // buttons: [{id, label, icon, cls}] → resolves the tapped id.
  _podiumOverlay({ head = '', title = '', sub = '', titleCls = '', rows = [], pointsKey = 'totalPoints', plus = false, buttons = [] } = {}) {
    this.showHUD(false); this.L.flash.innerHTML = ''; this._stopConfetti();
    return new Promise((resolve) => {
      const chips = rows.map((e, i) => {
        const me = e.isPlayer || e.kart?.isPlayer;
        const pts = e[pointsKey] ?? e.points ?? 0;
        return `<span class="chip ${me ? 'me' : ''} c${Math.min(i + 1, 4)}" style="--d:${i * 60}ms"><i>${i + 1}º</i>${this._avatarHTML(e, 'av-xs')}<span>${esc(e.name || this._avatarData(e).name)}</span><b>${plus ? '+' : ''}${pts}</b></span>`;
      }).join('');
      const btns = buttons.map((b, i) => `<button class="btn ${b.cls || (i ? 'btn-blue' : 'btn-yellow')}" data-r="${b.id}">${b.icon || ''}<span>${esc(b.label)}</span></button>`).join('');
      const el = h(`<div class="modal cupend ceremony" role="dialog" aria-label="Pódio">
        <div class="cer-top">
          ${head ? `<div class="ce-head">${head}</div>` : ''}
          <h2 class="ce-title">${ot(title, 'ot-title ot-big ' + titleCls)}</h2>
          ${sub ? `<p class="ce-sub">${esc(sub)}</p>` : ''}
        </div>
        <div class="cer-bottom"><div class="chips">${chips}</div><div class="cer-btns">${btns}</div></div></div>`);
      this.L.modal.innerHTML = ''; this.L.modal.appendChild(el);
      let done = false;
      const fin = (r) => { if (done) return; done = true; this._sfx('confirm'); this._nav = null; el.classList.add('out'); setTimeout(() => { el.remove(); resolve(r); }, 260); };
      el.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => fin(b.dataset.r)));
      this._nav = (a) => { if (a === 'ok') fin(buttons[0]?.id); else if (a !== 'back') this._btnNav(el, a); };
      setTimeout(() => el.querySelector('[data-r]')?.focus({ preventScroll: true }), 1600);
    });
  }

  /** Podium after a regular race (3D ceremony behind). Resolves 'next' | 'standings'. */
  showRacePodium({ raceIndex = 0, totalRaces = 4, trackName = '', standings = [] } = {}) {
    const me = standings.findIndex(s => s.isPlayer || s.kart?.isPlayer) + 1;
    return this._podiumOverlay({
      head: esc(`PÓDIO · CORRIDA ${raceIndex + 1}/${totalRaces}`),
      title: me === 1 ? 'VITÓRIA!' : me > 0 && me <= 3 ? `${me}º LUGAR!` : 'PÓDIO',
      sub: trackName.toUpperCase(), titleCls: me > 0 && me <= 3 ? '' : 'ot-cyan',
      rows: standings, pointsKey: 'points', plus: true,
      buttons: [{ id: 'next', label: 'Próxima corrida', icon: ICON.play }, { id: 'standings', label: 'Classificação', icon: ICON.list }],
    });
  }

  showCupEnd({ podium = [], rows = [], playerPlace = 1, ccLabel, ceremony = false } = {}) {
    if (ceremony) {
      const place = playerPlace || 1;
      const cc = ccLabel || (this._ccKey ? this.ccClasses[this._ccKey]?.label : '');
      return this._podiumOverlay({
        head: `${esc(CUP_NAME)}${cc ? `<span class="cc-badge">${esc(cc)}</span>` : ''}`,
        title: place === 1 ? 'CAMPEÃO!' : `${place}º LUGAR`,
        sub: place === 1 ? 'Você ganhou o troféu de ouro!' : place === 2 ? 'Você ganhou o troféu de prata!' : place === 3 ? 'Você ganhou o troféu de bronze!' : 'Continue treinando — a próxima é sua!',
        titleCls: place <= 3 ? '' : 'ot-cyan', rows, pointsKey: 'totalPoints',
        buttons: [{ id: 'menu', label: 'Menu principal', icon: ICON.home }],
      });
    }
    this.showHUD(false);
    return new Promise((resolve) => {
      const place = playerPlace || 1;
      const tier = place <= 3 ? place : 1;
      const title = place === 1 ? 'CAMPEÃO!' : `${place}º LUGAR`;
      const sub = place === 1 ? 'Você ganhou o troféu de ouro!' : place === 2 ? 'Você ganhou o troféu de prata!' : place === 3 ? 'Você ganhou o troféu de bronze!' : 'Continue treinando — a próxima é sua!';
      const cc = ccLabel || (this._ccKey ? this.ccClasses[this._ccKey]?.label : '');
      const pod = podium.length ? podium : rows.slice(0, 3);
      const step = (e, n) => e ? `<div class="pod pod${n}" style="--d:${[0, 500, 250, 750][n]}ms">
          ${this._avatarHTML(e, 'av-pod')}<span class="pod-name">${esc(e.name || this._avatarData(e).name)}</span>
          <div class="pod-block"><b>${n}</b><small>${e.totalPoints ?? e.points ?? 0} pts</small></div></div>` : '<div class="pod"></div>';
      const rest = (rows.length > 3 ? rows.slice(3) : []).map((e, i) => `<span class="chip ${e.isPlayer || e.kart?.isPlayer ? 'me' : ''}"><i>${i + 4}</i>${this._avatarHTML(e, 'av-xs')}<span>${esc(e.name || this._avatarData(e).name)}</span><b>${e.totalPoints ?? 0}</b></span>`).join('');
      const el = h(`<div class="modal cupend" role="dialog" aria-label="Fim da copa"><canvas class="confetti"></canvas>
        <div class="ce-head">${esc(CUP_NAME)}${cc ? `<span class="cc-badge">${esc(cc)}</span>` : ''}</div>
        <div class="ce-trophy ${place > 3 ? 'dim' : ''}"><div class="rays"></div>${trophySVG(tier)}</div>
        <h2 class="ce-title">${ot(title, 'ot-title ot-big')}</h2>
        <p class="ce-sub">${esc(sub)}</p>
        <div class="podium">${step(pod[1], 2)}${step(pod[0], 1)}${step(pod[2], 3)}</div>
        <div class="chips">${rest}</div>
        <button class="btn btn-yellow ce-btn">${ICON.home}<span>Menu principal</span></button></div>`);
      this.L.modal.innerHTML = ''; this.L.modal.appendChild(el);
      this._sfx(place <= 3 ? 'win' : 'lose');
      this._startConfetti(el.querySelector('.confetti'), place <= 3 ? 1 : 0.35);
      let done = false;
      const fin = () => { if (done) return; done = true; this._sfx('confirm'); this._nav = null; el.classList.add('out'); setTimeout(() => { this._stopConfetti(); el.remove(); resolve('menu'); }, 300); };
      el.querySelector('.ce-btn').addEventListener('click', fin);
      this._nav = (a) => { if (a === 'ok') fin(); };
      setTimeout(() => el.querySelector('.ce-btn')?.focus({ preventScroll: true }), 900);
    });
  }

  _startConfetti(cv, density = 1) {
    this._stopConfetti();
    const g = cv.getContext('2d'); const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const cols = ['#ffc928', '#ff4fa3', '#36e0ff', '#3ccf5a', '#ffffff', '#a38bff', '#ff7a2f'];
    let W = 0, Hh = 0;
    const resize = () => { W = cv.width = Math.round(cv.clientWidth * dpr); Hh = cv.height = Math.round(cv.clientHeight * dpr); };
    resize();
    const N = Math.round(140 * density);
    const ps = Array.from({ length: N }, () => ({ x: Math.random() * W, y: Math.random() * Hh - Hh, vx: (Math.random() - 0.5) * 30, vy: 40 + Math.random() * 70, r: Math.random() * 6, vr: (Math.random() - 0.5) * 6, w: (3 + Math.random() * 4) * dpr, h: (6 + Math.random() * 6) * dpr, c: cols[(Math.random() * cols.length) | 0] }));
    let last = performance.now();
    const loop = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      if (cv.clientWidth * dpr !== W) resize();
      g.clearRect(0, 0, W, Hh);
      for (const p of ps) {
        p.x += p.vx * dt * dpr; p.y += p.vy * dt * dpr; p.r += p.vr * dt;
        if (p.y > Hh + 20) { p.y = -20; p.x = Math.random() * W; }
        g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, Math.cos(p.r * 1.7)); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
      }
      this._confRaf = requestAnimationFrame(loop);
    };
    this._confRaf = requestAnimationFrame(loop);
  }
  _stopConfetti() { if (this._confRaf) cancelAnimationFrame(this._confRaf); this._confRaf = 0; }
}

export default UI;
