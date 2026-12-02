/**
 * Constrói um capítulo a partir do mapa em grade: arquitetura de Jerusalém em volumes simples,
 * fachos de luz falsos (aditivos, sem pós-processamento), lampiões e portão.
 * Também fornece a colisão (círculo contra caixas da grade).
 */
import * as THREE from 'three';
import { DERIVADAS, cor, misturar } from './paleta.js';
import { MAT_VC, parte, mesclar, Cil, Esf, Cx, Cone } from './geo.js';
import { tem, mesclado, instanciarModelo, estadoCarga, COMPARTILHADOS } from './modelos.js';

export const CELULA = 2; // metros
export const ESPEC = Object.freeze({
  alturaParede: 5,
  alturaParedeCorte: 0.7,
  alturaInterna: 2.4, // muros internos: não tapam o jogo
  alturaMuro: 0.9,
  alturaColuna: 5.5,
  raioLuzLampiao: 3.6, // zona segura de um lampião aceso
  raioLuzFacho: 1.7, // zona segura de um facho
  raioAcender: 1.7,
  tempoAcender: 0.9, // s
  // direção de onde vem a luz do mundo (alto, fundo-esquerda): define fachos e sombras projetadas
  dirLua: new THREE.Vector3(-0.32, 1, -0.48).normalize(),
});

// ---------------------------------------------------------------- texturas utilitárias

let _texHalo = null;
export function texturaHalo() {
  if (_texHalo) return _texHalo;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.08)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  _texHalo = new THREE.CanvasTexture(c);
  _texHalo.colorSpace = THREE.SRGBColorSpace;
  return _texHalo;
}

