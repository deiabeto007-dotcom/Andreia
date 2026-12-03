/**
 * Carregador dos modelos 3D (GLB/glTF) em public/jogo/assets/.
 * Pré-carrega tudo com progresso real, clona personagens preservando esqueleto e
 * animações (SkeletonUtils) e prepara geometrias mescladas por material para
 * instanciar cenário em poucas draw calls (Android).
 */
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from '../vendor/jsm/utils/BufferGeometryUtils.js';

/** Catálogo: chave → arquivo (relativo a assets/). Só arquivos que existem na pasta. */
export const CATALOGO = {
  // pessoas (vinish.dev, CC BY 4.0) — esqueleto + Idle/Walk/Run
  'homem-a': 'personagens/casual-man.glb',
  'homem-b': 'personagens/business-man.glb',
  'homem-c': 'personagens/construction-worker.glb',
  'homem-d': 'personagens/soldier.glb',
  'mulher-a': 'personagens/casual-woman.glb',
  'mulher-b': 'personagens/business-woman.glb',
  'mulher-c': 'personagens/runner-woman.glb',
  'mulher-d': 'personagens/doctor.glb',
  // elenco realista gerado a partir dos dados do MakeHuman (CC0): corpo, rosto, olhos, cabelo
  // e barba de cada personagem, no mesmo esqueleto das pessoas acima (usa as animações delas)
  elenco: 'humanos/elenco.glb',
  // Roma (Shuriken Studio)
  legionario: 'romanos/roman-legionary-soldier.glb',
  // cenário (Shuriken Studio)
  banca: 'cenario/ancient-market-stall.glb',
  ceramica: 'cenario/classical-pottery-set.glb',
  objetos: 'cenario/ancient-greek-items-set.glb',
  olival: 'cenario/olive-grove-set.glb',
  colunas: 'cenario/classical-column-kit.glb',
  vila: 'cenario/roman-courtyard-villa.glb',
  basilica: 'cenario/roman-basilica.glb',
  aqueduto: 'cenario/roman-aqueduct-set.glb',
  // cenário e natureza (Quaternius, CC0 — convertidos para GLB)
  carroca: 'cenario/carroca.glb',
  sacos: 'cenario/sacos.glb',
  barril: 'cenario/barril.glb',
  feno: 'cenario/feno.glb',
  caixote: 'cenario/caixote.glb',
  fogueira: 'cenario/fogueira.glb',
  poco: 'cenario/poco.glb',
  'rocha-1': 'cenario/rocha-1.glb',
  'rocha-2': 'cenario/rocha-2.glb',
  'rocha-3': 'cenario/rocha-3.glb',
  tocha: 'cenario/tocha.glb',
  tora: 'cenario/tora.glb',
  trigo: 'plantas/trigo.glb',
  'trigo-verde': 'plantas/trigo-verde.glb',
  capim: 'plantas/capim.glb',
  'capim-2': 'plantas/capim-2.glb',
  arbusto: 'plantas/arbusto.glb',
  'arbusto-2': 'plantas/arbusto-2.glb',
  palmeira: 'plantas/palmeira.glb',
  'palmeira-baixa': 'plantas/palmeira-baixa.glb',
  'arvore-seca': 'plantas/arvore-seca.glb',
  // animais (Quaternius, CC0) — esqueleto + animações
  cavalo: 'animais/cavalo.glb',
  ovelha: 'animais/ovelha.glb',
  boi: 'animais/boi.glb',
  galo: 'animais/galo.glb',
};

const cache = new Map(); // chave → gltf
/** Geometrias e materiais dos modelos, compartilhados entre capítulos: nunca descartar. */
export const COMPARTILHADOS = new WeakSet();
let base = 'assets/';
export const estadoCarga = { pronto: false, falhas: [] };

export function definirBase(url) { base = url.endsWith('/') ? url : `${url}/`; }

/**
 * Carrega todo o catálogo. progresso(fração 0..1, bytes, total).
 * Falhas são registradas (não derrubam o jogo), e o motor avisa o jogador.
 */
