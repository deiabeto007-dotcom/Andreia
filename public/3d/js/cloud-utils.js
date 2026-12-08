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

export const CLOUD_ENGINES = [
  {
    id: 'trellis',
    name: 'TRELLIS',
    by: 'Microsoft · MIT',
    space: 'trellis-community/TRELLIS',
    note: 'Melhor qualidade: forma e textura coloridas. Leva de 1 a 3 minutos.',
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
    note: 'Rápido (segundos na GPU). Cores por vértice, menos detalhe.',
    steps: [
      { endpoint: '/preprocess', label: 'Recortando o fundo', args: ({ image }) => ({ input_image: image, do_remove_background: true, foreground_ratio: 0.85 }), keep: 'image' },
      { endpoint: '/generate', label: 'Gerando o modelo 3D', args: ({ image }) => ({ image, mc_resolution: 256 }), final: true },
    ],
  },
  {
    id: 'hunyuan',
    name: 'Hunyuan3D-2',
    by: 'Tencent · licença comunitária',
    space: 'tencent/Hunyuan3D-2',
    note: 'Forma muito detalhada (sem textura nesta etapa).',
    steps: [
      {
        endpoint: '/shape_generation', label: 'Gerando o modelo 3D',
        args: ({ image, seed }) => ({
          caption: '', image, steps: 30, guidance_scale: 5, seed, octree_resolution: 256,
          check_box_rembg: true, num_chunks: 8000, randomize_seed: false,
        }),
        final: true,
      },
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
      if (ext) found.push({ url: v.url, ext });
    }
    for (const k of ['value', 'data', 'file']) if (v[k] && typeof v[k] === 'object') walk(v[k], depth + 1);
  };
  walk(data);
  found.sort((a, b) => MODEL_EXT.indexOf(a.ext) - MODEL_EXT.indexOf(b.ext));
  return found[0] || null;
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
  if (/queue.*full|too many|429/i.test(msg)) return 'A fila deste Space está cheia. Tente de novo em alguns minutos.';
  if (/metadata could not be loaded|Could not resolve app config|Could not get space status|Could not load|connection/i.test(msg)) {
    return 'Não foi possível conectar ao Space no Hugging Face. Verifique a internet; se ela estiver ok, o Space pode estar fora do ar ou ter mudado de endereço (dá para trocar em Ajustes) — ou tente outro modelo da lista.';
  }
  if (/Failed to fetch|NetworkError|network|ERR_|Load failed/i.test(msg)) return 'Sem conexão com o Hugging Face. Verifique a internet.';
  if (/not found|404|No endpoint|could not resolve/i.test(msg)) return 'Este Space mudou de endereço ou de API. Em Ajustes você pode apontar para outro Space.';
  if (/abort|cancel/i.test(msg)) return 'Cancelado.';
  return msg ? `O Space respondeu com erro: ${msg.slice(0, 220)}` : 'O Space não respondeu. Tente de novo.';
}

/** Deixa um pedido de texto bom para virar 3D (objeto único, centralizado, fundo limpo). */
export function prompt3D(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  return `${clean}, single object, centered, full view, isolated on plain white background, 3d render, soft studio lighting, high detail`;
}
