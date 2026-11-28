/**
 * RPC simples entre a interface e os Web Workers de IA. Os modelos rodam fora
 * da thread principal, então a interface não trava durante downloads/inferência.
 */

/** Lado da página. `factory` cria o Worker (precisa ser `new Worker(new URL(...))` literal). */
export function createWorkerClient(factory) {
  let worker = null;
  let seq = 0;
  const pending = new Map();

  function failAll(err) {
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  }

  function ensure() {
    if (worker) return worker;
    worker = factory();
    worker.onmessage = (e) => {
      const { id, type, payload } = e.data || {};
      const p = pending.get(id);
      if (!p) return;
      if (type === 'progress') p.onProgress?.(payload);
      else if (type === 'result') { pending.delete(id); p.resolve(payload); }
      else if (type === 'error') { pending.delete(id); p.reject(Object.assign(new Error(payload?.message || 'Erro no worker'), { code: payload?.code })); }
    };
    worker.onerror = (e) => {
      failAll(new Error(e.message || 'O worker de IA falhou (memória insuficiente?).'));
      worker?.terminate();
      worker = null;
    };
    return worker;
  }

  const client = {
    call(method, args = {}, { onProgress, transfer = [], signal } = {}) {
      const w = ensure();
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject, onProgress });
        if (signal) {
          if (signal.aborted) { pending.delete(id); reject(new DOMException('Cancelado', 'AbortError')); return; }
          signal.addEventListener('abort', () => {
            if (!pending.has(id)) return;
            // Não há como interromper uma inferência WASM/WebGPU em andamento:
            // o worker é encerrado e recriado na próxima chamada.
            client.terminate();
            reject(new DOMException('Cancelado', 'AbortError'));
          }, { once: true });
        }
        w.postMessage({ id, method, args }, transfer);
      });
    },
    terminate() {
      worker?.terminate();
      worker = null;
      failAll(new DOMException('Cancelado', 'AbortError'));
    },
    get alive() { return !!worker; },
  };
  return client;
}

/** Lado do worker. */
export function exposeWorker(handlers) {
  self.onmessage = async (e) => {
    const { id, method, args } = e.data || {};
    const progress = (payload) => self.postMessage({ id, type: 'progress', payload });
    try {
      const fn = handlers[method];
      if (!fn) throw new Error(`Método desconhecido: ${method}`);
      const out = await fn(args, { progress });
      const transfer = out?.__transfer || [];
      if (out && out.__transfer) delete out.__transfer;
      self.postMessage({ id, type: 'result', payload: out }, transfer);
    } catch (err) {
      self.postMessage({ id, type: 'error', payload: { message: String(err?.message || err), code: err?.code } });
    }
  };
}
