/**
 * Personagens humanos de Jerusalém, século I.
 * Cada pessoa = 1 malha estática mesclada (cores por vértice) + 2 braços articulados:
 * 3 draw calls por personagem, um único material compartilhado (essencial no Android).
 * Proporção real: 1,75 m, ≈ 7,5 cabeças. Frente = +Z local.
 */
import * as THREE from 'three';
import { cor } from './paleta.js';
import { criarHalo } from './mundo.js';
import { MAT_PESSOA, parte, mesclar, Cil, Esf, Cx, Cone } from './geo.js';
import { estadoCarga } from './modelos.js';
import { criarHumano, animarHumano, definirPoseHumano, criarRomano, animarRomano } from './humanos.js';
import { criarAnimal, animarAnimal } from './animais.js';

export { MAT_PESSOA, mesclar };

// ---------------------------------------------------------------- corpo

/**
 * spec: { tipo: 'tunica'|'romano'|'toga'|'sacerdote', veste, manto, cinto, pele, cabelo, barba,
 *         cabeca: 'nada'|'lenco'|'veu'|'capuz'|'capacete'|'turbante', corCabeca, cabeloLongo,
 *         item: 'lanca'|'espada'|'cajado'|'lanterna'|'ramo'|null, escudo, cantaro, bolsa, altura }
 */
export function criarPessoa(spec = {}) {
  // modelos GLB fornecidos (pessoas com esqueleto e animações; legionário em peças articuladas)
  if (estadoCarga.pronto && !spec.procedural) {
    const glb = spec.tipo === 'romano' ? criarRomano(spec) : criarHumano(spec);
    if (glb) return glb;
  }
  return criarPessoaProcedural(spec);
}

