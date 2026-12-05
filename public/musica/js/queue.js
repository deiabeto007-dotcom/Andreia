/**
 * Fila de reprodução (lógica pura, sem áudio — testável em Node).
 * `items` guarda as faixas na ordem em que entraram; `order` é a ordem de
 * reprodução (igual a `items` ou embaralhada) e `pos` aponta para a atual.
 */

export function shuffled(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const range = (n) => Array.from({ length: n }, (_, i) => i);

export class Queue {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.items = [];
    this.order = [];
    this.pos = -1;
    this.shuffle = false;
    this.repeat = 'off'; // 'off' | 'all' | 'one'
  }

  get length() { return this.items.length; }
  /** Índice (em `items`) da faixa atual, ou -1. */
  get index() { return this.pos >= 0 ? this.order[this.pos] : -1; }
  get current() { return this.pos >= 0 ? this.items[this.order[this.pos]] ?? null : null; }

  /** Troca a fila inteira e começa em `start`. */
  set(items, start = 0) {
    this.items = items.slice();
    this.#rebuild(Math.min(Math.max(start, 0), this.items.length - 1));
    return this.current;
  }

  #rebuild(currentIndex) {
    const n = this.items.length;
    if (!n || currentIndex < 0) { this.order = range(n); this.pos = n ? 0 : -1; return; }
    if (this.shuffle) {
      const rest = shuffled(range(n).filter((i) => i !== currentIndex), this.rand);
      this.order = [currentIndex, ...rest];
      this.pos = 0;
    } else {
      this.order = range(n);
      this.pos = currentIndex;
    }
  }

  setShuffle(on) {
    this.shuffle = !!on;
    this.#rebuild(this.index);
  }

  cycleRepeat() {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    return this.repeat;
  }

  /**
   * Avança. `auto` = fim natural da faixa (respeita "repetir uma").
   * Retorna a nova faixa atual, ou null se a fila acabou.
   */
  next(auto = false) {
    if (!this.items.length) return null;
    if (auto && this.repeat === 'one') return this.current;
    if (this.pos < this.order.length - 1) { this.pos++; return this.current; }
    if (this.repeat !== 'off') {
      if (this.shuffle) this.order = shuffled(range(this.items.length), this.rand);
      this.pos = 0;
      return this.current;
    }
    return null;
  }

  /** Volta uma faixa (no início, com repetição, vai para o fim). */
  prev() {
    if (!this.items.length) return null;
    if (this.pos > 0) { this.pos--; return this.current; }
    if (this.repeat !== 'off') { this.pos = this.order.length - 1; return this.current; }
    return this.current;
  }

  hasNext() {
    return this.items.length > 0 && (this.pos < this.order.length - 1 || this.repeat !== 'off');
  }

  /** Pula para a faixa de índice `index` (em `items`). */
  jumpTo(index) {
    const p = this.order.indexOf(index);
    if (p < 0) return null;
    this.pos = p;
    return this.current;
  }

  /** Acrescenta ao fim da fila. */
  add(items) {
    const list = Array.isArray(items) ? items : [items];
    for (const it of list) {
      this.items.push(it);
      this.order.push(this.items.length - 1);
    }
    if (this.pos < 0 && this.items.length) this.pos = 0;
  }

  /** Coloca para tocar logo depois da atual. */
  playNext(item) {
    this.items.push(item);
    const idx = this.items.length - 1;
    if (this.pos < 0) { this.order.push(idx); this.pos = 0; return; }
    this.order.splice(this.pos + 1, 0, idx);
  }

  /** Remove a faixa de índice `index` (não remove a atual). */
  remove(index) {
    if (index < 0 || index >= this.items.length || index === this.index) return false;
    const p = this.order.indexOf(index);
    this.items.splice(index, 1);
    this.order.splice(p, 1);
    this.order = this.order.map((i) => (i > index ? i - 1 : i));
    if (p < this.pos) this.pos--;
    return true;
  }

  /** Próximas faixas, na ordem em que vão tocar. */
  upcoming() {
    return this.order.slice(this.pos + 1).map((i) => ({ item: this.items[i], index: i }));
  }

  /** Mantém só a atual e as próximas `keep` (para a fila não crescer sem fim). */
  trimHistory(maxBefore = 50) {
    if (this.pos <= maxBefore) return;
    const drop = this.order.slice(0, this.pos - maxBefore);
    const keepIdx = this.order.slice(this.pos - maxBefore);
    const map = new Map();
    const items = [];
    for (let i = 0; i < this.items.length; i++) {
      if (drop.includes(i)) continue;
      map.set(i, items.length);
      items.push(this.items[i]);
    }
    this.items = items;
    this.order = keepIdx.map((i) => map.get(i));
    this.pos = maxBefore;
  }

  toJSON() {
    return { items: this.items, order: this.order, pos: this.pos, shuffle: this.shuffle, repeat: this.repeat };
  }

  restore(data) {
    if (!data || !Array.isArray(data.items)) return;
    const n = data.items.length;
    const order = Array.isArray(data.order) && data.order.length === n
      && data.order.every((i) => Number.isInteger(i) && i >= 0 && i < n) ? data.order : range(n);
    this.items = data.items;
    this.order = order;
    this.pos = Number.isInteger(data.pos) && data.pos >= 0 && data.pos < n ? data.pos : (n ? 0 : -1);
    this.shuffle = !!data.shuffle;
    this.repeat = ['off', 'all', 'one'].includes(data.repeat) ? data.repeat : 'off';
  }
}
