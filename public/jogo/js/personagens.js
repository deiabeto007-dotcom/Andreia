/**
 * Personagens em volumes simples. Proporções na bíblia de arte:
 * Acendedor 1,1 m (≈ 2,5 cabeças), Sombra 1,9 m (≈ 1,7× o jogador).
 */
import * as THREE from 'three';
import { DERIVADAS, cor } from './paleta.js';
import { criarHalo, criarPoca } from './mundo.js';

const amortecer = (atual, alvo, k, dt) => atual + (alvo - atual) * (1 - Math.exp(-k * dt));

// ---------------------------------------------------------------- Acendedor (jogador)

export function criarAcendedor() {
  const raiz = new THREE.Group();
  const corpo = new THREE.Group(); // recebe balanço/inclinação
  raiz.add(corpo);

  const manto = new THREE.MeshStandardMaterial({ color: DERIVADAS.manto, roughness: 1 });
  const mantoEscuro = new THREE.MeshStandardMaterial({ color: cor('pedra'), roughness: 1 });
  const vazio = new THREE.MeshBasicMaterial({ color: cor('tinta') });
  const ferro = new THREE.MeshStandardMaterial({ color: DERIVADAS.ferro, roughness: 0.5, metalness: 0.55 });

  // manto: cone facetado (volume forte, lê bem a 40 px)
  const geoManto = new THREE.ConeGeometry(0.38, 0.82, 10, 1);
  const mMan = new THREE.Mesh(geoManto, manto);
  mMan.position.y = 0.41;
  // capuz: esfera + ponta para trás (silhueta reconhecível de perfil e de cima)
  const capuz = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 10), manto);
  capuz.position.set(0, 0.88, 0);
  const ponta = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 8), manto);
  ponta.position.set(0, 0.98, -0.15);
  ponta.rotation.x = -1.0;
  // rosto: vão escuro na frente do capuz
  const rosto = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), vazio);
  rosto.scale.set(1, 1.1, 0.55);
  rosto.position.set(0, 0.86, 0.12);
  // gola/capa curta de valor mais escuro — separa cabeça do corpo
  const gola = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.16, 10), mantoEscuro);
  gola.position.y = 0.72;
  for (const m of [mMan, capuz, ponta, gola]) { m.castShadow = true; m.receiveShadow = true; corpo.add(m); }
  corpo.add(rosto);

  // vara do acendedor: sai da mão direita, inclinada para frente
  const ombro = new THREE.Group();
  ombro.position.set(0.24, 0.62, 0.05);
  corpo.add(ombro);
  const comp = 1.25;
  const vara = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, comp, 6), ferro);
  vara.position.y = comp / 2;
  vara.castShadow = true;
  ombro.add(vara);
  ombro.rotation.x = 0.62; // ângulo de repouso (para frente)

  // lanterna pendurada na ponta, com pêndulo (peso legível)
  const pivo = new THREE.Group();
  pivo.position.y = comp;
  ombro.add(pivo);
  const lanterna = new THREE.Group();
  pivo.add(lanterna);
  const geoHaste = new THREE.BoxGeometry(0.018, 0.2, 0.018);
  for (const [x, z] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]]) {
    const h = new THREE.Mesh(geoHaste, ferro);
    h.position.set(x, -0.2, z);
    lanterna.add(h);
  }
  const tampa = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.08, 4), ferro);
  tampa.position.y = -0.08;
  tampa.rotation.y = Math.PI / 4;
  const fundo = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.025, 0.15), ferro);
  fundo.position.y = -0.31;
  const fio = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.06, 0.01), ferro);
  fio.position.y = -0.03;
  lanterna.add(tampa, fundo, fio);
  const nucleo = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: cor('brasa'), fog: false }));
  nucleo.position.y = -0.2;
  lanterna.add(nucleo);
  const halo = criarHalo('brasa', 1.3, 0.7);
  halo.position.y = -0.2;
  lanterna.add(halo);

  // luz-chave do jogador (L1 da hierarquia) — não projeta sombra (custo), mas define o espaço legível
  const luz = new THREE.PointLight(cor('brasa'), 10, 10, 1.4);
  // poça quente sob o jogador: ancora a figura no chão
  const poca = criarPoca('brasa', 2.4, 0.12);
  raiz.add(poca);

  const estado = {
    raiz, corpo, ombro, pivo, lanterna, nucleo, halo, luz, poca,
    angulo: 0, fase: 0, penduloX: 0, penduloZ: 0, velPX: 0, velPZ: 0,
    inclX: 0, inclZ: 0, alturaVara: 0.62, colapso: 0,
  };
  return estado;
}

