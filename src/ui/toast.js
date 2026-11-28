import { h, icon } from '../core/dom.js';

let stack;
function ensureStack() {
  if (!stack) {
    stack = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(stack);
  }
  return stack;
}

/**
 * Mostra uma notificação curta.
 * @param {string} message
 * @param {{type?:'info'|'success'|'error', action?:{label:string, onClick:Function}, duration?:number}} [opts]
 */
export function toast(message, { type = 'info', action, duration } = {}) {
  const iconName = type === 'success' ? 'check' : type === 'error' ? 'alert' : 'info';
  const el = h('div', { class: `toast ${type}` }, icon(iconName, 'sm'), h('div', { class: 'grow' }, message));
  const close = () => { el.style.opacity = '0'; setTimeout(() => el.remove(), 200); };
  if (action) {
    el.append(h('button', { class: 'btn sm', type: 'button', onclick: () => { action.onClick(); close(); } }, action.label));
  }
  ensureStack().append(el);
  const ms = duration ?? (type === 'error' ? 7000 : action ? 10000 : 3500);
  if (ms > 0) setTimeout(close, ms);
  return close;
}
