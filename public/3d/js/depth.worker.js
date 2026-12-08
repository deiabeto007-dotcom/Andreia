/**
 * Worker de profundidade: Depth Anything V2 (Apache-2.0) com transformers.js,
 * rodando no próprio aparelho (WebGPU quando há, senão CPU/WASM).
 * O modelo (~27 MB) é baixado uma única vez e fica no cache do navegador.
 */
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
const MODEL = 'onnx-community/depth-anything-v2-small';

let lib = null;
let pipePromise = null;

async function hasWebGPU() {
  try {
    return !!(self.navigator.gpu && (await self.navigator.gpu.requestAdapter()));
  } catch {
    return false;
  }
}

function getPipe(post) {
  if (pipePromise) return pipePromise;
  pipePromise = (async () => {
    lib ??= await import(LIB);
    lib.env.allowLocalModels = false;
    lib.env.useBrowserCache = true;
    const progress_callback = (p) => {
      if (p.status === 'progress_total' || p.status === 'progress') {
        const pct = typeof p.progress === 'number' ? p.progress : 0;
        post({ type: 'progress', stage: 'download', progress: pct });
      }
    };
    const gpu = await hasWebGPU();
    try {
      return await lib.pipeline('depth-estimation', MODEL, { device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'fp32' : 'q8', progress_callback });
    } catch (err) {
      if (!gpu) throw err;
      return lib.pipeline('depth-estimation', MODEL, { device: 'wasm', dtype: 'q8', progress_callback });
    }
  })();
  pipePromise.catch(() => { pipePromise = null; });
  return pipePromise;
}

self.onmessage = async (e) => {
  const { id, blob } = e.data || {};
  const post = (msg, transfer) => self.postMessage({ id, ...msg }, transfer || []);
  try {
    const pipe = await getPipe(post);
    post({ type: 'progress', stage: 'running' });
    const image = await lib.RawImage.fromBlob(blob);
    const out = await pipe(image);
    const d = out.depth;
    const data = new Uint8Array(d.data);
    post({ type: 'done', data, width: d.width, height: d.height, channels: d.channels }, [data.buffer]);
  } catch (err) {
    post({ type: 'error', message: String(err?.message || err) });
  }
};
