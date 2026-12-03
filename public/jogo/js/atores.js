/**
 * Atores: elenco do século I, NPCs com rotas e guardas com IA de furtividade/combate.
 * Combate não-letal: guardas derrubados ficam inconscientes ("caído"), nunca mortos.
 */
import * as THREE from 'three';
import { cor } from './paleta.js';
import { criarPessoa, animarPessoa, definirPose, criarJumento, animarJumento } from './pessoas.js';
import { criarAnimal, ESPECIES } from './animais.js';
import { COMPARTILHADOS } from './modelos.js';

// ---------------------------------------------------------------- elenco

export const ELENCO = {
  viajante: { nome: 'Você', spec: { humano: 'viajante', base: 'homem-b', veste: 'veste4', manto: 'manto', cabeca: 'capuz', corCabeca: 'manto', item: 'lanterna', cabelo: 'cabelo' } },
  jesus: { nome: 'Jesus', spec: { humano: 'jesus', base: 'homem-a', veste: 'linho', manto: 'veste2', barba: 'cabelo', cabelo: 'cabelo', cabeloLongo: true, altura: 1.76 } },
  pedro: { nome: 'Pedro', spec: { humano: 'pedro', base: 'homem-c', veste: 'veste1', manto: 'veste4', barba: 'grisalho', cabelo: 'grisalho', altura: 1.8 } },
  joao: { nome: 'João', spec: { humano: 'joao', base: 'homem-d', veste: 'veste6', manto: 'veste2', cabelo: 'cabelo', altura: 1.7 } },
  tiago: { nome: 'Tiago', spec: { humano: 'tiago', base: 'homem-b', veste: 'veste3', manto: 'veste4', barba: 'cabelo', altura: 1.77 } },
  judas: { nome: 'Judas', spec: { humano: 'judas', base: 'homem-a', veste: 'veste4', manto: 'veste5', barba: 'cabelo', cabeca: 'lenco', corCabeca: 'veste4', bolsa: true, altura: 1.74 } },
  madalena: { nome: 'Maria Madalena', spec: { humano: 'madalena', base: 'mulher-d', mulher: true, veste: 'veste6', cabeca: 'veu', corCabeca: 'veste3', altura: 1.63 } },
  maria: { nome: 'Maria, mãe de Jesus', spec: { humano: 'maria', base: 'mulher-b', mulher: true, veste: 'veste2', cabeca: 'veu', corCabeca: 'veste2', altura: 1.6 } },
  pilatos: { nome: 'Pôncio Pilatos', spec: { humano: 'pilatos', base: 'homem-b', tipo: 'toga', veste: 'linho', manto: 'linho', cabelo: 'cabelo', altura: 1.77 } },
  caifas: { nome: 'Caifás', spec: { humano: 'caifas', base: 'homem-c', tipo: 'sacerdote', veste: 'linho', manto: 'veste2', barba: 'grisalho', cabeca: 'turbante', altura: 1.74 } },
  sacerdote: { nome: 'Sacerdote', spec: { humano: 'homem-medio', base: 'homem-d', tipo: 'sacerdote', veste: 'linho', manto: 'veste4', barba: 'cabelo', cabeca: 'turbante' } },
  anciao: { nome: 'Ancião', spec: { humano: 'anciao', base: 'homem-c', cabelo: 'grisalho', veste: 'veste6', manto: 'veste1', barba: 'grisalho', cabeca: 'lenco', corCabeca: 'linho' } },
  malco: { nome: 'Malco', spec: { humano: 'homem-jovem', base: 'homem-d', veste: 'veste1', cabeca: 'lenco', corCabeca: 'veste1', barba: 'cabelo' } },
  guardaTemplo: { nome: 'Guarda do Templo', spec: { humano: 'homem-forte', base: 'homem-c', veste: 'veste4', cinto: 'bronze', cabeca: 'lenco', corCabeca: 'veste4', item: 'cajado', barba: 'cabelo' } },
  romano: { nome: 'Soldado romano', spec: { tipo: 'romano', veste: 'tunicaRomana', cabeca: 'capacete', item: 'lanca', escudo: true } },
  centuriao: { nome: 'Centurião', spec: { tipo: 'romano', veste: 'tunicaRomana', cabeca: 'capacete', item: 'espada', escudo: true, altura: 1.8 } },
  serva: { nome: 'Serva', spec: { humano: 'serva', base: 'mulher-a', mulher: true, veste: 'veste1', cabeca: 'veu', corCabeca: 'veste6', altura: 1.58 } },
  aguadeiro: { nome: 'Homem do cântaro', spec: { humano: 'homem-jovem', base: 'homem-a', veste: 'veste1', cabeca: 'lenco', corCabeca: 'veste6', cantaro: true, barba: 'cabelo' } },
  simao: { nome: 'Simão de Cirene', spec: { humano: 'simao', base: 'homem-c', veste: 'veste3', manto: 'veste1', barba: 'cabelo', cabeca: 'lenco', corCabeca: 'veste1', peleEscura: true, pele: 'peleEscura' } },
};

