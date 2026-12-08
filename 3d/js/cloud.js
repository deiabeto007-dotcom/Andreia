/**
 * Foto → modelo 3D completo com IA de código aberto rodando nos Spaces
 * gratuitos do Hugging Face (Hunyuan3D-2, TRELLIS, TripoSR).
 */
import { Client, handle_file } from '../vendor/gradio-client.min.js';
import { CLOUD_ENGINES, runEngine, describeCloudError } from './cloud-utils.js';

export { CLOUD_ENGINES, describeCloudError };

/**
 * @param {{engineId:string, image:Blob, settings:object, onStatus?:(t:string)=>void, signal?:AbortSignal}} o
 * @returns {Promise<{blob:Blob, ext:string, space:string, textured:boolean|null}>}
 */
export async function generateCloud({ engineId, image, settings, onStatus = () => {}, signal }) {
  const engine = CLOUD_ENGINES.find((e) => e.id === engineId) || CLOUD_ENGINES[0];
  const custom = (settings.spaces?.[engine.id] || '').trim();
  const spaces = custom ? [custom, ...engine.spaces] : engine.spaces;
  const token = (settings.hfToken || '').trim() || undefined;
  const { file, space, textured } = await runEngine({
    engine, spaces, image: handle_file(image), signal, onStatus,
    connect: (s) => Client.connect(s, { token, events: ['data', 'status'] }),
  });
  onStatus('Baixando o modelo…');
  const res = await fetch(file.url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal });
  if (!res.ok) throw new Error(`Falha ao baixar o modelo (HTTP ${res.status}).`);
  return { blob: await res.blob(), ext: file.ext, space, textured };
}
