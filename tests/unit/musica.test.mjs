import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Queue, shuffled } from '../../public/musica/js/queue.js';
import { Library, slim } from '../../public/musica/js/library.js';
import { fromAudius, fromRadio, dedupe, interleave, getJSON, filterStations, genreTracks } from '../../public/musica/js/api.js';
import { GENRES, SECTIONS, matchGenres, genreById, genreForAudius } from '../../public/musica/js/genres.js';
import { fromRadio as _fr, isReliable } from '../../public/musica/js/api.js';
import { YT_LISTS } from '../../public/musica/js/yt-lists.js';

const T = (n) => ({ kind: 'track', id: `au:${n}`, title: `Faixa ${n}`, artist: 'A', src: `https://x.test/${n}` });
const seq = (q) => { const out = [q.current.id]; let n; while ((n = q.next(true))) out.push(n.id); return out; };
/** Gerador pseudoaleatório determinístico. */
const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------------- Fila ---------------- */

test('fila: ordem normal, fim da fila e voltar', () => {
  const q = new Queue();
  q.set([T(1), T(2), T(3)], 0);
  assert.deepEqual(seq(q), ['au:1', 'au:2', 'au:3']);
  assert.equal(q.next(), null);
  assert.equal(q.prev().id, 'au:2');
  assert.equal(q.prev().id, 'au:1');
  assert.equal(q.prev().id, 'au:1'); // no início fica parada
});

test('fila: repetir tudo e repetir uma', () => {
  const q = new Queue();
  q.set([T(1), T(2)], 1);
  q.cycleRepeat(); // all
  assert.equal(q.repeat, 'all');
  assert.equal(q.next(true).id, 'au:1');
  q.cycleRepeat(); // one
  assert.equal(q.next(true).id, 'au:1'); // fim natural repete a mesma
  assert.equal(q.next(false).id, 'au:2'); // botão "próxima" avança
  assert.equal(q.cycleRepeat(), 'off');
});

test('fila: aleatório mantém a atual primeiro e toca todas uma vez', () => {
  const q = new Queue(rng(7));
  const items = Array.from({ length: 20 }, (_, i) => T(i));
  q.set(items, 5);
  q.setShuffle(true);
  assert.equal(q.current.id, 'au:5');
  const played = seq(q);
  assert.equal(played.length, 20);
  assert.equal(new Set(played).size, 20);
  assert.notDeepEqual(played, items.map((x) => x.id).slice(5).concat(items.map((x) => x.id).slice(0, 5)));
  q.setShuffle(false);
  assert.equal(q.index, q.items.indexOf(q.current));
});

test('fila: tocar a seguir, adicionar, pular e remover', () => {
  const q = new Queue();
  q.set([T(1), T(2), T(3)], 0);
  q.playNext(T(9));
  assert.equal(q.upcoming()[0].item.id, 'au:9');
  q.add([T(4)]);
  assert.deepEqual(q.upcoming().map((u) => u.item.id), ['au:9', 'au:2', 'au:3', 'au:4']);
  assert.equal(q.remove(q.index), false); // não remove a atual
  const idx2 = q.items.findIndex((x) => x.id === 'au:2');
  assert.equal(q.remove(idx2), true);
  assert.deepEqual(q.upcoming().map((u) => u.item.id), ['au:9', 'au:3', 'au:4']);
  assert.equal(q.jumpTo(q.items.findIndex((x) => x.id === 'au:4')).id, 'au:4');
  assert.equal(q.next(), null);
  assert.equal(q.current.id, 'au:4');
});

test('fila: remover antes da posição atual mantém a faixa atual', () => {
  const q = new Queue();
  q.set([T(1), T(2), T(3), T(4)], 2);
  assert.equal(q.remove(0), true);
  assert.equal(q.current.id, 'au:3');
  assert.equal(q.next().id, 'au:4');
});

