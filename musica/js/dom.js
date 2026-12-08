/**
 * DOM seguro: texto sempre entra como textNode (nunca innerHTML),
 * então nomes de faixas e rádios vindos da internet não executam nada.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'style' && typeof value === 'object') {
        for (const [p, v] of Object.entries(value)) {
          if (p.startsWith('--')) el.style.setProperty(p, v); else el.style[p] = v;
        }
      } else if (key === 'dataset') Object.assign(el.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'ref') value(el);
      else if (key === 'value' || key === 'checked') el[key] = value;
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, String(value));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function render(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

/** Ícones (traços SVG estáticos e confiáveis). */
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  search: 'M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.3 4.3-1.4 1.4-4.3-4.3A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z',
  library: 'M4 3h2v18H4zm4 0h2v18H8zm4.6.6 1.9-.6 5.5 17.1-1.9.6z',
  play: 'M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z',
  pause: 'M6 4h4v16H6zm8 0h4v16h-4z',
  next: 'M5 5.5v13a1 1 0 0 0 1.55.83L15 13.7V19h2V5h-2v5.3L6.55 4.67A1 1 0 0 0 5 5.5z',
  prev: 'M19 5.5v13a1 1 0 0 1-1.55.83L9 13.7V19H7V5h2v5.3l8.45-5.63A1 1 0 0 1 19 5.5z',
  shuffle: 'M16 3h5v5l-1.8-1.8-3.6 3.6-1.4-1.4 3.6-3.6zM3 6h4.2l9.6 10H19l-1.8-1.8 1.4-1.4L22 16l-3.4 3.4-1.4-1.4L19 18h-3.1L6.3 8H3zm0 10h3.3l2.4-2.5 1.4 1.4L7.2 18H3z',
  repeat: 'M7 7h10V4l4 4-4 4V9H7v4H5V9a2 2 0 0 1 2-2zm10 10H7v3l-4-4 4-4v3h10v-4h2v4a2 2 0 0 1-2 2z',
  heart: 'M12 21s-7.5-4.6-10-9.3C.4 8.6 2.4 4.5 6.2 4.1c2.1-.2 3.9 1 5.8 3 1.9-2 3.7-3.2 5.8-3 3.8.4 5.8 4.5 4.2 7.6C19.5 16.4 12 21 12 21z',
  heartLine: 'M12 21s-7.5-4.6-10-9.3C.4 8.6 2.4 4.5 6.2 4.1c2.1-.2 3.9 1 5.8 3 1.9-2 3.7-3.2 5.8-3 3.8.4 5.8 4.5 4.2 7.6C19.5 16.4 12 21 12 21zm0-2.4c2.4-1.6 6.3-4.6 7.9-7.8 1-2-.2-4.5-2.3-4.7-1.4-.1-2.7.8-4.4 2.7L12 9.1l-1.2-1.3C9.1 5.9 7.8 5 6.4 5.1 4.3 5.3 3.1 7.8 4.1 9.8c1.6 3.2 5.5 6.2 7.9 7.8z',
  more: 'M12 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z',
  close: 'M5.6 4.2 12 10.6l6.4-6.4 1.4 1.4-6.4 6.4 6.4 6.4-1.4 1.4-6.4-6.4-6.4 6.4-1.4-1.4 6.4-6.4-6.4-6.4z',
  down: 'M5.6 8.3 12 14.7l6.4-6.4 1.4 1.4L12 17.5 4.2 9.7z',
  back: 'M15.7 4.3 8 12l7.7 7.7-1.4 1.4L5.2 12l9.1-9.1z',
  queue: 'M3 5h13v2H3zm0 5h13v2H3zm0 5h8v2H3zm12 0 6 3.5-6 3.5z',
  timer: 'M9 1h6v2H9zm3 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm-1 2h2v4.6l3 1.8-1 1.7-4-2.4z',
  plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  radio: 'M4 8h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zm3.3-1.9L17.6 2l.8 1.8L12 6.4zM8 11.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM15 12v2h4v-2zm0 4v2h4v-2z',
  music: 'M9 3h12v13.5a3.5 3.5 0 1 1-2-3.16V7h-8v11.5A3.5 3.5 0 1 1 9 15.34z',
  share: 'M18 2a3 3 0 1 1-2.2 5l-7 3.6a3 3 0 0 1 0 2.8l7 3.6a3 3 0 1 1-.9 1.8l-7-3.6a3 3 0 1 1 0-4.4l7-3.6A3 3 0 0 1 18 2z',
  trash: 'M9 3h6l1 2h4v2H4V5h4zm-3 6h12l-1 12H7z',
  edit: 'M4 17.2V20h2.8l8.3-8.3-2.8-2.8zM19.7 7.1a1 1 0 0 0 0-1.4l-1.4-1.4a1 1 0 0 0-1.4 0l-1.3 1.3 2.8 2.8z',
  settings: 'M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z',
  download: 'M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3zM4 18h16v2H4z',
  upload: 'M11 16h2V6.8l3.3 3.3 1.4-1.4L12 3 6.3 8.7l1.4 1.4L11 6.8zM4 18h16v2H4z',
  external: 'M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  install: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5zm4 2h2v5h2l-3 3-3-3h2z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  wave: 'M3 10h2v4H3zm4-4h2v12H7zm4-3h2v18h-2zm4 5h2v8h-2zm4 3h2v2h-2z',
};

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', PATHS[name] ?? PATHS.music);
  svg.append(path);
  if (name === 'repeat-one') {
    path.setAttribute('d', PATHS.repeat);
    const t = document.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', '12'); t.setAttribute('y', '15.2'); t.setAttribute('text-anchor', 'middle');
    t.setAttribute('font-size', '7'); t.setAttribute('font-weight', '900');
    t.textContent = '1';
    svg.append(t);
  }
  return svg;
}

