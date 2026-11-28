/**
 * Motores de geração de imagem — todos gratuitos:
 *  - horde: AI Horde (aihorde.net), rede comunitária e gratuita de GPUs
 *    voluntárias, sem cadastro (chave anônima). Fila assíncrona.
 *  - webgpu: SD-Turbo rodando no próprio aparelho (experimental).
 *  - a1111: servidor Stable Diffusion WebUI/Forge do próprio usuário (ex.: Termux).
 */
import { createWorkerClient } from '../lib/worker-rpc.js';
import { rgbaToBlob, dimsForRatio } from '../lib/image.js';
import { validateEndpoint, joinUrl } from '../lib/url.js';

export const IMAGE_ENGINES = ['horde', 'webgpu', 'a1111'];

/** Normaliza motores salvos em versões antigas (ex.: "pollinations"). */
export function normalizeImageEngine(engine) {
  return IMAGE_ENGINES.includes(engine) ? engine : 'horde';
}

export const HORDE_API = 'https://aihorde.net/api/v2';
export const HORDE_ANON_KEY = '0000000000';
export const HORDE_CLIENT_AGENT = 'faisca:1.1.0:unknown';

export const HORDE_MODELS = [
  { id: '', label: 'Automático (mais rápido)' },
  { id: 'AlbedoBase XL (SDXL)', label: 'AlbedoBase XL (SDXL)' },
  { id: 'Deliberate', label: 'Deliberate' },
  { id: 'Dreamshaper', label: 'Dreamshaper' },
  { id: 'stable_diffusion', label: 'Stable Diffusion 1.5' },
];

const MAX_PROMPT = 1800;

/** Corpo do pedido assíncrono de imagem da AI Horde (testável). */
export function buildHordeImagePayload({ prompt, negative, width, height, seed, model, steps = 20, cfg = 7 }) {
  const clean = String(prompt).replace(/\s+/g, ' ').trim().slice(0, MAX_PROMPT);
  const neg = String(negative || '').replace(/#/g, ' ').replace(/\s+/g, ' ').trim();
  const payload = {
    prompt: neg ? `${clean} ### ${neg}` : clean,
    params: {
      sampler_name: 'k_euler_a',
      cfg_scale: Math.round(Number(cfg) * 100) / 100,
      seed: String(seed),
      width,
      height,
      steps,
      n: 1,
      karras: true,
    },
    nsfw: false,
    censor_nsfw: true,
    trusted_workers: false,
    slow_workers: true,
    shared: false,
    r2: false,
  };
  if (model) payload.models = [model];
  return payload;
}

const sleep = (ms, signal) => new Promise((res, rej) => {
  const id = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(id); rej(new DOMException('Cancelado', 'AbortError')); }, { once: true });
});

function hordeHeaders(settings) {
  return {
    'Content-Type': 'application/json',
    apikey: (settings.hordeKey || '').trim() || HORDE_ANON_KEY,
    'Client-Agent': HORDE_CLIENT_AGENT,
  };
}

async function hordeError(res) {
  let body = {};
  try { body = await res.json(); } catch { /* sem corpo */ }
  const rc = body.rc || '';
  const msg = body.message || `HTTP ${res.status}`;
  if (res.status === 429) return Object.assign(new Error('Muitos pedidos ao mesmo tempo. Aguarde alguns segundos.'), { rc });
  if (rc === 'KudosUpfront') return Object.assign(new Error('Pedido grande demais para uso anônimo.'), { rc });
  return Object.assign(new Error(`AI Horde: ${msg}`), { rc });
}

/** Converte o campo img (base64 webp ou URL) em Blob. */
async function hordeImgToBlob(img, signal) {
  if (/^https?:\/\//.test(img)) {
    const res = await fetch(img, { signal, referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`Falha ao baixar a imagem (HTTP ${res.status}).`);
    return res.blob();
  }
  const b64 = img.replace(/^data:image\/\w+;base64,/, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const type = bytes[0] === 0x89 ? 'image/png' : bytes[0] === 0xff ? 'image/jpeg' : 'image/webp';
  return new Blob([bytes], { type });
}

async function submitHorde(payload, settings, signal) {
  let res;
  try {
    res = await fetch(`${HORDE_API}/generate/async`, { method: 'POST', headers: hordeHeaders(settings), body: JSON.stringify(payload), signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('Sem conexão com a AI Horde. Verifique a internet.');
  }
  if (!res.ok) throw await hordeError(res);
  const json = await res.json();
  if (!json.id) throw new Error('A AI Horde não aceitou o pedido.');
  return json.id;
}

async function generateHorde(opts, settings) {
  const keyed = !!(settings.hordeKey || '').trim();
  const sizes = [dimsForRatio(opts.ratio || '1:1', keyed ? 1024 : 768), dimsForRatio(opts.ratio || '1:1', 512)];
  let id;
  let size;
  for (const candidate of sizes) {
    size = candidate;
    try {
      id = await submitHorde(buildHordeImagePayload({ ...opts, ...candidate }), settings, opts.signal);
      break;
    } catch (err) {
      if (err.rc !== 'KudosUpfront' || candidate === sizes.at(-1)) throw err;
    }
  }
  const cancel = () => fetch(`${HORDE_API}/generate/status/${id}`, { method: 'DELETE', headers: { 'Client-Agent': HORDE_CLIENT_AGENT } }).catch(() => {});
  opts.signal?.addEventListener('abort', cancel, { once: true });

  const started = Date.now();
  try {
    for (;;) {
      await sleep(2500, opts.signal);
      const res = await fetch(`${HORDE_API}/generate/check/${id}`, { headers: { 'Client-Agent': HORDE_CLIENT_AGENT }, signal: opts.signal });
      if (res.status === 404) throw new Error('O pedido expirou na fila da AI Horde. Tente de novo.');
      if (!res.ok) continue;
      const st = await res.json();
      if (st.faulted) throw new Error('Um servidor voluntário falhou ao gerar. Tente de novo.');
      if (st.is_possible === false) throw new Error('Nenhum servidor disponível para este modelo agora. Escolha "Automático".');
      if (st.done) break;
      opts.onProgress?.({ stage: 'queue', position: st.queue_position, wait: st.wait_time, processing: st.processing > 0 });
      if (Date.now() - started > 10 * 60_000) throw new Error('A fila está muito longa agora. Tente mais tarde.');
    }
    const res = await fetch(`${HORDE_API}/generate/status/${id}`, { headers: { 'Client-Agent': HORDE_CLIENT_AGENT }, signal: opts.signal });
    if (!res.ok) throw await hordeError(res);
    const gen = (await res.json()).generations?.[0];
    if (!gen?.img) throw new Error('A AI Horde não devolveu imagem.');
    if (gen.censored) throw new Error('A imagem foi bloqueada pelo filtro de segurança. Tente outro prompt.');
    return { blob: await hordeImgToBlob(gen.img, opts.signal), width: size.width, height: size.height, model: gen.model, seed: gen.seed };
  } finally {
    opts.signal?.removeEventListener('abort', cancel);
  }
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
 * @param {{prompt:string, negative?:string, width:number, height:number, ratio?:string, seed:number, model?:string, steps?:number, cfg?:number, signal?:AbortSignal, onProgress?:Function}} opts
 * @param {object} settings
 */
export async function generateImage(engine, opts, settings) {
  if (!String(opts.prompt || '').trim()) throw new Error('Escreva um prompt.');
  if (engine === 'webgpu') return generateWebGPU(opts);
  if (engine === 'a1111') return generateA1111(opts, settings);
  return generateHorde(opts, settings);
}
