/** Verifica se pt e en têm as mesmas chaves e se toda chave usada no código existe. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import pt from '../src/core/locales/pt.js';
import en from '../src/core/locales/en.js';

const errors = [];
for (const k of Object.keys(pt)) if (!(k in en)) errors.push(`en sem a chave: ${k}`);
for (const k of Object.keys(en)) if (!(k in pt)) errors.push(`pt sem a chave: ${k}`);

const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p);
  }
})(new URL('../src', import.meta.url).pathname);

const used = new Set();
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
  for (const m of src.matchAll(/key: '([a-z]+\.[a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
  for (const m of src.matchAll(/badge: '([a-z]+\.[a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
}
for (const k of used) if (!(k in pt)) errors.push(`chave usada mas não definida: ${k}`);

// Chaves dinâmicas conhecidas
const dynamic = [
  ...['brightness', 'contrast', 'saturate', 'hue', 'sepia', 'grayscale'].map((k) => `editor.${k}`),
  ...['original', 'vivid', 'bw', 'sepia', 'cool', 'warm', 'dream'].map((k) => `editor.preset.${k}`),
  ...['pollinations', 'webgpu', 'a1111'].map((k) => `image.engineHelp.${k}`),
  ...['text', 'unet', 'vae'].map((k) => `image.step.${k}`),
  ...['assistant', 'writer', 'prompt', 'translator', 'teacher', 'coder'].map((k) => `preset.${k}`),
  ...['invalid', 'credentials', 'insecure', 'protocol'].map((k) => `settings.urlError.${k}`),
  ...['removeBg', 'upscale', 'caption', 'depth', 'editor', 'transcribe', 'tts'].flatMap((k) => [`tools.${k}`, `tools.${k}Text`]),
  ...['removeBg', 'upscale', 'caption', 'depth', 'transcribe'].map((k) => `tools.run.${k}`),
  ...['home', 'image', 'chat', 'tools', 'gallery', 'settings', 'shared', 'main'].map((k) => `nav.${k}`),
  ...['s1', 's2', 's3', 's4'].map((k) => `chat.${k}`),
];
for (const k of dynamic) if (!(k in pt)) errors.push(`chave dinâmica ausente: ${k}`);

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`i18n ok: ${Object.keys(pt).length} chaves, ${used.size} usadas diretamente, ${dynamic.length} dinâmicas.`);
