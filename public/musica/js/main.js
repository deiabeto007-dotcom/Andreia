/**
 * Betão Music — interface (páginas, mini player, player em tela cheia).
 */
import { h, render, icon, cover, fmtTime, fmtCount, toast, sheet, actionSheet, promptSheet } from './dom.js';
import { GENRES, SECTIONS, genreById, matchGenres, genreForAudius } from './genres.js';
import { audius, radio, genreTracks, genreRadios, filterStations, LESS_SERTANEJO } from './api.js';
import { Library } from './library.js';
import { Player } from './player.js';
import { shuffled } from './queue.js';
import { YtEngine, ytForGenre, searchYt } from './yt.js';
import { spotifyConfig, spotifyConnected, spotifyConnect, spotifyDisconnect, spotifyHandleCallback, spotifySearch, spotifyInit, spotifyPlay, spotifyToggle, spotifyNext, spotifyPrevious, spotifyVolume, spotifyRedirectUri } from './spotify.js';

const library = new Library();
const audio = document.getElementById('audio');

/** Coletâneas de artistas famosos de vários estilos (mix da tela inicial). */
const MIX_GENRES = ['anos80', 'pop', 'hitsbr', 'flashback', 'rock', 'anos90', 'pagode', 'mpb', 'eletronica', 'latina', 'funk', 'romantica'];
function famousMix(ids = MIX_GENRES) {
  return shuffled(ids.flatMap((id) => ytForGenre(genreById(id))));
}

async function moreLike(seed) {
  if (seed?.kind === 'yt') {
    const g = GENRES.find((x) => x.name === seed.genre);
    const same = g ? ytForGenre(g) : [];
    return shuffled([...same, ...famousMix()].filter((x) => x.id !== seed.id));
  }
  const genre = genreForAudius(seed?.genre);
  let list = [];
  try {
    if (genre) list = await genreTracks(genre);
    else if (seed?.genre) list = await audius.trending({ genre: seed.genre, limit: 50 });
    if (list.length < 5) list = list.concat(await audius.trending({ limit: 50 }));
  } catch { /* sem rede */ }
  return shuffled(list);
}

const yt = new YtEngine('yt-player');
const player = new Player({
  audio,
  yt,
  library,
  moreLike,
  notify: toast,
  onRadioPlay: (item) => radio.click(item.rid),
});

const $page = document.getElementById('page');
const $mini = document.getElementById('mini');
const $np = document.getElementById('nowplaying');
const $nav = document.getElementById('nav');

/* ================================================================== */
/* Componentes                                                          */
/* ================================================================== */

function favButton(item, cls = 'icon-btn') {
  const btn = h('button', { class: `${cls} fav`, 'aria-label': 'Curtir', dataset: { fav: item.id } });
  const paint = () => {
    const on = library.isFavorite(item);
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', item.kind === 'radio' ? (on ? 'Remover das rádios salvas' : 'Salvar rádio') : (on ? 'Descurtir' : 'Curtir'));
    btn.replaceChildren(icon(on ? 'heart' : 'heartLine'));
  };
  paint();
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const on = library.toggleFavorite(item);
    toast(item.kind === 'radio' ? (on ? 'Rádio salva' : 'Rádio removida') : (on ? 'Adicionada às curtidas' : 'Removida das curtidas'));
  });
  btn._paint = paint;
  return btn;
}

library.addEventListener('change', (e) => {
  if (e.detail !== 'favorites' && e.detail !== 'import') return;
  document.querySelectorAll('.fav').forEach((b) => b._paint?.());
});

/** Linha de faixa/rádio numa lista. */
function itemRow(item, { list, index, onPlay, extraActions = [] } = {}) {
  const play = () => (onPlay ? onPlay() : list ? player.playList(list, index) : player.playItem(item));
  const meta = item.kind !== 'radio' && item.duration ? fmtTime(item.duration) : null;
  return h('div', { class: 'row', dataset: { id: item.id }, role: 'button', tabindex: '0',
    onclick: play,
    onkeydown: (e) => { if (e.key === 'Enter') play(); } },
    h('div', { class: 'row-art' }, cover(item, 'sm'), h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))),
    h('div', { class: 'row-text' },
      h('div', { class: 'row-title' }, item.title),
      h('div', { class: 'row-sub' }, item.kind === 'radio' ? h('span', { class: 'live-dot mini-dot', title: 'Ao vivo', 'aria-label': 'Ao vivo' }) : null, item.artist)),
    h('div', { class: 'row-meta' }, meta),
    favButton(item),
    h('button', { class: 'icon-btn', 'aria-label': 'Mais opções', onclick: (e) => { e.stopPropagation(); itemMenu(item, extraActions); } }, icon('more')));
}

function itemList(items, opts = {}) {
  return h('div', { class: 'list' }, items.map((it, i) => itemRow(it, { list: items, index: i, ...opts, extraActions: opts.extraActions?.(it, i) ?? [] })));
}

/** Cartão quadrado (carrossel horizontal). */
function card(item, { list, index } = {}) {
  return h('button', { class: 'card', dataset: { id: item.id },
    onclick: () => (list ? player.playList(list, index) : player.playItem(item)) },
    h('div', { class: 'card-art' }, cover(item, 'lg'),
      item.kind === 'radio' ? h('span', { class: 'badge-live' }, 'AO VIVO') : null,
      h('span', { class: 'card-play', 'aria-hidden': 'true' }, icon('play'))),
    h('div', { class: 'card-title' }, item.title),
    h('div', { class: 'card-sub' }, item.artist));
}

function carousel(items) {
  return h('div', { class: 'carousel' }, items.map((it, i) => card(it, { list: items, index: i })));
}

