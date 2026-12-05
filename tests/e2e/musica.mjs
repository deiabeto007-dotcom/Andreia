/**
 * Testes ponta a ponta do Betão Music (build de produção, viewport de celular).
 * Audius e Radio Browser são simulados e o áudio é um WAV gerado na hora —
 * os testes não dependem de internet.
 *
 * Uso: npm run build && npm run test:e2e:musica   (SCREENSHOTS=dir para salvar telas)
 */
import { createRequire } from 'node:module';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const SHOTS = process.env.SCREENSHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** WAV mono 8 kHz com um tom (seconds de duração). */
function makeWav(seconds, freq = 440) {
  const rate = 8000;
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 6000), 44 + i * 2);
  return buf;
}
const SHORT_WAV = makeWav(1.6);
const LONG_WAV = makeWav(30, 330);
// GIF 1×1 para capas
const GIF = Buffer.from('R0lGODlhAQABAIAAAP8ul////yH5BAEAAAEALAAAAAABAAEAAAICRAEAOw==', 'base64');

const track = (i, genre = 'Pop') => ({
  id: `T${i}`, title: `Música de Teste ${i}`, duration: 2, genre, play_count: 1000 * i, permalink: `/artista/musica-${i}`,
  user: { name: `Artista ${i}`, handle: `a${i}` }, artwork: { '480x480': `https://img.test/${i}.gif` },
  is_streamable: true, access: { stream: true },
});
const station = (i, tag = 'pop') => ({
  stationuuid: `st-${i}`, name: `Rádio ${tag} ${i}`, url_resolved: `https://radio.test/${i}`, favicon: '',
  tags: `${tag},hits`, state: 'São Paulo', countrycode: 'BR', clickcount: 100 - i, hls: 0, lastcheckok: 1,
});

const results = [];
async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.log(`  ✗ ${name}\n    ${String(err.message || err).split('\n').join('\n    ')}`);
  }
}

const server = await preview({ preview: { port: 4180, strictPort: true, host: '127.0.0.1' }, logLevel: 'silent' });
const base = 'http://127.0.0.1:4180/musica/';
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ ...devices['Galaxy S24'], deviceScaleFactor: 1, colorScheme: 'dark' });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

const apiCalls = [];
await context.route('https://api.audius.co/**', async (route) => {
  const url = new URL(route.request().url());
  apiCalls.push(url.pathname + url.search);
  assert.equal(url.searchParams.get('app_name'), 'BetaoMusic');
  if (url.pathname.endsWith('/stream')) {
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: SHORT_WAV, headers: { 'access-control-allow-origin': '*' } });
    return;
  }
  let data = [];
  if (url.pathname.endsWith('/tracks/trending')) {
    const g = url.searchParams.get('genre') || 'Pop';
    data = Array.from({ length: 8 }, (_, i) => track(i + 1, g));
    data.push({ ...track(99), is_stream_gated: true }); // deve ser ignorada
  } else if (url.pathname.endsWith('/tracks/search')) {
    const q = url.searchParams.get('query');
    data = [track(50, 'Latin'), track(51, 'Latin')].map((t) => ({ ...t, title: `${q} ${t.title}` }));
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }), headers: { 'access-control-allow-origin': '*' } });
});
await context.route(/https:\/\/\w+\.api\.radio-browser\.info\/.*/, async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.startsWith('/json/url/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}', headers: { 'access-control-allow-origin': '*' } });
  assert.equal(url.searchParams.get('is_https'), 'true');
  const tag = url.searchParams.get('tag') || url.searchParams.get('name') || 'top';
  const list = Array.from({ length: 6 }, (_, i) => station(i + 1, tag));
  list.push({ ...station(77, tag), url_resolved: 'http://inseguro/stream', url: 'http://inseguro' }); // ignorada
  list.push({ ...station(88, tag), name: 'Rádio Sertaneja Top', tags: 'sertanejo,hits', clickcount: 9999 }); // só nos estilos do Brasil
  list.push({ ...station(60, tag), url_resolved: 'https://radio.test/dead/60', url: 'https://radio.test/ok/60' }); // endereço reserva
  list.push({ ...station(61, tag), codec: 'FLV' }); // formato que o navegador não toca
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list), headers: { 'access-control-allow-origin': '*' } });
});
await context.route('https://radio.test/**', (route) => route.fulfill({ status: 200, contentType: 'audio/wav', body: LONG_WAV }));
await context.route('https://radio.test/dead/**', (route) => route.fulfill({ status: 404, body: '' }));
await context.route('https://radio.test/hang/**', () => { /* nunca responde */ });
// Player do YouTube de mentira (mesma interface da IFrame Player API)
const FAKE_YT = `
window.YT = { Player: class {
  constructor(id, o) { this.o = o; this.list = o.playerVars.list; this.i = o.playerVars.index || 0; this.t = 0; window.__ytFake = this;
    setTimeout(() => o.events.onReady({ target: this }), 30); }
  s(c) { this.o.events.onStateChange({ data: c }); }
  go() { this.s(3); setTimeout(() => this.s(1), 40); }
  getPlaylist() { return ['a', 'b', 'c']; } getPlaylistIndex() { return this.i; }
  getVideoData() { return { title: 'Clipe ' + (this.i + 1) + ' de ' + this.list }; }
  getCurrentTime() { return this.t; } getDuration() { return 200; } seekTo(t) { this.t = t; }
  playVideo() { this.go(); } pauseVideo() { this.s(2); } stopVideo() { this.s(-1); }
  nextVideo() { if (this.i < 2) { this.i++; this.go(); } else this.s(0); }
  previousVideo() { if (this.i > 0) { this.i--; this.go(); } }
  loadPlaylist({ list, index }) { this.list = list; this.i = index || 0; this.go(); }
} };
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();`;
await context.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
await context.route('https://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/gif', body: GIF }));
await context.route('https://img.test/**', (route) => route.fulfill({ status: 200, contentType: 'image/gif', body: GIF }));

