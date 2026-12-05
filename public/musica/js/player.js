/**
 * Motor de reprodução: um <audio> + a fila, com controles na tela de
 * bloqueio/notificação do Android (Media Session), timer para dormir,
 * "rádio infinita" (continua tocando faixas parecidas) e retomada ao reabrir.
 */
import { Queue } from './queue.js';

const SAVE_KEY = 'betao-music:fila:v1';

export class Player extends EventTarget {
  /**
   * @param {object} o
   * @param {HTMLAudioElement} o.audio
   * @param {import('./library.js').Library} o.library
   * @param {(item:any)=>Promise<any[]>} [o.moreLike] busca faixas parecidas p/ a rádio infinita
   * @param {(msg:string)=>void} [o.notify]
   */
  constructor({ audio, library, moreLike, notify, onRadioPlay, yt }) {
    super();
    this.audio = audio;
    this.yt = yt || null; // motor do YouTube (coletâneas de artistas famosos)
    this.altTried = false;
    this.watchdog = null;
    this.library = library;
    this.moreLike = moreLike;
    this.notify = notify || (() => {});
    this.onRadioPlay = onRadioPlay || (() => {});
    this.queue = new Queue();
    this.status = 'idle'; // idle | loading | playing | paused | error
    this.sleepAt = 0;
    this.sleepEndOfTrack = false;
    this.sleepTimer = null;
    this.errors = 0;
    this.fetchingMore = false;
    this.#bind();
    this.#restore();
  }

  get current() { return this.queue.current; }
  get isLive() { return this.current?.kind === 'radio'; }
  get isYt() { return this.current?.kind === 'yt'; }
  /** Título do que está tocando (no YouTube, o vídeo atual da coletânea). */
  get nowTitle() { return (this.isYt && this.yt?.videoTitle) || this.current?.title || ''; }
  get playing() { return this.status === 'playing' || this.status === 'loading'; }

  #emit(type = 'change') { this.dispatchEvent(new Event(type)); }