function genreCard(g) {
  return h('a', { class: 'genre', href: `#/estilo/${g.id}`, style: { '--c1': g.colors[0], '--c2': g.colors[1] } },
    h('span', { class: 'genre-name' }, g.name),
    h('span', { class: 'genre-deco', 'aria-hidden': 'true' }, icon(g.section === 'momentos' ? 'wave' : 'music')));
}

function section(title, ...children) {
  return h('section', { class: 'section' }, h('h2', { class: 'section-title' }, title), ...children);
}

function skeleton(kind = 'rows', n = 6) {
  if (kind === 'cards') return h('div', { class: 'carousel' }, Array.from({ length: n }, () => h('div', { class: 'card skel' }, h('div', { class: 'card-art' }), h('div', { class: 'skel-line' }), h('div', { class: 'skel-line short' }))));
  return h('div', { class: 'list' }, Array.from({ length: n }, () => h('div', { class: 'row skel' }, h('div', { class: 'cover sm' }), h('div', { class: 'row-text' }, h('div', { class: 'skel-line' }), h('div', { class: 'skel-line short' })))));
}

function emptyState(text, action) {
  return h('div', { class: 'empty' }, icon('music', 'big'), h('p', null, text), action ?? null);
}

/** Carrega conteúdo assíncrono num contêiner, com esqueleto e erro amigável. */
function asyncBlock(loader, build, { kind = 'rows', n = 6, retry = true } = {}) {
  const box = h('div', { class: 'async' }, skeleton(kind, n));
  const run = () => {
    render(box, skeleton(kind, n));
    loader().then((data) => {
      render(box, build(data));
      markPlaying();
    }).catch(() => {
      render(box, h('div', { class: 'error' },
        h('p', null, 'Sem conexão com o serviço de música agora.'),
        retry ? h('button', { class: 'btn ghost sm', onclick: run }, 'Tentar de novo') : null));
    });
  };
  run();
  return box;
}

/* ---- Menus ---- */

function itemMenu(item, extra = []) {
  const isRadio = item.kind === 'radio';
  actionSheet(item.title, [
    !isRadio && { icon: 'play', label: 'Tocar a seguir', run: () => { player.playNext(item); toast('Vai tocar a seguir'); } },
    !isRadio && { icon: 'queue', label: 'Adicionar à fila', run: () => { player.addToQueue(item); toast('Adicionada à fila'); } },
    { icon: 'plus', label: 'Adicionar a uma playlist', run: () => addToPlaylistMenu(item) },
    { icon: library.isFavorite(item) ? 'heart' : 'heartLine', label: isRadio ? (library.isFavorite(item) ? 'Remover das rádios salvas' : 'Salvar rádio') : (library.isFavorite(item) ? 'Descurtir' : 'Curtir'), run: () => library.toggleFavorite(item) },
    { icon: 'share', label: 'Compartilhar', run: () => shareItem(item) },
    item.link && { icon: 'external', label: isRadio ? 'Site da rádio' : item.kind === 'yt' ? 'Abrir no YouTube' : 'Ver o artista no Audius', run: () => window.open(item.link, '_blank', 'noopener') },
    ...extra,
  ]);
}

function addToPlaylistMenu(item) {
  sheet('Adicionar à playlist', (body, close) => {
    body.append(h('button', { class: 'sheet-action', onclick: async () => {
      close();
      const name = await promptSheet('Nova playlist', { placeholder: 'Nome da playlist', ok: 'Criar' });
      if (!name) return;
      const p = library.createPlaylist(name);
      library.addToPlaylist(p.id, item);
      toast(`Adicionada a "${p.name}"`);
    } }, icon('plus'), h('span', null, 'Nova playlist')));
    for (const p of library.playlists) {
      body.append(h('button', { class: 'sheet-action', onclick: () => {
        close();
        toast(library.addToPlaylist(p.id, item) ? `Adicionada a "${p.name}"` : `Já está em "${p.name}"`);
      } }, icon('library'), h('span', null, p.name), h('small', null, `${p.items.length}`)));
    }
  });
}

async function shareItem(item) {
  const url = item.link || location.href.split('#')[0];
  const text = item.kind === 'radio' ? `Ouvindo a rádio ${item.title} no Betão Music` : `Ouvindo "${item.title}" de ${item.artist} no Betão Music`;
  try {
    if (navigator.share) await navigator.share({ title: item.title, text, url });
    else { await navigator.clipboard.writeText(`${text} — ${url}`); toast('Link copiado'); }
  } catch { /* cancelado */ }
}

