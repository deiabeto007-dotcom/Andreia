/**
 * Personagens humanos a partir dos modelos GLB fornecidos (People, vinish.dev, CC BY 4.0).
 * O modelo é preservado (malha, texturas do rosto/pele/cabelo, esqueleto, animações
 * Idle/Walk/Run). Por cima, vestes do século I costuradas ao próprio esqueleto
 * (pesos de pele calculados pela posição dos ossos), adereços de cabeça presos ao osso
 * Head e objetos nas mãos. Roupas modernas ficam sob as vestes (ocultas) e o calçado
 * vira couro de sandália.
 */
import * as THREE from 'three';
import { DERIVADAS, cor } from './paleta.js';
import { clonarAnimado, clonarEstatico, clipe, clonarDoElenco, clipesAdaptados, nomesElenco, COMPARTILHADOS } from './modelos.js';
import { parte, mesclar, Cil, Esf, Cx, Cone, MAT_VC } from './geo.js';
import { criarHalo } from './mundo.js';

const OCULTAR = /^(Denim|Tee_|Shirt_|Suit_|Tie_|Tights|Knit_|Cargo_|HiVis|Reflective|Scrubs_|Coat_|Leggings_|Camo|Olive_Drab|Steel|Strap_|Hat_|Helmet_)/;
const CALCADO = /^(Sneaker_|Sole_|Leather_)/;
const CABELO = /^Hair_/;
export const BASES_HOMEM = ['homem-a', 'homem-b', 'homem-c', 'homem-d'];
export const BASES_MULHER = ['mulher-a', 'mulher-b', 'mulher-c', 'mulher-d'];
// figurantes do elenco realista (os nomeados vêm de spec.humano)
const POVO_HOMEM = ['homem-jovem', 'homem-medio', 'homem-forte', 'homem-medio', 'homem-jovem'];
const POVO_MULHER = ['mulher', 'mulher-jovem', 'serva', 'mulher-jovem'];
const FEMININOS = new Set(['maria', 'madalena', 'serva', 'mulher', 'mulher-jovem', 'menina']);

/** Personagem do elenco realista para esta spec (ou null se o elenco não carregou). */
function escolherHumano(s) {
  const nomes = nomesElenco();
  if (!nomes.length) return null;
  if (s.humano && nomes.includes(s.humano)) return s.humano;
  const v = Math.abs(s.variante || 0);
  if (s.crianca) return s.mulher ? 'menina' : 'menino';
  if (!s.mulher && (s.cabelo === 'grisalho' || s.barba === 'grisalho')) return 'anciao';
  const lista = s.mulher ? POVO_MULHER : POVO_HOMEM;
  return lista[v % lista.length];
}

/**
 * Tecido: dobras verticais (caimento) e trama, em tons de cinza multiplicados pela cor de
 * cada veste. Gerado num canvas pequeno (sem download), repetido ao redor do corpo.
 */
function texturaTecido() {
  if (typeof document === 'undefined') return null;
  const W = 128;
  const H = 128;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const cx = cv.getContext('2d');
  const img = cx.createImageData(W, H);
  let sem = 7;
  const rnd = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647; };
  const fase = Array.from({ length: 4 }, () => rnd() * 6.28);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x / W) * Math.PI * 2;
      const v = y / H;
      // dobras: ondas que se abrem para baixo, mais fundas na barra
      let d = 0.6 * Math.sin(u * 3 + fase[0] + Math.sin(v * 6.28 + fase[1]) * 0.8)
        + 0.3 * Math.sin(u * 7 + fase[2] + v * 3) + 0.1 * Math.sin(u * 13 + fase[3]);
      d = Math.sign(d) * Math.pow(Math.abs(d), 1.4); // dobras arredondadas, fundos estreitos
      const trama = ((x + y) % 2 ? 0.012 : -0.012) + (rnd() - 0.5) * 0.03;
      const c = Math.max(0, Math.min(1, 0.86 + d * 0.11 + trama));
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = c * 255;
      img.data[i + 3] = 255;
    }
  }
  cx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}
const MAT_VESTE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, side: THREE.DoubleSide, map: texturaTecido() });
const MAT_ADERECO = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide });

const comoCor = (c) => (c instanceof THREE.Color ? c : (typeof c === 'string' && DERIVADAS[c]) ? DERIVADAS[c] : cor(c));
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- vestes costuradas ao esqueleto

/**
 * Tubo por anéis: cada anel { c: Vector3 centro, r: raio, rz: raio em z, eixo: direção do tubo,
 * cor: Color, pesos: [[osso, w], ...] }. Gera posição, normal, cor e pesos de pele.
 */
function tubo(aneis, segs, indiceOsso) {
  const pos = [];
  const nor = [];
  const col = [];
  const si = [];
  const sw = [];
  const idx = [];
  const uv = [];
  const base = new THREE.Vector3();
  let compr = 0;
  aneis.forEach((a, i) => {
    if (i > 0) compr += a.c.distanceTo(aneis[i - 1].c);
    const eixo = a.eixo.clone().normalize();
    // base ortonormal do anel
    const ref = Math.abs(eixo.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(eixo, ref).normalize();
    const w = new THREE.Vector3().crossVectors(u, eixo).normalize();
    // para tubos verticais, u = x e w = z (elipse em z)
    if (Math.abs(eixo.y) > 0.9) { u.set(1, 0, 0); w.set(0, 0, 1); }
    for (let k = 0; k <= segs; k++) {
      const ang = (k / segs) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      base.copy(a.c).addScaledVector(u, dx * a.r).addScaledVector(w, dz * (a.rz ?? a.r));
      pos.push(base.x, base.y, base.z);
      // u: uma volta do padrão ao redor do tubo; v: metros ao longo dele
      uv.push(k / segs, compr * 0.8);
      const n = new THREE.Vector3().addScaledVector(u, dx).addScaledVector(w, dz).normalize();
      nor.push(n.x, n.y, n.z);
      col.push(a.cor.r, a.cor.g, a.cor.b);
      const pw = typeof a.pesos === 'function' ? a.pesos(base, dx) : a.pesos;
      const lista = pw.filter(([o]) => indiceOsso(o) >= 0).slice(0, 4);
      let soma = lista.reduce((s, [, x]) => s + x, 0) || 1;
      for (let j = 0; j < 4; j++) {
        const e = lista[j];
        si.push(e ? indiceOsso(e[0]) : 0);
        sw.push(e ? e[1] / soma : 0);
      }
    }
    if (i > 0) {
      const a0 = (i - 1) * (segs + 1);
      const b0 = i * (segs + 1);
      for (let k = 0; k < segs; k++) idx.push(a0 + k, b0 + k, a0 + k + 1, a0 + k + 1, b0 + k, b0 + k + 1);
    }
  });
  return { pos, nor, col, si, sw, idx, uv };
}

function juntar(partes) {
  const g = new THREE.BufferGeometry();
  const pos = [];
  const nor = [];
  const col = [];
  const si = [];
  const sw = [];
  const idx = [];
  const uv = [];
  for (const p of partes) {
    const off = pos.length / 3;
    pos.push(...p.pos); nor.push(...p.nor); col.push(...p.col); si.push(...p.si); sw.push(...p.sw); uv.push(...p.uv);
    for (const i of p.idx) idx.push(i + off);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- medidas do corpo (elenco realista)

const TRONCO = new Set(['Hips', 'Spine', 'Chest', 'Neck', 'UpperLeg_L', 'UpperLeg_R', 'LowerLeg_L', 'LowerLeg_R']);

/** Pontos do corpo em repouso, no espaço do personagem, com o osso dominante de cada vértice. */
function pontosDoCorpo(h) {
  const { corpo } = h;
  const g = corpo.geometry;
  const pos = g.attributes.position;
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  const nomes = corpo.skeleton.bones.map((b) => b.name);
  const pts = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    let melhor = 0;
    for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, melhor)) melhor = j;
    v.fromBufferAttribute(pos, i).applyMatrix4(corpo.matrixWorld);
    pts.push({ x: v.x, y: v.y, z: v.z, osso: nomes[si.getComponent(i, melhor)] });
  }
  return pts;
}

