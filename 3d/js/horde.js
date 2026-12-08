/**
 * Texto → imagem pela AI Horde (aihorde.net): rede comunitária e gratuita de
 * GPUs de voluntários. Sem cadastro (chave anônima); com uma chave grátis
 * própria a fila anda mais rápido.
 */
export const HORDE_API = 'https://aihorde.net/api/v2';
const ANON = '0000000000';
const AGENT = 'faisca-3d:1.0:github.com/deiabeto007-dotcom/Andreia';

const sleep = (ms, signal) => new Promise((res, rej) => {
  const id = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(id); rej(new DOMException('Cancelado', 'AbortError')); }, { once: true });
});

async function hordeError(res) {
  let body = {};
  try { body = await res.json(); } catch { /* sem corpo */ }
  if (res.status === 429) return new Error('Muitos pedidos ao mesmo tempo. Aguarde alguns segundos.');
  return Object.assign(new Error(`AI Horde: ${body.message || `HTTP ${res.status}`}`), { rc: body.rc || '' });
}

function b64ToBlob(img) {
  const bin = atob(img.replace(/^data:image\/\w+;base64,/, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const type = bytes[0] === 0x89 ? 'image/png' : bytes[0] === 0xff ? 'image/jpeg' : 'image/webp';
  return new Blob([bytes], { type });
}

/** Gera uma imagem quadrada. onProgress({position, wait}). Devolve um Blob. */
export async function hordeImage({ prompt, apiKey = '', onProgress, signal }) {
  const headers = { 'Content-Type': 'application/json', apikey: apiKey.trim() || ANON, 'Client-Agent': AGENT };
  const body = (side) => JSON.stringify({
    prompt: `${prompt} ### blurry, cropped, multiple objects, text, watermark, busy background, frame`,
    params: { sampler_name: 'k_euler_a', cfg_scale: 7, width: side, height: side, steps: 22, n: 1, karras: true },
    nsfw: false, censor_nsfw: true, trusted_workers: false, slow_workers: true, shared: false, r2: false,
  });
  let id;
  for (const side of apiKey.trim() ? [768, 512] : [640, 512]) {
    let res;
    try {
      res = await fetch(`${HORDE_API}/generate/async`, { method: 'POST', headers, body: body(side), signal });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new Error('Sem conexão com a AI Horde. Verifique a internet.');
    }
    if (res.ok) { id = (await res.json()).id; break; }
    const err = await hordeError(res);
    if (err.rc !== 'KudosUpfront' || side === 512) throw err;
  }
  if (!id) throw new Error('A AI Horde não aceitou o pedido.');
  const cancel = () => fetch(`${HORDE_API}/generate/status/${id}`, { method: 'DELETE', headers: { 'Client-Agent': AGENT } }).catch(() => {});
  signal?.addEventListener('abort', cancel, { once: true });
  const started = Date.now();
  try {
    for (;;) {
      await sleep(2500, signal);
      const res = await fetch(`${HORDE_API}/generate/check/${id}`, { headers: { 'Client-Agent': AGENT }, signal });
      if (res.status === 404) throw new Error('O pedido expirou na fila da AI Horde. Tente de novo.');
      if (!res.ok) continue;
      const st = await res.json();
      if (st.faulted) throw new Error('Um servidor voluntário falhou ao gerar. Tente de novo.');
      if (st.is_possible === false) throw new Error('Nenhum servidor disponível agora. Tente mais tarde.');
      if (st.done) break;
      onProgress?.({ position: st.queue_position, wait: st.wait_time, processing: st.processing > 0 });
      if (Date.now() - started > 10 * 60_000) throw new Error('A fila está muito longa agora. Tente mais tarde.');
    }
    const res = await fetch(`${HORDE_API}/generate/status/${id}`, { headers: { 'Client-Agent': AGENT }, signal });
    if (!res.ok) throw await hordeError(res);
    const gen = (await res.json()).generations?.[0];
    if (!gen?.img) throw new Error('A AI Horde não devolveu imagem.');
    if (gen.censored) throw new Error('A imagem foi bloqueada pelo filtro de segurança. Tente outro texto.');
    if (/^https?:\/\//.test(gen.img)) {
      const r = await fetch(gen.img, { signal, referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error(`Falha ao baixar a imagem (HTTP ${r.status}).`);
      return r.blob();
    }
    return b64ToBlob(gen.img);
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}
