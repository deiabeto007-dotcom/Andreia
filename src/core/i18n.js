import pt from './locales/pt.js';
import en from './locales/en.js';

export const LOCALES = { pt, en };
let locale = 'pt';

export function setLocale(next) {
  locale = LOCALES[next] ? next : 'pt';
  if (typeof document !== 'undefined') document.documentElement.lang = locale === 'pt' ? 'pt-BR' : 'en';
}

export function getLocale() { return locale; }

/**
 * Traduz uma chave. Variáveis no formato {nome}.
 * @param {string} key
 * @param {Record<string, string|number>} [vars]
 */
export function t(key, vars) {
  // Plural simples: usa "chave_one" quando n === 1, se existir.
  if (vars && vars.n === 1 && (`${key}_one` in LOCALES[locale] || `${key}_one` in LOCALES.pt)) key = `${key}_one`;
  let s = LOCALES[locale][key] ?? LOCALES.pt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

/** Data relativa curta ("há 5 min"). */
export function timeAgo(ts) {
  const diff = Math.max(0, Date.now() - ts) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale === 'pt' ? 'pt-BR' : 'en', { numeric: 'auto' });
  if (diff < 60) return rtf.format(-Math.round(diff), 'second');
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (diff < 86400 * 30) return rtf.format(-Math.round(diff / 86400), 'day');
  return new Date(ts).toLocaleDateString(locale === 'pt' ? 'pt-BR' : 'en');
}
