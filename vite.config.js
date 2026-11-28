import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/**
 * Política de segurança de conteúdo (CSP) aplicada só no build de produção.
 * - Scripts: apenas do próprio app + jsDelivr (o ONNX Runtime baixa seus
 *   arquivos .wasm/.mjs de lá) + 'wasm-unsafe-eval' (necessário para WebAssembly).
 * - Conexões: HTTPS (modelos no Hugging Face, Pollinations) e servidores locais
 *   em localhost (Ollama, llama.cpp, Automatic1111 rodando no Termux).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** Gera o service worker com a lista de arquivos do build (precache offline). */
function faiscaPwa() {
  return {
    name: 'faisca-pwa',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
    generateBundle(_options, bundle) {
      // O ONNX Runtime carrega seus .wasm do jsDelivr (wasmPaths) — as cópias
      // locais (~55 MB) nunca seriam usadas, então não vão para o deploy.
      for (const name of Object.keys(bundle)) {
        if (name.endsWith('.wasm')) delete bundle[name];
      }
      const MAX = 3 * 1024 * 1024; // arquivos gigantes (wasm) não entram no precache
      const files = Object.values(bundle)
        .filter((f) => {
          const size = f.type === 'asset' ? (f.source?.length ?? 0) : (f.code?.length ?? 0);
          return size < MAX && !f.fileName.endsWith('.map');
        })
        .map((f) => f.fileName);
      const publicFiles = [
        'manifest.webmanifest', 'theme-init.js',
        'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
        'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
      ];
      const precache = ['./', ...publicFiles, ...files].map((f) => (f === './' ? f : `./${f}`));
      const version = createHash('sha256').update(precache.join('|') + pkg.version + Date.now()).digest('hex').slice(0, 12);
      const template = readFileSync(new URL('./src/sw-template.js', import.meta.url), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('self.__PRECACHE__', JSON.stringify(precache))
          .replace('__VERSION__', version),
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 7000,
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@huggingface/transformers', 'onnxruntime-web', '@mlc-ai/web-llm'],
  },
  plugins: [faiscaPwa()],
  server: { host: true },
  preview: { host: true },
});
