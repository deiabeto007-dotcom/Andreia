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
// cópia publicada (GitHub Pages): de onde o arquivo único baixa os modelos 3D quando aberto do disco
const PAGINAS = 'https://deiabeto007-dotcom.github.io/Andreia/jogo/';

await build({
  configFile: false,
  logLevel: 'warn',
  resolve: { alias: { three: join(raiz, 'vendor', 'three.module.min.js') } },
  build: {
    outDir: saida,
    emptyOutDir: true,
    minify: true,
    target: 'es2022', // carregamento dos modelos usa await no topo do módulo
    lib: { entry: join(raiz, 'js', 'main.js'), formats: ['es'], fileName: () => 'jogo.js' },
  },
});

const js = readFileSync(join(saida, 'jogo.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(raiz, 'jogo.css'), 'utf8');
const icone = `data:image/svg+xml;base64,${readFileSync(join(raiz, 'img', 'icone.svg')).toString('base64')}`;
let html = readFileSync(join(raiz, 'index.html'), 'utf8');
html = html
  .replace('<link rel="stylesheet" href="jogo.css" />', `<style>\n${css}\n</style>`)
  .replace(/<script type="importmap">[^<]*<\/script>\n?/, '')
  .replace('<script type="module" src="js/main.js"></script>', () => `<script>window.__ASSETS_BASE = window.__ASSETS_BASE || (location.protocol === 'file:' ? '${PAGINAS}assets/' : 'assets/');</script>\n<script type="module">\n${js}\n</script>`)
  .replace('href="img/icone.svg"', `href="${icone}"`)
  .replace('content="img/promo.jpg"', 'content="https://deiabeto007-dotcom.github.io/Andreia/jogo/img/promo.jpg"')
  .replace(/href="biblia\.html(#[\w-]+)?"/g, (_, h = '') => `href="${PAGINAS}biblia.html${h}" target="_blank" rel="noopener"`);
writeFileSync(join(raiz, 'a-ultima-missao.html'), html);
console.log(`a-ultima-missao.html: ${(html.length / 1024).toFixed(0)} KB`);
