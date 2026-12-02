/**
 * VIGÍLIA — laço principal: renderizador, câmera de palco, regras e telas.
 */
import * as THREE from 'three';
import { PALETA, DERIVADAS, cor } from './paleta.js';
import { FASES, validarFases } from './fases.js';
import { construirFase, ESPEC } from './mundo.js';
import { criarAcendedor, animarAcendedor, criarSombra, animarSombra } from './personagens.js';
import { Entrada } from './entrada.js';
import { Som } from './som.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const PROMO = params.has('promo');
const reduzMov = matchMedia('(prefers-reduced-motion: reduce)').matches;
const toque = matchMedia('(pointer: coarse)').matches;

for (const [k, v] of Object.entries(PALETA)) document.documentElement.style.setProperty(`--${k}`, v);
const errosFases = validarFases();
if (errosFases.length) console.warn('[vigília] fases:', errosFases);

// ---------------------------------------------------------------- persistência (opcional)
function ler(chave, padrao) {
  try { return { ...padrao, ...JSON.parse(localStorage.getItem(chave) || '{}') }; } catch { return { ...padrao }; }
}
function gravar(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem armazenamento: segue */ }
}
const config = ler('vigilia.config', { som: true, brilho: 1 });
const progresso = ler('vigilia.progresso', { fase: 0 });
const BRILHOS = [0.85, 1.0, 1.2, 1.45];

// ---------------------------------------------------------------- regras (valores na bíblia de arte)
const R = {
  velMax: 3.6, acel: 16, desacel: 20, raio: 0.35,
  dreno: 1 / 50, recarga: 0.32,
  drenoSombra: 0.42, raioToque: 1.0, percepcao: 8,
  velCaca: [1.4, 1.45, 1.6], velVagar: 0.55, acelSombra: 2.6,
};

// ---------------------------------------------------------------- renderizador
const canvas = $('#cena');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: PROMO });
} catch (e) {
  $('#carregando .carregando-txt').textContent = 'Este aparelho não tem suporte a WebGL.';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, toque ? 1.75 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = BRILHOS[config.brilho] ?? 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const cena = new THREE.Scene();
cena.background = DERIVADAS.nevoa.clone();
cena.fog = new THREE.FogExp2(DERIVADAS.nevoa.clone(), 0.03);
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 140);

// hierarquia de luz — L4 preenchimento (nunca zero: evita preto chapado)
const hemi = new THREE.HemisphereLight(DERIVADAS.ceuHemi, cor('tinta'), 1.1);
cena.add(hemi);
// L3 luz do mundo: lua fria, alta, de fundo-esquerda (contra-luz: recorta silhuetas)
const lua = new THREE.DirectionalLight(DERIVADAS.luzLua, 1.0);
lua.castShadow = true;
lua.shadow.mapSize.set(toque ? 1024 : 2048, toque ? 1024 : 2048);
Object.assign(lua.shadow.camera, { left: -16, right: 16, top: 20, bottom: -20, near: 1, far: 70 });
lua.shadow.bias = -0.0006;
lua.shadow.normalBias = 0.04;
lua.shadow.radius = 3;
cena.add(lua, lua.target);

// ---------------------------------------------------------------- atores
const acendedor = criarAcendedor();
cena.add(acendedor.raiz, acendedor.luz);
// L1 — "follow spot" de palco: luz osso estreita, alta e à frente, sempre sobre o jogador.
// É ela (e não um contorno) que separa a figura do piso.
const spot = new THREE.SpotLight(cor('osso'), 26, 16, 0.3, 0.85, 1.4);
cena.add(spot, spot.target);

const entrada = new Entrada(canvas, $('#joy'));
const som = new Som();
som.ligado = config.som;

const jogo = {
  modo: 'carregando', idx: 0, fase: null, sombras: [],
  pos: acendedor.raiz.position, vel: new THREE.Vector3(), acel: new THREE.Vector3(),
  brasa: 1, apagado: 0, tModo: 0, checkpoint: new THREE.Vector3(), acendendo: null,
  tempo: 0, apagamentos: 0, revelar: 0, dicas: new Set(), introTotal: 3.4,
};

const cam = { alvo: new THREE.Vector3(), dist: 18, pitch: THREE.MathUtils.degToRad(50), largVis: 10, override: null };

