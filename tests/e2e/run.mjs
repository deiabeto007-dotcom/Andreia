/**
 * Testes ponta a ponta (Playwright) do build de produção, num viewport de
 * celular Galaxy. Serviços externos (Pollinations) são simulados — os testes
 * não dependem de internet.
 *
 * Uso: npm run build && npm run test:e2e   (SCREENSHOTS=dir para salvar telas)
 */
import { createRequire } from 'node:module';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const SHOTS = process.env.SCREENSHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** PNG sólido gerado na hora (imagem "gerada" pelo mock). */
function makePng(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1) + 1 + x * 3;
    raw[o] = (r + x) & 255; raw[o + 1] = (g + y) & 255; raw[o + 2] = b;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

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

const server = await preview({ preview: { port: 4179, strictPort: true, host: '127.0.0.1' }, logLevel: 'silent' });
const base = 'http://127.0.0.1:4179/';
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['Galaxy S24'], deviceScaleFactor: 1, colorScheme: 'dark' });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

let hordeSubmits = [];
const checks = new Map();
await context.route('https://aihorde.net/api/v2/**', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  assert.match(req.headers()['client-agent'] || '', /^faisca:/);
  if (req.method() === 'POST' && url.pathname.endsWith('/generate/async')) {
    const body = JSON.parse(req.postData() || '{}');
    assert.equal(req.headers().apikey, '0000000000');
    assert.equal(typeof body.params.seed, 'string');
    assert.equal(body.nsfw, false);
    hordeSubmits.push(body);
    await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ id: `req${hordeSubmits.length}`, kudos: 10 }) });
    return;
  }
  const id = url.pathname.split('/').pop();
  if (url.pathname.includes('/generate/check/')) {
    const n = (checks.get(id) || 0) + 1;
    checks.set(id, n);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(n === 1 ? { done: false, faulted: false, is_possible: true, queue_position: 3, wait_time: 4, processing: 0 } : { done: true, faulted: false, is_possible: true }) });
    return;
  }
  if (url.pathname.includes('/generate/status/')) {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ done: true, generations: [{ img: makePng(64, 64, [255, 120, 40]).toString('base64'), seed: '42', model: 'Deliberate', censored: false }] }) });
    return;
  }
  await route.fulfill({ status: 404, body: '{}' });
});
await context.route('https://oai.aihorde.net/v1/**', async (route) => {
  const url = route.request().url();
  if (url.endsWith('/models')) {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'koboldcpp/Test-8B' }] }) });
    return;
  }
  const body = JSON.parse(route.request().postData() || '{}');
  assert.ok(Array.isArray(body.messages));
  assert.equal(body.model, 'koboldcpp/Test-8B');
  const pieces = ['Olá! ', 'Aqui vai **negrito**', ' e uma lista:\n\n- item 1\n- item 2\n\n', '<img src=x onerror="window.__xss=1">'];
  const sse = pieces.map((p) => `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
  await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse });
});

const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); };

console.log('Faísca — testes E2E (viewport Galaxy S24)');

await step('Início carrega sem erros', async () => {
  await page.goto(base);
  await page.waitForSelector('.hero h1');
  assert.match(await page.textContent('.hero h1'), /faísca/i);
  await page.evaluate(() => { window.__semRecarregar = 1; });
  assert.equal(await page.locator('.bottom-nav .nav-item').count(), 5);
  await shot('01-inicio');
});

await step('CSP e manifesto presentes', async () => {
  const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
  assert.match(csp, /default-src 'self'/);
  const manifest = await (await page.request.get(`${base}manifest.webmanifest`)).json();
  assert.equal(manifest.short_name, 'Faísca');
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
});

await step('Estúdio de imagem gera, salva e mostra ações', async () => {
  await page.click('.bottom-nav a[href="#/imagem"]');
  await page.waitForSelector('.image-studio textarea');
  await page.fill('.image-studio textarea', 'um farol numa falésia durante uma tempestade');
  await page.click('.image-studio .chips .chip >> nth=1'); // estilo/atalho
  await page.fill('.image-studio textarea', 'um farol numa falésia durante uma tempestade');
  await shot('02-imagem');
  await page.click('.sticky-action .btn');
  await page.waitForSelector('.result-card .result-media img', { timeout: 20000 });
  assert.equal(hordeSubmits.length, 1);
  assert.equal(await page.evaluate(() => window.__semRecarregar), 1, 'a página não pode recarregar sozinha ao instalar o service worker');
  assert.ok(await page.locator('.result-actions .btn').count() >= 4);
  await page.waitForTimeout(300);
  await shot('03-resultado');
});

await step('Modo Cinema monta o prompt cinematográfico', async () => {
  await page.click('.segmented button:has-text("Cinema")');
  await page.waitForSelector('.pick-card');
  assert.ok(await page.locator('.pick-card').count() > 10);
  await page.click('.pick-card:has-text("Filme 16 mm")');
  await page.click('.sticky-action .btn');
  await page.waitForFunction(() => document.querySelectorAll('.result-card .result-media img').length >= 2, null, { timeout: 20000 });
  assert.match(hordeSubmits.at(-1).prompt, /16mm film camera/);
  await shot('04-cinema');
});

await step('Galeria lista as criações e abre o visualizador', async () => {
  await page.click('.bottom-nav a[href="#/galeria"]');
  await page.waitForSelector('.view:not([hidden]) .media-card img');
  assert.equal(await page.locator('.view:not([hidden]) .media-card').count(), 2);
  await shot('05-galeria');
  await page.click('.view:not([hidden]) .media-card >> nth=0');
  await page.waitForSelector('dialog.modal[open] .viewer-media img');
  await page.click('dialog.modal[open] .btn:has-text("Favoritar")');
  await page.click('dialog.modal[open] .modal-head .btn');
  await page.click('.view:not([hidden]) .chip:has-text("Favoritos")');
  await page.waitForFunction(() => document.querySelectorAll('.view:not([hidden]) .media-card').length === 1);
});

await step('Chat (AI Horde) faz streaming e bloqueia XSS', async () => {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('faisca.settings') || '{}');
    localStorage.setItem('faisca.settings', JSON.stringify({ ...s, chatEngine: 'horde' }));
  });
  await page.goto(`${base}#/chat`);
  await page.reload();
  await page.waitForSelector('.composer textarea');
  await shot('06-chat-vazio');
  await page.fill('.composer textarea', 'Olá, tudo bem?');
  await page.click('.composer .btn');
  await page.waitForSelector('.bubble.assistant .md strong');
  await page.waitForFunction(() => !document.querySelector('.bubble.assistant .thinking'));
  const html = await page.innerHTML('.bubble.assistant .md');
  assert.match(html, /<li>item 1<\/li>/);
  assert.ok(!html.includes('<img'), 'HTML do modelo não pode virar tag');
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  await shot('07-chat');
});

