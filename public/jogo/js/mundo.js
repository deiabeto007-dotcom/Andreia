/**
 * Constrói uma fase a partir do mapa em grade: arquitetura em volumes simples,
 * fachos de luz falsos (aditivos, sem pós-processamento), lampiões e portão.
 * Também fornece a colisão (círculo contra caixas da grade).
 */
import * as THREE from 'three';
import { PALETA, DERIVADAS, cor, misturar } from './paleta.js';

export const CELULA = 2; // metros
export const ESPEC = Object.freeze({
  alturaParede: 5,
  alturaParedeCorte: 0.7,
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

// ---------------------------------------------------------------- materiais de superfície

function materiais() {
  const pedra = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  const parede = new THREE.MeshStandardMaterial({ color: misturar('pedra', 'ardosia', 0.35), roughness: 0.95 });
  const topo = new THREE.MeshStandardMaterial({ color: DERIVADAS.topoParede, roughness: 1 });
  const coluna = new THREE.MeshStandardMaterial({ color: misturar('pedra', 'poeira', 0.35), roughness: 0.9 });
  const muro = new THREE.MeshStandardMaterial({ color: misturar('pedra', 'poeira', 0.2), roughness: 0.93 });
  const ferro = new THREE.MeshStandardMaterial({ color: DERIVADAS.ferro, roughness: 0.48, metalness: 0.6 });
  const cobre = new THREE.MeshStandardMaterial({ color: DERIVADAS.cobre, roughness: 0.55, metalness: 0.45 });
  return { pedra, parede, topo, coluna, muro, ferro, cobre };
}

// gerador determinístico (variações sutis repetíveis)
function semente(n) {
  let s = n >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------------------------------------------------------------- construção da fase

export function construirFase(def) {
  const mapa = def.mapa;
  const H = mapa.length;
  const W = mapa[0].length;
  const grupo = new THREE.Group();
  const mats = materiais();
  const aleat = semente(W * 131 + H * 7);
  const descartaveis = [];

  const cx = (c) => (c - (W - 1) / 2) * CELULA;
  const cz = (r) => (r - (H - 1) / 2) * CELULA;
  const celula = (c, r) => (r >= 0 && r < H && c >= 0 && c < W ? mapa[r][c] : ' ');
  const temPiso = (ch) => ch !== '#' && ch !== ' ' && ch !== 'X';

  const lampioes = [];
  const fachos = [];
  const colunas = [];
  const sombrasInicio = [];
  let inicio = new THREE.Vector3();
  let saida = null;

  // --- piso: placas instanciadas com variação mínima de valor (sem textura ruidosa)
  const pisos = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (temPiso(mapa[r][c]) || mapa[r][c] === 'X') pisos.push([c, r]);
  const geoPiso = new THREE.BoxGeometry(CELULA - 0.06, 0.3, CELULA - 0.06);
  const piso = new THREE.InstancedMesh(geoPiso, mats.pedra, pisos.length);
  const m4 = new THREE.Matrix4();
  const corBase = cor('pedra');
  pisos.forEach(([c, r], i) => {
    m4.makeTranslation(cx(c), -0.15 - aleat() * 0.02, cz(r));
    piso.setMatrixAt(i, m4);
    const v = 0.9 + aleat() * 0.12;
    piso.setColorAt(i, corBase.clone().multiplyScalar(v));
  });
  piso.receiveShadow = true;
  grupo.add(piso);
  descartaveis.push(geoPiso);

  // base escura sob tudo (evita ver o vazio entre placas)
  const geoBase = new THREE.PlaneGeometry(W * CELULA + 40, H * CELULA + 40);
  geoBase.rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(geoBase, new THREE.MeshBasicMaterial({ color: cor('tinta') }));
  base.position.y = -0.32;
  grupo.add(base);

  // --- paredes (instanciadas; tampa mais escura = corte de cenário)
  const paredesAltas = [];
  const paredesCorte = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (mapa[r][c] !== '#') continue;
    if (r === H - 1) paredesCorte.push([c, r]); else paredesAltas.push([c, r]);
  }
  const matsParede = [mats.parede, mats.parede, mats.topo, mats.parede, mats.parede, mats.parede];
  const geoParede = new THREE.BoxGeometry(CELULA, ESPEC.alturaParede, CELULA);
  const altas = new THREE.InstancedMesh(geoParede, matsParede, paredesAltas.length);
  paredesAltas.forEach(([c, r], i) => {
    m4.makeTranslation(cx(c), ESPEC.alturaParede / 2, cz(r));
    altas.setMatrixAt(i, m4);
  });
  altas.castShadow = altas.receiveShadow = true;
  grupo.add(altas);
  const geoCorte = new THREE.BoxGeometry(CELULA, ESPEC.alturaParedeCorte, CELULA);
  const corte = new THREE.InstancedMesh(geoCorte, matsParede, paredesCorte.length);
  paredesCorte.forEach(([c, r], i) => {
    m4.makeTranslation(cx(c), ESPEC.alturaParedeCorte / 2, cz(r));
    corte.setMatrixAt(i, m4);
  });
  corte.receiveShadow = true;
  grupo.add(corte);
  descartaveis.push(geoParede, geoCorte);

  // pilastras na parede do fundo: ritmo vertical a cada 4 m
  const geoPil = new THREE.BoxGeometry(0.7, ESPEC.alturaParede + 0.4, 0.5);
  const pilastras = [];
  for (let c = 1; c < W - 1; c += 2) if (mapa[0][c] === '#' && temPiso(celula(c, 1))) pilastras.push(c);
  const pil = new THREE.InstancedMesh(geoPil, mats.coluna, pilastras.length);
  pilastras.forEach((c, i) => {
    m4.makeTranslation(cx(c), (ESPEC.alturaParede + 0.4) / 2, cz(0) + CELULA / 2 + 0.2);
    pil.setMatrixAt(i, m4);
  });
  pil.castShadow = pil.receiveShadow = true;
  grupo.add(pil);
  descartaveis.push(geoPil);

  // --- muros baixos
  const muros = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (mapa[r][c] === '=') muros.push([c, r]);
  const geoMuro = new THREE.BoxGeometry(CELULA, ESPEC.alturaMuro, CELULA * 0.8);
  const geoCapa = new THREE.BoxGeometry(CELULA, 0.12, CELULA * 0.8 + 0.16);
  const muroI = new THREE.InstancedMesh(geoMuro, mats.muro, muros.length);
  const capaI = new THREE.InstancedMesh(geoCapa, mats.coluna, muros.length);
  muros.forEach(([c, r], i) => {
    m4.makeTranslation(cx(c), ESPEC.alturaMuro / 2, cz(r));
    muroI.setMatrixAt(i, m4);
    m4.makeTranslation(cx(c), ESPEC.alturaMuro + 0.06, cz(r));
    capaI.setMatrixAt(i, m4);
  });
  muroI.castShadow = muroI.receiveShadow = capaI.castShadow = capaI.receiveShadow = true;
  grupo.add(muroI, capaI);
  descartaveis.push(geoMuro, geoCapa);

  // --- colunas: base + fuste + capitel (volumes fortes), material próprio para poder esmaecer
  const geoBaseCol = new THREE.BoxGeometry(1.3, 0.45, 1.3);
  const geoFuste = new THREE.BoxGeometry(0.9, ESPEC.alturaColuna - 0.9, 0.9);
  const geoCapitel = new THREE.BoxGeometry(1.3, 0.45, 1.3);
  descartaveis.push(geoBaseCol, geoFuste, geoCapitel);

  // --- lampião (ferro): pé, haste, bacia; chama + halo + luz
  const geoPe = new THREE.CylinderGeometry(0.32, 0.4, 0.18, 8);
  const geoHaste = new THREE.CylinderGeometry(0.06, 0.08, 1.05, 6);
  const geoBacia = new THREE.CylinderGeometry(0.34, 0.16, 0.24, 8);
  const geoChama = new THREE.ConeGeometry(0.13, 0.42, 7);
  descartaveis.push(geoPe, geoHaste, geoBacia, geoChama);

  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = mapa[r][c];
    const x = cx(c);
    const z = cz(r);
    if (ch === 'P') inicio = new THREE.Vector3(x, 0, z);
    else if (ch === 'S') sombrasInicio.push(new THREE.Vector3(x, 0, z));
    else if (ch === '|') {
      const mat = mats.coluna.clone();
      mat.transparent = true;
      const g = new THREE.Group();
      const b = new THREE.Mesh(geoBaseCol, mat); b.position.y = 0.225;
      const f = new THREE.Mesh(geoFuste, mat); f.position.y = 0.45 + (ESPEC.alturaColuna - 0.9) / 2;
      const k = new THREE.Mesh(geoCapitel, mat); k.position.y = ESPEC.alturaColuna - 0.225;
      for (const m of [b, f, k]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
      g.position.set(x, 0, z);
      grupo.add(g);
      colunas.push({ grupo: g, mat, x, z, opac: 1 });
    } else if (ch === 'B') {
      const f = criarFacho('azinhavre', 1.25, 0.32);
      f.position.set(x, 0, z);
      grupo.add(f);
      fachos.push({ grupo: f, pos: new THREE.Vector3(x, 0, z), raio: ESPEC.raioLuzFacho });
    } else if (ch === 'L') {
      const g = new THREE.Group();
      const pe = new THREE.Mesh(geoPe, mats.ferro); pe.position.y = 0.09;
      const haste = new THREE.Mesh(geoHaste, mats.ferro); haste.position.y = 0.18 + 0.525;
      const bacia = new THREE.Mesh(geoBacia, mats.ferro); bacia.position.y = 1.3;
      for (const m of [pe, haste, bacia]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
      const chama = new THREE.Mesh(geoChama, new THREE.MeshBasicMaterial({ color: cor('brasa'), fog: false }));
      chama.position.y = 1.62;
      chama.scale.setScalar(0.001);
      g.add(chama);
      // brasa adormecida: ponto mínimo de interesse sem contorno brilhante
      const brasaPequena = criarHalo('brasa', 0.55, 0.35);
      brasaPequena.position.y = 1.48;
      g.add(brasaPequena);
      const halo = criarHalo('brasa', 2.6, 0);
      halo.position.y = 1.6;
      g.add(halo);
      // spot de palco fraco (osso) marcando o alvo apagado
      const marca = criarPoca('osso', 1.5, 0.12);
      g.add(marca);
      const poca = criarPoca('brasa', ESPEC.raioLuzLampiao + 0.6, 0);
      g.add(poca);
      const anel = criarAnel(ESPEC.raioAcender * 0.62);
      g.add(anel);
      const luz = new THREE.PointLight(cor('brasa'), 0, 11, 1.6);
      luz.position.y = 1.75;
      g.add(luz);
      g.position.set(x, 0, z);
      grupo.add(g);
      lampioes.push({
        grupo: g, pos: new THREE.Vector3(x, 0, z), aceso: false, progresso: 0, tAceso: 0,
        chama, halo, brasaPequena, marca, poca, anel, luz,
      });
    } else if (ch === 'X') {
      // portão: dois batentes, verga, folha de cobre; luz de fora atrás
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
      const folha = new THREE.Mesh(geoFolha, mats.cobre);
      folha.position.set(0, 1.7, CELULA / 2 - 0.3);
      folha.castShadow = true;
      g.add(folha);
      const fora = new THREE.Mesh(geoFora, new THREE.MeshBasicMaterial({ color: misturar('azinhavre', 'osso', 0.35), fog: false }));
      fora.position.set(0, 1.7, -0.2);
      g.add(fora);
      const facho = criarFacho('azinhavre', 1.0, 0.0, { poeira: false });
      facho.position.set(0, 0, CELULA / 2 + 0.6);
      g.add(facho);
      const luz = new THREE.PointLight(cor('azinhavre'), 0, 12, 1.5);
      luz.position.set(0, 2.2, CELULA / 2 + 0.5);
      g.add(luz);
      g.position.set(x, 0, z);
      grupo.add(g);
      saida = { grupo: g, folha, facho, luz, pos: new THREE.Vector3(x, 0, z), c, r, aberta: false, tAberta: 0 };
    }
  }

  // ---------------------------------------------------------------- colisão

  const caixa = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  function empurrarCaixa(p, raio, minX, maxX, minZ, maxZ) {
    const qx = Math.max(minX, Math.min(p.x, maxX));
    const qz = Math.max(minZ, Math.min(p.z, maxZ));
    let dx = p.x - qx;
    let dz = p.z - qz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= raio * raio) return false;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x += (dx / d) * (raio - d);
      p.z += (dz / d) * (raio - d);
    } else {
      // centro dentro da caixa: sai pelo lado mais próximo
      const opts = [[p.x - minX, -1, 0], [maxX - p.x, 1, 0], [p.z - minZ, 0, -1], [maxZ - p.z, 0, 1]];
      opts.sort((a, b) => a[0] - b[0]);
      const [d, sx, sz] = opts[0];
      p.x += sx * (d + raio);
      p.z += sz * (d + raio);
    }
    return true;
  }

  /** Empurra o círculo (p, raio) para fora dos sólidos. `flutua`: atravessa muros baixos. */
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
        let meia = 0;
        if (ch === '#' || ch === ' ') meia = CELULA / 2;
        else if (ch === 'X') {
          if (!saida?.aberta) meia = CELULA / 2;
          else {
            // portão aberto: só os batentes são sólidos
            bateu = empurrarCaixa(p, raio, x - CELULA / 2, x - CELULA / 2 + 0.5, z - CELULA / 2, z + CELULA / 2) || bateu;
            bateu = empurrarCaixa(p, raio, x + CELULA / 2 - 0.5, x + CELULA / 2, z - CELULA / 2, z + CELULA / 2) || bateu;
            continue;
          }
        } else if (ch === '=' && !flutua) {
          bateu = empurrarCaixa(p, raio, x - CELULA / 2, x + CELULA / 2, z - CELULA * 0.4, z + CELULA * 0.4) || bateu;
          continue;
        } else if (ch === '|') meia = 0.55;
        if (meia) bateu = empurrarCaixa(p, raio, x - meia, x + meia, z - meia, z + meia) || bateu;
      }
      for (const l of lampioes) {
        const dx = p.x - l.pos.x;
        const dz = p.z - l.pos.z;
        const d = Math.hypot(dx, dz);
        const min = raio + 0.4;
        if (d < min && d > 1e-5) { p.x = l.pos.x + (dx / d) * min; p.z = l.pos.z + (dz / d) * min; bateu = true; }
      }
    }
    return bateu;
  }

  /** O ponto está numa zona de luz segura? Retorna a força (0..1). */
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

  // ---------------------------------------------------------------- animação do cenário

  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  function atualizar(t, dt, jogadorPos, reduzMov) {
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
        l.luz.intensity = 9 * k * tremor;
        // sobe com sobrepasso suave (peso), depois respira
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
      }
    }
    for (const col of colunas) {
      // esmaece a coluna que tapa o jogador (legibilidade por posição, não por contorno)
      let alvo = 1;
      if (jogadorPos) {
        const dz = col.z - jogadorPos.z;
        if (dz > 0 && dz < 4.5 && Math.abs(col.x - jogadorPos.x) < 1.6) alvo = 0.22;
      }
      col.opac += (alvo - col.opac) * Math.min(1, dt * 6);
      col.mat.opacity = col.opac;
      col.mat.depthWrite = col.opac > 0.95;
    }
    if (saida?.aberta) {
      saida.tAberta += dt;
      const k = ease(saida.tAberta / 1.6);
      // a folha afunda no piso com peso (lenta no início, assenta no fim)
      saida.folha.position.y = 1.7 - 3.5 * (k * k * (3 - 2 * k));
      saida.facho.userData.mat.uniforms.uForca.value = 0.42 * k;
      saida.facho.userData.mat.uniforms.uTempo.value = t;
      saida.facho.userData.poca.material.uniforms.uForca.value = 0.35 * k;
      saida.luz.intensity = 14 * k;
    }
  }

  function descartar() {
    grupo.traverse((o) => {
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => m !== undefined && m.dispose());
      }
      if (o.geometry && !descartaveis.includes(o.geometry)) o.geometry.dispose();
    });
    descartaveis.forEach((g) => g.dispose());
  }

  const limites = {
    minX: cx(0) + CELULA, maxX: cx(W - 1) - CELULA,
    minZ: cz(0) + CELULA, maxZ: cz(H - 1) - CELULA,
  };

  return {
    def, grupo, W, H, inicio, sombrasInicio, lampioes, fachos, colunas, saida, limites,
    resolver, luzEm, dentroDaSaida, abrirSaida, atualizar, descartar, cx, cz, caixa,
  };
}
