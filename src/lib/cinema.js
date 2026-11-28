/**
 * Modo Cinema — portado de `promptUtils.js` do projeto original (MIT,
 * Open Generative AI Contributors). Os mapas descrevem câmera, lente,
 * distância focal e abertura e são convertidos num prompt cinematográfico.
 * O prompt final fica em inglês porque os modelos de imagem entendem melhor.
 */

export const CAMERAS = [
  { id: 'modular8k', label: 'Digital modular 8K', desc: 'modular 8K digital cinema camera', img: 'modular_8k_digital.webp' },
  { id: 'fullframe', label: 'Cine digital full-frame', desc: 'full-frame digital cinema camera', img: 'full_frame_cine_digital.webp' },
  { id: '70mm', label: 'Filme 70 mm', desc: 'grand format 70mm film camera', img: 'grand_format_70mm_film.webp' },
  { id: 's35', label: 'Digital Super 35', desc: 'Super 35 studio digital camera', img: 'studio_digital_s35.webp' },
  { id: '16mm', label: 'Filme 16 mm clássico', desc: 'classic 16mm film camera', img: 'classic_16mm_film.webp' },
  { id: 'largeformat', label: 'Grande formato premium', desc: 'premium large-format digital cinema camera', img: 'premium_large_format_digital.webp' },
];

export const LENSES = [
  { id: 'modernprime', label: 'Prime moderna', desc: 'premium modern prime lens', img: 'premium_modern_prime.webp' },
  { id: 'anamorphic', label: 'Anamórfica clássica', desc: 'classic anamorphic lens', img: 'classic_anamorphic.webp' },
  { id: 'compactana', label: 'Anamórfica compacta', desc: 'compact anamorphic lens', img: 'compact_anamorphic.webp' },
  { id: 'tilt', label: 'Tilt criativa', desc: 'creative tilt lens effect', img: 'creative_tilt_lens.webp' },
  { id: 'macro', label: 'Macro extrema', desc: 'extreme macro lens', img: 'extreme_macro.webp' },
  { id: '70s', label: 'Prime anos 70', desc: '1970s cinema prime lens', img: '70s_cinema_prime.webp' },
  { id: 'warm', label: 'Prime quente', desc: 'warm-toned cinema prime lens', img: 'warm_cinema_prime.webp' },
  { id: 'swirl', label: 'Bokeh em espiral', desc: 'swirl bokeh portrait lens', img: 'swirl_bokeh_portrait.webp' },
  { id: 'vintage', label: 'Prime vintage', desc: 'vintage prime lens', img: 'vintage_prime.webp' },
  { id: 'halation', label: 'Difusão halation', desc: 'halation diffusion filter', img: 'halation_diffusion.webp' },
  { id: 'clinical', label: 'Prime ultranítida', desc: 'ultra-sharp clinical prime lens', img: 'clinical_sharp_prime.webp' },
];

export const FOCALS = [
  { value: 8, desc: 'ultra-wide perspective' },
  { value: 14, desc: 'wide-angle perspective' },
  { value: 24, desc: 'wide-angle dynamic perspective' },
  { value: 35, desc: 'natural cinematic perspective' },
  { value: 50, desc: 'standard portrait perspective' },
  { value: 85, desc: 'classic portrait perspective' },
];

export const APERTURES = [
  { value: 'f/1.4', desc: 'shallow depth of field, creamy bokeh', img: 'f_1_4.webp' },
  { value: 'f/4', desc: 'balanced depth of field', img: 'f_4.webp' },
  { value: 'f/11', desc: 'deep focus clarity, sharp foreground to background', img: 'f_11.webp' },
];

export const DEFAULT_CINEMA = Object.freeze({ camera: 'fullframe', lens: 'modernprime', focal: 35, aperture: 'f/4' });

/**
 * Monta o prompt cinematográfico (equivalente ao `buildNanoBananaPrompt` original).
 * @param {string} basePrompt
 * @param {{camera:string, lens:string, focal:number, aperture:string}} opts
 */
export function buildCinemaPrompt(basePrompt, opts = DEFAULT_CINEMA) {
  const camera = CAMERAS.find((c) => c.id === opts.camera);
  const lens = LENSES.find((l) => l.id === opts.lens);
  const focal = FOCALS.find((f) => f.value === Number(opts.focal));
  const aperture = APERTURES.find((a) => a.value === opts.aperture);
  const parts = [
    String(basePrompt || '').trim(),
    camera && `shot on a ${camera.desc}`,
    lens && `using a ${lens.desc} at ${opts.focal}mm${focal ? ` (${focal.desc})` : ''}`,
    aperture && `aperture ${aperture.value}`,
    aperture?.desc,
    'cinematic lighting',
    'natural color science',
    'high dynamic range',
    'professional photography, ultra-detailed, 8K resolution',
  ];
  return parts.filter((p) => p && String(p).trim()).join(', ');
}
