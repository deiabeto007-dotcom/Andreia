/**
 * A ÚLTIMA MISSÃO — SALVE JESUS
 * Motor: renderizador, jogador, combate não-letal, câmera de jogo e de cena,
 * ambientes de luz por hora do dia, salvamento por etapa e telas.
 * A base técnica (luz teatral, grade, colisão, câmera de palco, entrada, som) vem de Vigília.
 */
import * as THREE from 'three';
import { PALETA, DERIVADAS, cor, misturar } from './paleta.js';
import { HISTORIA, epilogo } from './historia.js';
import { construirFase, ESPEC, criarHalo } from './mundo.js';
import { criarPessoa, animarPessoa, definirPose } from './pessoas.js';
import { ELENCO, criarAtor, descartarAtor, atualizarAtores, podeDerrubar, derrubar, acertar, alertar } from './atores.js';
import { Entrada } from './entrada.js';
import { Som } from './som.js';
import { criarRoteiro, estadoInicial } from './roteiro.js';
import { carregarTudo, definirBase, estadoCarga } from './modelos.js';
import * as MODELOS from './modelos.js';
import { vidaDoCapitulo } from './vida.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const PROMO = params.has('promo');
const VITRINE = params.has('vitrine');
const reduzMov = matchMedia('(prefers-reduced-motion: reduce)').matches;
const toque = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
if (toque) document.body.classList.add('toque');
for (const [k, v] of Object.entries(PALETA)) document.documentElement.style.setProperty(`--${k}`, v);

// ---------------------------------------------------------------- persistência
function ler(chave, padrao) {
  try { return { ...padrao, ...JSON.parse(localStorage.getItem(chave) || '{}') }; } catch { return { ...padrao }; }
}
function gravar(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem armazenamento: segue */ }
}
const clonar = (o) => JSON.parse(JSON.stringify(o));
const config = ler('umissao.config', { som: true, brilho: 1, qualidade: toque ? 'media' : 'alta', controles: toque, controlesManual: false, camera: '3d' });
const progresso = ler('umissao.progresso', { cap: null, etapa: 0, estado: null, max: 0, inicios: {} });
const BRILHOS = [0.85, 1.0, 1.2, 1.45];
const QUALIDADES = {
  baixa: { nome: 'baixa', pr: 1, sombras: false, mapa: 512, luzes: 3 },
  media: { nome: 'média', pr: 1.5, sombras: true, mapa: 1024, luzes: 4 },
  alta: { nome: 'alta', pr: 2, sombras: true, mapa: 2048, luzes: 5 },
};
let Q = QUALIDADES[config.qualidade] || QUALIDADES.alta;

// ---------------------------------------------------------------- regras de jogo (valores na bíblia de arte)
const R = { vel: 3.4, velFurtivo: 1.8, acel: 16, desacel: 20, raio: 0.32, esquiva: 8.5, tEsquiva: 0.22, invul: 0.35, cdEsquiva: 0.75, cdGolpe: 0.45, alcanceGolpe: 1.8, regen: 10 };

// ---------------------------------------------------------------- renderizador
const canvas = $('#cena');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.pr > 1, powerPreference: 'high-performance', preserveDrawingBuffer: PROMO || VITRINE });
} catch (e) {
  $('#carregando .carregando-txt').textContent = 'Este aparelho não tem suporte a WebGL.';
  throw e;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = BRILHOS[config.brilho] ?? 1;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const cena = new THREE.Scene();
cena.background = DERIVADAS.nevoa.clone();
cena.fog = new THREE.FogExp2(DERIVADAS.nevoa.clone(), 0.03);
const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 420);
const tresD = () => config.camera === '3d' && jogo.modo !== 'promo' && jogo.modo !== 'vitrine';

// céu em degradê (horizonte = névoa, zênite por hora do dia) + disco de sol/lua: profundidade para a câmera 3D
const ceu = new THREE.Mesh(new THREE.SphereGeometry(330, 32, 16), new THREE.ShaderMaterial({
  uniforms: { uHoriz: { value: new THREE.Color() }, uZen: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 uHoriz; uniform vec3 uZen; varying vec3 vD; void main(){ float k = smoothstep(-0.02, 0.55, vD.y); vec3 c = mix(uHoriz, uZen, k); c = mix(c, uHoriz * 0.7, smoothstep(0.0, -0.25, vD.y)); gl_FragColor = vec4(c, 1.0); }',
  side: THREE.BackSide, depthWrite: false, fog: false,
}));
ceu.renderOrder = -10;
ceu.frustumCulled = false;
const astro = criarHalo('osso', 46, 0.3);
astro.renderOrder = -9;
astro.material.depthTest = false;

const hemi = new THREE.HemisphereLight(DERIVADAS.ceuHemi, cor('tinta'), 1.1);
const sol = new THREE.DirectionalLight(DERIVADAS.luzLua, 1.0);
sol.castShadow = true;
Object.assign(sol.shadow.camera, { left: -18, right: 18, top: 22, bottom: -22, near: 1, far: 80 });
sol.shadow.bias = -0.0006;
sol.shadow.normalBias = 0.04;
cena.add(hemi, sol, sol.target, ceu, astro);
const spot = new THREE.SpotLight(cor('osso'), 26, 16, 0.3, 0.85, 1.4);
cena.add(spot, spot.target);
const luzLanterna = new THREE.PointLight(cor('brasa'), 8, 10, 1.4);
cena.add(luzLanterna);

function aplicarQualidade() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr));
  renderer.shadowMap.enabled = Q.sombras;
  sol.shadow.mapSize.set(Q.mapa, Q.mapa);
  if (sol.shadow.map) { sol.shadow.map.dispose(); sol.shadow.map = null; }
  cena.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
  $('#btn-qualidade').textContent = `Gráficos: ${Q.nome}`;
}

// ---------------------------------------------------------------- ambientes (hora do dia)
const AMB = {
  dia: { zen: misturar('azinhavre', 'osso', 0.5), fundo: DERIVADAS.ceuDia, ceu: misturar('osso', 'azinhavre', 0.25), chao: DERIVADAS.terra, hemi: 1.75, sol: misturar('osso', 'brasa', 0.12), solI: 3.0, nevoa: 0.3, lant: 0.3, spot: 10, noite: 0 },
  tarde: { zen: misturar('ardosia', 'azinhavre', 0.45), fundo: misturar('pedra', 'brasa', 0.22), ceu: misturar('osso', 'brasa', 0.2), chao: DERIVADAS.terra, hemi: 1.5, sol: misturar('brasa', 'osso', 0.5), solI: 2.6, nevoa: 0.38, lant: 0.55, spot: 16, noite: 0 },
  noite: { zen: misturar('tinta', 'ardosia', 0.2), fundo: DERIVADAS.nevoa, ceu: DERIVADAS.ceuHemi, chao: cor('tinta'), hemi: 1.1, sol: DERIVADAS.luzLua, solI: 1.0, nevoa: 0.52, lant: 1, spot: 26, noite: 1 },
  trevas: { zen: cor('tinta'), fundo: misturar('tinta', 'ardosia', 0.25), ceu: misturar('ardosia', 'sangue', 0.18), chao: cor('tinta'), hemi: 0.6, sol: DERIVADAS.luzLua, solI: 0.3, nevoa: 0.75, lant: 1, spot: 18, noite: 1 },
  aurora: { zen: misturar('ardosia', 'azinhavre', 0.25), fundo: misturar('ardosia', 'azinhavre', 0.3), ceu: misturar('ardosia', 'azinhavre', 0.45), chao: cor('tinta'), hemi: 1.0, sol: misturar('azinhavre', 'osso', 0.5), solI: 0.8, nevoa: 0.5, lant: 1, spot: 22, noite: 1 },
  alvorada: { zen: misturar('azinhavre', 'osso', 0.42), fundo: misturar('poeira', 'brasa', 0.3), ceu: misturar('osso', 'brasa', 0.25), chao: DERIVADAS.terra, hemi: 1.3, sol: misturar('osso', 'brasa', 0.3), solI: 2.4, nevoa: 0.34, lant: 0.6, spot: 14, noite: 0 },
};
const amb = { atual: null, de: null, para: null, t: 0, dur: 0 };
function copiaAmb(a) { return { ...a, zen: a.zen.clone(), fundo: a.fundo.clone(), ceu: a.ceu.clone(), chao: a.chao.clone(), sol: a.sol.clone() }; }
function misturaAmb(a, b, k) {
  const r = copiaAmb(a);
  for (const c of ['zen', 'fundo', 'ceu', 'chao', 'sol']) r[c].lerp(b[c], k);
  for (const n of ['hemi', 'solI', 'nevoa', 'lant', 'spot', 'noite']) r[n] = a[n] + (b[n] - a[n]) * k;
  return r;
}
function ambiente(nome, dur = 0) {
  const alvo = AMB[nome] || AMB.noite;
  if (!amb.atual || dur <= 0) { amb.atual = copiaAmb(alvo); amb.para = null; aplicarAmb(); return; }
  amb.de = copiaAmb(amb.atual);
  amb.para = alvo;
  amb.t = 0;
  amb.dur = dur;
}
function aplicarAmb() {
  const a = amb.atual;
  cena.background.copy(a.fundo);
  cena.fog.color.copy(a.fundo);
  hemi.color.copy(a.ceu);
  hemi.groundColor.copy(a.chao);
  hemi.intensity = a.hemi;
  sol.color.copy(a.sol);
  sol.intensity = a.solI;
  ceu.material.uniforms.uHoriz.value.copy(a.fundo);
  ceu.material.uniforms.uZen.value.copy(a.zen);
  astro.material.opacity = a.noite > 0.5 ? 0.32 : 0.22;
}

