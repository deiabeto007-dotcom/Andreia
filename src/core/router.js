/**
 * Roteador por hash (funciona no GitHub Pages sem configuração de servidor).
 * Como no original, as páginas são montadas uma única vez e apenas ocultadas
 * ao trocar de aba — gerações em andamento continuam rodando.
 */
const intents = new Map();
const listeners = new Set();

export function parseHash(hash = location.hash) {
  const clean = decodeURIComponent(String(hash).replace(/^#\/?/, '')).split('?')[0];
  const [page = '', ...rest] = clean.split('/').filter(Boolean);
  return { page, params: rest };
}

export function navigate(path) {
  const target = `#/${String(path).replace(/^#?\/?/, '')}`;
  if (location.hash === target) listeners.forEach((fn) => fn(parseHash(target)));
  else location.hash = target;
}

export function onRoute(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

window.addEventListener('hashchange', () => {
  const r = parseHash();
  listeners.forEach((fn) => fn(r));
});

/** Envia dados para outra página e navega até ela (ex.: "usar como prompt"). */
export function sendTo(path, payload) {
  intents.set(String(path).split('/')[0], payload);
  navigate(path);
}

export function takeIntent(page) {
  const v = intents.get(page);
  intents.delete(page);
  return v;
}
