/**
 * "Pintar com a foto": projeta a foto de frente sobre um modelo 3D sem cores.
 * Funções puras (testáveis no Node): achar o objeto na foto e calcular a cor
 * de cada vértice.
 */

/** Direções de "frente" possíveis (o modelo pode vir virado para qualquer lado). */
export const FRONTS = [
  { id: '+z', dir: [0, 0, 1] },
  { id: '+x', dir: [1, 0, 0] },
  { id: '-z', dir: [0, 0, -1] },
  { id: '-x', dir: [-1, 0, 0] },
];

export const nextFront = (id) => FRONTS[(FRONTS.findIndex((f) => f.id === id) + 1) % FRONTS.length].id;

/**
 * Caixa (0..1) do objeto principal da foto, supondo fundo liso: estima a cor do
 * fundo pela borda e marca o que é diferente dela. Fundo "bagunçado" → foto inteira.
 */
export function subjectBox(rgba, w, h, { threshold = 48 } = {}) {
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  const med = [0, 1, 2].map((c) => {
    const v = border.map((i) => rgba[i * 4 + c]).sort((a, b) => a - b);
    return v[v.length >> 1];
  });
  const isFg = (i) => rgba[i * 4 + 3] > 127 && Math.hypot(rgba[i * 4] - med[0], rgba[i * 4 + 1] - med[1], rgba[i * 4 + 2] - med[2]) > threshold;
  const cols = new Uint32Array(w), rows = new Uint32Array(h);
  let total = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isFg(y * w + x)) { cols[x]++; rows[y]++; total++; }
  const full = { x0: 0, y0: 0, x1: 1, y1: 1 };
  if (total < w * h * 0.02 || total > w * h * 0.97) return full;
  const minCol = Math.max(1, h * 0.03), minRow = Math.max(1, w * 0.03);
  let x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1;
  while (x0 < x1 && cols[x0] < minCol) x0++;
  while (x1 > x0 && cols[x1] < minCol) x1--;
  while (y0 < y1 && rows[y0] < minRow) y0++;
  while (y1 > y0 && rows[y1] < minRow) y1--;
  if (x1 - x0 < w * 0.1 || y1 - y0 < h * 0.1) return full;
  return { x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h };
}

/** Cor média (0..1) da região do objeto na foto. */
export function averageColor(rgba, w, h, box) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = Math.floor(box.y0 * h); y < Math.ceil(box.y1 * h); y++) {
    for (let x = Math.floor(box.x0 * w); x < Math.ceil(box.x1 * w); x++) {
      const i = (y * w + x) * 4;
      r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
    }
  }
  return n ? [r / n / 255, g / n / 255, b / n / 255] : [0.7, 0.7, 0.7];
}

/** Inteiro dentro de [lo, hi) (limites em pixels, não inteiros). */
const clampInt = (v, lo, hi) => Math.min(Math.ceil(hi) - 1, Math.max(Math.floor(lo), v));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Eixos da projeção: quem olha o modelo pela frente `dir` vê `right` para a
 * direita e `up` (+Y) para cima.
 */
export function projectionAxes(frontId) {
  const dir = (FRONTS.find((f) => f.id === frontId) || FRONTS[0]).dir;
  const up = [0, 1, 0];
  return { dir, up, right: cross(up, dir) };
}

/**
 * Cores (sRGB 0..1, 3 por vértice) projetando a foto.
 * @param {{positions:Float32Array, normals:Float32Array}[]} parts posições/normais em coordenadas do mundo
 * @param {{rgba:Uint8ClampedArray|Uint8Array, w:number, h:number}} photo
 * @param {{front?:string, mirror?:boolean}} o
 * @returns {Float32Array[]} uma lista de cores por parte
 */
export function projectColors(parts, photo, { front = '+z', mirror = false } = {}) {
  const { dir, up, right } = projectionAxes(front);
  let rMin = Infinity, rMax = -Infinity, uMin = Infinity, uMax = -Infinity;
  for (const { positions } of parts) {
    for (let i = 0; i < positions.length; i += 3) {
      const p = [positions[i], positions[i + 1], positions[i + 2]];
      const r = dot(p, right), u = dot(p, up);
      if (r < rMin) rMin = r; if (r > rMax) rMax = r;
      if (u < uMin) uMin = u; if (u > uMax) uMax = u;
    }
  }
  const box = subjectBox(photo.rgba, photo.w, photo.h);
  const avg = averageColor(photo.rgba, photo.w, photo.h, box).map((c) => c * 0.85);
  const rSpan = rMax - rMin || 1, uSpan = uMax - uMin || 1;
  return parts.map(({ positions, normals }) => {
    const out = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 3) {
      const p = [positions[i], positions[i + 1], positions[i + 2]];
      let s = (dot(p, right) - rMin) / rSpan;
      if (mirror) s = 1 - s;
      const t = (dot(p, up) - uMin) / uSpan; // 0 = embaixo
      const px = clampInt(Math.floor((box.x0 + s * (box.x1 - box.x0)) * photo.w), box.x0 * photo.w, box.x1 * photo.w);
      const py = clampInt(Math.floor((box.y1 - t * (box.y1 - box.y0)) * photo.h), box.y0 * photo.h, box.y1 * photo.h);
      const k = (py * photo.w + px) * 4;
      const n = normals ? [normals[i], normals[i + 1], normals[i + 2]] : dir;
      // De frente: cor da foto. De lado/de costas: vai para a cor média.
      const wgt = Math.min(1, Math.max(0, (dot(n, dir) + 0.05) / 0.45));
      for (let c = 0; c < 3; c++) out[i + c] = wgt * (photo.rgba[k + c] / 255) + (1 - wgt) * avg[c];
    }
    return out;
  });
}