// ---------------------------------------------------------------- jogador
const entrada = new Entrada(canvas, $('#joy'));
function aplicarControles() {
  document.body.classList.toggle('controles-tela', !!config.controles);
  entrada.controlesNaTela = !!config.controles;
  const b = document.querySelector('#btn-controles');
  if (b) b.textContent = `Controles na tela: ${config.controles ? 'ligados' : 'desligados'}`;
}
aplicarControles();
// celular que não se anunciou como toque: o primeiro toque liga os controles
addEventListener('touchstart', () => {
  if (!config.controles && !config.controlesManual) { config.controles = true; aplicarControles(); }
}, { once: true, passive: true });
const vibrar = (ms) => { try { navigator.vibrate?.(ms); } catch { /* sem vibração */ } };
const som = new Som();
som.ligado = config.som;

// ---------------------------------------------------------------- modelos 3D (GLB) com progresso real
{
  const barra = $('#carregando .barra');
  const txt = $('#carregando .carregando-txt');
  barra?.classList.add('progresso');
  if (window.__ASSETS_BASE) definirBase(window.__ASSETS_BASE);
  await carregarTudo((f, b, t) => {
    if (barra) barra.style.setProperty('--p', f.toFixed(3));
    if (txt) txt.textContent = t > 0 ? `Preparando Jerusalém… ${Math.round(f * 100)}% (${(b / 1048576).toFixed(1)} de ${(t / 1048576).toFixed(1)} MB)` : `Preparando Jerusalém… ${Math.round(f * 100)}%`;
  });
  if (estadoCarga.falhas.length) console.warn('[modelos] não carregados:', estadoCarga.falhas.join(', '));
  if (txt) txt.textContent = estadoCarga.falhas.length > 20 ? 'Modelos 3D indisponíveis — usando figuras simples.' : 'Erguendo a cidade…';
}

const jogador = {
  p: criarPessoa(ELENCO.viajante.spec), vel: new THREE.Vector3(), acel: new THREE.Vector3(),
  vida: 100, furtivo: false, tEsq: 0, dirEsq: new THREE.Vector3(), cdEsq: 0, invul: 0, cdGolpe: 0, tGolpe: 0,
  tSemDano: 99, iluminacao: 0, oculto: false, lanternaForca: 1, olhar: null,
};
jogador.pos = jogador.p.raiz.position;
cena.add(jogador.p.raiz);

// ---------------------------------------------------------------- estado geral e câmera
const jogo = { modo: 'carregando', fase: null, cap: 0, sessao: 0, legendaPulada: false, foco: 'jogador', t: 0 };
const cam = {
  modo: 'jogo', dist: 18, pitch: THREE.MathUtils.degToRad(50), largVis: 10,
  atual: { alvo: new THREE.Vector3(), dist: 18, pitch: THREE.MathUtils.degToRad(50), yaw: 0 },
  yaw: 0, tManual: 0,
  cena: null, tween: null, seguir: null, tremor: 0, tTremor: 0, fala: null,
};

const ui = {
  hud: $('#hud'), medidor: $('#medidor'), barra: $('#medidor i'), vida: $('.hud-vida'),
  objTexto: $('#objetivo .obj-texto'), objCont: $('#objetivo .obj-cont'), veu: $('#veu'), ameaca: $('#ameaca'),
  titulo: $('#titulo'), pausa: $('#pausa'), fim: $('#fim'), conto: $('#conto'), diario: $('#diario'), falha: $('#falha'),
  controles: $('#controles'), rotAcao: $('#btn-acao .ctl-rot'), rotTecla: $('#rotulo-acao'), legenda: $('#legenda'),
  pular: $('#btn-pular'), toasts: $('#toasts'), anuncio: $('#anuncio'), furtivo: $('#btn-furtivo'),
  seta: $('#seta'), setaIco: $('#seta svg'), setaTxt: $('#seta span'),
};

// ---------------------------------------------------------------- motor exposto ao roteiro
const motor = {
  cena, camera, jogador, som, entrada, reduzMov, atores: new Map(),
  get fase() { return jogo.fase; },
  toast(texto, tipo = 'azinhavre') {
    const el = document.createElement('div');
    el.className = `toast ${tipo}`;
    el.textContent = texto;
    ui.toasts.appendChild(el);
    setTimeout(() => el.remove(), 4100);
  },
  mostrarObjetivo(texto, cont) { ui.objTexto.textContent = texto || ''; ui.objCont.textContent = cont || ''; },
  focarFala(id) { const a = motor.atores.get(id); cam.fala = a && a.visivel ? a : null; },
  aoAbrirDialogo() { ui.controles.hidden = true; entrada.soltarTudo(); },
  aoFecharDialogo() { cam.fala = null; },
  entrarCena() {
    document.body.classList.add('cinema');
    ui.hud.hidden = true;
    ui.controles.hidden = true;
    ui.pular.hidden = false;
    entrada.soltarTudo();
    jogador.vel.set(0, 0, 0);
    cam.modo = 'cena';
    cam.tween = null;
    cam.seguir = null;
    cam.cena = { alvo: cam.atual.alvo.clone().setY(0), dist: cam.atual.dist, pitch: cam.atual.pitch, yaw: cam.atual.yaw };
  },
  sairCena() {
    document.body.classList.remove('cinema');
    ui.pular.hidden = true;
    motor.legenda('', '');
    if (jogo.modo === 'jogo') ui.hud.hidden = false;
    cam.modo = 'jogo';
    cam.seguir = null;
    cam.yaw = cam.atual.yaw;
    cam.tManual = 1.2;
    motor.focoSpot('jogador');
    for (const a of motor.atores.values()) a.olhar = null;
    jogador.olhar = null;
    jogador.rota = null;
  },
  cameraCena(o, pulando) {
    if (!cam.cena) cam.cena = { alvo: cam.atual.alvo.clone().setY(0), dist: cam.atual.dist, pitch: cam.atual.pitch, yaw: cam.atual.yaw };
    const alvo = resolverAlvo(o.alvo);
    const para = { alvo, dist: o.dist ?? cam.cena.dist, pitch: o.pitch != null ? THREE.MathUtils.degToRad(o.pitch) : cam.cena.pitch, yaw: o.yaw != null ? THREE.MathUtils.degToRad(o.yaw) : 0 };
    cam.seguir = o.seguir || null;
    if (pulando || !o.dur) { cam.cena = para; cam.tween = null; return Promise.resolve(); }
    cam.tween = { de: { alvo: cam.cena.alvo.clone(), dist: cam.cena.dist, pitch: cam.cena.pitch, yaw: cam.cena.yaw ?? 0 }, para, t: 0, dur: o.dur };
    return J.esperar(o.dur);
  },
  legenda(texto, ref) {
    ui.legenda.querySelector('.leg-texto').textContent = texto || '';
    ui.legenda.querySelector('.leg-ref').textContent = ref || '';
    ui.legenda.classList.toggle('visivel', !!texto);
    jogo.legendaPulada = false;
  },
  legendaPulada() { const v = jogo.legendaPulada; jogo.legendaPulada = false; return v; },
  conto: (c) => mostrarConto(c),
  posicionarJogador(p, ang) {
    jogador.pos.set(p.x, 0, p.z);
    jogador.vel.set(0, 0, 0);
    jogador.rota = null;
    if (ang != null) jogador.p.ang = ang;
  },
  moverJogador(pontos) { jogador.rota = pontos.map((p) => p.clone()); },
  ctxAtores: () => ctxAtores(0),
  aplicarRegras() {},
  ambiente,
  tremor(forca, dur) { if (!reduzMov) { cam.tremor = forca; cam.tTremor = dur; } },
  focoSpot(alvo) { jogo.foco = alvo; },
  montarCapitulo: (i) => montarCapitulo(i),
  salvar(cap, etapa, estado) {
    if (jogo.modo === 'promo' || jogo.modo === 'vitrine') return;
    progresso.cap = cap; progresso.etapa = etapa; progresso.estado = estado;
    progresso.max = Math.max(progresso.max || 0, cap);
    gravar('umissao.progresso', progresso);
  },
  mostrarFalha(msg) {
    som.apagar();
    ui.falha.querySelector('.falha-msg').textContent = msg;
    ui.falha.hidden = false;
    entrada.soltarTudo();
    return new Promise((r) => setTimeout(() => { ui.falha.hidden = true; r(); }, 2300));
  },
  anunciar(nome, texto, atraso = 0) {
    setTimeout(() => {
      ui.anuncio.querySelector('b').textContent = nome ? `${nome}:` : '';
      ui.anuncio.querySelector('span').textContent = texto;
      ui.anuncio.classList.add('visivel');
      clearTimeout(ui.anuncio._t);
      ui.anuncio._t = setTimeout(() => ui.anuncio.classList.remove('visivel'), 3000);
    }, atraso * 1000);
  },
  derrubar(a, contar = true) {
    derrubar(a);
    if (contar) J.estado.stats.derrubados++;
  },
};
const J = criarRoteiro(motor);