/* ---- Spotify: catálogo oficial e reprodução autorizada ---- */
function pageSpotify(q0 = '') {
  const cfg = spotifyConfig();
  const client = h('input', { class: 'input', type: 'text', placeholder: 'Cole aqui o Client ID do Spotify', value: cfg.client_id || '', autocomplete: 'off', spellcheck: 'false' });
  const query = h('input', { class: 'input', type: 'search', placeholder: 'Ex.: Led Zeppelin, Nirvana, Queen, Marília Mendonça', value: q0, enterkeyhint: 'search' });
  const results = h('div', { class: 'list' });
  const status = h('p', { class: 'hint', 'aria-live': 'polite' }, spotifyConnected() ? 'Conta Spotify conectada. Inicialize o player para começar.' : 'Conecte sua conta Spotify para buscar e tocar músicas oficiais.');
  const connect = h('button', { class: 'btn primary', onclick: async () => { try { await spotifyConnect(client.value); } catch (e) { toast(e.message); } } }, icon('external'), 'Conectar Spotify');
  const disconnect = h('button', { class: 'btn ghost', onclick: () => { spotifyDisconnect(); toast('Spotify desconectado'); location.hash = '#/spotify'; } }, 'Desconectar');
  const controls = h('div', { class: 'hero-actions' },
    h('button', { class: 'btn primary', onclick: async () => { try { status.textContent = 'Conectando player Spotify…'; await spotifyInit((e) => { if (e.error) status.textContent = e.error; else if (e.ready) status.textContent = 'Player pronto. Escolha uma música.'; }); status.textContent = 'Player conectado. Escolha uma música.'; } catch (e) { status.textContent = e.message; } } }, icon('play'), 'Ativar player'),
    h('button', { class: 'btn ghost', onclick: async () => { try { await spotifyToggle(); } catch (e) { status.textContent = e.message; } } }, icon('pause'), 'Tocar / pausar'),
    h('button', { class: 'btn ghost', onclick: async () => { try { await spotifyPrevious(); } catch (e) { status.textContent = e.message; } } }, 'Anterior'),
    h('button', { class: 'btn ghost', onclick: async () => { try { await spotifyNext(); } catch (e) { status.textContent = e.message; } } }, 'Próxima'));
  const volume = h('input', { class: 'spotify-volume', type: 'range', min: '0', max: '100', value: '80', 'aria-label': 'Volume Spotify', oninput: async (e) => { try { await spotifyVolume(Number(e.target.value) / 100); } catch (err) { status.textContent = err.message; } } });
  const runSearch = async () => {
    if (!spotifyConnected()) { status.textContent = 'Conecte sua conta antes de pesquisar.'; return; }
    if (query.value.trim().length < 2) { status.textContent = 'Digite pelo menos 2 caracteres.'; return; }
    render(results, skeleton('rows', 5));
    try {
      const tracks = await spotifySearch(query.value);
      render(results, tracks.length ? tracks.map((t) => h('button', { class: 'row spotify-track', onclick: async () => { try { status.textContent = `Solicitando: ${t.title} — ${t.artist}`; player.pause(); await spotifyPlay(t.uri); status.textContent = `Tocando pelo Spotify: ${t.title} — ${t.artist}`; } catch (e) { status.textContent = e.message; } } },
        h('div', { class: 'row-art' }, t.art ? h('img', { class: 'cover sm', src: t.art, alt: '' }) : cover({ title: t.title }, 'sm')),
        h('div', { class: 'row-text' }, h('div', { class: 'row-title' }, t.title), h('div', { class: 'row-sub' }, `${t.artist} · ${t.album}`)),
        h('span', { class: 'spotify-play' }, icon('play')))) : emptyState('Nenhuma faixa encontrada no Spotify.'));
    } catch (e) { render(results, emptyState(e.message)); status.textContent = e.message; }
  };
  query.addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });
  return [topBar('Spotify'),
    h('section', { class: 'spotify-panel' },
      h('div', { class: 'spotify-mark' }, 'Spotify'),
      h('h2', null, 'Músicas oficiais, direto no Betão Music'),
      h('p', { class: 'hint' }, 'A integração usa sua própria conta Spotify. O conector do Claude não transfere acesso de reprodução para este aplicativo.'),
      h('label', { class: 'setting-label' }, 'Client ID do Spotify'), client,
      h('p', { class: 'hint' }, `Cadastre este endereço como Redirect URI no Spotify Developer Dashboard: ${spotifyRedirectUri()}`),
      h('div', { class: 'hero-actions' }, connect, spotifyConnected() ? disconnect : null),
      status,
      spotifyConnected() ? controls : null,
      spotifyConnected() ? h('label', { class: 'setting-label' }, 'Volume', volume) : null,
      spotifyConnected() ? h('div', { class: 'search-box' }, icon('search'), query, h('button', { class: 'btn primary', onclick: runSearch }, 'Buscar')) : null,
      results,
      h('p', { class: 'hint' }, 'Observação: reprodução completa dentro do app exige Spotify Premium e aprovação/credenciais de desenvolvedor. Com conta gratuita, os recursos de áudio podem ficar limitados.'))];
}

/* ================================================================== */
/* Páginas                                                              */
/* ================================================================== */

function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? 'Boa madrugada' : hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
}

let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; document.querySelectorAll('.install-btn').forEach((b) => b.hidden = false); });

