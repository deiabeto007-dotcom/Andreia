/** Detecção de capacidades do aparelho (WebGPU, memória, armazenamento, PWA). */

let gpuInfoPromise = null;

/** @returns {Promise<{supported:boolean, vendor?:string, architecture?:string, description?:string, maxBufferMB?:number, f16?:boolean, reason?:string}>} */
export function getGpuInfo() {
  if (gpuInfoPromise) return gpuInfoPromise;
  gpuInfoPromise = (async () => {
    if (!globalThis.navigator?.gpu) return { supported: false, reason: 'no-api' };
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return { supported: false, reason: 'no-adapter' };
      const info = adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : {});
      return {
        supported: true,
        vendor: info.vendor || '',
        architecture: info.architecture || '',
        description: info.description || '',
        maxBufferMB: Math.round((adapter.limits?.maxBufferSize || 0) / (1024 * 1024)),
        f16: adapter.features?.has?.('shader-f16') || false,
      };
    } catch (e) {
      return { supported: false, reason: String(e?.message || e) };
    }
  })();
  return gpuInfoPromise;
}

export async function hasWebGPU() {
  return (await getGpuInfo()).supported;
}

export async function getStorageInfo() {
  const est = (await navigator.storage?.estimate?.().catch(() => null)) || {};
  const persisted = (await navigator.storage?.persisted?.().catch(() => false)) || false;
  return { usage: est.usage || 0, quota: est.quota || 0, persisted };
}

export async function requestPersistentStorage() {
  try { return (await navigator.storage?.persist?.()) || false; } catch { return false; }
}

export function deviceSummary() {
  const ua = navigator.userAgent || '';
  return {
    memoryGB: navigator.deviceMemory || null,
    cores: navigator.hardwareConcurrency || null,
    android: /Android/i.test(ua),
    samsungBrowser: /SamsungBrowser/i.test(ua),
    standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    online: navigator.onLine,
    crossOriginIsolated: globalThis.crossOriginIsolated === true,
  };
}

/** Lista caches de modelos baixados (Cache Storage) e tamanho aproximado. */
export async function listModelCaches() {
  if (!('caches' in globalThis)) return [];
  const names = await caches.keys();
  return names.filter((n) => !n.startsWith('faisca-shell-') && n !== 'faisca-share');
}

export async function clearModelCaches() {
  const names = await listModelCaches();
  await Promise.all(names.map((n) => caches.delete(n)));
  // WebLLM também guarda metadados em IndexedDB.
  try {
    const dbs = (await indexedDB.databases?.()) || [];
    await Promise.all(dbs.filter((d) => d.name && /webllm|tvmjs/i.test(d.name)).map((d) => new Promise((res) => {
      const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => res();
    })));
  } catch { /* ignore */ }
  return names.length;
}
