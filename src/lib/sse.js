/**
 * Leitor de Server-Sent Events para APIs compatíveis com OpenAI
 * (Ollama, llama.cpp server, LM Studio, Pollinations).
 */

/**
 * Divide um buffer SSE em eventos completos.
 * @returns {{events:string[], rest:string}}
 */
export function splitSseBuffer(buffer) {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const parts = normalized.split('\n\n');
  const rest = parts.pop() ?? '';
  const events = [];
  for (const part of parts) {
    const data = part.split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n');
    if (data) events.push(data);
  }
  return { events, rest };
}

/** Extrai o texto incremental de um chunk de chat.completions. */
export function extractDelta(json) {
  const choice = json?.choices?.[0];
  if (!choice) return json?.message?.content ?? ''; // formato nativo do Ollama
  return choice.delta?.content ?? choice.message?.content ?? choice.text ?? '';
}

/**
 * Lê uma resposta em streaming e chama onToken para cada trecho de texto.
 * Também aceita respostas não-streaming (JSON único) como fallback.
 * @returns {Promise<string>} texto completo
 */
export async function readChatStream(response, onToken) {
  const type = response.headers.get('content-type') || '';
  if (!type.includes('event-stream') && !type.includes('ndjson')) {
    const raw = await response.text();
    let text = raw;
    try { text = extractDelta(JSON.parse(raw)) || raw; } catch { /* texto puro */ }
    onToken?.(text);
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  const handle = (data) => {
    if (data.trim() === '[DONE]') return;
    try {
      const piece = extractDelta(JSON.parse(data));
      if (piece) { full += piece; onToken?.(piece); }
    } catch { /* linha parcial/ignorada */ }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    if (type.includes('ndjson')) {
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      lines.filter(Boolean).forEach(handle);
    } else {
      const { events, rest } = splitSseBuffer(buffer);
      buffer = rest;
      events.forEach(handle);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    if (type.includes('ndjson')) handle(buffer.trim());
    else splitSseBuffer(`${buffer}\n\n`).events.forEach(handle);
  }
  return full;
}
