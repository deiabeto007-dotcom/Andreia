/** Matemática do SD-Turbo (separada do worker para poder ser testada). */

export const SIGMA_MAX = 14.6146; // sigma do timestep 999 (scheduler Euler, betas scaled_linear)
export const VAE_SCALE = 0.18215;
export const BOS = 49406;
export const EOS = 49407;
export const PAD = 0; // SD 2.x usa "!" (id 0) como padding
export const MAX_LEN = 77;

/** Garante BOS/EOS, trunca em 77 tokens e completa com padding. */
export function prepareClipIds(ids) {
  let body = Array.from(ids, Number).filter((x) => x !== BOS && x !== EOS);
  body = body.slice(0, MAX_LEN - 2);
  const out = [BOS, ...body, EOS];
  while (out.length < MAX_LEN) out.push(PAD);
  return out;
}

/** PRNG determinístico (mulberry32) — mesma semente => mesma imagem. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ruído gaussiano (Box-Muller) multiplicado por sigma. */
export function randnLatents(shape, sigma, seed = Date.now()) {
  const size = shape.reduce((a, b) => a * b, 1);
  const rand = mulberry32(seed);
  const out = new Float32Array(size);
  for (let i = 0; i < size; i += 2) {
    const u = Math.max(rand(), 1e-12);
    const v = rand();
    const mag = Math.sqrt(-2 * Math.log(u));
    out[i] = mag * Math.cos(2 * Math.PI * v) * sigma;
    if (i + 1 < size) out[i + 1] = mag * Math.sin(2 * Math.PI * v) * sigma;
  }
  return out;
}

export function scaleModelInput(latent, sigma) {
  const k = 1 / Math.sqrt(sigma * sigma + 1);
  const out = new Float32Array(latent.length);
  for (let i = 0; i < latent.length; i++) out[i] = latent[i] * k;
  return out;
}

/** Um passo de Euler de sigma até 0 = amostra prevista (predição epsilon). */
export function eulerSingleStep(noisePred, latent, sigma) {
  const out = new Float32Array(latent.length);
  for (let i = 0; i < latent.length; i++) out[i] = latent[i] - sigma * noisePred[i];
  return out;
}

/** Converte a saída do VAE ([1,3,H,W] em [-1,1]) em pixels RGBA. */
export function latentToRgba(sample, width, height) {
  const plane = width * height;
  const out = new Uint8ClampedArray(plane * 4);
  for (let p = 0; p < plane; p++) {
    for (let c = 0; c < 3; c++) {
      out[p * 4 + c] = Math.round((sample[c * plane + p] / 2 + 0.5) * 255);
    }
    out[p * 4 + 3] = 255;
  }
  return out;
}