function topBar(title, { back = false } = {}) {
  return h('header', { class: 'topbar' },
    back ? h('button', { class: 'icon-btn', 'aria-label': 'Voltar', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/')) }, icon('back')) : null,
    h('h1', { class: 'topbar-title' }, title),
    h('div', { class: 'topbar-actions' },
      h('button', { class: 'icon-btn install-btn', hidden: !installEvent, 'aria-label': 'Instalar app', onclick: async () => {
        if (!installEvent) return;
        installEvent.prompt();
        await installEvent.userChoice.catch(() => {});
        installEvent = null;
        document.querySelectorAll('.install-btn').forEach((b) => b.hidden = true);
      } }, icon('install')),
      h('button', { class: 'icon-btn', 'aria-label': 'Ajustes', onclick: openSettings }, icon('settings'))));
}

function pageHome() {
  const hist = library.history.slice(0, 12);
  const genreGrid = (sec) => h('div', { class: 'genres' }, GENRES.filter((x) => x.section === sec).map(genreCard));
  const chips = GENRES.filter((x) => x.section === 'anos80' || x.section === 'momentos');
  const g80 = genreById('anos80');

  const famous = famousMix(['anos80', 'pop', 'hitsbr', 'rock', 'flashback', 'pagode', 'anos90', 'mpb']).slice(0, 20);
  return [
    topBar(greeting()),
    h('section', { class: 'spotify-shortcut' }, h('div', null, h('strong', null, 'Spotify'), h('small', null, 'Busque artistas famosos e toque pelo seu Spotify')), h('a', { class: 'btn primary sm', href: '#/spotify' }, 'Abrir')),
    h('section', { class: 'hero' },
      h('div', { class: 'hero-bg', 'aria-hidden': 'true' }),
      h('img', { class: 'hero-cover', src: 'img/capa.jpg', alt: 'Capa do Betão Music', width: '1080', height: '1080' }),
      h('div', { class: 'hero-text' },
        h('p', { class: 'hero-kicker' }, 'Grátis · sem anúncios · sem cadastro'),
        h('h2', { class: 'hero-title' }, 'Betão Music'),
        h('p', { class: 'hero-sub' }, `Sucessos dos artistas famosos, rádios ao vivo e ${GENRES.length} estilos.`),
        h('div', { class: 'hero-actions' },
          h('button', { class: 'btn primary', onclick: () => player.playList(famousMix(), 0) }, icon('play'), 'Tocar mix'),
          h('a', { class: 'btn ghost', href: '#/estilo/anos80' }, icon('radio'), 'Anos 80')))),
    h('div', { class: 'chips' }, chips.map((m) => h('a', { class: 'chip', href: `#/estilo/${m.id}`, style: { '--c1': m.colors[0], '--c2': m.colors[1] } }, m.name))),
    h('section', { class: 'section' },
      h('div', { class: 'section-head tight' },
        h('h2', { class: 'section-title' }, 'Artistas famosos'),
        h('button', { class: 'btn ghost sm', onclick: () => player.playList(famousMix(), 0) }, icon('shuffle'), 'Misturar')),
      h('p', { class: 'hint' }, 'Coletâneas com os clipes oficiais dos grandes artistas, pelo player do YouTube.'),
      carousel(famous)),
    h('section', { class: 'section' },
      h('div', { class: 'section-head tight' },
        h('h2', { class: 'section-title' }, 'Sucessos dos anos 80'),
        h('a', { class: 'btn ghost sm', href: '#/estilo/anos80' }, 'Ver todas')),
      carousel(ytForGenre(g80)),
      h('p', { class: 'hint' }, 'E rádios ao vivo que só tocam os hits da época:'),
      asyncBlock(() => genreRadios(g80), (list) => (list.length ? carousel(list.slice(0, 24)) : emptyState('Nenhuma rádio encontrada.')), { kind: 'cards' })),
    hist.length ? section('Continuar ouvindo', carousel(hist)) : null,
    section('Rádios de sucesso no Brasil',
      asyncBlock(async () => filterStations(await radio.top({ country: 'BR', limit: 60 }), { exclude: LESS_SERTANEJO }).slice(0, 24), (list) => (list.length ? carousel(list) : emptyState('Nenhuma rádio encontrada.')), { kind: 'cards' })),
    ...SECTIONS.map((s) => section(s.name, genreGrid(s.id))),
    section('Novos talentos independentes',
      asyncBlock(() => audius.trending({ limit: 30 }), (list) => (list.length ? carousel(list) : emptyState('Nada por aqui agora.')), { kind: 'cards' })),
    h('footer', { class: 'credits' },
      h('p', null, 'Artistas famosos pelo player oficial do ', h('a', { href: 'https://www.youtube.com', target: '_blank', rel: 'noopener' }, 'YouTube'),
        ', músicas de artistas independentes via ', h('a', { href: 'https://audius.co', target: '_blank', rel: 'noopener' }, 'Audius'),
        ' e rádios ao vivo via ', h('a', { href: 'https://www.radio-browser.info', target: '_blank', rel: 'noopener' }, 'Radio Browser'), '.'),
      h('p', null, 'Sua biblioteca fica salva só neste aparelho.')),
  ];
}

function pageGenre(id) {
  const g = genreById(id);
  if (!g) return [topBar('Estilo', { back: true }), emptyState('Estilo não encontrado.')];
  const famous = ytForGenre(g);
  const tabList = [famous.length && 'artistas', g.audius && 'faixas', 'radios'].filter(Boolean);
  const radioOnly = tabList.length === 1;
  let tab = famous.length ? 'artistas' : !g.audius || g.section === 'brasil' ? 'radios' : 'faixas';
  const data = {};
  const LABEL = { artistas: 'Artistas famosos', faixas: 'Independentes', radios: 'Rádios ao vivo' };
  const loaders = { artistas: async () => famous, faixas: () => genreTracks(g), radios: () => genreRadios(g) };
  const promises = {};
  const load = (t) => (promises[t] ??= loaders[t]().then((d) => (data[t] = d)).catch((e) => { delete promises[t]; throw e; }));

  const body = h('div');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const paintTabs = () => render(tabs,
    tabList.map((t) => h('button', { class: `tab ${tab === t ? 'on' : ''}`, role: 'tab', 'aria-selected': String(tab === t),
      onclick: () => { tab = t; paintTabs(); paintBody(); } }, LABEL[t])));
  const paintBody = () => render(body,
    tab === 'artistas' ? h('p', { class: 'hint' }, 'Coletâneas com os clipes oficiais, tocadas pelo player do YouTube. Use ⏭ para pular de música.') : null,
    asyncBlock(() => load(tab), (list) => (list.length
      ? itemList(list)
      : emptyState(tab === 'faixas' ? 'Nenhuma música deste estilo agora. Veja as rádios ao vivo!' : 'Nenhuma rádio deste estilo no momento.'))));

  const playActive = async (shuffle) => {
    try {
      let list = await load(tab);
      if (!list.length) list = await load(tabList.find((t) => t !== tab) ?? tab);
      if (list.length) player.playList(list, 0, { shuffle }); else toast('Nada para tocar agora');
    } catch { toast('Sem conexão agora'); }
  };

  if (radioOnly) render(tabs, h('p', { class: 'hint' }, 'Rádios ao vivo que tocam os sucessos originais — toque em uma para ouvir. Use ⏭ para trocar de rádio.'));
  else paintTabs();
  paintBody();
  return [
    h('header', { class: 'genre-hero', style: { '--c1': g.colors[0], '--c2': g.colors[1] } },
      h('div', { class: 'genre-hero-top' },
        h('button', { class: 'icon-btn', 'aria-label': 'Voltar', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/')) }, icon('back'))),
      h('p', { class: 'hero-kicker' }, SECTIONS.find((s) => s.id === g.section)?.name ?? ''),
      h('h1', { class: 'genre-title' }, g.name),
      g.desc ? h('p', { class: 'genre-desc' }, g.desc) : null,
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn primary', onclick: () => playActive(false) }, icon('play'), 'Tocar'),
        h('button', { class: 'btn ghost', onclick: () => playActive(true) }, icon('shuffle'), 'Aleatório'),
        h('a', { class: 'btn ghost', href: `#/spotify/${encodeURIComponent(g.name)}` }, 'Buscar no Spotify'))),
    tabs,
    body,
  ];
}

function pageSearch(q0 = '') {
  const results = h('div');
  const input = h('input', { class: 'input search-input', type: 'search', placeholder: 'Músicas, artistas, rádios ou estilos', value: q0, 'aria-label': 'Buscar', enterkeyhint: 'search' });
  let timer;
  let token = 0;
  const browse = () => [
    h('p', { class: 'hint' }, 'Dica: busque por um estilo (ex.: anos 80, pagode, rock) para ver as coletâneas dos artistas famosos, ou pelo nome de uma rádio.'),
    ...SECTIONS.map((s) => section(s.name, h('div', { class: 'genres' }, GENRES.filter((x) => x.section === s.id).map(genreCard)))),
  ];
  const run = () => {
    const q = input.value.trim();
    history.replaceState(null, '', q ? `#/buscar/${encodeURIComponent(q)}` : '#/buscar');
    const my = ++token;
    if (q.length < 2) { render(results, browse()); return; }
    const genres = matchGenres(q);
    const famous = [...searchYt(q), ...genres.flatMap(ytForGenre)].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i).slice(0, 20);
    const ytLink = h('a', { class: 'btn ghost yt-search', href: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, target: '_blank', rel: 'noopener' },
      icon('external'), `Ver “${q}” no YouTube`);
    render(results,
      genres.length ? section('Estilos', h('div', { class: 'genres' }, genres.slice(0, 6).map(genreCard))) : null,
      section('Artistas famosos', famous.length ? itemList(famous) : h('p', { class: 'hint' }, 'Nenhuma coletânea com esse nome. Tente um estilo, como “anos 80” ou “sertanejo”.'), ytLink),
      section('Artistas independentes', asyncBlock(() => audius.search(q, { limit: 30 }), (list) => (my !== token ? [] : list.length ? itemList(list) : emptyState('Nenhuma música encontrada.')), { n: 5 })),
      section('Rádios ao vivo', asyncBlock(async () => {
        const [byName, byTag] = await Promise.allSettled([radio.search(q, { limit: 20 }), radio.byTag(q.toLowerCase(), { limit: 20 })]);
        const all = [...(byName.value ?? []), ...(byTag.value ?? [])];
        if (byName.status === 'rejected' && byTag.status === 'rejected') throw byName.reason;
        const seen = new Set();
        return all.filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 25);
      }, (list) => (my !== token ? [] : list.length ? itemList(list) : emptyState('Nenhuma rádio encontrada.')), { n: 4 })));
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 450); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(timer); run(); input.blur(); } });
  run();
  setTimeout(() => { if (!q0) input.focus(); }, 50);
  return [topBar('Buscar'), h('div', { class: 'search-box' }, icon('search'), input), results];
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function libTile(href, title, count, iconName, colors) {
  return h('a', { class: 'lib-tile', href, style: { '--c1': colors[0], '--c2': colors[1] } },
    h('span', { class: 'lib-tile-icon' }, icon(iconName)),
    h('span', { class: 'lib-tile-text' }, h('strong', null, title), h('small', null, count)));
}

