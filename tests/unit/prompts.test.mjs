import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCinemaPrompt, DEFAULT_CINEMA, CAMERAS, LENSES, APERTURES } from '../../src/lib/cinema.js';
import { applyStyle, enhanceOffline, cleanLlmPrompt, randomPrompt, STYLES } from '../../src/lib/prompts.js';

test('modo cinema inclui câmera, lente, focal e abertura', () => {
  const p = buildCinemaPrompt('a samurai in the rain', { camera: '16mm', lens: 'anamorphic', focal: 85, aperture: 'f/1.4' });
  assert.match(p, /^a samurai in the rain, shot on a classic 16mm film camera/);
  assert.match(p, /classic anamorphic lens at 85mm \(classic portrait perspective\)/);
  assert.match(p, /aperture f\/1\.4, shallow depth of field, creamy bokeh/);
});

test('modo cinema funciona sem prompt base e com padrão', () => {
  const p = buildCinemaPrompt('', DEFAULT_CINEMA);
  assert.ok(p.startsWith('shot on a full-frame digital cinema camera'));
});

test('todas as miniaturas do modo cinema existem', async () => {
  const { existsSync } = await import('node:fs');
  for (const it of [...CAMERAS, ...LENSES, ...APERTURES]) {
    assert.ok(existsSync(new URL(`../../public/assets/cinema/${it.img}`, import.meta.url)), it.img);
  }
});

test('estilos são aplicados como sufixo', () => {
  assert.equal(applyStyle('a cat', 'none'), 'a cat');
  assert.match(applyStyle('a cat', 'anime'), /^a cat, anime style/);
  assert.equal(STYLES.every((s) => s.pt && s.en), true);
});

test('melhorador offline não duplica termos', () => {
  const once = enhanceOffline('a cat');
  assert.match(once, /highly detailed/);
  assert.equal(enhanceOffline(once), once);
  assert.equal(enhanceOffline(''), '');
});

test('limpeza da resposta do LLM', () => {
  assert.equal(cleanLlmPrompt('Prompt: "a red fox in snow, soft light"'), 'a red fox in snow, soft light');
  assert.equal(cleanLlmPrompt('<think>hmm</think>\nA castle at dawn'), 'A castle at dawn');
});

test('prompt aleatório é determinístico com rand fixo', () => {
  assert.equal(randomPrompt(() => 0), randomPrompt(() => 0));
});