/**
 * Anel que contém o corpo na altura y: semi-eixos no mínimo (r, rz), centro em z no meio do
 * corpo, e escala até a elipse cobrir todos os pontos do tronco/pernas nessa faixa.
 */
function anelMedido(pts, y, r, rz, cz, margem, banda = 0.035) {
  let X = 0;
  let z0 = Infinity;
  let z1 = -Infinity;
  const sel = [];
  for (const p of pts) {
    if (!TRONCO.has(p.osso) || Math.abs(p.y - y) > banda) continue;
    sel.push(p);
    X = Math.max(X, Math.abs(p.x));
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  if (!sel.length) return { r, rz, cz };
  const c = (z0 + z1) / 2;
  const a = Math.max(r, X);
  const b = Math.max(rz, (z1 - z0) / 2);
  let f = 1;
  for (const p of sel) f = Math.max(f, Math.hypot(p.x / a, (p.z - c) / b));
  return { r: a * f * margem, rz: b * f * margem, cz: c };
}

/** Maior distância dos vértices de um osso ao segmento a→b (raio do braço). */
function raioMembro(pts, osso, a, b) {
  const ab = b.clone().sub(a);
  const L2 = ab.lengthSq() || 1;
  const p = new THREE.Vector3();
  let r = 0;
  for (const q of pts) {
    if (q.osso !== osso) continue;
    p.set(q.x, q.y, q.z);
    const t = p.clone().sub(a).dot(ab) / L2;
    if (t < 0.15 || t > 1) continue; // a bola do ombro/cotovelo fica dentro do tronco/da manga vizinha
    r = Math.max(r, p.distanceTo(a.clone().addScaledVector(ab, t)));
  }
  return r;
}

/**
 * O que fica sob as vestes não é desenhado (tronco, coxas e braços): menos pixels no Android
 * e nada atravessa o tecido nas animações. A geometria filtrada é compartilhada entre clones.
 */
const cacheCoberto = new Map();
function cobrirCorpo(h, longa) {
  const { corpo } = h;
  const g = corpo.geometry;
  const id = `${g.uuid}|${longa}`;
  if (!cacheCoberto.has(id)) {
    const pts = h.pontos;
    const pescoco = h.ossos.Neck.getWorldPosition(new THREE.Vector3()).y;
    const esconder = (p) => {
      if (p.osso === 'Hips' || p.osso === 'Spine' || p.osso === 'UpperArm_L' || p.osso === 'UpperArm_R') return true;
      if (p.osso === 'Chest') return p.y < pescoco - 0.05;
      if (p.osso === 'UpperLeg_L' || p.osso === 'UpperLeg_R') return longa || p.y > h.ossos.LowerLeg_L.getWorldPosition(_v).y + 0.12;
      return false;
    };
    const ocultos = pts.map(esconder);
    const idx = g.index.array;
    const novo = [];
    for (let i = 0; i < idx.length; i += 3) {
      if (ocultos[idx[i]] && ocultos[idx[i + 1]] && ocultos[idx[i + 2]]) continue;
      novo.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    const g2 = new THREE.BufferGeometry();
    for (const [n, a] of Object.entries(g.attributes)) g2.setAttribute(n, a);
    g2.setIndex(new THREE.BufferAttribute(idx.length > 65535 * 3 || g.attributes.position.count > 65535 ? new Uint32Array(novo) : new Uint16Array(novo), 1));
    g2.boundingSphere = g.boundingSphere;
    COMPARTILHADOS.add(g2);
    cacheCoberto.set(id, g2);
  }
  corpo.geometry = cacheCoberto.get(id);
}

function vestir(h, s, k) {
  const { ossos, corpo } = h;
  const P = (n) => ossos[n].getWorldPosition(new THREE.Vector3());
  const ossoIdx = new Map(corpo.skeleton.bones.map((b, i) => [b.name, i]));
  const indice = (n) => ossoIdx.get(n) ?? -1;
  const neck = P('Neck');
  const chest = P('Chest');
  const spine = P('Spine');
  const hips = P('Hips');
  const joelho = P('LowerLeg_L');
  const pe = P('Foot_L');
  const cz = chest.z;
  const corVeste = comoCor(s.veste);
  const corManto = s.manto ? comoCor(s.manto) : corVeste;
  const corCinto = comoCor(s.cinto || 'madeira');
  const R = (x) => x * k;
  const UP = new THREE.Vector3(0, 1, 0);

  // pesos do tronco/saia por altura (e lado, para a saia acompanhar as pernas)
  const pesosCorpo = (p, dx) => {
    const y = p.y;
    if (y >= chest.y) return [['Chest', 1 - 0.3 * smooth(chest.y, neck.y, y)], ['Neck', 0.3 * smooth(chest.y, neck.y, y)]];
    if (y >= spine.y) { const t = smooth(spine.y, chest.y, y); return [['Spine', 1 - t], ['Chest', t]]; }
    if (y >= hips.y) { const t = smooth(hips.y, spine.y, y); return [['Hips', 1 - t], ['Spine', t]]; }
    const lado = p.x >= 0 ? 'L' : 'R';
    const a = Math.min(1, Math.abs(p.x) / R(0.2)) * 0.5 * smooth(hips.y, hips.y - R(0.25), y);
    if (y > joelho.y) return [['Hips', 1 - a], [`UpperLeg_${lado}`, a]];
    return [['Hips', 1 - a], [`UpperLeg_${lado}`, a * 0.45], [`LowerLeg_${lado}`, a * 0.55]];
  };
  const longa = s.tipo !== 'curta';
  const bainha = longa ? pe.y + R(0.05) : joelho.y - R(0.05);
  const perfil = [
    [neck.y + R(0.005), 0.085, 0.08],
    [neck.y - R(0.035), 0.135, 0.11],
    [neck.y - R(0.075), 0.172, 0.13],
    [chest.y, 0.175, 0.135],
    [spine.y, 0.165, 0.13],
    [hips.y, 0.19, 0.145],
    [hips.y - R(0.2), 0.215, 0.16],
    [joelho.y, 0.235, 0.175],
    [bainha, longa ? 0.28 : 0.245, longa ? 0.21 : 0.185],
  ];
  const partes = [];
  // corpo realista: cada anel abre até conter o corpo naquela altura (ombros, quadril, busto)
  const pts = h.pontos;
  const anelTronco = (lista, cz0, margem, corA) => {
    let f0 = null;
    return lista.map(([y, r, rz]) => {
      if (!pts) return { c: new THREE.Vector3(0, y, cz0), r: R(r), rz: R(rz), eixo: UP, cor: corA, pesos: pesosCorpo };
      const m = anelMedido(pts, y, R(r), R(rz), cz0, margem);
      // a saia não afina abaixo do quadril (as pernas se movem dentro dela)
      if (y < hips.y && f0) { m.r = Math.max(m.r, f0.r); m.rz = Math.max(m.rz, f0.rz); }
      if (y <= hips.y) f0 = { r: Math.max(m.r, f0?.r || 0), rz: Math.max(m.rz, f0?.rz || 0) };
      return { c: new THREE.Vector3(0, y, m.cz), r: m.r, rz: m.rz, eixo: UP, cor: corA, pesos: pesosCorpo };
    });
  };
  partes.push(tubo(anelTronco(perfil, cz, 1.07, corVeste), 20, indice));
  // manto (himation) sobre o corpo, até abaixo do joelho
  if (s.manto) {
    const pm = [
      [neck.y - R(0.01), 0.1, 0.092],
      [neck.y - R(0.045), 0.155, 0.125],
      [neck.y - R(0.085), 0.192, 0.148],
      [chest.y, 0.19, 0.152],
      [hips.y, 0.205, 0.162],
      [joelho.y - R(0.06), 0.25, 0.19],
    ];
    // o manto fica por fora da túnica (mesma folga + 8%)
    const mt = anelTronco(pm, cz - R(0.004), 1.15, corManto);
    partes.push(tubo(mt, 20, indice));
  } else {
    // cinto
    const yc = (spine.y + hips.y) / 2;
    partes.push(tubo(anelTronco([0.035, -0.035].map((d) => [yc + R(d), 0.19, 0.145]), cz, 1.08, corCinto), 16, indice));
  }
  // mangas largas, do ombro até o pulso
  for (const lado of ['L', 'R']) {
    const a = P(`UpperArm_${lado}`);
    const b = P(`LowerArm_${lado}`);
    const c = P(`Hand_${lado}`);
    const fim = b.clone().lerp(c, 0.8);
    const corManga = s.manto ? corManto : corVeste;
    // braço realista: a manga cobre o braço medido (+ folga de tecido)
    const rBraco = pts ? raioMembro(pts, `UpperArm_${lado}`, a, b) * 1.15 + 0.012 : 0;
    const rAnte = pts ? raioMembro(pts, `LowerArm_${lado}`, b, c) * 1.15 + 0.012 : 0;
    const pontos = [
      [a.clone().lerp(b, pts ? 0.1 : 0.02), Math.max(R(0.068), rBraco), [[`UpperArm_${lado}`, 0.7], ['Chest', 0.3]]],
      [a.clone().lerp(b, 0.5), Math.max(R(0.075), rBraco), [[`UpperArm_${lado}`, 1]]],
      [b.clone(), Math.max(R(0.072), (rBraco + rAnte) / 2), [[`UpperArm_${lado}`, 0.5], [`LowerArm_${lado}`, 0.5]]],
      [b.clone().lerp(fim, 0.55), Math.max(R(0.085), rAnte * 1.1), [[`LowerArm_${lado}`, 1]]],
      [fim, Math.max(R(0.105), rAnte * 1.3), [[`LowerArm_${lado}`, 1]]],
    ];
    partes.push(tubo(pontos.map(([c0, r, pw], i) => {
      const prox = pontos[Math.min(i + 1, pontos.length - 1)][0];
      const ant = pontos[Math.max(i - 1, 0)][0];
      return { c: c0, r, eixo: prox.clone().sub(ant), cor: corManga, pesos: pw };
    }), 10, indice));
  }
  const geo = juntar(partes);
  // do espaço do modelo para o espaço local do corpo (o que o esqueleto espera)
  geo.applyMatrix4(_m.copy(corpo.matrixWorld).invert());
  geo.computeBoundingSphere();
  const veste = new THREE.SkinnedMesh(geo, MAT_VESTE);
  veste.name = 'Vestes';
  veste.position.copy(corpo.position);
  veste.quaternion.copy(corpo.quaternion);
  veste.scale.copy(corpo.scale);
  corpo.parent.add(veste);
  veste.bind(corpo.skeleton, corpo.bindMatrix);
  veste.castShadow = true;
  veste.receiveShadow = true;
  veste.frustumCulled = false;
  return veste;
}

// ---------------------------------------------------------------- cabeça e mãos

function adereco(osso, partes) {
  if (!partes.length) return null;
  const geo = mesclar(partes);
  osso.updateMatrixWorld(true);
  geo.applyMatrix4(_m.copy(osso.matrixWorld).invert());
  const m = new THREE.Mesh(geo, MAT_ADERECO);
  m.castShadow = true;
  osso.add(m);
  return m;
}

function medirCabeca(h, topo) {
  // caixa do rosto (malha Face_*) e do cabelo, no espaço do personagem (raiz na origem)
  const caixa = new THREE.Box3();
  let queixo = Infinity;
  for (const o of h.corposTodos) {
    const n = o.material.name || '';
    if (!/^(Face_|Hair_|Rosto|Cabelo)/.test(n)) continue;
    let b;
    if (h.realista) {
      // repouso (antes do 1º quadro as matrizes dos ossos ainda não existem)
      b = new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrixWorld);
    } else {
      o.computeBoundingBox();
      b = o.boundingBox.clone().applyMatrix4(o.matrixWorld);
    }
    if (/^(Face_|Rosto)/.test(n)) queixo = Math.min(queixo, b.min.y);
    caixa.union(b);
  }
  // cabelo comprido não conta como cabeça (o queixo vem do rosto)
  if (queixo < Infinity) caixa.min.y = Math.max(caixa.min.y, queixo);
  if (caixa.isEmpty()) {
    const H = h.ossos.Head.getWorldPosition(new THREE.Vector3());
    caixa.set(new THREE.Vector3(-0.085, topo - 0.24, H.z - 0.095), new THREE.Vector3(0.085, topo, H.z + 0.115));
  }
  const c = caixa.getCenter(new THREE.Vector3());
  return {
    cx: c.x, cy: c.y, cz: c.z - 0.01, rx: (caixa.max.x - caixa.min.x) / 2, ry: (caixa.max.y - caixa.min.y) / 2,
    rz: (caixa.max.z - caixa.min.z) / 2, topo: caixa.max.y, queixo: caixa.min.y, frente: caixa.max.z, nuca: caixa.min.z,
  };
}

function cabeca(h, s, k, topo) {
  const M = medirCabeca(h, topo);
  const { cx, cz, rx, rz, queixo } = M;
  const top = M.topo;
  const cc = s.corCabeca || 'veste6';
  const P = [];
  const rr = Math.max(rx, rz); // raio do crânio
  if (s.barba && !h.realista) {
    // barba curta rente ao queixo e bigode; o rosto do modelo continua visível
    P.push(parte(Esf(1, 14, 10), s.barba, [cx, queixo + 0.045, cz + 0.035], [0.2, 0, 0], [rx * 0.92, 0.058, rz * 0.82]));
    P.push(parte(Esf(1, 10, 6), s.barba, [cx, queixo + 0.075, M.frente - 0.03], [0, 0, 0], [0.034, 0.011, 0.02]));
  }
  if (s.cabeloLongo && !h.realista) P.push(parte(Esf(1, 14, 10), s.cabelo || 'cabelo', [cx, top - 0.13, cz - rz * 0.45], [0.15, 0, 0], [rx * 1.12, 0.15, rz * 0.62]));
  // pano com a frente aberta (lenço, véu, capuz): o rosto fica sempre à mostra
  const pano = (q, caimento, larg) => {
    const r = rr * q + 0.012;
    P.push(parte(Esf(r, 18, 10, Math.PI * 0.62), cc, [cx, M.cy + 0.02, cz - 0.01], [-0.62, 0, 0], [rx / rr * 1.08 + 0.05, 1.05, 1.05]));
    const g = new THREE.CylinderGeometry(r * 0.92, larg, caimento, 18, 1, true, 0.85, Math.PI * 2 - 1.7);
    P.push(parte(g, cc, [cx, M.cy - caimento / 2 + 0.01, cz - 0.03]));
  };
  if (s.cabeca === 'lenco') {
    pano(1.02, 0.26, 0.17);
    P.push(parte(new THREE.TorusGeometry(rr * 1.02 + 0.012, 0.011, 6, 18), s.cinto || 'madeira', [cx, M.cy + 0.035, cz - 0.01], [Math.PI / 2 - 0.2, 0, 0], [rx / rr * 1.08 + 0.05, 1, 1.05]));
  } else if (s.cabeca === 'veu') {
    pano(1.04, 0.4, 0.24);
  } else if (s.cabeca === 'capuz') {
    pano(1.14, 0.34, 0.25);
  } else if (s.cabeca === 'turbante') {
    P.push(parte(Cil(rr * 0.95, rr * 0.98, 0.13, 16), 'linho', [cx, top - 0.02, cz - 0.005], [-0.12, 0, 0], [rx / rr + 0.12, 1, 1]));
    P.push(parte(Cx(0.07, 0.035, 0.012), 'bronze', [cx, top - 0.03, M.frente - 0.004]));
  }
  if (s.cantaro) {
    P.push(parte(Esf(0.14, 12, 10), 'barro', [cx, top + 0.16, cz], [0, 0, 0], [1, 1.15, 1]));
    P.push(parte(Cil(0.05, 0.06, 0.1, 8), 'barro', [cx, top + 0.34, cz]));
  }
  adereco(h.ossos.Head, P);
}

function maos(h, s, k) {
  const R = (x) => x * k;
  const mao = h.ossos.Hand_R.getWorldPosition(new THREE.Vector3());
  const P = [];
  if (s.item === 'cajado') P.push(parte(Cil(R(0.022), R(0.026), R(1.75), 6), 'madeira', [mao.x, mao.y + R(0.25), mao.z + R(0.02)]));
  else if (s.item === 'espada') {
    P.push(parte(Cx(R(0.045), R(0.55), R(0.014)), 'ferro', [mao.x, mao.y - R(0.32), mao.z + R(0.02)]));
    P.push(parte(Cx(R(0.13), R(0.03), R(0.04)), 'bronze', [mao.x, mao.y - R(0.04), mao.z + R(0.02)]));
  } else if (s.item === 'ramo') {
    P.push(parte(Cil(R(0.01), R(0.012), R(0.8), 4), 'madeira', [mao.x, mao.y + R(0.3), mao.z + R(0.03)]));
    P.push(parte(Cone(R(0.15), R(0.85), 4), 'folha', [mao.x, mao.y + R(0.95), mao.z + R(0.03)], [0, 0, 0], [1, 1, 0.25]));
  }
  if (s.bolsa) {
    const q = h.ossos.Hips.getWorldPosition(new THREE.Vector3());
    adereco(h.ossos.Hips, [parte(Esf(R(0.065), 8, 6), 'madeira', [q.x + R(0.2), q.y - R(0.05), q.z + R(0.1)], [0, 0, 0], [1, 1.25, 1])]);
  }
  adereco(h.ossos.Hand_R, P);
  if (s.item === 'lanterna') {
    // lanterna pendurada na mão esquerda, com pêndulo (mesma linguagem de luz de antes)
    const maoE = h.ossos.Hand_L;
    const pivo = new THREE.Group();
    maoE.updateMatrixWorld(true);
    const pw = maoE.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -R(0.06), R(0.02)));
    pivo.position.copy(maoE.worldToLocal(pw.clone()));
    maoE.add(pivo);
    const lt = new THREE.Group();
    pivo.add(lt);
    const pl = [];
    for (const [x, z] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) pl.push(parte(Cx(0.014, 0.16, 0.014), 'ferro', [x, -0.17, z]));
    pl.push(parte(Cone(0.085, 0.07, 4), 'ferro', [0, -0.06, 0], [0, Math.PI / 4, 0]));
    pl.push(parte(Cx(0.12, 0.02, 0.12), 'ferro', [0, -0.26, 0]));
    pl.push(parte(Cx(0.01, 0.08, 0.01), 'ferro', [0, -0.01, 0]));
    lt.add(new THREE.Mesh(mesclar(pl), MAT_VC));
    const nucleo = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: cor('brasa'), fog: false }));
    nucleo.position.y = -0.17;
    lt.add(nucleo);
    const halo = criarHalo('brasa', 1.1, 0.6);
    halo.position.y = -0.17;
    lt.add(halo);
    h.lanterna = { pivo, lt, nucleo, halo, pX: 0, pZ: 0, vX: 0, vZ: 0 };
    // a escala do modelo não deve encolher a lanterna
    pivo.scale.setScalar(1 / maoE.getWorldScale(new THREE.Vector3()).x);
  }
}