function mosaic(items) {
  const arts = items.filter((x) => x.art).slice(0, 4);
  if (arts.length < 4) return cover(items[0] ?? { title: '♪', id: 'x' }, 'md');
  return h('div', { class: 'mosaic' }, arts.map((x) => cover(x)));
}

function pageLibrary() {
  const pl = library.playlists;
  return [
    topBar('Sua biblioteca'),
    h('div', { class: 'lib-tiles' },
      libTile('#/curtidas', 'Músicas curtidas', plural(library.likes.length, 'música', 'músicas'), 'heart', ['#ff2e97', '#7c5cff']),
      libTile('#/radios', 'Rádios salvas', plural(library.stations.length, 'rádio', 'rádios'), 'radio', ['#0891b2', '#22d3ee']),
      libTile('#/historico', 'Ouvidas recentemente', plural(library.history.length, 'item', 'itens'), 'timer', ['#f97316', '#facc15'])),
    h('div', { class: 'section-head' },
      h('h2', { class: 'section-title' }, 'Playlists'),
      h('button', { class: 'btn ghost sm', onclick: async () => {
        const name = await promptSheet('Nova playlist', { placeholder: 'Nome da playlist', ok: 'Criar' });
        if (!name) return;
        const p = library.createPlaylist(name);
        location.hash = `#/playlist/${p.id}`;
      } }, icon('plus'), 'Nova')),
    pl.length
      ? h('div', { class: 'list' }, pl.map((p) => h('a', { class: 'row', href: `#/playlist/${p.id}` },
        h('div', { class: 'row-art' }, mosaic(p.items)),
        h('div', { class: 'row-text' }, h('div', { class: 'row-title' }, p.name), h('div', { class: 'row-sub' }, `Playlist · ${p.items.length} ${p.items.length === 1 ? 'item' : 'itens'}`)))))
      : emptyState('Crie playlists com as suas músicas e rádios preferidas. Toque em ⋮ em qualquer música → "Adicionar a uma playlist".'),
  ];
}

