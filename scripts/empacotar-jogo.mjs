/**
 * Gera public/jogo/a-ultima-missao.html: o jogo inteiro num único arquivo HTML
 * (Three.js, código, estilos e ícone embutidos). Abre com dois cliques, sem servidor.
 * Uso: node scripts/empacotar-jogo.mjs
 */
import { build } from 'vite';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const raiz = resolve(import.meta.dirname, '..', 'public', 'jogo');
const saida = mkdtempSync(join(tmpdir(), 'jogo-'));

await build({
  configFile: false,
  logLevel: 'warn',
  resolve: { alias: { three: join(raiz, 'vendor', 'three.module.min.js') } },
  build: {
    outDir: saida,
    emptyOutDir: true,
    minify: true,
    lib: { entry: join(raiz, 'js', 'main.js'), formats: ['iife'], name: 'UltimaMissao', fileName: () => 'jogo.js' },
  },
});

const js = readFileSync(join(saida, 'jogo.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(raiz, 'jogo.css'), 'utf8');
const icone = `data:image/svg+xml;base64,${readFileSync(join(raiz, 'img', 'icone.svg')).toString('base64')}`;
let html = readFileSync(join(raiz, 'index.html'), 'utf8');
html = html
  .replace('<link rel="stylesheet" href="jogo.css" />', `<style>\n${css}\n</style>`)
  .replace(/<script type="importmap">[^<]*<\/script>\n?/, '')
  .replace('<script type="module" src="js/main.js"></script>', () => `<script>\n${js}\n</script>`)
  .replace('href="img/icone.svg"', `href="${icone}"`)
  .replace('content="img/promo.jpg"', 'content="https://deiabeto007-dotcom.github.io/Andreia/jogo/img/promo.jpg"')
  .replace('href="biblia.html"', 'href="https://deiabeto007-dotcom.github.io/Andreia/jogo/biblia.html" target="_blank" rel="noopener"');
writeFileSync(join(raiz, 'a-ultima-missao.html'), html);
console.log(`a-ultima-missao.html: ${(html.length / 1024).toFixed(0)} KB`);
