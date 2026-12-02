/**
 * Som sintetizado (Web Audio), sem arquivos: drone grave, acender, apagar, portão e ameaça.
 * Mesmo princípio da imagem: poucos elementos, contidos, cada um com um significado.
 */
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
    for (const [f, d] of [[55, -4], [82.4, 3], [110, 6]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.detune.value = d;
      o.connect(filtro);
      o.start();
    }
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
  }

  alternar(ligado) {
    this.ligado = ligado;
    if (this.mestre) this.mestre.gain.setTargetAtTime(ligado ? 0.7 : 0, this.ctx.currentTime, 0.1);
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

  ameaca(nivel) {
    if (!this.ganhoAmeaca) return;
    this.ganhoAmeaca.gain.setTargetAtTime(Math.min(1, nivel) * 0.09, this.ctx.currentTime, 0.25);
  }

  suspender() { this.ctx?.suspend?.(); }
  retomar() { this.ctx?.resume?.(); }
}