function collectionPage(title, items, { kind, onClear, extraActions, headerExtra } = {}) {
  const actions = items.length ? h('div', { class: 'hero-actions' },
    h('button', { class: 'btn primary', onclick: () => player.playList(items, 0, { shuffle: false }) }, icon('play'), 'Tocar'),
    kind !== 'radio' ? h('button', { class: 'btn ghost', onclick: () => player.playList(items, 0, { shuffle: true }) }, icon('shuffle'), 'Aleatório') : null,
    headerExtra ?? null,
    onClear ? h('button', { class: 'btn ghost', onclick: onClear }, icon('trash'), 'Limpar') : null) : (headerExtra ? h('div', { class: 'hero-actions' }, headerExtra) : null);
  return [
    topBar(title, { back: true }),
    h('p', { class: 'count' }, `${items.length} ${items.length === 1 ? 'item' : 'itens'}`),
    actions,
    items.length ? itemList(items, { extraActions }) : emptyState(kind === 'radio' ? 'Toque no coração de uma rádio para salvá-la aqui.' : 'Nada por aqui ainda. Toque no coração das músicas que você gostar!'),
  ];
}

function pagePlaylist(id) {
  const p = library.getPlaylist(id);
  if (!p) return [topBar('Playlist', { back: true }), emptyState('Playlist não encontrada.')];
  const more = h('button', { class: 'btn ghost', 'aria-label': 'Opções da playlist', onclick: () => actionSheet(p.name, [
    { icon: 'edit', label: 'Renomear', run: async () => {
      const name = await promptSheet('Renomear playlist', { value: p.name });
      if (name && library.renamePlaylist(p.id, name)) route();
    } },
    { icon: 'trash', label: 'Excluir playlist', danger: true, run: () => {
      if (confirm(`Excluir a playlist "${p.name}"?`)) { library.deletePlaylist(p.id); location.hash = '#/biblioteca'; }
    } },
  ]) }, icon('more'));
  return collectionPage(p.name, p.items, {
    headerExtra: more,
    extraActions: (_it, i) => [{ icon: 'trash', label: 'Remover desta playlist', danger: true, run: () => { library.removeFromPlaylist(p.id, i); route(); } }],
  });
}

/* ================================================================== */
/* Ajustes                                                              */
/* ================================================================== */

function openSettings() {
  sheet('Ajustes', (body, close) => {
    const auto = h('input', { type: 'checkbox', class: 'switch', checked: library.settings.autoplay !== false,
      onchange: (e) => library.setSetting('autoplay', e.target.checked) });
    const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const r = library.importData(JSON.parse(await f.text()));
        toast(`Importado: ${r.likes} músicas, ${r.stations} rádios, ${r.playlists} playlists`);
        close(); route();
      } catch (err) { toast(err.message || 'Arquivo inválido'); }
    } });
    body.append(
      h('label', { class: 'setting' },
        h('span', null, h('strong', null, 'Rádio infinita'), h('small', null, 'Quando a fila acabar, continua tocando músicas parecidas.')),
        auto),
      h('button', { class: 'sheet-action', onclick: () => {
        const blob = new Blob([JSON.stringify(library.exportData(), null, 2)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `betao-music-backup-${new Date().toISOString().slice(0, 10)}.json` });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } }, icon('download'), h('span', null, 'Fazer backup da biblioteca')),
      h('button', { class: 'sheet-action', onclick: () => file.click() }, icon('upload'), h('span', null, 'Restaurar backup')),
      file,
      h('button', { class: 'sheet-action danger', onclick: () => { if (confirm('Apagar o histórico de reprodução?')) { library.clearHistory(); toast('Histórico apagado'); close(); route(); } } }, icon('trash'), h('span', null, 'Apagar histórico')),
      h('div', { class: 'about' },
        h('p', null, h('strong', null, 'Betão Music'), ' — grátis, sem anúncios, sem cadastro.'),
        h('p', null, 'Atalhos no computador: espaço (tocar/pausar), ← → (voltar/avançar 10 s), Shift + ← → (faixa anterior/próxima).'),
        h('p', null, 'Músicas de artistas independentes (Audius) e rádios ao vivo do diretório comunitário Radio Browser. Nenhum dado seu sai do aparelho.')));
  });
}

/* ================================================================== */
/* Mini player e tela "Tocando agora"                                   */
/* ================================================================== */

function sourceLabel(item) {
  if (!item) return '';
  if (item.kind === 'yt') return 'Artistas famosos · YouTube';
  return item.kind === 'radio' ? 'Rádio ao vivo' : (item.genre ? `Música · ${item.genre}` : 'Música');
}

function paintMini() {
  const it = player.current;
  document.body.classList.toggle('has-mini', !!it);
  if (!it) { render($mini); return; }
  render($mini,
    h('div', { class: 'mini-progress' }, h('span', { id: 'mini-bar' })),
    h('button', { class: 'mini-main', 'aria-label': 'Abrir player', onclick: openNowPlaying },
      cover(it, 'sm'),
      h('span', { class: 'mini-text' },
        h('span', { class: 'mini-title' }, player.nowTitle),
        h('span', { class: 'mini-sub' }, it.kind === 'radio' ? h('span', { class: 'live-dot' }, 'AO VIVO') : null, it.kind === 'yt' ? it.title : it.artist))),
    favButton(it),
    h('button', { class: 'icon-btn play-btn', 'aria-label': player.playing ? 'Pausar' : 'Tocar', onclick: () => player.toggle() },
      player.status === 'loading' ? h('span', { class: 'spinner' }) : icon(player.playing ? 'pause' : 'play')),
    h('button', { class: 'icon-btn', 'aria-label': 'Próxima', onclick: () => player.next() }, icon('next')));
  paintTime();
}