const POVO = [
  { veste: 'veste1', manto: 'veste4', barba: 'cabelo', cabeca: 'lenco', corCabeca: 'veste6' },
  { veste: 'veste3', cabeca: 'veu', corCabeca: 'veste6', altura: 1.6 },
  { veste: 'veste2', manto: 'veste1', barba: 'grisalho', cabelo: 'grisalho' },
  { veste: 'veste6', cabeca: 'veu', corCabeca: 'veste5', altura: 1.62 },
  { veste: 'veste5', barba: 'cabelo', cabeca: 'lenco', corCabeca: 'veste1' },
  { veste: 'veste4', manto: 'veste3', barba: 'cabelo' },
  { veste: 'veste1', cabeca: 'veu', corCabeca: 'veste2', altura: 1.58, pele: 'peleEscura' },
  { veste: 'veste6', manto: 'veste5', barba: 'cabelo', cabeca: 'lenco', corCabeca: 'veste4', pele: 'peleEscura' },
];

// ---------------------------------------------------------------- shaders do cone de visão e do medidor de suspeita

const vertUv = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const fragCone = /* glsl */`
  uniform vec3 uCor; uniform float uForca; varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = pow(1.0 - smoothstep(0.0, 1.0, d), 1.3) * uForca;
    gl_FragColor = vec4(uCor * a, 1.0);
  }`;
const fragMedidor = /* glsl */`
  uniform vec3 uCor; uniform float uProg; uniform float uForca; varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5; float r = length(p) * 2.0;
    float ang = atan(p.x, p.y) / 6.28318 + 0.5;
    float faixa = smoothstep(0.62, 0.7, r) * (1.0 - smoothstep(0.86, 0.94, r));
    float a = faixa * (0.25 + 0.75 * step(ang, uProg)) * uForca;
    gl_FragColor = vec4(uCor, a);
  }`;

function criarCone(alcance, fov) {
  const geo = new THREE.CircleGeometry(alcance, 20, -Math.PI / 2 - fov / 2, fov);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uCor: { value: cor('osso') }, uForca: { value: 0.1 } },
    vertexShader: vertUv, fragmentShader: fragCone,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  m.position.y = 0.04;
  m.renderOrder = 2;
  return m;
}
function criarMedidor() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), new THREE.ShaderMaterial({
    uniforms: { uCor: { value: cor('osso') }, uProg: { value: 0 }, uForca: { value: 0 } },
    vertexShader: vertUv, fragmentShader: fragMedidor, transparent: true, depthWrite: false, depthTest: false,
  }));
  m.renderOrder = 20;
  return m;
}

// ---------------------------------------------------------------- criação

const _v = new THREE.Vector3();

