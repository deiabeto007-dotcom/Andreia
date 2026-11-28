import { h, icon, render } from './core/dom.js';
import { t } from './core/i18n.js';
import { parseHash, onRoute, navigate } from './core/router.js';

const NAV = [
  { page: '', icon: 'home', key: 'nav.home' },
  { page: 'imagem', icon: 'image', key: 'nav.image' },
  { page: 'chat', icon: 'chat', key: 'nav.chat' },
  { page: 'ferramentas', icon: 'wand', key: 'nav.tools' },
  { page: 'galeria', icon: 'grid', key: 'nav.gallery' },
];

const PAGES = {
  '': () => import('./pages/home.js'),
  imagem: () => import('./pages/image.js'),
  chat: () => import('./pages/chat.js'),
  ferramentas: () => import('./pages/tools.js'),
  galeria: () => import('./pages/gallery.js'),
  ajustes: () => import('./pages/settings.js'),
  compartilhado: () => import('./pages/shared.js'),
};

const TITLES = {
  '': 'nav.home', imagem: 'nav.image', chat: 'nav.chat', ferramentas: 'nav.tools',
  galeria: 'nav.gallery', ajustes: 'nav.settings', compartilhado: 'nav.shared',
};

export function mountApp(root) {
  const mounted = new Map();
  let current = null;

  const title = h('span', { class: 'page-title' });
  const topbar = h('header', { class: 'topbar' },
    h('a', { class: 'brand', href: '#/', 'aria-label': 'Faísca — início' },
      h('img', { src: './icons/icon.svg', alt: '', width: 30, height: 30 }),
      h('span', { class: 'wordmark' }, 'Faísca')),
    h('span', { class: 'spacer' }),
    title,
    h('a', { class: 'btn icon-only ghost', href: '#/ajustes', title: t('nav.settings'), 'aria-label': t('nav.settings') }, icon('settings')));

  const navLinks = NAV.map((n) => h('a', { class: 'nav-item', href: `#/${n.page}`, dataset: { page: n.page } },
    h('span', { class: 'nav-icon' }, icon(n.icon)),
    h('span', null, t(n.key))));
  const nav = h('nav', { class: 'bottom-nav', 'aria-label': t('nav.main') }, navLinks);
  const main = h('main', { class: 'main', id: 'main' });

  render(root, h('div', { class: 'app' }, topbar, nav, main));

  async function show({ page, params }) {
    if (!(page in PAGES)) { navigate(''); return; }
    navLinks.forEach((a) => {
      const active = a.dataset.page === page;
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    title.textContent = page ? t(TITLES[page]) : '';
    document.title = page ? `${t(TITLES[page])} · Faísca` : 'Faísca — Estúdio de IA';

    if (current && current.key !== page) {
      current.view.hidden = true;
      current.instance.onHide?.();
    }
    let entry = mounted.get(page);
    if (!entry) {
      const view = h('section', { class: 'view', 'aria-busy': 'true' }, h('div', { class: 'empty' }, h('span', { class: 'spinner' })));
      main.append(view);
      entry = { key: page, view, instance: null, ready: null };
      mounted.set(page, entry);
      entry.ready = PAGES[page]().then((mod) => {
        entry.instance = mod.createPage();
        render(view, entry.instance.el);
        view.removeAttribute('aria-busy');
      }).catch((err) => {
        render(view, h('div', { class: 'empty' }, icon('alert'), h('strong', null, t('error.pageLoad')), h('p', null, String(err.message || err))));
        mounted.delete(page);
        entry.instance = {};
      });
    }
    current = entry;
    entry.view.hidden = false;
    await entry.ready;
    if (current === entry) entry.instance?.onShow?.(params);
    window.scrollTo({ top: 0 });
  }

  onRoute(show);
  show(parseHash());
}