// ---------------------------------------------------------------- HUD
const ui = {
  hud: $('#hud'), medidor: $('#medidor'), barra: $('#medidor i'), chama: $('.hud-chama'), pips: $('#pips'),
  cartela: $('#cartela'), dica: $('#dica'), veu: $('#veu'), ameaca: $('#ameaca'),
  titulo: $('#titulo'), pausa: $('#pausa'), fim: $('#fim'),
};

function montarPips() {
  const f = jogo.fase;
  ui.pips.innerHTML = f.lampioes.map(() => '<span class="pip"></span>').join('')
    + '<svg class="ico pip-portao" aria-hidden="true"><use href="#i-portao"/></svg>';
  atualizarPips();
}
function atualizarPips() {
  const f = jogo.fase;
  const pips = ui.pips.querySelectorAll('.pip');
  let n = 0;
  f.lampioes.forEach((l, i) => { pips[i].classList.toggle('aceso', l.aceso); if (l.aceso) n++; });
  ui.pips.querySelector('.pip-portao').classList.toggle('aberto', !!f.saida?.aberta);
  ui.pips.setAttribute('aria-label', `${n} de ${f.lampioes.length} lampiões acesos${f.saida?.aberta ? '. Portão aberto' : ''}`);
}
let _ultimoAria = -1;
function atualizarMedidor() {
  ui.barra.style.transform = `scaleX(${Math.max(0, jogo.brasa).toFixed(3)})`;
  const baixa = jogo.brasa < 0.25;
  ui.medidor.classList.toggle('baixa', baixa);
  ui.chama.classList.toggle('baixa', baixa);
  const v = Math.round(jogo.brasa * 10) * 10;
  if (v !== _ultimoAria) { ui.medidor.setAttribute('aria-valuenow', v); _ultimoAria = v; }
}

let _tDica = null;
function dica(id, texto, ms = 4200) {
  if (id && jogo.dicas.has(id)) return;
  if (id) jogo.dicas.add(id);
  ui.dica.textContent = texto;
  ui.dica.classList.add('visivel');
  clearTimeout(_tDica);
  _tDica = setTimeout(() => ui.dica.classList.remove('visivel'), ms);
}

function mostrarTela(nome) {
  for (const t of ['titulo', 'pausa', 'fim']) ui[t].hidden = t !== nome;
  ui.hud.hidden = !['jogo', 'pausa'].includes(nome);
  entrada.ativo = nome === 'jogo';
  if (nome !== 'jogo') entrada.soltarTudo();
  const foco = { titulo: '#btn-comecar', pausa: '#btn-continuar', fim: '#btn-denovo' }[nome];
  if (foco && !toque) requestAnimationFrame(() => $(foco)?.focus({ preventScroll: true }));
}

