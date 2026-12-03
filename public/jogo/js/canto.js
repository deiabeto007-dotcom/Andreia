/**
 * Canto no estilo gregoriano, sintetizado em tempo real (Web Audio), sem arquivos nem serviços.
 *
 * Uma schola de vozes masculinas em uníssono canta textos litúrgicos latinos de domínio público.
 * A Salve Regina (tom simples) é a melodia tradicional, lida da partitura em GABC (notação de
 * canto gregoriano usada pelo Gregorio/GregoBase); as demais peças são melodias originais nos
 * modos eclesiásticos (1, 2, 4, 6 e 8), com ritmo livre, melismas e finais alongados.
 *
 * Como soa "cantado": cada voz é uma fonte glótica (série harmônica 1/n) com afinação própria,
 * vibrato lento e pequeno atraso; a soma passa por um banco de formantes que acompanha as vogais
 * do texto latino (a, e, i, o, u), com sopro nas sibilantes, estalo nas oclusivas e nasal no -m/-n.
 * Tudo vai para uma reverberação de nave de pedra gerada por código (resposta ao impulso sintética).
 */

// Formantes de voz masculina (Hz) e ganho relativo de cada um, por vogal.
const VOGAIS = {
  a: [[730, 1.0], [1090, 0.5], [2440, 0.22]],
  e: [[480, 1.0], [1720, 0.35], [2520, 0.2]],
  i: [[300, 1.0], [2200, 0.25], [2960, 0.18]],
  o: [[520, 1.0], [860, 0.55], [2410, 0.12]],
  u: [[330, 1.0], [800, 0.35], [2240, 0.08]],
  m: [[260, 0.7], [1200, 0.08], [2300, 0.04]], // boca fechada (nasal)
};
const LARGURA = [90, 110, 150]; // largura de banda dos formantes (Hz)
const GANHO_F = [1.6, -2.6, 3.0]; // polaridade alternada: sem vales de cancelamento entre formantes

// Textos latinos (domínio público) com melodias originais. Notação: "sílaba:graus" (semitons a partir
// da final do modo); sílaba que começa com "-" continua a palavra anterior.
const PECAS = {
  kyrie: {
    modo: 1, final: 146.83,
    frases: [
      'Ky:0,2 -ri:3,5,3 -e:2,3,2,0 e:0 -le:2,3 -i:2 -son:0',
      'Chri:7 -ste:5,7,8,7 e:5 -le:3,5 -i:3,2 -son:0',
      'Ky:0,3 -ri:5,7 -e:7,8,7,5 e:3 -le:5,3 -i:2 -son:2,0',
    ],
  },
  agnus: {
    modo: 1, final: 146.83,
    frases: [
      'Ag:0 -nus:2,3 De:5,7 -i:7,5',
      'qui:7 tol:7 -lis:7 pec:7,8,7 -ca:5 -ta:3,5,3 mun:2 -di:0',
      'mi:3 -se:5 -re:7,5 -re:3,2 no:3,2,0 -bis:0',
    ],
  },
  paterNoster: {
    modo: 2, final: 146.83,
    frases: [
      'Pa:0 -ter:-2,0 no:2,3 -ster:2,0',
      'qui:0 es:2 in:0 cae:-2,0,2 -lis:0',
      'san:0 -cti:2 -fi:3 -ce:2 -tur:0 no:-2 -men:0,2,0 tu:-3 -um:-2,0',
    ],
  },
  adoramus: {
    modo: 2, final: 146.83,
    frases: [
      'Ad:-3 -o:0 -ra:2,0 -mus:-2 te:0 Chri:3,2 -ste:0,0',
      'et:0 be:2 -ne:3 -di:5,3 -ci:2 -mus:0 ti:-2 -bi:0',
    ],
  },
  christusFactus: {
    modo: 4, final: 164.81,
    frases: [
      'Chri:0 -stus:1,3,1 fac:3 -tus:5,3 est:3',
      'pro:5 no:5,7,5 -bis:3,1',
      'o:1 -be:3 -di:5,3,1 -ens:0',
      'us:-2,0 -que:1 ad:0 mor:1,0,-2 -tem:0',
    ],
  },
  ubiCaritas: {
    modo: 6, final: 174.61,
    frases: [
      'U:0 -bi:2,4 ca:4 -ri:5,4 -tas:2,0',
      'et:0 a:2 -mor:4,2',
      'De:4,5,7 -us:5,4 i:2 -bi:4,2 est:0,0',
    ],
  },
  hosanna: {
    modo: 8, final: 174.61,
    frases: [
      'Ho:0 -san:2,4 -na:5,4 fi:4 -li:5,7 -o:5,4 Da:2 -vid:0,0',
      'be:4 -ne:5 -di:7 -ctus:7,9,7 qui:5 ve:7 -nit:5,4',
      'in:2 no:4 -mi:5,4 -ne:2 Do:0,2 -mi:4,2 -ni:0 ',
    ],
  },
  alleluia: {
    modo: 8, final: 174.61,
    frases: [
      'Al:0,2,4 -le:5 -lu:4,2 -ia:4,5,7,5,4,2,0',
      'Sur:0 -re:2,4 -xit:5 Do:7 -mi:7,9,7 -nus:5 ve:4,5,4 -re:2,0',
      'Al:4 -le:5,7 -lu:5,4 -ia:2,4,2,0,0',
    ],
  },
};

