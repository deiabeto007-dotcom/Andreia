import { h, icon, render, button } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { listItems, onItemsChange } from '../core/db.js';
import { getGpuInfo, deviceSummary } from '../core/device.js';
import { canInstall, onInstallAvailable, promptInstall } from '../core/pwa.js';
import { openViewer } from '../ui/viewer.js';

function tile(href, iconName, title, text, { accent = false, badge } = {}) {
  return h('a', { class: 'tile', href },
    h('span', { class: `tile-icon ${accent ? 'accent' : ''}` }, icon(iconName)),
    badge ? h('span', { class: 'badge brand' }, badge) : null,
    h('strong', null, title),
    h('span', null, text));
}

function greeting() {
  const hr = new Date().getHours();
  if (hr < 12) return t('home.morning');
  if (hr < 18) return t('home.afternoon');
  return t('home.evening');
}

export function createPage() {
  const recent = h('div');
  const deviceCard = h('div', { class: 'card flat' });
  const installSlot = h('div');
  const urls = [];

  const el = h('div', { class: 'stack' },
    h('section', { class: 'hero' },
      h('p', { class: 'subtle' }, greeting()),
      h('h1', null, t('home.title1'), ' ', h('span', { class: 'gradient-text' }, t('home.title2'))),
      h('p', null, t('home.subtitle')),
      h('div', { class: 'row' },
        h('a', { class: 'btn primary lg', href: '#/imagem' }, icon('sparkles', 'sm'), h('span', null, t('home.ctaImage'))),
        h('a', { class: 'btn lg', href: '#/chat' }, icon('chat', 'sm'), h('span', null, t('home.ctaChat'))))),
    installSlot,
    h('h2', { class: 'section-title' }, t('home.create')),
    h('div', { class: 'grid-2' },
      tile('#/imagem', 'image', t('home.tile.image'), t('home.tile.imageText')),
      tile('#/imagem/cinema', 'film', t('home.tile.cinema'), t('home.tile.cinemaText'), { accent: true }),
      tile('#/chat', 'chat', t('home.tile.chat'), t('home.tile.chatText')),
      tile('#/ferramentas/remover-fundo', 'eraser', t('tools.removeBg'), t('tools.removeBgText'), { accent: true }),
      tile('#/ferramentas/transcrever', 'mic', t('tools.transcribe'), t('tools.transcribeText')),
      tile('#/ferramentas', 'wand', t('home.tile.more'), t('home.tile.moreText'), { accent: true })),
    h('h2', { class: 'section-title' }, t('home.recent')),
    recent,
    h('h2', { class: 'section-title' }, t('home.device')),
    deviceCard,
    h('div', { class: 'card notice flat' },
      h('div', { class: 'card-title' }, icon('shield', 'sm'), t('home.privacyTitle')),
      h('p', { class: 'muted' }, t('home.privacyText'))));

  function renderInstall(available) {
    render(installSlot, available ? h('div', { class: 'card warn flat row between' },
      h('div', { class: 'row nowrap grow' }, icon('install'), h('div', null, h('strong', null, t('pwa.installTitle')), h('p', { class: 'subtle' }, t('pwa.installText')))),
      button(t('pwa.install'), { variant: 'primary sm', onClick: () => promptInstall() })) : null);
  }
  renderInstall(canInstall());
  onInstallAvailable(renderInstall);

  async function loadRecent() {
    urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    const items = (await listItems({ kind: 'image', limit: 8 }).catch(() => []));
    if (!items.length) {
      render(recent, h('div', { class: 'card flat empty' }, icon('image'), h('strong', null, t('home.noRecent')), h('p', null, t('home.noRecentText'))));
      return;
    }
    render(recent, h('div', { class: 'media-grid' }, items.slice(0, 4).map((it) => {
      const url = URL.createObjectURL(it.thumb || it.blob);
      urls.push(url);
      return h('button', { class: 'media-card', type: 'button', title: it.prompt, onclick: () => openViewer(it) },
        h('img', { src: url, alt: it.prompt || '', loading: 'lazy' }));
    })));
  }

  async function loadDevice() {
    const gpu = await getGpuInfo();
    const d = deviceSummary();
    render(deviceCard, h('div', { class: 'row between' },
      h('div', { class: 'row nowrap' }, icon('cpu'),
        h('div', null,
          h('strong', null, gpu.supported ? t('home.gpuOk') : t('home.gpuNo')),
          h('p', { class: 'subtle' }, gpu.supported
            ? [gpu.vendor, gpu.architecture].filter(Boolean).join(' · ') || t('home.gpuGeneric')
            : t('home.gpuNoText')))),
      h('div', { class: 'row' },
        h('span', { class: `badge ${gpu.supported ? 'ok' : 'warn'}` }, gpu.supported ? 'WebGPU' : 'WASM'),
        d.memoryGB ? h('span', { class: 'badge' }, `${d.memoryGB}+ GB RAM`) : null,
        d.standalone ? h('span', { class: 'badge brand' }, t('home.installedBadge')) : null)));
  }

  onItemsChange(loadRecent);
  loadRecent();
  loadDevice();

  return { el, onShow: loadRecent };
}
