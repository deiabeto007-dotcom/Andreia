import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  luminance, blur, normalize, reliefHeights, lithophaneHeights, boundaryRing,
  buildSolid, solidTriangles, checkClosed, stlBinary, gridSize, safeFileName,
} from '../../public/3d/js/mesh.js';
import { findModelFile, fillParams, describeCloudError, CLOUD_ENGINES, prompt3D } from '../../public/3d/js/cloud-utils.js';

/** Campo de teste: uma "bolha" no meio. */
function bump(w, h) {
  const f = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - w / 2) / w, dy = (y - h / 2) / h;
    f[y * w + x] = Math.max(0, 1 - Math.hypot(dx, dy) * 3);
  }
  return f;
}

test('luminância: branco = 1, preto = 0, transparente = fundo', () => {
  const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 0]);
  const l = luminance(rgba, 3, 1);
  assert.ok(Math.abs(l[0] - 1) < 1e-6);
  assert.equal(l[1], 0);
  assert.equal(l[2], 0);
});

test('blur e normalize mantêm a faixa 0..1', () => {
  const f = normalize(blur(bump(9, 7), 9, 7, 2));
  assert.equal(Math.min(...f), 0);
  assert.equal(Math.max(...f), 1);
  assert.deepEqual([...normalize(new Float32Array([5, 5, 5]))], [0, 0, 0]);
});

test('relevo: altura máxima, inverter e recorte do fundo', () => {
  const f = new Float32Array([0, 0.25, 0.5, 1]);
  const h = reliefHeights(f, 4, 1, { height: 10, smooth: 0 });
  assert.deepEqual([...h].map((v) => +v.toFixed(3)), [0, 2.5, 5, 10]);
  const inv = reliefHeights(f, 4, 1, { height: 10, smooth: 0, invert: true });
  assert.equal(inv[0], 10);
  assert.equal(inv[3], 0);
  const cut = reliefHeights(f, 4, 1, { height: 10, smooth: 0, cutoff: 0.5 });
  assert.deepEqual([...cut].map((v) => +v.toFixed(3)), [0, 0, 0, 10]);
});

test('litofania: escuro = grosso, claro = fino, moldura na espessura máxima', () => {
  const lum = new Float32Array(25).fill(1);
  lum[12] = 0; // centro preto
  const t = lithophaneHeights(lum, 5, 5, { min: 0.8, max: 3, frame: 1 });
  assert.equal(+t[12].toFixed(3), 3);
  assert.equal(+t[6].toFixed(3), 0.8);
  assert.equal(t[0], 3); // moldura
  assert.equal(t[4], 3);
});

test('borda da grade: percorre todos os pontos da borda uma vez', () => {
  const ring = boundaryRing(4, 3);
  assert.equal(ring.length, 2 * (4 + 3) - 4);
  assert.equal(new Set(ring).size, ring.length);
});

test('sólido do relevo é fechado (estanque), bem orientado e com volume positivo', () => {
  for (const [w, h] of [[2, 2], [5, 3], [17, 23]]) {
    const heights = reliefHeights(bump(w, h), w, h, { height: 5, smooth: 0 });
    const solid = buildSolid(heights, w, h, { width: 80, base: 2 });
    const res = checkClosed(solidTriangles(solid));
    assert.equal(res.openEdges, 0, `grade ${w}×${h} tem arestas abertas`);
    assert.ok(res.closed);
    const area = 80 * (80 / (w - 1)) * (h - 1);
    assert.ok(res.volume >= area * 2 - 1e-3, `volume ${res.volume} menor que a base`);
    assert.ok(res.volume <= area * 7 + 1e-3);
    assert.ok(Math.abs(solid.size.x - 80) < 1e-9);
  }
});

test('sólido plano tem o volume exato da placa', () => {
  const solid = buildSolid(new Float32Array(6 * 4), 6, 4, { width: 50, base: 3 });
  const { closed, volume } = checkClosed(solidTriangles(solid));
  assert.ok(closed);
  const depth = (50 / 5) * 3;
  assert.ok(Math.abs(volume - 50 * depth * 3) < 1e-2);
});

