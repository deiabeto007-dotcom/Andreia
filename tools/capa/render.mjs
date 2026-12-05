/**
 * Gera a capa do Betão Music (PNG/JPG) a partir de capa.html.
 * Uso: node tools/capa/render.mjs   (requer Playwright + Chromium)
 */
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '../../public/musica/img');
const scratch = process.env.OUT_DIR || out;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(join(here, 'capa.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => [...document.images].every((i) => i.complete));
const cover = page.locator('#cover');
await cover.screenshot({ path: join(scratch, 'capa.jpg'), type: 'jpeg', quality: 88 });
console.log('capa →', join(scratch, 'capa.jpg'));
await browser.close();