// ---------------------------------------------------------------- criação

export function criarHumano(spec) {
  const real = escolherHumano(spec);
  if (real) {
    const h = criarRealista(real, spec);
    if (h) return h;
  }
  const s = { altura: 1.75, veste: 'veste1', cabeca: 'nada', ...spec };
  const lista = s.mulher ? BASES_MULHER : BASES_HOMEM;
  const chave = s.base || lista[Math.abs(s.variante || 0) % lista.length];
  const c = clonarAnimado(chave);
  if (!c) return null;
  const modelo = c.raiz;
  const raiz = new THREE.Group();
  const postura = new THREE.Group();
  raiz.add(postura);
  postura.add(modelo);
  modelo.updateMatrixWorld(true);
  const caixa = new THREE.Box3().setFromObject(modelo);
  const k = s.altura / Math.max(0.5, caixa.max.y);
  modelo.scale.setScalar(k);
  raiz.updateMatrixWorld(true);
  const topo = caixa.max.y * k;

  const ossos = {};
  const corpos = [];
  modelo.traverse((o) => {
    if (o.isBone) ossos[o.name] = o;
    if (!o.isSkinnedMesh) return;
    corpos.push(o);
    const n = o.material.name || '';
    if (OCULTAR.test(n)) { o.visible = false; return; }
    if (CALCADO.test(n)) { o.material = o.material.clone(); o.material.color.copy(DERIVADAS.madeira).multiplyScalar(n.startsWith('Sole') ? 0.6 : 1); }
    if (CABELO.test(n) && s.cabelo === 'grisalho') { o.material = o.material.clone(); o.material.color.lerp(new THREE.Color(0.75, 0.73, 0.7), 0.75); }
  });
  const corpo = corpos.find((o) => o.visible) || corpos[0];
  const h = {
    spec: s, chave, raiz, postura, modelo, ossos, corpo, k, corposTodos: corpos,
    ang: 0, angAlvo: null, fase: Math.random() * 6, pose: 'pe', wPose: 0, poseAtual: 'pe', y: 0, deitado: 0, caido: 0,
    lanterna: null,
  };
  h.quadril = ossos.Hips ? ossos.Hips.getWorldPosition(new THREE.Vector3()).y : 0.95;
  if (s.pele === 'peleEscura') {
    for (const o of corpos) {
      if (/^(Skin|Face)_/.test(o.material.name || '')) { o.material = o.material.clone(); o.material.color.multiply(new THREE.Color(0.62, 0.5, 0.42)); }
    }
  }
  vestir(h, s, k);
  cabeca(h, s, k, topo);
  maos(h, s, k);
  // repouso dos ossos (para o "mirar")
  h.repouso = {};
  for (const [n, b] of Object.entries(ossos)) h.repouso[n] = b.quaternion.clone();
  // animações do próprio modelo
  h.mixer = new THREE.AnimationMixer(modelo);
  const cIdle = clipe(c.clipes, 'Idle');
  const cWalk = clipe(c.clipes, 'Walk');
  const cRun = clipe(c.clipes, 'Run');
  h.acoes = {};
  for (const [nome, cl] of [['idle', cIdle], ['walk', cWalk], ['run', cRun]]) {
    if (!cl) continue;
    const a = h.mixer.clipAction(cl);
    a.play();
    a.setEffectiveWeight(nome === 'idle' ? 1 : 0);
    a.time = Math.random() * cl.duration;
    h.acoes[nome] = a;
  }
  return h;
}

