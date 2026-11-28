/** Utilitários de arquivos: baixar, compartilhar (Android), escolher arquivos. */

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function extFromType(type = '') {
  if (type.includes('png')) return 'png';
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg';
  if (type.includes('webp')) return 'webp';
  if (type.includes('gif')) return 'gif';
  if (type.includes('wav')) return 'wav';
  if (type.includes('webm')) return 'webm';
  if (type.includes('mpeg')) return 'mp3';
  if (type.includes('json')) return 'json';
  if (type.startsWith('text/')) return 'txt';
  return 'bin';
}

/** Nome de arquivo seguro a partir de um texto livre. */
export function safeFileName(text, ext) {
  const base = String(text || 'faisca')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .toLowerCase().slice(0, 48) || 'faisca';
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return `faisca-${base}-${stamp}.${ext}`;
}

export function canShareFiles(files) {
  try { return !!navigator.canShare && navigator.canShare({ files }); } catch { return false; }
}

/**
 * Compartilha via menu nativo do Android. Retorna false se não suportado.
 * @returns {Promise<boolean>}
 */
export async function shareBlob(blob, filename, text = '') {
  const file = new File([blob], filename, { type: blob.type });
  if (canShareFiles([file])) {
    try {
      await navigator.share({ files: [file], title: 'Faísca', text });
      return true;
    } catch (e) {
      if (e?.name === 'AbortError') return true;
      throw e;
    }
  }
  return false;
}

export async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return true; } catch (e) { if (e?.name === 'AbortError') return true; }
  }
  return false;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/**
 * Abre o seletor de arquivos do sistema.
 * @param {{accept?:string, multiple?:boolean, capture?:string}} opts
 * @returns {Promise<File[]>}
 */
export function pickFiles({ accept = '*/*', multiple = false, capture } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    if (capture) input.setAttribute('capture', capture);
    input.style.display = 'none';
    input.addEventListener('change', () => { resolve([...(input.files || [])]); input.remove(); });
    input.addEventListener('cancel', () => { resolve([]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

/** Lê arquivos recebidos via "Compartilhar" do Android (share target). */
export async function takeSharedFiles() {
  if (!('caches' in globalThis)) return { files: [], text: '' };
  const cache = await caches.open('faisca-share');
  const keys = await cache.keys();
  const files = [];
  let text = '';
  for (const req of keys) {
    const res = await cache.match(req);
    if (!res) continue;
    if (req.url.endsWith('/text')) text = await res.text();
    else {
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get('x-file-name') || 'arquivo');
      files.push(new File([blob], name, { type: blob.type }));
    }
    await cache.delete(req);
  }
  return { files, text };
}