/** Boneco procedural antigo: só é usado se os modelos GLB não puderem ser carregados. */
function criarPessoaProcedural(spec = {}) {
  const s = {
    tipo: 'tunica', veste: 'veste1', manto: null, cinto: 'madeira', pele: 'pele', cabelo: 'cabelo',
    barba: null, cabeca: 'nada', corCabeca: 'veste6', cabeloLongo: false, item: null, altura: 1.75, ...spec,
  };
  const P = [];
  const romano = s.tipo === 'romano';
  const clara = s.tipo === 'toga' || s.tipo === 'sacerdote';

  if (romano) {
    for (const x of [-0.09, 0.09]) {
      P.push(parte(Cil(0.055, 0.048, 0.52, 6), s.pele, [x, 0.3, 0]));
      P.push(parte(Cx(0.1, 0.05, 0.21), 'madeira', [x, 0.025, 0.05]));
    }
    P.push(parte(Cil(0.2, 0.27, 0.42), s.veste, [0, 0.74, 0]));
    P.push(parte(Cil(0.19, 0.21, 0.5), 'ferro', [0, 1.2, 0]));
    P.push(parte(Cil(0.215, 0.215, 0.07), 'bronze', [0, 0.98, 0]));
    P.push(parte(Cx(0.46, 0.95, 0.04), s.veste, [0, 1.02, -0.21], [0.1, 0, 0]));
    P.push(parte(Esf(0.2, 10, 6), 'ferro', [0, 1.47, 0], [0, 0, 0], [1.25, 0.5, 0.85]));
  } else {
    P.push(parte(Cil(0.2, 0.31, 1.18, 18), s.veste, [0, 0.59, 0]));
    for (const x of [-0.09, 0.09]) P.push(parte(Cx(0.09, 0.05, 0.2), 'madeira', [x, 0.025, 0.1]));
    P.push(parte(Cil(0.18, 0.2, 0.4, 16), s.veste, [0, 1.33, 0]));
    if (s.manto) {
      P.push(parte(Cil(0.215, 0.32, 0.82, 18), s.manto, [0, 1.1, 0], [0, 0, 0], [1, 1, 0.92]));
      P.push(parte(Cx(0.13, 0.75, 0.05), s.manto, [0.06, 1.2, 0.17], [0, 0, 0.55])); // dobra diagonal sobre o peito
    } else {
      P.push(parte(Cil(0.205, 0.205, 0.06), s.cinto, [0, 1.12, 0]));
    }
    P.push(parte(Esf(0.2, 10, 6), s.manto || s.veste, [0, 1.49, 0], [0, 0, 0], [1.2, 0.5, 0.82]));
    if (s.tipo === 'toga') P.push(parte(Cx(0.07, 0.8, 0.03), 'veste5', [-0.05, 1.15, 0.2], [0, 0, -0.55]));
    if (s.tipo === 'sacerdote') P.push(parte(Cx(0.22, 0.24, 0.03), 'bronze', [0, 1.33, 0.19]));
  }
  // pescoço, cabeça, rosto
  P.push(parte(Cil(0.055, 0.06, 0.09, 8), s.pele, [0, 1.58, 0]));
  P.push(parte(Esf(0.115, 18, 14), s.pele, [0, 1.69, 0], [0, 0, 0], [0.92, 1.08, 1]));
  for (const x of [-0.112, 0.112]) P.push(parte(Esf(0.028, 8, 6), s.pele, [x, 1.68, -0.005], [0, 0, 0], [0.5, 1, 0.8])); // orelhas
  P.push(parte(Cx(0.03, 0.05, 0.04), s.pele, [0, 1.68, 0.115]));
  for (const x of [-0.04, 0.04]) P.push(parte(Cx(0.025, 0.012, 0.01), 'tinta', [x, 1.71, 0.103]));
  if (s.cabeca === 'nada' || s.cabeca === 'lenco') {
    P.push(parte(Esf(0.122, 10, 6, Math.PI * 0.56), s.cabelo, [0, 1.71, -0.012], [0, 0, 0], [1, 1, 1.05]));
  }
  if (s.cabeloLongo) P.push(parte(Cx(0.2, 0.26, 0.07), s.cabelo, [0, 1.6, -0.1]));
  if (s.barba) P.push(parte(Esf(0.088, 8, 6), s.barba, [0, 1.6, 0.065], [0, 0, 0], [1.05, 1.15, 0.72]));
  // cobertura da cabeça
  if (s.cabeca === 'lenco') {
    P.push(parte(Esf(0.132, 10, 6, Math.PI * 0.6), s.corCabeca, [0, 1.715, -0.01]));
    P.push(parte(Cil(0.12, 0.2, 0.3), s.corCabeca, [0, 1.54, -0.04]));
    P.push(parte(Cil(0.13, 0.13, 0.03), s.cinto, [0, 1.76, 0]));
  } else if (s.cabeca === 'veu' || s.cabeca === 'capuz') {
    const k = s.cabeca === 'capuz' ? 1.12 : 1;
    P.push(parte(Esf(0.14 * k, 12, 8, Math.PI * 0.64), s.corCabeca, [0, 1.71, -0.02], [0, 0, 0], [1, 1.06, 1.1]));
    P.push(parte(Cil(0.13 * k, 0.27, 0.48), s.corCabeca, [0, 1.46, -0.03]));
  } else if (s.cabeca === 'capacete') {
    P.push(parte(Esf(0.132, 10, 6, Math.PI * 0.52), 'bronze', [0, 1.72, 0]));
    P.push(parte(Cx(0.045, 0.1, 0.27), s.veste, [0, 1.88, 0]));
    P.push(parte(Cx(0.3, 0.02, 0.06), 'bronze', [0, 1.7, -0.12]));
  } else if (s.cabeca === 'turbante') {
    P.push(parte(Cil(0.13, 0.12, 0.17), 'linho', [0, 1.8, 0]));
    P.push(parte(Cx(0.1, 0.045, 0.02), 'bronze', [0, 1.8, 0.13]));
  }
  if (s.cantaro) {
    P.push(parte(Esf(0.13, 10, 8), 'barro', [0, 2.0, 0], [0, 0, 0], [1, 1.15, 1]));
    P.push(parte(Cil(0.05, 0.06, 0.1, 8), 'barro', [0, 2.17, 0]));
  }
  if (s.bolsa) P.push(parte(Esf(0.06, 8, 6), 'madeira', [0.19, 1.04, 0.09], [0, 0, 0], [1, 1.25, 1]));

  const raiz = new THREE.Group();
  const postura = new THREE.Group(); // deitar/cair gira este grupo
  raiz.add(postura);
  const corpo = new THREE.Group();
  postura.add(corpo);
  const malha = new THREE.Mesh(sombrear(mesclar(P)), MAT_PESSOA);
  malha.castShadow = true;
  malha.receiveShadow = true;
  corpo.add(malha);

  // braços articulados no ombro
  const mangaCor = romano ? s.pele : (s.manto || s.veste);
  const bracos = [-1, 1].map((lado) => {
    const piv = new THREE.Group();
    piv.position.set(0.25 * lado, 1.47, 0);
    const pb = [];
    if (romano) {
      pb.push(parte(Cil(0.075, 0.075, 0.16, 8), s.veste, [0, -0.07, 0]));
      pb.push(parte(Cil(0.055, 0.045, 0.44, 8), s.pele, [0, -0.36, 0]));
    } else {
      pb.push(parte(Cil(0.062, 0.082, 0.56, 12), mangaCor, [0, -0.28, 0]));
      pb.push(parte(Cil(0.085, 0.085, 0.05, 12), mangaCor, [0, -0.55, 0])); // punho largo da manga
    }
    pb.push(parte(Esf(0.047, 10, 8), s.pele, [0, -0.61, 0], [0, 0, 0], [0.8, 1.2, 1]));
    // itens na mão direita
    if (lado === 1 && s.item === 'lanca') {
      pb.push(parte(Cil(0.018, 0.018, 2.1, 5), 'madeira', [0, -0.15, 0.05]));
      pb.push(parte(Cone(0.04, 0.2, 5), 'ferro', [0, 1.0, 0.05]));
    } else if (lado === 1 && s.item === 'espada') {
      pb.push(parte(Cx(0.045, 0.5, 0.014), 'ferro', [0, -0.9, 0.03]));
      pb.push(parte(Cx(0.12, 0.03, 0.04), 'bronze', [0, -0.64, 0.03]));
    } else if (lado === 1 && s.item === 'cajado') {
      pb.push(parte(Cil(0.024, 0.024, 1.75, 5), 'madeira', [0, -0.55, 0.05]));
    } else if (lado === 1 && s.item === 'ramo') {
      pb.push(parte(Cil(0.01, 0.012, 0.7, 4), 'madeira', [0, -0.55, 0.05]));
      pb.push(parte(Cone(0.13, 0.75, 4), 'folha', [0, -1.15, 0.05], [Math.PI, 0, 0], [1, 1, 0.25]));
    }
    if (lado === -1 && s.escudo) {
      pb.push(parte(Cx(0.5, 0.78, 0.06), s.veste, [0, -0.45, 0.14]));
      pb.push(parte(Esf(0.07, 8, 6), 'bronze', [0, -0.45, 0.18]));
    }
    const m = new THREE.Mesh(mesclar(pb), MAT_PESSOA);
    m.castShadow = true;
    piv.add(m);
    corpo.add(piv);
    return piv;
  });

  const p = {
    spec: s, raiz, postura, corpo, malha, bracoE: bracos[0], bracoD: bracos[1],
    ang: 0, angAlvo: null, fase: Math.random() * 6, pose: 'pe',
    v: { y: 0, incl: 0, deitado: 0, caido: 0, bEx: 0.05, bEz: -0.08, bDx: 0.05, bDz: 0.08 },
    golpeT: 0, lanterna: null,
  };
  raiz.scale.setScalar(s.altura / 1.75);

  if (s.item === 'lanterna') {
    // lanterna pendurada na mão esquerda, com pêndulo (herdada do acendedor)
    const pivo = new THREE.Group();
    pivo.position.set(0, -0.62, 0.02);
    bracos[0].add(pivo);
    const lt = new THREE.Group();
    pivo.add(lt);
    const pl = [];
    for (const [x, z] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) pl.push(parte(Cx(0.014, 0.16, 0.014), 'ferro', [x, -0.17, z]));
    pl.push(parte(Cone(0.085, 0.07, 4), 'ferro', [0, -0.06, 0], [0, Math.PI / 4, 0]));
    pl.push(parte(Cx(0.12, 0.02, 0.12), 'ferro', [0, -0.26, 0]));
    lt.add(new THREE.Mesh(mesclar(pl), MAT_PESSOA));
    const nucleo = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: cor('brasa'), fog: false }));
    nucleo.position.y = -0.17;
    lt.add(nucleo);
    const halo = criarHalo('brasa', 1.1, 0.6);
    halo.position.y = -0.17;
    lt.add(halo);
    p.lanterna = { pivo, lt, nucleo, halo, pX: 0, pZ: 0, vX: 0, vZ: 0 };
  }
  return p;
}