/**
 * Pessoa do elenco realista (MakeHuman, CC0): malha de corpo inteiro com rosto, olhos,
 * sobrancelhas, cílios, cabelo e barba próprios, no esqueleto das pessoas GLB — as
 * animações Idle/Walk/Run delas valem sem mudança (só o passo do quadril muda de escala).
 */
function criarRealista(nome, spec) {
  const c = clonarDoElenco(nome);
  if (!c) return null;
  const ex = c.extras;
  const altModelo = ex.altura || 1.75;
  // altura: a do personagem gerado, salvo pedido explícito (crianças, figurantes)
  const s = { veste: 'veste1', cabeca: 'nada', ...spec, altura: spec.altura || altModelo };
  const modelo = c.raiz;
  const raiz = new THREE.Group();
  const postura = new THREE.Group();
  raiz.add(postura);
  postura.add(modelo);
  const k = s.altura / altModelo;
  modelo.scale.setScalar(k);
  raiz.updateMatrixWorld(true);
  const topo = s.altura;
  const ossos = {};
  const corpos = [];
  modelo.traverse((o) => {
    if (o.isBone) ossos[o.name] = o;
    if (o.isSkinnedMesh) corpos.push(o);
  });
  const corpo = corpos.find((o) => o.name === 'Corpo') || corpos[0];
  const h = {
    spec: s, chave: `elenco:${nome}`, realista: nome, raiz, postura, modelo, ossos, corpo, k, corposTodos: corpos,
    ang: 0, angAlvo: null, fase: Math.random() * 6, pose: 'pe', wPose: 0, poseAtual: 'pe', y: 0, deitado: 0, caido: 0,
    lanterna: null,
  };
  h.quadril = ossos.Hips.getWorldPosition(new THREE.Vector3()).y;
  // detalhes pequenos do rosto: só perto da câmera (e sem sombra); o corpo fica sob as vestes
  h.detalhes = corpos.filter((o) => o.name === 'Olhos' || o.name === 'Sobrancelhas' || o.name === 'Cilios');
  for (const o of corpos) if (o.name !== 'Rosto' && o.name !== 'Cabelo') o.castShadow = false;
  if (s.pele === 'peleEscura' && nome !== 'simao') {
    for (const o of corpos) {
      if (o.name === 'Corpo' || o.name === 'Rosto') { o.material = o.material.clone(); o.material.color.multiply(new THREE.Color(0.7, 0.58, 0.5)); }
    }
  }
  h.pontos = pontosDoCorpo(h);
  vestir(h, s, k);
  cobrirCorpo(h, s.tipo !== 'curta');
  cabeca(h, s, k, topo);
  maos(h, s, k);
  h.pontos = null;
  h.repouso = {};
  for (const [n, b] of Object.entries(ossos)) h.repouso[n] = b.quaternion.clone();
  h.mixer = new THREE.AnimationMixer(modelo);
  const clipes = clipesAdaptados(FEMININOS.has(nome) ? 'mulher-a' : 'homem-a', ossos.Hips.position.y);
  h.acoes = {};
  for (const [n, cl] of [['idle', clipe(clipes, 'Idle')], ['walk', clipe(clipes, 'Walk')], ['run', clipe(clipes, 'Run')]]) {
    if (!cl) continue;
    const a = h.mixer.clipAction(cl);
    a.play();
    a.setEffectiveWeight(n === 'idle' ? 1 : 0);
    a.time = Math.random() * cl.duration;
    h.acoes[n] = a;
  }
  return h;
}

