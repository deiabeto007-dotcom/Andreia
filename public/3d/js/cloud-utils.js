/**
 * Partes "puras" (testáveis) da geração na nuvem grátis do Hugging Face.
 *
 * Os modelos de IA 3D de código aberto rodam em "Spaces" públicos do Hugging
 * Face, de graça (GPU compartilhada, com cota diária por pessoa). Cada Space
 * expõe uma API Gradio; aqui descrevemos os passos de cada um. Os parâmetros são
 * preenchidos PELO NOME a partir da própria API do Space, então pequenas
 * mudanças nele não quebram o app.
 */

const rand = () => Math.floor(Math.random() * 2 ** 31);

/*
 * Cada modelo lista vários Spaces (o primeiro é o oficial; os outros são cópias
 * usadas quando ele está fora do ar) e, em cada passo, os nomes de endpoint
 * aceitos em ordem de preferência.
 */
export const CLOUD_ENGINES = [
  {
    id: 'hunyuan',
    name: 'Hunyuan3D-2',
    by: 'Tencent · licença comunitária',
    space: 'tencent/Hunyuan3D-2',
    spaces: ['tencent/Hunyuan3D-2', 'tencent/Hunyuan3D-2.1'],
    note: 'Forma muito detalhada. Se o servidor não pintar a textura, o app colore com a sua foto. Leva de 1 a 4 minutos.',
    steps: [
      {
        // "generation_all" = forma + textura; "shape_generation" = só a forma (cinza).
        endpoint: ['/generation_all', '/shape_generation'], label: 'Gerando o modelo 3D com textura',
        args: ({ image, seed }) => ({
          caption: '', image, steps: 30, guidance_scale: 5, seed, octree_resolution: 256,
          check_box_rembg: true, num_chunks: 8000, randomize_seed: false,
        }),
        final: true,
      },
    ],
  },
  {
    id: 'trellis',
    name: 'TRELLIS',
    by: 'Microsoft · MIT',
    space: 'trellis-community/TRELLIS',
    spaces: ['trellis-community/TRELLIS', 'JeffreyXiang/TRELLIS'],
    note: 'Forma e textura coloridas. Leva de 1 a 3 minutos. O Space às vezes fica fora do ar.',
    steps: [
      { endpoint: '/start_session', optional: true, args: () => ({}) },
      { endpoint: '/preprocess_image', label: 'Recortando o fundo', args: ({ image }) => ({ image }), keep: 'image' },
      {
        endpoint: '/image_to_3d', label: 'Gerando o modelo 3D',
        args: ({ image, seed }) => ({
          image, multiimages: [], seed, ss_guidance_strength: 7.5, ss_sampling_steps: 12,
          slat_guidance_strength: 3, slat_sampling_steps: 12, multiimage_algo: 'stochastic',
        }),
      },
      { endpoint: '/extract_glb', label: 'Montando o arquivo GLB', args: () => ({ mesh_simplify: 0.95, texture_size: 1024 }), final: true },
    ],
  },
  {
    id: 'triposr',
    name: 'TripoSR',
    by: 'Stability AI + Tripo · MIT',
    space: 'stabilityai/TripoSR',
    spaces: ['stabilityai/TripoSR'],
    note: 'Rápido. Cores aproximadas (por vértice), menos detalhe.',
    steps: [
      { endpoint: '/preprocess', label: 'Recortando o fundo', args: ({ image }) => ({ input_image: image, do_remove_background: true, foreground_ratio: 0.85 }), keep: 'image' },
      { endpoint: '/generate', label: 'Gerando o modelo 3D', args: ({ image }) => ({ image, mc_resolution: 256 }), final: true },
    ],
  },
];

export const newSeed = rand;

/** Valor neutro para um parâmetro obrigatório que não conhecemos. */
function neutral(p) {
  const t = String(p?.type?.type || p?.python_type?.type || '').toLowerCase();
  if (t.includes('bool')) return false;
  if (t.includes('int') || t.includes('float') || t.includes('number')) return 0;
  if (t.includes('str')) return '';
  return null;
}

/**
 * Monta os argumentos de um endpoint pelo nome dos parâmetros da API.
 * Valores que a API não pede são descartados; os que faltam usam o padrão dela.
 */