let npOpen = false;
function openNowPlaying() {
  if (!player.current || npOpen) return;
  npOpen = true;
  history.pushState({ np: true }, '');
  $np.hidden = false;
  requestAnimationFrame(() => $np.classList.add('open'));
  document.body.classList.add('np-open');
  paintNowPlaying();
}
function closeNowPlaying(fromPop = false) {
  if (!npOpen) return;
  npOpen = false;
  $np.classList.remove('open');
  document.body.classList.remove('np-open');
  setTimeout(() => { if (!npOpen) $np.hidden = true; }, 260);
  placeYt();
  if (!fromPop && history.state?.np) history.back();
}
window.addEventListener('popstate', () => { if (npOpen) closeNowPlaying(true); });

let seeking = false;
function paintNowPlaying() {
  if (!npOpen) return;
  const it = player.current;
  if (!it) { closeNowPlaying(); return; }
  const q = player.queue;
  const live = it.kind === 'radio';
  const range = h('input', { type: 'range', class: 'seek', id: 'np-seek', min: '0', max: '1000', value: '0', 'aria-label': 'Posição', disabled: live,
    oninput: (e) => { seeking = true; const d = player.duration; document.getElementById('np-cur').textContent = fmtTime((e.target.value / 1000) * d); setRangeFill(e.target); },
    onchange: (e) => { seeking = false; player.seek((e.target.value / 1000) * player.duration); } });
  render($np,
    h('div', { class: 'np-bg', style: it.art ? { backgroundImage: `url("${it.art.replace(/["\\\n\r]/g, encodeURIComponent)}")` } : null }),
    h('div', { class: 'np-inner' },
      h('header', { class: 'np-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Fechar', onclick: () => closeNowPlaying() }, icon('down')),
        h('div', { class: 'np-head-text' }, h('small', null, 'Tocando agora'), h('strong', null, sourceLabel(it))),
        h('button', { class: 'icon-btn', 'aria-label': 'Mais opções', onclick: () => itemMenu(it) }, icon('more'))),
      it.kind === 'yt' ? h('div', { class: 'np-art np-video' }, h('div', { class: 'yt-slot', id: 'yt-slot' })) : h('div', { class: 'np-art' }, cover(it, 'xl')),
      h('div', { class: 'np-info' },
        h('div', { class: 'np-text' },
          h('h2', { class: 'np-title' }, player.nowTitle),
          h('p', { class: 'np-artist' }, live ? h('span', { class: 'live-dot' }, 'AO VIVO') : null, it.kind === 'yt' ? it.title : it.artist)),
        favButton(it, 'icon-btn big')),
      h('div', { class: 'np-seek' },
        range,
        h('div', { class: 'np-times' },
          h('span', { id: 'np-cur' }, live ? 'Ao vivo' : fmtTime(player.time)),
          h('span', { id: 'np-dur' }, live ? '' : fmtTime(player.duration)))),
      h('div', { class: 'np-controls' },
        h('button', { class: `icon-btn ${q.shuffle ? 'active' : ''}`, 'aria-label': 'Aleatório', 'aria-pressed': String(q.shuffle), disabled: live || it.kind === 'yt',
          onclick: () => { player.setShuffle(!q.shuffle); toast(q.shuffle ? 'Aleatório ligado' : 'Aleatório desligado'); } }, icon('shuffle')),
        h('button', { class: 'icon-btn big', 'aria-label': 'Anterior', onclick: () => player.prev() }, icon('prev')),
        h('button', { class: 'play-main', 'aria-label': player.playing ? 'Pausar' : 'Tocar', onclick: () => player.toggle() },
          player.status === 'loading' ? h('span', { class: 'spinner' }) : icon(player.playing ? 'pause' : 'play')),
        h('button', { class: 'icon-btn big', 'aria-label': 'Próxima', onclick: () => player.next() }, icon('next')),
        h('button', { class: `icon-btn ${q.repeat !== 'off' ? 'active' : ''}`, 'aria-label': `Repetir: ${q.repeat === 'off' ? 'desligado' : q.repeat === 'all' ? 'tudo' : 'uma'}`,
          onclick: () => { const r = player.cycleRepeat(); toast(r === 'off' ? 'Repetir desligado' : r === 'all' ? 'Repetindo a fila' : 'Repetindo esta música'); } },
        icon(q.repeat === 'one' ? 'repeat-one' : 'repeat'))),
      h('div', { class: 'np-foot' },
        h('button', { class: `pill ${player.sleepLabel ? 'active' : ''}`, onclick: sleepMenu }, icon('timer'), player.sleepLabel ? `Dormir: ${player.sleepLabel}` : 'Timer'),
        h('button', { class: 'pill', onclick: queueSheet }, icon('queue'), `Fila${q.upcoming().length ? ` (${q.upcoming().length})` : ''}`),
        h('button', { class: 'pill', onclick: () => addToPlaylistMenu(it) }, icon('plus'), 'Playlist'))));
  paintTime();
  placeYt();
}

