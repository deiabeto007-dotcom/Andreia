/**
 * Motores de geração de imagem — todos gratuitos:
 *  - pollinations: serviço público gratuito, sem chave (nuvem de terceiros).
 *  - webgpu: SD-Turbo rodando no próprio aparelho (experimental).
 *  - a1111: servidor Stable Diffusion WebUI/Forge do próprio usuário (ex.: Termux).
 */
import { createWorkerClient } from '../lib/worker-rpc.js';
import { rgbaToBlob } from '../lib/image.js';
import { validateEndpoint, joinUrl } from '../lib/url.js';

export const IMAGE_ENGINES = ['pollinations', 'webgpu', 'a1111'];

export const POLLINATIONS_MODELS = [
  { id: 'flux', label: 'FLUX (qualidade)' },
  { id: 'turbo', label: 'Turbo (rápido)' },
];

const MAX_PROMPT = 1800;

/** Monta a URL de geração do Pollinations (testável). */
export function buildPollinationsUrl({ base, prompt, width, height, seed, model, enhance = false }) {
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    seed: String(seed),
    model: model || 'flux',
    nologo: 'true',
    private: 'true',
    safe: 'true',
  });
  if (enhance) params.set('enhance', 'true');
  const cleanPrompt = String(prompt).replace(/\s+/g, ' ').trim().slice(0, MAX_PROMPT);
  return `${joinUrl(base, 'prompt')}/${encodeURIComponent(cleanPrompt)}?${params}`;
}

function timeoutSignal(signal, ms) {
  const t = AbortSignal.timeout(ms);
  return signal && AbortSignal.any ? AbortSignal.any([signal, t]) : (signal || t);
}

const sleep = (ms, signal) => new Promise((res, rej) => {
  const id = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(id); rej(new DOMException('Cancelado', 'AbortError')); }, { once: true });
});

async function generatePollinations(opts, settings) {
  const check = validateEndpoint(settings.pollinationsImageUrl);
  if (!check.ok) throw new Error('Endereço do Pollinations inválido nos Ajustes.');
  const url = buildPollinationsUrl({ ...opts, base: check.url });
  const headers = {};
  if (settings.pollinationsToken) headers.Authorization = `Bearer ${settings.pollinationsToken}`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    opts.onProgress?.({ stage: 'running', attempt });
    try {
      const res = await fetch(url, { headers, signal: timeoutSignal(opts.signal, 150_000), referrerPolicy: 'no-referrer' });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(res.status === 429 ? 'Muitas solicitações — o serviço gratuito pediu uma pausa.' : `Serviço indisponível (HTTP ${res.status}).`);
        await sleep(3000 * (attempt + 1), opts.signal);
        continue;
      }
      if (!res.ok) throw new Error(`O serviço recusou o pedido (HTTP ${res.status}).`);
      const type = res.headers.get('content-type') || '';
      if (!type.startsWith('image/')) throw new Error('A resposta não é uma imagem. Tente outro prompt.');
      return { blob: await res.blob(), width: opts.width, height: opts.height };
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      if (err.name === 'TimeoutError') { lastErr = new Error('Tempo esgotado. O serviço gratuito pode estar lotado.'); continue; }
      lastErr = err;
      if (!/HTTP 5|indisponível|Failed to fetch|NetworkError/i.test(String(err.message))) throw err;
      await sleep(2000 * (attempt + 1), opts.signal);
    }
  }
  throw lastErr || new Error('Falha ao gerar a imagem.');
}

const sdClient = createWorkerClient(() => new Worker(new URL('../workers/sd-turbo.worker.js', import.meta.url), { type: 'module' }));

async function generateWebGPU(opts) {
  const out = await sdClient.call('generate', { prompt: opts.prompt, seed: opts.seed }, { onProgress: opts.onProgress, signal: opts.signal });
  const blob = await rgbaToBlob(out.image.data, out.image.width, out.image.height);
  return { blob, width: out.image.width, height: out.image.height };
}

export function unloadWebGPU() { sdClient.terminate(); }

async function generateA1111(opts, settings) {
  const check = validateEndpoint(settings.a1111Url);
  if (!check.ok) throw new Error('Endereço do servidor local inválido. Use http://127.0.0.1:7860 ou um endereço HTTPS.');
  const base = check.url;
  let polling = true;
  const poll = (async () => {
    while (polling) {
      await new Promise((r) => setTimeout(r, 1200));
      if (!polling) break;
      try {
        const p = await (await fetch(joinUrl(base, 'sdapi/v1/progress?skip_current_image=true'))).json();
        if (typeof p.progress === 'number') opts.onProgress?.({ stage: 'running', progress: p.progress * 100 });
      } catch { /* ignora */ }
    }
  })();
  try {
    const res = await fetch(joinUrl(base, 'sdapi/v1/txt2img'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts.signal,
      body: JSON.stringify({
        prompt: opts.prompt,
        negative_prompt: opts.negative || '',
        width: opts.width,
        height: opts.height,
        steps: opts.steps || 20,
        cfg_scale: opts.cfg || 7,
        seed: opts.seed,
        batch_size: 1,
        n_iter: 1,
      }),
    });
    if (!res.ok) throw new Error(`Servidor local respondeu HTTP ${res.status}.`);
    const json = await res.json();
    const b64 = json.images?.[0];
    if (!b64) throw new Error('O servidor local não devolveu imagem.');
    const bin = atob(b64.replace(/^data:image\/\w+;base64,/, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { blob: new Blob([bytes], { type: 'image/png' }), width: opts.width, height: opts.height };
  } catch (err) {
    if (err.name === 'TypeError') {
      throw new Error('Não foi possível conectar ao servidor local. Ele está rodando com --api e --cors-allow-origins?');
    }
    throw err;
  } finally {
    polling = false;
    await poll;
  }
}

/**
 * Gera uma imagem.
 * @param {string} engine
 * @param {{prompt:string, negative?:string, width:number, height:number, seed:number, model?:string, enhance?:boolean, steps?:number, cfg?:number, signal?:AbortSignal, onProgress?:Function}} opts
 * @param {object} settings
 */
export async function generateImage(engine, opts, settings) {
  if (!String(opts.prompt || '').trim()) throw new Error('Escreva um prompt.');
  if (engine === 'webgpu') return generateWebGPU(opts);
  if (engine === 'a1111') return generateA1111(opts, settings);
  return generatePollinations(opts, settings);
}
