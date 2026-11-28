import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';

// localStorage mínimo para o módulo de configurações
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const db = await import('../../src/core/db.js');
const settings = await import('../../src/core/settings.js');

beforeEach(async () => { await db.clearItems(); await db.clearChats(); });

test('galeria: adicionar, listar, filtrar, favoritar e apagar', async () => {
  const a = await db.addItem({ kind: 'image', prompt: 'um gato astronauta', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }) });
  await new Promise((r) => setTimeout(r, 2));
  await db.addItem({ kind: 'text', text: 'transcrição de reunião', title: 'Reunião' });
  assert.equal(await db.countItems(), 2);
  const all = await db.listItems();
  assert.equal(all[0].kind, 'text'); // mais recente primeiro
  assert.equal((await db.listItems({ kind: 'image' })).length, 1);
  assert.equal((await db.listItems({ query: 'ASTRONAUTA' })).length, 1);
  await db.updateItem(a.id, { favorite: true });
  assert.equal((await db.listItems({ favorite: true }))[0].id, a.id);
  const got = await db.getItem(a.id);
  assert.equal(got.blob.size, 3);
  await db.deleteItem(a.id);
  assert.equal(await db.countItems(), 1);
});

test('backup exporta e importa mídias e conversas', async () => {
  await db.addItem({ kind: 'image', prompt: 'p', blob: new Blob([new Uint8Array([9, 8, 7, 6])], { type: 'image/png' }) });
  await db.saveChat({ title: 'Oi', messages: [{ role: 'user', content: 'olá' }] });
  const backup = JSON.parse(JSON.stringify(await db.exportBackup()));
  assert.equal(backup.items.length, 1);
  await db.clearItems();
  await db.clearChats();
  const res = await db.importBackup(backup);
  assert.deepEqual(res, { items: 1, chats: 1 });
  const [item] = await db.listItems();
  assert.deepEqual(Array.from(new Uint8Array(await item.blob.arrayBuffer())), [9, 8, 7, 6]);
  assert.equal((await db.listChats())[0].title, 'Oi');
  await assert.rejects(() => db.importBackup({ app: 'outro' }), /inválido/);
});

test('configurações: padrões, tipos e persistência', () => {
  settings.reset();
  assert.equal(settings.get('imageEngine'), 'pollinations');
  settings.set({ theme: 'dark', temperature: 0.3, desconhecida: 1, autoSave: 'sim' });
  assert.equal(settings.get('theme'), 'dark');
  assert.equal(settings.get('temperature'), 0.3);
  assert.equal(settings.get('autoSave'), true); // tipo errado é ignorado
  assert.equal('desconhecida' in settings.getSettings(), false);
  settings._reload();
  assert.equal(settings.get('theme'), 'dark');
  assert.deepEqual(settings.sanitize(null), {});
});
