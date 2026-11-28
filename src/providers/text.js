/**
 * Motores de texto (chat):
 *  - webllm: LLM rodando no aparelho via WebGPU (privado, offline após o download).
 *  - horde: AI Horde (oai.aihorde.net), rede comunitária gratuita, sem cadastro.
 *  - openai: qualquer servidor compatível com a API OpenAI — Ollama, llama.cpp,
 *    LM Studio, vLLM… (ex.: Ollama no Termux: http://127.0.0.1:11434/v1).
 */
import { readChatStream } from '../lib/sse.js';
import { validateEndpoint, joinUrl } from '../lib/url.js';

export const WEBLLM_MODELS = [
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 · 1.5B', size: '~1,0 GB', note: 'recommended' },
  { id: 'Qwen3-1.7B-q4f16_1-MLC', label: 'Qwen 3 · 1.7B (raciocínio)', size: '~1,1 GB' },
  { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 · 3B', size: '~1,8 GB' },
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 · 3B', size: '~1,9 GB' },
  { id: 'gemma-2-2b-it-q4f16_1-MLC', label: 'Gemma 2 · 2B', size: '~1,5 GB' },
  { id: 'Phi-3.5-mini-instruct-q4f16_1-MLC', label: 'Phi 3.5 mini · 3.8B', size: '~2,2 GB' },
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 · 1B', size: '~0,7 GB' },
  { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 · 0.5B (ultrarrápido)', size: '~0,4 GB' },
];

export const SYSTEM_PRESETS = {
  assistant: 'Você é o Faísca, um assistente útil, preciso e gentil. Responda no idioma do usuário (padrão: português do Brasil), de forma clara e organizada. Se não souber algo, diga que não sabe.',
  writer: 'Você é um escritor criativo brasileiro. Escreva textos originais, envolventes e bem estruturados, adaptando tom e estilo ao pedido.',
  prompt: 'You are an expert prompt engineer for image generation models. For each idea, answer with one detailed English prompt (subject, setting, composition, lighting, style, mood), then a one-line explanation in Portuguese.',
  translator: 'Você é um tradutor profissional. Traduza o texto do usuário com fidelidade e naturalidade. Se ele estiver em português, traduza para inglês; caso contrário, para português do Brasil. Responda apenas com a tradução.',
  teacher: 'Você é um professor paciente. Explique conceitos passo a passo, com exemplos simples do dia a dia, e termine com uma pergunta curta para verificar o entendimento.',
  coder: 'Você é um engenheiro de software sênior. Responda com código correto e comentado, explique decisões brevemente e aponte riscos de segurança.',
};

/** Remove blocos de raciocínio <think> (Qwen3 e similares) para exibição. */
export function stripThinking(text) {
  const s = String(text || '');
  const cleaned = s.replace(/<think>[\s\S]*?<\/think>\s*/g, '');
  const open = cleaned.indexOf('<think>');
  return { text: open >= 0 ? cleaned.slice(0, open) : cleaned, thinking: open >= 0 };
}

/* ------------------------------- WebLLM ------------------------------- */

let engine = null;
let engineModel = null;
let enginePromise = null;

async function getEngine(modelId, onProgress) {
  if (engine && engineModel === modelId) return engine;
  if (enginePromise) await enginePromise.catch(() => {});
  enginePromise = (async () => {
    const webllm = await import('@mlc-ai/web-llm');
    const initProgressCallback = (r) => onProgress?.({ stage: 'download', progress: (r.progress || 0) * 100, text: r.text });
    if (!engine) {
      const worker = new Worker(new URL('../workers/webllm.worker.js', import.meta.url), { type: 'module' });
      engine = await webllm.CreateWebWorkerMLCEngine(worker, modelId, { initProgressCallback });
    } else {
      engine.setInitProgressCallback?.(initProgressCallback);
      await engine.reload(modelId);
    }
    engineModel = modelId;
    onProgress?.({ stage: 'ready' });
    return engine;
  })();
  try {
    return await enginePromise;
  } catch (err) {
    engine = null;
    engineModel = null;
    throw err;
  } finally {
    enginePromise = null;
  }
}

export function webllmLoadedModel() { return engineModel; }

export async function unloadWebLLM() {
  try { await engine?.unload(); } catch { /* ignore */ }
  engine = null;
  engineModel = null;
}

export async function isWebLLMCached(modelId) {
  try {
    const webllm = await import('@mlc-ai/web-llm');
    return await webllm.hasModelInCache(modelId);
  } catch { return false; }
}

async function chatWebLLM({ messages, temperature, signal, onToken, onProgress }, settings) {
  if (!navigator.gpu) throw Object.assign(new Error('WebGPU indisponível: use o motor em nuvem gratuito ou um servidor local.'), { code: 'NO_WEBGPU' });
  const eng = await getEngine(settings.webllmModel, onProgress);
  onProgress?.({ stage: 'running' });
  const onAbort = () => eng.interruptGenerate();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const stream = await eng.chat.completions.create({ messages, temperature, stream: true });
    let full = '';
    for await (const chunk of stream) {
      const piece = chunk.choices?.[0]?.delta?.content || '';
      if (piece) { full += piece; onToken?.(piece); }
      if (signal?.aborted) break;
    }
    return full;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

/* ------------------------- APIs compatíveis OpenAI ---------------------- */

async function postChat(url, body, { headers = {}, signal, onToken }) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
      referrerPolicy: 'no-referrer',
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('Não foi possível conectar. Verifique a internet ou se o servidor está ativo (e com CORS liberado).');
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 160);
    if (res.status === 429) throw new Error('Limite do serviço gratuito atingido. Aguarde um pouco e tente novamente.');
    if (res.status === 401 || res.status === 403) throw new Error('Acesso negado pelo servidor (verifique a chave opcional nos Ajustes).');
    throw new Error(`Erro do servidor (HTTP ${res.status}) ${detail}`.trim());
  }
  return readChatStream(res, onToken);
}