function resolverAlvo(alvo) {
  if (!alvo) return cam.cena?.alvo?.clone() || jogador.pos.clone();
  if (alvo === 'jogador') return jogador.pos.clone().setY(0);
  if (typeof alvo === 'string') return (motor.atores.get(alvo)?.pos || jogador.pos).clone().setY(0);
  if (Array.isArray(alvo)) return jogo.fase.pos(alvo[0], alvo[1]);
  return alvo.clone();
}

// ---------------------------------------------------------------- montagem dos capítulos
function limparMundo() {
  if (jogo.fase) { cena.remove(jogo.fase.grupo); jogo.fase.descartar(); jogo.fase = null; }
  for (const a of motor.atores.values()) descartarAtor(a);
  motor.atores.clear();
}

function montarCapitulo(idx, def = HISTORIA[idx]) {
  limparMundo();
  const f = construirFase(def, { maxLuzes: Q.luzes, detalhe: { baixa: 0, media: 1, alta: 2 }[config.qualidade] ?? 1 });
  cena.add(f.grupo);
  jogo.fase = f;
  jogo.cap = idx;
  som.musica(def === HISTORIA[idx] ? idx : 'titulo');
  for (const [id, d] of Object.entries(def.atores || {})) motor.atores.set(id, criarAtor(id, d, f, cena));
  // vida ambiente (animais, pastor, crianças): só nos capítulos da história e com os modelos carregados
  if (def === HISTORIA[idx] && estadoCarga.pronto && Q.nome !== 'baixa') {
    for (const [id, d] of Object.entries(vidaDoCapitulo(idx, def, f))) motor.atores.set(id, criarAtor(id, d, f, cena));
  }
  motor.posicionarJogador(f.inicio, Math.PI);
  jogador.vida = 100;
  jogador.tSemDano = 99;
  jogador.lanternaForca = 1;
  jogador.olhar = null;
  jogador.tGolpe = 0;
  definirFurtivo(false);
  definirPose(jogador.p, 'pe');
  ambiente(def.ambiente || 'noite', 0);
  cam.modo = 'jogo';
  cam.fala = null;
  cam.yaw = 0;
  cam.tManual = 0;
  jogo.foco = 'jogador';
  enquadrarJogo(true);
}

// ---------------------------------------------------------------- câmera
const _alvo = new THREE.Vector3();
function enquadrar(imediato = false, dt = 0) {
  const asp = innerWidth / Math.max(1, innerHeight);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // retrato: 8,6 m de largura visível no plano do jogador; paisagem: 13 m de altura
  if (asp < 0.9) { cam.largVis = 8.6; cam.dist = cam.largVis / (2 * tanV * asp); } else { cam.dist = 13 / (2 * tanV); cam.largVis = 13 * asp; }
  const f = jogo.fase;
  if (!f) return;
  let dist = cam.dist;
  let pitch = cam.pitch;
  const fala = J.emDialogo && cam.fala;
  if (fala) {
    _alvo.copy(jogador.pos).add(cam.fala.pos).multiplyScalar(0.5);
    _alvo.y = 0;
    dist *= 0.62;
    pitch -= 0.12;
  } else {
    _alvo.set(jogador.pos.x + jogador.vel.x * 0.35, 0, jogador.pos.z + jogador.vel.z * 0.35);
    const meiaLarg = ((f.W - 2) * 2) / 2;
    const folgaX = Math.max(0, meiaLarg - cam.largVis / 2 + 1.2);
    _alvo.x = THREE.MathUtils.clamp(_alvo.x, -folgaX, folgaX);
    const meioV = THREE.MathUtils.degToRad(camera.fov / 2);
    const h = Math.sin(pitch) * dist;
    const c = Math.cos(pitch) * dist;
    const baixo = c - h / Math.tan(pitch + meioV);
    const cima = c - h / Math.tan(pitch - meioV);
    const zMax = f.cz(f.H - 1) + 1.2 - baixo;
    const zMin = Math.min(zMax, f.cz(0) - 4 - cima);
    _alvo.z = THREE.MathUtils.clamp(_alvo.z, zMin, zMax);
  }
  const a = cam.atual;
  if (imediato) { a.alvo.copy(_alvo); a.dist = dist; a.pitch = pitch; } else {
    a.alvo.lerp(_alvo, 1 - Math.exp(-dt * (fala ? 2.5 : 3.2)));
    a.dist += (dist - a.dist) * (1 - Math.exp(-dt * 2.5));
    a.pitch += (pitch - a.pitch) * (1 - Math.exp(-dt * 2.5));
  }
}