export function criarAtor(id, def, fase, cena) {
  const base = ELENCO[def.elenco || id] || null;
  let spec = { ...(base?.spec || POVO[(def.povo ?? hash(id)) % POVO.length]), ...(def.spec || {}) };
  if (!base) spec = { mulher: spec.cabeca === 'veu', variante: hash(`${id}#`) >>> 3, ...spec };
  const ator = {
    id, nome: def.nome || base?.nome || 'Morador', def,
    vel: new THREE.Vector3(), rota: [], velMax: def.vel || 1.4, olhar: null,
    visivel: def.visivel !== false, papel: def.guarda ? 'guarda' : 'npc', montaria: null,
    falaAmbiente: def.fala || null, interativo: def.interativo || null, raio: 0.3, contada: false,
  };
  if (def.tipo === 'jumento' || def.tipo === 'animal') {
    // animais (GLB com esqueleto): jumento, cavalo, boi, ovelha, cabra, galo
    const j = def.tipo === 'jumento' ? criarJumento() : criarAnimal(def.especie, def) || { raiz: new THREE.Group(), ang: 0, vazio: true };
    ator.p = null;
    ator.jumento = j;
    ator.raiz = j.raiz;
    ator.animal = def.tipo === 'animal' ? def.especie : 'jumento';
    ator.raio = { boi: 0.6, cavalo: 0.55, jumento: 0.45, ovelha: 0.32, cabra: 0.3, galo: 0.14 }[ator.animal] || 0.4;
    ator.velMax = def.vel || (ESPECIES[ator.animal]?.passo ?? 1) * 0.8;
    if (def.nome == null) ator.nome = { boi: 'Boi', cavalo: 'Cavalo', jumento: 'Jumento', ovelha: 'Ovelha', cabra: 'Cabra', galo: 'Galo' }[ator.animal] || 'Animal';
  } else {
    ator.p = criarPessoa(spec);
    ator.raiz = ator.p.raiz;
    if (def.pose) definirPose(ator.p, def.pose);
  }
  ator.pos = ator.raiz.position;
  const [c, r] = def.cel;
  ator.pos.copy(fase.pos(c, r));
  if (def.dx) ator.pos.x += def.dx;
  if (def.dz) ator.pos.z += def.dz;
  if (def.ang != null) { if (ator.p) ator.p.ang = def.ang; else ator.jumento.ang = def.ang; }
  ator.raiz.visible = ator.visivel;
  cena.add(ator.raiz);
  if (def.vagar) { ator.casa = ator.pos.clone(); ator.tVagar = Math.random() * 4; }

  if (def.guarda) {
    const g = def.guarda;
    const tipo = g.tipo || (def.elenco === 'romano' || def.elenco === 'centuriao' ? 'romano' : 'templo');
    ator.g = {
      tipo, grupo: g.grupo || 'guardas', ativo: !!g.ativo,
      alcance: g.alcance || (tipo === 'romano' ? 8.5 : 7.5), fov: THREE.MathUtils.degToRad(g.fov || 70),
      vida: g.vida || (tipo === 'romano' ? 4 : 3), dano: g.dano || (tipo === 'romano' ? 20 : 15),
      velCaca: tipo === 'romano' ? 3.0 : 2.8, estado: 'patrulha', suspeita: 0, ultimo: new THREE.Vector3(),
      patrulha: (g.patrulha || [def.cel]).map(([pc, pr]) => fase.pos(pc, pr)), iPat: 0, pausa: 0,
      tAtk: 0, armando: 0, tGolpe: 0, tSemVer: 0, tAtordoado: 0, olharBase: def.ang ?? 0,
    };
    ator.vida = ator.g.vida;
    ator.cone = criarCone(ator.g.alcance, ator.g.fov);
    ator.raiz.parent.add(ator.cone);
    ator.medidor = criarMedidor();
    ator.raiz.parent.add(ator.medidor);
  }
  return ator;
}

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function descartarAtor(a) {
  a.raiz.parent?.remove(a.raiz);
  if (a.cone) { a.cone.parent?.remove(a.cone); a.cone.geometry.dispose(); a.cone.material.dispose(); }
  if (a.medidor) { a.medidor.parent?.remove(a.medidor); a.medidor.geometry.dispose(); a.medidor.material.dispose(); }
  a.raiz.traverse((o) => { if (o.geometry && !COMPARTILHADOS.has(o.geometry)) o.geometry.dispose(); });
  const mx = a.p?.mixer || a.jumento?.mixer;
  if (mx) { mx.stopAllAction(); mx.uncacheRoot(mx.getRoot()); }
}

// ---------------------------------------------------------------- ações sobre atores

export function irPara(a, pontos, vel) {
  a.rota = pontos.map((p) => p.clone());
  if (vel) a.velMax = vel;
}
export function chegou(a) { return a.rota.length === 0; }
export function caido(a) { return a.g && a.g.estado === 'caido'; }

export function derrubar(a) {
  if (!a.g) return;
  a.g.estado = 'caido';
  a.vida = 0;
  a.rota = [];
  a.vel.set(0, 0, 0);
  definirPose(a.p, 'caido');
}