// ---------------------------------------------------------------- fases
function carregarFase(i) {
  if (jogo.fase) { cena.remove(jogo.fase.grupo); jogo.fase.descartar(); }
  for (const s of jogo.sombras) {
    cena.remove(s.raiz);
    s.raiz.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
  const f = construirFase(FASES[i]);
  cena.add(f.grupo);
  jogo.fase = f;
  jogo.idx = i;
  jogo.sombras = f.sombrasInicio.map((p, k) => {
    const s = criarSombra(k + i * 3);
    s.pos.copy(p); s.casa.copy(p); s.alvoVagar.copy(p);
    cena.add(s.raiz);
    return s;
  });
  reposicionar(f.inicio, 1);
  jogo.checkpoint.copy(f.inicio);
  jogo.revelar = 0;
  cam.override = null;
  montarPips();
  atualizarMedidor();
  enquadrar(true);
}

function reposicionar(p, brasa) {
  jogo.pos.set(p.x, 0, p.z);
  jogo.vel.set(0, 0, 0);
  jogo.acel.set(0, 0, 0);
  jogo.brasa = brasa;
  jogo.apagado = 0;
  acendedor.angulo = Math.PI; // de frente para o norte (o fundo do palco)
  acendedor.colapso = 0;
}

function iniciarFase(i) {
  carregarFase(i);
  progresso.fase = i;
  gravar('vigilia.progresso', progresso);
  const def = FASES[i];
  $('.cartela-num').textContent = def.numero;
  $('.cartela-nome').textContent = def.nome;
  $('.cartela-instr').textContent = def.instrucao;
  ui.cartela.hidden = false;
  requestAnimationFrame(() => ui.cartela.classList.add('visivel'));
  jogo.modo = 'intro';
  jogo.tModo = 0;
  jogo.introTotal = reduzMov ? 1.6 : 3.4;
  mostrarTela('jogo');
  entrada.ativo = false;
  ui.veu.classList.remove('ativo');
}

function fimIntro() {
  jogo.modo = 'jogando';
  jogo.tModo = 0;
  entrada.ativo = true;
  setTimeout(() => ui.cartela.classList.remove('visivel'), 900);
  setTimeout(() => { if (!ui.cartela.classList.contains('visivel')) ui.cartela.hidden = true; }, 2000);
  if (jogo.idx === 0) dica('mover', toque ? 'Arraste o dedo em qualquer lugar para andar.' : 'Ande com WASD ou as setas.');
}

// ---------------------------------------------------------------- câmera de palco
const _v = new THREE.Vector3();
function enquadrar(imediato = false, dt = 0) {
  const asp = innerWidth / Math.max(1, innerHeight);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // retrato: garante 9,5 m de largura visível no plano do jogador; paisagem: 13 m de altura
  if (asp < 0.9) { cam.largVis = 9.5; cam.dist = cam.largVis / (2 * tanV * asp); } else { cam.dist = 13 / (2 * tanV); cam.largVis = 13 * asp; }
  cena.fog.density = 0.52 / cam.dist; // névoa relativa à distância: mesma leitura em qualquer tela

  const f = jogo.fase;
  if (!f) return;
  const alvo = _v;
  if (cam.override) alvo.copy(cam.override);
  else {
    alvo.set(jogo.pos.x + jogo.vel.x * 0.35, 0, jogo.pos.z + jogo.vel.z * 0.35);
    const meiaLarg = ((f.W - 2) * 2) / 2;
    const folgaX = Math.max(0, meiaLarg - cam.largVis / 2 + 1.2);
    alvo.x = THREE.MathUtils.clamp(alvo.x, -folgaX, folgaX);
    // limites em z calculados pela geometria da câmera: a borda inferior da tela nunca passa
    // da parede de corte (sem faixa morta) e a superior não mostra mais que 4 m além do fundo
    const meioV = THREE.MathUtils.degToRad(camera.fov / 2);
    const h = Math.sin(cam.pitch) * cam.dist;
    const c = Math.cos(cam.pitch) * cam.dist;
    const baixo = c - h / Math.tan(cam.pitch + meioV);
    const cima = c - h / Math.tan(cam.pitch - meioV);
    const sul = f.cz(f.H - 1) + 1.2;
    const norte = f.cz(0) - 4;
    const zMax = sul - baixo;
    const zMin = Math.min(zMax, norte - cima);
    alvo.z = THREE.MathUtils.clamp(alvo.z, zMin, zMax);
  }
  if (imediato) cam.alvo.copy(alvo);
  else cam.alvo.lerp(alvo, 1 - Math.exp(-dt * (cam.override ? 1.6 : 3.2)));
  posicionarCamera(cam.alvo, cam.dist, cam.pitch);
}

function posicionarCamera(alvo, dist, pitch) {
  camera.position.set(alvo.x, alvo.y + Math.sin(pitch) * dist, alvo.z + Math.cos(pitch) * dist);
  camera.lookAt(alvo);
  // a sombra projetada acompanha o enquadramento
  lua.target.position.copy(alvo);
  lua.position.copy(alvo).addScaledVector(ESPEC.dirLua, 30);
}

function redimensionar() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  enquadrar(true);
}
addEventListener('resize', redimensionar);

// ---------------------------------------------------------------- regras
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function fonteDeLuzMaisProxima(p) {
  const f = jogo.fase;
  let melhor = null;
  let dmin = Infinity;
  for (const l of f.lampioes) if (l.aceso) {
    const d = Math.hypot(p.x - l.pos.x, p.z - l.pos.z);
    if (d < dmin) { dmin = d; melhor = l.pos; }
  }
  for (const b of f.fachos) {
    const d = Math.hypot(p.x - b.pos.x, p.z - b.pos.z);
    if (d < dmin) { dmin = d; melhor = b.pos; }
  }
  return melhor;
}