// ---- câmera 3D em terceira pessoa: atrás do viajante, gira com o dedo, desvia de paredes
const difAng = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const PITCH_3D = THREE.MathUtils.degToRad(17);
function distLivre(alvo, yaw, pitch, dist) {
  const f = jogo.fase;
  const dx = Math.sin(yaw) * Math.cos(pitch);
  const dy = Math.sin(pitch);
  const dz = Math.cos(yaw) * Math.cos(pitch);
  // a câmera não atravessa as muralhas altas (norte, leste, oeste)
  const minX = f.cx(1) - 0.6;
  const maxX = f.cx(f.W - 2) + 0.6;
  const minZ = f.cz(1) - 0.6;
  for (let s = 0.6; s <= dist; s += 0.25) {
    const x = alvo.x + dx * s;
    const z = alvo.z + dz * s;
    if (x < minX || x > maxX || z < minZ) return Math.max(1.3, s - 0.3); // ao sul, a boca de cena é baixa: a câmera pode recuar
    if (alvo.y + dy * s < f.alturaEm(x, z) + 0.35) return Math.max(1.3, s - 0.45);
  }
  return dist;
}
function seguir3D(imediato = false, dt = 0) {
  if (!jogo.fase) return;
  const retrato = innerWidth / Math.max(1, innerHeight) < 0.9;
  let dist = retrato ? 8.4 : 6.8;
  let pitch = PITCH_3D;
  _alvo.set(jogador.pos.x, 1.3, jogador.pos.z);
  const giro = livre() || J.emDialogo ? entrada.lerGiro(dt) : (entrada.lerGiro(dt), 0);
  if (giro) { cam.yaw += giro; cam.tManual = 2.2; } else cam.tManual = Math.max(0, cam.tManual - dt);
  // acompanha de leve a direção em que o viajante anda (sem girar quando ele vem em direção à câmera)
  const v = Math.hypot(jogador.vel.x, jogador.vel.z);
  if (cam.tManual <= 0 && v > 1 && !J.emDialogo) {
    const d = difAng(Math.atan2(jogador.vel.x, jogador.vel.z) + Math.PI, cam.yaw);
    if (Math.abs(d) < 2.2) cam.yaw += d * (1 - Math.exp(-dt * 0.9)) * Math.min(1, v / 3);
  }
  let yaw = cam.yaw;
  if (J.emDialogo && cam.fala) {
    // conversa: plano lateral dos dois personagens
    const dx = cam.fala.pos.x - jogador.pos.x;
    const dz = cam.fala.pos.z - jogador.pos.z;
    _alvo.set((jogador.pos.x + cam.fala.pos.x) / 2, 1.4, (jogador.pos.z + cam.fala.pos.z) / 2);
    const y1 = Math.atan2(-dz, dx);
    const y2 = y1 + Math.PI;
    yaw = Math.abs(difAng(y1, cam.yaw)) < Math.abs(difAng(y2, cam.yaw)) ? y1 : y2;
    dist = (Math.hypot(dx, dz) * 1.4 + 2.6) * (retrato ? 1.45 : 1);
    pitch = THREE.MathUtils.degToRad(8);
  }
  // obstáculo atrás: primeiro sobe a câmera (grua), só depois aproxima
  if (!J.emDialogo) {
    const base = dist;
    for (const extra of [0, 0.17, 0.35, 0.55]) {
      const p = pitch + extra;
      const d = distLivre(_alvo, yaw, p, base);
      if (d >= base - 0.01 || extra === 0.55) { pitch = p; dist = d; break; }
    }
  } else dist = distLivre(_alvo, yaw, pitch, dist);
  const a = cam.atual;
  if (imediato) { a.alvo.copy(_alvo); a.dist = dist; a.pitch = pitch; a.yaw = yaw; return; }
  a.alvo.lerp(_alvo, 1 - Math.exp(-dt * 9));
  a.dist += (dist - a.dist) * (1 - Math.exp(-dt * (dist < a.dist ? 16 : 2.5)));
  a.pitch += (pitch - a.pitch) * (1 - Math.exp(-dt * 3));
  a.yaw += difAng(yaw, a.yaw) * (1 - Math.exp(-dt * (J.emDialogo ? 3 : 12)));
}
function enquadrarJogo(imediato = false, dt = 0) {
  if (tresD()) seguir3D(imediato, dt);
  else { cam.atual.yaw = 0; cam.yaw = 0; enquadrar(imediato, dt); }
}

/** Joystick relativo à câmera: "para cima" é sempre para onde a câmera olha. */
function lerMovimento() {
  const i = entrada.ler();
  if (!tresD()) return i;
  const y = cam.atual.yaw;
  const c = Math.cos(y);
  const s = Math.sin(y);
  return { x: i.x * c + i.z * s, z: -i.x * s + i.z * c };
}

const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function cameraCenaQuadro(dt) {
  if (!cam.cena) cam.cena = { alvo: cam.atual.alvo.clone().setY(0), dist: cam.atual.dist, pitch: cam.atual.pitch, yaw: cam.atual.yaw };
  if (cam.seguir) {
    const p = resolverAlvo(cam.seguir);
    if (cam.tween) cam.tween.para.alvo.copy(p); else cam.cena.alvo.lerp(p, 1 - Math.exp(-dt * 3));
  }
  if (cam.tween) {
    const tw = cam.tween;
    tw.t += dt;
    const k = easeIO(Math.min(1, tw.t / tw.dur));
    cam.cena = {
      alvo: tw.de.alvo.clone().lerp(tw.para.alvo, k),
      dist: tw.de.dist + (tw.para.dist - tw.de.dist) * k,
      pitch: tw.de.pitch + (tw.para.pitch - tw.de.pitch) * k,
      yaw: tw.de.yaw + difAng(tw.para.yaw, tw.de.yaw) * k,
    };
    if (tw.t >= tw.dur) { cam.cena = { alvo: tw.para.alvo.clone(), dist: tw.para.dist, pitch: tw.para.pitch, yaw: tw.para.yaw }; cam.tween = null; }
  }
  cam.atual.alvo.copy(cam.cena.alvo);
  if (tresD()) cam.atual.alvo.y = 0.9;
  cam.atual.yaw = cam.cena.yaw ?? 0;
  // as cenas são compostas para paisagem; em retrato a câmera recua para manter quem está em cena dentro do quadro
  const asp = innerWidth / Math.max(1, innerHeight);
  const fovK = Math.tan(THREE.MathUtils.degToRad(20)) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  cam.atual.dist = cam.cena.dist * fovK * THREE.MathUtils.clamp(Math.pow(1.25 / asp, 0.7), 1, 2.2);
  cam.atual.pitch = cam.cena.pitch;
}

function posicionarCamera(dt) {
  const a = cam.atual;
  let tx = 0;
  let tz = 0;
  if (cam.tTremor > 0) {
    cam.tTremor -= dt;
    const f = cam.tremor * Math.min(1, cam.tTremor);
    tx = (Math.random() - 0.5) * f;
    tz = (Math.random() - 0.5) * f;
  }
  const ch = Math.cos(a.pitch) * a.dist;
  camera.position.set(a.alvo.x + Math.sin(a.yaw) * ch + tx, a.alvo.y + Math.sin(a.pitch) * a.dist, a.alvo.z + Math.cos(a.yaw) * ch + tz);
  camera.lookAt(a.alvo.x + tx, a.alvo.y, a.alvo.z + tz);
  ceu.position.copy(camera.position);
  astro.position.copy(camera.position).addScaledVector(ESPEC.dirLua, 300);
  sol.target.position.copy(a.alvo);
  sol.position.copy(a.alvo).addScaledVector(ESPEC.dirLua, 30);
  if (jogo.modo === 'vitrine') sol.position.copy(a.alvo).add(new THREE.Vector3(-8, 24, 22)); // folha de elenco: luz frontal
  cena.fog.density = tresD() ? (amb.atual?.nevoa ?? 0.52) * 0.05 : (amb.atual?.nevoa ?? 0.52) / a.dist;
}

function redimensionar() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = tresD() ? (camera.aspect < 0.9 ? 64 : 52) : 40;
  camera.updateProjectionMatrix();
  enquadrar(true);
  if (jogo.modo === 'jogo') enquadrarJogo(true);
}
addEventListener('resize', redimensionar);

// ---------------------------------------------------------------- jogador: movimento, furtivo, esquiva, ação
function definirFurtivo(v) {
  jogador.furtivo = v;
  ui.furtivo.setAttribute('aria-pressed', String(v));
  if (jogador.tGolpe <= 0) definirPose(jogador.p, v ? 'agachado' : 'pe');
}

function livre() {
  return jogo.modo === 'jogo' && !J.emCena && !J.emDialogo && ui.falha.hidden;
}

function esquivar() {
  if (!livre() || jogador.cdEsq > 0) return;
  const inp = lerMovimento();
  const m = Math.hypot(inp.x, inp.z);
  if (m > 0.1) jogador.dirEsq.set(inp.x / m, 0, inp.z / m);
  else jogador.dirEsq.set(-Math.sin(jogador.p.ang), 0, -Math.cos(jogador.p.ang));
  jogador.tEsq = R.tEsquiva;
  jogador.invul = R.invul;
  jogador.cdEsq = R.cdEsquiva;
  som.esquiva();
}