test('STL binário: cabeçalho, contagem e tamanho', () => {
  const solid = buildSolid(new Float32Array(9), 3, 3, { width: 10, base: 1 });
  const tris = solidTriangles(solid);
  const buf = stlBinary(tris);
  const dv = new DataView(buf);
  assert.equal(dv.getUint32(80, true), tris.length / 9);
  assert.equal(buf.byteLength, 84 + (tris.length / 9) * 50);
});

test('buildSolid valida a grade', () => {
  assert.throws(() => buildSolid(new Float32Array(1), 1, 1));
  assert.throws(() => buildSolid(new Float32Array(3), 2, 2));
});

test('tamanho da grade respeita a proporção', () => {
  assert.deepEqual(gridSize(1000, 500, 160), { w: 160, h: 80 });
  assert.deepEqual(gridSize(300, 600, 100), { w: 50, h: 100 });
});

test('nome de arquivo seguro', () => {
  assert.equal(safeFileName('Coração de Maçã!', 'stl'), 'coracao-de-maca.stl');
  assert.equal(safeFileName('', 'glb'), 'modelo.glb');
});

/* ---------------- Nuvem (Hugging Face) ---------------- */

test('acha o arquivo 3D na resposta do Gradio', () => {
  const data = [
    { url: 'https://x.hf.space/file=/tmp/a/video.mp4', path: 'video.mp4' },
    [{ url: 'https://x.hf.space/file=/tmp/a/mesh.obj' }, { url: 'https://x.hf.space/file=/tmp/a/mesh.glb', orig_name: 'mesh.glb' }],
  ];
  assert.deepEqual(findModelFile(data), { url: 'https://x.hf.space/file=/tmp/a/mesh.glb', ext: 'glb' });
  assert.deepEqual(findModelFile([{ url: 'https://h/f/model.obj' }]), { url: 'https://h/f/model.obj', ext: 'obj' });
  assert.equal(findModelFile([{ url: 'https://h/f/x.png' }, 'texto']), null);
  assert.deepEqual(findModelFile([{ value: { url: 'https://h/x?download=1', orig_name: 'out.glb' } }]), { url: 'https://h/x?download=1', ext: 'glb' });
});

test('preenche parâmetros pelo nome, com padrões da API', () => {
  const info = {
    parameters: [
      { parameter_name: 'image', parameter_has_default: false },
      { parameter_name: 'seed', parameter_has_default: true, parameter_default: 0 },
      { parameter_name: 'steps', parameter_has_default: true, parameter_default: 12 },
      { parameter_name: 'novo_param', parameter_has_default: false, type: { type: 'boolean' } },
    ],
  };
  assert.deepEqual(fillParams(info, { image: 'IMG', seed: 7, ignorado: 1 }), { image: 'IMG', seed: 7, steps: 12, novo_param: false });
  assert.deepEqual(fillParams(null, { a: 1 }), { a: 1 });
});

test('mensagens de erro da nuvem em português', () => {
  assert.match(describeCloudError(new Error('You have exceeded your GPU quota (60s requested vs. 0s left)')), /cota/i);
  assert.match(describeCloudError(new Error('Space is sleeping / paused')), /dormindo|pausad/i);
  assert.match(describeCloudError(new Error('Failed to fetch')), /conex/i);
  assert.match(describeCloudError(new Error('Space metadata could not be loaded. ')), /conectar ao Space/);
  assert.ok(CLOUD_ENGINES.length >= 2);
  for (const e of CLOUD_ENGINES) assert.ok(e.space && e.steps.length);
});

test('prompt para 3D pede objeto isolado e fundo limpo', () => {
  const p = prompt3D('  um   gato  de cerâmica ');
  assert.match(p, /^um gato de cerâmica, /);
  assert.match(p, /white background/);
});