export const HORDE_OAI = 'https://oai.aihorde.net/v1';
export const CHAT_ENGINES = ['webllm', 'horde', 'openai'];

/** Normaliza motores salvos em versões antigas (ex.: "pollinations"). */
export function normalizeChatEngine(engine) {
  return CHAT_ENGINES.includes(engine) ? engine : 'horde';
}

let hordeModelsCache = { at: 0, list: [] };

/** Lista modelos de texto disponíveis agora na AI Horde (com cache de 5 min). */
export async function listHordeTextModels(settings, { force = false } = {}) {
  if (!force && hordeModelsCache.list.length && Date.now() - hordeModelsCache.at < 5 * 60_000) return hordeModelsCache.list;
  const headers = settings?.hordeKey ? { Authorization: `Bearer ${settings.hordeKey}` } : {};
  const res = await fetch(`${HORDE_OAI}/models`, { headers, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const list = (json.data || []).map((m) => m.id).filter(Boolean);
  hordeModelsCache = { at: Date.now(), list };
  return list;
}

async function chatHorde({ messages, temperature, signal, onToken, onProgress }, settings) {
  const key = (settings.hordeKey || '').trim();
  let model = settings.hordeTextModel;
  if (!model) {
    onProgress?.({ stage: 'queue' });
    const list = await listHordeTextModels(settings).catch(() => []);
    if (!list.length) throw new Error('Nenhum modelo de texto online na AI Horde agora. Tente em alguns minutos ou use o modelo no aparelho.');
    [model] = list;
  }
  onProgress?.({ stage: 'queue', model });
  const headers = key ? { Authorization: `Bearer ${key}` } : {};
  return postChat(`${HORDE_OAI}/chat/completions`, {
    model,
    messages,
    temperature: Math.min(2, temperature ?? 0.7),
    max_tokens: 512,
    stream: true,
  }, { headers, signal, onToken });
}

async function chatOpenAI({ messages, temperature, signal, onToken }, settings) {
  const check = validateEndpoint(settings.openaiUrl);
  if (!check.ok) throw new Error('Endereço do servidor inválido. Use http://127.0.0.1:11434/v1 (Ollama) ou um endereço HTTPS.');
  const headers = settings.openaiKey ? { Authorization: `Bearer ${settings.openaiKey}` } : {};
  return postChat(joinUrl(check.url, 'chat/completions'), { model: settings.openaiModel, messages, temperature, stream: true }, { headers, signal, onToken });
}

/** Lista modelos de um servidor compatível OpenAI (botão "Testar conexão"). */
export async function listOpenAIModels(settings) {
  const check = validateEndpoint(settings.openaiUrl);
  if (!check.ok) throw new Error('Endereço inválido.');
  const headers = settings.openaiKey ? { Authorization: `Bearer ${settings.openaiKey}` } : {};
  const res = await fetch(joinUrl(check.url, 'models'), { headers, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  return (json.data || json.models || []).map((m) => m.id || m.name).filter(Boolean);
}

/**
 * Envia uma conversa e recebe a resposta em streaming.
 * @param {'webllm'|'horde'|'openai'} engineId
 * @param {{messages:{role:string,content:string}[], temperature?:number, signal?:AbortSignal, onToken?:Function, onProgress?:Function}} opts
 */
export async function chat(engineId, opts, settings) {
  if (engineId === 'webllm') return chatWebLLM(opts, settings);
  if (engineId === 'openai') return chatOpenAI(opts, settings);
  return chatHorde(opts, settings);
}

/** Pergunta única, sem streaming visível (ex.: melhorar prompt). */
export async function complete(engineId, system, user, settings, signal) {
  const text = await chat(engineId, {
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 0.7,
    signal,
  }, settings);
  return stripThinking(text).text.trim();
}
