/**
 * Galeria e ajustes, guardados só no aparelho (IndexedDB + localStorage).
 * Cada item: { id, title, kind, created, glb: Blob, thumb: Blob, meta }.
 */

const DB_NAME = 'faisca-3d';
const STORE = 'models';
let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('created', 'created');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Sem espaço para salvar no aparelho.'));
  });
}

export const gallery = {
  async add(item) {
    const full = { id: crypto.randomUUID(), created: Date.now(), ...item };
    await tx('readwrite', (s) => s.put(full));
    return full;
  },
  async update(id, patch) {
    const cur = await this.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    await tx('readwrite', (s) => s.put(next));
    return next;
  },
  get: (id) => tx('readonly', (s) => s.get(id)),
  async list() {
    const all = (await tx('readonly', (s) => s.getAll())) || [];
    return all.sort((a, b) => b.created - a.created);
  },
  remove: (id) => tx('readwrite', (s) => s.delete(id)),
  clear: () => tx('readwrite', (s) => s.clear()),
};

const SETTINGS_KEY = 'faisca3d:settings';
const DEFAULTS = {
  hfToken: '',
  hordeKey: '',
  cloudEngine: 'trellis',
  spaces: {},
  printSize: 80,
};

export function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}
