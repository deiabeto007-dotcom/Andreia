/**
 * Banco local (IndexedDB). Substitui o histórico frágil do original, que guardava
 * apenas URLs remotas no localStorage: aqui as mídias são salvas como Blob,
 * continuam disponíveis offline e não expiram.
 */
const DB_NAME = 'faisca';
const DB_VERSION = 1;
let dbPromise = null;

function idb() { return globalThis.indexedDB; }

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = idb().open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) {
        const s = db.createObjectStore('items', { keyPath: 'id' });
        s.createIndex('createdAt', 'createdAt');
        s.createIndex('kind', 'kind');
      }
      if (!db.objectStoreNames.contains('chats')) {
        const s = db.createObjectStore('chats', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => reject(new Error('IndexedDB bloqueado por outra aba.'));
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await openDB();
  const tx = db.transaction(name, mode);
  return { tx, s: tx.objectStore(name) };
}

export function newId(prefix = 'it') {
  const rand = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${rand}`;
}

const listeners = new Set();
export function onItemsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { for (const fn of listeners) { try { fn(); } catch { /* ignore */ } } }

/* ------------------------------- Itens -------------------------------- */

/**
 * @param {{kind:'image'|'text'|'audio', blob?:Blob, thumb?:Blob, text?:string, prompt?:string, title?:string, meta?:object, source?:string}} item
 */
export async function addItem(item) {
  const record = {
    id: item.id || newId(item.kind || 'it'),
    kind: item.kind || 'image',
    createdAt: item.createdAt || Date.now(),
    title: item.title || '',
    prompt: item.prompt || '',
    text: item.text || '',
    blob: item.blob || null,
    thumb: item.thumb || null,
    meta: item.meta || {},
    source: item.source || '',
    favorite: item.favorite ? 1 : 0,
  };
  const { tx, s } = await store('items', 'readwrite');
  s.put(record);
  await done(tx);
  emit();
  return record;
}

export async function getItem(id) {
  const { s } = await store('items');
  return reqP(s.get(id));
}

/** Lista itens do mais novo para o mais antigo, com filtros opcionais. */
export async function listItems({ kind, favorite, query, limit = Infinity } = {}) {
  const { s } = await store('items');
  const q = (query || '').trim().toLowerCase();
  const out = [];
  await new Promise((resolve, reject) => {
    const cursorReq = s.index('createdAt').openCursor(null, 'prev');
    cursorReq.onsuccess = () => {
      const cur = cursorReq.result;
      if (!cur || out.length >= limit) return resolve();
      const v = cur.value;
      const okKind = !kind || kind === 'all' || v.kind === kind;
      const okFav = !favorite || v.favorite === 1;
      const okQ = !q || `${v.prompt} ${v.title} ${v.text}`.toLowerCase().includes(q);
      if (okKind && okFav && okQ) out.push(v);
      cur.continue();
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });
  return out;
}

export async function updateItem(id, patch) {
  const { tx, s } = await store('items', 'readwrite');
  const current = await reqP(s.get(id));
  if (!current) throw new Error('Item não encontrado');
  const next = { ...current, ...patch, id };
  if ('favorite' in patch) next.favorite = patch.favorite ? 1 : 0;
  s.put(next);
  await done(tx);
  emit();
  return next;
}

export async function deleteItem(id) {
  const { tx, s } = await store('items', 'readwrite');
  s.delete(id);
  await done(tx);
  emit();
}

export async function clearItems() {
  const { tx, s } = await store('items', 'readwrite');
  s.clear();
  await done(tx);
  emit();
}

export async function countItems() {
  const { s } = await store('items');
  return reqP(s.count());
}

/* ------------------------------- Conversas ----------------------------- */

export async function saveChat(chat) {
  const record = { ...chat, id: chat.id || newId('chat'), updatedAt: Date.now() };
  const { tx, s } = await store('chats', 'readwrite');
  s.put(record);
  await done(tx);
  return record;
}

export async function getChat(id) {
  const { s } = await store('chats');
  return reqP(s.get(id));
}

export async function listChats() {
  const { s } = await store('chats');
  const all = await reqP(s.getAll());
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteChat(id) {
  const { tx, s } = await store('chats', 'readwrite');
  s.delete(id);
  await done(tx);
}

export async function clearChats() {
  const { tx, s } = await store('chats', 'readwrite');
  s.clear();
  await done(tx);
}

/* --------------------------- Backup (exportar) ------------------------- */

async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) bin += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  return btoa(bin);
}

function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Gera um backup JSON (mídias em base64) de toda a galeria e conversas. */
export async function exportBackup() {
  const items = await listItems();
  const chats = await listChats();
  const outItems = [];
  for (const it of items) {
    const copy = { ...it, blob: null, thumb: null };
    if (it.blob) copy.blob = { type: it.blob.type, data: await blobToBase64(it.blob) };
    if (it.thumb) copy.thumb = { type: it.thumb.type, data: await blobToBase64(it.thumb) };
    outItems.push(copy);
  }
  return { app: 'faisca', format: 1, exportedAt: new Date().toISOString(), items: outItems, chats };
}

/** Importa um backup. Retorna quantos itens/conversas foram restaurados. */
export async function importBackup(data) {
  if (!data || data.app !== 'faisca' || !Array.isArray(data.items)) throw new Error('Arquivo de backup inválido.');
  let items = 0;
  let chats = 0;
  for (const raw of data.items) {
    if (!raw || typeof raw.id !== 'string') continue;
    const rec = { ...raw };
    rec.blob = raw.blob?.data ? base64ToBlob(raw.blob.data, raw.blob.type) : null;
    rec.thumb = raw.thumb?.data ? base64ToBlob(raw.thumb.data, raw.thumb.type) : null;
    await addItem(rec);
    items++;
  }
  for (const c of data.chats || []) {
    if (!c || typeof c.id !== 'string' || !Array.isArray(c.messages)) continue;
    const { tx, s } = await store('chats', 'readwrite');
    s.put(c);
    await done(tx);
    chats++;
  }
  return { items, chats };
}

/** Somente para testes. */
export function _resetConnection() { dbPromise = null; }