/**
 * Salve Regina, tom simples (Liber Usualis, 1961, p. 279) — a antífona mariana cantada todas as
 * noites no fim das Completas, o canto gregoriano mais conhecido do mundo. Partitura GABC
 * transcrita por Andrew Hinkley (GregoBase), distribuída no pacote chant21 (MIT, © 2020 Bas
 * Cornelissen). Clave de dó na 4ª linha: c = dó grave, j = dó agudo.
 */
const SALVE_REGINA_GABC = `(c4) SAl(c)ve,(e) Re(g')gí(h)na,(g.) *(,) má(h)ter(j') mi(i)se(h)ri(g)cór(h')di(g)æ :(g.) (;) Ví(j)ta,(g') dul(h)cé(ff)do,(d.) (,) et(e) spes(f) nó(g')stra,(e) sál(ed)ve.(c.) (::) Ad(g) te(h) cla(i')má(j)mus,(g.) (,) éx(h)su(i)les,(j) fí(i')li(h)i(g') Hé(h)væ.(g.) (::) Ad(j) te(g') sus(h)pi(f')rá(d)mus,(e'_) (,) ge(e)mén(g')tes(h) et(j') flén(h)tes(g'_) (,) in(h) hac(g') la(f)cri(e')má(d)rum(e') vál(d)le.(c.) (::) E(g)ia(h') er(i)go,(j'_) (,) Ad(g)vo(h')cá(j)ta(i') nó(h)stra,(g.) (;) íl(j)los(g') tú(h)os(f'_) mi(d)se(e')ri(f)cór(g')des(f) ó(h')cu(g)los(g'_) (\`) ad(f) nos(e') con(d)vér(ed)te.(c.) (::) Et(g) Jé(hi)sum,(jj) (,) be(i)ne(g')dí(h)ctum(g') frúc(g)tum(h') vén(j)tris(i') tú(h)i,(g.) (;) no(c)bis(g'_) post(h) hoc(j') ex(i)sí(h')li(g)um(e'_) o(f)stén(ed)de.(c.) (::) O(e!fwg) clé(ee)mens :(c.) (::) O(g!hwi/ji) pí(hg)a :(g.) (::) O(jjj//ghf'fd) dúl(ef)cis(g'_) *(,) Vir(c)go(f') Ma(e)rí(dc)a.(c.) (::)`;

// pausa (s) depois de cada barra: vírgula de respiração, meia, inteira e dupla
const BARRAS = { '`': 0.25, ',': 0.45, ';': 0.75, ':': 1.0, '::': 1.6 };

/**
 * Lê GABC (só o necessário para cantar): sílabas, alturas (a–m, com a clave), pontos de
 * alongamento (.), episemas (_) e barras, que viram frases com a pausa certa.
 */