test('fila: aparar histórico e salvar/restaurar', () => {
  const q = new Queue();
  q.set(Array.from({ length: 100 }, (_, i) => T(i)), 90);
  q.trimHistory(10);
  assert.equal(q.current.id, 'au:90');
  assert.equal(q.items.length, 20);
  const copy = new Queue();
  copy.restore(JSON.parse(JSON.stringify(q)));
  assert.equal(copy.current.id, 'au:90');
  assert.equal(copy.next().id, 'au:91');
  const bad = new Queue();
  bad.restore({ items: [T(1)], order: [7], pos: 3, repeat: 'xx' });
  assert.equal(bad.current.id, 'au:1');
  assert.equal(bad.repeat, 'off');
});

test('shuffled não altera o original', () => {
  const a = [1, 2, 3, 4, 5];
  const b = shuffled(a, rng(3));
  assert.deepEqual(a, [1, 2, 3, 4, 5]);
  assert.deepEqual([...b].sort(), a);
});

/* ---------------- Biblioteca ---------------- */

const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('biblioteca: curtidas, rádios, playlists, histórico e persistência', () => {
  const storage = memStorage();
  const lib = new Library(storage);
  const r = { kind: 'radio', id: 'rb:1', title: 'Rádio X', artist: 'BR', src: 'https://r.test/s' };
  assert.equal(lib.toggleFavorite(T(1)), true);
  assert.equal(lib.toggleFavorite(r), true);
  assert.equal(lib.likes.length, 1);
  assert.equal(lib.stations.length, 1);
  assert.equal(lib.isFavorite(T(1)), true);
  assert.equal(lib.toggleFavorite(T(1)), false);
  assert.equal(lib.likes.length, 0);

  const p = lib.createPlaylist('  Churrasco  ');
  assert.equal(p.name, 'Churrasco');
  assert.equal(lib.addToPlaylist(p.id, T(2)), true);
  assert.equal(lib.addToPlaylist(p.id, T(2)), false); // sem repetidos
  lib.addToPlaylist(p.id, T(3));
  assert.equal(lib.moveInPlaylist(p.id, 1, 0), true);
  assert.equal(lib.getPlaylist(p.id).items[0].id, 'au:3');
  assert.equal(lib.renamePlaylist(p.id, 'Domingo'), true);

  lib.addHistory(T(5)); lib.addHistory(T(6)); lib.addHistory(T(5));
  assert.deepEqual(lib.history.map((x) => x.id), ['au:5', 'au:6']);

  const again = new Library(storage);
  assert.equal(again.getPlaylist(p.id).name, 'Domingo');
  assert.equal(again.stations[0].live, true);
  assert.equal(again.history.length, 2);
  assert.equal(again.deletePlaylist(p.id), true);
  assert.equal(again.playlists.length, 0);
});

test('biblioteca: rejeita itens inseguros e backup mescla sem duplicar', () => {
  assert.equal(slim({ id: 'x', src: 'http://inseguro/stream' }), null);
  assert.equal(slim({ id: 'x', src: 'javascript:alert(1)' }), null);
  assert.equal(slim({ id: 'x', src: 'https://ok', art: 'http://img' }).art, undefined);
  const lib = new Library(memStorage());
  lib.toggleFavorite(T(1));
  const data = JSON.parse(JSON.stringify(lib.exportData()));
  data.likes.push(T(2), { id: 'bad', src: 'ftp://x' });
  const other = new Library(memStorage());
  other.toggleFavorite(T(1));
  const res = other.importData(data);
  assert.equal(res.likes, 2);
  assert.deepEqual(other.likes.map((x) => x.id).sort(), ['au:1', 'au:2']);
  assert.throws(() => other.importData({ app: 'outro' }));
  // dados corrompidos no armazenamento não quebram o app
  const st = memStorage(); st.setItem('betao-music:biblioteca:v1', '{quebrado');
  assert.deepEqual(new Library(st).likes, []);
});

/* ---------------- APIs ---------------- */

