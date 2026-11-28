import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareClipIds, randnLatents, scaleModelInput, eulerSingleStep, latentToRgba, mulberry32, BOS, EOS, PAD, MAX_LEN } from '../../src/lib/sd-math.js';
import { toHalf, fromHalf, float32ToFloat16Array, float16ToFloat32Array } from '../../src/lib/float16.js';

test('tokens CLIP com BOS/EOS, truncamento e padding', () => {
  const ids = prepareClipIds([BOS, 10, 20, EOS]);
  assert.equal(ids.length, MAX_LEN);
  assert.deepEqual(ids.slice(0, 4), [BOS, 10, 20, EOS]);
  assert.equal(ids.at(-1), PAD);
  const long = prepareClipIds(Array.from({ length: 200 }, (_, i) => i + 1));
  assert.equal(long.length, MAX_LEN);
  assert.equal(long.at(-1), EOS);
});

test('ruído é determinístico pela seed e tem distribuição normal', () => {
  const a = randnLatents([1, 4, 64, 64], 1, 42);
  const b = randnLatents([1, 4, 64, 64], 1, 42);
  assert.deepEqual(a, b);
  const mean = a.reduce((s, x) => s + x, 0) / a.length;
  const variance = a.reduce((s, x) => s + (x - mean) ** 2, 0) / a.length;
  assert.ok(Math.abs(mean) < 0.05, `média ${mean}`);
  assert.ok(Math.abs(variance - 1) < 0.08, `variância ${variance}`);
  assert.notDeepEqual(randnLatents([8], 1, 1), randnLatents([8], 1, 2));
});

test('escala e passo de Euler', () => {
  const lat = Float32Array.from([2, -2]);
  const scaled = scaleModelInput(lat, Math.sqrt(3));
  assert.ok(Math.abs(scaled[0] - 1) < 1e-6);
  assert.deepEqual(Array.from(eulerSingleStep(Float32Array.from([1, 1]), lat, 2)), [0, -4]);
});

test('saída do VAE vira RGBA', () => {
  const plane = 4;
  const sample = new Float32Array(3 * plane).fill(-1);
  sample.fill(1, 0, plane); // canal R = 1
  const rgba = latentToRgba(sample, 2, 2);
  assert.deepEqual(Array.from(rgba.slice(0, 4)), [255, 0, 0, 255]);
});

test('mulberry32 gera valores em [0,1)', () => {
  const r = mulberry32(7);
  for (let i = 0; i < 1000; i++) { const v = r(); assert.ok(v >= 0 && v < 1); }
});

test('float16 ida e volta', () => {
  for (const v of [0, 1, -1, 0.5, 3.14159, 65504, -0.0001, 14.6146]) {
    const back = fromHalf(toHalf(v));
    assert.ok(Math.abs(back - v) <= Math.max(1e-3, Math.abs(v) * 1e-3), `${v} -> ${back}`);
  }
  assert.equal(fromHalf(toHalf(1e6)), Infinity);
  assert.ok(Number.isNaN(fromHalf(toHalf(NaN))));
  const arr = Float32Array.from([0.25, -2, 100]);
  assert.deepEqual(Array.from(float16ToFloat32Array(float32ToFloat16Array(arr))), [0.25, -2, 100]);
});
