/**
 * Motor de reprodução do YouTube: usa o player OFICIAL incorporado
 * (IFrame Player API), que é a forma gratuita e permitida de tocar músicas
 * de artistas famosos. O vídeo fica visível (exigência do YouTube).
 */
import { YT_LISTS } from './yt-lists.js';
import { GENRES } from './genres.js';

/** Item tocável (coletânea do YouTube) a partir de uma entrada do catálogo. */
export function ytItem(entry, genreName = '') {
  return {
    kind: 'yt',
    id: `yt:${entry.list}`,
    list: entry.list,
    title: entry.title,
    artist: `YouTube${genreName ? ` · ${genreName}` : ''} · ${entry.author}`,
    art: entry.thumb,
    genre: genreName || undefined,
    link: `https://www.youtube.com/playlist?list=${entry.list}`,
    src: `https://www.youtube.com/playlist?list=${entry.list}`,
  };
}

/** Coletâneas de um estilo. */
export function ytForGenre(genre) {
  return (YT_LISTS[genre?.id] ?? []).map((e) => ytItem(e, genre.name));
}

/** Busca local nas coletâneas (título, canal e nome do estilo). */
export function searchYt(query) {
  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = norm(query).trim();
  if (q.length < 2) return [];
  const out = [];
  const seen = new Set();
  for (const g of GENRES) {
    for (const e of YT_LISTS[g.id] ?? []) {
      if (seen.has(e.list)) continue;
      if (norm(`${e.title} ${e.author} ${g.name} ${g.id}`).includes(q)) { seen.add(e.list); out.push(ytItem(e, g.name)); }
    }
  }
  return out;
}

let apiPromise = null;
function loadApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => { apiPromise = null; reject(new Error('YouTube indisponível')); };
    document.head.append(s);
    setTimeout(() => { if (!window.YT?.Player) { apiPromise = null; reject(new Error('YouTube demorou para responder')); } }, 20000);
  });
  return apiPromise;
}

/**
 * Eventos: 'state' (detail: 'playing'|'paused'|'loading'|'ended'|'idle'),
 * 'video' (mudou o vídeo), 'error' (detail: código), 'time'.
 */
export class YtEngine extends EventTarget {
  constructor(hostId) {
    super();
    this.hostId = hostId;
    this.player = null;
    this.ready = null;
    this.state = 'idle';
    this.errors = 0;
    this.timer = null;
  }

  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  async load(list, index = 0) {
    const YT = await loadApi();
    this.errors = 0;
    this.#set('loading');
    if (!this.player) {
      this.ready = new Promise((resolve) => {
        this.player = new YT.Player(this.hostId, {
          width: '100%',
          height: '100%',
          playerVars: { listType: 'playlist', list, index, autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin },
          events: {
            onReady: () => { resolve(); try { this.player.playVideo(); } catch { /* ignora */ } },
            onStateChange: (e) => this.#onState(e.data),
            onError: (e) => this.#onError(e.data),
          },
        });
      });
      await this.ready;
    } else {
      await this.ready;
      this.player.loadPlaylist({ list, listType: 'playlist', index });
    }
  }

  #set(state) {
    if (this.state === state) return;
    this.state = state;
    clearInterval(this.timer);
    if (state === 'playing') this.timer = setInterval(() => this.#emit('time'), 500);
    this.#emit('state', state);
  }

  #onState(code) {
    // -1 não iniciado, 0 terminou, 1 tocando, 2 pausado, 3 carregando, 5 pronto
    if (code === 1) { this.errors = 0; this.#set('playing'); this.#emit('video'); }
    else if (code === 2) this.#set('paused');
    else if (code === 3 || code === -1) this.#set('loading');
    else if (code === 0) this.#set(this.isLast ? 'ended' : 'loading');
    else if (code === 5) this.#set('paused');
  }

  #onError(code) {
    // 2 parâmetro, 5 HTML5, 100 removido, 101/150 dono não permite incorporar
    this.errors++;
    this.#emit('error', code);
    if (this.errors > 8 || this.isLast) { this.#set('ended'); return; }
    setTimeout(() => { try { this.player.nextVideo(); } catch { /* ignora */ } }, 600);
  }

  get isLast() {
    try {
      const list = this.player?.getPlaylist?.() ?? [];
      return list.length > 0 && this.player.getPlaylistIndex() >= list.length - 1;
    } catch { return false; }
  }

  get videoTitle() {
    try { return this.player?.getVideoData?.()?.title || ''; } catch { return ''; }
  }

  get position() { try { return this.player?.getCurrentTime?.() || 0; } catch { return 0; } }
  get duration() { try { return this.player?.getDuration?.() || 0; } catch { return 0; } }
  get index() { try { return this.player?.getPlaylistIndex?.() ?? 0; } catch { return 0; } }
  get count() { try { return this.player?.getPlaylist?.()?.length ?? 0; } catch { return 0; } }

  play() { try { this.player?.playVideo(); } catch { /* ignora */ } }
  pause() { try { this.player?.pauseVideo(); } catch { /* ignora */ } }
  stop() { clearInterval(this.timer); try { this.player?.stopVideo(); } catch { /* ignora */ } this.state = 'idle'; }
  next() { try { this.player?.nextVideo(); } catch { /* ignora */ } }
  prev() { try { this.player?.previousVideo(); } catch { /* ignora */ } }
  seek(sec) { try { this.player?.seekTo(sec, true); } catch { /* ignora */ } }
}