/** Acerta o guarda (golpe do jogador). Retorna true se caiu. */
export function acertar(a, de) {
  if (!a.g || a.g.estado === 'caido') return false;
  a.vida -= 1;
  a.g.armando = 0;
  a.g.tAtordoado = 0.45;
  a.g.suspeita = 1;
  if (a.g.estado !== 'alerta') a.g.estado = 'alerta';
  _v.set(a.pos.x - de.x, 0, a.pos.z - de.z).normalize();
  a.vel.copy(_v).multiplyScalar(3.2);
  if (a.vida <= 0) { derrubar(a); return true; }
  return false;
}

/** O jogador está atrás do guarda e ele não o percebeu? (derrubada furtiva) */
export function podeDerrubar(a, jog) {
  if (!a.g || !a.g.ativo || a.g.estado === 'caido' || a.g.estado === 'alerta' || a.g.suspeita > 0.85) return false;
  const dx = jog.x - a.pos.x;
  const dz = jog.z - a.pos.z;
  const d = Math.hypot(dx, dz);
  if (d > 1.5) return false;
  const ang = Math.atan2(dx, dz);
  let diff = ang - a.p.ang;
  diff = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)));
  return diff > THREE.MathUtils.degToRad(105);
}

// ---------------------------------------------------------------- atualização

const amortecer = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

function mover(a, fase, dt, flutua = false) {
  let alvoX = 0;
  let alvoZ = 0;
  if (a.rota.length) {
    const p = a.rota[0];
    const dx = p.x - a.pos.x;
    const dz = p.z - a.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.25) a.rota.shift();
    else {
      const v = a.velMax * Math.min(1, d / 0.6 + 0.3);
      alvoX = (dx / d) * v;
      alvoZ = (dz / d) * v;
    }
  }
  const k = 1 - Math.exp(-7 * dt);
  a.vel.x += (alvoX - a.vel.x) * k;
  a.vel.z += (alvoZ - a.vel.z) * k;
  const antX = a.pos.x;
  const antZ = a.pos.z;
  a.pos.x += a.vel.x * dt;
  a.pos.z += a.vel.z * dt;
  if (!a.montaria && !a.semColisao) fase.resolver(a.pos, a.raio, { flutua });
  // desvio simples: se quer andar mas não sai do lugar, contorna o obstáculo pelo lado livre
  const querAndar = Math.hypot(alvoX, alvoZ) > 0.3;
  const andou = dt > 0 ? Math.hypot(a.pos.x - antX, a.pos.z - antZ) / dt : 1;
  if (querAndar && andou < 0.25 * a.velMax) a.travado = (a.travado || 0) + dt; else a.travado = Math.max(0, (a.travado || 0) - dt);
  if (a.travado > 0.5 && a.rota.length) {
    a.travado = 0;
    const p = a.rota[0];
    const dx = p.x - a.pos.x;
    const dz = p.z - a.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    a.ladoDesvio = -(a.ladoDesvio || 1);
    for (const lado of [a.ladoDesvio, -a.ladoDesvio]) {
      const px = a.pos.x + (-dz / d) * 1.6 * lado + (dx / d) * 0.6;
      const pz = a.pos.z + (dx / d) * 1.6 * lado + (dz / d) * 0.6;
      const teste = new THREE.Vector3(px, 0, pz);
      fase.resolver(teste, a.raio);
      if (Math.hypot(teste.x - px, teste.z - pz) < 0.2) { a.rota.unshift(teste); break; }
    }
  }
}

/**
 * ctx: { fase, jogador: {pos, vel, furtivo, iluminacao, oculto}, dt, t, reduzMov, noite, camera,
 *        mostrarCones, aoAlerta(g), aoAcertar(dano, g), foco: Vector3 }
 */