// ---------------------------------------------------------------- poses por mira de ossos

const D = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
// direções no espaço do personagem: +Z frente, +Y cima, +X lado esquerdo do personagem
const POSES = {
  pe: { mira: {} },
  falar: { mira: { UpperArm_R: D(-0.35, -0.75, 0.45), LowerArm_R: D(-0.1, 0.05, 1) }, gesto: true },
  abencoar: { mira: { UpperArm_L: D(0.55, -0.15, 0.6), LowerArm_L: D(0.35, 0.35, 0.9), UpperArm_R: D(-0.55, -0.15, 0.6), LowerArm_R: D(-0.35, 0.35, 0.9) } },
  ajoelhado: { y: -0.45, pernas: true, mira: { UpperLeg_L: D(0.08, -1, 0.15), LowerLeg_L: D(0, -0.12, -1), UpperLeg_R: D(-0.08, -1, 0.15), LowerLeg_R: D(0, -0.12, -1), UpperArm_L: D(0.2, -0.7, 0.55), LowerArm_L: D(-0.2, -0.4, 0.9), UpperArm_R: D(-0.2, -0.7, 0.55), LowerArm_R: D(0.2, -0.4, 0.9) } },
  orar: { y: -0.45, pernas: true, mira: { UpperLeg_L: D(0.08, -1, 0.15), LowerLeg_L: D(0, -0.12, -1), UpperLeg_R: D(-0.08, -1, 0.15), LowerLeg_R: D(0, -0.12, -1), UpperArm_L: D(0.25, 0.45, 0.85), LowerArm_L: D(0.05, 1, 0.3), UpperArm_R: D(-0.25, 0.45, 0.85), LowerArm_R: D(-0.05, 1, 0.3), Spine: D(0, 1, -0.15) } },
  sentado: { y: -0.5, pernas: true, mira: { UpperLeg_L: D(0.2, -0.05, 1), LowerLeg_L: D(0.05, -1, 0.2), UpperLeg_R: D(-0.2, -0.05, 1), LowerLeg_R: D(-0.05, -1, 0.2), UpperArm_L: D(0.25, -0.85, 0.35), LowerArm_L: D(0, -0.3, 1), UpperArm_R: D(-0.25, -0.85, 0.35), LowerArm_R: D(0, -0.3, 1) } },
  deitado: { deitado: 1, mira: {} },
  caido: { caido: 1, mira: { UpperArm_L: D(0.8, -0.3, 0.1), UpperArm_R: D(-0.8, -0.3, 0.1) } },
  celebrar: { mira: { UpperArm_R: D(-0.25, 0.95, 0.15), LowerArm_R: D(-0.05, 1, 0.1) }, aceno: true },
  apontar: { mira: { UpperArm_R: D(-0.12, 0.05, 1), LowerArm_R: D(-0.05, 0.08, 1) } },
  lavarMaos: { mira: { UpperArm_L: D(0.25, -0.75, 0.5), LowerArm_L: D(-0.45, -0.15, 0.9), UpperArm_R: D(-0.25, -0.75, 0.5), LowerArm_R: D(0.45, -0.15, 0.9) }, esfregar: true },
  carregar: { y: -0.06, mira: { UpperArm_L: D(0.7, 0.55, 0.05), LowerArm_L: D(0.05, 0.85, 0.5), UpperArm_R: D(-0.7, 0.55, 0.05), LowerArm_R: D(-0.05, 0.85, 0.5), Spine: D(0, 1, 0.25) } },
  chorar: { y: -0.1, mira: { Spine: D(0, 0.8, 0.6), UpperArm_L: D(0.2, -0.45, 0.85), LowerArm_L: D(-0.35, 0.9, 0.2), UpperArm_R: D(-0.2, -0.45, 0.85), LowerArm_R: D(0.35, 0.9, 0.2) } },
  armar: { mira: { UpperArm_R: D(-0.35, 0.8, -0.45), LowerArm_R: D(-0.05, 1, 0.15) } },
  golpe: { mira: { UpperArm_R: D(-0.1, 0.15, 1), LowerArm_R: D(-0.05, 0.05, 1), Spine: D(0, 1, 0.3) } },
  guarda: { mira: { UpperArm_L: D(0.3, -0.5, 0.8), LowerArm_L: D(0.05, 0.1, 1), UpperArm_R: D(-0.3, -0.5, 0.8), LowerArm_R: D(-0.05, 0.1, 1) } },
  montado: { pernas: true, mira: { UpperLeg_L: D(0.6, -0.55, 0.55), LowerLeg_L: D(0.2, -1, 0), UpperLeg_R: D(-0.6, -0.55, 0.55), LowerLeg_R: D(-0.2, -1, 0), UpperArm_L: D(0.25, -0.75, 0.55), LowerArm_L: D(-0.1, -0.2, 1), UpperArm_R: D(-0.25, -0.75, 0.55), LowerArm_R: D(0.1, -0.2, 1) } },
  agachado: { y: -0.28, pernas: 0.55, mira: { Spine: D(0, 1, 0.45), UpperLeg_L: D(0.1, -0.6, 0.8), LowerLeg_L: D(0, -0.9, -0.45), UpperLeg_R: D(-0.1, -0.6, 0.8), LowerLeg_R: D(0, -0.9, -0.45) } },
};
const FILHO = {
  Spine: 'Chest', Chest: 'Neck', UpperArm_L: 'LowerArm_L', LowerArm_L: 'Hand_L', UpperArm_R: 'LowerArm_R', LowerArm_R: 'Hand_R',
  UpperLeg_L: 'LowerLeg_L', LowerLeg_L: 'Foot_L', UpperLeg_R: 'LowerLeg_R', LowerLeg_R: 'Foot_R',
};
const ORDEM = ['Spine', 'Chest', 'UpperArm_L', 'LowerArm_L', 'UpperArm_R', 'LowerArm_R', 'UpperLeg_L', 'LowerLeg_L', 'UpperLeg_R', 'LowerLeg_R'];

