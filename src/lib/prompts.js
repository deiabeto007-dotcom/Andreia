/**
 * Atalhos de prompt, estilos e melhorador offline.
 * Baseado em ENHANCE_TAGS/QUICK_PROMPTS do original, ampliado e traduzido.
 */

export const QUICK_PROMPTS = [
  { id: 'portrait', pt: 'Retrato', en: 'Portrait', prompt: 'Professional portrait photograph, shallow depth of field, soft studio lighting, 85mm lens' },
  { id: 'landscape', pt: 'Paisagem', en: 'Landscape', prompt: 'Breathtaking landscape photograph, golden hour, wide angle, dramatic clouds, 4K' },
  { id: 'product', pt: 'Produto', en: 'Product', prompt: 'Commercial product photography, clean white background, studio lighting, professional' },
  { id: 'fantasy', pt: 'Fantasia', en: 'Fantasy', prompt: 'Epic fantasy scene, magical atmosphere, volumetric lighting, highly detailed, concept art' },
  { id: 'scifi', pt: 'Ficção científica', en: 'Sci-Fi', prompt: 'Futuristic sci-fi environment, neon lights, cyberpunk city, rain reflections, cinematic' },
  { id: 'food', pt: 'Comida', en: 'Food', prompt: 'Professional food photography, appetizing, warm lighting, shallow depth of field, editorial' },
  { id: 'architecture', pt: 'Arquitetura', en: 'Architecture', prompt: 'Architectural photography, dramatic angles, clean lines, modern design, professional' },
  { id: 'fashion', pt: 'Moda', en: 'Fashion', prompt: 'High fashion editorial, avant-garde styling, studio lighting, magazine aesthetic, professional' },
  { id: 'logo', pt: 'Logotipo', en: 'Logo', prompt: 'Minimalist flat vector logo, simple geometric shapes, bold colors, white background, centered' },
  { id: 'sticker', pt: 'Adesivo', en: 'Sticker', prompt: 'Cute die-cut sticker illustration, thick white border, vibrant colors, simple background' },
];

export const STYLES = [
  { id: 'none', pt: 'Nenhum', en: 'None', suffix: '' },
  { id: 'photo', pt: 'Fotorrealista', en: 'Photorealistic', suffix: 'photorealistic, natural lighting, high detail, sharp focus' },
  { id: 'cinematic', pt: 'Cinematográfico', en: 'Cinematic', suffix: 'cinematic still, dramatic lighting, film grain, anamorphic' },
  { id: 'anime', pt: 'Anime', en: 'Anime', suffix: 'anime style, cel shading, vibrant colors, detailed background' },
  { id: 'watercolor', pt: 'Aquarela', en: 'Watercolor', suffix: 'watercolor painting, soft edges, paper texture, delicate washes' },
  { id: 'oil', pt: 'Pintura a óleo', en: 'Oil painting', suffix: 'oil painting, visible brush strokes, rich colors, classical composition' },
  { id: 'digital', pt: 'Arte digital', en: 'Digital art', suffix: 'digital art, concept art, highly detailed, trending artstation style' },
  { id: '3d', pt: 'Render 3D', en: '3D render', suffix: '3D render, octane render, soft global illumination, high detail' },
  { id: 'pixel', pt: 'Pixel art', en: 'Pixel art', suffix: 'pixel art, 16-bit, retro game style, limited palette' },
  { id: 'cyberpunk', pt: 'Cyberpunk', en: 'Cyberpunk', suffix: 'cyberpunk aesthetic, neon glow, rainy night, high contrast' },
  { id: 'sketch', pt: 'Esboço a lápis', en: 'Pencil sketch', suffix: 'pencil sketch, graphite, cross-hatching, white paper' },
  { id: 'cordel', pt: 'Xilogravura (cordel)', en: 'Woodcut', suffix: 'woodcut print, Brazilian cordel literature style, black and white, bold carved lines' },
];

export const ENHANCE_TAGS = {
  quality: ['professional photography', 'ultra-detailed', 'high resolution', 'high dynamic range', 'award-winning'],
  lighting: ['cinematic lighting', 'golden hour', 'dramatic studio lighting', 'soft diffused light', 'volumetric rays'],
  mood: ['moody atmosphere', 'serene and peaceful', 'epic and dramatic', 'warm and cozy', 'dark and mysterious'],
};

const RANDOM_SUBJECTS = [
  'a lighthouse on a cliff during a storm',
  'a cozy reading nook with a sleeping cat',
  'a floating island with waterfalls above the clouds',
  'a street market in Salvador at sunset, colorful colonial houses',
  'an astronaut tending a garden on Mars',
  'a hummingbird made of stained glass',
  'a tiny dragon drinking coffee on a windowsill',
  'the Amazon rainforest at dawn, mist between giant trees',
  'a retro diner on a desert highway at night',
  'a jangada sailing boat on a turquoise sea in Ceará',
];

export function randomPrompt(rand = Math.random) {
  const subject = RANDOM_SUBJECTS[Math.floor(rand() * RANDOM_SUBJECTS.length)];
  const light = ENHANCE_TAGS.lighting[Math.floor(rand() * ENHANCE_TAGS.lighting.length)];
  return `${subject}, ${light}, highly detailed`;
}

/** Aplica um estilo ao prompt. */
export function applyStyle(prompt, styleId) {
  const style = STYLES.find((s) => s.id === styleId);
  const base = String(prompt || '').trim();
  if (!style || !style.suffix) return base;
  return base ? `${base}, ${style.suffix}` : style.suffix;
}

/** Melhorador offline (sem IA): acrescenta etiquetas de qualidade que faltam. */
export function enhanceOffline(prompt) {
  const base = String(prompt || '').trim();
  if (!base) return base;
  const lower = base.toLowerCase();
  const extra = [];
  if (!/(detail|detalh)/.test(lower)) extra.push('highly detailed');
  if (!/(light|luz|ilumina)/.test(lower)) extra.push('beautiful lighting');
  if (!/(composition|composi)/.test(lower)) extra.push('balanced composition');
  if (!/(sharp|nítid)/.test(lower)) extra.push('sharp focus');
  return extra.length ? `${base}, ${extra.join(', ')}` : base;
}

/** Instrução de sistema para o melhorador de prompt via LLM. */
export const PROMPT_ENGINEER_SYSTEM = [
  'You are an expert prompt engineer for text-to-image models (FLUX, Stable Diffusion).',
  'Rewrite the user idea as ONE vivid English prompt of at most 70 words: subject, setting,',
  'composition, lighting, style, mood and quality cues, comma-separated.',
  'If the idea is in Portuguese or another language, translate it. Reply with the prompt only,',
  'no quotes, no explanations.',
].join(' ');

/** Limpa a resposta do LLM (remove aspas, prefixos como "Prompt:"). */
export function cleanLlmPrompt(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*(prompt|enhanced prompt)\s*:\s*/i, '')
    .replace(/^["'“”\s]+|["'“”\s]+$/g, '')
    .split('\n').filter(Boolean)[0]?.trim() || '';
}