export async function carregarTudo(progresso = () => {}) {
  const loader = new GLTFLoader();
  // hospedagens que não servem .glb recebem o mesmo glTF em JSON (buffers embutidos)
  const ext = typeof window !== 'undefined' && window.__ASSETS_EXT ? window.__ASSETS_EXT : '.glb';
  const chaves = Object.keys(CATALOGO);
  const prog = new Map();
  const tot = new Map();
  const avisar = () => {
    let b = 0;
    let t = 0;
    for (const k of chaves) { b += prog.get(k) || 0; t += tot.get(k) || 0; }
    const feitos = chaves.filter((k) => cache.has(k) || estadoCarga.falhas.includes(k)).length;
    progresso(t ? Math.min(0.99, b / t) * 0.85 + (feitos / chaves.length) * 0.15 : feitos / chaves.length, b, t);
  };
  await Promise.all(chaves.map((k) => new Promise((resolve) => {
    loader.load(base + CATALOGO[k].replace(/\.glb$/, ext), (g) => {
        g.scene.traverse((o) => { if (o.isMesh) { COMPARTILHADOS.add(o.geometry); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => COMPARTILHADOS.add(m)); } });
        cache.set(k, g); prog.set(k, tot.get(k) || 1); avisar(); resolve(); },
      (e) => { if (e.lengthComputable || e.total) tot.set(k, e.total); prog.set(k, e.loaded); avisar(); },
      (err) => { console.warn('[modelos] falhou', k, err?.message || err); estadoCarga.falhas.push(k); avisar(); resolve(); });
  })));
  estadoCarga.pronto = true;
  progresso(1);
  return estadoCarga;
}

export function tem(chave) { return cache.has(chave); }
export function gltf(chave) { return cache.get(chave); }

/** Clone com esqueleto próprio (personagens e animais). */
export function clonarAnimado(chave) {
  const g = cache.get(chave);
  if (!g) return null;
  const raiz = SkeletonUtils.clone(g.scene);
  raiz.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // malhas com esqueleto: a caixa de repouso não acompanha a animação
    }
  });
  return { raiz, clipes: g.animations };
}

/** Nomes dos personagens do elenco realista (filhos da cena de humanos/elenco.glb). */
export function nomesElenco() {
  const g = cache.get('elenco');
  return g ? g.scene.children.map((o) => o.name) : [];
}

/**
 * Clone de um personagem do elenco realista, com esqueleto próprio. O GLTFLoader torna os
 * nomes únicos no arquivo (Hips_1, Corpo_2...); o clone volta aos nomes do esqueleto para
 * que as faixas das animações encontrem os ossos.
 */