function mirar(h, nome, dirLocal, peso) {
  const b = h.ossos[nome];
  const f = h.ossos[FILHO[nome]];
  if (!b || !f || peso <= 0.001) return;
  b.updateMatrixWorld(true);
  const pb = b.getWorldPosition(_v);
  const atual = f.getWorldPosition(_v2).sub(pb).normalize();
  h.raiz.getWorldQuaternion(_q);
  const alvo = dirLocal.clone().applyQuaternion(_q).normalize();
  _q2.setFromUnitVectors(atual, alvo);
  _q3.identity().slerp(_q2, peso);
  b.getWorldQuaternion(_q2);
  const novo = _q3.multiply(_q2);
  b.parent.getWorldQuaternion(_q2).invert();
  b.quaternion.copy(_q2.multiply(novo));
  b.updateMatrixWorld(true);
}

export function definirPoseHumano(h, nome) { h.pose = POSES[nome] ? nome : 'pe'; }

const amortecer = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

const _cam = new THREE.Vector3();
export function animarHumano(h, { vel, acel, dt, t, reduzMov, camera }) {
  const rap = vel ? Math.hypot(vel.x, vel.z) : 0;
  if (h.detalhes && camera) {
    // olhos, sobrancelhas e cílios somem a mais de 9 m (poucos pixels; 3 draw calls a menos)
    camera.getWorldPosition(_cam);
    const perto = h.raiz.getWorldPosition(_v).distanceToSquared(_cam) < 81;
    if (perto !== h.detalhesVisiveis) { h.detalhesVisiveis = perto; for (const o of h.detalhes) o.visible = perto; }
  }
  // direção
  let alvo = h.ang;
  if (h.angAlvo != null) alvo = h.angAlvo;
  else if (rap > 0.2) alvo = Math.atan2(vel.x, vel.z);
  let d = alvo - h.ang;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  h.ang += d * (1 - Math.exp(-9 * dt));
  h.raiz.rotation.y = h.ang;

  // pose: troca suave (sai da anterior antes de entrar na nova)
  if (h.pose !== h.poseAtual) {
    h.wPose = amortecer(h.wPose, 0, 10, dt);
    if (h.wPose < 0.05 || h.poseAtual === 'pe') { h.poseAtual = h.pose; }
  } else h.wPose = amortecer(h.wPose, h.pose === 'pe' ? 0 : 1, h.pose === 'golpe' ? 22 : 7, dt);
  const P = POSES[h.poseAtual] || POSES.pe;
  const pernas = P.pernas === true ? 1 : P.pernas || 0;

  // animações do modelo: parado / andando / correndo
  const A = h.acoes;
  const parado = pernas >= 1 || P.deitado || P.caido;
  const wWalk = parado ? 0 : Math.min(1, Math.max(0, (rap - 0.15) / 0.9));
  const wRun = parado ? 0 : Math.min(1, Math.max(0, (rap - 2.6) / 0.8));
  if (A.idle) A.idle.setEffectiveWeight(1 - wWalk);
  if (A.walk) { A.walk.setEffectiveWeight(wWalk * (1 - wRun)); A.walk.timeScale = Math.min(1.7, Math.max(0.55, rap / 1.35)); }
  if (A.run) { A.run.setEffectiveWeight(wWalk * wRun); A.run.timeScale = Math.min(1.4, Math.max(0.8, rap / 3.6)); }
  h.mixer.update(dt);
  h.modelo.updateMatrixWorld(true);

  // sobreposições de pose (mira de ossos), por cima da animação
  if (h.wPose > 0.01) {
    for (const nome of ORDEM) {
      const dir = P.mira[nome];
      if (!dir) continue;
      const ehPerna = nome.includes('Leg');
      let w = h.wPose * (ehPerna ? (pernas || (rap < 0.2 ? 1 : 0)) : 1);
      if (!w) continue;
      let dd = dir;
      if (!reduzMov && (P.aceno || P.esfregar || P.gesto) && nome.startsWith('LowerArm')) {
        const osc = P.aceno ? Math.sin(t * 5 + h.fase) * 0.35 : P.esfregar ? Math.sin(t * 7) * 0.12 : Math.sin(t * 2.3 + h.fase) * 0.2;
        dd = dir.clone().add(new THREE.Vector3(osc, 0, 0)).normalize();
      }
      mirar(h, nome, dd, w);
    }
  }
  // corpo: altura, deitar e cair
  h.y = amortecer(h.y, (P.y || 0) * h.wPose * (h.spec.altura / 1.75), 6, dt);
  h.deitado = amortecer(h.deitado, (P.deitado || 0) * h.wPose, 6, dt);
  h.caido = amortecer(h.caido, (P.caido || 0) * h.wPose, P.caido ? 7 : 5, dt);
  h.postura.position.y = h.y + h.deitado * 0.22 + h.caido * 0.16;
  h.postura.rotation.z = h.deitado * (Math.PI / 2);
  h.postura.rotation.x = -h.caido * (Math.PI / 2);

  // lanterna: pende na vertical com pêndulo de mola (inércia legível)
  const L = h.lanterna;
  if (L) {
    const ax = acel ? acel.x : 0;
    const az = acel ? acel.z : 0;
    const c = Math.cos(-h.ang);
    const sn = Math.sin(-h.ang);
    const lx = ax * c + az * sn;
    const lz = -ax * sn + az * c;
    L.vX += (-38 * L.pX - 5.5 * L.vX - lz * 0.045 * 38) * dt;
    L.vZ += (-38 * L.pZ - 5.5 * L.vZ + lx * 0.045 * 38) * dt;
    L.pX += L.vX * dt;
    L.pZ += L.vZ * dt;
    // orientação no mundo = só o giro do personagem + pêndulo
    h.raiz.getWorldQuaternion(_q);
    _q2.setFromEuler(new THREE.Euler(THREE.MathUtils.clamp(L.pX, -0.7, 0.7), 0, THREE.MathUtils.clamp(L.pZ, -0.7, 0.7)));
    const mundo = _q.multiply(_q2);
    L.pivo.parent.getWorldQuaternion(_q3).invert();
    L.pivo.quaternion.copy(_q3.multiply(mundo));
  }
}

