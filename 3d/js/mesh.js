/**
 * Geometria pura do Faísca 3D (sem DOM e sem three.js — testável no Node).
 *
 * Transforma um "campo de alturas" (uma grade W×H de números) num SÓLIDO
 * fechado (estanque), pronto para impressão 3D: superfície de cima em relevo,
 * paredes laterais e fundo plano. Unidades em milímetros; X/Y é o plano da
 * imagem e Z aponta para cima (para fora da imagem).
 */

/** Luminância (0..1) de um buffer RGBA. Pixels transparentes contam como fundo (0). */
export function luminance(rgba, w, h, { alphaAsBackground = true } = {}) {
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2], a = rgba[i * 4 + 3];
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    out[i] = alphaAsBackground && a < 128 ? 0 : l;
  }
  return out;
}

/** Primeiro canal de um buffer RGBA como campo 0..1 (ex.: mapa de profundidade em tons de cinza). */
export function channel(rgba, w, h) {
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = rgba[i * 4] / 255;
  return out;
}

/** Desfoque de caixa 3×3 repetido `passes` vezes (suaviza ruído do relevo). */
export function blur(field, w, h, passes = 1) {
  let src = Float32Array.from(field);
  let dst = new Float32Array(w * h);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            sum += src[yy * w + xx];
            n++;
          }
        }
        dst[y * w + x] = sum / n;
      }
    }
    [src, dst] = [dst, src];
  }
  return src;
}

/** Reescala o campo para 0..1 (campo constante vira zeros). */
export function normalize(field) {
  let min = Infinity, max = -Infinity;
  for (const v of field) { if (v < min) min = v; if (v > max) max = v; }
  const out = new Float32Array(field.length);
  const span = max - min;
  if (!(span > 1e-9)) return out;
  for (let i = 0; i < field.length; i++) out[i] = (field[i] - min) / span;
  return out;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * Alturas de um RELEVO (mm, acima da base).
 * @param {Float32Array} field 0..1 (1 = mais perto / mais alto)
 * @param {{height?:number, invert?:boolean, cutoff?:number, smooth?:number, gamma?:number}} o
 *  cutoff: tudo abaixo deste nível (0..1) vira fundo plano — "recortar o fundo".
 */
export function reliefHeights(field, w, h, { height = 6, invert = false, cutoff = 0, smooth = 1, gamma = 1 } = {}) {
  let f = normalize(smooth > 0 ? blur(field, w, h, smooth) : field);
  const out = new Float32Array(w * h);
  const c = clamp01(cutoff);
  for (let i = 0; i < f.length; i++) {
    let v = invert ? 1 - f[i] : f[i];
    v = c > 0 ? (v <= c ? 0 : (v - c) / (1 - c)) : v;
    out[i] = Math.pow(clamp01(v), gamma) * height;
  }
  return out;
}

/**
 * Espessuras de uma LITOFANIA (mm): partes escuras da foto ficam grossas
 * (bloqueiam a luz) e as claras ficam finas. `frame` = largura da moldura em
 * células, com a espessura máxima.
 */
export function lithophaneHeights(lum, w, h, { min = 0.8, max = 3.2, frame = 0, smooth = 0 } = {}) {
  const f = smooth > 0 ? blur(lum, w, h, smooth) : lum;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      out[i] = edge < frame ? max : min + (1 - clamp01(f[i])) * (max - min);
    }
  }
  return out;
}

/** Ordem (anti-horária vista de +Z) dos índices de célula na borda da grade. */
export function boundaryRing(w, h) {
  const ring = [];
  for (let i = 0; i < w; i++) ring.push((h - 1) * w + i); // borda de baixo (y = 0), x crescente
  for (let j = h - 2; j >= 0; j--) ring.push(j * w + (w - 1)); // direita, subindo
  for (let i = w - 2; i >= 0; i--) ring.push(i); // topo, x decrescente
  for (let j = 1; j <= h - 2; j++) ring.push(j * w); // esquerda, descendo
  return ring;
}

/**
 * Monta o sólido fechado.
 * @param {Float32Array} heights alturas (mm) por célula, linha 0 = topo da imagem
 * @param {number} w colunas
 * @param {number} h linhas
 * @param {{width?:number, base?:number}} o width: largura total em mm; base: espessura do fundo (mm, > 0)
 * @returns {{top:{position:Float32Array,uv:Float32Array,index:Uint32Array}, sides:{position:Float32Array}, size:{x:number,y:number,z:number}}}
 *  `top` = superfície em relevo (indexada, com UV da imagem); `sides` = paredes + fundo (triângulos soltos).
 */