/* ---- Caixa do vídeo do YouTube (precisa ficar visível enquanto toca) ---- */
const $yt = document.getElementById('yt-box');
let ytRaf = 0;
function placeYt() {
  const on = player.isYt;
  $yt.hidden = !on;
  document.body.classList.toggle('has-yt', on);
  if (!on) return;
  const slot = npOpen && document.getElementById('yt-slot');
  $yt.classList.toggle('in-np', !!slot);
  if (slot) {
    const r = slot.getBoundingClientRect();
    Object.assign($yt.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    // acompanha a animação da tela cheia e mudanças de layout
    ytRaf ||= requestAnimationFrame(() => { ytRaf = 0; placeYt(); });
  } else {
    $yt.removeAttribute('style');
  }
}
window.addEventListener('resize', placeYt);
$yt.addEventListener('click', (e) => { if (!$yt.classList.contains('in-np') && e.target === $yt) openNowPlaying(); });

function setRangeFill(el) {
  el.style.setProperty('--fill', `${(el.value / 10).toFixed(1)}%`);
}

function paintTime() {
  const live = player.isLive;
  const d = player.duration;
  const t = player.time;
  const pct = live ? 100 : d ? Math.min(100, (t / d) * 100) : 0;
  const bar = document.getElementById('mini-bar');
  if (bar) { bar.style.width = `${pct}%`; bar.classList.toggle('live', live); }
  if (!npOpen || seeking) return;
  const r = document.getElementById('np-seek');
  if (r) { r.value = String(Math.round(pct * 10)); setRangeFill(r); }
  if (!live) {
    const c = document.getElementById('np-cur'); if (c) c.textContent = fmtTime(t);
    const e = document.getElementById('np-dur'); if (e) e.textContent = fmtTime(d);
  }
}

function sleepMenu() {
  actionSheet('Timer para dormir', [
    ...[15, 30, 45, 60, 90].map((m) => ({ icon: 'timer', label: `${m} minutos`, run: () => { player.setSleep(m); toast(`A música para em ${m} minutos`); } })),
    !player.isLive && !player.isYt && { icon: 'music', label: 'No fim desta música', run: () => { player.setSleep('track'); toast('Para no fim desta música'); } },
    (player.sleepAt || player.sleepEndOfTrack) && { icon: 'close', label: 'Desligar timer', danger: true, run: () => { player.clearSleep(); toast('Timer desligado'); } },
  ]);
}

function queueSheet() {
  sheet('Fila de reprodução', (body, close) => {
    const paint = () => {
      const up = player.queue.upcoming();
      render(body,
        h('p', { class: 'queue-label' }, 'Tocando agora'),
        player.current ? itemRow(player.current, { onPlay: () => {} }) : null,
        h('p', { class: 'queue-label' }, up.length ? `A seguir (${up.length})` : 'Nada na fila'),
        h('div', { class: 'list' }, up.slice(0, 100).map(({ item, index }) => itemRow(item, {
          onPlay: () => { player.jumpTo(index); close(); },
          extraActions: [{ icon: 'trash', label: 'Remover da fila', danger: true, run: () => { player.removeFromQueue(index); setTimeout(queueSheet, 250); } }],
        }))),
        !up.length && library.settings.autoplay !== false && player.current?.kind === 'track'
          ? h('p', { class: 'hint' }, 'Rádio infinita ligada: quando a fila acabar, tocamos músicas parecidas.') : null);
      markPlaying();
    };
    paint();
  });
}

/* ---- Destaque do item tocando ---- */
function markPlaying() {
  const id = player.current?.id;
  document.querySelectorAll('[data-id]').forEach((el) => {
    const on = el.dataset.id === id;
    el.classList.toggle('is-current', on);
    el.classList.toggle('is-playing', on && player.playing);
  });
}

let lastId = null;
let lastStatus = null;
let lastQ = '';
player.addEventListener('change', () => {
  const id = player.current?.id ?? null;
  const qsig = `${player.queue.shuffle}|${player.queue.repeat}|${player.queue.upcoming().length}|${player.sleepLabel}`;
  if (id !== lastId || player.status !== lastStatus || qsig !== lastQ) {
    lastId = id; lastStatus = player.status; lastQ = qsig;
    paintMini();
    paintNowPlaying();
    markPlaying();
    placeYt();
    document.title = player.current && player.playing ? `${player.nowTitle} · Betão Music` : 'Betão Music';
  }
});
player.addEventListener('video', () => { paintMini(); paintNowPlaying(); document.title = `${player.nowTitle} · Betão Music`; });
player.addEventListener('time', paintTime);

/* ================================================================== */
/* Roteador                                                             */
/* ================================================================== */

function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [name, ...rest] = hash.split('/');
  const arg = decodeURIComponent(rest.join('/'));
  let content;
  let tab = 'inicio';
  switch (name) {
    case '': case 'inicio': content = pageHome(); break;
    case 'buscar': content = pageSearch(arg); tab = 'buscar'; break;
    case 'spotify': content = pageSpotify(arg); tab = 'buscar'; break;
    case 'biblioteca': content = pageLibrary(); tab = 'biblioteca'; break;
    case 'estilo': content = pageGenre(arg); tab = 'buscar'; break;
    case 'playlist': content = pagePlaylist(arg); tab = 'biblioteca'; break;
    case 'curtidas': content = collectionPage('Músicas curtidas', library.likes); tab = 'biblioteca'; break;
    case 'radios': content = collectionPage('Rádios salvas', library.stations, { kind: 'radio' }); tab = 'biblioteca'; break;
    case 'historico': content = collectionPage('Ouvidas recentemente', library.history, {
      onClear: () => { if (confirm('Apagar o histórico?')) { library.clearHistory(); route(); } },
    }); tab = 'biblioteca'; break;
    default: content = pageHome();
  }
  render($page, content);
  $nav.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  markPlaying();
}

// (a busca atualiza o endereço com replaceState, que não dispara hashchange)
window.addEventListener('hashchange', () => {
  if (npOpen) closeNowPlaying(true);
  route();
  window.scrollTo(0, 0);
});

/* Atualiza contadores da biblioteca quando algo muda nela. */
library.addEventListener('change', (e) => {
  const name = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (e.detail === 'history' && name !== 'historico') return;
  if (['biblioteca', 'curtidas', 'radios', 'historico', 'playlist'].includes(name) && !document.querySelector('.sheet-wrap')) {
    const y = window.scrollY; route(); window.scrollTo(0, y);
  }
});

/* ---- Atalhos de teclado ---- */
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (e.key === ' ' || e.key === 'MediaPlayPause') { e.preventDefault(); player.toggle(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); if (e.shiftKey) player.next(); else player.seekBy(10); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey) player.prev(); else player.seekBy(-10); }
});

/* ---- Início ---- */
spotifyHandleCallback().then((done) => { if (done) { toast('Spotify conectado!'); route(); } }).catch((e) => toast(e.message));
route();
paintMini();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
window.__betao = { player, library, yt }; // útil para depuração e testes