await step('Conversa fica salva no histórico', async () => {
  await page.reload();
  await page.waitForSelector('.chat-head');
  await page.click('.chat-head .btn >> nth=0');
  await page.waitForSelector('dialog.modal[open] .list-item');
  assert.match(await page.textContent('dialog.modal[open] .list-item'), /Olá, tudo bem/);
  await page.click('dialog.modal[open] .list-item');
  await page.waitForSelector('.bubble.user');
});

await step('Ferramentas: hub e editor rápido com imagem', async () => {
  await page.goto(`${base}#/ferramentas`);
  await page.waitForSelector('.tile');
  assert.equal(await page.locator('.tile').count(), 7);
  await shot('08-ferramentas');
  await page.click('.tile:has-text("Editor rápido")');
  await page.waitForSelector('.dropzone');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.dropzone')]);
  await chooser.setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: makePng(120, 80, [40, 160, 220]) });
  await page.waitForSelector('canvas.editor-canvas:not([hidden])');
  await page.click('.chip:has-text("P&B")');
  await page.click('.btn:has-text("Exportar imagem")');
  await page.waitForSelector('.btn:has-text("Usar em outra ferramenta")');
  await shot('09-editor');
});

await step('Ferramenta de IA exibe entrada compartilhada e nota de modelo local', async () => {
  await page.goto(`${base}#/ferramentas/remover-fundo`);
  await page.waitForSelector('.input-preview');
  assert.match(await page.textContent('.view:not([hidden])'), /Xenova\/modnet/);
  await shot('10-remover-fundo');
});

await step('Transcrição e leitura em voz alta renderizam', async () => {
  await page.goto(`${base}#/ferramentas/transcrever`);
  await page.waitForSelector('.btn:has-text("Gravar")');
  await page.goto(`${base}#/ferramentas/ler`);
  await page.waitForSelector('.view:not([hidden]) textarea');
});

await step('Ajustes: tema claro e validação de URL', async () => {
  await page.goto(`${base}#/ajustes`);
  await page.waitForSelector('.settings');
  await page.click('.segmented button:has-text("Claro")');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await page.fill('#s-openaiUrl', 'http://192.168.0.10:11434/v1');
  await page.press('#s-openaiUrl', 'Tab');
  await page.waitForSelector('.field-error:not([hidden])');
  assert.match(await page.textContent('.field-error:not([hidden])'), /HTTP só é permitido/);
  await shot('11-ajustes-claro');
  await page.goto(`${base}#/`);
  await page.waitForSelector('.hero');
  await shot('12-inicio-claro');
});

await step('Service worker instala e o app abre offline', async () => {
  await page.goto(base);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('.hero h1', { timeout: 10000 });
  await page.goto(`${base}#/galeria`);
  await page.waitForSelector('.view:not([hidden]) .media-card');
  await context.setOffline(false);
});

await step('Sem erros de console', async () => {
  const relevant = consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::ERR/.test(e));
  assert.deepEqual(relevant, []);
});

await browser.close();
await new Promise((r) => server.httpServer.close(r));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passaram`);
process.exit(failed.length ? 1 : 0);
