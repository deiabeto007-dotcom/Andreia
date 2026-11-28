import { h, button } from '../core/dom.js';
import { t, timeAgo } from '../core/i18n.js';
import { updateItem, deleteItem } from '../core/db.js';
import { downloadBlob, shareBlob, safeFileName, extFromType, copyText, shareText } from '../core/files.js';
import { sendTo } from '../core/router.js';
import { openModal, confirmDialog } from './modal.js';
import { toast } from './toast.js';

/** Ações comuns para uma mídia (usadas na galeria, resultados e ferramentas). */
export async function downloadItem(item) {
  if (item.blob) downloadBlob(item.blob, safeFileName(item.prompt || item.title, extFromType(item.blob.type)));
  else if (item.text) downloadBlob(new Blob([item.text], { type: 'text/plain;charset=utf-8' }), safeFileName(item.title || 'texto', 'txt'));
}

export async function shareItem(item) {
  try {
    if (item.blob) {
      const ok = await shareBlob(item.blob, safeFileName(item.prompt || item.title, extFromType(item.blob.type)), item.prompt || '');
      if (!ok) { await downloadItem(item); toast(t('common.shareFallback')); }
    } else if (item.text) {
      if (!(await shareText(item.text))) { await copyText(item.text); toast(t('common.copied'), { type: 'success' }); }
    }
  } catch (err) {
    toast(String(err.message || err), { type: 'error' });
  }
}

/** Abre o visualizador de um item da galeria. */
export function openViewer(item, { onChange } = {}) {
  const url = item.blob ? URL.createObjectURL(item.blob) : null;
  let fav = item.favorite === 1;
  const favBtn = button(fav ? t('gallery.unfavorite') : t('gallery.favorite'), {
    variant: 'sm', icon: 'heart',
    onClick: async () => {
      fav = !fav;
      await updateItem(item.id, { favorite: fav });
      favBtn.querySelector('span').textContent = fav ? t('gallery.unfavorite') : t('gallery.favorite');
      onChange?.();
    },
  });

  let media;
  if (item.kind === 'image' && url) media = h('div', { class: 'viewer-media checker' }, h('img', { src: url, alt: item.prompt || item.title || '' }));
  else if (item.kind === 'audio' && url) media = h('audio', { src: url, controls: true, style: { width: '100%' } });
  else media = null;

  const meta = item.meta || {};
  const details = h('dl', { class: 'kv' },
    h('dt', null, t('gallery.created')), h('dd', null, timeAgo(item.createdAt)),
    meta.engine ? [h('dt', null, t('gallery.engine')), h('dd', null, meta.engine)] : null,
    meta.model ? [h('dt', null, t('gallery.model')), h('dd', null, meta.model)] : null,
    meta.width ? [h('dt', null, t('gallery.size')), h('dd', null, `${meta.width} × ${meta.height}`)] : null,
    meta.seed != null ? [h('dt', null, 'Seed'), h('dd', null, String(meta.seed))] : null);

  const body = [
    media,
    item.prompt ? h('div', { class: 'card flat' }, h('p', { class: 'subtle' }, t('gallery.prompt')), h('p', null, item.prompt)) : null,
    item.text ? h('div', { class: 'card flat' }, h('p', { style: { whiteSpace: 'pre-wrap' } }, item.text)) : null,
    details,
  ];

  const actions = [
    favBtn,
    button(t('common.share'), { variant: 'sm', icon: 'share', onClick: () => shareItem(item) }),
    button(t('common.download'), { variant: 'sm', icon: 'download', onClick: () => downloadItem(item) }),
  ];
  if (item.prompt) {
    actions.push(button(t('gallery.reuse'), {
      variant: 'sm', icon: 'refresh',
      onClick: () => { modal.close(); sendTo('imagem', { prompt: item.prompt }); },
    }));
  }
  if (item.kind === 'image' && item.blob) {
    actions.push(button(t('gallery.edit'), {
      variant: 'sm', icon: 'wand',
      onClick: () => { modal.close(); sendTo('ferramentas', { blob: item.blob, name: item.prompt }); },
    }));
  }
  if (item.text) {
    actions.push(button(t('common.copy'), { variant: 'sm', icon: 'copy', onClick: async () => { await copyText(item.text); toast(t('common.copied'), { type: 'success' }); } }));
  }
  actions.push(button(t('common.delete'), {
    variant: 'sm danger', icon: 'trash',
    onClick: async () => {
      if (!(await confirmDialog(t('gallery.deleteConfirm'), { danger: true, okLabel: t('common.delete') }))) return;
      await deleteItem(item.id);
      modal.close();
      toast(t('gallery.deleted'));
      onChange?.();
    },
  }));

  const modal = openModal({
    title: item.title || (item.kind === 'image' ? t('gallery.image') : t('gallery.text')),
    body,
    actions,
    className: 'viewer',
    onClose: () => url && URL.revokeObjectURL(url),
  });
  return modal;
}
