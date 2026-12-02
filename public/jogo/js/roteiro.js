/**
 * Roteiro: a API que os capítulos usam (J). Objetivos, diálogos, escolhas, cenas,
 * pistas, confiança, checkpoints por etapa. Os capítulos são funções async;
 * falhas (ser visto, cair) cancelam a etapa e ela recomeça do seu checkpoint.
 */
import * as THREE from 'three';
import { criarAnel, criarFacho, criarPoca, criarHalo } from './mundo.js';
import { irPara, chegou, caido, alertar } from './atores.js';
import { definirPose } from './pessoas.js';

export class Cancelado extends Error {}
export class Falha extends Error {}

const $ = (s) => document.querySelector(s);

export function estadoInicial() {
  return {
    flags: {},
    confianca: { pedro: 0, joao: 0, madalena: 0 },
    pistas: [],
    escolhas: [],
    stats: { derrubados: 0, vistos: 0, quedas: 0, tempo: 0 },
  };
}

export function criarRoteiro(motor) {
  const J = {};
  let token = 0;
  let esperas = [];
  let falhaPendente = null;
  const candidatos = new Set();

  J.estado = estadoInicial();
  J.regra = {};
  J.pulando = false;
  J.emCena = false;
  J.emDialogo = false;
  J.candidato = null;
  J.objetivoTexto = '';
  J.motor = motor;

  // ---------------------------------------------------------------- esperas e cancelamento
  function esperarQue(cond) {
    const meu = token;
    return new Promise((resolve, reject) => {
      if (falhaPendente) { reject(new Falha(falhaPendente)); return; }
      try { if (cond()) { resolve(); return; } } catch (e) { reject(e); return; }
      esperas.push({ cond, resolve, reject, token: meu });
    });
  }
  J.esperarQue = esperarQue;
  J.esperar = (s) => {
    if (J.pulando && J.emCena) return Promise.resolve();
    let t = 0;
    return esperarQue(() => { t += J._dt || 0; return t >= s || (J.pulando && J.emCena); });
  };
  J.tick = (dt) => {
    J._dt = dt;
    const atuais = esperas;
    esperas = [];
    for (const w of atuais) {
      if (w.token !== token) { w.reject(new Cancelado()); continue; }
      if (falhaPendente) { w.reject(new Falha(falhaPendente)); continue; }
      let ok = false;
      try { ok = w.cond(); } catch (e) { w.reject(e); continue; }
      if (ok) w.resolve(); else esperas.push(w);
    }
    J._rodarParalelo?.();
    atualizarCandidatos(dt);
    atualizarMarcador();
    atualizarDestaques();
  };
  J.cancelar = () => {
    token++;
    for (const w of esperas) w.reject(new Cancelado());
    esperas = [];
    candidatos.clear();
    J.candidato = null;
    J.pararParalelo?.();
    for (const d of [...destaques]) apagarDestaque(d);
    fecharDialogo();
    sairCena();
    J.objetivo.limpar();
  };
  J.falhar = (msg) => {
    if (falhaPendente || J.emCena) return;
    falhaPendente = msg;
  };

  // ---------------------------------------------------------------- consultas
  J.ator = (id) => {
    const a = motor.atores.get(id);
    if (!a) throw new Error(`ator desconhecido: ${id}`);
    return a;
  };
  J.posDe = (alvo) => {
    if (typeof alvo === 'string') return alvo === 'jogador' ? motor.jogador.pos : J.ator(alvo).pos;
    if (Array.isArray(alvo)) return motor.fase.pos(alvo[0], alvo[1]);
    if (typeof alvo === 'function') return alvo();
    return alvo;
  };
  J.dist = (a, b = 'jogador') => {
    const pa = J.posDe(a);
    const pb = J.posDe(b);
    return Math.hypot(pa.x - pb.x, pa.z - pb.z);
  };
  J.perto = (alvo, r = 1.8) => J.dist(alvo) < r;
  J.jogador = () => motor.jogador;

  // ---------------------------------------------------------------- estado narrativo
  J.flag = (k, v) => { if (v === undefined) return J.estado.flags[k]; J.estado.flags[k] = v; return v; };
  J.confianca = (quem, d) => {
    J.estado.confianca[quem] = (J.estado.confianca[quem] || 0) + d;
    const nome = { pedro: 'Pedro', joao: 'João', madalena: 'Maria Madalena' }[quem] || quem;
    motor.toast(d > 0 ? `${nome} confia mais em você` : `${nome} desconfia de você`, d > 0 ? 'brasa' : 'sangue');
  };
  J.pista = (id, texto) => {
    if (J.estado.pistas.some((p) => p.id === id)) return;
    J.estado.pistas.push({ id, texto });
    motor.toast(`Pista: ${texto}`, 'azinhavre');
    motor.som.pista?.();
  };
  J.temPista = (id) => J.estado.pistas.some((p) => p.id === id);

  // ---------------------------------------------------------------- objetivo + marcador de rota
  const marcador = criarFacho('azinhavre', 0.6, 0.22, { poeira: false });
  marcador.visible = false;
  motor.cena.add(marcador);
  let alvoMarcador = null;
  function atualizarMarcador() {
    if (!alvoMarcador) { marcador.visible = false; return; }
    let p = null;
    try { p = J.posDe(alvoMarcador); } catch { p = null; }
    if (!p) { marcador.visible = false; return; }
    marcador.visible = !J.emCena;
    marcador.position.set(p.x, 0, p.z);
    marcador.userData.mat.uniforms.uTempo.value = performance.now() / 1000;
  }
  J.marcar = (alvo) => { alvoMarcador = alvo; };

  J.objetivo = async (texto, cond, { alvo = null, contador = null } = {}) => {
    J.objetivoTexto = texto;
    J.objetivoContador = contador;
    alvoMarcador = alvo;
    motor.mostrarObjetivo(texto, contador ? contador() : '');
    motor.som.objetivo?.();
    await esperarQue(() => {
      if (contador) motor.mostrarObjetivo(texto, contador());
      return cond();
    });
    alvoMarcador = null;
  };
  J.objetivo.limpar = () => { alvoMarcador = null; J.objetivoTexto = ''; motor.mostrarObjetivo('', ''); };

  // ---------------------------------------------------------------- interações (Ação)
  const anel = criarAnel(0.75);
  anel.visible = false;
  motor.cena.add(anel);
  function atualizarCandidatos(dt) {
    let melhor = null;
    let dmin = Infinity;
    if (!J.emCena && !J.emDialogo) {
      for (const c of candidatos) {
        let p;
        try { p = J.posDe(c.alvo); } catch { continue; }
        const d = Math.hypot(p.x - motor.jogador.pos.x, p.z - motor.jogador.pos.z);
        if (d < c.raio && d < dmin && (!c.cond || c.cond())) { dmin = d; melhor = c; }
      }
    }
    for (const c of candidatos) if (c !== melhor && c.segurar) c.prog = Math.max(0, c.prog - dt * 1.5);
    J.candidato = melhor;
    if (melhor && melhor.segurar) {
      if (motor.entrada.acaoSegurada()) {
        melhor.prog += dt / melhor.segurar;
        if (melhor.prog >= 1) concluir(melhor);
      }
      const p = J.posDe(melhor.alvo);
      anel.visible = true;
      anel.position.set(p.x, 0.03, p.z);
      anel.material.uniforms.uProg.value = Math.min(1, melhor.prog);
      anel.material.uniforms.uForca.value = 0.65;
    } else anel.visible = false;
  }
  function concluir(c) {
    candidatos.delete(c);
    if (J.candidato === c) J.candidato = null;
    anel.visible = false;
    c.resolve();
  }
  /** Chamado pelo motor quando Ação é tocada. Retorna true se consumiu. */
  J.acionar = () => {
    const c = J.candidato;
    if (!c || c.segurar) return !!c;
    concluir(c);
    return true;
  };
  J.rotuloAcao = () => (J.candidato ? J.candidato.rotulo : null);
  // ganchos de teste automatizado
  J._candidatos = () => [...candidatos].map((c) => { try { return { pos: J.posDe(c.alvo).clone(), segurar: c.segurar, rotulo: c.rotulo }; } catch { return null; } }).filter(Boolean);
  J._alvoMarcador = () => { try { return alvoMarcador ? J.posDe(alvoMarcador).clone() : null; } catch { return null; } };

  /** Espera o jogador chegar perto de `alvo` e usar Ação (ou segurar por `segurar` s). */
  J.interagir = (alvo, rotulo = 'Falar', { raio = 1.9, segurar = 0, cond = null } = {}) => {
    const meu = token;
    return new Promise((resolve, reject) => {
      const c = { alvo, rotulo, raio, segurar, prog: 0, cond, resolve, reject };
      candidatos.add(c);
      esperas.push({ cond: () => !candidatos.has(c), resolve, reject: (e) => { candidatos.delete(c); reject(e); }, token: meu });
    });
  };

  /**
   * Várias tarefas em qualquer ordem: [{ alvo, rotulo, segurar, rodar: async () => {} }].
   * Termina quando `n` delas forem concluídas.
   */
  // destaques: quem ainda falta (luz osso no chão + brasa sobre a cabeça), mesma linguagem dos lampiões
  const destaques = new Set();
  function destacar(alvo) {
    const poca = criarPoca('osso', 1.5, 0.2);
    const brasa = criarHalo('brasa', 0.55, 0.5);
    motor.cena.add(poca, brasa);
    const d = { alvo, poca, brasa };
    destaques.add(d);
    return d;
  }
  function apagarDestaque(d) {
    if (!d) return;
    motor.cena.remove(d.poca, d.brasa);
    d.poca.geometry.dispose(); d.poca.material.dispose(); d.brasa.material.dispose();
    destaques.delete(d);
  }
  function atualizarDestaques() {
    const t = performance.now() / 1000;
    for (const d of destaques) {
      let p;
      try { p = J.posDe(d.alvo); } catch { continue; }
      const ehAtor = typeof d.alvo === 'string';
      d.poca.position.set(p.x, 0.03, p.z);
      d.brasa.position.set(p.x, ehAtor ? 2.25 : 1.3, p.z);
      const vis = !J.emCena;
      d.poca.visible = d.brasa.visible = vis;
      d.brasa.material.opacity = motor.reduzMov ? 0.5 : 0.35 + 0.25 * (0.5 + 0.5 * Math.sin(t * 2.4));
    }
  }
  J._atualizarDestaques = atualizarDestaques;

  /**
   * Várias tarefas em qualquer ordem: [{ alvo, rotulo, segurar, rodar: async () => {} }].
   * Termina quando `n` delas forem concluídas. Cada pendente fica destacada e o marcador
   * de objetivo aponta para a mais próxima.
   */
  J.tarefas = async (lista, n = lista.length, { texto, contador = true } = {}) => {
    let feitas = 0;
    const pendentes = new Set(lista);
    const marcas = new Map(lista.map((t) => [t, destacar(t.alvo)]));
    if (texto) {
      J.objetivoTexto = texto;
      motor.mostrarObjetivo(texto, contador ? `${feitas}/${n}` : '');
    }
    alvoMarcador = () => {
      let melhor = null;
      let dmin = Infinity;
      for (const t of pendentes) {
        let p;
        try { p = J.posDe(t.alvo); } catch { continue; }
        const d = Math.hypot(p.x - motor.jogador.pos.x, p.z - motor.jogador.pos.z);
        if (d < dmin) { dmin = d; melhor = p; }
      }
      return melhor;
    };
    try {
      while (feitas < n) {
        const corrida = [...pendentes].map((t) => J.interagir(t.alvo, t.rotulo, { segurar: t.segurar || 0, raio: t.raio || 1.9 }).then(() => t));
        const t = await Promise.race(corrida);
        // remove os outros candidatos desta rodada (serão recriados)
        for (const c of [...candidatos]) if (lista.some((x) => x.alvo === c.alvo && x !== t)) candidatos.delete(c);
        pendentes.delete(t);
        apagarDestaque(marcas.get(t));
        if (t.rodar) await t.rodar();
        feitas++;
        if (texto) motor.mostrarObjetivo(texto, contador ? `${feitas}/${n}` : '');
      }
    } finally {
      for (const d of marcas.values()) apagarDestaque(d);
      alvoMarcador = null;
    }
    for (const c of [...candidatos]) if (lista.some((x) => x.alvo === c.alvo)) candidatos.delete(c);
    motor.som.objetivo?.();
  };

  // ---------------------------------------------------------------- diálogo
  const ui = {
    painel: $('#dialogo'), nome: $('#dialogo .dlg-nome'), texto: $('#dialogo .dlg-texto'),
    opcoes: $('#dialogo .dlg-opcoes'), seguir: $('#dialogo .dlg-seguir'),
  };
  let avancar = null;
  let digitando = null;
  ui.painel.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    J.avancarDialogo();
  });
  J.avancarDialogo = () => {
    if (digitando) { digitando(); return; }
    if (avancar) { const f = avancar; avancar = null; f(); }
  };
  function nomeDe(quem) {
    if (quem === 'voce') return 'Você';
    if (quem === 'narrador') return '';
    const a = motor.atores.get(quem);
    return a ? a.nome : quem;
  }
  function escrever(texto) {
    return new Promise((resolve) => {
      if (motor.reduzMov || J.pulando) { ui.texto.textContent = texto; resolve(); return; }
      let i = 0;
      ui.texto.textContent = '';
      const id = setInterval(() => {
        i += 2;
        ui.texto.textContent = texto.slice(0, i);
        if (i >= texto.length) { clearInterval(id); digitando = null; resolve(); }
      }, 22);
      digitando = () => { clearInterval(id); ui.texto.textContent = texto; digitando = null; resolve(); };
    });
  }
  function abrirDialogo() {
    J.emDialogo = true;
    ui.painel.hidden = false;
    motor.aoAbrirDialogo?.();
  }
  function fecharDialogo() {
    J.emDialogo = false;
    ui.painel.hidden = true;
    ui.opcoes.innerHTML = '';
    avancar = null;
    digitando = null;
    motor.aoFecharDialogo?.();
  }

  /** Linhas: [quem, texto] — quem é id de ator, 'voce' ou 'narrador'. */
  J.falar = async (linhas) => {
    if (J.pulando && J.emCena) return;
    const meu = token;
    abrirDialogo();
    try {
      for (const [quem, texto] of linhas) {
        if (token !== meu) throw new Cancelado();
        if (J.pulando && J.emCena) break;
        ui.nome.textContent = nomeDe(quem);
        ui.nome.dataset.papel = quem === 'voce' ? 'voce' : quem === 'narrador' ? 'narrador' : 'outro';
        ui.painel.classList.toggle('narrador', quem === 'narrador');
        if (quem !== 'voce' && quem !== 'narrador' && motor.atores.has(quem)) motor.focarFala(quem);
        ui.opcoes.innerHTML = '';
        ui.seguir.hidden = true;
        await escrever(texto);
        ui.seguir.hidden = false;
        await new Promise((resolve, reject) => {
          avancar = resolve;
          esperas.push({ cond: () => avancar === null || (J.pulando && J.emCena), resolve, reject, token: meu });
        });
        avancar = null;
      }
    } finally {
      if (token === meu) fecharDialogo();
    }
  };

  /** Escolha com consequência. opcoes: [{ texto, valor }]. Nunca é pulada. */
  J.escolher = async (quem, pergunta, opcoes, idEscolha) => {
    const meu = token;
    const pulandoAntes = J.pulando;
    J.pulando = false;
    abrirDialogo();
    ui.nome.textContent = nomeDe(quem);
    ui.painel.classList.toggle('narrador', quem === 'narrador');
    ui.seguir.hidden = true;
    ui.texto.textContent = pergunta;
    ui.opcoes.innerHTML = '';
    try {
      const valor = await new Promise((resolve, reject) => {
        opcoes.forEach((o, i) => {
          const b = document.createElement('button');
          b.className = 'btn dlg-opcao';
          b.innerHTML = `<span class="dlg-n">${i + 1}</span>${o.texto}`;
          b.addEventListener('click', () => resolve(o.valor));
          ui.opcoes.appendChild(b);
        });
        J._teclaEscolha = (n) => { if (opcoes[n]) resolve(opcoes[n].valor); };
        esperas.push({ cond: () => false, resolve, reject, token: meu });
        requestAnimationFrame(() => ui.opcoes.querySelector('button')?.focus({ preventScroll: true }));
      });
      const o = opcoes.find((x) => x.valor === valor);
      J.estado.escolhas.push({ id: idEscolha || pergunta.slice(0, 40), texto: o?.texto || String(valor) });
      return valor;
    } finally {
      J._teclaEscolha = null;
      J.pulando = pulandoAntes;
      if (token === meu) fecharDialogo();
    }
  };

  // ---------------------------------------------------------------- cenas cinematográficas
  function entrarCena() {
    J.emCena = true;
    J.pulando = false;
    motor.entrarCena();
  }
  function sairCena() {
    if (!J.emCena) return;
    J.emCena = false;
    J.pulando = false;
    motor.sairCena();
  }
  J.pular = () => { if (J.emCena) { J.pulando = true; J.avancarDialogo(); } };
  J.cena = async (fn) => {
    entrarCena();
    try { await fn(); } finally { sairCena(); }
  };
  J.camera = (opts) => motor.cameraCena(opts, J.pulando);
  J.legenda = async (texto, ref = '') => {
    if (J.pulando && J.emCena) return;
    motor.legenda(texto, ref);
    let t = 0;
    const dur = Math.max(3, texto.length * 0.055);
    await esperarQue(() => { t += J._dt || 0; return t > dur || motor.legendaPulada() || (J.pulando && J.emCena); });
    motor.legenda('', '');
  };
  J.conto = (dados) => motor.conto(dados);

  // ---------------------------------------------------------------- atores
  J.mover = (id, cels, vel = 1.4, { esperar = true } = {}) => {
    const pontos = cels.map((c) => (Array.isArray(c) ? motor.fase.pos(c[0], c[1]) : c.clone()));
    if (id === 'jogador') {
      const u = pontos[pontos.length - 1];
      if (J.pulando && J.emCena) { motor.posicionarJogador(u); return Promise.resolve(); }
      motor.moverJogador(pontos);
      return esperarQue(() => !motor.jogador.rota?.length || (J.pulando && J.emCena)).then(() => { if (J.pulando) motor.posicionarJogador(u); });
    }
    const a = J.ator(id);
    irPara(a, pontos, vel);
    if (J.pulando && J.emCena) { const u = pontos[pontos.length - 1]; a.pos.x = u.x; a.pos.z = u.z; a.rota = []; return Promise.resolve(); }
    if (!esperar) return Promise.resolve();
    return esperarQue(() => chegou(a) || (J.pulando && J.emCena)).then(() => {
      if (J.pulando) { const u = pontos[pontos.length - 1]; a.pos.x = u.x; a.pos.z = u.z; a.rota = []; }
    });
  };
  J.posicionar = (id, cel, ang = null) => {
    const p = motor.fase.pos(cel[0], cel[1]);
    if (id === 'jogador') { motor.posicionarJogador(p, ang); return; }
    const a = J.ator(id);
    a.pos.set(p.x + (cel[2] || 0), 0, p.z + (cel[3] || 0));
    a.rota = [];
    a.vel.set(0, 0, 0);
    if (ang != null && a.p) { a.p.ang = ang; a.p.angAlvo = null; }
    if (ang != null && a.jumento) a.jumento.ang = ang;
  };
  J.mostrar = (id, v = true) => { const a = J.ator(id); a.visivel = v; a.raiz.visible = v; };
  J.pose = (id, pose) => { if (id === 'jogador') definirPose(motor.jogador.p, pose); else definirPose(J.ator(id).p, pose); };
  J.olhar = (id, alvo) => {
    const a = id === 'jogador' ? null : J.ator(id);
    const p = alvo ? J.posDe(alvo).clone() : null;
    if (a) a.olhar = p; else motor.jogador.olhar = p;
  };
  J.montar = (id, montaria) => { const a = J.ator(id); const m = J.ator(montaria); a.montaria = m; definirPose(a.p, 'montado'); };
  J.desmontar = (id) => { const a = J.ator(id); a.montaria = null; a.pos.y = 0; definirPose(a.p, 'pe'); };
  J.seguir = (id, alvo, dist = 2.2) => { J.ator(id).seguindo = alvo ? { alvo, dist } : null; };
  J.guardas = (grupo, ativo = true) => {
    for (const a of motor.atores.values()) if (a.g && a.g.grupo === grupo) { a.g.ativo = ativo; if (ativo) a.visivel = a.raiz.visible = true; }
  };
  J.listaGrupo = (grupo) => [...motor.atores.values()].filter((a) => a.g && a.g.grupo === grupo);
  J.caidos = (grupo) => J.listaGrupo(grupo).filter((a) => caido(a)).length;
  J.alertaAtivo = () => [...motor.atores.values()].some((a) => a.g && a.g.ativo && a.g.estado === 'alerta');
  J.alertarGrupo = (grupo) => {
    const ctx = motor.ctxAtores();
    for (const a of J.listaGrupo(grupo)) { a.g.ativo = true; a.visivel = a.raiz.visible = true; alertar(a, { ...ctx, aoAlerta: null }); }
  };
  J.regras = (r) => { J.regra = { ...r }; motor.aplicarRegras?.(J.regra); };

  /** Mostra um objetivo sem esperar (texto + marcador opcional). */
  J.meta = (texto, alvo = null) => {
    J.objetivoTexto = texto;
    alvoMarcador = alvo;
    motor.mostrarObjetivo(texto, '');
  };
  J.chegou = (id) => chegou(J.ator(id));
  /** Liga/desliga o olhar vigilante de um ator (detecta, mas não persegue). */
  J.vigiar = (id, on) => {
    const a = J.ator(id);
    if (!a.g) return;
    a.g.vigia = true;
    a.g.ativo = on;
    if (!on) { a.g.suspeita = 0; a.g.estado = 'patrulha'; }
  };
  /** Fala de fundo, sem pausar o jogo. */
  J.anunciar = (quem, texto, atraso = 0) => motor.anunciar(quem === 'narrador' ? '' : nomeDe(quem), texto, atraso);
  J.lampiaoPos = (i) => motor.fase.lampioes[i].pos;
  J.acenderLampiao = (i) => {
    const l = motor.fase.lampioes[i];
    if (!l || l.aceso) return;
    l.aceso = true;
    l.tAceso = 0;
    motor.som.acender();
  };
  /** Rotina por quadro enquanto a etapa roda (ex.: as negações de Pedro). */
  let paralelo = null;
  J.emParalelo = (fn) => { paralelo = fn; };
  J.pararParalelo = () => { paralelo = null; };
  J._rodarParalelo = () => { if (paralelo && !J.emDialogo) paralelo(); };
  J.derrubarSemContar = (id) => { const a = J.ator(id); if (a.g) { a.g.ativo = true; } motor.derrubar(a, false); };
  J.anexar = (decoId, atorId, [x, y, z]) => {
    const d = motor.fase.decos[decoId];
    const a = J.ator(atorId);
    if (!d) return;
    a.raiz.add(d.grupo);
    d.grupo.position.set(x, y, z);
    d.grupo.rotation.set(0, 0, 0);
  };

  // ---------------------------------------------------------------- mundo
  J.abrirPortao = () => { motor.fase.abrirSaida(); motor.som.portao(); };
  J.naSaida = () => motor.fase.dentroDaSaida(motor.jogador.pos);
  J.abrirSepulcro = () => motor.fase.abrirSepulcro();
  J.lampioesAcesos = () => motor.fase.lampioes.filter((l) => l.aceso).length;
  J.ambiente = (nome, dur = 0) => motor.ambiente(nome, J.pulando ? 0 : dur);
  J.tremor = (forca, dur) => motor.tremor(forca, dur);
  J.som = (nome) => motor.som[nome]?.();
  J.foco = (alvo) => motor.focoSpot(alvo);
  J.lanterna = (k) => { motor.jogador.lanternaForca = k; };
  J.deco = (id, visivel) => { const d = motor.fase.decos[id]; if (d) d.grupo.visible = visivel; };
  J.decoPos = (id) => motor.fase.decos[id].pos;

  // ---------------------------------------------------------------- capítulos e checkpoints
  J.rodarCapitulo = async (capitulos, idx, etapaIni = 0) => {
    let etapa = etapaIni;
    const cap = capitulos[idx];
    let snapshot = JSON.parse(JSON.stringify(J.estado));
    let reconstruir = false;
    while (etapa < cap.etapas.length) {
      const meu = token;
      falhaPendente = null;
      if (reconstruir) motor.montarCapitulo(idx);
      reconstruir = false;
      snapshot = JSON.parse(JSON.stringify(J.estado));
      motor.salvar(idx, etapa, snapshot);
      const e = cap.etapas[etapa];
      J.regras({});
      try {
        if (e.preparar) e.preparar(J);
        await e.rodar(J);
        if (token !== meu) return 'cancelado';
        etapa++;
      } catch (err) {
        if (err instanceof Cancelado || token !== meu) return 'cancelado';
        if (err instanceof Falha) {
          J.estado = JSON.parse(JSON.stringify(snapshot));
          J.estado.stats.quedas++;
          token++;
          esperas = [];
          candidatos.clear();
          J.pararParalelo();
          fecharDialogo();
          sairCena();
          await motor.mostrarFalha(err.message);
          falhaPendente = null;
          reconstruir = true;
          continue;
        }
        throw err;
      }
    }
    return 'concluido';
  };

  return J;
}