// ---------------------------------------------------------------- poses

const POSES = {
  pe: { y: 0, incl: 0, deitado: 0, caido: 0, bEx: 0.05, bEz: -0.08, bDx: 0.05, bDz: 0.08 },
  falar: { y: 0, incl: 0, deitado: 0, caido: 0, bEx: -0.45, bEz: -0.25, bDx: -0.65, bDz: 0.3 },
  abencoar: { y: 0, incl: -0.05, deitado: 0, caido: 0, bEx: -0.9, bEz: -0.45, bDx: -0.9, bDz: 0.45 },
  ajoelhado: { y: -0.45, incl: 0.12, deitado: 0, caido: 0, bEx: -1.0, bEz: 0.3, bDx: -1.0, bDz: -0.3 },
  orar: { y: -0.45, incl: -0.15, deitado: 0, caido: 0, bEx: -2.3, bEz: -0.25, bDx: -2.3, bDz: 0.25 },
  sentado: { y: -0.56, incl: 0.05, deitado: 0, caido: 0, bEx: -0.7, bEz: 0.1, bDx: -0.7, bDz: -0.1 },
  deitado: { y: 0, incl: 0, deitado: 1, caido: 0, bEx: -0.3, bEz: -0.1, bDx: -0.4, bDz: 0.1 },
  caido: { y: 0, incl: 0, deitado: 0, caido: 1, bEx: -0.2, bEz: -0.6, bDx: -0.2, bDz: 0.6 },
  celebrar: { y: 0, incl: -0.05, deitado: 0, caido: 0, bEx: 0.05, bEz: -0.1, bDx: -2.7, bDz: 0.15 },
  apontar: { y: 0, incl: 0, deitado: 0, caido: 0, bEx: 0.05, bEz: -0.08, bDx: -1.45, bDz: 0.05 },
  lavarMaos: { y: 0, incl: 0.1, deitado: 0, caido: 0, bEx: -1.15, bEz: 0.35, bDx: -1.15, bDz: -0.35 },
  carregar: { y: -0.08, incl: 0.3, deitado: 0, caido: 0, bEx: -2.6, bEz: -0.3, bDx: -2.6, bDz: 0.3 },
  chorar: { y: -0.12, incl: 0.28, deitado: 0, caido: 0, bEx: -2.4, bEz: 0.35, bDx: -2.4, bDz: -0.35 },
  armar: { y: 0, incl: -0.08, deitado: 0, caido: 0, bEx: -0.3, bEz: -0.1, bDx: -2.9, bDz: 0.2 },
  golpe: { y: -0.05, incl: 0.25, deitado: 0, caido: 0, bEx: 0.2, bEz: -0.1, bDx: -1.2, bDz: 0.05 },
  guarda: { y: 0, incl: 0.05, deitado: 0, caido: 0, bEx: -0.9, bEz: 0.2, bDx: -0.6, bDz: 0.1 },
  agachado: { y: -0.3, incl: 0.32, deitado: 0, caido: 0, bEx: -0.55, bEz: -0.15, bDx: -0.45, bDz: 0.15 },
  montado: { y: 0, incl: 0, deitado: 0, caido: 0, bEx: -0.6, bEz: -0.15, bDx: -0.6, bDz: 0.15 },
};

