/**
 * Biblioteca do usuário, salva no próprio aparelho (localStorage):
 * músicas curtidas, rádios favoritas, playlists, histórico e ajustes.
 * Nada vai para servidor nenhum.
 */

const KEY = 'betao-music:biblioteca:v1';
const MAX_HISTORY = 150;

/** Só os campos necessários para tocar de novo (sem dados extras da API). */
export function slim(item) {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.src !== 'string') return null;
  const out = {
    kind: item.kind === 'radio' || item.kind === 'yt' ? item.kind : 'track',
    id: item.id.slice(0, 120),
    title: String(item.title ?? '').slice(0, 200),
    artist: String(item.artist ?? '').slice(0, 200),
    src: item.src.slice(0, 2000),
  };
  if (!/^https:\/\//.test(out.src)) return null;
  if (typeof item.art === 'string' && /^https:\/\//.test(item.art)) out.art = item.art.slice(0, 2000);
  if (Number.isFinite(item.duration)) out.duration = item.duration;
  if (typeof item.genre === 'string') out.genre = item.genre.slice(0, 60);
  if (typeof item.link === 'string' && /^https:\/\//.test(item.link)) out.link = item.link.slice(0, 2000);
  if (item.rid != null) out.rid = String(item.rid).slice(0, 120);
  if (out.kind === 'yt') {
    if (typeof item.list !== 'string' || !/^[\w-]{10,64}$/.test(item.list)) return null;
    out.list = item.list;
  }
  if (typeof item.alt === 'string' && /^https:\/\//.test(item.alt)) out.alt = item.alt.slice(0, 2000);
  if (out.kind === 'radio') out.live = true;
  return out;
}

const emptyState = () => ({
  likes: [],
  stations: [],
  playlists: [],
  history: [],
  settings: { autoplay: true },
});

export class Library extends EventTarget {
  constructor(storage = globalThis.localStorage) {
    super();
    this.storage = storage;
    this.state = this.#load();
  }

  #load() {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) return emptyState();
      return Library.sanitize(JSON.parse(raw));
    } catch {
      return emptyState();
    }
  }

  static sanitize(data) {
    const st = emptyState();
    if (!data || typeof data !== 'object') return st;
    const list = (arr) => (Array.isArray(arr) ? arr.map(slim).filter(Boolean) : []);
    st.likes = list(data.likes);
    st.stations = list(data.stations);
    st.history = (Array.isArray(data.history) ? data.history : [])
      .map((h) => { const s = slim(h); if (s) s.at = Number(h.at) || 0; return s; })
      .filter(Boolean).slice(0, MAX_HISTORY);
    st.playlists = (Array.isArray(data.playlists) ? data.playlists : [])
      .filter((p) => p && typeof p.id === 'string')
      .map((p) => ({
        id: p.id.slice(0, 40),
        name: String(p.name ?? 'Playlist').slice(0, 80) || 'Playlist',
        created: Number(p.created) || Date.now(),
        items: list(p.items),
      }));
    if (data.settings && typeof data.settings === 'object') {
      st.settings.autoplay = data.settings.autoplay !== false;
    }
    return st;
  }

  #save(what) {
    try { this.storage?.setItem(KEY, JSON.stringify(this.state)); } catch { /* armazenamento cheio */ }
    this.dispatchEvent(new CustomEvent('change', { detail: what }));
  }

  /* ---- Curtidas (faixas) e rádios favoritas ---- */
  #listFor(item) { return item.kind === 'radio' ? this.state.stations : this.state.likes; }

  isFavorite(item) {
    return !!item && this.#listFor(item).some((x) => x.id === item.id);
  }

  /** Alterna favorito; retorna o novo estado (true = favoritado). */
  toggleFavorite(item) {
    const s = slim(item);
    if (!s) return false;
    const list = this.#listFor(s);
    const i = list.findIndex((x) => x.id === s.id);
    if (i >= 0) list.splice(i, 1);
    else list.unshift(s);
    this.#save('favorites');
    return i < 0;
  }

  get likes() { return this.state.likes; }
  get stations() { return this.state.stations; }

  /* ---- Playlists ---- */
  get playlists() { return this.state.playlists; }
  getPlaylist(id) { return this.state.playlists.find((p) => p.id === id) ?? null; }

  createPlaylist(name) {
    const p = {
      id: `pl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: String(name || '').trim().slice(0, 80) || `Minha playlist nº ${this.state.playlists.length + 1}`,
      created: Date.now(),
      items: [],
    };
    this.state.playlists.unshift(p);
    this.#save('playlists');
    return p;
  }

  renamePlaylist(id, name) {
    const p = this.getPlaylist(id);
    const n = String(name || '').trim().slice(0, 80);
    if (!p || !n) return false;
    p.name = n;
    this.#save('playlists');
    return true;
  }

  deletePlaylist(id) {
    const i = this.state.playlists.findIndex((p) => p.id === id);
    if (i < 0) return false;
    this.state.playlists.splice(i, 1);
    this.#save('playlists');
    return true;
  }

  /** Adiciona à playlist; retorna false se já estava lá. */
  addToPlaylist(id, item) {
    const p = this.getPlaylist(id);
    const s = slim(item);
    if (!p || !s || p.items.some((x) => x.id === s.id)) return false;
    p.items.push(s);
    this.#save('playlists');
    return true;
  }

  removeFromPlaylist(id, index) {
    const p = this.getPlaylist(id);
    if (!p || index < 0 || index >= p.items.length) return false;
    p.items.splice(index, 1);
    this.#save('playlists');
    return true;
  }

  moveInPlaylist(id, from, to) {
    const p = this.getPlaylist(id);
    if (!p || from === to || from < 0 || to < 0 || from >= p.items.length || to >= p.items.length) return false;
    const [it] = p.items.splice(from, 1);
    p.items.splice(to, 0, it);
    this.#save('playlists');
    return true;
  }

  /* ---- Histórico ---- */
  get history() { return this.state.history; }

  addHistory(item) {
    const s = slim(item);
    if (!s) return;
    s.at = Date.now();
    this.state.history = [s, ...this.state.history.filter((x) => x.id !== s.id)].slice(0, MAX_HISTORY);
    this.#save('history');
  }

  clearHistory() {
    this.state.history = [];
    this.#save('history');
  }

  /* ---- Ajustes ---- */
  get settings() { return this.state.settings; }
  setSetting(key, value) {
    this.state.settings[key] = value;
    this.#save('settings');
  }

  /* ---- Backup ---- */
  exportData() {
    return { app: 'betao-music', version: 1, exported: new Date().toISOString(), ...this.state };
  }

  importData(data) {
    if (!data || data.app !== 'betao-music') throw new Error('Arquivo de backup inválido.');
    const incoming = Library.sanitize(data);
    const merge = (a, b) => { const ids = new Set(a.map((x) => x.id)); return [...a, ...b.filter((x) => !ids.has(x.id))]; };
    this.state.likes = merge(this.state.likes, incoming.likes);
    this.state.stations = merge(this.state.stations, incoming.stations);
    this.state.playlists = merge(this.state.playlists, incoming.playlists);
    this.state.history = merge(this.state.history, incoming.history).slice(0, MAX_HISTORY);
    this.#save('import');
    return { likes: incoming.likes.length, stations: incoming.stations.length, playlists: incoming.playlists.length };
  }
}