function acender(l) {
  l.aceso = true;
  l.tAceso = 0;
  l.progresso = 1;
  som.acender();
  // ponto de retorno: um passo ao sul do lampião, dentro da luz
  jogo.checkpoint.set(l.pos.x, 0, l.pos.z + 1.4);
  atualizarPips();
  const f = jogo.fase;
  if (f.lampioes.every((x) => x.aceso)) {
    f.abrirSaida();
    setTimeout(() => som.portao(), 500);
    jogo.revelar = reduzMov ? 1.2 : 2.6;
    cam.override = f.saida.pos.clone().add(new THREE.Vector3(0, 0, 2.5));
    entrada.soltarTudo();
    dica('portao', 'O portão se abriu.', 3500);
    atualizarPips();
  } else if (jogo.idx === 0 && f.lampioes.filter((x) => x.aceso).length === 1) {
    dica('acendeu', 'Lampiões acesos são refúgios: a chama se recupera na luz deles.');
  }
}

function apagar() {
  jogo.modo = 'apagado';
  jogo.tModo = 0;
  jogo.apagamentos++;
  entrada.soltarTudo();
  som.apagar();
}

function concluirFase() {
  jogo.modo = 'saindo';
  jogo.tModo = 0;
  entrada.ativo = false;
  entrada.soltarTudo();
  ui.veu.classList.add('ativo');
}

