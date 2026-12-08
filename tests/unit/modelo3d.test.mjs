import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  luminance, blur, normalize, reliefHeights, lithophaneHeights, boundaryRing,
  buildSolid, solidTriangles, checkClosed, stlBinary, gridSize, safeFileName,
} from '../../public/3d/js/mesh.js';
import { subjectBox, projectColors, nextFront, projectionAxes } from '../../public/3d/js/paint.js';
import { findModelFile, fillParams, describeCloudError, CLOUD_ENGINES, prompt3D, runEngine, pickEndpoint, isSpaceUnavailable } from '../../public/3d/js/cloud-utils.js';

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
  for (const e of CLOUD_ENGINES) assert.ok(e.space && e.spaces.includes(e.space) && e.steps.length);
});

test('prompt para 3D pede objeto isolado e fundo limpo', () => {
  const p = prompt3D('  um   gato  de cerâmica ');
  assert.match(p, /^um gato de cerâmica, /);
  assert.match(p, /white background/);
});

test('prefere a malha com textura à malha branca', () => {
  const data = [
    { url: 'https://t.hf.space/file=/tmp/x/white_mesh.glb', orig_name: 'white_mesh.glb' },
    { url: 'https://t.hf.space/file=/tmp/x/textured_mesh.glb', orig_name: 'textured_mesh.glb' },
    '<html>', 'stats',
  ];
  assert.equal(findModelFile(data).url, 'https://t.hf.space/file=/tmp/x/textured_mesh.glb');
});

test('escolhe o endpoint disponível em ordem de preferência', () => {
  const api = { named_endpoints: { '/shape_generation': {}, '/generation_all': {} } };
  assert.equal(pickEndpoint(api, ['/generation_all', '/shape_generation']), '/generation_all');
  assert.equal(pickEndpoint({ named_endpoints: { '/shape_generation': {} } }, ['/generation_all', '/shape_generation']), '/shape_generation');
  assert.equal(pickEndpoint({ named_endpoints: {} }, '/x'), null);
  assert.equal(pickEndpoint(null, ['/a', '/b']), '/a');
  assert.ok(isSpaceUnavailable(new Error('Space metadata could not be loaded.')));
  assert.ok(!isSpaceUnavailable(new Error('You have exceeded your GPU quota')));
});

/** Cliente Gradio falso: endpoints → resposta (ou erro). */
function fakeClient(endpoints, calls) {
  return {
    view_api: async () => ({ named_endpoints: Object.fromEntries(Object.keys(endpoints).map((k) => [k, { parameters: [{ parameter_name: 'image' }, { parameter_name: 'seed', parameter_has_default: true, parameter_default: 0 }] }])) }),
    submit(endpoint, args) {
      calls.push([endpoint, args]);
      const out = endpoints[endpoint];
      return (async function* () {
        yield { type: 'status', stage: 'pending', queue: true, position: 2 };
        if (out instanceof Error) yield { type: 'status', stage: 'error', message: out.message };
        yield { type: 'data', data: out };
        yield { type: 'status', stage: 'complete' };
      })();
    },
  };
}

test('nuvem: Hunyuan usa o modo com textura e cai para a cópia quando o Space está fora do ar', async () => {
  const engine = CLOUD_ENGINES.find((e) => e.id === 'hunyuan');
  const calls = [];
  const tried = [];
  const status = [];
  const res = await runEngine({
    engine, image: 'IMG', seed: 5, onStatus: (t) => status.push(t),
    connect: async (space) => {
      tried.push(space);
      if (space === 'tencent/Hunyuan3D-2') throw new Error('Space metadata could not be loaded.');
      return fakeClient({
        '/shape_generation': [{ url: 'https://h/white_mesh.glb' }],
        '/generation_all': [{ url: 'https://h/white_mesh.glb' }, { url: 'https://h/textured_mesh.glb' }, 'html', {}, 5],
      }, calls);
    },
  });
  assert.deepEqual(tried, ['tencent/Hunyuan3D-2', 'tencent/Hunyuan3D-2.1']);
  assert.deepEqual(calls.map((c) => c[0]), ['/generation_all']);
  assert.deepEqual(calls[0][1], { image: 'IMG', seed: 5 });
  assert.equal(res.file.url, 'https://h/textured_mesh.glb');
  assert.equal(res.space, 'tencent/Hunyuan3D-2.1');
  assert.ok(status.some((t) => /posição na fila: 2/.test(t)));
});