function guardasProximos(r) {
  const lista = [];
  for (const a of motor.atores.values()) {
    if (!a.g || !a.g.ativo || a.g.estado === 'caido' || !a.visivel || a.g.vigia) continue;
    const d = Math.hypot(a.pos.x - jogador.pos.x, a.pos.z - jogador.pos.z);
    if (d < r) lista.push({ a, d });
  }
  return lista.sort((x, y) => x.d - y.d);
}

function alvoDerrubada() {
  for (const { a } of guardasProximos(1.6)) if (podeDerrubar(a, jogador.pos)) return a;
  return null;
}

function acao() {
  if (jogo.modo !== 'jogo' || !ui.falha.hidden) return;
  if (J.emDialogo) { J.avancarDialogo(); return; }
  if (J.emCena) { jogo.legendaPulada = true; return; }
  if (J.acionar()) return;
  const d = alvoDerrubada();
  if (d) {
    jogador.p.angAlvo = Math.atan2(d.pos.x - jogador.pos.x, d.pos.z - jogador.pos.z);
    definirPose(jogador.p, 'golpe');
    jogador.tGolpe = 0.3;
    motor.derrubar(d);
    som.derrubar();
    motor.toast('Guarda derrubado em silêncio', 'brasa');
    return;
  }
  if (jogador.cdGolpe > 0) return;
  jogador.cdGolpe = R.cdGolpe;
  jogador.tGolpe = 0.28;
  definirPose(jogador.p, 'golpe');
  som.golpeAr();
  const ctx = ctxAtores(0);
  const fx = Math.sin(jogador.p.ang);
  const fz = Math.cos(jogador.p.ang);
  const perto = guardasProximos(R.alcanceGolpe);
  let alvos = perto.filter(({ a, d }) => d < 1.1 || ((a.pos.x - jogador.pos.x) * fx + (a.pos.z - jogador.pos.z) * fz) / d > 0.35);
  if (!alvos.length && perto.length && perto[0].d < 1.5) alvos = [perto[0]];
  for (const { a } of alvos.slice(0, 2)) {
    jogador.p.angAlvo = Math.atan2(a.pos.x - jogador.pos.x, a.pos.z - jogador.pos.z);
    if (a.g.estado !== 'alerta') alertar(a, ctx);
    const caiu = acertar(a, jogador.pos);
    som.golpe();
    vibrar(25);
    if (caiu) { J.estado.stats.derrubados++; som.derrubar(); }
  }
}

function passoJogador(dt) {
  const f = jogo.fase;
  const pode = livre();
  jogador.oculto = J.emCena || J.emDialogo || !ui.falha.hidden;
  const inp = pode ? lerMovimento() : { x: 0, z: 0 };
  jogador.cdEsq = Math.max(0, jogador.cdEsq - dt);
  jogador.invul = Math.max(0, jogador.invul - dt);
  jogador.cdGolpe = Math.max(0, jogador.cdGolpe - dt);
  const vAntX = jogador.vel.x;
  const vAntZ = jogador.vel.z;
  if (jogador.tEsq > 0) {
    jogador.tEsq -= dt;
    jogador.vel.copy(jogador.dirEsq).multiplyScalar(R.esquiva);
  } else {
    const vmax = jogador.furtivo ? R.velFurtivo : R.vel;
    const ax = inp.x * vmax - jogador.vel.x;
    const az = inp.z * vmax - jogador.vel.z;
    const l = Math.hypot(ax, az);
    const a = (Math.hypot(inp.x, inp.z) > 0.05 ? R.acel : R.desacel) * dt;
    if (l <= a) jogador.vel.set(inp.x * vmax, 0, inp.z * vmax);
    else { jogador.vel.x += (ax / l) * a; jogador.vel.z += (az / l) * a; }
  }
  if (J.emCena) jogador.vel.set(0, 0, 0);
  if (jogador.rota?.length) {
    const p = jogador.rota[0];
    const dx = p.x - jogador.pos.x;
    const dz = p.z - jogador.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2) jogador.rota.shift(); else jogador.vel.set((dx / d) * 1.4, 0, (dz / d) * 1.4);
  }
  const antX = jogador.pos.x;
  const antZ = jogador.pos.z;
  jogador.pos.x += jogador.vel.x * dt;
  jogador.pos.z += jogador.vel.z * dt;
  if (f.resolver(jogador.pos, R.raio) && dt > 0 && jogador.tEsq <= 0) {
    jogador.vel.x = (jogador.pos.x - antX) / dt;
    jogador.vel.z = (jogador.pos.z - antZ) / dt;
  }
  if (dt > 0) {
    jogador.acel.x += ((jogador.vel.x - vAntX) / dt - jogador.acel.x) * Math.min(1, dt * 12);
    jogador.acel.z += ((jogador.vel.z - vAntZ) / dt - jogador.acel.z) * Math.min(1, dt * 12);
  }
  jogador.iluminacao = f.luzEm(jogador.pos);
  jogador.tSemDano += dt;
  if (jogador.tSemDano > 4 && jogador.vida < 100) jogador.vida = Math.min(100, jogador.vida + R.regen * dt);
  if (jogador.tGolpe > 0) {
    jogador.tGolpe -= dt;
    if (jogador.tGolpe <= 0) { definirPose(jogador.p, jogador.furtivo ? 'agachado' : 'pe'); jogador.p.angAlvo = null; }
  }
}

function aoAcertarJogador(dano) {
  if (jogador.invul > 0 || J.emCena || !ui.falha.hidden) return;
  jogador.vida -= dano;
  jogador.tSemDano = 0;
  jogador.invul = 0.25;
  som.dano();
  vibrar(60);
  motor.tremor(0.25, 0.25);
  ui.ameaca.style.opacity = '0.9';
  setTimeout(() => { ui.ameaca.style.opacity = '0'; }, 260);
  if (jogador.vida <= 0) { jogador.vida = 0; J.falhar('Os soldados dominaram você.'); }
}

function aoAlerta() {
  J.estado.stats.vistos++;
  som.alerta();
  if (J.regra.falhaAoSerVisto) J.falhar(J.regra.falhaAoSerVisto);
}

function ctxAtores(dt) {
  return {
    fase: jogo.fase, jogador, dt, t: jogo.t, reduzMov, noite: (amb.atual?.noite ?? 1) > 0.5, camera,
    mostrarCones: !!J.regra.cones && !J.emCena, aoAlerta, aoAcertar: aoAcertarJogador, foco: cam.atual.alvo,
    atores: [...motor.atores.values()], porId: (id) => motor.atores.get(id),
    pausarIA: J.emCena || J.emDialogo || jogo.modo !== 'jogo' || !ui.falha.hidden,
  };
}

// ---------------------------------------------------------------- HUD
let _vidaAria = -1;
function atualizarHUD() {
  ui.barra.style.transform = `scaleX(${(jogador.vida / 100).toFixed(3)})`;
  const baixa = jogador.vida < 30;
  ui.medidor.classList.toggle('baixa', baixa);
  ui.vida.classList.toggle('baixa', baixa);
  const v = Math.round(jogador.vida / 10) * 10;
  if (v !== _vidaAria) { ui.medidor.setAttribute('aria-valuenow', v); _vidaAria = v; }
  let rot = '';
  if (livre()) {
    rot = J.rotuloAcao() || '';
    if (!rot && alvoDerrubada()) rot = 'Derrubar';
    if (!rot && guardasProximos(3).some(({ a }) => a.g.estado === 'alerta')) rot = 'Golpear';
  }
  if (ui.rotAcao.textContent !== rot) ui.rotAcao.textContent = rot;
  bAcao.classList.toggle('pronto', !!rot);
  const tecla = rot ? `E · ${rot}` : '';
  if (ui.rotTecla.textContent !== tecla) ui.rotTecla.textContent = tecla;
  ui.rotTecla.classList.toggle('visivel', !!rot);
  const mostrarCtl = jogo.modo === 'jogo' && !J.emCena && !J.emDialogo && ui.falha.hidden;
  if (ui.controles.hidden === mostrarCtl) { ui.controles.hidden = !mostrarCtl; entrada.repouso(mostrarCtl); }
}