// ---------------------------------------------------------------- legionário romano (modelo em peças)

/**
 * O legionário vem em peças sem esqueleto. Agrupamos as peças em membros com pivô no
 * quadril e no ombro (como num boneco articulado) para andar, golpear e cair,
 * preservando a malha e os materiais originais.
 */
const PERNA = (l) => [`Leg_${l}`, `Greave_${l}`, `GreaveTrim_${l}`, `Sandal_${l}`, `SandalStrap_${l}0`, `SandalStrap_${l}1`];
const ROMANO_POSES = {
  pe: { bE: 0, bD: 0, incl: 0 },
  falar: { bE: 0, bD: -0.5, incl: 0 },
  apontar: { bE: 0, bD: -1.5, incl: 0 },
  guarda: { bE: -0.75, bD: -0.45, incl: 0.06 },
  armar: { bE: -0.6, bD: -0.75, incl: -0.1 },
  golpe: { bE: -0.35, bD: -1.5, incl: 0.28, y: -0.05 },
  agachado: { bE: -0.5, bD: -0.3, incl: 0.3, y: -0.25 },
  caido: { bE: 0.4, bD: 0.4, incl: 0, caido: 1 },
  deitado: { bE: 0, bD: 0, incl: 0, deitado: 1 },
  celebrar: { bE: 0, bD: -1.2, incl: 0 },
  carregar: { bE: -2.6, bD: -2.6, incl: 0.25, y: -0.06 },
  ajoelhado: { bE: -0.3, bD: -0.3, incl: 0.1, y: -0.45, pernas: 1 },
  sentado: { bE: -0.4, bD: -0.4, incl: 0, y: -0.5, pernas: 1.4 },
};