const _tmp = new THREE.Vector3();

/**
 * Anima o acendedor. vel: Vector3 (m/s), acel: Vector3 (m/s²), brasa 0..1.
 * acendendo: alvo (Vector3) ou null. apagado: 0..1 (colapso).
 */
export function animarAcendedor(a, { vel, acel, brasa, acendendo, apagado, t, dt, reduzMov }) {
  const rapidez = Math.hypot(vel.x, vel.z);
  const norm = Math.min(1, rapidez / 3.6);

  // virar na direção do movimento (ou para o lampião ao acender), com amortecimento
  let alvoAng = a.angulo;
  if (acendendo) alvoAng = Math.atan2(acendendo.x - a.raiz.position.x, acendendo.z - a.raiz.position.z);
  else if (rapidez > 0.25) alvoAng = Math.atan2(vel.x, vel.z);
  let d = alvoAng - a.angulo;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  a.angulo += d * (1 - Math.exp(-10 * dt));
  a.raiz.rotation.y = a.angulo;

  // passada: balanço vertical e leve achatamento (peso), parado: respiração lenta
  a.fase += dt * (2.2 + 7.5 * norm);
  const passo = Math.abs(Math.sin(a.fase));
  const bob = reduzMov ? 0 : passo * 0.045 * norm;
  const resp = reduzMov ? 0 : Math.sin(t * 1.6) * 0.008 * (1 - norm);
  a.corpo.position.y = bob;
  a.corpo.scale.set(1 + (0.03 * norm * (1 - passo)), 1 - 0.03 * norm * (1 - passo) + resp, 1 + (0.03 * norm * (1 - passo)));

  // inclinação no espaço local: para frente ao acelerar, para trás ao frear
  _tmp.set(acel.x, 0, acel.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), -a.angulo);
  a.inclX = amortecer(a.inclX, THREE.MathUtils.clamp(_tmp.z * 0.018, -0.16, 0.16), 8, dt);
  a.inclZ = amortecer(a.inclZ, THREE.MathUtils.clamp(-_tmp.x * 0.018, -0.12, 0.12), 8, dt);
  a.corpo.rotation.x = a.inclX + a.colapso * 0.5;
  a.corpo.rotation.z = a.inclZ;

  // vara: ergue ao acender, abaixa ao apagar
  const alvoVara = acendendo ? 0.25 : 0.62 + apagado * 0.7;
  a.alturaVara = amortecer(a.alturaVara, alvoVara, acendendo ? 5 : 4, dt);
  a.ombro.rotation.x = a.alturaVara;

  // pêndulo da lanterna (mola amortecida contra a aceleração) — mostra inércia
  const k = 38;
  const amort = 5.5;
  const forcaX = -_tmp.z * 0.045;
  const forcaZ = _tmp.x * 0.045;
  a.velPX += (-k * a.penduloX - amort * a.velPX + forcaX * k) * dt;
  a.velPZ += (-k * a.penduloZ - amort * a.velPZ + forcaZ * k) * dt;
  a.penduloX += a.velPX * dt;
  a.penduloZ += a.velPZ * dt;
  a.pivo.rotation.x = THREE.MathUtils.clamp(a.penduloX, -0.7, 0.7) - a.alturaVara;
  a.pivo.rotation.z = THREE.MathUtils.clamp(a.penduloZ, -0.7, 0.7);

  // colapso ao apagar
  a.colapso = amortecer(a.colapso, apagado, 3, dt);
  a.corpo.position.y -= a.colapso * 0.12;

  // a chama mostra o recurso: tamanho, intensidade e alcance da luz caem com a brasa
  const tremor = reduzMov ? 1 : 0.93 + 0.05 * Math.sin(t * 11.3) + 0.03 * Math.sin(t * 23.1);
  const b = brasa * (1 - apagado);
  a.nucleo.scale.setScalar(0.35 + 0.65 * b);
  a.halo.material.opacity = (0.18 + 0.55 * b) * tremor;
  a.halo.scale.setScalar(0.6 + 0.9 * b);
  a.luz.intensity = (1.2 + 12 * b) * tremor;
  a.luz.distance = 4 + 7 * b;
  a.poca.material.uniforms.uForca.value = 0.04 + 0.12 * b;
  a.lanterna.getWorldPosition(_tmp);
  a.luz.position.copy(_tmp).add(new THREE.Vector3(0, -0.15, 0));
}