export function fillParams(info, values) {
  const params = info?.parameters;
  if (!Array.isArray(params) || !params.length) return { ...values };
  const out = {};
  for (const p of params) {
    const name = p.parameter_name ?? p.label;
    if (!name) continue;
    if (Object.hasOwn(values, name)) out[name] = values[name];
    else if (p.parameter_has_default) out[name] = p.parameter_default;
    else out[name] = neutral(p);
  }
  return out;
}

const MODEL_EXT = ['glb', 'gltf', 'obj', 'ply', 'stl'];

function extOf(s) {
  const clean = String(s || '').split(/[?#]/)[0];
  const m = clean.match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toLowerCase() : '';
}

/** Procura, em qualquer profundidade da resposta, o melhor arquivo 3D (GLB primeiro). */
export function findModelFile(data) {
  const found = [];
  const walk = (v, depth = 0) => {
    if (!v || depth > 6) return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
    if (typeof v !== 'object') return;
    if (typeof v.url === 'string' && /^https?:/.test(v.url)) {
      const ext = [extOf(v.orig_name), extOf(v.path), extOf(v.url)].find((e) => MODEL_EXT.includes(e));
      if (ext) found.push({ url: v.url, ext, name: `${v.orig_name || ''} ${v.path || ''} ${v.url}` });
    }
    for (const k of ['value', 'data', 'file']) if (v[k] && typeof v[k] === 'object') walk(v[k], depth + 1);
  };
  walk(data);
  // Prefere a malha com textura ("textured_mesh.glb") à malha branca/cinza.
  const rank = (f) => (/textur/i.test(f.name) ? 0 : /white|untextur|shape/i.test(f.name) ? 2 : 1) * 10 + MODEL_EXT.indexOf(f.ext);
  found.sort((a, b) => rank(a) - rank(b));
  return found[0] ? { url: found[0].url, ext: found[0].ext } : null;
}

/** Explica erros comuns dos Spaces em linguagem simples. */
export function describeCloudError(err) {
  const msg = String(err?.message || err || '');
  if (/quota|exceeded|ZeroGPU|GPU duration/i.test(msg)) {
    return 'A cota grátis de GPU deste Space acabou por hoje. Tente outro modelo, espere algumas horas ou informe um token gratuito do Hugging Face em Ajustes (dá mais cota). O "Relevo no aparelho" funciona sempre.';
  }
  if (/sleep|paused|building|not running|RUNTIME_ERROR|BUILD_ERROR|No GPU|space_status/i.test(msg)) {
    return 'Este Space está dormindo, pausado ou em manutenção agora. Tente outro modelo da lista ou mais tarde.';
  }
  if (/texgen|is not defined/i.test(msg)) return 'O servidor deste modelo está com a pintura de textura desligada agora. Tente de novo (o app pinta com a sua foto) ou use o Relevo 3D.';
  if (/queue.*full|too many|429/i.test(msg)) return 'A fila deste Space está cheia. Tente de novo em alguns minutos.';
  if (/metadata could not be loaded|Could not resolve app config|Could not get space status|Could not load|connection/i.test(msg)) {
    return 'Não foi possível conectar ao Space no Hugging Face. Verifique a internet; se ela estiver ok, o Space pode estar fora do ar ou ter mudado de endereço (dá para trocar em Ajustes) — ou tente outro modelo da lista.';
  }
  if (/Failed to fetch|NetworkError|network|ERR_|Load failed/i.test(msg)) return 'Sem conexão com o Hugging Face. Verifique a internet.';
  if (/not found|404|No endpoint|could not resolve/i.test(msg)) return 'Este modelo está fora do ar agora (o Space e as cópias dele não responderam). Escolha outro modelo da lista ou use o Relevo 3D, que funciona sempre.';
  if (/abort|cancel/i.test(msg)) return 'Cancelado.';
  return msg ? `O Space respondeu com erro: ${msg.slice(0, 220)}` : 'O Space não respondeu. Tente de novo.';
}

/** Deixa um pedido de texto bom para virar 3D (objeto único, centralizado, fundo limpo). */
export function prompt3D(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  return `${clean}, single object, centered, full view, isolated on plain white background, 3d render, soft studio lighting, high detail`;
}

/** Primeiro endpoint da lista que o Space tem (ou o primeiro, se a API não foi lida). */
export function pickEndpoint(api, endpoint) {
  const list = [].concat(endpoint);
  if (!api?.named_endpoints) return list[0];
  return list.find((e) => api.named_endpoints[e]) || null;
}

/** Erros em que vale tentar a próxima cópia do Space (fora do ar, endereço ou API mudou). */
export function isSpaceUnavailable(err) {
  const msg = String(err?.message || err || '');
  if (/quota|exceeded|ZeroGPU|GPU duration|abort|cancel/i.test(msg)) return false;
  return /sleep|paused|building|not running|RUNTIME_ERROR|BUILD_ERROR|metadata could not be loaded|Could not resolve app config|Could not get space status|not found|404|No endpoint|could not resolve|Failed to fetch|NetworkError|503|502/i.test(msg);
}

const abortError = () => Object.assign(new Error('Cancelado'), { name: 'AbortError' });

/** O Space está no ar, mas desligou esta função (ex.: "name 'texgen_worker' is not defined"). */
export function isFeatureUnavailable(err) {
  return /texgen|texture|paint|is not defined|not available|disabled/i.test(String(err?.message || err || ''));
}

/**
 * Roda um modelo da nuvem. Tenta, em ordem de preferência, cada endpoint do
 * passo final (ex.: com textura, depois só a forma) em cada Space da lista
 * (o oficial e as cópias). Cota esgotada ou cancelamento param na hora.
 * `connect(space)` devolve um cliente Gradio ({ view_api(), submit(endpoint, args) }).
 * @returns {Promise<{file:{url:string,ext:string}, space:string, textured:boolean}>}
 */
export async function runEngine({ engine, spaces, image, seed = rand(), connect, onStatus = () => {}, signal }) {
  const list = (spaces?.length ? spaces : engine.spaces || [engine.space]).filter((v, i, a) => v && a.indexOf(v) === i);
  const finalStep = engine.steps.find((st) => st.final);
  const tiers = [].concat(finalStep.endpoint);
  const clients = new Map(); // space → { client, api } | Error
  let lastErr = null;
  let announcedShape = false;

  async function open(space, n) {
    if (clients.has(space)) return clients.get(space);
    let entry;
    try {
      onStatus(n ? `Tentando a cópia ${space}…` : `Conectando ao Space ${space}…`);
      const client = await connect(space);
      let api = null;
      try { api = await client.view_api(); } catch { /* segue com os nomes conhecidos */ }
      entry = { client, api };
    } catch (err) {
      entry = err instanceof Error ? err : new Error(String(err));
    }
    clients.set(space, entry);
    return entry;
  }

  for (const [t, tierEndpoint] of tiers.entries()) {
    for (const [n, space] of list.entries()) {
      if (signal?.aborted) throw abortError();
      const entry = await open(space, n);
      if (entry instanceof Error) {
        if (entry.name === 'AbortError') throw abortError();
        lastErr = entry;
        if (!isSpaceUnavailable(entry)) throw entry;
        continue;
      }
      const { client, api } = entry;
      // Nesta rodada só vale o endpoint desta preferência.
      if (api?.named_endpoints && !api.named_endpoints[tierEndpoint]) continue;
      if (t > 0 && !announcedShape) {
        onStatus('A pintura de textura está desligada nos servidores grátis agora. Gerando só a forma; depois o app pinta com a sua foto…');
        announcedShape = true;
      }
      try {
        const ctx = { image, seed };
        let result = null;
        for (const step of engine.steps) {
          if (signal?.aborted) throw abortError();
          const endpoint = step.final ? tierEndpoint : pickEndpoint(api, step.endpoint);
          if (!endpoint) {
            if (step.optional) continue;
            throw new Error(`No endpoint ${[].concat(step.endpoint).join(' / ')} in ${space}`);
          }
          if (step.label) onStatus(`${t > 0 && step.final ? 'Gerando a forma 3D' : step.label}…`);
          const data = await runJob(client.submit(endpoint, fillParams(api?.named_endpoints?.[endpoint], step.args(ctx))), step, onStatus, signal);
          if (step.keep && data[0]) ctx[step.keep] = data[0];
          if (step.final) result = data;
        }
        const file = findModelFile(result);
        if (!file) throw new Error('O Space não devolveu um arquivo 3D.');
        return { file, space, textured: t === 0 };
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw abortError();
        lastErr = err;
        if (!isSpaceUnavailable(err) && !isFeatureUnavailable(err)) throw err;
      }
    }
  }
  throw lastErr || new Error('Nenhum Space respondeu.');
}

async function runJob(job, step, onStatus, signal) {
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
  return data;
}