/** Halo controlado: substitui bloom. Raio fixo, sem estourar. */
export function criarHalo(nomeCor, escala, opacidade) {
  const m = new THREE.SpriteMaterial({
    map: texturaHalo(), color: cor(nomeCor), transparent: true, opacity: opacidade,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(escala);
  s.renderOrder = 5;
  return s;
}

// ---------------------------------------------------------------- materiais de luz (shaders pequenos)

const vertFacho = /* glsl */`
  varying float vAlt; varying vec3 vN; varying vec3 vV;
  void main() {
    vAlt = uv.y;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const fragFacho = /* glsl */`
  uniform vec3 uCor; uniform float uForca; uniform float uTempo;
  varying float vAlt; varying vec3 vN; varying vec3 vV;
  void main() {
    float borda = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
    float alt = smoothstep(0.0, 0.06, vAlt) * (1.0 - smoothstep(0.25, 1.0, vAlt));
    float respira = 0.92 + 0.08 * sin(uTempo * 0.6 + vAlt * 5.0);
    gl_FragColor = vec4(uCor * borda * alt * uForca * respira, 1.0);
  }`;

export function materialFacho(nomeCor, forca) {
  return new THREE.ShaderMaterial({
    uniforms: { uCor: { value: cor(nomeCor) }, uForca: { value: forca }, uTempo: { value: 0 } },
    vertexShader: vertFacho, fragmentShader: fragFacho,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

const fragPoca = /* glsl */`
  uniform vec3 uCor; uniform float uForca; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = pow(1.0 - smoothstep(0.0, 1.0, r), 2.0) * uForca;
    gl_FragColor = vec4(uCor * a, 1.0);
  }`;
const fragPocaEscura = /* glsl */`
  uniform vec3 uCor; uniform float uForca; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.1, 1.0, r)) * uForca;
    gl_FragColor = vec4(uCor, a);
  }`;
const vertUv = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

/** Poça de luz no piso (decalque aditivo). */
export function criarPoca(nomeCor, raio, forca, escura = false) {
  const geo = new THREE.PlaneGeometry(raio * 2, raio * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCor: { value: escura ? cor('tinta') : cor(nomeCor) }, uForca: { value: forca } },
    vertexShader: vertUv, fragmentShader: escura ? fragPocaEscura : fragPoca,
    transparent: true, depthWrite: false,
    blending: escura ? THREE.NormalBlending : THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.02;
  m.renderOrder = 2;
  return m;
}

/** Anel de progresso no piso (acender) — mesma linguagem de luz, cor brasa. */
const fragAnel = /* glsl */`
  uniform vec3 uCor; uniform float uProg; uniform float uForca; varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5; float r = length(p) * 2.0;
    float ang = atan(p.x, -p.y) / 6.28318 + 0.5;
    float faixa = smoothstep(0.80, 0.86, r) * (1.0 - smoothstep(0.92, 0.98, r));
    float trilho = faixa * 0.18;
    float cheio = faixa * step(ang, uProg);
    gl_FragColor = vec4(uCor * (trilho + cheio) * uForca, 1.0);
  }`;
export function criarAnel(raio) {
  const geo = new THREE.PlaneGeometry(raio * 2, raio * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCor: { value: cor('brasa') }, uProg: { value: 0 }, uForca: { value: 0 } },
    vertexShader: vertUv, fragmentShader: fragAnel,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.03;
  m.renderOrder = 3;
  return m;
}

// partículas de poeira dentro dos fachos
const vertPoeira = /* glsl */`
  attribute float aSemente;
  uniform float uTempo; uniform float uAltura; uniform float uPx; uniform vec2 uIncl;
  varying float vA;
  void main() {
    vec3 p = position;
    float y = mod(p.y - uTempo * 0.12 * (0.4 + aSemente), uAltura);
    p.y = y;
    p.xz += uIncl * y;
    p.x += sin(uTempo * 0.3 + aSemente * 20.0) * 0.12;
    p.z += cos(uTempo * 0.23 + aSemente * 13.0) * 0.12;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uPx * (0.6 + aSemente) / -mv.z;
    vA = smoothstep(0.0, 1.2, y) * (1.0 - smoothstep(uAltura * 0.35, uAltura * 0.8, y));
    gl_Position = projectionMatrix * mv;
  }`;
const fragPoeira = /* glsl */`
  uniform vec3 uCor; uniform float uForca; varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = (1.0 - smoothstep(0.1, 0.5, d)) * vA * uForca;
    gl_FragColor = vec4(uCor * a, 1.0);
  }`;

function criarPoeira(raio, altura, qtd, inclina, px) {
  const pos = new Float32Array(qtd * 3);
  const sem = new Float32Array(qtd);
  for (let i = 0; i < qtd; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * raio;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.random() * altura;
    pos[i * 3 + 2] = Math.sin(a) * r;
    sem[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSemente', new THREE.BufferAttribute(sem, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTempo: { value: 0 }, uAltura: { value: altura }, uPx: { value: px },
      uIncl: { value: new THREE.Vector2(inclina.x, inclina.z) },
      uCor: { value: cor('osso') }, uForca: { value: 0.55 },
    },
    vertexShader: vertPoeira, fragmentShader: fragPoeira,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

/** Facho de luz vindo de uma abertura no alto (composição + zona de recarga). */
export function criarFacho(nomeCor, raioBase, forca, { poeira = true, px = 60 } = {}) {
  const g = new THREE.Group();
  const d = ESPEC.dirLua;
  const altura = 12;
  const inclina = new THREE.Vector3(d.x / d.y, 0, d.z / d.y); // deslocamento horizontal por metro de altura
  const topo = new THREE.Vector3(inclina.x * altura, altura, inclina.z * altura);
  const comp = topo.length();
  const geo = new THREE.CylinderGeometry(raioBase * 0.72, raioBase, comp, 24, 1, true);
  const mat = materialFacho(nomeCor, forca);
  const cone = new THREE.Mesh(geo, mat);
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), topo.clone().normalize());
  cone.position.copy(topo).multiplyScalar(0.5);
  cone.renderOrder = 6;
  g.add(cone);
  const poca = criarPoca(nomeCor, raioBase * 1.6, forca * 1.1);
  g.add(poca);
  let pts = null;
  if (poeira) {
    pts = criarPoeira(raioBase * 0.8, altura * 0.6, 70, inclina, px);
    g.add(pts);
  }
  g.userData = { cone, poca, pts, mat };
  return g;
}

// ---------------------------------------------------------------- materiais e utilitários

function materiais(def) {
  const corParede = def.corParede ? DERIVADAS[def.corParede] || cor(def.corParede) : misturar('pedra', 'ardosia', 0.35);
  const pedra = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  const parede = new THREE.MeshStandardMaterial({ color: corParede, roughness: 0.95 });
  const topo = new THREE.MeshStandardMaterial({ color: DERIVADAS.topoParede, roughness: 1 });
  const casa = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const coluna = new THREE.MeshStandardMaterial({ color: misturar('pedra', 'poeira', 0.35), roughness: 0.9 });
  const muro = new THREE.MeshStandardMaterial({ color: misturar('pedra', 'poeira', 0.2), roughness: 0.93 });
  const ferro = new THREE.MeshStandardMaterial({ color: DERIVADAS.ferro, roughness: 0.48, metalness: 0.6 });
  const cobre = new THREE.MeshStandardMaterial({ color: DERIVADAS.cobre, roughness: 0.55, metalness: 0.45 });
  const madeira = new THREE.MeshStandardMaterial({ color: DERIVADAS.madeira, roughness: 0.9 });
  const folha = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const vazio = new THREE.MeshBasicMaterial({ color: cor('tinta') });
  const tecido = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
  const barro = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  return { pedra, parede, topo, casa, coluna, muro, ferro, cobre, madeira, folha, vazio, tecido, barro, corParede };
}

function semente(n) {
  let s = n >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const _M = new THREE.Matrix4();
const _M2 = new THREE.Matrix4();
const _M3 = new THREE.Matrix4();
const _Q = new THREE.Quaternion();
const _E = new THREE.Euler();
const _P = new THREE.Vector3();
const _S = new THREE.Vector3();
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}
function instanciar(geo, material, matrizes, cores, sombra = true) {
  const m = new THREE.InstancedMesh(geo, material, Math.max(1, matrizes.length));
  m.count = matrizes.length;
  matrizes.forEach((mx, i) => m.setMatrixAt(i, mx));
  if (cores && cores.length) cores.forEach((c, i) => m.setColorAt(i, c));
  m.castShadow = sombra;
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------- cenário GLB (modelos fornecidos)

/** Peças dos kits: modelo, nós usados e escala para metros do jogo. */
const PECAS = {
  banca: { k: 'banca', esc: 0.2 },
  anfora: { k: 'ceramica', nomes: ['Amphora_Tall'], esc: 0.26 },
  anforaTampa: { k: 'ceramica', nomes: ['Amphora_Lidded'], esc: 0.26 },
  vaso: { k: 'ceramica', nomes: ['Vase_Wide'], esc: 0.24 },
  oliveiraA: { k: 'olival', nomes: ['OliveTree_A'], esc: 0.3 },
  oliveiraB: { k: 'olival', nomes: ['OliveTree_B'], esc: 0.3 },
  prensa: { k: 'olival', nomes: ['OlivePress'], esc: 0.3 },
  cestoOlivas: { k: 'olival', nomes: ['Basket_Olives_Tall'], esc: 0.25 },
  coluna: { k: 'colunas', nomes: ['Column_Full'], esc: 5.5 / 13 },
  colunaPartida: { k: 'colunas', nomes: ['Column_Broken'], esc: 5.5 / 13 },
  palmeira: { k: 'palmeira', esc: 0.62 },
  palmeiraBaixa: { k: 'palmeira-baixa', esc: 0.8 },
  arvoreSeca: { k: 'arvore-seca', esc: 1.1 },
  carroca: { k: 'carroca', esc: 1 },
  sacos: { k: 'sacos', esc: 0.7 },
  barril: { k: 'barril', esc: 0.85 },
  feno: { k: 'feno', esc: 1 },
  caixote: { k: 'caixote', esc: 0.8 },
  fogueira: { k: 'fogueira', esc: 1 },
  poco: { k: 'poco', esc: 1 },
  rocha1: { k: 'rocha-1', esc: 1 },
  rocha2: { k: 'rocha-2', esc: 1 },
  rocha3: { k: 'rocha-3', esc: 1 },
  tocha: { k: 'tocha', esc: 1.5 },
  tora: { k: 'tora', esc: 1 },
  trigo: { k: 'trigo', esc: 1 },
  trigoVerde: { k: 'trigo-verde', esc: 1 },
  capim: { k: 'capim', esc: 1.2 },
  arbusto: { k: 'arbusto', esc: 1.1 },
  arbusto2: { k: 'arbusto-2', esc: 1.1 },
  basilica: { k: 'basilica', esc: 0.42 },
  aqueduto: { k: 'aqueduto', esc: 0.32 },
  vila: { k: 'vila', esc: 0.4 },
};
const temPeca = (n) => estadoCarga.pronto && PECAS[n] && tem(PECAS[n].k);
const partesPeca = (n) => (temPeca(n) ? mesclado(PECAS[n].k, { nomes: PECAS[n].nomes || null, escala: PECAS[n].esc }) : null);
/** Acumula instâncias por peça e cria uma InstancedMesh por material no fim. */
function criarLote() {
  const lote = new Map();
  return {
    por(n, x, y, z, ry = 0, s = 1) {
      if (!temPeca(n)) return false;
      if (!lote.has(n)) lote.set(n, []);
      lote.get(n).push(mat(x, y, z, 0, ry, 0, s, s, s));
      this.ultimo = lote.get(n).length - 1;
      return true;
    },
    montar(grupo, { sombra = true } = {}) {
      const saida = {};
      for (const [n, ms] of lote) {
        const g = instanciarModelo(partesPeca(n), ms, { sombra, receber: true });
        grupo.add(g);
        saida[n] = { g, ms };
      }
      return saida;
    },
  };
}

const SOLIDO_CHEIO = new Set(['#', ' ', 'C', 'G']);
// faces de uma célula: [dc, dr, rotação Y] (sul, norte, leste, oeste)
const FACES = [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]];
const BAIXOS = new Set(['=', 'M', 'J', 'W', 't', 'F']);

// ---------------------------------------------------------------- decorações (cruzes, trono, objetos de cena)

const DECOS = {
  cruz: () => [
    parte(Cx(0.26, 4.4, 0.22), 'madeira', [0, 2.2, 0]),
    parte(Cx(2.0, 0.22, 0.2), 'madeira', [0, 3.35, 0]),
    parte(Cx(0.6, 0.12, 0.05), 'linho', [0, 4.0, 0.13]),
  ],
  trave: () => [parte(Cx(2.0, 0.2, 0.18), 'madeira', [0, 0.1, 0])],
  trono: () => [
    parte(Cx(1.0, 0.5, 0.8), 'calcario', [0, 0.25, 0]),
    parte(Cx(0.8, 0.45, 0.6), 'veste5', [0, 0.72, 0]),
    parte(Cx(0.8, 0.9, 0.12), 'bronze', [0, 1.2, -0.3]),
  ],
  estrado: () => [parte(Cx(3.6, 0.35, 2.4), 'calcario', [0, 0.175, 0])],
  bacia: () => [
    parte(Cil(0.06, 0.08, 0.8, 8), 'bronze', [0, 0.4, 0]),
    parte(Cil(0.32, 0.18, 0.14, 12), 'bronze', [0, 0.86, 0]),
    parte(Cil(0.27, 0.27, 0.02, 12), 'azinhavre', [0, 0.92, 0]),
  ],
  pao: () => [parte(Esf(0.12, 10, 6), 'barro', [0, 0.42, 0], [0, 0, 0], [1, 0.45, 1])],
  calice: () => [parte(Cil(0.07, 0.03, 0.12, 10), 'bronze', [0, 0.46, 0]), parte(Cil(0.04, 0.06, 0.04, 8), 'bronze', [0, 0.38, 0])],
  tabuinha: () => [parte(Cx(0.5, 0.06, 0.36), 'madeira', [0, 0.95, 0]), parte(Cx(0.44, 0.065, 0.3), 'barro', [0, 0.96, 0])],
  carta: () => [parte(Cil(0.05, 0.05, 0.42, 8), 'linho', [0, 0.95, 0], [0, 0, Math.PI / 2]), parte(Cx(0.06, 0.05, 0.05), 'sangue', [0, 0.97, 0])],
  selo: () => [parte(Cil(0.09, 0.09, 0.05, 12), 'sangue', [0, 0.93, 0]), parte(Cx(0.5, 0.05, 0.35), 'madeira', [0, 0.88, 0])],
  moedas: () => [parte(Esf(0.08, 8, 6), 'madeira', [0, 0.95, 0], [0, 0, 0], [1, 1.2, 1]), parte(Cil(0.04, 0.04, 0.01, 8), 'bronze', [0.13, 0.91, 0.02])],
  mesinha: () => [parte(Cx(0.8, 0.85, 0.6), 'madeira', [0, 0.425, 0])],
  lanterna: () => [parte(Cx(0.16, 0.24, 0.16), 'ferro', [0, 0.12, 0])],
  pedra: () => [parte(new THREE.DodecahedronGeometry(0.7, 0), 'pedra', [0, 0.45, 0], [0.3, 0.5, 0], [1.2, 0.7, 1])],
  manto: () => [parte(Cx(0.9, 0.05, 0.6), 'linho', [0, 0.03, 0], [0, 0.4, 0])],
};

// ---------------------------------------------------------------- construção do capítulo

export function construirFase(def, { maxLuzes = 5, detalhe = 2 } = {}) {
  const mapa = def.mapa;
  const H = mapa.length;
  const W = mapa[0].length;
  const grupo = new THREE.Group();
  const mats = materiais(def);
  const aleat = semente(W * 131 + H * 7 + (def.semente || 0));
  const descartaveis = [];
  let luzesUsadas = 0;
  const pedirLuz = (nomeCor, intens, dist, decai) => {
    if (luzesUsadas >= maxLuzes) return null;
    luzesUsadas++;
    return new THREE.PointLight(cor(nomeCor), intens, dist, decai);
  };

  const cx = (c) => (c - (W - 1) / 2) * CELULA;
  const cz = (r) => (r - (H - 1) / 2) * CELULA;
  const celula = (c, r) => (r >= 0 && r < H && c >= 0 && c < W ? mapa[r][c] : ' ');
  const temPiso = (ch) => ch !== '#' && ch !== ' ';
  const celDe = (p) => [Math.round(p.x / CELULA + (W - 1) / 2), Math.round(p.z / CELULA + (H - 1) / 2)];
  // rotação que vira a frente (+Z do modelo) para o lado com mais chão livre (prefere o sul, a câmera)
  const frenteLivre = (c, r) => {
    let melhor = 0;
    let pts = -1;
    for (const [dc, dr, ry] of FACES) {
      let n = 0;
      for (let k = 1; k <= 3; k++) if (temPiso(celula(c + dc * k, r + dr * k)) && celula(c + dc * k, r + dr * k) !== 'C') n++; else break;
      if (dr === 1) n += 0.5;
      if (n > pts) { pts = n; melhor = ry; }
    }
    return melhor;
  };

  const perfilJarro = [[0, 0], [0.12, 0.02], [0.2, 0.15], [0.22, 0.3], [0.17, 0.48], [0.08, 0.56], [0.07, 0.64], [0.1, 0.66]].map(([a, b]) => new THREE.Vector2(a, b));
  const lampioes = [];
  const fachos = [];
  const colunas = [];
  const fogueiras = [];
  const copas = []; // copas de árvores que encolhem quando tapam o jogador
  const lote = criarLote(); // cenário GLB instanciado
  const arvores = []; // árvores GLB: {n, i, x, z, alt, esc, base}
  const decos = {};
  let inicio = new THREE.Vector3();
  let saida = null;
  let sepulcro = null;

  // --- piso: lajes de 1 m com juntas finas (pedra/calcário) ou terra batida lisa
  const corPiso = def.piso === 'terra' ? DERIVADAS.terra : def.piso === 'calcario' ? DERIVADAS.calcario : cor('pedra');
  const lajes = [];
  const coresLaje = [];
  const terras = [];
  const coresTerra = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = mapa[r][c];
    if (!temPiso(ch)) continue;
    const terra = ch === ',' || def.piso === 'terra';
    if (terra) {
      terras.push(mat(cx(c), -0.15, cz(r)));
      coresTerra.push((ch === ',' ? DERIVADAS.terra : corPiso).clone().multiplyScalar(0.94 + aleat() * 0.08));
    } else {
      for (const [ox, oz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const sx = 0.9 + aleat() * 0.07;
        lajes.push(mat(cx(c) + ox + (aleat() - 0.5) * 0.03, -0.15 - aleat() * 0.015, cz(r) + oz + (aleat() - 0.5) * 0.03, 0, 0, 0, sx, 1, 0.92 + aleat() * 0.06));
        coresLaje.push(corPiso.clone().multiplyScalar(0.88 + aleat() * 0.14));
      }
    }
  }
  const geoLaje = new THREE.BoxGeometry(1.06, 0.3, 1.06);
  const geoTerra = new THREE.BoxGeometry(CELULA + 0.02, 0.3, CELULA + 0.02);
  if (lajes.length) grupo.add(instanciar(geoLaje, mats.pedra, lajes, coresLaje, false));
  if (terras.length) grupo.add(instanciar(geoTerra, mats.pedra, terras, coresTerra, false));
  descartaveis.push(geoLaje, geoTerra);

  const geoBase = new THREE.PlaneGeometry(W * CELULA + 240, H * CELULA + 240);
  geoBase.rotateX(-Math.PI / 2);
  // junta = o próprio piso mais escuro (nunca preto chapado)
  const base = new THREE.Mesh(geoBase, new THREE.MeshBasicMaterial({ color: corPiso.clone().multiplyScalar(0.42) }));
  base.position.y = -0.32;
  grupo.add(base);

  // --- paredes (última linha = parede de corte, baixa)
  const altas = [];
  const cortes = [];
  const internas = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (mapa[r][c] !== '#') continue;
    if (r === H - 1) cortes.push(mat(cx(c), ESPEC.alturaParedeCorte / 2, cz(r)));
    else if (r === 0 || c === 0 || c === W - 1) altas.push(mat(cx(c), ESPEC.alturaParede / 2, cz(r)));
    else internas.push(mat(cx(c), ESPEC.alturaInterna / 2, cz(r), 0, 0, 0, 1, ESPEC.alturaInterna / ESPEC.alturaParede, 1));
  }
  const matsParede = [mats.parede, mats.parede, mats.topo, mats.parede, mats.parede, mats.parede];
  const geoParede = new THREE.BoxGeometry(CELULA, ESPEC.alturaParede, CELULA);
  const geoCorte = new THREE.BoxGeometry(CELULA, ESPEC.alturaParedeCorte, CELULA);
  grupo.add(instanciar(geoParede, matsParede, altas));
  if (internas.length) grupo.add(instanciar(geoParede, mats.parede, internas));
  grupo.add(instanciar(geoCorte, matsParede, cortes, null, false));
  descartaveis.push(geoParede, geoCorte);

  // ameias no alto das muralhas (ritmo e escala)
  const ameias = [];
  for (let r = 0; r < H - 1; r++) for (let c = 0; c < W; c++) {
    if (mapa[r][c] !== '#' || !(r === 0 || c === 0 || c === W - 1)) continue;
    for (const k of [-0.5, 0.5]) ameias.push(mat(cx(c) + k * 0.9, ESPEC.alturaParede + 0.25, cz(r)));
  }
  const geoAmeia = new THREE.BoxGeometry(0.55, 0.5, 0.55);
  grupo.add(instanciar(geoAmeia, mats.parede, ameias));
  descartaveis.push(geoAmeia);

  // --- casas de terraço (volume de 3,2 m, porta e janelas escuras na face sul)
  const casas = [];
  const coresCasa = [];
  const vaos = [];
  const baseCasa = def.piso === 'terra' ? DERIVADAS.calcario.clone().multiplyScalar(0.85) : DERIVADAS.calcario;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (mapa[r][c] !== 'C') continue;
    const alt = 2.8 + (((c * 7 + r * 13) % 3) * 0.3);
    casas.push(mat(cx(c), alt / 2, cz(r), 0, 0, 0, 1, alt / 3.2, 1));
    coresCasa.push(baseCasa.clone().multiplyScalar(0.82 + aleat() * 0.2));
    // portas e janelas em todas as faces que dão para a rua (a câmera 3D vê a casa por todos os lados)
    for (const [dc, dr, ry] of FACES) {
      const viz = celula(c + dc, r + dr);
      if (!temPiso(viz) || viz === 'C') continue;
      const fx = cx(c) + dc * (CELULA / 2 + 0.01);
      const fz = cz(r) + dr * (CELULA / 2 + 0.01);
      const lado = (aleat() - 0.5);
      if (aleat() < 0.55) vaos.push(mat(fx + (dr ? lado * 0.6 : 0), 0.85, fz + (dc ? lado * 0.6 : 0), 0, ry, 0, 0.75, 1.7, 0.04));
      if (aleat() < 0.7) vaos.push(mat(fx + (dr ? -lado * 0.9 : 0), 2.15, fz + (dc ? -lado * 0.9 : 0), 0, ry, 0, 0.35, 0.38, 0.04));
    }
  }
  // detalhes: parapeito do terraço, pontas de vigas, toldos de porta, cestos e jarros encostados
  const detalhes = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (mapa[r][c] !== 'C') continue;
    const alt = 2.8 + (((c * 7 + r * 13) % 3) * 0.3);
    const x = cx(c);
    const z = cz(r);
    detalhes.push(parte(Cx(CELULA + 0.12, 0.16, CELULA + 0.12), 'calcario', [x, alt + 0.02, z]));
    for (const [dc, dr, ry] of FACES) {
      const viz = celula(c + dc, r + dr);
      if (!temPiso(viz) || viz === 'C') continue;
      // eixo ao longo da fachada (t) e para fora dela (n)
      const tx = dr ? 1 : 0;
      const tz = dc ? 1 : 0;
      const ponto = (t, n, y) => [x + tx * t + dc * (CELULA / 2 + n), y, z + tz * t + dr * (CELULA / 2 + n)];
      for (const vt of [-0.6, 0, 0.6]) detalhes.push(parte(Cil(0.06, 0.06, 0.35, 6), 'madeira', ponto(vt, 0.12, alt - 0.35), [dr ? Math.PI / 2 : 0, 0, dc ? Math.PI / 2 : 0]));
      if (aleat() < 0.3) detalhes.push(parte(Cx(1.1, 0.04, 0.7), ['veste3', 'veste2', 'veste1', 'veste5'][(c + r) % 4], ponto(0, 0.33, 2.0), [0.3 * dr, ry, -0.3 * dc]));
      if (aleat() < 0.35) {
        const p = ponto((aleat() - 0.5) * 1.2, 0.25, 0);
        const bens = ['sacos', 'barril', 'caixote', 'anfora', 'feno', 'vaso'];
        const n = bens[Math.floor(aleat() * bens.length)];
        if (lote.por(n, p[0], 0, p[2], aleat() * 6, n === 'sacos' ? 0.55 : 0.85)) { /* GLB */ }
        else if (aleat() < 0.5) detalhes.push(parte(Cil(0.2, 0.16, 0.34, 8), 'madeira', [p[0], 0.17, p[2]]));
        else detalhes.push(parte(new THREE.LatheGeometry(perfilJarro, 8), 'barro', p, [0, 0, 0], [0.9, 0.9, 0.9]));
      }
    }
  }
  if (detalhes.length) {
    const m = new THREE.Mesh(mesclar(detalhes), MAT_VC);
    m.castShadow = true;
    m.receiveShadow = true;
    grupo.add(m);
  }
  const geoCasa = new THREE.BoxGeometry(CELULA, 3.2, CELULA);
  const matsCasa = [mats.casa, mats.casa, mats.topo, mats.casa, mats.casa, mats.casa];
  grupo.add(instanciar(geoCasa, matsCasa, casas, coresCasa));
  const geoVao = new THREE.BoxGeometry(1, 1, 1);
  grupo.add(instanciar(geoVao, mats.vazio, vaos, null, false));
  descartaveis.push(geoCasa, geoVao);

  // --- horizonte: casario distante, o Templo e as colinas (dá profundidade à câmera 3D)
  {
    const raioMin = Math.max(W, H) * CELULA * 0.5 + 10;
    const blocos = [];
    const coresBloco = [];
    for (let i = 0; i < 150; i++) {
      const a = aleat() * Math.PI * 2;
      const rr = raioMin + aleat() * 55;
      const w = 4 + aleat() * 7;
      const h = 3 + aleat() * 7 + (rr > raioMin + 35 ? 4 : 0);
      blocos.push(mat(Math.cos(a) * rr, h / 2 - 0.3, Math.sin(a) * rr, 0, aleat() * 3, 0, w, h, 3 + aleat() * 6));
      coresBloco.push(DERIVADAS.calcario.clone().multiplyScalar(0.7 + aleat() * 0.3));
    }
    const geoB = new THREE.BoxGeometry(1, 1, 1);
    const iB = instanciar(geoB, mats.casa, blocos, coresBloco, false);
    iB.receiveShadow = false;
    grupo.add(iB);
    // o Templo de Herodes ao norte-nordeste: plataforma, santuário alto, colunatas
    const templo = [];
    const tx = raioMin * 0.55 + 25;
    const tz = -raioMin - 30;
    templo.push(parte(Cx(70, 9, 45), 'calcario', [tx, 4.5, tz]));
    templo.push(parte(Cx(16, 26, 20), 'linho', [tx, 22, tz]));
    templo.push(parte(Cx(22, 4, 2), 'bronze', [tx, 30, tz + 10.5]));
    for (let k = -6; k <= 6; k++) templo.push(parte(Cil(0.7, 0.7, 7, 8), 'linho', [tx + k * 5, 12.5, tz + 21]));
    templo.push(parte(Cx(66, 1.2, 4), 'calcario', [tx, 16.5, tz + 21]));
    const mT = new THREE.Mesh(mesclar(templo), MAT_VC);
    grupo.add(mT);
    // colinas (monte das Oliveiras a leste)
    const colinas = [];
    for (let i = 0; i < 7; i++) {
      const a = -0.6 + i * 0.35 + aleat() * 0.2;
      const rr = raioMin + 75 + aleat() * 30;
      colinas.push(parte(new THREE.SphereGeometry(1, 16, 10), 'folha', [Math.cos(a) * rr, -6, Math.sin(a) * rr], [0, aleat() * 3, 0], [38 + aleat() * 20, 18 + aleat() * 10, 30]));
    }
    grupo.add(new THREE.Mesh(mesclar(colinas), MAT_VC));
  }

  // --- muros baixos
  const muros = [];
  const capas = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (mapa[r][c] !== '=') continue;
    muros.push(mat(cx(c), ESPEC.alturaMuro / 2, cz(r)));
    capas.push(mat(cx(c), ESPEC.alturaMuro + 0.06, cz(r)));
  }
  const geoMuro = new THREE.BoxGeometry(CELULA, ESPEC.alturaMuro, CELULA * 0.8);
  const geoCapa = new THREE.BoxGeometry(CELULA, 0.12, CELULA * 0.8 + 0.16);
  grupo.add(instanciar(geoMuro, mats.muro, muros), instanciar(geoCapa, mats.coluna, capas));
  descartaveis.push(geoMuro, geoCapa);

  // --- oliveiras e palmeiras
  const troncos = [];
  const coresTronco = [];
  const blobs = [];
  const coresBlob = [];
  const troncosP = [];
  const folhasP = [];
  const coresFolha = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = mapa[r][c];
    const x = cx(c) + (aleat() - 0.5) * 0.4;
    const z = cz(r) + (aleat() - 0.5) * 0.4;
    if (ch === 'T' && temPeca('oliveiraA')) {
      const n = aleat() < 0.5 ? 'oliveiraA' : 'oliveiraB';
      const s = 0.85 + aleat() * 0.3;
      lote.por(n, x, 0, z, aleat() * 6, s);
      arvores.push({ n, i: lote.ultimo, x, z, alt: 3.2 * s, raio: 2.0 * s, oliveira: true, esc: 1 });
    } else if (ch === 'Y' && temPeca('palmeira')) {
      const s = 0.85 + aleat() * 0.3;
      lote.por('palmeira', x, 0, z, aleat() * 6, s);
      arvores.push({ n: 'palmeira', i: lote.ultimo, x, z, alt: 4.2 * s, raio: 2.4 * s, esc: 1 });
    } else if (ch === 'T') {
      const inc = (aleat() - 0.5) * 0.35;
      troncos.push(mat(x, 0.8, z, inc, aleat() * 6, -inc, 1, 1, 1));
      coresTronco.push(DERIVADAS.madeira.clone().multiplyScalar(0.8 + aleat() * 0.3));
      const nb = 3;
      for (let k = 0; k < nb; k++) {
        const ang = (k / nb) * Math.PI * 2 + aleat();
        const s = 0.85 + aleat() * 0.35;
        const bx = x + Math.cos(ang) * 0.45;
        const bz = z + Math.sin(ang) * 0.45;
        const by = 2.0 + aleat() * 0.4;
        const m = mat(bx, by, bz, aleat(), aleat() * 6, 0, s * 1.15, s * 0.6, s);
        copas.push({ tipo: 'oliveira', idx: blobs.length, x, z, alt: by + 0.6, base: m.clone(), esc: 1 });
        blobs.push(m);
        coresBlob.push(DERIVADAS.folha.clone().lerp(DERIVADAS.calcario, 0.18).multiplyScalar(0.8 + aleat() * 0.3));
      }
    } else if (ch === 'Y') {
      troncosP.push(mat(x, 2.1, z, (aleat() - 0.5) * 0.12, 0, (aleat() - 0.5) * 0.12));
      for (let k = 0; k < 7; k++) {
        const ang = (k / 7) * Math.PI * 2 + aleat() * 0.4;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(x + Math.sin(ang) * 0.7, 4.15, z + Math.cos(ang) * 0.7),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, ang, 0, 'YXZ')),
          new THREE.Vector3(1, 1, 1),
        );
        copas.push({ tipo: 'palmeira', idx: folhasP.length, x, z, alt: 4.4, base: m.clone(), esc: 1 });
        folhasP.push(m);
        coresFolha.push(DERIVADAS.folha.clone().multiplyScalar(0.9 + aleat() * 0.3));
      }
    }
  }
  const geoTronco = new THREE.CylinderGeometry(0.12, 0.22, 1.7, 6);
  const geoBlob = new THREE.IcosahedronGeometry(1, 1);
  const geoTroncoP = new THREE.CylinderGeometry(0.1, 0.17, 4.3, 6);
  const geoFolhaP = new THREE.BoxGeometry(0.32, 0.04, 1.7);
  const iTroncos = instanciar(geoTronco, mats.pedra, troncos, coresTronco);
  const iBlobs = instanciar(geoBlob, mats.folha, blobs, coresBlob);
  const iTroncosP = instanciar(geoTroncoP, mats.madeira, troncosP);
  const iFolhasP = instanciar(geoFolhaP, mats.folha, folhasP, coresFolha);
  grupo.add(iTroncos, iBlobs, iTroncosP, iFolhasP);
  descartaveis.push(geoTronco, geoBlob, geoTroncoP, geoFolhaP);

  // --- bancas de mercado, jarros, mesas, poço (mesclados num único objeto estático)
  const estaticos = [];
  const toldos = [];
  const coresToldo = [];
  const vestes = ['veste1', 'veste2', 'veste3', 'veste5', 'veste6'];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = mapa[r][c];
    const x = cx(c);
    const z = cz(r);
    if (ch === 'M' && temPeca('banca')) {
      // banca do mercado (modelo fornecido) com a frente para o lado mais aberto
      lote.por('banca', x, 0, z, frenteLivre(c, r));
    } else if (ch === 'J' && temPeca('anfora')) {
      const tipos = ['anfora', 'anforaTampa', 'vaso', 'cestoOlivas'];
      for (let k = 0; k < 3; k++) lote.por(tipos[Math.floor(aleat() * tipos.length)], x + (k - 1) * 0.5 + (aleat() - 0.5) * 0.1, 0, z + (aleat() - 0.5) * 0.45, aleat() * 6, 0.9 + aleat() * 0.25);
    } else if (ch === 'W' && temPeca('poco')) {
      lote.por('poco', x, 0, z, frenteLivre(c, r));
    } else if (ch === 'M') {
      estaticos.push(parte(Cx(1.8, 0.85, 0.9), 'madeira', [x, 0.425, z]));
      for (const sx of [-0.85, 0.85]) estaticos.push(parte(Cil(0.04, 0.04, 2.1, 5), 'madeira', [x + sx, 1.05, z + 0.5]));
      for (const sx of [-0.85, 0.85]) estaticos.push(parte(Cil(0.04, 0.04, 2.3, 5), 'madeira', [x + sx, 1.15, z - 0.4]));
      for (let k = 0; k < 5; k++) {
        const cc = ['barro', 'folha', 'veste3', 'poeira'][k % 4];
        estaticos.push(parte(Esf(0.11 + aleat() * 0.06, 8, 6), cc, [x - 0.7 + k * 0.35, 0.92, z + (aleat() - 0.5) * 0.4]));
      }
      toldos.push(mat(x, 2.2, z, 0.22, 0, 0, 1, 1, 1));
      coresToldo.push(DERIVADAS[vestes[(c + r) % vestes.length]].clone());
    } else if (ch === 'J') {
      for (let k = 0; k < 3; k++) {
        const s = 0.8 + aleat() * 0.6;
        estaticos.push(parte(new THREE.LatheGeometry(perfilJarro, 10), 'barro', [x + (k - 1) * 0.42 + (aleat() - 0.5) * 0.1, 0, z + (aleat() - 0.5) * 0.4], [0, 0, 0], [s, s, s]));
      }
    } else if (ch === 't') {
      estaticos.push(parte(Cx(1.9, 0.38, 1.0), 'madeira', [x, 0.19, z]));
      for (const sz of [-0.8, 0.8]) estaticos.push(parte(Cx(1.9, 0.18, 0.5), 'veste3', [x, 0.09, z + sz]));
    } else if (ch === 'W') {
      estaticos.push(parte(Cil(0.72, 0.78, 0.8, 14), 'calcario', [x, 0.4, z]));
      estaticos.push(parte(Cil(0.55, 0.55, 0.02, 14), 'tinta', [x, 0.81, z]));
      for (const sx of [-0.7, 0.7]) estaticos.push(parte(Cx(0.12, 1.6, 0.12), 'madeira', [x + sx, 1.2, z]));
      estaticos.push(parte(Cx(1.6, 0.1, 0.1), 'madeira', [x, 2.0, z]));
    }
  }
  if (estaticos.length) {
    const m = new THREE.Mesh(mesclar(estaticos), MAT_VC);
    m.castShadow = true;
    m.receiveShadow = true;
    grupo.add(m);
  }
  const geoToldo = new THREE.BoxGeometry(2.1, 0.04, 1.4);
  grupo.add(instanciar(geoToldo, mats.tecido, toldos, coresToldo));
  descartaveis.push(geoToldo);

  // --- colunas: base + fuste + capitel; material próprio para esmaecer
  const geoBaseCol = new THREE.BoxGeometry(1.3, 0.45, 1.3);
  const geoFuste = new THREE.BoxGeometry(0.9, ESPEC.alturaColuna - 0.9, 0.9);
  const geoCapitel = new THREE.BoxGeometry(1.3, 0.45, 1.3);
  descartaveis.push(geoBaseCol, geoFuste, geoCapitel);

  // --- lampião e fogueira
  const geoPe = new THREE.CylinderGeometry(0.32, 0.4, 0.18, 8);
  const geoHaste = new THREE.CylinderGeometry(0.06, 0.08, 1.05, 6);
  const geoBacia = new THREE.CylinderGeometry(0.34, 0.16, 0.24, 8);
  const geoChama = new THREE.ConeGeometry(0.13, 0.42, 7);
  descartaveis.push(geoPe, geoHaste, geoBacia, geoChama);
  const matChama = new THREE.MeshBasicMaterial({ color: cor('brasa'), fog: false });

  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = mapa[r][c];
    const x = cx(c);
    const z = cz(r);
    if (ch === 'P') inicio = new THREE.Vector3(x, 0, z);
    else if (ch === '|' && temPeca('coluna')) {
      const g = new THREE.Group();
      const partes = partesPeca('coluna');
      const ms = [];
      for (const p of partes) {
        const m = p.material.clone();
        m.transparent = true;
        ms.push(m);
        const o = new THREE.Mesh(p.geometry, m);
        o.castShadow = true;
        o.receiveShadow = true;
        g.add(o);
      }
      g.position.set(x, 0, z);
      grupo.add(g);
      colunas.push({ grupo: g, mat: ms[0], mats: ms, x, z, opac: 1 });
    } else if (ch === '|') {
      const m = mats.coluna.clone();
      m.transparent = true;
      const g = new THREE.Group();
      const b = new THREE.Mesh(geoBaseCol, m); b.position.y = 0.225;
      const f = new THREE.Mesh(geoFuste, m); f.position.y = 0.45 + (ESPEC.alturaColuna - 0.9) / 2;
      const k = new THREE.Mesh(geoCapitel, m); k.position.y = ESPEC.alturaColuna - 0.225;
      for (const o of [b, f, k]) { o.castShadow = true; o.receiveShadow = true; g.add(o); }
      g.position.set(x, 0, z);
      grupo.add(g);
      colunas.push({ grupo: g, mat: m, x, z, opac: 1 });
    } else if (ch === 'B') {
      const f = criarFacho(def.corFacho || 'azinhavre', 1.25, def.forcaFacho ?? 0.32);
      f.position.set(x, 0, z);
      grupo.add(f);
      fachos.push({ grupo: f, pos: new THREE.Vector3(x, 0, z), raio: ESPEC.raioLuzFacho });
    } else if (ch === 'F') {
      const g = new THREE.Group();
      const pedras = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        pedras.push(parte(Cx(0.22, 0.16, 0.2), 'pedra', [Math.cos(a) * 0.45, 0.08, Math.sin(a) * 0.45], [0, -a, 0]));
      }
      for (let k = 0; k < 3; k++) pedras.push(parte(Cil(0.05, 0.05, 0.8, 5), 'madeira', [0, 0.12, 0], [Math.PI / 2, (k / 3) * Math.PI, 0.2]));
      if (temPeca('fogueira')) {
        // fogueira do modelo fornecido (pedras e lenha); as chamas e a luz continuam do motor
        for (const p of partesPeca('fogueira')) {
          if (/fire/i.test(p.material.name)) continue;
          const o = new THREE.Mesh(p.geometry, p.material);
          o.receiveShadow = true;
          g.add(o);
        }
        pedras.forEach((x2) => x2.dispose());
      } else {
        const base = new THREE.Mesh(mesclar(pedras), MAT_VC);
        base.receiveShadow = true;
        g.add(base);
      }
      const chamas = [0, 1, 2].map((k) => {
        const m = new THREE.Mesh(geoChama, matChama);
        m.position.set((k - 1) * 0.14, 0.3, (k % 2) * 0.1 - 0.05);
        m.scale.set(1.3, 1.6 - k * 0.2, 1.3);
        g.add(m);
        return m;
      });
      const halo = criarHalo('brasa', 3.0, 0.5);
      halo.position.y = 0.5;
      g.add(halo);
      const poca = criarPoca('brasa', 3.6, 0.16);
      g.add(poca);
      const luz = pedirLuz('brasa', 9, 11, 1.6);
      if (luz) { luz.position.y = 0.9; g.add(luz); }
      g.position.set(x, 0, z);
      grupo.add(g);
      fogueiras.push({ grupo: g, pos: new THREE.Vector3(x, 0, z), chamas, halo, luz, raio: 3.4, acesa: true });
    } else if (ch === 'L') {
      const g = new THREE.Group();
      const pe = new THREE.Mesh(geoPe, mats.ferro); pe.position.y = 0.09;
      const haste = new THREE.Mesh(geoHaste, mats.ferro); haste.position.y = 0.18 + 0.525;
      const bacia = new THREE.Mesh(geoBacia, mats.ferro); bacia.position.y = 1.3;
      for (const m of [pe, haste, bacia]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
      const chama = new THREE.Mesh(geoChama, matChama);
      chama.position.y = 1.62;
      chama.scale.setScalar(0.001);
      g.add(chama);
      const brasaPequena = criarHalo('brasa', 0.55, 0.35);
      brasaPequena.position.y = 1.48;
      g.add(brasaPequena);
      const halo = criarHalo('brasa', 2.6, 0);
      halo.position.y = 1.6;
      g.add(halo);
      const marca = criarPoca('osso', 1.5, 0.12);
      g.add(marca);
      const poca = criarPoca('brasa', ESPEC.raioLuzLampiao + 0.6, 0);
      g.add(poca);
      const anel = criarAnel(ESPEC.raioAcender * 0.62);
      g.add(anel);
      const luz = pedirLuz('brasa', 0, 11, 1.6);
      if (luz) { luz.position.y = 1.75; g.add(luz); }
      g.position.set(x, 0, z);
      grupo.add(g);
      const l = { grupo: g, pos: new THREE.Vector3(x, 0, z), aceso: false, progresso: 0, tAceso: 0, chama, halo, brasaPequena, marca, poca, anel, luz };
      if (def.lampioesAcesos) { l.aceso = true; l.tAceso = 9; }
      lampioes.push(l);
    } else if (ch === 'X') {
      const g = new THREE.Group();
      const geoBat = new THREE.BoxGeometry(0.5, ESPEC.alturaParede, CELULA);
      const geoVerga = new THREE.BoxGeometry(CELULA, ESPEC.alturaParede - 3.4, CELULA);
      const geoFolha = new THREE.BoxGeometry(CELULA - 1.0, 3.4, 0.22);
      const geoFora = new THREE.PlaneGeometry(CELULA - 1.0, 3.4);
      descartaveis.push(geoBat, geoVerga, geoFolha, geoFora);
      const b1 = new THREE.Mesh(geoBat, matsParede); b1.position.set(-CELULA / 2 + 0.25, ESPEC.alturaParede / 2, 0);
      const b2 = b1.clone(); b2.position.x = CELULA / 2 - 0.25;
      const verga = new THREE.Mesh(geoVerga, matsParede); verga.position.y = 3.4 + (ESPEC.alturaParede - 3.4) / 2;
      for (const m of [b1, b2, verga]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
      const folha = new THREE.Mesh(geoFolha, new THREE.MeshStandardMaterial({ color: DERIVADAS.madeira, roughness: 0.8, metalness: 0.1 }));
      folha.position.set(0, 1.7, CELULA / 2 - 0.3);
      folha.castShadow = true;
      g.add(folha);
      const fora = new THREE.Mesh(geoFora, new THREE.MeshBasicMaterial({ color: misturar('azinhavre', 'osso', 0.35), fog: false }));
      fora.position.set(0, 1.7, -0.2);
      g.add(fora);
      const facho = criarFacho('azinhavre', 1.0, 0.0, { poeira: false });
      facho.position.set(0, 0, CELULA / 2 + 0.6);
      g.add(facho);
      const luz = pedirLuz('azinhavre', 0, 12, 1.5);
      if (luz) { luz.position.set(0, 2.2, CELULA / 2 + 0.5); g.add(luz); }
      // tochas presas aos batentes do portão
      for (const sx of [-1, 1]) {
        if (!temPeca('tocha')) break;
        for (const p of partesPeca('tocha')) {
          const o = new THREE.Mesh(p.geometry, p.material);
          o.position.set(sx * (CELULA / 2 + 0.15), 2.1, CELULA / 2 + 0.12);
          o.rotation.x = 0.25;
          g.add(o);
        }
        const h = criarHalo('brasa', 0.9, 0.55);
        h.position.set(sx * (CELULA / 2 + 0.15), 3.3, CELULA / 2 + 0.2);
        g.add(h);
      }
      g.position.set(x, 0, z);
      grupo.add(g);
      saida = { grupo: g, folha, facho, luz, pos: new THREE.Vector3(x, 0, z), c, r, aberta: false, tAberta: 0 };
    } else if (ch === 'G') {
      // sepulcro escavado na rocha, com pedra redonda (Mc 15:46)
      const g = new THREE.Group();
      const rocha = new THREE.Mesh(new THREE.DodecahedronGeometry(1.9, 0), new THREE.MeshStandardMaterial({ color: DERIVADAS.calcario.clone().multiplyScalar(0.8), roughness: 1, flatShading: true }));
      rocha.scale.set(1.25, 1.0, 0.75);
      rocha.position.set(0, 1.1, -0.3);
      rocha.castShadow = rocha.receiveShadow = true;
      g.add(rocha);
      const boca = new THREE.Mesh(new THREE.CircleGeometry(0.62, 18), mats.vazio);
      boca.position.set(0, 0.75, CELULA / 2 - 0.12);
      g.add(boca);
      const pedra = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.32, 18), new THREE.MeshStandardMaterial({ color: DERIVADAS.calcario, roughness: 0.95 }));
      pedra.rotation.x = Math.PI / 2;
      pedra.position.set(0, 0.9, CELULA / 2 + 0.05);
      pedra.castShadow = true;
      g.add(pedra);
      const luzDentro = criarHalo('osso', 2.2, 0);
      luzDentro.position.set(0, 0.8, CELULA / 2 - 0.2);
      g.add(luzDentro);
      g.position.set(x, 0, z);
      grupo.add(g);
      sepulcro = { grupo: g, pedra, luzDentro, pos: new THREE.Vector3(x, 0, z), aberto: false, t: 0 };
    }
  }

  // --- fora dos muros: campo, deserto e marcos da cidade (modelos fornecidos), vistos pela câmera 3D
  const loteFora = criarLote(); // fora dos muros: sem sombra (Android)
  if (estadoCarga.pronto && detalhe > 0) {
    const meioX = (W * CELULA) / 2;
    const meioZ = (H * CELULA) / 2;
    const fora = (x, z, folga = 2.5) => Math.abs(x) > meioX + folga || Math.abs(z) > meioZ + folga;
    const raioMin = Math.max(W, H) * CELULA * 0.5 + 10;
    const sorteio = (raioA, raioB) => {
      for (let k = 0; k < 20; k++) {
        const a = aleat() * Math.PI * 2;
        const rr = raioA + aleat() * (raioB - raioA);
        const x = Math.cos(a) * rr * (meioX / Math.max(meioX, meioZ)) * 1.15;
        const z = Math.sin(a) * rr;
        if (fora(x, z)) return [x, z];
      }
      return null;
    };
    const jardim = def.piso === 'terra' && (def.mapa.join('').split('T').length > 12);
    // árvores e arbustos ao redor (oliveiras no Getsêmani, palmeiras e oliveiras na cidade)
    for (let i = 0; i < (detalhe > 1 ? 40 : 22); i++) {
      const pt = sorteio(Math.max(meioX, meioZ) + 3, raioMin + 26);
      if (!pt) continue;
      const q = aleat();
      const n = jardim ? (q < 0.45 ? (q < 0.22 ? 'oliveiraA' : 'oliveiraB') : q < 0.75 ? 'arbusto' : 'arbusto2') : q < 0.3 ? 'palmeira' : q < 0.5 ? 'palmeiraBaixa' : q < 0.65 ? 'arvoreSeca' : q < 0.85 ? 'arbusto2' : 'rocha2';
      loteFora.por(n, pt[0], 0, pt[1], aleat() * 6, 0.8 + aleat() * 0.5);
    }
    // rochas e capim do deserto da Judeia
    for (let i = 0; i < 40; i++) {
      const pt = sorteio(Math.max(meioX, meioZ) + 3, raioMin + 30);
      if (pt) loteFora.por(['rocha1', 'rocha2', 'rocha3', 'capim', 'capim', 'arbusto'][i % 6], pt[0], 0, pt[1], aleat() * 6, 0.7 + aleat() * 0.9);
    }
    // campos de trigo (Lv 23: a colheita da primavera, época da Páscoa)
    for (let campo = 0; campo < (jardim ? 1 : 2); campo++) {
      const pt = sorteio(Math.max(meioX, meioZ) + 8, raioMin + 14);
      if (!pt) continue;
      const verde = false;
      for (let i = 0; i < (detalhe > 1 ? 110 : 60); i++) {
        const x = pt[0] + (aleat() - 0.5) * 8;
        const z = pt[1] + (aleat() - 0.5) * 5;
        if (fora(x, z, 1.5)) loteFora.por(verde ? 'trigoVerde' : 'trigo', x, 0, z, aleat() * 6, 1.1 + aleat() * 0.4);
      }
      loteFora.por('carroca', pt[0] + 6, 0, pt[1] + 2, aleat() * 6, 1);
      loteFora.por('feno', pt[0] + 5, 0, pt[1] - 2, aleat() * 6, 1.1);
      loteFora.por('feno', pt[0] + 5.6, 0, pt[1] - 1.4, aleat() * 6, 1);
    }
    // carroças, lenha e mercadorias junto às muralhas
    for (let i = 0; i < 8; i++) {
      const pt = sorteio(Math.max(meioX, meioZ) + 2.5, Math.max(meioX, meioZ) + 7);
      if (pt) loteFora.por(['carroca', 'tora', 'sacos', 'barril', 'caixote', 'feno', 'tora', 'sacos'][i], pt[0], 0, pt[1], aleat() * 6, 1);
    }
    // marcos ao longe: Pórtico Real (basílica) junto ao Templo, aqueduto e o palácio de Herodes
    loteFora.por('basilica', raioMin * 0.55 + 25, 8.8, -raioMin - 30 + 30, 0, 1);
    loteFora.por('aqueduto', -raioMin - 30, -1, raioMin * 0.25, Math.PI / 2 + 0.3, 1);
    loteFora.por('vila', -raioMin * 0.7 - 10, -0.4, -raioMin - 22, 0.4, 1);
  }
  loteFora.montar(grupo, { sombra: false });
  const pecas = lote.montar(grupo);
  for (const a of arvores) {
    const p = pecas[a.n];
    if (!p) continue;
    a.base = p.ms[a.i].clone();
    a.meshes = p.g.children.map((im) => ({ im, folha: !a.oliveira || /leaf|leaves|foliage|green|canopy|olive(?!_?trunk)/i.test(im.material.name || '') }));
  }

  // --- decorações de cena (cruzes, trono, objetos de pista)
  for (const d of def.deco || []) {
    const x = cx(d.cel[0]) + (d.dx || 0);
    const z = cz(d.cel[1]) + (d.dz || 0);
    const g = new THREE.Group();
    const m = new THREE.Mesh(mesclar(DECOS[d.tipo]()), MAT_VC);
    m.castShadow = d.tipo !== 'manto';
    m.receiveShadow = true;
    g.add(m);
    g.position.set(x, d.y || 0, z);
    g.rotation.y = d.rot || 0;
    if (d.escala) g.scale.setScalar(d.escala);
    if (d.interativo) {
      // legível por luz: spot fraco de osso + brasa adormecida (mesmo vocabulário dos lampiões)
      const marca = criarPoca('osso', 1.4, 0.13);
      const brasa = criarHalo('brasa', 0.45, 0.3);
      brasa.position.y = 1.25;
      g.add(marca, brasa);
      g.userData = { marca, brasa };
    }
    grupo.add(g);
    if (d.id) decos[d.id] = { grupo: g, pos: new THREE.Vector3(x, 0, z), tipo: d.tipo, interativo: !!d.interativo };
  }

  // ---------------------------------------------------------------- colisão

  function empurrarCaixa(p, raio, minX, maxX, minZ, maxZ) {
    const qx = Math.max(minX, Math.min(p.x, maxX));
    const qz = Math.max(minZ, Math.min(p.z, maxZ));
    const dx = p.x - qx;
    const dz = p.z - qz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= raio * raio) return false;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x += (dx / d) * (raio - d);
      p.z += (dz / d) * (raio - d);
    } else {
      const opts = [[p.x - minX, -1, 0], [maxX - p.x, 1, 0], [p.z - minZ, 0, -1], [maxZ - p.z, 0, 1]];
      opts.sort((a, b) => a[0] - b[0]);
      const [d, sx, sz] = opts[0];
      p.x += sx * (d + raio);
      p.z += sz * (d + raio);
    }
    return true;
  }
  function empurrarCirculo(p, raio, x, z, r) {
    const dx = p.x - x;
    const dz = p.z - z;
    const d = Math.hypot(dx, dz);
    const min = raio + r;
    if (d >= min) return false;
    if (d > 1e-5) { p.x = x + (dx / d) * min; p.z = z + (dz / d) * min; } else p.x += min;
    return true;
  }

  /** Empurra o círculo (p, raio) para fora dos sólidos. `flutua`: atravessa obstáculos baixos. */
  function resolver(p, raio, { flutua = false } = {}) {
    let bateu = false;
    for (let iter = 0; iter < 2; iter++) {
      const c0 = Math.floor((p.x - raio) / CELULA + (W - 1) / 2 + 0.5);
      const c1 = Math.floor((p.x + raio) / CELULA + (W - 1) / 2 + 0.5);
      const r0 = Math.floor((p.z - raio) / CELULA + (H - 1) / 2 + 0.5);
      const r1 = Math.floor((p.z + raio) / CELULA + (H - 1) / 2 + 0.5);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const ch = celula(c, r);
        const x = cx(c);
        const z = cz(r);
        const h = CELULA / 2;
        if (SOLIDO_CHEIO.has(ch)) bateu = empurrarCaixa(p, raio, x - h, x + h, z - h, z + h) || bateu;
        else if (ch === 'X') {
          if (!saida?.aberta) bateu = empurrarCaixa(p, raio, x - h, x + h, z - h, z + h) || bateu;
          else {
            bateu = empurrarCaixa(p, raio, x - h, x - h + 0.5, z - h, z + h) || bateu;
            bateu = empurrarCaixa(p, raio, x + h - 0.5, x + h, z - h, z + h) || bateu;
          }
        } else if (flutua) continue;
        else if (ch === '=') bateu = empurrarCaixa(p, raio, x - h, x + h, z - CELULA * 0.4, z + CELULA * 0.4) || bateu;
        else if (ch === '|') bateu = empurrarCaixa(p, raio, x - 0.55, x + 0.55, z - 0.55, z + 0.55) || bateu;
        else if (ch === 'M') bateu = (temPeca('banca') ? empurrarCaixa(p, raio, x - 1.2, x + 1.2, z - 1.05, z + 1.05) : empurrarCaixa(p, raio, x - 0.95, x + 0.95, z - 0.5, z + 0.5)) || bateu;
        else if (ch === 't') bateu = empurrarCaixa(p, raio, x - 0.95, x + 0.95, z - 0.5, z + 0.5) || bateu;
        else if (ch === 'J') bateu = empurrarCirculo(p, raio, x, z, 0.6) || bateu;
        else if (ch === 'W') bateu = empurrarCirculo(p, raio, x, z, 0.8) || bateu;
        else if (ch === 'F') bateu = empurrarCirculo(p, raio, x, z, 0.55) || bateu;
        else if (ch === 'T') bateu = empurrarCirculo(p, raio, x, z, 0.3) || bateu;
        else if (ch === 'Y') bateu = empurrarCirculo(p, raio, x, z, 0.22) || bateu;
        else if (ch === 'L') bateu = empurrarCirculo(p, raio, x, z, 0.4) || bateu;
      }
    }
    return bateu;
  }

  /** Altura do obstáculo em (x, z), em metros (0 se livre). Usada pela câmera 3D. */
  function alturaEm(x, z) {
    const c = Math.round(x / CELULA + (W - 1) / 2);
    const r = Math.round(z / CELULA + (H - 1) / 2);
    if (c < 0 || r < 0 || c >= W || r >= H) return 0;
    const ch = mapa[r][c];
    if (ch === '#') return r === H - 1 ? ESPEC.alturaParedeCorte : r === 0 || c === 0 || c === W - 1 ? ESPEC.alturaParede + 0.5 : ESPEC.alturaInterna;
    if (ch === 'C') return 2.8 + (((c * 7 + r * 13) % 3) * 0.3) + 0.2;
    if (ch === 'X') return ESPEC.alturaParede;
    if (ch === 'G') return 3;
    if (ch === '|' && Math.abs(x - cx(c)) < 0.6 && Math.abs(z - cz(r)) < 0.6) return ESPEC.alturaColuna;
    return 0;
  }

  /** Linha de visada entre dois pontos (y ignorado). `agachado`: obstáculos baixos também tapam. */
  function linhaDeVisao(a, b, agachado = false) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const passos = Math.ceil(d / 0.35);
    for (let i = 1; i < passos; i++) {
      const t = i / passos;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const c = Math.round(x / CELULA + (W - 1) / 2);
      const r = Math.round(z / CELULA + (H - 1) / 2);
      const ch = celula(c, r);
      if (SOLIDO_CHEIO.has(ch)) return false;
      if (ch === 'X' && !saida?.aberta) return false;
      if (ch === '|' && Math.abs(x - cx(c)) < 0.6 && Math.abs(z - cz(r)) < 0.6) return false;
      if (agachado && BAIXOS.has(ch) && i < passos - 1) return false;
    }
    return true;
  }

  /** Quão iluminado está o ponto (0..1): lampiões, fachos e fogueiras. */
  function luzEm(p) {
    let f = 0;
    for (const l of lampioes) {
      if (!l.aceso) continue;
      const d = Math.hypot(p.x - l.pos.x, p.z - l.pos.z);
      const raio = ESPEC.raioLuzLampiao * Math.min(1, l.tAceso / 1.2);
      if (d < raio) f = Math.max(f, 1 - Math.max(0, d - raio * 0.7) / (raio * 0.3));
    }
    for (const b of fachos) {
      const d = Math.hypot(p.x - b.pos.x, p.z - b.pos.z);
      if (d < b.raio) f = Math.max(f, 1 - Math.max(0, d - b.raio * 0.6) / (b.raio * 0.4));
    }
    for (const o of fogueiras) {
      if (!o.acesa) continue;
      const d = Math.hypot(p.x - o.pos.x, p.z - o.pos.z);
      if (d < o.raio) f = Math.max(f, 1 - Math.max(0, d - o.raio * 0.6) / (o.raio * 0.4));
    }
    return f;
  }

  function dentroDaSaida(p) {
    return saida?.aberta && saida.tAberta > 0.8 && Math.abs(p.x - saida.pos.x) < CELULA / 2 && p.z < saida.pos.z + CELULA * 0.35;
  }
  function abrirSaida() {
    if (!saida || saida.aberta) return;
    saida.aberta = true;
    saida.tAberta = 0;
  }
  function abrirSepulcro() {
    if (sepulcro && !sepulcro.aberto) { sepulcro.aberto = true; sepulcro.t = 0; }
  }

  /** Célula caminhável (para validação de roteiros). */
  function caminhavel(c, r) {
    const ch = celula(c, r);
    return ch === '.' || ch === ',' || ch === 'P' || ch === 'B';
  }

  // ---------------------------------------------------------------- animação do cenário

  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _esc = new THREE.Vector3();

  // um objeto tapa o jogador se fica perto da reta câmera→jogador e na altura dela
  function tapa(ox, oz, raio, yMin, yMax, jog, camPos) {
    if (!jog || !camPos) return false;
    const ax = jog.x;
    const az = jog.z;
    const bx = camPos.x - ax;
    const bz = camPos.z - az;
    const L2 = bx * bx + bz * bz;
    if (L2 < 0.01) return false;
    const s = ((ox - ax) * bx + (oz - az) * bz) / L2;
    if (s <= 0.02 || s >= 1) return false;
    const d = Math.hypot(ax + bx * s - ox, az + bz * s - oz);
    if (d > raio) return false;
    const y = 1.2 + s * (camPos.y - 1.2);
    return y > yMin && y < yMax;
  }

  function atualizar(t, dt, jogadorPos, reduzMov, camPos) {
    for (const f of fachos) {
      f.grupo.userData.mat.uniforms.uTempo.value = t;
      if (f.grupo.userData.pts) f.grupo.userData.pts.material.uniforms.uTempo.value = t;
    }
    for (const l of lampioes) {
      l.anel.material.uniforms.uProg.value = l.progresso;
      const alvoAnel = !l.aceso && l.progresso > 0 ? 0.6 : 0;
      l.anel.material.uniforms.uForca.value += (alvoAnel - l.anel.material.uniforms.uForca.value) * Math.min(1, dt * 8);
      if (l.aceso) {
        l.tAceso += dt;
        const k = ease(l.tAceso / 1.2);
        const tremor = reduzMov ? 1 : 0.94 + 0.04 * Math.sin(t * 7.1 + l.pos.x) + 0.02 * Math.sin(t * 13.7 + l.pos.z);
        if (l.luz) l.luz.intensity = 9 * k * tremor;
        const s = l.tAceso < 1.2 ? 1.12 * ease(l.tAceso / 0.7) - 0.12 * ease((l.tAceso - 0.7) / 0.5) : 1;
        l.chama.scale.set(s, s * (reduzMov ? 1 : 0.95 + 0.08 * Math.sin(t * 9 + l.pos.x)), s);
        l.halo.material.opacity = 0.55 * k * tremor;
        l.poca.material.uniforms.uForca.value = 0.16 * k;
        l.marca.material.uniforms.uForca.value = 0.12 * (1 - k);
        l.brasaPequena.material.opacity = 0;
      } else {
        const pulso = reduzMov ? 0.3 : 0.22 + 0.13 * (0.5 + 0.5 * Math.sin(t * 1.6 + l.pos.x * 0.7));
        l.brasaPequena.material.opacity = pulso + l.progresso * 0.5;
        l.brasaPequena.scale.setScalar(0.55 + l.progresso * 0.5);
        if (l.luz) l.luz.intensity = 0;
        l.chama.scale.setScalar(0.001);
        l.halo.material.opacity = 0;
        l.poca.material.uniforms.uForca.value = 0;
        l.marca.material.uniforms.uForca.value = 0.12;
      }
    }
    for (const o of fogueiras) {
      const tremor = reduzMov ? 1 : 0.9 + 0.07 * Math.sin(t * 8.3 + o.pos.x) + 0.04 * Math.sin(t * 17 + o.pos.z);
      const k = o.acesa ? 1 : 0;
      o.chamas.forEach((m, i) => { m.visible = !!k; m.scale.y = (1.6 - i * 0.2) * (reduzMov ? 1 : 0.85 + 0.25 * Math.abs(Math.sin(t * (5 + i) + i))); });
      o.halo.material.opacity = 0.5 * tremor * k;
      if (o.luz) o.luz.intensity = 9 * tremor * k;
    }
    for (const d of Object.values(decos)) {
      if (!d.interativo || !d.grupo.userData.brasa) continue;
      d.grupo.userData.brasa.material.opacity = reduzMov ? 0.3 : 0.2 + 0.15 * (0.5 + 0.5 * Math.sin(t * 1.6 + d.pos.x));
    }
    for (const col of colunas) {
      let alvo = 1;
      if (tapa(col.x, col.z, 1.3, -1, ESPEC.alturaColuna + 0.3, jogadorPos, camPos)) alvo = 0.22;
      col.opac += (alvo - col.opac) * Math.min(1, dt * 6);
      for (const m of col.mats || [col.mat]) { m.opacity = col.opac; m.depthWrite = col.opac > 0.95; }
    }
    // copas que tapam o jogador encolhem (legibilidade por posição)
    let mudouO = false;
    let mudouP = false;
    for (const cp of copas) {
      let alvo = 1;
      if (tapa(cp.x, cp.z, cp.tipo === 'oliveira' ? 1.9 : 1.6, cp.alt - 1.6, cp.alt + 0.6, jogadorPos, camPos)) alvo = 0.15;
      const novo = cp.esc + (alvo - cp.esc) * Math.min(1, dt * 6);
      if (Math.abs(novo - cp.esc) > 0.002) {
        cp.esc = novo;
        cp.base.decompose(_pos, _quat, _esc);
        _M.compose(_pos, _quat, _esc.multiplyScalar(cp.esc));
        if (cp.tipo === 'oliveira') { iBlobs.setMatrixAt(cp.idx, _M); mudouO = true; } else { iFolhasP.setMatrixAt(cp.idx, _M); mudouP = true; }
      }
    }
    for (const a of arvores) {
      if (!a.meshes) continue;
      let alvo = 1;
      if (tapa(a.x, a.z, a.raio, a.alt - 2.2, a.alt + 2.5, jogadorPos, camPos)) alvo = 0.12;
      const novo = a.esc + (alvo - a.esc) * Math.min(1, dt * 6);
      if (Math.abs(novo - a.esc) < 0.002) continue;
      a.esc = novo;
      for (const { im, folha } of a.meshes) {
        if (folha) {
          // encolhe a copa em torno do próprio centro (o tronco fica)
          _M.makeTranslation(a.x, a.alt, a.z).multiply(_M2.makeScale(novo, novo, novo)).multiply(_M3.makeTranslation(-a.x, -a.alt, -a.z)).multiply(a.base);
        } else _M.copy(a.base);
        im.setMatrixAt(a.i, _M);
        im.instanceMatrix.needsUpdate = true;
      }
    }
    if (mudouO) iBlobs.instanceMatrix.needsUpdate = true;
    if (mudouP) iFolhasP.instanceMatrix.needsUpdate = true;

    if (saida?.aberta) {
      saida.tAberta += dt;
      const k = ease(saida.tAberta / 1.6);
      saida.folha.position.y = 1.7 - 3.5 * (k * k * (3 - 2 * k));
      saida.facho.userData.mat.uniforms.uForca.value = 0.42 * k;
      saida.facho.userData.mat.uniforms.uTempo.value = t;
      saida.facho.userData.poca.material.uniforms.uForca.value = 0.35 * k;
      if (saida.luz) saida.luz.intensity = 14 * k;
    }
    if (sepulcro?.aberto) {
      sepulcro.t += dt;
      const k = ease(sepulcro.t / 2.4);
      sepulcro.pedra.position.x = 1.7 * k;
      sepulcro.pedra.rotation.y = -k * 1.9;
      sepulcro.luzDentro.material.opacity = 0.6 * k;
    }
  }

  function descartar() {
    grupo.traverse((o) => {
      if (o.material && o.material !== MAT_VC) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => m && m !== MAT_VC && !COMPARTILHADOS.has(m) && m.dispose());
      }
      if (o.geometry && !descartaveis.includes(o.geometry) && !COMPARTILHADOS.has(o.geometry)) o.geometry.dispose();
    });
    descartaveis.forEach((g) => g.dispose());
  }

  const limites = { minX: cx(0) + CELULA, maxX: cx(W - 1) - CELULA, minZ: cz(0) + CELULA, maxZ: cz(H - 1) - CELULA };

  return {
    def, grupo, W, H, inicio, lampioes, fachos, colunas, fogueiras, saida, sepulcro, decos, limites,
    resolver, luzEm, linhaDeVisao, alturaEm, dentroDaSaida, abrirSaida, abrirSepulcro, atualizar, descartar,
    cx, cz, celula, celDe, caminhavel, pos: (c, r) => new THREE.Vector3(cx(c), 0, cz(r)),
  };
}
