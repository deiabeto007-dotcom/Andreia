/**
 * Worker do transformers.js: remoção de fundo, ampliação, legenda,
 * profundidade e transcrição de voz — tudo no próprio aparelho.
 */
import { pipeline, env, RawImage } from '@huggingface/transformers';
import { exposeWorker } from '../lib/worker-rpc.js';

env.allowLocalModels = false;
env.useBrowserCache = true;

const pipes = new Map();

async function getPipe({ task, model, device, dtype }, progress) {
  const key = `${task}|${model}|${device}|${JSON.stringify(dtype)}`;
  if (pipes.has(key)) return pipes.get(key);
  const create = (dev, dt) => pipeline(task, model, {
    device: dev,
    dtype: dt,
    progress_callback: (p) => {
      if (p.status === 'progress_total') progress({ stage: 'download', progress: p.progress, loaded: p.loaded, total: p.total });
      else if (p.status === 'ready') progress({ stage: 'ready' });
    },
  });
  let pipePromise = create(device, dtype);
  try {
    await pipePromise;
  } catch (err) {
    if (device !== 'webgpu') throw err;
    // WebGPU indisponível para este modelo: tenta em WASM (CPU).
    progress({ stage: 'fallback' });
    pipePromise = create('wasm', 'q8');
    await pipePromise;
  }
  pipes.set(key, pipePromise);
  return pipePromise;
}

function toRgba(img) {
  const rgba = img.channels === 4 ? img : img.rgba();
  const data = new Uint8ClampedArray(rgba.data.buffer.slice(rgba.data.byteOffset, rgba.data.byteOffset + rgba.data.byteLength));
  return { data, width: rgba.width, height: rgba.height };
}

exposeWorker({
  async image({ task, model, device, dtype, blob, options }, { progress }) {
    const pipe = await getPipe({ task, model, device, dtype }, progress);
    progress({ stage: 'running' });
    const image = await RawImage.fromBlob(blob);
    const out = await pipe(image, options || {});
    if (task === 'image-to-text') {
      return { text: (Array.isArray(out) ? out[0] : out)?.generated_text?.trim() || '' };
    }
    const resultImg = task === 'depth-estimation' ? out.depth : (Array.isArray(out) ? out[0] : out);
    const rgba = toRgba(resultImg);
    return { image: rgba, __transfer: [rgba.data.buffer] };
  },

  async transcribe({ model, device, dtype, audio, language }, { progress }) {
    const pipe = await getPipe({ task: 'automatic-speech-recognition', model, device, dtype }, progress);
    progress({ stage: 'running' });
    const out = await pipe(audio, {
      language: language || null,
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    return { text: (out?.text || '').trim() };
  },

  async unload() {
    for (const p of pipes.values()) {
      try { (await p).dispose?.(); } catch { /* ignore */ }
    }
    pipes.clear();
    return true;
  },
});