  #bind() {
    const a = this.audio;
    a.preload = 'auto';
    const audioActive = () => !this.isYt;
    a.addEventListener('playing', () => { if (!audioActive()) return; clearTimeout(this.watchdog); this.status = 'playing'; this.errors = 0; this.#emit(); this.#mediaState(); });
    a.addEventListener('pause', () => { if (!audioActive()) return; if (this.status !== 'error') this.status = a.ended ? 'idle' : 'paused'; this.#emit(); this.#save(); this.#mediaState(); });
    a.addEventListener('waiting', () => { if (audioActive() && !a.paused) { this.status = 'loading'; this.#emit(); } });
    a.addEventListener('timeupdate', () => { if (!audioActive()) return; this.#emit('time'); this.#positionState(); });

    if (this.yt) {
      this.yt.addEventListener('state', (e) => {
        if (!this.isYt) return;
        if (e.detail === 'ended') { this.#onEnded(); return; }
        this.status = e.detail === 'idle' ? 'paused' : e.detail;
        this.#emit();
        this.#mediaState();
      });
      this.yt.addEventListener('video', () => { if (this.isYt) { this.#metadata(this.current); this.#emit('video'); } });
      this.yt.addEventListener('time', () => { if (this.isYt) this.#emit('time'); });
      this.yt.addEventListener('error', (e) => {
        if (this.isYt && (e.detail === 101 || e.detail === 150 || e.detail === 100)) this.notify('Este vídeo não pode tocar fora do YouTube — pulando.');
      });
    }
    a.addEventListener('durationchange', () => this.#emit('time'));
    a.addEventListener('ended', () => this.#onEnded());
    a.addEventListener('error', () => this.#onError());
    let last = 0;
    a.addEventListener('timeupdate', () => { const now = Date.now(); if (now - last > 5000) { last = now; this.#save(); } });

    const ms = navigator.mediaSession;
    if (ms) {
      const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* ação não suportada */ } };
      set('play', () => this.play());
      set('pause', () => this.pause());
      set('stop', () => this.pause());
      set('previoustrack', () => this.prev());
      set('nexttrack', () => this.next());
      set('seekbackward', (d) => this.seekBy(-(d.seekOffset || 10)));
      set('seekforward', (d) => this.seekBy(d.seekOffset || 10));
      set('seekto', (d) => this.seek(d.seekTime));
    }
  }

  /* ---------------- Reprodução ---------------- */

  /** Toca uma lista a partir de `start`. */
  playList(items, start = 0, { shuffle } = {}) {
    if (!items?.length) return;
    if (shuffle !== undefined) this.queue.shuffle = shuffle;
    if (shuffle) start = Math.floor(Math.random() * items.length);
    this.queue.set(items, start);
    this.#load(true);
  }

  playItem(item) { this.playList([item], 0); }

  playNext(item) {
    if (!this.current) return this.playItem(item);
    this.queue.playNext(item);
    this.#emit();
    this.#save();
  }

  addToQueue(items) {
    const had = !!this.current;
    this.queue.add(items);
    if (!had) this.#load(true); else { this.#emit(); this.#save(); }
  }

  jumpTo(index) {
    if (this.queue.jumpTo(index)) this.#load(true);
  }

  removeFromQueue(index) {
    if (this.queue.remove(index)) { this.#emit(); this.#save(); }
  }

  #load(autoplay) {
    const item = this.current;
    clearTimeout(this.watchdog);
    this.altTried = false;
    if (!item) { this.status = 'idle'; this.#emit(); return; }
    if (item.kind === 'yt') return this.#loadYt(item, autoplay);
    this.yt?.stop();
    this.status = autoplay ? 'loading' : 'paused';
    this.audio.src = item.src;
    this.#metadata(item);
    this.#emit();
    this.#save();
    if (autoplay) {
      this.library.addHistory(item);
      if (item.kind === 'radio') this.onRadioPlay(item);
      this.audio.play().catch((err) => {
        if (err?.name === 'NotAllowedError') { this.status = 'paused'; this.#emit(); }
        // erros de mídia são tratados no evento "error"
      });
      this.#armWatchdog();
    }
    this.queue.trimHistory(60);
    this.#maybePrefetch();
  }

  /** Rádio que não começa a tocar em 15 s é tratada como fora do ar. */
  #armWatchdog() {
    clearTimeout(this.watchdog);
    if (this.current?.kind !== 'radio') return;
    const id = this.current.id;
    this.watchdog = setTimeout(() => {
      if (this.current?.id === id && this.status === 'loading') this.#onError(true);
    }, 15000);
  }

  #loadYt(item, autoplay) {
    if (this.audio.getAttribute('src')) { this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); }
    this.status = autoplay ? 'loading' : 'paused';
    this.#metadata(item);
    this.#emit();
    this.#save();
    if (!autoplay || !this.yt) return;
    this.library.addHistory(item);
    this.yt.load(item.list).catch(() => {
      if (!this.isYt) return;
      this.status = 'error';
      this.#emit();
      this.notify('Não foi possível abrir o YouTube agora. Verifique a internet.');
    });
  }

  play() {
    if (!this.current) return;
    if (this.isYt) {
      if (!this.yt?.player || this.yt.state === 'idle' || this.status === 'error') return this.#load(true);
      this.yt.play();
      return;
    }
    if (!this.audio.src) return this.#load(true);
    if (this.isLive && this.status !== 'playing') {
      // rádio ao vivo: reconecta para não tocar áudio atrasado do buffer
      this.audio.src = this.current.src;
    }
    this.status = 'loading';
    this.#emit();
    this.audio.play().catch(() => { this.status = 'paused'; this.#emit(); });
    this.#armWatchdog();
  }

  pause() { if (this.isYt) this.yt?.pause(); else this.audio.pause(); }
  toggle() { if (this.playing) this.pause(); else this.play(); }

  next() {
    if (this.isYt && this.yt?.player && !this.yt.isLast && this.status !== 'error') { this.yt.next(); return; }
    const n = this.queue.next(false);
    if (n) return this.#load(true);
    if (this.#canAutoplay()) return this.#fetchMore(true);
    this.notify('Fim da fila');
  }

  prev() {
    if (this.isYt && this.yt?.player) {
      if (this.yt.position > 3) { this.yt.seek(0); return; }
      if (this.yt.index > 0) { this.yt.prev(); return; }
    } else if (!this.isLive && this.audio.currentTime > 3) { this.seek(0); return; }
    this.queue.prev();
    this.#load(true);
  }

  seek(sec) {
    if (this.isLive || !Number.isFinite(sec)) return;
    if (this.isYt) { this.yt?.seek(Math.max(0, sec)); this.#emit('time'); return; }
    const d = this.audio.duration;
    this.audio.currentTime = Math.max(0, Math.min(Number.isFinite(d) ? d - 0.25 : sec, sec));
    this.#emit('time');
  }

  seekBy(delta) { this.seek(this.time + delta); }

  setShuffle(on) { this.queue.setShuffle(on); this.#emit(); this.#save(); }
  cycleRepeat() { const r = this.queue.cycleRepeat(); this.#emit(); this.#save(); return r; }

  get time() { return this.isYt ? (this.yt?.position ?? 0) : (this.audio.currentTime || 0); }
  get duration() {
    if (this.isYt) return this.yt?.duration ?? 0;
    const d = this.audio.duration;
    return Number.isFinite(d) && d > 0 ? d : (this.current?.duration ?? 0);
  }

  /* ---------------- Fim de faixa / erros ---------------- */

  #onEnded() {
    if (this.sleepEndOfTrack) { this.clearSleep(); this.status = 'paused'; this.#emit(); this.notify('Boa noite! 🌙'); return; }
    const n = this.queue.next(true);
    if (n) {
      if (n === this.current && this.queue.repeat === 'one' && !this.isYt) { this.audio.currentTime = 0; this.audio.play().catch(() => {}); return; }
      return this.#load(true);
    }
    if (this.#canAutoplay()) return this.#fetchMore(true);
    this.status = 'idle';
    this.#emit();
  }

  #onError(fromWatchdog = false) {
    const item = this.current;
    if (!item || item.kind === 'yt' || !this.audio.getAttribute('src')) return;
    clearTimeout(this.watchdog);
    // rádio: tenta o endereço alternativo antes de desistir
    if (item.kind === 'radio' && item.alt && !this.altTried) {
      this.altTried = true;
      this.audio.src = item.alt;
      this.audio.play().catch(() => {});
      this.#armWatchdog();
      return;
    }
    if (fromWatchdog) this.audio.removeAttribute('src');
    this.status = 'error';
    this.errors++;
    this.#emit();
    if (item.kind === 'radio') {
      this.notify(this.queue.hasNext() ? 'Esta rádio não respondeu — indo para a próxima.' : 'Esta rádio está fora do ar agora. Tente outra.');
      if (this.errors < 4 && this.queue.hasNext()) setTimeout(() => this.next(), 1200);
      return;
    }
    this.notify('Não deu para tocar esta faixa — pulando.');
    if (this.errors < 5 && (this.queue.hasNext() || this.#canAutoplay())) setTimeout(() => this.next(), 1200);
  }

  #canAutoplay() {
    return !!this.moreLike && this.library.settings.autoplay !== false && this.current?.kind === 'track';
  }

  /** Busca faixas parecidas antes da fila acabar (rádio infinita). */
  #maybePrefetch() {
    if (!this.#canAutoplay()) return;
    const remaining = this.queue.order.length - 1 - this.queue.pos;
    if (remaining <= 1 && this.queue.repeat === 'off') this.#fetchMore(false);
  }

  async #fetchMore(thenPlay) {
    if (this.fetchingMore) return;
    this.fetchingMore = true;
    try {
      const seed = this.current;
      const have = new Set(this.queue.items.map((x) => x.id));
      const more = (await this.moreLike(seed)).filter((x) => !have.has(x.id)).slice(0, 25);
      if (more.length) {
        this.queue.add(more);
        if (thenPlay && this.queue.next(false)) this.#load(true);
        else { this.#emit(); this.#save(); }
      } else if (thenPlay) {
        this.status = 'idle'; this.#emit();
      }
    } catch {
      if (thenPlay) { this.status = 'idle'; this.#emit(); }
    } finally {
      this.fetchingMore = false;
    }
  }

  /* ---------------- Timer para dormir ---------------- */

  /** minutos > 0, 'track' (fim da faixa) ou 0 (desliga). */
  setSleep(value) {
    this.clearSleep();
    if (value === 'track') { this.sleepEndOfTrack = true; }
    else if (value > 0) {
      this.sleepAt = Date.now() + value * 60000;
      this.sleepTimer = setTimeout(() => { this.pause(); this.clearSleep(); this.notify('Boa noite! 🌙 Música pausada.'); }, value * 60000);
    }
    this.#emit();
  }

  clearSleep() {
    clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    this.sleepAt = 0;
    this.sleepEndOfTrack = false;
    this.#emit();
  }

  get sleepLabel() {
    if (this.sleepEndOfTrack) return 'fim da faixa';
    if (!this.sleepAt) return '';
    const min = Math.max(1, Math.round((this.sleepAt - Date.now()) / 60000));
    return `${min} min`;
  }

  /* ---------------- Media Session ---------------- */

  #metadata(item) {
    const ms = navigator.mediaSession;
    if (!ms || typeof MediaMetadata === 'undefined') return;
    const artwork = item.art
      ? [{ src: item.art, sizes: '480x480' }]
      : [{ src: new URL('icons/icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }];
    ms.metadata = new MediaMetadata({
      title: item.kind === 'yt' ? (this.nowTitle || item.title) : item.title,
      artist: item.kind === 'radio' ? `Ao vivo · ${item.artist}` : item.kind === 'yt' ? item.title : item.artist,
      album: 'Betão Music',
      artwork,
    });
  }

  #mediaState() {
    if (navigator.mediaSession) navigator.mediaSession.playbackState = this.playing ? 'playing' : (this.current ? 'paused' : 'none');
  }

  #positionState() {
    const ms = navigator.mediaSession;
    if (!ms?.setPositionState || this.isLive) return;
    const d = this.audio.duration;
    if (!Number.isFinite(d) || d <= 0) return;
    try { ms.setPositionState({ duration: d, position: Math.min(this.audio.currentTime, d), playbackRate: this.audio.playbackRate || 1 }); } catch { /* ignora */ }
  }

  /* ---------------- Persistência da fila ---------------- */

  #save() {
    try {
      const q = this.queue.toJSON();
      if (q.items.length > 300) return;
      localStorage.setItem(SAVE_KEY, JSON.stringify({ q, t: this.isLive ? 0 : this.audio.currentTime || 0 }));
    } catch { /* sem espaço */ }
  }

  #restore() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const { q, t } = JSON.parse(raw);
      this.queue.restore(q);
      const item = this.current;
      if (!item || typeof item.src !== 'string' || !/^https:\/\//.test(item.src)) { this.queue = new Queue(); return; }
      this.audio.preload = 'none';
      if (item.kind !== 'yt') this.audio.src = item.src;
      if (!this.isLive && t > 0) {
        this.audio.addEventListener('loadedmetadata', () => { this.audio.currentTime = t; }, { once: true });
      }
      this.status = 'paused';
      this.#metadata(item);
    } catch {
      this.queue = new Queue();
    }
  }
}
