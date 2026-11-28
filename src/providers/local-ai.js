/**
 * Tarefas de IA no aparelho com transformers.js (rodando num Web Worker).
 * Os modelos são baixados uma vez do Hugging Face e ficam no cache do navegador.
 */
import { createWorkerClient } from '../lib/worker-rpc.js';
import { hasWebGPU } from '../core/device.js';

const client = createWorkerClient(() => new Worker(new URL('../workers/transformers.worker.js', import.meta.url), { type: 'module' }));

export const TASKS = {
  removeBg: { task: 'background-removal', model: 'Xenova/modnet', size: '~25 MB', license: 'Apache-2.0', dtype: { webgpu: 'fp32', wasm: 'fp32' } },
  upscale: { task: 'image-to-image', model: 'Xenova/swin2SR-classical-sr-x2-64', size: '~5 MB', license: 'Apache-2.0', dtype: { webgpu: 'fp32', wasm: 'fp32' }, maxSide: 512 },
  caption: { task: 'image-to-text', model: 'Xenova/vit-gpt2-image-captioning', size: '~250 MB', license: 'Apache-2.0', dtype: { webgpu: 'q8', wasm: 'q8' }, forceWasm: true },
  depth: { task: 'depth-estimation', model: 'onnx-community/depth-anything-v2-small', size: '~27–100 MB', license: 'Apache-2.0', dtype: { webgpu: 'fp32', wasm: 'q8' } },
};

export const WHISPER_MODELS = [
  { id: 'onnx-community/whisper-tiny', label: 'Whisper Tiny', size: '~120 MB' },
  { id: 'onnx-community/whisper-base', label: 'Whisper Base', size: '~200 MB' },
  { id: 'onnx-community/whisper-small', label: 'Whisper Small', size: '~600 MB' },
];

async function pickDevice(spec) {
  if (spec.forceWasm) return 'wasm';
  return (await hasWebGPU()) ? 'webgpu' : 'wasm';
}

/**
 * Executa uma tarefa de imagem. Retorna {image:{data,width,height}} ou {text}.
 * @param {keyof TASKS} name
 */
export async function runImageTask(name, blob, { onProgress, signal } = {}) {
  const spec = TASKS[name];
  const device = await pickDevice(spec);
  return client.call('image', {
    task: spec.task,
    model: spec.model,
    device,
    dtype: spec.dtype[device],
    blob,
  }, { onProgress, signal });
}

export async function transcribe(audio, { model, language, onProgress, signal } = {}) {
  const device = (await hasWebGPU()) ? 'webgpu' : 'wasm';
  const dtype = device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8';
  return client.call('transcribe', { model, device, dtype, audio, language }, { onProgress, signal, transfer: [] });
}

export function unloadLocalAI() { client.terminate(); }
