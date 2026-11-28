import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateEndpoint, joinUrl } from '../../src/lib/url.js';
import { dimsForRatio, ratioToCss, ASPECT_RATIOS } from '../../src/lib/image.js';
import { trimHistory, chatTitle } from '../../src/lib/chat-utils.js';
import { buildPollinationsUrl } from '../../src/providers/image.js';
import { stripThinking } from '../../src/providers/text.js';
import { mixToMono, formatDuration } from '../../src/lib/audio.js';

test('validação de endpoints', () => {
  assert.deepEqual(validateEndpoint('http://127.0.0.1:11434/v1/'), { ok: true, url: 'http://127.0.0.1:11434/v1' });
  assert.equal(validateEndpoint('http://localhost:7860').ok, true);
  assert.equal(validateEndpoint('https://meu.servidor.com/v1').ok, true);
  assert.equal(validateEndpoint('http://192.168.0.5:11434').reason, 'insecure');
  assert.equal(validateEndpoint('ftp://x.com').reason, 'protocol');
  assert.equal(validateEndpoint('https://user:pw@x.com').reason, 'credentials');
  assert.equal(validateEndpoint('não é url').reason, 'invalid');
  assert.equal(joinUrl('https://a.com/v1/', '/models'), 'https://a.com/v1/models');
});

test('dimensões por proporção são múltiplas de 64 e ~1 MP', () => {
  for (const r of ASPECT_RATIOS) {
    const { width, height } = dimsForRatio(r);
    assert.equal(width % 64, 0);
    assert.equal(height % 64, 0);
    assert.ok(width * height > 800_000 && width * height < 1_300_000, `${r}: ${width}x${height}`);
  }
  const wide = dimsForRatio('16:9');
  assert.ok(wide.width > wide.height);
  assert.equal(ratioToCss('9:16'), '9 / 16');
});

test('URL do Pollinations codifica o prompt e fixa parâmetros seguros', () => {
  const url = new URL(buildPollinationsUrl({ base: 'https://image.pollinations.ai', prompt: 'gato & cão / 100% ?', width: 1024, height: 768, seed: 5, model: 'flux' }));
  assert.equal(decodeURIComponent(url.pathname), '/prompt/gato & cão / 100% ?');
  assert.equal(url.searchParams.get('nologo'), 'true');
  assert.equal(url.searchParams.get('private'), 'true');
  assert.equal(url.searchParams.get('safe'), 'true');
  assert.equal(url.searchParams.get('seed'), '5');
  assert.equal(url.searchParams.get('enhance'), null);
  const long = buildPollinationsUrl({ base: 'https://x', prompt: 'a'.repeat(5000), width: 1, height: 1, seed: 1 });
  assert.ok(long.length < 2200);
});

test('histórico do chat respeita o orçamento e começa pelo usuário', () => {
  const msgs = [{ role: 'system', content: 'S' }];
  for (let i = 0; i < 20; i++) msgs.push({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(100) });
  const out = trimHistory(msgs, 450);
  assert.equal(out[0].role, 'system');
  assert.equal(out[1].role, 'user');
  assert.equal(out.at(-1), msgs.at(-1));
  assert.ok(out.length < msgs.length);
  assert.equal(chatTitle('  muito   espaço  '), 'muito espaço');
  assert.ok(chatTitle('a'.repeat(100)).endsWith('…'));
});

test('remove blocos de raciocínio <think>', () => {
  assert.deepEqual(stripThinking('<think>abc</think>Resposta'), { text: 'Resposta', thinking: false });
  assert.deepEqual(stripThinking('<think>ainda pensando'), { text: '', thinking: true });
});

test('áudio: mono e duração', () => {
  assert.deepEqual(Array.from(mixToMono([Float32Array.from([1, 0]), Float32Array.from([0, 1])])), [0.5, 0.5]);
  assert.equal(formatDuration(125), '2:05');
});

test('i18n: plural e variáveis', async () => {
  const { t, setLocale } = await import('../../src/core/i18n.js');
  setLocale('pt');
  assert.equal(t('image.done', { n: 1 }), 'Imagem pronta.');
  assert.equal(t('image.done', { n: 3 }), '3 imagens prontas.');
  setLocale('en');
  assert.equal(t('image.done', { n: 2 }), '2 images ready.');
  assert.equal(t('chave.inexistente'), 'chave.inexistente');
  setLocale('pt');
});