/** Capa: imagem (se houver) com fallback de gradiente + iniciais. */
export function cover(item, cls = '') {
  const initials = String(item?.title ?? '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '♪';
  const hue = [...String(item?.id ?? item?.title ?? '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const box = h('div', { class: `cover ${cls}`.trim(), style: { '--h': String(hue) } },
    h('span', { class: 'cover-fallback', 'aria-hidden': 'true' }, item?.kind === 'radio' ? icon('radio') : initials));
  if (item?.art) {
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove(), { once: true });
    img.addEventListener('load', () => box.classList.add('has-img'), { once: true });
    img.src = item.art;
    box.append(img);
  }
  return box;
}

export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60) % 60;
  const hrs = Math.floor(sec / 3600);
  return hrs ? `${hrs}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function fmtCount(n) {
  if (!Number.isFinite(n)) return '';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',')} mi`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace('.', ',')} mil`;
  return String(n);
}

/* ---- Avisos rápidos ---- */
let toastTimer;
export function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) { el = h('div', { id: 'toast', role: 'status' }); document.body.append(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ---- Folha inferior (menus e diálogos) ---- */
export function sheet(title, build) {
  const close = () => {
    wrap.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => wrap.remove(), 220);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const body = h('div', { class: 'sheet-body' });
  const wrap = h('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
      title ? h('h3', { class: 'sheet-title' }, title) : null,
      body));
  document.body.append(wrap);
  document.addEventListener('keydown', onKey);
  build(body, close);
  requestAnimationFrame(() => wrap.classList.add('open'));
  setTimeout(() => body.querySelector('input, button')?.focus(), 60);
  return close;
}

/** Menu de ações em folha inferior. */
export function actionSheet(title, actions) {
  return sheet(title, (body, close) => {
    for (const a of actions.filter(Boolean)) {
      body.append(h('button', {
        class: `sheet-action ${a.danger ? 'danger' : ''}`,
        onclick: () => { close(); a.run(); },
      }, icon(a.icon), h('span', null, a.label)));
    }
  });
}

/** Pede um texto (ex.: nome da playlist). */
export function promptSheet(title, { value = '', placeholder = '', ok = 'Salvar' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    sheet(title, (body, close) => {
      const input = h('input', { class: 'input', value, placeholder, maxlength: '80', 'aria-label': title });
      const submit = () => { done = true; close(); resolve(input.value.trim() || null); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
      body.append(input, h('div', { class: 'row-end' },
        h('button', { class: 'btn ghost', onclick: () => { done = true; close(); resolve(null); } }, 'Cancelar'),
        h('button', { class: 'btn primary', onclick: submit }, ok)));
      const obs = new MutationObserver(() => { if (!body.isConnected) { obs.disconnect(); if (!done) resolve(null); } });
      obs.observe(document.body, { childList: true });
    });
  });
}