// seta na borda da tela quando o objetivo está fora do quadro
const _seta = new THREE.Vector3();
function atualizarSeta() {
  const alvo = livre() ? J._alvoMarcador() : null;
  if (!alvo) { ui.seta.hidden = true; return; }
  const W = innerWidth;
  const H = innerHeight;
  _seta.set(alvo.x, 1, alvo.z).project(camera);
  let sx = ((_seta.x + 1) / 2) * W;
  let sy = ((1 - _seta.y) / 2) * H;
  const atras = _seta.z > 1;
  const mE = 44;
  const mT = 150;
  const mB = config.controles ? 250 : 90;
  if (!atras && sx > mE && sx < W - mE && sy > mT && sy < H - mB) { ui.seta.hidden = true; return; }
  const cx = W / 2;
  const cy = (mT + H - mB) / 2;
  let dx = sx - cx;
  let dy = sy - cy;
  if (atras) { dx = -dx; dy = -dy; }
  const k = Math.min(Math.abs((W / 2 - mE) / (dx || 1e-6)), Math.abs(((H - mB - mT) / 2) / (dy || 1e-6)));
  sx = cx + dx * k;
  sy = cy + dy * k;
  ui.seta.hidden = false;
  ui.seta.style.left = `${sx.toFixed(0)}px`;
  ui.seta.style.top = `${sy.toFixed(0)}px`;
  ui.setaIco.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
  const d = Math.round(Math.hypot(alvo.x - jogador.pos.x, alvo.z - jogador.pos.z));
  const txt = `${d} m`;
  if (ui.setaTxt.textContent !== txt) ui.setaTxt.textContent = txt;
}

// ---------------------------------------------------------------- telas
function mostrarTela(nome) {
  for (const t of ['titulo', 'pausa', 'fim', 'conto', 'diario']) ui[t].hidden = t !== nome;
  ui.hud.hidden = !(nome === 'jogo' && !J.emCena);
  if (nome !== 'jogo') ui.controles.hidden = true;
  entrada.ativo = nome === 'jogo';
  if (nome !== 'jogo') entrada.soltarTudo();
  const foco = { titulo: '#btn-continuar-jogo:not([hidden]), #btn-novo', pausa: '#btn-continuar', fim: '#btn-denovo', conto: '#btn-conto', diario: '#btn-fechar-diario' }[nome];
  if (foco && !toque) requestAnimationFrame(() => document.querySelector(foco)?.focus({ preventScroll: true }));
}

function mostrarConto(c) {
  return new Promise((resolve) => {
    jogo.modo = 'conto';
    $('.conto-num').textContent = c.numero;
    $('.conto-titulo').textContent = c.titulo;
    $('.conto-ref').textContent = c.ref;
    $('.conto-texto').textContent = c.texto;
    mostrarTela('conto');
    ui.veu.classList.remove('ativo');
    const b = $('#btn-conto');
    const fim = () => { b.removeEventListener('click', fim); jogo._fecharConto = null; jogo.modo = 'jogo'; mostrarTela('jogo'); resolve(); };
    b.addEventListener('click', fim);
    jogo._fecharConto = fim;
  });
}

async function jogarDesde(idx, etapa = 0, estado = null, { pularConto = false } = {}) {
  const sessao = ++jogo.sessao;
  J.cancelar();
  J.estado = estado ? clonar(estado) : estadoInicial();
  som.iniciar();
  som.alternar(config.som);
  for (let i = idx; i < HISTORIA.length; i++) {
    if (sessao !== jogo.sessao) return;
    ui.veu.classList.add('ativo');
    await new Promise((r) => setTimeout(r, 350));
    if (sessao !== jogo.sessao) return;
    montarCapitulo(i);
    if (etapa === 0) {
      progresso.inicios[i] = clonar(J.estado);
      progresso.max = Math.max(progresso.max || 0, i);
      gravar('umissao.progresso', progresso);
    }
    if (etapa === 0 && !pularConto) await mostrarConto(HISTORIA[i].conto);
    if (sessao !== jogo.sessao) return;
    jogo.modo = 'jogo';
    mostrarTela('jogo');
    ui.veu.classList.remove('ativo');
    const r = await J.rodarCapitulo(HISTORIA, i, etapa);
    if (r !== 'concluido' || sessao !== jogo.sessao) return;
    etapa = 0;
    pularConto = false;
  }
  terminar();
}

function terminar() {
  jogo.modo = 'fim';
  som.vitoria();
  const e = J.estado;
  $('#fim-linhas').innerHTML = epilogo(e).map(([quem, txt]) => `<p><b>${quem}</b>${txt}</p>`).join('');
  const min = Math.floor(e.stats.tempo / 60);
  $('#fim-stats').textContent = `Tempo de jogo: ${min} min · Guardas derrubados: ${e.stats.derrubados} · Vezes em que foi visto: ${e.stats.vistos} · Recomeços: ${e.stats.quedas}`;
  progresso.cap = null;
  gravar('umissao.progresso', progresso);
  ui.veu.classList.remove('ativo');
  mostrarTela('fim');
}

function prepararTitulo() {
  J.cancelar();
  jogo.sessao++;
  montarCapitulo(0);
  som.musica('titulo');
  ambiente('tarde', 0);
  jogo.modo = 'titulo';
  const tem = progresso.cap != null && progresso.estado;
  const bc = $('#btn-continuar-jogo');
  bc.hidden = !tem;
  if (tem) bc.textContent = `Continuar · Capítulo ${HISTORIA[progresso.cap].conto.numero}`;
  $('#btn-novo').classList.toggle('btn-principal', !tem);
  $('#btn-capitulos').hidden = !(progresso.max > 0);
  $('#lista-capitulos').hidden = true;
  ui.veu.classList.remove('ativo');
  mostrarTela('titulo');
}

let tituloT = 0;
function cameraTitulo(dt) {
  tituloT += dt;
  const f = jogo.fase;
  const deriva = reduzMov ? 0 : Math.sin(tituloT * 0.1) * 2;
  cam.atual.alvo.set(deriva, 0, f.cz(Math.floor(f.H * 0.45)));
  cam.atual.dist = tresD() ? 24 : cam.dist * 1.05;
  cam.atual.pitch = tresD() ? THREE.MathUtils.degToRad(24) : cam.pitch - 0.1;
  cam.atual.yaw = tresD() && !reduzMov ? Math.sin(tituloT * 0.05) * 0.9 : 0;
}

function abrirDiario() {
  if (jogo.modo !== 'jogo' && jogo.modo !== 'pausado') return;
  const e = J.estado;
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const conf = (n, k) => {
    const v = e.confianca[k] || 0;
    return `<div class="barra-conf"><span>${n}</span><i><b style="width:${Math.max(4, Math.min(100, ((v + 1) / 5) * 100))}%"></b></i></div>`;
  };
  const cap = HISTORIA[jogo.cap]?.conto;
  $('#diario-corpo').innerHTML = `
    <div><h3>Capítulo ${cap?.numero ?? ''} · ${esc(cap?.titulo ?? '')}</h3><p>${esc(J.objetivoTexto || 'Explore.')}</p></div>
    <div><h3>Pistas</h3>${e.pistas.length ? `<ul>${e.pistas.map((p) => `<li>${esc(p.texto)}</li>`).join('')}</ul>` : '<p>Nenhuma ainda.</p>'}</div>
    <div><h3>Confiança</h3>${conf('Pedro', 'pedro')}${conf('João', 'joao')}${conf('Maria Madalena', 'madalena')}</div>
    <div><h3>Escolhas</h3>${e.escolhas.length ? `<ul>${e.escolhas.map((x) => `<li>${esc(x.texto)}</li>`).join('')}</ul>` : '<p>Nenhuma ainda.</p>'}</div>`;
  if (jogo.modo === 'jogo') { modoAntesPausa = 'jogo'; jogo.modo = 'pausado'; som.suspender(); jogo.retomarPara = 'jogo'; }
  mostrarTela('diario');
}

