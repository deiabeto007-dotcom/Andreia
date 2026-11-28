/** Utilitários de imagem (dimensões, miniaturas, redimensionamento). */

export const ASPECT_RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9', '2:3', '3:2'];

/**
 * Converte proporção em largura/altura múltiplas de 64, mantendo ~baseArea pixels.
 * @param {string} ratio ex.: "16:9"
 * @param {number} [base] lado de referência (1024 => ~1 megapixel)
 */
export function dimsForRatio(ratio, base = 1024) {
  const [w, h] = String(ratio).split(':').map(Number);
  if (!w || !h) return { width: base, height: base };
  const area = base * base;
  const width = Math.sqrt((area * w) / h);
  const height = width * (h / w);
  const snap = (v) => Math.max(256, Math.round(v / 64) * 64);
  return { width: snap(width), height: snap(height) };
}

export function ratioToCss(ratio) {
  const [w, h] = String(ratio).split(':').map(Number);
  return w && h ? `${w} / ${h}` : '1 / 1';
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    img.src = src;
  });
}

export async function blobToImage(blob) {
  const url = URL.createObjectURL(blob);
  try { return await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export function canvasToBlob(canvas, type = 'image/png', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar imagem.'))), type, quality);
  });
}

/** Reduz a imagem para que o maior lado tenha no máximo `maxSide` px. */
export async function downscale(blob, maxSide = 1024, type = 'image/png') {
  const img = await blobToImage(blob);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale === 1 && blob.type === type) return { blob, width: img.naturalWidth, height: img.naturalHeight, scaled: false };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { blob: await canvasToBlob(canvas, type), width: canvas.width, height: canvas.height, scaled: scale < 1 };
}

/** Miniatura quadrada (recorte central) em WebP para a galeria. */
export async function makeThumbnail(blob, size = 320) {
  const img = await blobToImage(blob);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  try { return await canvasToBlob(canvas, 'image/webp', 0.8); } catch { return canvasToBlob(canvas, 'image/jpeg', 0.8); }
}

/** Converte RGBA (Uint8ClampedArray) em Blob PNG. */
export async function rgbaToBlob(data, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return canvasToBlob(canvas, 'image/png');
}

export function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}
