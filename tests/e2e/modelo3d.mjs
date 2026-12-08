/**
 * Testes ponta a ponta do Faísca 3D (build de produção, viewport de celular).
 * A internet é simulada: o CDN da IA de profundidade e o Hugging Face ficam
 * "fora do ar" (testa os caminhos de reserva) e a AI Horde responde na hora.
 *
 * Uso: npm run build && npm run test:e2e:3d   (SCREENSHOTS=dir para salvar telas)
 */
import { createRequire } from 'node:module';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { checkClosed } from '../../public/3d/js/mesh.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const SHOTS = process.env.SCREENSHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PHOTO = readFileSync(new URL('../../public/3d/icons/icon-512.png', import.meta.url));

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

/** Lê um STL binário e devolve os triângulos (Float32Array de 9 em 9). */
function parseStl(buf) {
  const count = buf.readUInt32LE(80);
  assert.equal(buf.length, 84 + count * 50, 'tamanho do STL não confere');
  const tris = new Float32Array(count * 9);
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 9; k++) tris[t * 9 + k] = buf.readFloatLE(84 + t * 50 + 12 + k * 4);
  }
  return tris;
}

async function download(page, click) {
  const [dl] = await Promise.all([page.waitForEvent('download'), click()]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), buf: readFileSync(path) };
}

const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/3d-${name}.png` }); };

const server = await preview({ preview: { port: 4181, strictPort: true, host: '127.0.0.1' }, logLevel: 'silent' });
const base = 'http://127.0.0.1:4181/3d/';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ ...devices['Galaxy S24'], deviceScaleFactor: 1, colorScheme: 'dark', acceptDownloads: true });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

// Sem internet para o CDN e o Hugging Face.
await context.route('https://cdn.jsdelivr.net/**', (r) => r.abort('internetdisconnected'));
await context.route(/huggingface\.co|hf\.space/, (r) => r.abort('internetdisconnected'));
// AI Horde simulada.
const hordeCalls = [];
await context.route('https://aihorde.net/**', async (route) => {
  const url = new URL(route.request().url());
  hordeCalls.push(`${route.request().method()} ${url.pathname}`);
  const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });
  if (url.pathname.endsWith('/generate/async')) {
    const body = JSON.parse(route.request().postData());
    assert.match(body.prompt, /white background/);
    return json({ id: 'job-1' });
  }
  if (url.pathname.includes('/generate/check/')) return json({ done: true, queue_position: 0, wait_time: 0 });
  if (url.pathname.includes('/generate/status/')) return json({ generations: [{ img: PHOTO.toString('base64'), censored: false }] });
  return route.fulfill({ status: 404, body: '{}' });
});

console.log('Faísca 3D — E2E');

await step('início abre com as opções', async () => {
  await page.goto(base);
  await page.getByRole('heading', { name: 'Faísca 3D' }).waitFor();
  for (const t of ['Foto → Relevo 3D', 'Foto → Modelo 3D com IA', 'Texto → Modelo 3D com IA', 'Letras 3D e chaveiros', 'Litofania', 'Abrir arquivo 3D']) {
    await page.getByText(t, { exact: true }).waitFor();
  }
  await shot(page, 'inicio');
});

await step('letras 3D: chaveiro aparece, salva e exporta STL', async () => {
  await page.getByText('Letras 3D e chaveiros', { exact: true }).click();
  await page.locator('.viewer canvas').waitFor();
  await page.getByRole('button', { name: /Salvar na galeria/ }).waitFor();
  await page.locator('textarea').fill('Andréia ♥');
  await page.waitForFunction(() => document.querySelector('.topbar-title')?.textContent === 'Letras 3D' && window.__faisca3d.state.current?.title === 'Andréia ♥');
  await page.waitForTimeout(400);
  await shot(page, 'letras');
  const { name, buf } = await download(page, () => page.getByRole('button', { name: /STL/ }).click());
  assert.equal(name, 'andreia.stl');
  const tris = parseStl(buf);
  assert.ok(tris.length / 9 > 500, 'poucos triângulos');
  let minZ = Infinity;
  for (let i = 2; i < tris.length; i += 3) minZ = Math.min(minZ, tris[i]);
  assert.ok(Math.abs(minZ) < 1e-3, `STL deveria apoiar em z=0 (minZ=${minZ})`);
  await page.getByRole('button', { name: /Salvar na galeria/ }).click();
  await page.getByRole('button', { name: /Salvo na galeria/ }).waitFor();
});

await step('relevo: sem internet usa o brilho da foto e gera sólido fechado', async () => {
  await page.goto(`${base}#/relevo`);
  await page.locator('.viewer canvas').waitFor();
  await page.locator('input[type=file]:not([capture])').setInputFiles({ name: 'foto-teste.png', mimeType: 'image/png', buffer: PHOTO });
  await page.locator('.status.warn').waitFor({ timeout: 30000 });
  assert.match(await page.locator('.status.warn').textContent(), /brilho da foto/);
  await page.getByRole('button', { name: /Salvar na galeria/ }).waitFor();
  assert.match(await page.locator('.dims').textContent(), /100 × 100 × /);
  await page.waitForTimeout(300);
  await shot(page, 'relevo');
  const { name, buf } = await download(page, () => page.getByRole('button', { name: /STL/ }).click());
  assert.equal(name, 'foto-teste.stl');
  const res = checkClosed(parseStl(buf));
  assert.equal(res.openEdges, 0, 'o STL do relevo deveria ser fechado (estanque)');
  assert.ok(res.volume > 100 * 100 * 2 * 0.98, `volume baixo: ${res.volume}`);
  const glb = await download(page, () => page.getByRole('button', { name: /GLB/ }).first().click());
  assert.equal(glb.buf.toString('latin1', 0, 4), 'glTF');
  await page.getByRole('button', { name: /Salvar na galeria/ }).click();
  await page.getByRole('button', { name: /Salvo na galeria/ }).waitFor();
});

