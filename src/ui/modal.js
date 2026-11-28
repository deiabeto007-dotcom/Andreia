import { h, iconButton, button } from '../core/dom.js';
import { t } from '../core/i18n.js';

/**
 * Abre um diálogo modal (bottom sheet no celular).
 * @param {{title:string, body:Node|Node[], actions?:Node[], className?:string, onClose?:Function}} opts
 */
export function openModal({ title, body, actions = [], className = '', onClose }) {
  const dlg = h('dialog', { class: `modal ${className}`.trim(), 'aria-label': title });
  const close = () => dlg.close();
  dlg.append(
    h('div', { class: 'modal-head' }, h('h2', null, title), iconButton('x', t('common.close'), close)),
    h('div', { class: 'modal-body' }, body),
    actions.length ? h('div', { class: 'modal-foot' }, actions) : null,
  );
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => { onClose?.(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  return { dialog: dlg, close };
}

/** Confirmação simples. Resolve true/false. */
export function confirmDialog(message, { title = t('common.confirm'), okLabel = t('common.ok'), danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const { close } = openModal({
      title,
      body: h('p', { class: 'muted' }, message),
      actions: [
        button(t('common.cancel'), { variant: 'ghost', onClick: () => close() }),
        button(okLabel, { variant: danger ? 'danger' : 'primary', onClick: () => { result = true; close(); } }),
      ],
      onClose: () => resolve(result),
    });
  });
}
