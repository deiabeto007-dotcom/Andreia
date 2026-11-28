/**
 * Geração de imagem 100% no aparelho com SD-Turbo (Stability AI) via
 * ONNX Runtime Web + WebGPU. Um único passo de difusão (modelo "turbo").
 *
 * Baseado no exemplo oficial "sd-turbo" do onnxruntime-inference-examples (MIT).
 * Pesos: https://huggingface.co/schmuell/sd-turbo-ort-web (licença
 * "Stability AI Community License" do SD-Turbo — uso pessoal/não comercial
 * permitido; ver NOTICE.md).
 */
import * as ort from 'onnxruntime-web/webgpu';
import { Tokenizer } from '@huggingface/tokenizers';
import { exposeWorker } from '../lib/worker-rpc.js';
import { float32ToFloat16Array, float16ToFloat32Array } from '../lib/float16.js';
import { prepareClipIds, randnLatents, scaleModelInput, eulerSingleStep, latentToRgba, SIGMA_MAX, VAE_SCALE } from '../lib/sd-math.js';

ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions?.web || '1.31.1'}/dist/`;
ort.env.wasm.numThreads = 1;

const REPO = 'https://huggingface.co/schmuell/sd-turbo-ort-web/resolve/main';
const TOKENIZER_REPO = 'https://huggingface.co/Xenova/clip-vit-base-patch16/resolve/main';
const CACHE = 'faisca-sd-turbo-v1';

const MODELS = {
  text_encoder: { url: `${REPO}/text_encoder/model.onnx`, size: 680e6, opt: { freeDimensionOverrides: { batch_size: 1 } } },
  unet: { url: `${REPO}/unet/model.onnx`, size: 1730e6, opt: { freeDimensionOverrides: { batch_size: 1, num_channels: 4, height: 64, width: 64, sequence_length: 77 } } },
  vae_decoder: { url: `${REPO}/vae_decoder/model.onnx`, size: 99e6, opt: { freeDimensionOverrides: { batch_size: 1, num_channels_latent: 4, height_latent: 64, width_latent: 64 } } },
};

let sessions = null;
let tokenizer = null;

async function fetchCached(url, onBytes) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(url);
  if (hit) {
    const buf = await hit.arrayBuffer();
    onBytes(buf.byteLength, buf.byteLength);
    return buf;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao baixar ${url.split('/').slice(-2).join('/')} (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onBytes(loaded, total);
  }
  const blob = new Blob(chunks);
  chunks.length = 0;
  try { await cache.put(url, new Response(blob)); } catch { /* sem espaço: segue sem cache */ }
  return blob.arrayBuffer();
}

async function load(progress) {
  if (sessions) return sessions;
  if (!navigator.gpu) throw Object.assign(new Error('WebGPU não está disponível neste navegador.'), { code: 'NO_WEBGPU' });

  const tjson = await (await fetch(`${TOKENIZER_REPO}/tokenizer.json`)).json();
  const tcfg = await (await fetch(`${TOKENIZER_REPO}/tokenizer_config.json`)).json();
  tokenizer = new Tokenizer(tjson, tcfg);

  const totalBytes = Object.values(MODELS).reduce((a, m) => a + m.size, 0);
  const done = {};
  const report = () => {
    const loaded = Object.values(done).reduce((a, b) => a + b, 0);
    progress({ stage: 'download', progress: Math.min(100, (loaded / totalBytes) * 100), loaded, total: totalBytes });
  };

  const out = {};
  for (const [name, m] of Object.entries(MODELS)) {
    const buf = await fetchCached(m.url, (loaded) => { done[name] = loaded; report(); });
    progress({ stage: 'compile', model: name });
    out[name] = await ort.InferenceSession.create(new Uint8Array(buf), {
      executionProviders: ['webgpu'],
      enableMemPattern: false,
      enableCpuMemArena: false,
      graphOptimizationLevel: 'all',
      ...m.opt,
      extra: { session: { disable_prepacking: '1', use_device_allocator_for_initializers: '1', use_ort_model_bytes_directly: '1', use_ort_model_bytes_for_initializers: '1' } },
    });
  }
  sessions = out;
  progress({ stage: 'ready' });
  return sessions;
}

/** Cria um tensor float respeitando o tipo esperado pela entrada do modelo. */
function floatTensor(session, inputName, data, dims) {
  const meta = session.inputMetadata?.find?.((x) => x.name === inputName);
  if (meta?.type === 'float16') return new ort.Tensor('float16', float32ToFloat16Array(data), dims);
  return new ort.Tensor('float32', data, dims);
}

/** Converte um tensor float para o tipo (float16/float32) que a entrada espera. */
function coerceTensor(session, inputName, t) {
  const meta = session.inputMetadata?.find?.((x) => x.name === inputName);
  if (!meta?.type || meta.type === t.type) return t;
  return floatTensor(session, inputName, tensorToFloat32(t), t.dims);
}

function tensorToFloat32(t) {
  if (t.type === 'float16') {
    const raw = t.data instanceof Uint16Array ? t.data : new Uint16Array(t.data.buffer, t.data.byteOffset, t.data.length);
    return float16ToFloat32Array(raw);
  }
  return t.data instanceof Float32Array ? t.data : Float32Array.from(t.data);
}

exposeWorker({
  async load(_args, { progress }) {
    await load(progress);
    return true;
  },

  async generate({ prompt, seed }, { progress }) {
    const s = await load(progress);
    progress({ stage: 'running', step: 'text' });

    const encoded = tokenizer.encode(String(prompt || ''));
    const ids = prepareClipIds(encoded.ids);
    const { last_hidden_state: hidden } = await s.text_encoder.run({
      input_ids: new ort.Tensor('int32', Int32Array.from(ids), [1, ids.length]),
    });

    progress({ stage: 'running', step: 'unet' });
    const shape = [1, 4, 64, 64];
    const latent = randnLatents(shape, SIGMA_MAX, seed);
    const modelInput = scaleModelInput(latent, SIGMA_MAX);
    const { out_sample: noisePred } = await s.unet.run({
      sample: floatTensor(s.unet, 'sample', modelInput, shape),
      timestep: new ort.Tensor('int64', BigInt64Array.from([999n]), [1]),
      encoder_hidden_states: coerceTensor(s.unet, 'encoder_hidden_states', hidden),
    });

    progress({ stage: 'running', step: 'vae' });
    const denoised = eulerSingleStep(tensorToFloat32(noisePred), latent, SIGMA_MAX);
    for (let i = 0; i < denoised.length; i++) denoised[i] /= VAE_SCALE;
    const { sample } = await s.vae_decoder.run({
      latent_sample: floatTensor(s.vae_decoder, 'latent_sample', denoised, shape),
    });

    const rgba = latentToRgba(tensorToFloat32(sample), 512, 512);
    return { image: { data: rgba, width: 512, height: 512 }, __transfer: [rgba.buffer] };
  },

  async unload() {
    if (sessions) for (const sess of Object.values(sessions)) await sess.release?.();
    sessions = null;
    return true;
  },
});
