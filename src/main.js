import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/pages.css';
import { getSettings, subscribe } from './core/settings.js';
import { setLocale } from './core/i18n.js';
import { mountApp } from './app.js';
import { setupPwa } from './core/pwa.js';

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', dark ? '#0B0D17' : '#F6F5F2');
    m.removeAttribute('media');
  });
}

const settings = getSettings();
setLocale(settings.locale);
applyTheme(settings.theme);

subscribe((state, patch) => {
  if ('theme' in patch) applyTheme(state.theme);
  if ('locale' in patch) {
    setLocale(state.locale);
    location.reload(); // reconstrói a interface no novo idioma
  }
});

mountApp(document.getElementById('app'));
setupPwa();

// Console de depuração no próprio celular (sem computador): abra o app com ?debug=1
if (new URLSearchParams(location.search).has('debug')) {
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/eruda@3.4.1/eruda.min.js';
  script.crossOrigin = 'anonymous';
  script.onload = () => globalThis.eruda?.init();
  document.head.append(script);
}