export function clonarDoElenco(nome) {
  const g = cache.get('elenco');
  const fonte = g?.scene.getObjectByName(nome);
  if (!fonte) return null;
  const raiz = SkeletonUtils.clone(fonte);
  raiz.position.set(0, 0, 0);
  raiz.traverse((o) => {
    if (o !== raiz) o.name = o.name.replace(/_\d+$/, '');
    if (o.isMesh) {
      o.castShadow = o.name !== 'Cilios' && o.name !== 'Olhos' && o.name !== 'Sobrancelhas';
      o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  return { raiz, extras: fonte.userData || {} };
}

/**
 * Animações das pessoas (Idle/Walk/Run) adaptadas a outro esqueleto com os mesmos nomes de
 * ossos: as rotações valem como estão; só o deslocamento do quadril muda de escala.
 */
const cacheAdaptado = new Map();
export function clipesAdaptados(chaveFonte, quadril) {
  const g = cache.get(chaveFonte);
  if (!g) return [];
  const id = `${chaveFonte}|${quadril.toFixed(3)}`;
  if (cacheAdaptado.has(id)) return cacheAdaptado.get(id);
  const hipsFonte = g.scene.getObjectByName('Hips');
  const f = quadril / (hipsFonte ? hipsFonte.position.y : 0.95);
  const lista = g.animations.map((c) => {
    const n = c.clone();
    n.tracks = n.tracks.filter((t) => !t.name.endsWith('.position') || t.name === 'Hips.position');
    for (const t of n.tracks) if (t.name === 'Hips.position') { t.values = t.values.slice(); for (let i = 0; i < t.values.length; i++) t.values[i] *= f; }
    return n;
  });
  cacheAdaptado.set(id, lista);
  return lista;
}

/** Clone estático (compartilha geometria e material). `nomes`: só esses nós (e descendentes). */
export function clonarEstatico(chave, nomes = null) {
  const g = cache.get(chave);
  if (!g) return null;
  let fonte = g.scene;
  const grupo = new THREE.Group();
  if (nomes) {
    g.scene.updateMatrixWorld(true);
    for (const n of nomes) {
      const no = g.scene.getObjectByName(n);
      if (!no) continue;
      const c = no.clone(true);
      // preserva a posição relativa à cena original e recentra depois
      no.matrixWorld.decompose(c.position, c.quaternion, c.scale);
      grupo.add(c);
    }
    fonte = grupo;
  } else {
    grupo.add(g.scene.clone(true));
  }
  grupo.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grupo;
}

/**
 * Geometria do modelo (ou só dos nós `nomes`) mesclada por material, normalizada:
 * escala `escala`, centrada em x/z, base no chão. Retorna [{ geometry, material }].
 * Usada para InstancedMesh: um modelo = 1 draw call por material.
 */
const cacheMescla = new Map();
export function mesclado(chave, { nomes = null, escala = 1, centrar = true } = {}) {
  const id = `${chave}|${nomes ? nomes.join(',') : '*'}|${escala}|${centrar}`;
  if (cacheMescla.has(id)) return cacheMescla.get(id);
  const g = cache.get(chave);
  if (!g) return null;
  g.scene.updateMatrixWorld(true);
  const porMat = new Map();
  const incluir = (o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    for (const a of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) geo.deleteAttribute(a);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const m = mats[0];
    if (!porMat.has(m)) porMat.set(m, []);
    porMat.get(m).push(geo.index ? geo.toNonIndexed() : geo);
  };
  if (nomes) {
    for (const n of nomes) g.scene.getObjectByName(n)?.traverse(incluir);
  } else g.scene.traverse(incluir);
  const caixa = new THREE.Box3();
  const partes = [];
  for (const [material, geos] of porMat) {
    // atributos iguais em todas as partes (uv/color podem faltar em algumas)
    const temUv = geos.every((x) => x.attributes.uv);
    const temCor = geos.every((x) => x.attributes.color);
    for (const x of geos) { if (!temUv && x.attributes.uv) x.deleteAttribute('uv'); if (!temCor && x.attributes.color) x.deleteAttribute('color'); }
    const geo = mergeGeometries(geos, false);
    if (!geo) continue;
    geo.scale(escala, escala, escala);
    geo.computeBoundingBox();
    caixa.union(geo.boundingBox);
    partes.push({ geometry: geo, material });
    COMPARTILHADOS.add(geo);
    COMPARTILHADOS.add(material);
  }
  if (centrar && partes.length) {
    const cx = (caixa.min.x + caixa.max.x) / 2;
    const cz = (caixa.min.z + caixa.max.z) / 2;
    for (const p of partes) { p.geometry.translate(-cx, -caixa.min.y, -cz); p.geometry.computeBoundingSphere(); }
    caixa.translate(new THREE.Vector3(-cx, -caixa.min.y, -cz));
  }
  partes.tamanho = caixa.getSize(new THREE.Vector3());
  cacheMescla.set(id, partes);
  return partes;
}

/** Instancia um modelo mesclado em várias posições (uma InstancedMesh por material). */
export function instanciarModelo(partes, matrizes, { sombra = true, receber = true } = {}) {
  const grupo = new THREE.Group();
  if (!partes || !matrizes.length) return grupo;
  for (const p of partes) {
    const im = new THREE.InstancedMesh(p.geometry, p.material, matrizes.length);
    matrizes.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = sombra;
    im.receiveShadow = receber;
    im.computeBoundingSphere();
    grupo.add(im);
  }
  return grupo;
}

/** Malha estática única (mesclada) de um modelo — para peças únicas grandes (vila, basílica, aqueduto). */
export function peca(chave, opts = {}) {
  const partes = mesclado(chave, opts);
  const g = new THREE.Group();
  if (!partes) return g;
  for (const p of partes) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = opts.sombra ?? true;
    m.receiveShadow = true;
    g.add(m);
  }
  g.userData.tamanho = partes.tamanho;
  return g;
}

/** Ação de animação pelo nome (aceita 'Armature|Walk'). */
export function clipe(clipes, ...nomes) {
  for (const n of nomes) {
    const c = clipes.find((x) => x.name === n || x.name.endsWith(`|${n}`));
    if (c) return c;
  }
  return null;
}
