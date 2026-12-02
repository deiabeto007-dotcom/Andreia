/**
 * Entrada unificada: teclado (WASD/setas), toque/mouse (joystick na tela) e gamepad.
 * No celular o joystick fica sempre visível no canto esquerdo; encostar o polegar
 * em qualquer ponto da metade esquerda traz o joystick para baixo do dedo.
 * Câmera sem giro: direita da tela = +x, baixo da tela = +z.
 */
export class Entrada {
  constructor(superficie, elJoystick) {
    this.teclas = new Set();
    this.ponteiro = null; // { id, ox, oy, x, y }
    this.el = elJoystick;
    this.raioJoy = 56; // px CSS para velocidade máxima
    this.ativo = true;
    this.botaoAcao = false;
    this.controlesNaTela = false; // joystick em repouso visível
    this.emRepouso = false;
    addEventListener('resize', () => this.repouso(this.emRepouso));

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.teclas.add(e.code);
    });
    addEventListener('keyup', (e) => this.teclas.delete(e.code));
    addEventListener('blur', () => this.teclas.clear());

    // câmera: arrastar o lado direito (toque) ou o botão direito do mouse gira a câmera
    this.arrasto = null; // { id, x }
    this.dYaw = 0;
    superficie.addEventListener('contextmenu', (e) => e.preventDefault());
    superficie.addEventListener('pointerdown', (e) => {
      const ladoDireito = this.controlesNaTela && e.pointerType !== 'mouse' && e.clientX > innerWidth * 0.55;
      if (ladoDireito || (e.pointerType === 'mouse' && e.button === 2)) {
        if (this.arrasto) return;
        e.preventDefault();
        try { superficie.setPointerCapture?.(e.pointerId); } catch { /* ok */ }
        this.arrasto = { id: e.pointerId, x: e.clientX };
        return;
      }
      if (this.ponteiro) return; // aceito mesmo inativo: o gesto vale assim que o controle é liberado
      e.preventDefault();
      try { superficie.setPointerCapture?.(e.pointerId); } catch { /* ponteiro já solto */ }
      this.ponteiro = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
      this.mostrarJoy();
    });
    superficie.addEventListener('pointermove', (e) => {
      if (this.arrasto && e.pointerId === this.arrasto.id) {
        this.dYaw -= (e.clientX - this.arrasto.x) * 0.0075;
        this.arrasto.x = e.clientX;
        return;
      }
      if (!this.ponteiro || e.pointerId !== this.ponteiro.id) return;
      this.ponteiro.x = e.clientX;
      this.ponteiro.y = e.clientY;
      // origem "segue" o dedo quando passa do raio: evita ter que voltar ao centro
      const dx = this.ponteiro.x - this.ponteiro.ox;
      const dy = this.ponteiro.y - this.ponteiro.oy;
      const d = Math.hypot(dx, dy);
      if (d > this.raioJoy * 1.4) {
        const k = (d - this.raioJoy * 1.4) / d;
        this.ponteiro.ox += dx * k;
        this.ponteiro.oy += dy * k;
      }
      this.mostrarJoy();
    });
    const soltar = (e) => {
      if (this.arrasto && e.pointerId === this.arrasto.id) { this.arrasto = null; return; }
      if (!this.ponteiro || e.pointerId !== this.ponteiro.id) return;
      this.ponteiro = null;
      this.repouso(this.emRepouso);
    };
    superficie.addEventListener('pointerup', soltar);
    superficie.addEventListener('pointercancel', soltar);
  }

  /** Giro de câmera acumulado desde a última leitura (radianos), incluindo teclas Q/R e o direcional direito do gamepad. */
  lerGiro(dt) {
    let g = this.dYaw;
    this.dYaw = 0;
    if (this.teclas.has('KeyQ')) g += 2.2 * dt;
    if (this.teclas.has('KeyR')) g -= 2.2 * dt;
    const gp = (navigator.getGamepads?.() || []).find(Boolean);
    const ax = gp?.axes?.[2] || 0;
    if (Math.abs(ax) > 0.2) g -= ax * 2.4 * dt;
    return g;
  }

  mostrarJoy() {
    const p = this.ponteiro;
    if (!p) return;
    this.el.hidden = false;
    this.el.classList.add('ativo');
    this.el.style.transform = `translate(${p.ox}px, ${p.oy}px)`;
    const dx = p.x - p.ox;
    const dy = p.y - p.oy;
    const d = Math.hypot(dx, dy);
    const k = d > this.raioJoy ? this.raioJoy / d : 1;
    this.el.firstElementChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }

  /** Mostra (ou esconde) o joystick parado na posição de descanso, canto inferior esquerdo. */
  repouso(mostrar) {
    this.emRepouso = mostrar;
    if (this.ponteiro) return;
    const ok = mostrar && this.controlesNaTela;
    this.el.hidden = !ok;
    this.el.classList.remove('ativo');
    if (!ok) return;
    if (!this.sonda) {
      // mede as áreas seguras do aparelho (notch, barra de gestos)
      this.sonda = document.createElement('div');
      this.sonda.style.cssText = 'position:fixed;left:0;bottom:0;width:env(safe-area-inset-left,0px);height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden';
      document.body.appendChild(this.sonda);
    }
    const segE = this.sonda.offsetWidth;
    const segB = this.sonda.offsetHeight;
    const x = 28 + 64 + segE;
    const y = innerHeight - (34 + 64 + segB);
    this.el.style.transform = `translate(${x}px, ${y}px)`;
    this.el.firstElementChild.style.transform = 'translate(0px, 0px)';
  }

  soltarTudo() {
    this.teclas.clear();
    this.ponteiro = null;
    this.arrasto = null;
    this.dYaw = 0;
    this.botaoAcao = false;
    this.repouso(false);
  }

  /** Vetor de movimento {x, z} com magnitude 0..1. */
  ler() {
    let x = 0;
    let z = 0;
    const t = this.teclas;
    if (t.has('KeyA') || t.has('ArrowLeft')) x -= 1;
    if (t.has('KeyD') || t.has('ArrowRight')) x += 1;
    if (t.has('KeyW') || t.has('ArrowUp')) z -= 1;
    if (t.has('KeyS') || t.has('ArrowDown')) z += 1;
    let m = Math.hypot(x, z);
    if (m > 0) { x /= m; z /= m; }

    if (this.ponteiro) {
      const dx = this.ponteiro.x - this.ponteiro.ox;
      const dy = this.ponteiro.y - this.ponteiro.oy;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        const mag = Math.min(1, (d - 6) / (this.raioJoy - 6));
        x = (dx / d) * mag;
        z = (dy / d) * mag;
      }
    }

    const pads = navigator.getGamepads?.() || [];
    for (const gp of pads) {
      if (!gp) continue;
      const ax = gp.axes[0] || 0;
      const az = gp.axes[1] || 0;
      m = Math.hypot(ax, az);
      if (m > 0.2) {
        const mag = Math.min(1, (m - 0.2) / 0.8);
        x = (ax / m) * mag;
        z = (az / m) * mag;
      }
      break;
    }
    return { x, z };
  }

  /** Ação mantida pressionada (teclado, botão de toque ou gamepad A). */
  acaoSegurada() {
    if (this.botaoAcao || this.teclas.has('KeyE') || this.teclas.has('Space')) return true;
    const gp = (navigator.getGamepads?.() || []).find(Boolean);
    return !!gp?.buttons?.[0]?.pressed;
  }

  /** Bordas de botões do gamepad: A = ação, B = esquiva, Y = furtivo. */
  botoesGamepad() {
    const gp = (navigator.getGamepads?.() || []).find(Boolean);
    const ant = this._gpAntes || [];
    const agora = [0, 1, 3].map((i) => !!gp?.buttons?.[i]?.pressed);
    this._gpAntes = agora;
    return { acao: agora[0] && !ant[0], esquiva: agora[1] && !ant[1], furtivo: agora[2] && !ant[2] };
  }

  /** Botão de pausa do gamepad (Start). */
  pausaGamepad() {
    const gp = (navigator.getGamepads?.() || []).find(Boolean);
    const agora = !!gp?.buttons?.[9]?.pressed;
    const borda = agora && !this._startAntes;
    this._startAntes = agora;
    return borda;
  }
}