test('Audius: normaliza faixa e ignora as que não tocam', () => {
  const t = fromAudius({
    id: 'Ab1', title: ' Forró bom ', duration: 200, genre: 'Latin', play_count: 10, permalink: '/x/forro-bom',
    user: { name: 'Zé' }, artwork: { '480x480': 'https://img/480.jpg', '150x150': 'http://inseguro' },
  });
  assert.equal(t.id, 'au:Ab1');
  assert.equal(t.title, 'Forró bom');
  assert.equal(t.artist, 'Zé');
  assert.equal(t.art, 'https://img/480.jpg');
  assert.equal(t.link, 'https://audius.co/x/forro-bom');
  assert.match(t.src, /^https:\/\/api\.audius\.co\/v1\/tracks\/Ab1\/stream\?app_name=/);
  assert.equal(fromAudius({ id: 1, is_stream_gated: true }), null);
  assert.equal(fromAudius({ id: 1, is_delete: true }), null);
  assert.equal(fromAudius({ id: 1, access: { stream: false } }), null);
  assert.equal(fromAudius(null), null);
});

test('Radio Browser: só HTTPS, sem HLS, monta descrição', () => {
  const base = { stationuuid: 'u1', name: ' Rádio  Forró ', url_resolved: 'https://s/stream', favicon: 'https://f.png', tags: 'forro,sertanejo,brega,mpb', state: 'Pernambuco', countrycode: 'BR', clickcount: 9 };
  const r = fromRadio(base);
  assert.equal(r.id, 'rb:u1');
  assert.equal(r.title, 'Rádio Forró');
  assert.equal(r.live, true);
  assert.equal(r.artist, 'Pernambuco · BR — forro, sertanejo, brega');
  assert.equal(fromRadio({ ...base, url_resolved: 'http://s/stream', url: 'http://s' }), null);
  assert.equal(fromRadio({ ...base, hls: 1 }), null);
  assert.equal(fromRadio({ ...base, url_resolved: 'https://s/live.m3u8' }), null);
  assert.equal(fromRadio({ ...base, lastcheckok: 0 }), null);
  assert.equal(fromRadio({ ...base, favicon: 'http://f.png' }).art, undefined);
});

test('dedupe e interleave', () => {
  const a = [T(1), T(2)];
  const dup = { ...T(1), id: 'au:99' }; // mesmo título/artista
  assert.deepEqual(dedupe([...a, T(1), dup, null]).map((x) => x.id), ['au:1', 'au:2']);
  assert.deepEqual(interleave([[1, 2, 3], ['a'], [true, false]]), [1, 'a', true, 2, false, 3]);
});

test('getJSON usa cache e trata erro HTTP', async () => {
  let calls = 0;
  const fetchImpl = async (url) => { calls++; return url.includes('erro') ? { ok: false, status: 500 } : { ok: true, json: async () => ({ ok: 1 }) }; };
  assert.deepEqual(await getJSON('https://t/1', { fetchImpl }), { ok: 1 });
  await getJSON('https://t/1', { fetchImpl });
  assert.equal(calls, 1);
  await assert.rejects(getJSON('https://t/erro', { fetchImpl }), /HTTP 500/);
});

/* ---------------- Estilos ---------------- */

test('estilos: catálogo válido, ids únicos e busca sem acento', () => {
  assert.ok(GENRES.length >= 40);
  assert.equal(new Set(GENRES.map((g) => g.id)).size, GENRES.length);
  for (const g of GENRES) {
    assert.ok(SECTIONS.some((s) => s.id === g.section), g.id);
    if (g.section === 'anos80') assert.equal(g.audius, null, `${g.id} deve ser só de rádios`);
    else assert.ok(g.audius.genre || g.audius.search?.length, `${g.id} sem fonte de músicas`);
    assert.ok(g.radio.tags?.length, `${g.id} sem rádios`);
    assert.equal(g.colors.length, 2);
  }
  assert.equal(matchGenres('forro')[0].id, 'forro');
  assert.ok(matchGenres('SERTANEJO').some((g) => g.id === 'sertanejo'));
  assert.deepEqual(matchGenres(''), []);
  assert.equal(genreById('mpb').name, 'MPB');
  assert.equal(genreForAudius('Hip-Hop/Rap').id, 'hiphop');
  assert.equal(SECTIONS[0].id, 'anos80', 'anos 80 em destaque');
  assert.ok(GENRES.filter((g) => g.section === 'anos80').length >= 8);
  assert.ok(matchGenres('flashback').some((g) => g.id === 'flashback'));
  const br = GENRES.filter((g) => g.section === 'brasil');
  assert.equal(br.at(-1).id, 'sertanejo', 'sertanejo vai para o fim da lista');
});