const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/musica-${name}.png` }); };
const status = () => page.evaluate(() => window.__betao.player.status);
const current = () => page.evaluate(() => window.__betao.player.current?.id ?? null);

console.log('Betão Music — testes ponta a ponta');

await step('início carrega capa, artistas famosos, rádios e estilos', async () => {
  await page.goto(base);
  await page.waitForSelector('.hero-cover');
  assert.ok(await page.locator('.hero-cover').evaluate((img) => img.complete && img.naturalWidth === 1080));
  await page.waitForSelector('.carousel .card[data-id="au:T1"]');
  await page.waitForSelector('.carousel .card[data-id="rb:st-1"]');
  assert.equal(await page.locator('[data-id="au:T99"]').count(), 0, 'faixa bloqueada não aparece');
  assert.equal(await page.locator('[data-id="rb:st-77"]').count(), 0, 'rádio HTTP não aparece');
  assert.equal(await page.locator('[data-id="rb:st-61"]').count(), 0, 'rádio FLV não aparece');
  assert.ok(await page.locator('.genre').count() >= 50);
  assert.equal(await page.locator('.section-title').first().textContent(), 'Artistas famosos');
  assert.ok(await page.locator('.section').first().locator('.card[data-id^="yt:"]').count() >= 10);
  assert.ok(await page.locator('.card[data-id="yt:PLCD0445C57F2B7F41"]').count() >= 1, 'coletânea dos anos 80');
  assert.equal(await page.locator('.section .card[data-id="rb:st-88"]').count(), 0, 'sem rádio sertaneja na tela inicial');
  assert.equal(await page.locator('.genres').first().locator('.genre').first().getAttribute('href'), '#/estilo/anos80');
  await shot('inicio');
});

await step('artistas famosos tocam pelo YouTube (vídeo, próxima, tela cheia)', async () => {
  await page.locator('.section').first().locator('.card').first().click();
  await page.waitForFunction(() => window.__betao.player.isYt && window.__betao.player.status === 'playing', null, { timeout: 10000 });
  await page.waitForSelector('#yt-box:not([hidden])');
  await page.waitForSelector('.mini .mini-title:text-matches("^Clipe 1 de ")');
  await page.click('.mini [aria-label="Próxima"]');
  await page.waitForSelector('.mini .mini-title:text-matches("^Clipe 2 de ")');
  assert.equal(await page.evaluate(() => window.__ytFake.i), 1, 'pula para o próximo vídeo da coletânea');
  await page.click('.mini-main');
  await page.waitForSelector('.np.open #yt-slot');
  await page.waitForSelector('#yt-box.in-np');
  await page.waitForTimeout(400); // fim da animação
  const [slot, box] = await page.evaluate(() => ['yt-slot', 'yt-box'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)]; }));
  assert.deepEqual(box, slot, 'vídeo fica no lugar da capa');
  await page.click('.play-main[aria-label="Pausar"]');
  await page.waitForFunction(() => window.__betao.player.status === 'paused');
  await shot('youtube');
  await page.click('.np-head [aria-label="Fechar"]');
  await page.waitForSelector('#yt-box:not(.in-np)');
});

await step('estilo: lista músicas e toca com mini player', async () => {
  await page.click('a.genre[href="#/estilo/pop"]');
  await page.waitForSelector('.genre-title:text("Pop")');
  await page.waitForSelector('.tab.on:text("Artistas famosos")');
  await page.waitForSelector('.list .row[data-id^="yt:"]');
  await page.click('.tab:text("Independentes")');
  await page.waitForSelector('.list .row[data-id="au:T1"]');
  await page.click('.list .row[data-id="au:T1"]');
  await page.waitForFunction(() => window.__betao.player.status === 'playing', null, { timeout: 10000 });
  assert.equal(await current(), 'au:T1');
  await page.waitForSelector('.mini .mini-title:text("Música de Teste 1")');
  await page.waitForSelector('.row.is-current.is-playing[data-id="au:T1"]');
  await page.waitForSelector('#yt-box', { state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__ytFake.o && window.__betao.yt.state), 'idle', 'YouTube parou');
  await shot('estilo');
});

await step('avança sozinho para a próxima música no fim da faixa', async () => {
  await page.waitForFunction(() => window.__betao.player.current?.id === 'au:T2', null, { timeout: 10000 });
  await page.waitForFunction(() => window.__betao.player.status === 'playing', null, { timeout: 10000 });
});

await step('tela "Tocando agora": pausar, aleatório, repetir, próxima', async () => {
  await page.click('.mini-main');
  await page.waitForSelector('.np.open .np-title');
  await page.click('.play-main[aria-label="Pausar"]');
  await page.waitForFunction(() => window.__betao.player.status === 'paused');
  await page.click('.np-controls [aria-label="Aleatório"]');
  assert.equal(await page.evaluate(() => window.__betao.player.queue.shuffle), true);
  await page.click('.np-controls [aria-label^="Repetir"]');
  assert.equal(await page.evaluate(() => window.__betao.player.queue.repeat), 'all');
  const before = await current();
  await page.click('.np-controls [aria-label="Próxima"]');
  await page.waitForFunction((b) => window.__betao.player.current?.id !== b, before);
  await shot('tocando');
  await page.click('.np-head [aria-label="Fechar"]');
  await page.waitForSelector('.np', { state: 'hidden' });
});

await step('timer para dormir e fila', async () => {
  await page.click('.mini-main');
  await page.waitForSelector('.np.open');
  await page.click('.pill:has-text("Timer")');
  await page.click('.sheet-action:has-text("30 minutos")');
  await page.waitForSelector('.pill.active:has-text("Dormir: 30 min")');
  await page.click('.pill:has-text("Fila")');
  await page.waitForSelector('.sheet .queue-label:has-text("A seguir")');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sheet-wrap', { state: 'detached' });
  await page.evaluate(() => window.__betao.player.clearSleep());
  await page.goBack(); // botão voltar do Android fecha o player
  await page.waitForSelector('.np', { state: 'hidden' });
});

await step('anos 80: artistas famosos e rádios, sem sertanejo', async () => {
  await page.goto(`${base}#/estilo/anos80`);
  await page.waitForSelector('.genre-title:text("Sucessos dos Anos 80")');
  await page.waitForSelector('.list .row[data-id="yt:PLCD0445C57F2B7F41"]');
  assert.deepEqual(await page.locator('.tab').allTextContents(), ['Artistas famosos', 'Rádios ao vivo']);
  await page.click('.tab:text("Rádios ao vivo")');
  await page.waitForSelector('.list .row[data-id="rb:st-1"]');
  assert.equal(await page.locator('.row[data-id="rb:st-88"]').count(), 0);
  assert.ok(!apiCalls.some((u) => /search\?query=80s/.test(u)), 'não busca no Audius');
  await shot('anos80');
  await page.goto(`${base}#/estilo/sertanejo`);
  assert.equal(await page.locator('.list .row[data-id^="yt:"]').count(), 1, 'só uma coletânea sertaneja');
  await page.click('.tab:text("Rádios ao vivo")');
  await page.waitForSelector('.list .row[data-id="rb:st-88"]'); // no estilo Sertanejo ela continua
  await page.goto(`${base}#/estilo/pop`);
  await page.click('.tab:text("Independentes")');
  await page.waitForSelector('.list .row[data-id="au:T3"]');
});