export function buildSolid(heights, w, h, { width = 100, base = 2 } = {}) {
  if (w < 2 || h < 2) throw new Error('A grade precisa ter ao menos 2×2 pontos.');
  if (heights.length !== w * h) throw new Error('Tamanho das alturas não confere com a grade.');
  const b = Math.max(0.2, base);
  const dx = width / (w - 1);
  const depth = dx * (h - 1);
  const px = (i) => i * dx;
  const py = (j) => (h - 1 - j) * dx;
  const pz = (k) => b + Math.max(0, heights[k] || 0);

  // Superfície de cima
  const position = new Float32Array(w * h * 3);
  const uv = new Float32Array(w * h * 2);
  let zmax = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      const z = pz(k);
      if (z > zmax) zmax = z;
      position.set([px(i), py(j), z], k * 3);
      uv.set([i / (w - 1), 1 - j / (h - 1)], k * 2);
    }
  }
  const index = new Uint32Array((w - 1) * (h - 1) * 6);
  let t = 0;
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = (j + 1) * w + i, bb = (j + 1) * w + i + 1, c = j * w + i + 1, d = j * w + i;
      index.set([a, bb, c, a, c, d], t);
      t += 6;
    }
  }

  // Paredes e fundo (triângulos soltos → normais retas, visual limpo)
  const ring = boundaryRing(w, h);
  const n = ring.length;
  const sides = new Float32Array((n * 2 + n) * 9);
  let s = 0;
  const tri = (ax, ay, az, bx, by, bz, cx, cy, cz) => { sides.set([ax, ay, az, bx, by, bz, cx, cy, cz], s); s += 9; };
  const cx = width / 2, cy = depth / 2;
  for (let e = 0; e < n; e++) {
    const p = ring[e], q = ring[(e + 1) % n];
    const xp = px(p % w), yp = py(Math.floor(p / w)), zp = pz(p);
    const xq = px(q % w), yq = py(Math.floor(q / w)), zq = pz(q);
    tri(xp, yp, 0, xq, yq, 0, xq, yq, zq); // parede (normal para fora)
    tri(xp, yp, 0, xq, yq, zq, xp, yp, zp);
    tri(cx, cy, 0, xq, yq, 0, xp, yp, 0); // fundo (normal para baixo)
  }
  return { top: { position, uv, index }, sides: { position: sides }, size: { x: width, y: depth, z: zmax } };
}

/**
 * Lista de triângulos [ax,ay,az,bx,by,bz,cx,cy,cz] de um sólido (para STL ou testes).
 */
export function solidTriangles(solid) {
  const { position, index } = solid.top;
  const out = new Float32Array(index.length * 3 + solid.sides.position.length);
  for (let i = 0; i < index.length; i++) out.set(position.subarray(index[i] * 3, index[i] * 3 + 3), i * 3);
  out.set(solid.sides.position, index.length * 3);
  return out;
}

/**
 * Confere se uma malha de triângulos é fechada e bem orientada: cada aresta
 * aparece exatamente uma vez em cada sentido. Devolve também o volume (mm³).
 */
export function checkClosed(tris) {
  const key = (o) => `${tris[o].toFixed(4)},${tris[o + 1].toFixed(4)},${tris[o + 2].toFixed(4)}`;
  const edges = new Map();
  let volume = 0;
  for (let o = 0; o < tris.length; o += 9) {
    const v = [key(o), key(o + 3), key(o + 6)];
    for (let e = 0; e < 3; e++) {
      const k = `${v[e]}|${v[(e + 1) % 3]}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.subarray(o, o + 9);
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  let open = 0;
  for (const [k, count] of edges) {
    const [a, b] = k.split('|');
    if (count !== 1 || edges.get(`${b}|${a}`) !== 1) open++;
  }
  return { closed: open === 0, openEdges: open, volume };
}

/** STL binário de uma lista de triângulos (normais calculadas). */
export function stlBinary(tris, header = 'Faisca 3D') {
  const count = tris.length / 9;
  const buf = new ArrayBuffer(84 + count * 50);
  const dv = new DataView(buf);
  for (let i = 0; i < Math.min(80, header.length); i++) dv.setUint8(i, header.charCodeAt(i) & 0x7f);
  dv.setUint32(80, count, true);
  let o = 84;
  for (let t = 0; t < tris.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.subarray(t, t + 9);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const v of [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz]) { dv.setFloat32(o, v, true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return buf;
}

/** Tamanho da grade para uma imagem w×h com o lado maior = `detail` pontos. */
export function gridSize(w, h, detail) {
  const d = Math.max(8, Math.round(detail));
  return w >= h
    ? { w: d, h: Math.max(2, Math.round((d * h) / w)) }
    : { w: Math.max(2, Math.round((d * w) / h)), h: d };
}

/** Nome de arquivo seguro a partir de um título. */
export function safeFileName(title, ext) {
  const base = String(title || 'modelo')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) || 'modelo';
  return `${base}.${ext}`;
}