function passo(dt, t) {
  const f = jogo.fase;
  const jogando = jogo.modo === 'jogando' && jogo.revelar <= 0;
  let inp = jogando ? entrada.ler() : { x: 0, z: 0 };
  if (jogo.modo === 'saindo') inp = { x: (f.saida.pos.x - jogo.pos.x) * 0.5, z: -0.7 };

  // movimento com aceleração e frenagem (peso legível)
  const vAntX = jogo.vel.x;
  const vAntZ = jogo.vel.z;
  const alvoX = inp.x * R.velMax;
  const alvoZ = inp.z * R.velMax;
  const dx = alvoX - jogo.vel.x;
  const dz = alvoZ - jogo.vel.z;
  const l = Math.hypot(dx, dz);
  const a = (Math.hypot(inp.x, inp.z) > 0.05 ? R.acel : R.desacel) * dt;
  if (l <= a) jogo.vel.set(alvoX, 0, alvoZ);
  else { jogo.vel.x += (dx / l) * a; jogo.vel.z += (dz / l) * a; }
  const antX = jogo.pos.x;
  const antZ = jogo.pos.z;
  jogo.pos.x += jogo.vel.x * dt;
  jogo.pos.z += jogo.vel.z * dt;
  if (f.resolver(jogo.pos, R.raio) && dt > 0) {
    jogo.vel.x = (jogo.pos.x - antX) / dt;
    jogo.vel.z = (jogo.pos.z - antZ) / dt;
  }
  if (dt > 0) {
    jogo.acel.x += ((jogo.vel.x - vAntX) / dt - jogo.acel.x) * Math.min(1, dt * 12);
    jogo.acel.z += ((jogo.vel.z - vAntZ) / dt - jogo.acel.z) * Math.min(1, dt * 12);
  }

  if (jogo.modo === 'jogando') {
    jogo.tempo += dt;
    // a chama: drena no escuro, recarrega na luz
    const luz = f.luzEm(jogo.pos);
    if (luz > 0.05) jogo.brasa = Math.min(1, jogo.brasa + R.recarga * luz * dt);
    else jogo.brasa -= R.dreno * dt;
    if (jogo.brasa < 0.35 && luz < 0.05) dica('fraca', 'Sua chama enfraquece no escuro. Volte para a luz.');

    // acender: ficar perto até o anel fechar
    let alvoL = null;
    let dmin = ESPEC.raioAcender;
    for (const lp of f.lampioes) {
      if (lp.aceso) continue;
      const d = Math.hypot(jogo.pos.x - lp.pos.x, jogo.pos.z - lp.pos.z);
      if (d < dmin) { dmin = d; alvoL = lp; }
    }
    for (const lp of f.lampioes) if (!lp.aceso && lp !== alvoL) lp.progresso = Math.max(0, lp.progresso - dt * 1.5);
    if (alvoL) {
      alvoL.progresso += dt / ESPEC.tempoAcender;
      if (jogo.idx === 0) dica('acender', 'Fique perto do lampião até o anel se fechar.');
      if (alvoL.progresso >= 1) acender(alvoL);
    }
    jogo.acendendo = alvoL && !alvoL.aceso ? alvoL.pos : null;

    // sombras
    let ameaca = 0;
    let contato = false;
    const jogNaLuz = luz > 0.3;
    const vCaca = R.velCaca[Math.min(jogo.idx, R.velCaca.length - 1)];
    for (const s of jogo.sombras) {
      const dJ = Math.hypot(s.pos.x - jogo.pos.x, s.pos.z - jogo.pos.z);
      const sLuz = f.luzEm(s.pos);
      let desejoX = 0;
      let desejoZ = 0;
      let vmax = R.velVagar;
      s.estado = 'vagar';
      if (sLuz > 0) {
        // dentro da luz: recua para fora, depressa
        const fonte = fonteDeLuzMaisProxima(s.pos);
        if (fonte) {
          const ex = s.pos.x - fonte.x;
          const ez = s.pos.z - fonte.z;
          const d = Math.hypot(ex, ez) || 1;
          desejoX = ex / d; desejoZ = ez / d; vmax = 2.6;
        }
        s.recuo = 1.2;
        s.estado = 'recuar';
      } else if (s.recuo > 0) {
        s.recuo -= dt;
      } else if (dJ < R.percepcao && !jogNaLuz) {
        desejoX = (jogo.pos.x - s.pos.x) / (dJ || 1);
        desejoZ = (jogo.pos.z - s.pos.z) / (dJ || 1);
        vmax = vCaca;
        s.estado = 'cacar';
        if (jogo.idx >= 1) dica('sombra', 'Uma sombra. Ela não entra na luz.');
      } else {
        s.tVagar -= dt;
        if (s.tVagar <= 0 || Math.hypot(s.alvoVagar.x - s.pos.x, s.alvoVagar.z - s.pos.z) < 0.4) {
          const ang = Math.random() * Math.PI * 2;
          const r = 1 + Math.random() * 3;
          s.alvoVagar.set(s.casa.x + Math.cos(ang) * r, 0, s.casa.z + Math.sin(ang) * r);
          s.tVagar = 3 + Math.random() * 3;
        }
        const ex = s.alvoVagar.x - s.pos.x;
        const ez = s.alvoVagar.z - s.pos.z;
        const d = Math.hypot(ex, ez) || 1;
        desejoX = ex / d; desejoZ = ez / d;
      }
      // direção desejada -> velocidade, com inércia pesada
      const vx = desejoX * vmax - s.vel.x;
      const vz = desejoZ * vmax - s.vel.z;
      const lv = Math.hypot(vx, vz);
      const as = (s.estado === 'recuar' ? 8 : R.acelSombra) * dt;
      if (lv <= as) s.vel.set(desejoX * vmax, 0, desejoZ * vmax);
      else { s.vel.x += (vx / lv) * as; s.vel.z += (vz / lv) * as; }
      const nx = s.pos.x + s.vel.x * dt;
      const nz = s.pos.z + s.vel.z * dt;
      // a luz é uma parede para as sombras
      if (sLuz > 0 || f.luzEm({ x: nx, z: nz }) <= 0) { s.pos.x = nx; s.pos.z = nz; } else { s.vel.multiplyScalar(0.2); }
      f.resolver(s.pos, 0.45, { flutua: true });

      if (s.estado === 'cacar') ameaca = Math.max(ameaca, 1 - dJ / R.percepcao);
      if (dJ < R.raioToque && !jogNaLuz && s.estado !== 'recuar') {
        contato = true;
        jogo.brasa -= R.drenoSombra * dt;
      }
    }
    som.ameaca(ameaca);
    ui.ameaca.style.opacity = contato ? (0.75 + 0.25 * Math.sin(t * 9)).toFixed(2) : (ameaca * 0.25).toFixed(2);

    if (jogo.brasa <= 0) { jogo.brasa = 0; apagar(); }
    else if (f.dentroDaSaida(jogo.pos)) concluirFase();
  } else {
    jogo.acendendo = null;
    som.ameaca(0);
    ui.ameaca.style.opacity = '0';
  }

  if (jogo.revelar > 0) {
    jogo.revelar -= dt;
    if (jogo.revelar <= 0) cam.override = null;
  }

  // estados de transição
  jogo.tModo += dt;
  if (jogo.modo === 'apagado') {
    jogo.apagado = Math.min(1, jogo.tModo / 0.8);
    if (jogo.tModo > 1.1) ui.veu.classList.add('ativo');
    if (jogo.tModo > 2.2) {
      reposicionar(jogo.checkpoint, 0.75);
      for (const s of jogo.sombras) { s.pos.copy(s.casa); s.vel.set(0, 0, 0); s.recuo = 0; }
      enquadrar(true);
      ui.veu.classList.remove('ativo');
      jogo.modo = 'jogando';
      jogo.tModo = 0;
      entrada.ativo = true;
      dica(null, 'A chama voltou no último lampião aceso.', 3000);
    }
  } else if (jogo.modo === 'saindo' && jogo.tModo > 1.3) {
    if (jogo.idx + 1 < FASES.length) iniciarFase(jogo.idx + 1);
    else terminar();
  } else if (jogo.modo === 'intro') {
    if (jogo.tModo >= jogo.introTotal) fimIntro();
  }
  atualizarMedidor();
}

