import { h, icon } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { listItems } from '../core/db.js';
import { openModal } from './modal.js';

/** Abre a galeria para escolher uma imagem. Resolve com o item ou null. */
export async function pickFromGallery() {
  const items = await listItems({ kind: 'image', limit: 60 });
  return new Promise((resolve) => {
    const urls = [];
    let chosen = null;
    const body = items.length
      ? h('div', { class: 'media-grid' }, items.map((it) => {
        const url = URL.createObjectURL(it.thumb || it.blob);
        urls.push(url);
        return h('button', { type: 'button', class: 'media-card', title: it.prompt, onclick: () => { chosen = it; modal.close(); } },
          h('img', { src: url, alt: it.prompt || '' }));
      }))
      : h('div', { class: 'empty' }, icon('grid'), h('strong', null, t('gallery.empty')));
    const modal = openModal({
      title: t('tools.fromGallery'),
      body,
      onClose: () => { urls.forEach((u) => URL.revokeObjectURL(u)); resolve(chosen); },
    });
  });
}