// ---------------------------------------------------------------- arte promocional e vitrine
function prepararPromo() {
  montarCapitulo(4);
  J.posicionar('jesus', [9, 3, 0, 0.7], Math.PI); J.pose('jesus', 'orar');
  J.posicionar('pedro', [6, 7], 0.6); J.pose('pedro', 'deitado');
  J.posicionar('joao', [12, 7], -0.6); J.pose('joao', 'deitado');
  J.posicionar('tiago', [11, 8], 0); J.pose('tiago', 'deitado');
  for (const id of ['b1', 'b2', 'b3']) J.mostrar(id, false);
  for (const [id, c, ang] of [['c1', [13, 8], -2.4], ['c3', [14, 9], -2.5], ['c2', [4, 8], 2.4], ['c4', [3, 9], 2.5], ['judas', [11, 7], -2.3]]) { J.mostrar(id); J.posicionar(id, c, ang); }
  J.pose('c1', 'guarda'); J.pose('c2', 'guarda');
  motor.posicionarJogador(jogo.fase.pos(9, 6), 0);
  jogo.foco = 'jesus';
  renderer.toneMappingExposure = 1.3;
  jogo.modo = 'promo';
  mostrarTela(null);
  $('#promo').hidden = false;
}
function prepararVitrine() {
  const ids = ['jesus', 'pedro', 'joao', 'judas', 'madalena', 'maria', 'pilatos', 'caifas', 'romano', 'guardaTemplo', 'simao'];
  const def = {
    ambiente: 'dia', piso: 'calcario', corParede: 'calcario',
    mapa: ['###############', '#.............#', '#.............#', '#......P......#', '#.............#', '#.............#', '###############'],
    atores: Object.fromEntries(ids.map((id, i) => [`v_${id}`, { elenco: id, cel: [i + 2, 2], ang: 0 }])),
  };
  if (params.has('animais')) {
    const bichos = ['jumento', 'cavalo', 'boi', 'ovelha', 'cabra', 'galo', 'ovelha', 'cabra'];
    bichos.forEach((e, i) => { def.atores[`a_${i}`] = e === 'jumento' ? { tipo: 'jumento', cel: [2 + i * 1.4, 4], ang: Math.PI / 2 } : { tipo: 'animal', especie: e, cel: [2 + i * 1.4, 4], ang: Math.PI / 2 }; });
    def.atores.v_centuriao = { elenco: 'centuriao', cel: [13, 2], ang: 0 };
  }
  montarCapitulo(0, def);
  motor.posicionarJogador(jogo.fase.pos(1, 2), 0);
  jogo.modo = 'vitrine';
  mostrarTela(null);
}

// ---------------------------------------------------------------- botões e teclas
$('#btn-novo').addEventListener('click', () => { progresso.inicios = {}; progresso.max = 0; jogarDesde(0, 0, null); });
$('#btn-continuar-jogo').addEventListener('click', () => jogarDesde(progresso.cap, progresso.etapa, progresso.estado, { pularConto: progresso.etapa > 0 }));
$('#btn-capitulos').addEventListener('click', () => {
  const l = $('#lista-capitulos');
  l.innerHTML = HISTORIA.slice(0, (progresso.max || 0) + 1).map((c, i) => `<button class="btn" data-cap="${i}">${c.conto.numero} · ${c.conto.titulo}<small>${c.conto.ref}</small></button>`).join('');
  l.hidden = !l.hidden;
});
$('#lista-capitulos').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cap]');
  if (!b) return;
  const i = +b.dataset.cap;
  jogarDesde(i, 0, progresso.inicios?.[i] || null);
});
$('#btn-como').addEventListener('click', (e) => {
  const como = $('#como');
  como.hidden = !como.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!como.hidden));
});

let modoAntesPausa = 'jogo';
function pausar() {
  if (jogo.modo !== 'jogo') return;
  modoAntesPausa = jogo.modo;
  jogo.modo = 'pausado';
  som.suspender();
  mostrarTela('pausa');
}
function continuar() {
  if (jogo.modo !== 'pausado') return;
  jogo.modo = modoAntesPausa;
  som.retomar();
  mostrarTela('jogo');
}
$('#btn-pausa').addEventListener('click', pausar);
$('#btn-diario').addEventListener('click', abrirDiario);
$('#btn-abrir-diario').addEventListener('click', () => { abrirDiario(); jogo.retomarPara = 'pausa'; });
$('#btn-fechar-diario').addEventListener('click', () => {
  if (jogo.retomarPara === 'pausa') { jogo.retomarPara = null; mostrarTela('pausa'); return; }
  jogo.retomarPara = null;
  continuar();
});
$('#btn-continuar').addEventListener('click', continuar);
$('#btn-reiniciar').addEventListener('click', () => { som.retomar(); jogarDesde(progresso.cap ?? jogo.cap, progresso.etapa || 0, progresso.estado, { pularConto: true }); });
$('#btn-sair').addEventListener('click', () => { som.retomar(); prepararTitulo(); });
$('#btn-denovo').addEventListener('click', () => { progresso.inicios = {}; jogarDesde(0, 0, null); });
$('#btn-fim-titulo').addEventListener('click', prepararTitulo);
$('#btn-pular').addEventListener('click', () => J.pular());

function rotuloSom() {
  const b = $('#btn-som');
  b.querySelector('use').setAttribute('href', config.som ? '#i-som' : '#i-mudo');
  b.querySelector('span').textContent = `Som: ${config.som ? 'ligado' : 'desligado'}`;
}
// o navegador só libera o áudio depois de um toque: o coro já começa na tela de título
addEventListener('pointerdown', () => { if (config.som) { som.iniciar(); som.alternar(true); } }, { once: true });
$('#btn-som').addEventListener('click', () => { config.som = !config.som; som.alternar(config.som); gravar('umissao.config', config); rotuloSom(); });
function rotuloBrilho() { $('#brilho-valor').textContent = `Brilho ${config.brilho + 1} / ${BRILHOS.length}`; }
function mudarBrilho(d) {
  config.brilho = THREE.MathUtils.clamp(config.brilho + d, 0, BRILHOS.length - 1);
  renderer.toneMappingExposure = BRILHOS[config.brilho];
  gravar('umissao.config', config);
  rotuloBrilho();
  renderer.render(cena, camera);
}
$('#btn-brilho-menos').addEventListener('click', () => mudarBrilho(-1));
$('#btn-brilho-mais').addEventListener('click', () => mudarBrilho(1));
$('#btn-qualidade').addEventListener('click', () => {
  const ordem = ['baixa', 'media', 'alta'];
  config.qualidade = ordem[(ordem.indexOf(config.qualidade) + 1) % ordem.length];
  Q = QUALIDADES[config.qualidade];
  gravar('umissao.config', config);
  aplicarQualidade();
  redimensionar();
  renderer.render(cena, camera);
});
function rotuloCamera() { $('#btn-camera').textContent = `Câmera: ${config.camera === '3d' ? '3D (atrás do personagem)' : 'mapa (vista de cima)'}`; }
$('#btn-camera').addEventListener('click', () => {
  config.camera = config.camera === '3d' ? 'mapa' : '3d';
  gravar('umissao.config', config);
  rotuloCamera();
  redimensionar();
});
rotuloCamera();
$('#btn-controles').addEventListener('click', () => {
  config.controles = !config.controles;
  config.controlesManual = true;
  gravar('umissao.config', config);
  aplicarControles();
});
rotuloSom();
rotuloBrilho();
aplicarControles();