export function criarRomano(spec) {
  const s = { altura: 1.78, ...spec };
  const modelo = clonarEstatico('legionario');
  if (!modelo) return null;
  const raiz = new THREE.Group();
  const postura = new THREE.Group();
  raiz.add(postura);
  const k = s.altura / 5.28; // topo do elmo (sem a crista) = altura do homem
  const escala = new THREE.Group();
  escala.scale.setScalar(k);
  postura.add(escala);
  escala.add(modelo);
  modelo.updateMatrixWorld(true);
  const no = (n) => modelo.getObjectByName(n);
  const pivo = (x, y, z, pai) => { const g = new THREE.Group(); g.position.set(x, y, z); pai.add(g); g.updateMatrixWorld(true); return g; };
  // tronco gira no quadril; pernas e braços giram nas juntas
  const tronco = pivo(0, 1.85, 0, escala);
  const pernaE = pivo(0.38, 1.85, 0, escala);
  const pernaD = pivo(-0.38, 1.85, 0, escala);
  const bracoE = pivo(1.12, 3.62, 0, tronco);
  const bracoD = pivo(-1.12, 3.62, 0, tronco);
  const mover = (nomes, destino) => { for (const n of nomes) { const o = no(n); if (o) destino.attach(o); } };
  mover(PERNA('L'), pernaE);
  mover(PERNA('R'), pernaD);
  mover(['UpperArm_L', 'Forearm_L', 'Shield'], bracoE);
  mover(['UpperArm_R', 'Hand_R', 'Bracer_R', 'Spear'], bracoD);
  const soldado = no('RomanSoldier') || modelo;
  for (const o of soldado.children.slice()) tronco.attach(o);
  modelo.parent.remove(modelo);
  const lanca = no('Spear');
  if (s.item === 'espada') {
    // centurião: gládio em vez de lança, crista transversal (insígnia do posto)
    if (lanca) lanca.visible = false;
    const crista = no('Helmet_Crest');
    if (crista) { crista.geometry = crista.geometry.clone(); crista.geometry.translate(0, -5.4, 0); crista.geometry.rotateY(Math.PI / 2); crista.geometry.translate(0, 5.4, 0); }
    const metal = no('Helmet')?.material;
    const ouro = no('Helmet_Brow')?.material;
    const lam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 0.05), metal);
    lam.position.set(-1.18, 1.55, 0.25);
    const guarda = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.16), ouro);
    guarda.position.set(-1.18, 2.52, 0.25);
    const punho = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8), no('Spear_Shaft')?.material || metal);
    punho.position.set(-1.18, 2.75, 0.25);
    for (const m of [lam, guarda, punho]) { m.castShadow = true; bracoD.attach(m); }
  }
  if (s.semEscudo) { const e = no('Shield'); if (e) e.visible = false; }
  if (s.semLanca && lanca) lanca.visible = false;
  raiz.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return {
    spec: s, romano: true, raiz, postura, tronco, pernaE, pernaD, bracoE, bracoD, escala,
    ang: 0, angAlvo: null, pose: 'pe', fase: Math.random() * 6, lanterna: null,
    v: { bE: 0, bD: 0, incl: 0, y: 0, caido: 0, deitado: 0, pernas: 0 },
  };
}

export function animarRomano(r, { vel, dt, t, reduzMov }) {
  const rap = vel ? Math.hypot(vel.x, vel.z) : 0;
  let alvo = r.ang;
  if (r.angAlvo != null) alvo = r.angAlvo;
  else if (rap > 0.2) alvo = Math.atan2(vel.x, vel.z);
  let d = alvo - r.ang;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  r.ang += d * (1 - Math.exp(-9 * dt));
  r.raiz.rotation.y = r.ang;
  const P = ROMANO_POSES[r.pose] || ROMANO_POSES.pe;
  const kk = r.pose === 'golpe' ? 22 : 7;
  const v = r.v;
  for (const key of ['bE', 'bD', 'incl', 'y', 'caido', 'deitado', 'pernas']) v[key] = amortecer(v[key], P[key] || 0, kk, dt);
  const norm = Math.min(1, rap / 3.4);
  r.fase += dt * (1.6 + 8.5 * norm);
  const passo = reduzMov ? 0 : Math.sin(r.fase);
  const anda = v.pernas < 0.2 && !P.caido && !P.deitado ? norm : 0;
  const amp = 0.55 * anda;
  r.pernaE.rotation.x = passo * amp - v.pernas * 1.2;
  r.pernaD.rotation.x = -passo * amp - v.pernas * 1.2;
  r.bracoE.rotation.x = v.bE - passo * amp * 0.35;
  r.bracoD.rotation.x = v.bD + passo * amp * 0.5 * (r.pose === 'pe' ? 1 : 0.2);
  r.tronco.rotation.x = v.incl + 0.08 * anda;
  const bob = reduzMov ? 0 : Math.abs(Math.cos(r.fase)) * 0.04 * anda;
  r.postura.position.y = v.y * (r.spec.altura / 1.78) + bob + v.deitado * 0.22 + v.caido * 0.16;
  r.postura.rotation.z = v.deitado * (Math.PI / 2);
  r.postura.rotation.x = -v.caido * (Math.PI / 2);
}
