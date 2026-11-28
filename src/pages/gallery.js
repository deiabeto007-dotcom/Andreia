import { h, icon, render, button, chipGroup, emptyState, formatBytes } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { listItems, onItemsChange, exportBackup, importBackup, clearItems, clearChats } from '../core/db.js';
import { getStorageInfo } from '../core/device.js';
import { downloadBlob, pickFiles } from '../core/files.js';
import { openViewer } from '../ui/viewer.js';
import { confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export function createPage() {
  const state = { filter: 'all', query: '' };
  const grid = h('div');
  const stats = h('p', { class: 'subtle' });
  let urls = [];
  let timer = null;

  const search = h('input', {
    class: 'input', type: 'search', placeholder: t('gallery.search'), 'aria-label': t('gallery.search'),
    oninput: () => { clearTimeout(timer); timer = setTimeout(() => { state.query = search.value; load(); }, 200); },
  });

  const filters = chipGroup([
    { value: 'all', label: t('gallery.all'), icon: 'grid' },
    { value: 'fav', label: t('gallery.favorites'), icon: 'heart' },
    { value: 'image', label: t('gallery.images'), icon: 'image' },
    { value: 'text', label: t('gallery.texts'), icon: 'fileText' },
  ], state.filter, (v) => { state.filter = v; load(); });

  async function load() {
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
    const opts = { query: state.query };
    if (state.filter === 'fav') opts.favorite = true;
    else if (state.filter !== 'all') opts.kind = state.filter;
    const items = await listItems(opts).catch(() => []);
    if (!items.length) {
      render(grid, state.query || state.filter !== 'all'
        ? emptyState('search', t('gallery.noMatch'))
        : emptyState('image', t('gallery.empty'), t('gallery.emptyText'), h('a', { class: 'btn primary', href: '#/imagem' }, icon('sparkles', 'sm'), h('span', null, t('home.ctaImage')))));
    } else {
      render(grid, h('div', { class: 'media-grid' }, items.map((it) => {
        let inner;
        if (it.kind === 'image' && (it.thumb || it.blob)) {
          const url = URL.createObjectURL(it.thumb || it.blob);
          urls.push(url);
          inner = h('img', { src: url, alt: it.prompt || it.title || '', loading: 'lazy' });
        } else {
          inner = h('div', { class: 'text-preview' }, icon(it.kind === 'audio' ? 'wave' : 'fileText'), h('strong', null, it.title || t('gallery.text')), h('span', null, (it.text || '').slice(0, 160)));
        }
        return h('button', { class: 'media-card', type: 'button', title: it.prompt || it.title, onclick: () => openViewer(it, { onChange: load }) },
          inner, it.favorite ? h('span', { class: 'fav' }, icon('heart', 'sm')) : null);
      })));
    }
    const info = await getStorageInfo();
    stats.textContent = t('gallery.stats', { n: items.length, used: formatBytes(info.usage), quota: formatBytes(info.quota) });
  }

  async function doExport() {
    toast(t('gallery.exporting'));
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    downloadBlob(blob, `faisca-backup-${new Date().toISOString().slice(0, 10)}.json`);
    toast(t('gallery.exported', { n: data.items.length }), { type: 'success' });
  }

  async function doImport() {
    const [file] = await pickFiles({ accept: 'application/json,.json' });
    if (!file) return;
    try {
      const res = await importBackup(JSON.parse(await file.text()));
      toast(t('gallery.imported', { n: res.items, c: res.chats }), { type: 'success' });
      load();
    } catch (err) {
      toast(String(err.message || err), { type: 'error' });
    }
  }

  async function doClear() {
    if (!(await confirmDialog(t('gallery.clearConfirm'), { danger: true, okLabel: t('gallery.clearAll') }))) return;
    await clearItems();
    await clearChats();
    toast(t('gallery.cleared'));
  }

  const el = h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, t('gallery.title')), stats)),
    search,
    filters,
    grid,
    h('details', { class: 'disclosure' },
      h('summary', null, h('span', { class: 'row nowrap' }, icon('database', 'sm'), t('gallery.backup'))),
      h('div', { class: 'disclosure-body' },
        h('p', { class: 'subtle' }, t('gallery.backupText')),
        h('div', { class: 'row' },
          button(t('gallery.export'), { variant: 'sm', icon: 'download', onClick: doExport }),
          button(t('gallery.import'), { variant: 'sm', icon: 'upload', onClick: doImport }),
          button(t('gallery.clearAll'), { variant: 'sm danger', icon: 'trash', onClick: doClear })))));

  onItemsChange(() => { if (!el.closest('[hidden]')) load(); });

  return { el, onShow: load };
}
