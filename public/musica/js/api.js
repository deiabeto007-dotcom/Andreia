/**
 * Fontes de música 100% gratuitas e legais, sem chave de API:
 *  - Audius (https://audius.co): faixas completas sob demanda, publicadas
 *    pelos próprios artistas independentes.
 *  - Radio Browser (https://www.radio-browser.info): diretório comunitário
 *    com dezenas de milhares de rádios ao vivo do mundo todo.
 */

export const APP_NAME = 'BetaoMusic';
export const AUDIUS = 'https://api.audius.co/v1';
export const RADIO_HOSTS = [
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
];

const https = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : undefined);

/* ------------------------------------------------------------------ */
/* Normalização                                                         */
/* ------------------------------------------------------------------ */

/** Converte uma faixa do Audius para o formato do app (ou null se não tocável). */
export function fromAudius(t) {
  if (!t || typeof t !== 'object' || t.id == null) return null;
  if (t.is_delete || t.is_streamable === false || t.is_stream_gated || t.access?.stream === false) return null;
  if (t.is_available === false) return null;
  const id = String(t.id);
  const art = t.artwork || {};
  return {
    kind: 'track',
    id: `au:${id}`,
    rid: id,
    title: String(t.title ?? 'Sem título').trim(),
    artist: String(t.user?.name ?? t.user?.handle ?? 'Artista independente').trim(),
    art: https(art['480x480']) || https(art['150x150']) || https(art['1000x1000']),
    duration: Number.isFinite(t.duration) ? t.duration : undefined,
    genre: typeof t.genre === 'string' ? t.genre : undefined,
    plays: Number.isFinite(t.play_count) ? t.play_count : 0,
    link: t.permalink ? `https://audius.co${String(t.permalink).startsWith('/') ? '' : '/'}${t.permalink}` : undefined,
    src: `${AUDIUS}/tracks/${encodeURIComponent(id)}/stream?app_name=${APP_NAME}`,
  };
}

/** Converte uma rádio do Radio Browser (ou null se não der para tocar no navegador). */
export function fromRadio(s) {
  if (!s || typeof s !== 'object' || !s.stationuuid) return null;
  const src = https(s.url_resolved) || https(s.url);
  if (!src) return null; // página HTTPS não toca stream HTTP (conteúdo misto)
  if (Number(s.hls) === 1 || /\.m3u8(\?|$)/i.test(src)) return null;
  if (s.lastcheckok === 0) return null;
  if (/flv/i.test(String(s.codec ?? ''))) return null; // formato que o navegador não toca
  const alt = https(s.url) && s.url !== src && !/\.(m3u8|pls|m3u|asx)(\?|$)/i.test(s.url) ? s.url : undefined;
  const tags = String(s.tags ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const place = [s.state, s.countrycode || s.country].filter(Boolean).join(' · ');
  const title = String(s.name ?? '').replace(/\s+/g, ' ').trim();
  if (!title) return null;
  return {
    kind: 'radio',
    id: `rb:${s.stationuuid}`,
    rid: String(s.stationuuid),
    title,
    artist: [place, tags.slice(0, 3).join(', ')].filter(Boolean).join(' — ') || 'Rádio ao vivo',
    art: https(s.favicon),
    src,
    alt,
    live: true,
    tags,
    clicks: Number(s.clickcount) || 0,
    votes: Number(s.votes) || 0,
    bitrate: Number(s.bitrate) || 0,
    link: https(s.homepage),
  };
}

/** Remove repetidos (mesmo id ou mesmo nome+endereço). */
export function dedupe(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    if (!it) continue;
    const k1 = it.id;
    const k2 = `${it.kind}|${it.title.toLowerCase()}|${it.kind === 'radio' ? '' : it.artist.toLowerCase()}`;
    if (seen.has(k1) || seen.has(k2)) continue;
    seen.add(k1); seen.add(k2);
    out.push(it);
  }
  return out;
}

/** Intercala listas (a, b, a, b…) para misturar resultados de várias buscas. */
export function interleave(lists) {
  const out = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/* ------------------------------------------------------------------ */
/* Rede                                                                 */
/* ------------------------------------------------------------------ */

const cache = new Map();
const TTL = 10 * 60 * 1000;

export async function getJSON(url, { timeout = 12000, fetchImpl = globalThis.fetch } = {}) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < TTL) return hit.data;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    cache.set(url, { t: Date.now(), data });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

const qs = (params) => new URLSearchParams(
  Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
).toString();

/* ---- Audius ---- */

export const audius = {
  async trending({ genre, time = 'week', limit = 40 } = {}) {
    const data = await getJSON(`${AUDIUS}/tracks/trending?${qs({ genre, time, limit, app_name: APP_NAME })}`);
    return dedupe((data?.data ?? []).map(fromAudius));
  },
  async search(query, { limit = 30 } = {}) {
    const q = String(query ?? '').trim();
    if (!q) return [];
    const data = await getJSON(`${AUDIUS}/tracks/search?${qs({ query: q, limit, app_name: APP_NAME })}`);
    return dedupe((data?.data ?? []).map(fromAudius));
  },
};