// controles de toque
const bAcao = $('#btn-acao');
bAcao.addEventListener('pointerdown', (e) => { e.preventDefault(); try { bAcao.setPointerCapture?.(e.pointerId); } catch { /* ok */ } entrada.botaoAcao = true; acao(); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) bAcao.addEventListener(ev, () => { entrada.botaoAcao = false; });
$('#btn-esquiva').addEventListener('pointerdown', (e) => { e.preventDefault(); esquivar(); });
$('#controles').addEventListener('contextmenu', (e) => e.preventDefault());
ui.furtivo.addEventListener('pointerdown', (e) => { e.preventDefault(); if (livre()) definirFurtivo(!jogador.furtivo); });
canvas.addEventListener('pointerdown', () => { if (J.emCena) { jogo.legendaPulada = true; J.avancarDialogo(); } });
$('#faixa-baixo').addEventListener('pointerdown', () => { jogo.legendaPulada = true; });

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const c = e.code;
  if (jogo.modo === 'conto' && (c === 'Enter' || c === 'Space')) { e.preventDefault(); jogo._fecharConto?.(); return; }
  if (c === 'Escape' || c === 'KeyP') {
    if (jogo.modo === 'pausado' && !ui.diario.hidden) { $('#btn-fechar-diario').click(); return; }
    if (jogo.modo === 'pausado') continuar(); else pausar();
    return;
  }
  if (jogo.modo !== 'jogo') return;
  if (c.startsWith('Digit') && J._teclaEscolha) { J._teclaEscolha(+c.slice(5) - 1); return; }
  if (c === 'KeyE' || c === 'Space' || c === 'Enter') { e.preventDefault(); acao(); }
  else if (c === 'ShiftLeft' || c === 'ShiftRight') esquivar();
  else if (c === 'KeyC' || c === 'ControlLeft') { if (livre()) definirFurtivo(!jogador.furtivo); }
  else if (c === 'KeyJ' || c === 'Tab') { e.preventDefault(); abrirDiario(); }
  else if (c === 'KeyX' && J.emCena) J.pular();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });

// ---------------------------------------------------------------- laço
const relogio = new THREE.Clock();
const _tmp = new THREE.Vector3();
function quadro() {
  requestAnimationFrame(quadro);
  const dt = Math.min(relogio.getDelta(), 1 / 20);
  if (jogo.modo === 'pausado' || jogo.modo === 'carregando' || !jogo.fase) return;
  jogo.t += dt;

  if (jogo.modo === 'jogo') {
    if (entrada.pausaGamepad()) pausar();
    const gp = entrada.botoesGamepad();
    if (gp.acao) acao();
    if (gp.esquiva) esquivar();
    if (gp.furtivo && livre()) definirFurtivo(!jogador.furtivo);
    passoJogador(dt);
    J.tick(dt);
    if (!J.emCena) J.estado.stats.tempo += dt;
  }
  atualizarAtores([...motor.atores.values()], ctxAtores(dt));

  // perigo por perto: rumor grave sobe e o coro se recolhe
  if ((jogo.tAmeaca = (jogo.tAmeaca || 0) - dt) <= 0) {
    jogo.tAmeaca = 0.25;
    let nv = 0;
    if (jogo.modo === 'jogo') for (const a of motor.atores.values()) if (a.g?.ativo && a.g.estado !== 'caido') nv = Math.max(nv, a.g.estado === 'alerta' ? 1 : a.g.suspeita || 0);
    som.ameaca(nv);
  }

  if (jogador.olhar) jogador.p.angAlvo = Math.atan2(jogador.olhar.x - jogador.pos.x, jogador.olhar.z - jogador.pos.z);
  else if (jogador.tGolpe <= 0) jogador.p.angAlvo = null;
  animarPessoa(jogador.p, { vel: jogador.vel, acel: jogador.acel, dt, t: jogo.t, reduzMov, camera });

  // lanterna (L1): coberta no modo furtivo; o alcance dela é a sua presença no escuro
  const L = jogador.p.lanterna;
  const kAmb = amb.atual?.lant ?? 1;
  const kLant = jogador.lanternaForca * (jogador.furtivo ? 0.22 : 1);
  const tremor = reduzMov ? 1 : 0.93 + 0.05 * Math.sin(jogo.t * 11.3) + 0.03 * Math.sin(jogo.t * 23.1);
  L.lt.getWorldPosition(_tmp);
  // a fonte fica um palmo à frente do corpo: ilumina o caminho sem estourar a veste
  if (jogador.p.mixer) { _tmp.x += Math.sin(jogador.p.ang) * 0.38; _tmp.z += Math.cos(jogador.p.ang) * 0.38; _tmp.y += 0.1; }
  luzLanterna.position.copy(_tmp);
  luzLanterna.intensity = (0.6 + 11 * kAmb) * kLant * tremor;
  luzLanterna.distance = 3 + 8 * Math.min(1, kLant);
  L.halo.material.opacity = Math.min(0.75, 0.6 * kLant) * tremor;
  L.halo.scale.setScalar(0.5 + 0.7 * Math.min(1.6, kLant));
  L.nucleo.scale.setScalar(Math.max(0.05, Math.min(1.4, kLant)));

  jogo.fase.atualizar(jogo.t, dt, jogador.pos, reduzMov, camera.position);

  if (amb.para) {
    amb.t += dt;
    amb.atual = misturaAmb(amb.de, amb.para, Math.min(1, amb.t / amb.dur));
    if (amb.t >= amb.dur) { amb.atual = copiaAmb(amb.para); amb.para = null; }
    aplicarAmb();
  }

  if (jogo.modo === 'titulo' || jogo.modo === 'conto' || jogo.modo === 'fim') cameraTitulo(dt);
  else if (jogo.modo === 'promo') { cam.atual.yaw = 0; cam.atual.alvo.copy(jogo.fase.pos(9, 6)); cam.atual.dist = 15; cam.atual.pitch = THREE.MathUtils.degToRad(33); }
  else if (jogo.modo === 'vitrine') { cam.atual.yaw = +(params.get('vg') || 0); cam.atual.alvo.set(+(params.get('vx') ?? -0.8), +(params.get('vy') || 1.7), 0.3); cam.atual.dist = +(params.get('vd') || 13.2); cam.atual.pitch = THREE.MathUtils.degToRad(+(params.get('vp') || 9)); }
  else if (cam.modo === 'cena') cameraCenaQuadro(dt);
  else enquadrarJogo(false, dt);
  posicionarCamera(dt);

  // follow spot (L1): no jogador; nas cenas, em quem tem o foco
  const fp = jogo.foco === 'jogador' ? jogador.pos : motor.atores.get(jogo.foco)?.pos || jogador.pos;
  const sy = cam.atual.yaw || 0;
  spot.position.set(fp.x + 1.2 * Math.cos(sy) + 3.5 * Math.sin(sy), 8, fp.z - 1.2 * Math.sin(sy) + 3.5 * Math.cos(sy));
  spot.target.position.set(fp.x, 0.6, fp.z);
  spot.intensity = amb.atual?.spot ?? 26;

  if (jogo.modo === 'jogo') { atualizarHUD(); atualizarSeta(); } else ui.seta.hidden = true;
  renderer.render(cena, camera);
}

// ---------------------------------------------------------------- partida
aplicarQualidade();
redimensionar();
if (PROMO) prepararPromo(); else if (VITRINE) prepararVitrine(); else prepararTitulo();
redimensionar();
renderer.compile(cena, camera);
renderer.render(cena, camera);
requestAnimationFrame(() => {
  const c = $('#carregando');
  c.classList.add('saindo');
  setTimeout(() => c.remove(), 900);
  quadro();
  if (PROMO || VITRINE) setTimeout(() => { window.__promoPronta = true; }, 1500);
});

// gancho de teste/depuração
window.__jogo = {
  jogo, motor, HISTORIA, J: () => J, jogador, cam, MODELOS,
  irPara: (cap, etapa = 0, base = null) => {
    const est = estadoInicial();
    if (base) {
      Object.assign(est.flags, base.flags || {});
      Object.assign(est.confianca, base.confianca || {});
      est.pistas = base.pistas || [];
    }
    return jogarDesde(cap, etapa, est, { pularConto: true });
  },
  medir: () => {
    const proj = (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; };
    const p = jogador.pos;
    let luzes = 0;
    cena.traverse((o) => { if (o.isLight) luzes++; });
    return {
      tela: `${innerWidth}x${innerHeight}`,
      pxPorMetro: +(proj(p.x + 0.5, 0, p.z).x - proj(p.x - 0.5, 0, p.z).x).toFixed(1),
      pessoaPx: +(proj(p.x, 0, p.z).y - proj(p.x, 1.75, p.z).y).toFixed(1),
      triangulos: renderer.info.render.triangles, drawCalls: renderer.info.render.calls, luzes,
      atores: motor.atores.size, pixelRatio: renderer.getPixelRatio(),
    };
  },
};