export function atualizarAtores(atores, ctx) {
  const { fase, jogador, dt, t, reduzMov } = ctx;
  for (const a of atores) {
    if (!a.visivel) { if (a.cone) a.cone.visible = false; if (a.medidor) a.medidor.visible = false; continue; }
    // ao longe, não anima (economia no Android)
    const dFoco = ctx.foco ? Math.hypot(a.pos.x - ctx.foco.x, a.pos.z - ctx.foco.z) : 0;
    const longe = dFoco > (a.def.vagar ? 28 : 34);
    // sombra só de quem está perto (metade das draw calls de sombra no Android)
    const sombra = dFoco < 15;
    if (a.sombra !== sombra) {
      a.sombra = sombra;
      if (!a.malhas) { a.malhas = []; a.raiz.traverse((o) => { if (o.isMesh && o.castShadow) a.malhas.push(o); }); }
      for (const o of a.malhas) o.castShadow = sombra;
    }
    if (a.g && a.g.ativo && a.g.estado !== 'caido') pensarGuarda(a, ctx);
    if (a.g && a.g.estado === 'caido') { a.rota = []; }
    if (a.seguindo && !(a.g && a.g.ativo)) {
      const alvo = a.seguindo.alvo === 'jogador' ? jogador.pos : ctx.porId?.(a.seguindo.alvo)?.pos;
      if (alvo) {
        const d = Math.hypot(alvo.x - a.pos.x, alvo.z - a.pos.z);
        if (d > a.seguindo.dist + 0.6) { a.velMax = d > 5 ? 3.4 : 2.6; a.rota = [alvo.clone()]; } else if (d < a.seguindo.dist) a.rota = [];
      }
    } else if (a.rotaLoop && !a.rota.length) {
      a.rota = a.rotaLoop.map(([c, r]) => fase.pos(c, r));
    } else if (a.casa && !a.rota.length && !(a.g && a.g.ativo)) {
      // pastar/vagar: pausa, depois um passeio curto perto de casa (animais, multidão)
      a.tVagar -= dt;
      if (a.tVagar <= 0) {
        const r = a.def.vagar;
        const ang = Math.random() * Math.PI * 2;
        const d = r * (0.35 + 0.65 * Math.random());
        const alvo = new THREE.Vector3(a.casa.x + Math.cos(ang) * d, 0, a.casa.z + Math.sin(ang) * d);
        const teste = alvo.clone();
        fase.resolver(teste, a.raio);
        // só praças e beiras largas: nunca para dentro de becos de uma célula (caminho do roteiro)
        const [ac, ar] = fase.celDe(alvo);
        let livres = 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (fase.caminhavel(ac + dc, ar + dr)) livres++;
        if (livres >= 3 && Math.hypot(teste.x - alvo.x, teste.z - alvo.z) < 0.05) a.rota = [alvo];
        a.tVagar = (a.animal ? 3 : 5) + Math.random() * (a.animal ? 6 : 9);
      }
    }
    if (!a.montaria) mover(a, fase, dt);
    a.raiz.visible = !longe;
    if (longe) continue;
    if (a.p) {
      if (a.olhar) {
        a.p.angAlvo = Math.atan2(a.olhar.x - a.pos.x, a.olhar.z - a.pos.z);
      } else if (!a.g || a.g.estado === 'caido') a.p.angAlvo = null;
      animarPessoa(a.p, { vel: a.montaria ? a.montaria.vel : a.vel, dt, t, reduzMov, camera: ctx.camera });
    } else if (a.jumento && !a.jumento.vazio) {
      if (a.olhar) a.jumento.angAlvo = Math.atan2(a.olhar.x - a.pos.x, a.olhar.z - a.pos.z); else a.jumento.angAlvo = null;
      animarJumento(a.jumento, { vel: a.vel, dt, t, reduzMov });
    }
    if (a.montaria) {
      a.pos.copy(a.montaria.pos);
      // sentado no lombo: quadril do cavaleiro na altura da sela
      const j = a.montaria.jumento;
      a.pos.y = j.alturaSela != null ? j.alturaSela + 0.06 - (a.p.quadril ?? 0.95) : 0.62;
      a.p.ang = a.montaria.jumento.ang;
    }
    if (a.cone) {
      const mostrar = ctx.mostrarCones && a.g.ativo && a.g.estado !== 'caido';
      a.cone.visible = mostrar;
      a.cone.position.set(a.pos.x, 0.04, a.pos.z);
      a.cone.rotation.y = a.p.ang;
      const g = a.g;
      const alvoCor = g.estado === 'alerta' ? cor('sangue') : g.suspeita > 0.05 ? cor('osso').lerp(cor('sangue'), g.suspeita) : cor('osso');
      a.cone.material.uniforms.uCor.value.lerp(alvoCor, Math.min(1, dt * 6));
      a.cone.material.uniforms.uForca.value = g.estado === 'alerta' ? 0.16 : 0.08 + g.suspeita * 0.1;
      a.medidor.visible = mostrar && (g.suspeita > 0.02 || g.estado === 'alerta');
      a.medidor.position.set(a.pos.x, 2.35, a.pos.z);
      if (ctx.camera) a.medidor.quaternion.copy(ctx.camera.quaternion);
      a.medidor.material.uniforms.uProg.value = g.estado === 'alerta' ? 1 : g.suspeita;
      a.medidor.material.uniforms.uCor.value.copy(g.estado === 'alerta' || g.suspeita > 0.6 ? cor('sangue') : cor('osso'));
      a.medidor.material.uniforms.uForca.value = 0.9;
    }
  }
  // separação entre corpos (ninguém atravessa ninguém)
  const corpos = atores.filter((a) => a.visivel && (a.p || (a.jumento && !a.jumento.vazio)) && !a.montaria && !a.semColisao && !(a.g && a.g.estado === 'caido'));
  for (let i = 0; i < corpos.length; i++) {
    const a = corpos[i];
    for (let j = i + 1; j < corpos.length; j++) {
      const b = corpos[j];
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const m = Math.max(0.6, a.raio + b.raio);
      if (d < m && d > 1e-4) {
        // vida ambiente (animais, crianças, pastor) sempre cede passagem ao elenco do roteiro
        const ambA = !!a.def.vagar;
        const ambB = !!b.def.vagar;
        const ka = ambA === ambB ? 0.5 : ambA ? 1 : 0;
        const k = (m - d) / d;
        a.pos.x -= dx * k * ka; a.pos.z -= dz * k * ka;
        b.pos.x += dx * k * (1 - ka); b.pos.z += dz * k * (1 - ka);
      }
    }
    if (jogador && !jogador.oculto) {
      const dx = jogador.pos.x - a.pos.x;
      const dz = jogador.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const m = Math.max(0.62, a.raio + 0.32);
      if (d < m && d > 1e-4) {
        const k = (m - d) / d;
        jogador.pos.x += dx * k * 0.7; jogador.pos.z += dz * k * 0.7;
        a.pos.x -= dx * k * 0.3; a.pos.z -= dz * k * 0.3;
      }
    }
  }
}