await step('litofania: STL fechado com moldura', async () => {
  await page.goto(`${base}#/litofania`);
  await page.getByRole('button', { name: /Salvar na galeria/ }).waitFor(); // reaproveita a foto já escolhida
  await page.waitForTimeout(300);
  await shot(page, 'litofania');
  const { buf } = await download(page, () => page.getByRole('button', { name: /STL/ }).click());
  const tris = parseStl(buf);
  const res = checkClosed(tris);
  assert.equal(res.openEdges, 0);
  let maxZ = 0;
  for (let i = 2; i < tris.length; i += 3) maxZ = Math.max(maxZ, tris[i]);
  assert.ok(Math.abs(maxZ - 3.2) < 0.01, `espessura máxima ${maxZ}`);
});

await step('texto → imagem (AI Horde) → relevo', async () => {
  await page.goto(`${base}#/texto-ia`);
  await page.locator('textarea').fill('um robô de brinquedo');
  await page.getByRole('button', { name: 'Criar imagem' }).click();
  await page.locator('.gen-preview img').waitFor({ timeout: 20000 });
  assert.ok(hordeCalls.some((c) => c.startsWith('POST') && c.endsWith('/generate/async')));
  await shot(page, 'texto-ia');
  await page.getByRole('button', { name: /Virar relevo/ }).click();
  await page.waitForURL(/#\/relevo/);
  await page.getByRole('button', { name: /Salvar na galeria/ }).waitFor({ timeout: 30000 });
});

await step('IA na nuvem sem conexão mostra erro claro e alternativa', async () => {
  await page.goto(`${base}#/ia`);
  await page.locator('.engine', { hasText: 'TRELLIS' }).waitFor();
  await page.getByRole('button', { name: 'Gerar modelo 3D' }).click();
  await page.locator('.status.error').waitFor({ timeout: 20000 });
  const msg = await page.locator('.status.error').textContent();
  assert.match(msg, /conex|Space|Hugging/i, msg);
  await page.getByRole('link', { name: /relevo no aparelho/ }).waitFor();
  await shot(page, 'ia');
});

await step('abrir arquivo STL vira item da galeria', async () => {
  await page.goto(base);
  // Gera um STL pequeno (placa) pelo próprio módulo de geometria.
  const { buildSolid, solidTriangles, stlBinary } = await import('../../public/3d/js/mesh.js');
  const buf = Buffer.from(stlBinary(solidTriangles(buildSolid(new Float32Array(16), 4, 4, { width: 30, base: 2 }))));
  await page.locator('input[type=file]').setInputFiles({ name: 'placa.stl', mimeType: 'model/stl', buffer: buf });
  await page.waitForURL(/#\/modelo\//);
  await page.getByRole('heading', { name: 'placa' }).waitFor();
  await page.locator('.dims').filter({ hasText: '30 × 30 × 2 mm' }).waitFor();
});

await step('modelo de IA sem cores é pintado com a foto e dá para girar e salvar', async () => {
  const id = await page.evaluate(async () => {
    const v = await import('./js/viewer.js');
    const { THREE } = v;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.MeshStandardMaterial({ color: 0x888888 })));
    const glb = await v.exportGLB(g, {});
    const photo = await (await fetch('./icons/icon-512.png')).blob();
    const item = await window.__faisca3d.gallery.add({ title: 'Cabeça teste', kind: 'ia', glb, thumb: null, meta: { upAxis: 'y', kind: 'ia', colored: false }, photo });
    return item.id;
  });
  await page.goto(`${base}#/modelo/${id}`);
  await page.getByRole('heading', { name: 'Cores da foto' }).waitFor();
  await page.getByText(/projetada de frente/).waitFor();
  await page.getByRole('button', { name: 'Girar a foto' }).click();
  await page.waitForTimeout(300);
  await shot(page, 'pintar');
  await page.getByRole('button', { name: 'Salvar cores' }).click();
  await page.getByText('Cores salvas na galeria').waitFor();
  const saved = await page.evaluate(async (itemId) => {
    const v = await import('./js/viewer.js');
    const it = await window.__faisca3d.gallery.get(itemId);
    const obj = await v.loadModel(it.glb, 'glb', it.meta);
    return { meta: it.meta, colored: v.hasColors(obj), thumb: !!it.thumb };
  }, id);
  assert.equal(saved.meta.colored, 'foto');
  assert.deepEqual(saved.meta.paint, { front: '+x', mirror: false });
  assert.ok(saved.colored, 'o GLB salvo deveria ter cores por vértice');
  assert.ok(saved.thumb);
});