/* ---- Radio Browser ---- */

let goodHost = null;

async function radioJSON(path, params) {
  const hosts = goodHost ? [goodHost, ...RADIO_HOSTS.filter((h) => h !== goodHost)] : RADIO_HOSTS.slice().sort(() => Math.random() - 0.5);
  let lastErr;
  for (const host of hosts) {
    try {
      const data = await getJSON(`${host}${path}?${qs(params)}`, { timeout: 9000 });
      goodHost = host;
      return data;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('Rádios indisponíveis');
}

const RADIO_BASE = { hidebroken: 'true', is_https: 'true', order: 'clickcount', reverse: 'true' };

export const radio = {
  async byTag(tag, { country, limit = 40 } = {}) {
    const data = await radioJSON('/json/stations/search', { ...RADIO_BASE, tag, countrycode: country, limit });
    return dedupe((Array.isArray(data) ? data : []).map(fromRadio));
  },
  async search(name, { limit = 30 } = {}) {
    const q = String(name ?? '').trim();
    if (!q) return [];
    const data = await radioJSON('/json/stations/search', { ...RADIO_BASE, name: q, limit });
    return dedupe((Array.isArray(data) ? data : []).map(fromRadio));
  },
  async top({ country = 'BR', limit = 30 } = {}) {
    const data = await radioJSON('/json/stations/search', { ...RADIO_BASE, countrycode: country, limit });
    return dedupe((Array.isArray(data) ? data : []).map(fromRadio));
  },
  /** Conta um "clique" na rádio (ajuda o ranking do diretório comunitário). */
  click(uuid) {
    if (!uuid) return;
    const host = goodHost || RADIO_HOSTS[0];
    fetch(`${host}/json/url/${encodeURIComponent(uuid)}`).catch(() => {});
  },
};

/* ---- Por estilo ---- */

/** Etiquetas que saem das rádios fora dos estilos brasileiros (menos sertanejo). */
export const LESS_SERTANEJO = ['sertanejo', 'sertaneja'];

/**
 * Filtra rádios pelas etiquetas: `exclude` descarta, `must` exige ao menos uma,
 * `prefer` (expressão) põe primeiro as de nome correspondente; o resto por audiência.
 */
export function filterStations(list, { exclude = [], must = [], prefer, reliableFirst = false } = {}) {
  const has = (st, words) => (st.tags ?? []).some((t) => words.some((w) => t.includes(w)));
  const out = list.filter((st) => !has(st, exclude) && (!must.length || has(st, must)));
  const re = prefer ? new RegExp(prefer, 'i') : null;
  const rank = (st) => (re && re.test(st.title) ? 1 : 0);
  const rel = (st) => (reliableFirst && isReliable(st.src) ? 1 : 0);
  return out.sort((a, b) => rank(b) - rank(a) || rel(b) - rel(a) || b.clicks - a.clicks);
}

/**
 * Transmissões na porta HTTPS padrão (CDNs como Zeno, StreamTheWorld) costumam
 * funcionar em qualquer rede; servidores em portas especiais (ex.: :8050) às
 * vezes são bloqueados por operadoras e redes Wi-Fi.
 */
export function isReliable(src) {
  try { const u = new URL(src); return u.protocol === 'https:' && (u.port === '' || u.port === '443'); } catch { return false; }
}

/** Faixas sob demanda de um estilo (gênero do Audius e/ou buscas por termo). */
export async function genreTracks(genre) {
  if (!genre.audius) return [];
  const a = genre.audius;
  const jobs = [];
  if (a.genre) jobs.push(audius.trending({ genre: a.genre, limit: 50 }));
  for (const term of a.search ?? []) jobs.push(audius.search(term, { limit: 30 }));
  const lists = (await Promise.allSettled(jobs)).filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!lists.length && jobs.length) throw new Error('Não foi possível carregar as faixas.');
  return dedupe(interleave(lists)).slice(0, 80);
}

/** Rádios ao vivo de um estilo (por etiqueta, opcionalmente só do Brasil). */
export async function genreRadios(genre) {
  const r = genre.radio || {};
  const tags = (r.tags ?? []).slice(0, 5);
  const jobs = tags.map((tag) => radio.byTag(tag, { country: r.country, limit: 80 }));
  // Para estilos brasileiros, também traz rádios do mundo com a mesma etiqueta.
  if (r.country) jobs.push(radio.byTag(tags[0], { limit: 20 }));
  const lists = (await Promise.allSettled(jobs)).filter((x) => x.status === 'fulfilled').map((x) => x.value);
  if (!lists.length && jobs.length) throw new Error('Não foi possível carregar as rádios.');
  const exclude = r.exclude ?? (genre.section === 'brasil' ? [] : LESS_SERTANEJO);
  return filterStations(dedupe(lists.flat()), { exclude, must: r.must, prefer: r.prefer, reliableFirst: !!r.country }).slice(0, 120);
}