// ---------------------------------------------------------------- Sombra (ameaça)

export function criarSombra(semente = 0) {
  const raiz = new THREE.Group();
  const corpo = new THREE.Group();
  raiz.add(corpo);
  const mat = new THREE.MeshStandardMaterial({
    color: DERIVADAS.corpoSombra, roughness: 0.95,
    transparent: true, opacity: 0.94,
  });
  const vazio = new THREE.MeshBasicMaterial({ color: cor('tinta'), transparent: true, opacity: 0.95 });
  // silhueta oposta à do jogador: alta, curvada para frente, braços longos, sem luz própria
  // manto: tronco de cone aberto embaixo (barra larga, flutua)
  const manto = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.58, 1.45, 9, 1, true), mat);
  manto.position.y = 0.78;
  manto.scale.set(1, 1, 0.82);
  // ombros curvados
  const ombros = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), mat);
  ombros.position.set(0, 1.5, 0.04);
  ombros.scale.set(1.25, 0.7, 1);
  // capuz projetado à frente da linha do corpo (corcunda predatória)
  const capuz = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mat);
  capuz.position.set(0, 1.62, 0.3);
  capuz.scale.set(1, 1.05, 1.3);
  const rosto = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), vazio);
  rosto.scale.set(1, 1.2, 0.5);
  rosto.position.set(0, 1.58, 0.56);
  // braços longos pendendo à frente
  const geoBraco = new THREE.ConeGeometry(0.09, 1.0, 6);
  const malhasBraco = [];
  const bracos = [-1, 1].map((lado) => {
    const pivo = new THREE.Group(); // ombro
    pivo.position.set(0.32 * lado, 1.5, 0.18);
    pivo.rotation.set(-0.25, 0, 0.1 * lado);
    const b = new THREE.Mesh(geoBraco, mat);
    b.rotation.x = Math.PI; // ponta para baixo
    b.position.y = -0.5;
    pivo.add(b);
    malhasBraco.push(b);
    return pivo;
  });
  // um único ponto de acento sangue: o "olho" que lê a distância
  const olho = criarHalo('sangue', 0.42, 0.4);
  olho.position.set(0, 1.6, 0.62);
  corpo.add(manto, ombros, capuz, rosto, ...bracos, olho);
  for (const m of [manto, ombros, capuz, ...malhasBraco]) m.castShadow = true;
  // poça escura: a sombra "bebe" a luz do chão (luz negativa)
  const poca = criarPoca('tinta', 1.6, 0.55, true);
  raiz.add(poca);
  return {
    raiz, corpo, mat, olho, poca, bracos,
    pos: raiz.position, vel: new THREE.Vector3(), casa: new THREE.Vector3(),
    alvoVagar: new THREE.Vector3(), tVagar: 0, recuo: 0, semente, estado: 'vagar', visivel: 1,
  };
}

export function animarSombra(s, { t, dt, reduzMov, naLuz, cacando }) {
  const flut = reduzMov ? 0 : Math.sin(t * 1.25 + s.semente * 5) * 0.08;
  s.corpo.position.y = 0.12 + flut;
  const rap = Math.hypot(s.vel.x, s.vel.z);
  if (rap > 0.05) {
    const ang = Math.atan2(s.vel.x, s.vel.z);
    let d = ang - s.raiz.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    s.raiz.rotation.y += d * (1 - Math.exp(-4 * dt));
  }
  // inclina na direção do avanço (lenta, pesada)
  s.corpo.rotation.x = amortecer(s.corpo.rotation.x, Math.min(0.25, rap * 0.12), 3, dt);
  // na luz: perde opacidade e encolhe (recua); caçando: o olho acende
  s.visivel = amortecer(s.visivel, naLuz ? 0.35 : 1, 5, dt);
  s.mat.opacity = 0.94 * s.visivel;
  s.olho.material.opacity = (cacando ? 0.85 : 0.35) * s.visivel;
  // braços: balanço lento; ao caçar, erguem-se em direção ao jogador
  const ergue = cacando ? 0.55 : 0;
  s.bracos.forEach((b, i) => {
    const alvo = -0.25 - ergue + (reduzMov ? 0 : Math.sin(t * 1.1 + s.semente + i * 1.7) * 0.08);
    b.rotation.x = amortecer(b.rotation.x, alvo, 3, dt);
  });
  const esc = 0.85 + 0.15 * s.visivel;
  s.corpo.scale.set(esc, esc, esc);
  s.poca.material.uniforms.uForca.value = 0.5 * s.visivel;
}