await step('galeria lista, abre, renomeia e exclui', async () => {
  await page.goto(`${base}#/galeria`);
  await page.locator('.tile').first().waitFor();
  const n = await page.locator('.tile').count();
  assert.ok(n >= 3, `esperava 3+ modelos, achou ${n}`);
  await page.waitForTimeout(300);
  await shot(page, 'galeria');
  await page.locator('.tile', { hasText: 'Andréia' }).click();
  await page.waitForURL(/#\/modelo\//);
  await page.locator('.dims').filter({ hasText: 'mm' }).waitFor();
  await page.waitForTimeout(300);
  await shot(page, 'modelo');
  const obj = await download(page, () => page.getByRole('button', { name: /OBJ/ }).click());
  assert.match(obj.buf.toString('utf8', 0, 200), /^(#|o |v )/m);
  page.once('dialog', (d) => d.accept('Chaveiro da Andréia'));
  await page.getByRole('button', { name: 'Renomear' }).click();
  await page.getByRole('heading', { name: 'Chaveiro da Andréia' }).waitFor();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Excluir' }).click();
  await page.waitForURL(/#\/galeria$/);
  await page.locator('.tile').first().waitFor();
  assert.equal(await page.locator('.tile').count(), n - 1);
});

await step('ajustes salvam e mostram o uso', async () => {
  await page.goto(`${base}#/ajustes`);
  await page.getByText(/modelos? · /).waitFor();
  await page.locator('input[type=password]').first().fill('hf_teste');
  await page.locator('input[type=password]').first().dispatchEvent('change');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('faisca3d:settings')).hfToken);
  assert.equal(saved, 'hf_teste');
  await shot(page, 'ajustes');
});

await step('sem erros no console (fora as falhas de rede simuladas)', async () => {
  const real = consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::|Failed to fetch|NetworkError|depth|dynamically imported module/i.test(e));
  assert.deepEqual(real, []);
});

await browser.close();
await new Promise((r) => server.httpServer.close(r));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passaram`);
process.exit(failed.length ? 1 : 0);
