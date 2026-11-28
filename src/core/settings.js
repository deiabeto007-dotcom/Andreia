/**
 * Configurações do usuário (persistidas no localStorage do aparelho).
 * Nada aqui é enviado a servidores — chaves opcionais ficam só no dispositivo.
 */
const KEY = 'faisca.settings';

export const DEFAULTS = Object.freeze({
  theme: 'auto', // auto | dark | light
  locale: 'pt',
  autoSave: true, // salvar gerações na galeria
  // Imagem
  imageEngine: 'pollinations', // pollinations | webgpu | a1111
  imageModel: 'flux',
  imageRatio: '1:1',
  pollinationsImageUrl: 'https://image.pollinations.ai',
  pollinationsToken: '',
  a1111Url: 'http://127.0.0.1:7860',
  // Texto
  chatEngine: 'webllm', // webllm | pollinations | openai
  webllmModel: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
  pollinationsTextUrl: 'https://text.pollinations.ai/openai',
  pollinationsTextModel: 'openai',
  openaiUrl: 'http://127.0.0.1:11434/v1',
  openaiModel: 'llama3.2:3b',
  openaiKey: '',
  systemPreset: 'assistant',
  temperature: 0.7,
  // Voz
  whisperModel: 'onnx-community/whisper-base',
  ttsVoice: '',
  ttsRate: 1,
  ttsPitch: 1,
});

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...sanitize(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Aceita apenas chaves conhecidas e com o mesmo tipo do padrão. */
export function sanitize(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    if (k in DEFAULTS && typeof v === typeof DEFAULTS[k]) out[k] = v;
  }
  return out;
}

export function getSettings() { return state; }
export function get(key) { return state[key]; }

export function set(patch) {
  state = { ...state, ...sanitize(patch) };
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(state)); } catch { /* cota cheia / modo privado */ }
  for (const fn of listeners) fn(state, patch);
}

export function reset() {
  state = { ...DEFAULTS };
  try { globalThis.localStorage?.removeItem(KEY); } catch { /* ignore */ }
  for (const fn of listeners) fn(state, state);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Reaplica o estado do armazenamento (usado em testes). */
export function _reload() { state = load(); }