test('rádios: filtro tira sertanejo, exige etiqueta e prioriza nome', async () => {
  const st = (id, tags, clicks, title = `Rádio ${id}`) => fromRadio({ stationuuid: id, name: title, url_resolved: 'https://s/x', tags, clickcount: clicks });
  const list = [st('a', 'sertanejo,hits', 999), st('b', '80s,pop', 10, 'Heart 80s'), st('c', '80s,rock', 50), st('d', 'pop,MPB', 70), st('e', '80s,pop', 60)];
  assert.deepEqual(filterStations(list, { exclude: ['sertanejo'] }).map((x) => x.rid), ['d', 'e', 'c', 'b']);
  assert.deepEqual(filterStations(list, { exclude: ['sertanejo', 'mpb'], must: ['pop'], prefer: '80' }).map((x) => x.rid), ['b', 'e']);
  assert.deepEqual(await genreTracks(genreById('anos80')), []); // só rádios: nenhuma busca no Audius
});

test('YouTube: catálogo de coletâneas válido e só uma de sertanejo', async () => {
  globalThis.window ??= globalThis; // yt.js só usa window ao tocar
  const { ytItem, ytForGenre, searchYt } = await import('../../public/musica/js/yt.js');
  const ids = new Set(GENRES.map((g) => g.id));
  let total = 0;
  for (const [genre, lists] of Object.entries(YT_LISTS)) {
    assert.ok(ids.has(genre), `estilo existe: ${genre}`);
    for (const e of lists) {
      total++;
      assert.match(e.list, /^[\w-]{10,64}$/);
      assert.match(e.thumb, /^https:\/\/i\.ytimg\.com\//);
      assert.ok(e.title && e.author);
    }
  }
  assert.ok(total >= 60);
  assert.equal(YT_LISTS.sertanejo.length, 1);
  assert.ok(YT_LISTS.anos80.length >= 3);
  const it = ytItem(YT_LISTS.anos80[0], 'Anos 80');
  assert.equal(it.kind, 'yt');
  assert.equal(it.id, `yt:${YT_LISTS.anos80[0].list}`);
  // a biblioteca guarda e devolve a coletânea
  const s = slim(it);
  assert.equal(s.kind, 'yt');
  assert.equal(s.list, it.list);
  assert.equal(slim({ ...it, list: 'x"><script>' }), null);
  assert.ok(ytForGenre(genreById('pop')).length >= 1);
  assert.deepEqual(ytForGenre(genreById('jazz')), []);
  assert.ok(searchYt('anos 80').length >= 3);
  assert.ok(searchYt('forró').length >= 1, 'busca sem acento');
  assert.deepEqual(searchYt('x'), []);
});

test('rádios: tira FLV, guarda endereço reserva e prefere porta padrão', () => {
  const base = { stationuuid: 'u1', name: 'R', url_resolved: 'https://a.test:8050/live', url: 'https://a.test/pls', lastcheckok: 1 };
  assert.equal(_fr({ ...base, codec: 'FLV' }), null);
  assert.equal(_fr(base).alt, 'https://a.test/pls');
  assert.equal(_fr({ ...base, url: 'https://a.test/x.m3u' }).alt, undefined);
  assert.equal(_fr({ ...base, url: base.url_resolved }).alt, undefined);
  assert.equal(isReliable('https://stream.zeno.fm/abc'), true);
  assert.equal(isReliable('https://x.test:443/a'), true);
  assert.equal(isReliable('https://x.test:8050/a'), false);
  const st = (id, src, clicks) => ({ id, title: id, src, clicks, tags: [] });
  const out = filterStations([st('porta', 'https://x:8050/', 900), st('cdn', 'https://cdn/', 10)], { reliableFirst: true });
  assert.deepEqual(out.map((x) => x.id), ['cdn', 'porta']);
  assert.deepEqual(filterStations([st('porta', 'https://x:8050/', 900), st('cdn', 'https://cdn/', 10)]).map((x) => x.id), ['porta', 'cdn']);
});
