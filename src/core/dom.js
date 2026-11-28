/**
 * Utilitários de DOM seguros: o conteúdo de texto SEMPRE entra via textNode,
 * nunca via innerHTML — isso elimina a classe de XSS que existia no original.
 */
import { ICONS } from './icons.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Cria um elemento.
 * @param {string} tag
 * @param {Record<string, any>|null} [props]
 * @param  {...any} children strings, números, nós, arrays ou null/false
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) applyProps(el, props);
  append(el, children);
  return el;
}

export function applyProps(el, props) {
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class' || key === 'className') el.className = value;
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, v); // variáveis CSS
        else el.style[prop] = v;
      }
    }
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'ref' && typeof value === 'function') value(el);
    else if (key === 'value') el.value = value;
    else if (key in el && typeof value !== 'string' && key !== 'list') el[key] = value;
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
}

export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === true) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** Substitui o conteúdo de um elemento. */
export function render(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

/** Ícone SVG a partir do conjunto interno (conteúdo estático e confiável). */
export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const def = ICONS[name] || ICONS.sparkles;
  for (const d of def) {
    if (typeof d === 'string') {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    } else {
      const node = document.createElementNS(SVG_NS, d.t);
      for (const [k, v] of Object.entries(d)) if (k !== 't') node.setAttribute(k, v);
      svg.append(node);
    }
  }
  return svg;
}

/** Botão padrão. */
export function button(label, { variant = '', icon: iconName, onClick, title, type = 'button', ...rest } = {}) {
  const b = h('button', { class: `btn ${variant}`.trim(), type, title: title || null, onclick: onClick, ...rest });
  if (iconName) b.append(icon(iconName, 'sm'));
  if (label) b.append(h('span', null, label));
  if (!label && title) b.setAttribute('aria-label', title);
  return b;
}

export function iconButton(iconName, title, onClick, variant = 'ghost') {
  return h('button', { class: `btn icon-only ${variant}`, type: 'button', title, 'aria-label': title, onclick: onClick }, icon(iconName));
}

export function spinner() { return h('span', { class: 'spinner', role: 'status', 'aria-label': '…' }); }

/** Ajusta a altura de um textarea ao conteúdo. */
export function autoGrow(textarea) {
  const fit = () => {
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  };
  textarea.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return fit;
}

/** Controle segmentado acessível. */
export function segmented(options, value, onChange, { label } = {}) {
  const wrap = h('div', { class: 'segmented', role: 'group', 'aria-label': label || null });
  const buttons = options.map((opt) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(opt.value === value), title: opt.title || null }, opt.label);
    b.addEventListener('click', () => {
      buttons.forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      onChange(opt.value);
    });
    return b;
  });
  wrap.append(...buttons);
  wrap.setValue = (v) => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].value === v)));
  return wrap;
}

/** Grupo de chips de seleção única. */
export function chipGroup(options, value, onChange, { wrap = false } = {}) {
  const el = h('div', { class: `chips ${wrap ? 'wrap' : ''}`.trim(), role: 'group' });
  let current = value;
  const chips = options.map((opt) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(opt.value === value),
    onclick: () => {
      current = opt.value;
      chips.forEach((c, i) => c.setAttribute('aria-pressed', String(options[i].value === current)));
      onChange(opt.value);
    },
  }, opt.icon ? icon(opt.icon, 'sm') : null, opt.label));
  el.append(...chips);
  el.setValue = (v) => { current = v; chips.forEach((c, i) => c.setAttribute('aria-pressed', String(options[i].value === v))); };
  return el;
}

export function field(labelText, control, hint) {
  const id = control.id || `f-${Math.random().toString(36).slice(2, 9)}`;
  control.id = id;
  return h('div', { class: 'field' },
    h('label', { for: id }, labelText),
    control,
    hint ? h('span', { class: 'hint' }, hint) : null);
}

export function select(options, value, onChange) {
  const el = h('select', { class: 'select', onchange: (e) => onChange(e.target.value) },
    options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
  return el;
}

export function toggle(labelText, checked, onChange) {
  const input = h('input', { type: 'checkbox', checked, onchange: (e) => onChange(e.target.checked) });
  return h('label', { class: 'switch' }, input, h('span', null, labelText));
}

export function progressBar() {
  const bar = h('span');
  const el = h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, bar);
  el.set = (pct) => {
    if (pct == null) { el.classList.add('indeterminate'); el.removeAttribute('aria-valuenow'); return; }
    el.classList.remove('indeterminate');
    const v = Math.max(0, Math.min(100, pct));
    bar.style.width = `${v}%`;
    el.setAttribute('aria-valuenow', String(Math.round(v)));
  };
  return el;
}

export function emptyState(iconName, title, text, action) {
  return h('div', { class: 'empty' }, icon(iconName), h('strong', null, title), text ? h('p', null, text) : null, action || null);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}