function veJogador(a, ctx) {
  const { jogador, fase } = ctx;
  if (!jogador || jogador.oculto) return { visto: false, d: Infinity };
  const g = a.g;
  const dx = jogador.pos.x - a.pos.x;
  const dz = jogador.pos.z - a.pos.z;
  const d = Math.hypot(dx, dz);
  const luz = ctx.noite ? 0.42 + 0.58 * Math.min(1, jogador.iluminacao + (jogador.furtivo ? 0 : 0.45)) : 1;
  const alcance = g.alcance * (jogador.furtivo ? 0.62 : 1) * luz;
  if (d > alcance) return { visto: false, d, alcance };
  let diff = Math.atan2(dx, dz) - a.p.ang;
  diff = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)));
  if (diff > g.fov / 2 && d > 0.75) return { visto: false, d, alcance };
  if (!fase.linhaDeVisao(a.pos, jogador.pos, jogador.furtivo)) return { visto: false, d, alcance };
  return { visto: true, d, alcance };
}

function pensarGuarda(a, ctx) {
  const { dt, jogador } = ctx;
  const g = a.g;
  g.tAtk = Math.max(0, g.tAtk - dt);
  if (g.tAtordoado > 0) {
    g.tAtordoado -= dt;
    a.vel.multiplyScalar(Math.exp(-6 * dt));
    a.rota = [];
    definirPose(a.p, 'pe');
    return;
  }
  const ver = veJogador(a, ctx);
  if (g.vigia) {
    // só observa (ex.: Judas olhando para trás): enche a suspeita, nunca persegue
    if (ver.visto) {
      g.suspeita = Math.min(1, g.suspeita + (2.0 * (1 - ver.d / ver.alcance) + 0.6) * dt);
      g.ultimo.copy(jogador.pos);
    } else g.suspeita = Math.max(0, g.suspeita - 0.4 * dt);
    if (g.suspeita >= 1 && g.estado !== 'alerta') alertar(a, ctx);
    return;
  }
  if (ver.visto) {
    g.ultimo.copy(jogador.pos);
    const ganho = (1.7 * (1 - ver.d / ver.alcance) + 0.45) * (g.estado === 'suspeita' ? 1.35 : 1);
    g.suspeita = Math.min(1, g.suspeita + ganho * dt);
    g.tSemVer = 0;
  } else {
    // barulho: correr perto, sem estar furtivo
    const rap = jogador ? Math.hypot(jogador.vel.x, jogador.vel.z) : 0;
    if (jogador && !jogador.oculto && !jogador.furtivo && rap > 2.2 && ver.d < 3.2) {
      g.suspeita = Math.min(1, g.suspeita + 0.55 * dt);
      g.ultimo.copy(jogador.pos);
    } else if (g.estado !== 'alerta') g.suspeita = Math.max(0, g.suspeita - 0.32 * dt);
    g.tSemVer += dt;
  }

  if (g.estado !== 'alerta' && g.suspeita >= 1) alertar(a, ctx);

  if (g.estado === 'alerta') {
    const alvo = ver.visto ? jogador.pos : g.ultimo;
    const d = ver.d;
    if (g.tSemVer > 6) {
      g.estado = 'suspeita';
      g.suspeita = 0.6;
      definirPose(a.p, 'pe');
      return;
    }
    a.velMax = g.velCaca;
    if (g.armando > 0) {
      g.armando -= dt;
      a.rota = [];
      a.olhar = null;
      a.p.angAlvo = Math.atan2(jogador.pos.x - a.pos.x, jogador.pos.z - a.pos.z);
      definirPose(a.p, 'armar');
      if (g.armando <= 0) {
        definirPose(a.p, 'golpe');
        g.tGolpe = 0.28;
        if (d < 1.8 && ctx.aoAcertar) ctx.aoAcertar(g.dano, a);
        g.tAtk = 1.15;
      }
      return;
    }
    if (g.tGolpe > 0) { g.tGolpe -= dt; a.rota = []; return; }
    definirPose(a.p, 'guarda');
    if (d < 1.35 && g.tAtk <= 0 && ver.visto) {
      g.armando = 0.55;
      a.rota = [];
      return;
    }
    a.p.angAlvo = null;
    a.rota = d > 1.1 ? [alvo.clone()] : [];
    return;
  }

  if (g.suspeita > 0.3) {
    if (g.estado !== 'suspeita') { g.estado = 'suspeita'; g.pausa = 0.9; }
    a.velMax = 0.9;
    a.p.angAlvo = Math.atan2(g.ultimo.x - a.pos.x, g.ultimo.z - a.pos.z);
    if (g.pausa > 0) { g.pausa -= dt; a.rota = []; } else a.rota = [g.ultimo.clone()];
    definirPose(a.p, 'pe');
    return;
  }
  // patrulha
  if (g.estado !== 'patrulha') { g.estado = 'patrulha'; a.rota = []; }
  a.velMax = 1.15;
  definirPose(a.p, 'pe');
  if (g.patrulha.length <= 1) {
    // sentinela parado: varre o olhar
    const p0 = g.patrulha[0];
    if (Math.hypot(p0.x - a.pos.x, p0.z - a.pos.z) > 0.4) a.rota = [p0.clone()];
    a.p.angAlvo = g.olharBase + Math.sin(ctx.t * 0.5 + a.pos.x) * 0.9;
    return;
  }
  if (!a.rota.length) {
    if (g.pausa > 0) {
      g.pausa -= dt;
      a.p.angAlvo = a.p.ang + Math.sin(ctx.t * 1.3) * 0.02;
      return;
    }
    a.p.angAlvo = null;
    g.iPat = (g.iPat + 1) % g.patrulha.length;
    a.rota = [g.patrulha[g.iPat].clone()];
    g.pausa = 1.3;
  }
}

export function alertar(a, ctx) {
  const g = a.g;
  if (g.estado === 'alerta' || g.estado === 'caido') return;
  g.estado = 'alerta';
  g.suspeita = 1;
  g.tSemVer = 0;
  if (ctx.jogador) g.ultimo.copy(ctx.jogador.pos);
  if (ctx.aoAlerta) ctx.aoAlerta(a);
  // propaga para guardas próximos
  for (const b of ctx.atores || []) {
    if (b === a || !b.g || !b.g.ativo || b.g.estado === 'caido' || b.g.estado === 'alerta') continue;
    if (Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) < 10) {
      b.g.suspeita = 1;
      b.g.ultimo.copy(g.ultimo);
      b.g.estado = 'alerta';
      b.g.tSemVer = 0;
    }
  }
}
