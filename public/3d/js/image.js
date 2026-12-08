/**
 * Fotos: abrir, reduzir, ler pixels e estimar profundidade no aparelho.
 */
import { luminance, channel } from './mesh.js';

/** Abre uma imagem (respeitando a rotação da câmera) como canvas com lado maior ≤ maxSide. */
export async function loadImageCanvas(blob, maxSide = 1024) {
  let src;
  try {
    src = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    src = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível abrir esta imagem.')); };
      img.src = url;
    });
  }
  const w = src.width, hgt = src.height;
  if (!w || !hgt) throw new Error('Imagem vazia.');
  const k = Math.min(1, maxSide / Math.max(w, hgt));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(hgt * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  src.close?.();
  return c;
}

/** Pixels RGBA de um canvas reamostrado para w×h. */
export function sample(canvas, w, h, { background = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

export const toBlob = (canvas, type = 'image/png', q = 0.92) => new Promise((res) => canvas.toBlob(res, type, q));

/** Campo de brilho 0..1 (rápido, sem internet). */
export function brightnessField(canvas, w, h) {
  return luminance(sample(canvas, w, h), w, h);
}

/* ---------- Profundidade com IA (Depth Anything V2) ---------- */

let worker = null;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./depth.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    if (e.data.type === 'progress') p.onProgress?.(e.data);
    else if (e.data.type === 'done') { pending.delete(e.data.id); p.resolve(e.data); }
    else if (e.data.type === 'error') { pending.delete(e.data.id); p.reject(new Error(e.data.message)); }
  };
  worker.onerror = (e) => {
    e.preventDefault?.();
    for (const p of pending.values()) p.reject(new Error('A IA de profundidade não carregou (sem internet na primeira vez?).'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/**
 * Mapa de profundidade como canvas em tons de cinza (claro = perto).
 * Na primeira vez baixa o modelo (~27 MB).
 */
export async function depthCanvas(canvas, { onProgress } = {}) {
  const blob = await toBlob(canvas, 'image/jpeg', 0.92);
  const id = ++seq;
  const out = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ id, blob });
  });
  const { data, width, height, channels } = out;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const v = data[i * (channels || 1)];
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
  return c;
}

/** Campo 0..1 de um canvas de profundidade reamostrado para w×h. */
export function depthField(depth, w, h) {
  return channel(sample(depth, w, h), w, h);
}
