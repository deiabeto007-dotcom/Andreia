/** Utilidades do chat (testáveis sem navegador). */

/**
 * Mantém as mensagens mais recentes que cabem no orçamento de caracteres,
 * preservando sempre a mensagem de sistema e a última do usuário.
 */
export function trimHistory(messages, maxChars = 9000) {
  const system = messages.filter((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system');
  const out = [];
  let used = system.reduce((a, m) => a + m.content.length, 0);
  for (let i = rest.length - 1; i >= 0; i--) {
    const m = rest[i];
    if (out.length && used + m.content.length > maxChars) break;
    out.unshift(m);
    used += m.content.length;
  }
  while (out.length && out[0].role === 'assistant') out.shift(); // começa sempre por "user"
  return [...system, ...out];
}

export function chatTitle(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > 48 ? `${clean.slice(0, 47)}…` : clean || 'Nova conversa';
}