function terminar() {
  jogo.modo = 'fim';
  som.vitoria();
  progresso.fase = 0;
  gravar('vigilia.progresso', progresso);
  const min = Math.floor(jogo.tempo / 60);
  const seg = Math.round(jogo.tempo % 60);
  const ap = jogo.apagamentos;
  $('#fim-stats').textContent = `Tempo: ${min} min ${String(seg).padStart(2, '0')} s · A chama se apagou ${ap === 0 ? 'nenhuma vez' : ap === 1 ? '1 vez' : `${ap} vezes`}.`;
  ui.veu.classList.remove('ativo');
  mostrarTela('fim');
}

// ---------------------------------------------------------------- intro de câmera (plano de estabelecimento)
function cameraIntro(dt) {
  const f = jogo.fase;
  const k = ease(Math.min(1, jogo.tModo / (jogo.introTotal * 0.85)));
  enquadrar(true);
  const de = f.saida.pos.clone().add(new THREE.Vector3(0, 0, 3));
  const alvo = de.lerp(cam.alvo, k);
  posicionarCamera(alvo, cam.dist * (1.25 - 0.25 * k), cam.pitch + (1 - k) * 0.12);
}

// ---------------------------------------------------------------- tela de título
let tituloT = 0;
function prepararTitulo() {
  carregarFase(0);
  // composição de abertura: dois lampiões já acesos, o acendedor de costas para nós
  const f = jogo.fase;
  for (const l of [f.lampioes[1], f.lampioes[2]]) { l.aceso = true; l.tAceso = 9; }
  jogo.pos.set(f.lampioes[1].pos.x + 1.5, 0, f.lampioes[1].pos.z + 1.8);
  jogo.brasa = 1;
  jogo.modo = 'titulo';
  const tem = progresso.fase > 0 && progresso.fase < FASES.length;
  $('#btn-comecar').textContent = tem ? `Continuar · Fase ${FASES[progresso.fase].numero}` : 'Começar';
  $('#btn-recomecar').hidden = !tem;
  mostrarTela('titulo');
}

function cameraTitulo(dt) {
  tituloT += dt;
  const f = jogo.fase;
  enquadrar(true);
  const deriva = reduzMov ? 0 : Math.sin(tituloT * 0.12) * 1.6;
  const alvo = new THREE.Vector3(deriva, 0, f.limites.minZ + (f.limites.maxZ - f.limites.minZ) * 0.55);
  posicionarCamera(alvo, cam.dist * 1.05, cam.pitch - 0.08);
}

// ---------------------------------------------------------------- arte promocional
function prepararPromo() {
  carregarFase(2);
  const f = jogo.fase;
  // lampiões em ordem de leitura: 0 (5,2) 1 (11,2) 2 (2,8) 3 (14,8) 4 (8,12)
  for (const i of [1, 4]) { f.lampioes[i].aceso = true; f.lampioes[i].tAceso = 9; }
  f.lampioes[2].progresso = 0.62;
  const alvoL = f.lampioes[2].pos;
  jogo.pos.set(alvoL.x + 1.1, 0, alvoL.z + 0.9);
  jogo.acendendo = alvoL;
  acendedor.angulo = Math.atan2(alvoL.x - jogo.pos.x, alvoL.z - jogo.pos.z);
  jogo.brasa = 0.8;
  const posS = [[alvoL.x + 4.6, alvoL.z - 2.2], [alvoL.x + 1.5, alvoL.z - 4.6], [alvoL.x + 6.5, alvoL.z + 2.6]];
  jogo.sombras.forEach((s, i) => {
    const p = posS[i] || [s.casa.x, s.casa.z];
    s.pos.set(p[0], 0, p[1]);
    s.vel.set(jogo.pos.x - p[0], 0, jogo.pos.z - p[1]).normalize().multiplyScalar(0.5);
    s.raiz.rotation.y = Math.atan2(s.vel.x, s.vel.z);
  });
  jogo.modo = 'promo';
  mostrarTela(null);
  ui.hud.hidden = true;
  $('#promo').hidden = false;
}

