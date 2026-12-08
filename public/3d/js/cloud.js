/**
 * Foto → modelo 3D completo com IA de código aberto rodando nos Spaces
 * gratuitos do Hugging Face (TRELLIS, TripoSR, Hunyuan3D-2).
 */
import { Client, handle_file } from '../vendor/gradio-client.min.js';
import { CLOUD_ENGINES, fillParams, findModelFile, newSeed, describeCloudError } from './cloud-utils.js';

export { CLOUD_ENGINES, describeCloudError };

const abortError = () => new DOMException('Cancelado', 'AbortError');

/**
 * @param {{engineId:string, image:Blob, settings:object, onStatus?:(t:string)=>void, signal?:AbortSignal}} o
 * @returns {Promise<{blob:Blob, ext:string, space:string}>}
 */
export async function generateCloud({ engineId, image, settings, onStatus = () => {}, signal }) {
  const engine = CLOUD_ENGINES.find((e) => e.id === engineId) || CLOUD_ENGINES[0];
  const space = (settings.spaces?.[engine.id] || '').trim() || engine.space;
  const token = (settings.hfToken || '').trim() || undefined;
  onStatus(`Conectando ao Space ${space}…`);
  const client = await Client.connect(space, { token, events: ['data', 'status'] });
  let api = null;
  try { api = await client.view_api(); } catch { /* segue com os nomes conhecidos */ }

  const ctx = { image: handle_file(image), seed: newSeed() };
  let result = null;
  for (const step of engine.steps) {
    if (signal?.aborted) throw abortError();
    const info = api?.named_endpoints?.[step.endpoint];
    if (api && !info) {
      if (step.optional) continue;
      throw new Error(`No endpoint ${step.endpoint} in ${space}`);
    }
    if (step.label) onStatus(`${step.label}…`);
    const job = client.submit(step.endpoint, fillParams(info, step.args(ctx)));
    const stop = () => { try { job.cancel?.(); } catch { /* ignora */ } };
    signal?.addEventListener('abort', stop, { once: true });
    let data = null;
    try {
      for await (const msg of job) {
        if (signal?.aborted) throw abortError();
        if (msg.type === 'data') data = msg.data;
        if (msg.type === 'status') {
          if (msg.stage === 'error') throw new Error(msg.message || 'erro no Space');
          if (msg.queue && typeof msg.position === 'number' && msg.position > 0) onStatus(`${step.label || 'Na fila'} — posição na fila: ${msg.position}`);
          if (msg.stage === 'complete' && data) break;
        }
      }
    } finally {
      signal?.removeEventListener('abort', stop);
    }
    if (signal?.aborted) throw abortError();
    if (!data) throw new Error('O Space não devolveu resultado.');
    if (step.keep && data[0]) ctx[step.keep] = data[0];
    if (step.final) result = data;
  }
  const file = findModelFile(result);
  if (!file) throw new Error('O Space não devolveu um arquivo 3D.');
  onStatus('Baixando o modelo…');
  const res = await fetch(file.url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal });
  if (!res.ok) throw new Error(`Falha ao baixar o modelo (HTTP ${res.status}).`);
  return { blob: await res.blob(), ext: file.ext, space };
}
