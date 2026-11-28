import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSseBuffer, extractDelta, readChatStream } from '../../src/lib/sse.js';

test('divide eventos SSE e guarda o resto parcial', () => {
  const { events, rest } = splitSseBuffer('data: {"a":1}\n\ndata: {"b":2}\n\ndata: {"c"');
  assert.deepEqual(events, ['{"a":1}', '{"b":2}']);
  assert.equal(rest, 'data: {"c"');
});

test('aceita CRLF', () => {
  assert.deepEqual(splitSseBuffer('data: x\r\n\r\n').events, ['x']);
});

test('extrai delta de formatos OpenAI e Ollama', () => {
  assert.equal(extractDelta({ choices: [{ delta: { content: 'oi' } }] }), 'oi');
  assert.equal(extractDelta({ choices: [{ message: { content: 'tudo' } }] }), 'tudo');
  assert.equal(extractDelta({ message: { content: 'ollama' } }), 'ollama');
});

function streamResponse(chunks, type = 'text/event-stream') {
  const enc = new TextEncoder();
  const body = new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } });
  return new Response(body, { headers: { 'content-type': type } });
}

test('lê stream com eventos quebrados entre pacotes', async () => {
  const tokens = [];
  const full = await readChatStream(streamResponse([
    'data: {"choices":[{"delta":{"content":"Ol"}}]}\n\nda',
    'ta: {"choices":[{"delta":{"content":"á!"}}]}\n\n',
    'data: [DONE]\n\n',
  ]), (t) => tokens.push(t));
  assert.equal(full, 'Olá!');
  assert.deepEqual(tokens, ['Ol', 'á!']);
});

test('lê NDJSON (Ollama nativo)', async () => {
  const full = await readChatStream(streamResponse(['{"message":{"content":"a"}}\n{"message":{"content":"b"}}'], 'application/x-ndjson'));
  assert.equal(full, 'ab');
});

test('aceita resposta JSON sem streaming', async () => {
  const res = new Response(JSON.stringify({ choices: [{ message: { content: 'pronto' } }] }), { headers: { 'content-type': 'application/json' } });
  assert.equal(await readChatStream(res), 'pronto');
});