await step('curtir música e criar playlist', async () => {
  const id = await current();
  await page.click(`.mini .fav`);
  await page.waitForSelector('.mini .fav.on');
  await page.click(`.list .row[data-id="au:T3"] [aria-label="Mais opções"]`);
  await page.click('.sheet-action:has-text("Adicionar a uma playlist")');
  await page.click('.sheet-action:has-text("Nova playlist")');
  await page.fill('.sheet input.input', 'Churrasco do Betão');
  await page.click('.sheet .btn.primary');
  await page.waitForSelector('#toast.show:has-text("Churrasco do Betão")');
  await page.click('#nav a[data-tab="biblioteca"]');
  await page.waitForSelector('.lib-tile:has-text("1 música")');
  await page.waitForSelector('.row:has-text("Churrasco do Betão")');
  await shot('biblioteca');
  await page.click('.lib-tile[href="#/curtidas"]');
  await page.waitForSelector(`.list .row[data-id="${id}"]`);
});

await step('busca encontra estilo, artistas famosos, músicas e rádios', async () => {
  await page.click('#nav a[data-tab="buscar"]');
  await page.fill('.search-input', 'forro');
  await page.waitForSelector('.genre[href="#/estilo/forro"]');
  await page.waitForSelector('.section:has(.section-title:text("Artistas famosos")) .row[data-id^="yt:"]');
  assert.match(await page.locator('a.yt-search').getAttribute('href'), /^https:\/\/www\.youtube\.com\/results\?search_query=forro$/);
  await page.waitForSelector('.row-title:text("forro Música de Teste 50")');
  await page.waitForSelector('.row[data-id="rb:st-1"]');
  assert.match(page.url(), /#\/buscar\/forro$/);
  await shot('busca');
});

await step('rádio ao vivo toca e salva nas favoritas', async () => {
  await page.click('.row[data-id="rb:st-1"]');
  await page.waitForFunction(() => window.__betao.player.status === 'playing' && window.__betao.player.current?.kind === 'radio', null, { timeout: 10000 });
  await page.waitForSelector('.mini .live-dot');
  await page.click('.mini .fav');
  await page.goto(`${base}#/radios`);
  await page.waitForSelector('.row[data-id="rb:st-1"]');
});

await step('rádio fora do ar: usa o endereço reserva', async () => {
  await page.goto(`${base}#/buscar/forro`);
  await page.click('.row[data-id="rb:st-60"]');
  await page.waitForFunction(() => window.__betao.player.status === 'playing' && window.__betao.player.current?.id === 'rb:st-60', null, { timeout: 10000 });
  assert.match(await page.evaluate(() => document.getElementById('audio').src), /\/ok\/60$/);
});

await step('rádio que não responde em 15 s pula para a próxima', async () => {
  await page.evaluate(() => window.__betao.player.playList([
    { kind: 'radio', id: 'rb:trava', title: 'Rádio Travada', artist: '', src: 'https://radio.test/hang/1', live: true },
    { kind: 'radio', id: 'rb:st-1', title: 'Rádio boa', artist: '', src: 'https://radio.test/1', live: true },
  ], 0));
  await page.waitForFunction(() => window.__betao.player.current?.id === 'rb:st-1' && window.__betao.player.status === 'playing', null, { timeout: 25000 });
  await page.evaluate(() => window.__betao.player.playItem({ kind: 'radio', id: 'rb:st-1', title: 'Rádio pop 1', artist: '', src: 'https://radio.test/1', live: true }));
});

await step('ao reabrir, a fila e a biblioteca continuam lá', async () => {
  await page.reload();
  await page.waitForSelector('.mini .mini-title');
  assert.equal(await current(), 'rb:st-1');
  assert.equal(await status(), 'paused');
  await page.waitForSelector('.row[data-id="rb:st-1"]');
});

await step('falha de rede mostra erro amigável com "tentar de novo"', async () => {
  await context.route('https://api.audius.co/**', (route) => route.abort());
  await page.evaluate(() => { location.hash = '#/estilo/jazz'; });
  await page.click('.tab:has-text("Independentes")');
  await page.waitForSelector('.error button:has-text("Tentar de novo")', { timeout: 15000 });
});

await step('sem erros no console', async () => {
  const relevant = consoleErrors.filter((e) => !/ERR_FAILED|ERR_INTERNET|net::|Failed to load resource/.test(e));
  assert.deepEqual(relevant, []);
});

await browser.close();
await new Promise((r) => server.httpServer.close(r));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} ok`);
process.exit(failed.length ? 1 : 0);