test('nuvem: TRELLIS segue os passos e repassa a imagem recortada', async () => {
  const engine = CLOUD_ENGINES.find((e) => e.id === 'trellis');
  const calls = [];
  const res = await runEngine({
    engine, image: 'ORIG',
    connect: async () => fakeClient({
      '/preprocess_image': [{ url: 'https://t/cut.png', path: 'cut.png' }],
      '/image_to_3d': [{ url: 'https://t/video.mp4' }],
      '/extract_glb': [{ url: 'https://t/model.glb' }, { url: 'https://t/model.glb' }],
    }, calls),
  });
  assert.deepEqual(calls.map((c) => c[0]), ['/preprocess_image', '/image_to_3d', '/extract_glb']); // sem /start_session: é opcional
  assert.deepEqual(calls[1][1].image, { url: 'https://t/cut.png', path: 'cut.png' });
  assert.equal(res.file.url, 'https://t/model.glb');
});

test('nuvem: cota esgotada não fica trocando de Space', async () => {
  const engine = CLOUD_ENGINES.find((e) => e.id === 'hunyuan');
  let n = 0;
  await assert.rejects(runEngine({
    engine, image: 'IMG',
    connect: async () => { n++; return fakeClient({ '/generation_all': new Error('You have exceeded your GPU quota (90s requested vs. 30s left)') }, []); },
  }), /quota/);
  assert.equal(n, 1);
});

test('nuvem: todas as cópias fora do ar devolve o último erro', async () => {
  const engine = CLOUD_ENGINES.find((e) => e.id === 'trellis');
  await assert.rejects(runEngine({ engine, image: 'IMG', connect: async (s) => { throw new Error(`Space metadata could not be loaded (${s})`); } }), /JeffreyXiang/);
});

test('nuvem: pintura desligada nos dois Spaces → gera só a forma (para pintar com a foto)', async () => {
  const engine = CLOUD_ENGINES.find((e) => e.id === 'hunyuan');
  const calls = [];
  const status = [];
  const res = await runEngine({
    engine, image: 'IMG', onStatus: (t) => status.push(t),
    connect: async (space) => fakeClient({
      '/generation_all': new Error("name 'texgen_worker' is not defined"),
      '/shape_generation': [{ url: `https://h/${space.replace('/', '_')}/white_mesh.glb` }],
    }, calls),
  });
  assert.deepEqual(calls.map((c) => c[0]), ['/generation_all', '/generation_all', '/shape_generation']);
  assert.equal(res.textured, false);
  assert.equal(res.space, 'tencent/Hunyuan3D-2');
  assert.ok(status.some((t) => /pinta com a sua foto/.test(t)));
  assert.match(describeCloudError(new Error("name 'texgen_worker' is not defined")), /textura desligada/);
});

/* ---------------- Pintar com a foto ---------------- */

/** Foto 10×10 com fundo branco e um quadrado colorido de (2,2) a (7,7): metade esquerda vermelha, direita azul. */
function photo() {
  const w = 10, h = 10, rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) {
    const i = (y * w + x) * 4;
    rgba.set(x < 5 ? [220, 20, 20, 255] : [20, 20, 220, 255], i);
  }
  return { rgba, w, h };
}

test('acha o objeto na foto com fundo liso', () => {
  const { rgba, w, h } = photo();
  assert.deepEqual(subjectBox(rgba, w, h), { x0: 0.2, y0: 0.2, x1: 0.8, y1: 0.8 });
  assert.deepEqual(subjectBox(new Uint8ClampedArray(400).fill(255), 10, 10), { x0: 0, y0: 0, x1: 1, y1: 1 });
});

test('projeta a foto de frente: esquerda/direita certas, espelhar inverte, costas ficam com a cor média', () => {
  // Dois vértices na frente (x = -1 e x = +1) e um atrás.
  const positions = new Float32Array([-1, 0, 1, 1, 0, 1, -1, 0, -1]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, -1]);
  const [c] = projectColors([{ positions, normals }], photo(), { front: '+z' });
  assert.ok(c[0] > 0.8 && c[2] < 0.2, 'esquerda deveria ser vermelha');
  assert.ok(c[5] > 0.8 && c[3] < 0.2, 'direita deveria ser azul');
  assert.ok(Math.abs(c[6] - c[8]) < 0.01, 'costas: cor média (sem lado)');
  const [m] = projectColors([{ positions, normals }], photo(), { front: '+z', mirror: true });
  assert.ok(m[2] > 0.8 && m[3] > 0.8, 'espelhado: esquerda azul, direita vermelha');
});

test('direções de frente giram em ciclo e têm eixos coerentes', () => {
  assert.equal(nextFront('+z'), '+x');
  assert.equal(nextFront('-x'), '+z');
  assert.deepEqual(projectionAxes('+z').right, [1, 0, 0]);
  assert.deepEqual(projectionAxes('+x').right.map((v) => v + 0), [0, 0, -1]);
});
