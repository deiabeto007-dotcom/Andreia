/**
 * Som sintetizado (Web Audio), sem arquivos: coro em estilo gregoriano, bordão grave, acender,
 * apagar, portão e ameaça.
 * Mesmo princípio da imagem: poucos elementos, contidos, cada um com um significado.
 */
import { Canto } from './canto.js';

export class Som {
  constructor() {
    this.ctx = null;
    this.ligado = true;
  }

  iniciar() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.mestre = ctx.createGain();
    this.mestre.gain.value = this.ligado ? 0.7 : 0;
    this.mestre.connect(ctx.destination);

    // drone: quinta grave, filtrada, com respiração lenta
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = 380;
    const ganhoDrone = ctx.createGain();
    ganhoDrone.gain.value = 0.05;
    filtro.connect(ganhoDrone).connect(this.mestre);
    // bordão afinado na final do modo do canto (Ré): oitava abaixo, quinta e final
    this.bordao = [[0.5, -4], [0.75, 3], [1, 6]].map(([m, d]) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 146.83 * m;
      o.detune.value = d;
      o.connect(filtro);
      o.start();
      o._mult = m;
      return o;
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.02;
    lfo.connect(lfoG).connect(ganhoDrone.gain);
    lfo.start();

    // ameaça: rumor grave cujo volume segue a proximidade das sombras
    const ru = ctx.createOscillator();
    ru.type = 'sawtooth';
    ru.frequency.value = 41;
    const ruF = ctx.createBiquadFilter();
    ruF.type = 'lowpass';
    ruF.frequency.value = 140;
    this.ganhoAmeaca = ctx.createGain();
    this.ganhoAmeaca.gain.value = 0;
    ru.connect(ruF).connect(this.ganhoAmeaca).connect(this.mestre);
    ru.start();

    // coro em estilo gregoriano
    this.canto = new Canto(ctx, this.mestre);
    if (this._repertorio != null) this.canto.repertorio(this._repertorio);
    this.canto.ligar(this.ligado);
  }

  /** Repertório do coro: 'titulo' ou o índice do capítulo. */
  musica(chave) {
    this._repertorio = chave;
    if (!this.canto) return;
    this.canto.repertorio(chave);
    const f = this.canto.finalAtual;
    for (const o of this.bordao) o.frequency.setTargetAtTime(f * o._mult, this.ctx.currentTime, 2);
  }

  alternar(ligado) {
    this.ligado = ligado;
    if (this.mestre) this.mestre.gain.setTargetAtTime(ligado ? 0.7 : 0, this.ctx.currentTime, 0.1);
    this.canto?.ligar(ligado);
  }

  _tom(f0, f1, dur, vol, tipo = 'sine') {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = tipo;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.12, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.mestre);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _sopro(dur, vol, freq) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const dados = buf.getChannelData(0);
    for (let i = 0; i < dados.length; i++) dados[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.mestre);
    src.start(t);
  }

  acender() {
    this._sopro(0.7, 0.18, 900);
    this._tom(196, 392, 0.9, 0.08);
    setTimeout(() => this._tom(293.7, 293.7, 1.4, 0.05), 180);
  }

  apagar() {
    this._sopro(0.9, 0.12, 400);
    this._tom(220, 55, 1.4, 0.09, 'triangle');
  }

  portao() {
    this._tom(70, 48, 2.2, 0.22);
    this._sopro(1.8, 0.1, 160);
    setTimeout(() => this._tom(146.8, 146.8, 2.5, 0.05), 400);
  }

  vitoria() {
    [261.6, 329.6, 392, 523.3].forEach((f, i) => setTimeout(() => this._tom(f, f, 2.2, 0.05), i * 260));
  }

  chegada() {
    this._sopro(1.6, 0.16, 1200);
    this._tom(110, 440, 1.8, 0.07);
    setTimeout(() => this._tom(659.3, 659.3, 1.6, 0.03), 600);
  }

  multidao() {
    // murmúrio de multidão: ruído filtrado em várias bandas
    for (const f of [380, 620, 900]) this._sopro(2.6, 0.05, f);
  }

  golpeAr() { this._sopro(0.16, 0.06, 1500); }
  golpe() { this._tom(140, 60, 0.18, 0.18, 'triangle'); this._sopro(0.12, 0.08, 500); }
  derrubar() { this._tom(90, 40, 0.5, 0.2); this._sopro(0.4, 0.07, 220); }
  dano() { this._tom(220, 110, 0.25, 0.12, 'sawtooth'); }
  esquiva() { this._sopro(0.22, 0.07, 2200); }
  alerta() { this._tom(587.3, 587.3, 0.25, 0.07, 'square'); setTimeout(() => this._tom(784, 784, 0.35, 0.06, 'square'), 140); }
  pista() { this._tom(523.3, 523.3, 0.5, 0.04); setTimeout(() => this._tom(784, 784, 0.8, 0.035), 120); }
  objetivo() { this._tom(392, 392, 0.6, 0.03); }
  terremoto() { this._tom(45, 30, 3, 0.3); this._sopro(2.8, 0.14, 90); }

  galo() {
    // canto do galo estilizado: três subidas e uma descida longa
    const notas = [[520, 880, 0.18], [700, 1000, 0.2], [880, 1180, 0.32], [1180, 760, 0.7]];
    let t = 0;
    for (const [a, b, d] of notas) {
      setTimeout(() => this._tom(a, b, d, 0.07, 'sawtooth'), t * 1000);
      t += d * 0.85;
    }
  }

  ameaca(nivel) {
    if (!this.ganhoAmeaca) return;
    this.ganhoAmeaca.gain.setTargetAtTime(Math.min(1, nivel) * 0.09, this.ctx.currentTime, 0.25);
    this.canto?.abafar(nivel);
  }

  suspender() { this.ctx?.suspend?.(); }
  retomar() { this.ctx?.resume?.(); }
}