function cameraPromo() {
  const alvo = jogo.pos.clone().add(new THREE.Vector3(1.2, 0.4, -1.6));
  posicionarCamera(alvo, 15.5, THREE.MathUtils.degToRad(42));
  cena.fog.density = 0.52 / 15.5;
}

// ---------------------------------------------------------------- vitrine (folha de materiais e silhuetas)
const VITRINE = params.has('vitrine');
function prepararVitrine() {
  const def = { numero: '', nome: 'Vitrine', instrucao: '', mapa: ['#########', '#.......#', '#..L.L.|#', '#......=#', '#...P...#', '#########'] };
  FASES.push(def);
  carregarFase(FASES.length - 1);
  FASES.pop();
  const f = jogo.fase;
  f.lampioes[0].aceso = true;
  f.lampioes[0].tAceso = 9;
  jogo.pos.set(-4.4, 0, 0.6);
  acendedor.angulo = 0.5;
  const s = criarSombra(7);
  s.pos.set(4.1, 0, 1.0);
  s.raiz.rotation.y = -0.6;
  cena.add(s.raiz);
  jogo.sombras.push(s);
  jogo.modo = 'vitrine';
  mostrarTela(null);
  ui.hud.hidden = true;
}
function cameraVitrine() {
  posicionarCamera(new THREE.Vector3(0.2, 0.8, 1.6), 12, THREE.MathUtils.degToRad(30));
  cena.fog.density = 0.012;
}

// ---------------------------------------------------------------- botões
function comecar(i) {
  som.iniciar();
  som.alternar(config.som);
  jogo.tempo = 0;
  jogo.apagamentos = 0;
  ui.veu.classList.add('ativo');
  setTimeout(() => iniciarFase(i), 450);
}
$('#btn-comecar').addEventListener('click', () => comecar(progresso.fase > 0 && progresso.fase < FASES.length ? progresso.fase : 0));
$('#btn-recomecar').addEventListener('click', () => comecar(0));
$('#btn-como').addEventListener('click', (e) => {
  const como = $('#como');
  como.hidden = !como.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!como.hidden));
});

let modoAntesPausa = 'jogando';
function pausar() {
  if (!['jogando', 'intro'].includes(jogo.modo)) return;
  modoAntesPausa = jogo.modo;
  jogo.modo = 'pausado';
  som.suspender();
  mostrarTela('pausa');
  ui.hud.hidden = false;
}
function continuar() {
  if (jogo.modo !== 'pausado') return;
  jogo.modo = modoAntesPausa;
  som.retomar();
  mostrarTela('jogo');
  if (jogo.modo === 'intro') entrada.ativo = false;
}
$('#btn-pausa').addEventListener('click', pausar);
$('#btn-continuar').addEventListener('click', continuar);
$('#btn-reiniciar').addEventListener('click', () => { som.retomar(); iniciarFase(jogo.idx); });
$('#btn-sair').addEventListener('click', () => { som.retomar(); ui.cartela.hidden = true; prepararTitulo(); });
$('#btn-denovo').addEventListener('click', () => comecar(0));
$('#btn-fim-titulo').addEventListener('click', prepararTitulo);

function rotuloSom() {
  const b = $('#btn-som');
  b.querySelector('use').setAttribute('href', config.som ? '#i-som' : '#i-mudo');
  b.querySelector('span').textContent = `Som: ${config.som ? 'ligado' : 'desligado'}`;
}
$('#btn-som').addEventListener('click', () => {
  config.som = !config.som;
  som.alternar(config.som);
  gravar('vigilia.config', config);
  rotuloSom();
});
function rotuloBrilho() { $('#brilho-valor').textContent = `Brilho ${config.brilho + 1} / ${BRILHOS.length}`; }
function mudarBrilho(d) {
  config.brilho = THREE.MathUtils.clamp(config.brilho + d, 0, BRILHOS.length - 1);
  renderer.toneMappingExposure = BRILHOS[config.brilho];
  gravar('vigilia.config', config);
  rotuloBrilho();
  renderer.render(cena, camera);
}
$('#btn-brilho-menos').addEventListener('click', () => mudarBrilho(-1));
$('#btn-brilho-mais').addEventListener('click', () => mudarBrilho(1));
rotuloSom();
rotuloBrilho();

addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (jogo.modo === 'pausado') continuar(); else pausar();
  } else if (jogo.modo === 'intro' && (e.code === 'Space' || e.code === 'Enter')) {
    jogo.tModo = jogo.introTotal;
  }
});
canvas.addEventListener('pointerdown', () => {
  if (jogo.modo === 'intro' && jogo.tModo > 0.6) jogo.tModo = Math.max(jogo.tModo, jogo.introTotal - 0.4);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });

// ---------------------------------------------------------------- laço
const relogio = new THREE.Clock();
let tempoTotal = 0;
function quadro() {
  requestAnimationFrame(quadro);
  const dt = Math.min(relogio.getDelta(), 1 / 20);
  if (jogo.modo === 'pausado' || jogo.modo === 'carregando') return;
  tempoTotal += dt;
  if (entrada.pausaGamepad()) pausar();

  if (['jogando', 'intro', 'apagado', 'saindo'].includes(jogo.modo)) passo(dt, tempoTotal);

  animarAcendedor(acendedor, {
    vel: jogo.vel, acel: jogo.acel, brasa: jogo.brasa, acendendo: jogo.acendendo,
    apagado: jogo.apagado, t: tempoTotal, dt, reduzMov,
  });
  for (const s of jogo.sombras) {
    animarSombra(s, { t: tempoTotal, dt, reduzMov, naLuz: jogo.fase.luzEm(s.pos) > 0, cacando: s.estado === 'cacar' });
  }
  spot.position.set(jogo.pos.x + 1.2, 8, jogo.pos.z + 3.5);
  spot.target.position.set(jogo.pos.x, 0.5, jogo.pos.z);
  spot.intensity = 26 * (1 - jogo.apagado * 0.7);
  jogo.fase.atualizar(tempoTotal, dt, jogo.pos, reduzMov);

  if (jogo.modo === 'titulo' || jogo.modo === 'fim') cameraTitulo(dt);
  else if (jogo.modo === 'intro') cameraIntro(dt);
  else if (jogo.modo === 'promo') cameraPromo();
  else if (jogo.modo === 'vitrine') cameraVitrine();
  else enquadrar(false, dt);

  renderer.render(cena, camera);
}

// ---------------------------------------------------------------- partida
redimensionar();
if (PROMO) prepararPromo(); else if (VITRINE) prepararVitrine(); else prepararTitulo();
// compila os shaders com a cena montada antes de revelar (evita travadas no primeiro quadro)
renderer.compile(cena, camera);
renderer.render(cena, camera);
requestAnimationFrame(() => {
  const c = $('#carregando');
  c.classList.add('saindo');
  setTimeout(() => c.remove(), 900);
  quadro();
  if (PROMO || VITRINE) setTimeout(() => { window.__promoPronta = true; }, 1200);
});

// gancho de teste/depuração (somente leitura de estado e atalhos de fase)
window.__vigilia = {
  jogo, FASES,
  irPara: (i) => { som.iniciar(); iniciarFase(i); jogo.tModo = jogo.introTotal; },
  acender: (i) => acender(jogo.fase.lampioes[i]),
  acenderTodos: () => jogo.fase.lampioes.filter((l) => !l.aceso).forEach(acender),
  /** Mede as especificações da bíblia na tela atual (px CSS, triângulos, draw calls). */
  medir: () => {
    const proj = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
    };
    const p = jogo.pos;
    const l = jogo.fase.lampioes[0].pos;
    const s = jogo.sombras[0]?.pos;
    let luzes = 0;
    cena.traverse((o) => { if (o.isLight) luzes++; });
    return {
      tela: `${innerWidth}x${innerHeight}`,
      pxPorMetro: +(proj(p.x + 0.5, 0, p.z).x - proj(p.x - 0.5, 0, p.z).x).toFixed(1),
      jogadorPx: +(proj(p.x, 0, p.z).y - proj(p.x, 1.1, p.z).y).toFixed(1),
      jogadorComVaraPx: +(proj(p.x, 0, p.z).y - proj(p.x, 1.6, p.z).y).toFixed(1),
      lampiaoPx: +(proj(l.x, 0, l.z).y - proj(l.x, 1.62, l.z).y).toFixed(1),
      sombraPx: s ? +(proj(s.x, 0, s.z).y - proj(s.x, 1.9, s.z).y).toFixed(1) : null,
      triangulos: renderer.info.render.triangles,
      drawCalls: renderer.info.render.calls,
      luzes,
      pixelRatio: renderer.getPixelRatio(),
    };
  },
};
