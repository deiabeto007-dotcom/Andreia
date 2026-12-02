/**
 * Animais a partir dos modelos GLB (Quaternius, CC0): esqueleto e animações preservados.
 * Jumento e cabra não têm modelo próprio gratuito compatível: usam o cavalo e a ovelha
 * em outra escala e pelagem (substituição declarada em assets/CREDITOS.md).
 */
import * as THREE from 'three';
import { clonarAnimado, clipe } from './modelos.js';

// comprimento do focinho à cauda (m), giro para olhar +Z, pelagem (multiplica a cor original)
export const ESPECIES = {
  jumento: { modelo: 'cavalo', comp: 1.75, pelagem: [1, 1, 1], corpo: [0.2, 0.18, 0.165], passo: 1.1 }, // pelo pardo-acinzentado
  cavalo: { modelo: 'cavalo', comp: 2.4, pelagem: null, passo: 1.6 },
  boi: { modelo: 'boi', comp: 2.3, pelagem: [0.78, 0.6, 0.42], escuro: [0.32, 0.2, 0.12], passo: 1.2 }, // gado da Judeia: pardo, não malhado
  ovelha: { modelo: 'ovelha', comp: 1.05, pelagem: [0.95, 0.92, 0.84], passo: 0.6 },
  cabra: { modelo: 'ovelha', comp: 0.92, pelagem: [0.36, 0.27, 0.2], passo: 0.6 },
  galo: { modelo: 'galo', alt: 0.42, pelagem: null, passo: 0.3 },
};

const _c = new THREE.Color();

export function criarAnimal(especie, opts = {}) {
  const E = ESPECIES[especie];
  if (!E) return null;
  const c = clonarAnimado(E.modelo);
  if (!c) return null;
  const modelo = c.raiz;
  const raiz = new THREE.Group();
  const ajuste = new THREE.Group();
  raiz.add(ajuste);
  ajuste.add(modelo);
  // mede no repouso e normaliza: centrado, no chão, olhando para +Z
  modelo.updateMatrixWorld(true);
  let caixa = new THREE.Box3().setFromObject(modelo);
  const tam = caixa.getSize(new THREE.Vector3());
  const longoEmX = tam.x > tam.z * 1.15;
  if (longoEmX) ajuste.rotation.y = -Math.PI / 2;
  const comp = Math.max(tam.x, tam.z);
  const esc = E.comp ? E.comp / comp : E.alt / tam.y;
  ajuste.scale.setScalar(esc * (opts.escala || 1));
  raiz.updateMatrixWorld(true);
  caixa = new THREE.Box3().setFromObject(modelo);
  const centro = caixa.getCenter(new THREE.Vector3());
  ajuste.position.set(-centro.x, -caixa.min.y, -centro.z);
  if (E.pelagem || opts.pelagem) {
    const p = opts.pelagem || E.pelagem;
    const cache = new Map();
    modelo.traverse((o) => {
      if (!o.isMesh) return;
      const tr = (m) => {
        if (!cache.has(m)) {
          const n = m.clone();
          // olhos/cascos escuros ficam como estão
          if (E.corpo && n.color.getHSL({}).l > 0.03) n.color.setRGB(...E.corpo);
          else if (n.color.getHSL({}).l > 0.08) { if (!/pink/i.test(n.name)) n.color.multiply(_c.setRGB(p[0], p[1], p[2])); } else if (E.escuro) n.color.setRGB(...E.escuro);
          cache.set(m, n);
        }
        return cache.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(tr) : tr(o.material);
    });
  }
  const mixer = new THREE.AnimationMixer(modelo);
  const acoes = {};
  for (const [nome, nomes] of [['idle', ['Idle', 'ArmatureAction.002']], ['walk', ['WalkSlow', 'Walk']], ['run', ['Run']]]) {
    const cl = clipe(c.clipes, ...nomes);
    if (!cl) continue;
    const a = mixer.clipAction(cl);
    a.play();
    a.time = Math.random() * cl.duration;
    a.setEffectiveWeight(nome === 'idle' ? 1 : 0);
    acoes[nome] = a;
  }
  const a = {
    especie, E, raiz, ajuste, modelo, mixer, acoes, ang: 0, fase: Math.random() * 6,
    comp: (E.comp || 0.4) * (opts.escala || 1), alt: caixa.max.y - caixa.min.y,
  };
  // altura do lombo (para montar): ~62% da altura total no cavalo/jumento
  a.alturaSela = a.alt * 0.6;
  return a;
}

export function animarAnimal(a, { vel, dt, t, reduzMov }) {
  const rap = vel ? Math.hypot(vel.x, vel.z) : 0;
  if (a.angAlvo != null) {
    let d = a.angAlvo - a.ang;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    a.ang += d * (1 - Math.exp(-5 * dt));
  } else if (rap > 0.12) {
    const alvo = Math.atan2(vel.x, vel.z);
    let d = alvo - a.ang;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    a.ang += d * (1 - Math.exp(-5 * dt));
  }
  a.raiz.rotation.y = a.ang;
  const A = a.acoes;
  const passo = a.E.passo;
  const wAnda = Math.min(1, Math.max(0, (rap - 0.08) / 0.35));
  const wCorre = A.run ? Math.min(1, Math.max(0, (rap - passo * 2.2) / 1)) : 0;
  if (A.walk) {
    A.idle?.setEffectiveWeight(1 - wAnda);
    A.walk.setEffectiveWeight(wAnda * (1 - wCorre));
    A.walk.timeScale = Math.min(2, Math.max(0.5, rap / passo));
    if (A.run) { A.run.setEffectiveWeight(wAnda * wCorre); A.run.timeScale = Math.min(1.6, Math.max(0.7, rap / (passo * 3))); }
    a.ajuste.position.y = a.ajuste.userData.y0 ?? a.ajuste.position.y;
  } else {
    // sem ciclo de caminhada no modelo (ovelha, galo): passinhos com balanço
    A.idle?.setEffectiveWeight(1);
    if (a.ajuste.userData.y0 == null) a.ajuste.userData.y0 = a.ajuste.position.y;
    a.fase += dt * (4 + rap * 10);
    a.ajuste.position.y = a.ajuste.userData.y0 + (reduzMov ? 0 : Math.abs(Math.sin(a.fase)) * 0.045 * wAnda);
    a.ajuste.rotation.z = reduzMov ? 0 : Math.sin(a.fase) * 0.05 * wAnda;
  }
  a.mixer.update(dt);
}