function lerGabc(gabc) {
  const corpo = gabc.includes('%%') ? gabc.split('%%')[1] : gabc;
  const clave = corpo.match(/\(([cf])([1-4])\)/);
  // posição na pauta (a = 0) da linha da clave: linha n = d, f, h, j
  const linhaClave = 1 + 2 * (+clave[2]);
  const ESCALA = [0, 2, 4, 5, 7, 9, 11]; // dó maior; si bemol vem com "x"
  const altura = (letra, bemol) => {
    // graus a partir da nota da clave (dó ou fá)
    const grau = letra.charCodeAt(0) - 97 - linhaClave + (clave[1] === 'f' ? 3 : 0);
    const oit = Math.floor(grau / 7);
    const g = ((grau % 7) + 7) % 7;
    return oit * 12 + ESCALA[g] - (bemol && g === 6 ? 1 : 0);
  };
  const frases = [];
  let atual = [];
  const bemois = new Set();
  const re = /([^()]*)\(([^)]*)\)/g;
  let m;
  let primeiro = true;
  for (m = re.exec(corpo); m; m = re.exec(corpo)) {
    const [, texto, musica] = m;
    if (/^[cf][1-4]$/.test(musica)) { primeiro = true; continue; }
    const barra = musica.match(/(::|[,;:`])\s*$/);
    const notas = [];
    const sem = musica.replace(/\[[^\]]*\]/g, '');
    for (let i = 0; i < sem.length; i++) {
      const c = sem[i];
      const lc = c.toLowerCase();
      if (lc < 'a' || lc > 'm') {
        if (c === '.' && notas.length) notas[notas.length - 1].longa = 1.9;
        else if (c === '_' && notas.length) notas[notas.length - 1].longa = Math.max(notas[notas.length - 1].longa || 1, 1.35);
        continue;
      }
      if (sem[i + 1] === 'x') { bemois.add(lc); i++; continue; }
      if (sem[i + 1] === 'y') { bemois.delete(lc); i++; continue; }
      notas.push({ n: altura(lc, bemois.has(lc)) });
    }
    const limpo = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/æ|œ/gi, 'e').replace(/[^A-Za-z]/g, '');
    if (notas.length) {
      if (limpo) {
        const nova = primeiro || /^\s/.test(texto);
        const sil = (nova ? '' : '-') + limpo.toLowerCase();
        atual.push({ sil, notas: notas.map((x) => x.n), longas: notas.map((x) => x.longa || 1), novaPalavra: nova, vogal: vogalDe(sil), ini: inicioDe(sil), fim: fimDe(sil) });
      } else if (atual.length) {
        // neuma sem texto: continua a última sílaba
        const u = atual[atual.length - 1];
        u.notas.push(...notas.map((x) => x.n));
        u.longas.push(...notas.map((x) => x.longa || 1));
      }
      primeiro = false;
    }
    if (barra) {
      bemois.clear();
      if (atual.length) { atual.pausa = BARRAS[barra[1]]; frases.push(atual); atual = []; } else if (frases.length) frases[frases.length - 1].pausa = Math.max(frases[frases.length - 1].pausa, BARRAS[barra[1]]);
    }
  }
  if (atual.length) { atual.pausa = 1.6; frases.push(atual); }
  // a última nota da peça é a final do modo: tudo relativo a ela
  const ult = frases[frases.length - 1];
  const fim = ult[ult.length - 1].notas.at(-1);
  for (const f of frases) for (const sl of f) sl.notas = sl.notas.map((n) => n - fim);
  return frases;
}

PECAS.salveRegina = {
  // a partitura termina em dó; a schola canta esse dó em Ré grave (146,8 Hz): faixa Ré3–Ré4
  modo: 5, final: 146.83, gabc: SALVE_REGINA_GABC,
};

// Repertório por capítulo (índice 0–7) e para a tela de título.
const REPERTORIO = {
  titulo: ['salveRegina', 'kyrie'],
  0: ['hosanna', 'kyrie'],
  1: ['paterNoster', 'salveRegina'],
  2: ['kyrie', 'agnus'],
  3: ['ubiCaritas', 'paterNoster'],
  4: ['christusFactus', 'adoramus'],
  5: ['kyrie', 'christusFactus'],
  6: ['salveRegina', 'agnus', 'christusFactus'],
  7: ['alleluia', 'christusFactus', 'salveRegina'],
};

function vogalDe(sil) {
  const s = sil.toLowerCase().replace(/^-/, '').replace(/y/g, 'i');
  const v = s.match(/[aeiou]/g);
  return v ? v[v.length - 1] : 'a';
}
function inicioDe(sil) {
  const s = sil.toLowerCase().replace(/^-/, '');
  if (/^(s|x|z|sc|c[ei])/.test(s)) return 'sopro';
  if (/^(p|t|c|k|q|d|b|g|ch)/.test(s)) return 'estalo';
  if (/^(m|n|l|r)/.test(s)) return 'liquida';
  return 'vogal';
}
function fimDe(sil) {
  const s = sil.toLowerCase();
  if (/[sx]$/.test(s)) return 'sopro';
  if (/[mn]$/.test(s)) return 'nasal';
  if (/[tdc]$/.test(s)) return 'estalo';
  return null;
}

/** Interpreta "Ky:0,2 -ri:3" em sílabas com notas, duração e articulação. */
function lerFrase(txt) {
  return txt.trim().split(/\s+/).map((tok) => {
    const [sil, ns] = tok.split(':');
    return { sil, notas: ns.split(',').map(Number), novaPalavra: !sil.startsWith('-'), vogal: vogalDe(sil), ini: inicioDe(sil), fim: fimDe(sil) };
  });
}
for (const p of Object.values(PECAS)) p.frasesLidas = p.gabc ? lerGabc(p.gabc) : p.frases.map(lerFrase);

/** Resposta ao impulso de uma nave de pedra: reflexões iniciais e cauda que escurece com o tempo. */
function impulsoIgreja(ctx, seg = 4.2) {
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * seg);
  const buf = ctx.createBuffer(2, n, sr);
  const pre = Math.floor(sr * 0.022);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const a = 0.25 + 0.7 * Math.min(1, t / (seg * 0.7)); // escurece: pedra absorve agudos
      lp = (1 - a) * (Math.random() * 2 - 1) + a * lp;
      d[i] = lp * Math.exp((-6.9 * t) / seg) * (1 + a);
    }
    for (const [ms, g] of [[11, 0.5], [19, 0.36], [31, 0.3], [43, 0.22], [61, 0.18], [83, 0.12]]) {
      const i = pre + Math.floor((sr * (ms + c * 3.7)) / 1000);
      if (i < n) d[i] += g * (c ? -1 : 1);
    }
  }
  return buf;
}

export class Canto {
  constructor(ctx, destino) {
    this.ctx = ctx;
    this.ativo = false;
    this.lista = REPERTORIO.titulo;
    this.indice = 0;
    this.fimAgendado = 0;
    this.timer = null;
    this.nivel = 0.42;
    this.duck = 1;

    // saída: seco + reverberação
    this.saida = ctx.createGain();
    this.saida.gain.value = this.nivel;
    this.saida.connect(destino);
    const conv = ctx.createConvolver();
    conv.buffer = impulsoIgreja(ctx);
    const molhado = (this._molhado = ctx.createGain());
    molhado.gain.value = 0.85;
    const seco = (this._seco = ctx.createGain());
    seco.gain.value = 0.35;
    this.barramento = ctx.createGain();
    const limpa = ctx.createBiquadFilter(); // nada de grave contínuo: só a voz passa
    limpa.type = 'highpass';
    limpa.frequency.value = 120;
    limpa.Q.value = 0.6;
    this.barramento.connect(limpa);
    limpa.connect(seco).connect(this.saida);
    limpa.connect(conv).connect(molhado).connect(this.saida);

    // banco de formantes compartilhado (as vozes cantam a mesma vogal)
    this.fonte = ctx.createGain();
    this.fonte.gain.value = 0;
    this.formantes = LARGURA.map((bw, k) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = VOGAIS.a[k][0];
      f.Q.value = VOGAIS.a[k][0] / bw;
      const g = ctx.createGain();
      g.gain.value = VOGAIS.a[k][1] * GANHO_F[k];
      this.fonte.connect(f).connect(g).connect(this.barramento);
      return { f, g, bw };
    });
    // corpo da voz: um pouco do som direto, bem abafado
    const corpo = ctx.createBiquadFilter();
    corpo.type = 'lowpass';
    corpo.frequency.value = 900;
    const gCorpo = (this._gCorpo = ctx.createGain());
    gCorpo.gain.value = 0.22;
    this.fonte.connect(corpo).connect(gCorpo).connect(this.barramento);

    // sopro das consoantes
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.ruido = ctx.createBufferSource();
    this.ruido.buffer = nb;
    this.ruido.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3800;
    this.gRuido = ctx.createGain();
    this.gRuido.gain.value = 0;
    this.ruido.connect(hp).connect(this.gRuido).connect(this.barramento);
    this.ruido.start();

    // timbre glótico: série harmônica com queda 1/n^1.1 (fonte + radiação)
    const N = 36;
    const re = new Float32Array(N + 1);
    const im = new Float32Array(N + 1);
    for (let k = 1; k <= N; k++) im[k] = 1 / Math.pow(k, 1.1);
    this.onda = ctx.createPeriodicWave(re, im);
  }

  /** Escolhe o repertório: 'titulo' ou o índice do capítulo. */
  repertorio(chave) {
    const nova = REPERTORIO[chave] || REPERTORIO.titulo;
    if (nova === this.lista) return;
    this.lista = nova;
    this.indice = 0;
    if (this.ativo) this._reagendar(2.5);
  }

  /** Abaixa o coro quando há perigo por perto (0 = calmo, 1 = perseguição). */
  abafar(nivel) {
    this.duck = 1 - 0.75 * Math.min(1, Math.max(0, nivel));
    this.saida.gain.setTargetAtTime(this.nivel * this.duck, this.ctx.currentTime, 0.4);
  }

  ligar(on) {
    if (!on) { if (this.ativo) this.parar(); return; }
    if (this.ativo) return;
    this.ativo = true;
    this._reagendar(1.2);
  }

  _reagendar(espera) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._tocarPeca(), espera * 1000);
  }

  _tocarPeca() {
    if (!this.ativo) return;
    if (this.ctx.state !== 'running') { this._reagendar(1); return; }
    const peca = PECAS[this.lista[this.indice % this.lista.length]];
    this.indice++;
    this._frase(peca, 0, Math.max(this.ctx.currentTime + 0.15, this.fimAgendado));
  }

  /** Agenda uma frase por vez (poucos osciladores vivos no Android) e a seguinte pouco antes. */
  _frase(peca, i, t0) {
    if (!this.ativo) return;
    const frase = peca.frasesLidas[i];
    const t = Math.max(t0, this.ctx.currentTime + 0.1);
    if (!frase) {
      // silêncio entre as peças: o coro vem e vai, como numa igreja ao longe
      this._reagendar(t - this.ctx.currentTime + 9 + Math.random() * 10);
      return;
    }
    const fim = this._cantarFrase(frase, peca.final, t) + (frase.pausa ?? 1.1 + Math.random() * 0.6);
    this.fimAgendado = fim;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._frase(peca, i + 1, fim), Math.max(0, fim - this.ctx.currentTime - 1.2) * 1000);
  }

  /** Agenda uma frase inteira a partir do instante t0; devolve quando termina. */
  _cantarFrase(frase, final, t0) {
    const ctx = this.ctx;
    // linha do tempo das notas
    const eventos = [];
    let t = t0;
    frase.forEach((s, i) => {
      if (s.novaPalavra && i > 0) t += 0.07;
      const ultima = i === frase.length - 1;
      s.notas.forEach((n, j) => {
        const fimSil = j === s.notas.length - 1;
        let d = s.notas.length > 1 ? 0.34 : 0.46;
        if (fimSil && s.notas.length > 1) d = 0.42;
        if (ultima && fimSil) d = 1.5; // final alongado
        else if (ultima) d *= 1.25; // ritardando
        else if (s.longas) d *= s.longas[j]; // ponto e episema da partitura
        eventos.push({ t, d, f: final * Math.pow(2, n / 12), s, primeira: j === 0, ultimaDaSilaba: fimSil });
        t += d;
      });
    });
    const tFim = t;

    // vozes da schola (criadas para a frase e paradas no fim, para poupar CPU)
    const vozes = [];
    const nV = 5;
    for (let v = 0; v < nV; v++) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(this.onda);
      o.detune.value = (Math.random() * 2 - 1) * 9;
      const vib = ctx.createOscillator();
      vib.frequency.value = 4.6 + Math.random() * 0.9;
      const gv = ctx.createGain();
      gv.gain.value = 6 + Math.random() * 5; // vibrato discreto (cents)
      vib.connect(gv).connect(o.detune);
      const g = ctx.createGain();
      g.gain.value = 0.22;
      o.connect(g).connect(this.fonte);
      const atraso = Math.random() * 0.035;
      o.frequency.setValueAtTime(eventos[0].f, t0 - 0.05);
      for (const e of eventos) o.frequency.setTargetAtTime(e.f, e.t + atraso, 0.03);
      o.start(t0 - 0.05);
      vib.start(t0 - 0.05);
      o.stop(tFim + 0.6);
      vib.stop(tFim + 0.6);
      vozes.push(o, vib);
    }
    this.vozes = (this.vozes || []).filter((x) => x._fim > ctx.currentTime);
    for (const x of vozes) { x._fim = tFim + 0.6; this.vozes.push(x); }

    // envelope de volume, vogais e consoantes
    const G = this.fonte.gain;
    G.cancelScheduledValues(t0 - 0.06);
    G.setValueAtTime(0, t0 - 0.05);
    for (const e of eventos) {
      const s = e.s;
      if (e.primeira) {
        // articulação da sílaba
        if (s.ini === 'liquida') { G.setTargetAtTime(0.55, e.t, 0.02); this._vogal('m', e.t, 0.015); }
        else if (s.ini === 'estalo') { G.setTargetAtTime(0.25, e.t - 0.03, 0.01); this._ruido(e.t - 0.02, 0.025, 0.05); }
        else if (s.ini === 'sopro') { G.setTargetAtTime(0.2, e.t - 0.05, 0.012); this._ruido(e.t - 0.07, 0.09, 0.07); }
        this._vogal(s.vogal, e.t + 0.04, 0.035);
        G.setTargetAtTime(1, e.t + 0.03, e.t === t0 ? 0.09 : 0.04);
      } else {
        // nota de melisma: leve pulsação, sem nova consoante
        G.setTargetAtTime(0.82, e.t - 0.04, 0.02);
        G.setTargetAtTime(1, e.t + 0.01, 0.04);
      }
      if (e.ultimaDaSilaba) {
        const tf = e.t + e.d;
        if (s.fim === 'nasal') this._vogal('m', tf - Math.min(0.16, e.d * 0.3), 0.03);
        if (s.fim === 'sopro') this._ruido(tf - 0.08, 0.08, 0.06);
        if (s.fim === 'estalo') this._ruido(tf - 0.03, 0.02, 0.04);
      }
    }
    // final da frase: diminuendo e respiração
    G.setTargetAtTime(0, tFim - 0.45, 0.22);
    return tFim;
  }

  _vogal(v, t, tau) {
    const F = VOGAIS[v] || VOGAIS.a;
    this.formantes.forEach((fm, k) => {
      fm.f.frequency.setTargetAtTime(F[k][0], t, tau);
      fm.f.Q.setTargetAtTime(F[k][0] / fm.bw, t, tau);
      fm.g.gain.setTargetAtTime(F[k][1] * GANHO_F[k], t, tau);
    });
  }

  _ruido(t, d, vol) {
    const g = this.gRuido.gain;
    g.setTargetAtTime(vol, t, 0.008);
    g.setTargetAtTime(0, t + d, 0.015);
  }

  parar() {
    this.ativo = false;
    clearTimeout(this.timer);
    this.fonte.gain.cancelScheduledValues(this.ctx.currentTime);
    this.fonte.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    for (const x of this.vozes || []) { try { x.stop(this.ctx.currentTime + 1); } catch { /* já parada */ } }
    this.vozes = [];
    this.fimAgendado = 0;
  }
}

export const REPERTORIO_CANTO = REPERTORIO;
export const PECAS_CANTO = PECAS;