export function definirPose(p, nome) {
  if (p.mixer) return definirPoseHumano(p, nome);
  if (p.romano) { p.pose = nome; return; }
  p.pose = POSES[nome] ? nome : 'pe';
}

/** Oclusão ambiente barata por altura: escurece a barra das vestes e sob o queixo. */
function sombrear(g) {
  const p = g.attributes.position;
  const c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    let k = 0.62 + 0.38 * Math.min(1, Math.max(0, y / 0.75));
    if (y > 1.5 && y < 1.6) k *= 0.85;
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  c.needsUpdate = true;
  return g;
}

const amortecer = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/**
 * Anima uma pessoa. vel (Vector3, m/s), acel opcional (para o pêndulo da lanterna).
 */
export function animarPessoa(p, args) {
  if (p.mixer) return animarHumano(p, args);
  if (p.romano) return animarRomano(p, args);
  return animarPessoaProcedural(p, args);
}

function animarPessoaProcedural(p, { vel, acel, dt, t, reduzMov }) {
  const rap = vel ? Math.hypot(vel.x, vel.z) : 0;
  const norm = Math.min(1, rap / 3.4);
  // direção
  let alvo = p.ang;
  if (p.angAlvo != null) alvo = p.angAlvo;
  else if (rap > 0.2) alvo = Math.atan2(vel.x, vel.z);
  let d = alvo - p.ang;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  p.ang += d * (1 - Math.exp(-9 * dt));
  p.raiz.rotation.y = p.ang;

  const alvoP = POSES[p.pose] || POSES.pe;
  const v = p.v;
  const k = p.pose === 'golpe' ? 22 : p.pose === 'caido' ? 7 : 6;
  for (const key in alvoP) v[key] = amortecer(v[key], alvoP[key], k, dt);

  // passada: só em pé
  const emPe = p.pose === 'pe' || p.pose === 'falar' || p.pose === 'guarda' || p.pose === 'celebrar' || p.pose === 'agachado';
  p.fase += dt * (1.6 + 8.5 * norm);
  const passo = Math.sin(p.fase);
  const balanco = emPe && !reduzMov ? passo * 0.5 * norm : 0;
  const bob = emPe && !reduzMov ? Math.abs(passo) * 0.035 * norm : 0;
  const resp = reduzMov ? 0 : Math.sin(t * 1.5 + p.fase * 0.01) * 0.006;
  const aceno = p.pose === 'celebrar' && !reduzMov ? Math.sin(t * 5 + p.fase) * 0.35 : 0;
  const esfregar = p.pose === 'lavarMaos' && !reduzMov ? Math.sin(t * 7) * 0.12 : 0;

  p.corpo.position.y = v.y + bob;
  p.corpo.rotation.x = v.incl + 0.06 * norm;
  p.corpo.scale.y = 1 + resp;
  p.postura.rotation.z = v.deitado * (Math.PI / 2);
  p.postura.rotation.x = -v.caido * (Math.PI / 2);
  p.postura.position.y = v.deitado * 0.25 + v.caido * 0.18;
  p.bracoE.rotation.x = v.bEx + balanco + esfregar;
  p.bracoE.rotation.z = v.bEz;
  p.bracoD.rotation.x = v.bDx - balanco + aceno - esfregar;
  p.bracoD.rotation.z = v.bDz;

  if (p.lanterna) {
    const L = p.lanterna;
    const ax = acel ? acel.x : 0;
    const az = acel ? acel.z : 0;
    // aceleração no espaço local
    const c = Math.cos(-p.ang);
    const sn = Math.sin(-p.ang);
    const lx = ax * c + az * sn;
    const lz = -ax * sn + az * c;
    const kk = 38;
    const am = 5.5;
    L.vX += (-kk * L.pX - am * L.vX - lz * 0.045 * kk) * dt;
    L.vZ += (-kk * L.pZ - am * L.vZ + lx * 0.045 * kk) * dt;
    L.pX += L.vX * dt;
    L.pZ += L.vZ * dt;
    // compensa o ângulo do braço para a lanterna pender na vertical
    L.pivo.rotation.x = THREE.MathUtils.clamp(L.pX, -0.7, 0.7) - p.bracoE.rotation.x - p.corpo.rotation.x;
    L.pivo.rotation.z = THREE.MathUtils.clamp(L.pZ, -0.7, 0.7) - p.bracoE.rotation.z;
  }
}

