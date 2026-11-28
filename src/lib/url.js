/** Validação dos endereços de servidores configurados pelo usuário. */

/**
 * Normaliza e valida uma URL base. Aceita HTTPS em qualquer host e HTTP
 * apenas para localhost/127.0.0.1 (o navegador bloqueia HTTP de rede local
 * em páginas HTTPS — "conteúdo misto").
 * @returns {{ok:true, url:string} | {ok:false, reason:string}}
 */
export function validateEndpoint(input) {
  let u;
  try { u = new URL(String(input || '').trim()); } catch { return { ok: false, reason: 'invalid' }; }
  if (u.username || u.password) return { ok: false, reason: 'credentials' };
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol === 'https:' || (u.protocol === 'http:' && local)) {
    return { ok: true, url: u.href.replace(/\/+$/, '') };
  }
  if (u.protocol === 'http:') return { ok: false, reason: 'insecure' };
  return { ok: false, reason: 'protocol' };
}

export function joinUrl(base, path) {
  return `${String(base).replace(/\/+$/, '')}/${String(path).replace(/^\/+/, '')}`;
}