// ---------------------------------------------------------------- animais e figurantes especiais

export function criarJumento() {
  const glb = estadoCarga.pronto ? criarAnimal('jumento') : null;
  if (glb) {
    // mantos estendidos sobre o jumento como sela (Mt 21:7)
    const manto = new THREE.Mesh(mesclar([
      parte(Cx(0.4, 0.035, 0.6), 'veste3'),
      parte(Cx(0.025, 0.24, 0.56), 'veste3', [0.21, -0.11, 0], [0, 0, -0.12]),
      parte(Cx(0.025, 0.24, 0.56), 'veste3', [-0.21, -0.11, 0], [0, 0, 0.12]),
    ]), MAT_PESSOA);
    manto.position.set(0, glb.alturaSela + 0.05, -0.05);
    manto.castShadow = true;
    glb.raiz.add(manto);
    glb.manto = manto;
    return glb;
  }
  return criarJumentoProcedural();
}

function criarJumentoProcedural() {
  const P = [];
  const c = 'veste4';
  P.push(parte(Cx(0.36, 0.42, 0.95), c, [0, 0.82, 0]));
  for (const [x, z] of [[-0.12, 0.36], [0.12, 0.36], [-0.12, -0.36], [0.12, -0.36]]) {
    P.push(parte(Cil(0.05, 0.04, 0.62, 6), c, [x, 0.31, z]));
  }
  P.push(parte(Cx(0.2, 0.42, 0.24), c, [0, 1.12, 0.52], [-0.6, 0, 0]));
  P.push(parte(Cx(0.18, 0.18, 0.38), c, [0, 1.3, 0.72], [0.35, 0, 0]));
  for (const x of [-0.06, 0.06]) P.push(parte(Cx(0.04, 0.22, 0.05), c, [x, 1.48, 0.62], [-0.3, 0, x * 3]));
  P.push(parte(Cx(0.4, 0.06, 0.55), 'veste3', [0, 1.05, -0.02])); // manto estendido como sela (Mt 21:7)
  const raiz = new THREE.Group();
  const malha = new THREE.Mesh(sombrear(mesclar(P)), MAT_PESSOA);
  malha.castShadow = true;
  raiz.add(malha);
  return { raiz, malha, ang: 0 };
}

export function animarJumento(j, args) {
  if (j.mixer) {
    animarAnimal(j, args);
    if (j.manto) j.manto.position.y = j.alturaSela + 0.05 + (j.ajuste.position.y - (j.ajuste.userData.y0 ?? j.ajuste.position.y));
    return;
  }
  return animarJumentoProcedural(j, args);
}

function animarJumentoProcedural(j, { vel, dt, t }) {
  const rap = Math.hypot(vel.x, vel.z);
  if (rap > 0.15) {
    const alvo = Math.atan2(vel.x, vel.z);
    let d = alvo - j.ang;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    j.ang += d * (1 - Math.exp(-6 * dt));
  }
  j.raiz.rotation.y = j.ang;
  j.malha.position.y = Math.abs(Math.sin(t * 7)) * 0.03 * Math.min(1, rap);
}
