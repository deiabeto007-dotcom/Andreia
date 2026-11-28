import { h, icon, render, button, iconButton, autoGrow, field, select, progressBar, segmented } from '../core/dom.js';
import { t, timeAgo } from '../core/i18n.js';
import { getSettings, set } from '../core/settings.js';
import { saveChat, listChats, deleteChat, getChat, addItem } from '../core/db.js';
import { sendTo, takeIntent } from '../core/router.js';
import { copyText, shareText } from '../core/files.js';
import { toast } from '../ui/toast.js';
import { openModal, confirmDialog } from '../ui/modal.js';
import { renderMarkdown } from '../lib/markdown.js';
import { trimHistory, chatTitle } from '../lib/chat-utils.js';
import { chat, stripThinking, WEBLLM_MODELS, SYSTEM_PRESETS, isWebLLMCached, webllmLoadedModel, listHordeTextModels, normalizeChatEngine } from '../providers/text.js';

const SUGGESTIONS = ['chat.s1', 'chat.s2', 'chat.s3', 'chat.s4'];

function engineLabel(s) {
  if (s.chatEngine === 'webllm') return (WEBLLM_MODELS.find((m) => m.id === s.webllmModel)?.label || s.webllmModel).split(' (')[0];
  if (s.chatEngine === 'openai') return s.openaiModel || t('engine.server');
  return t('engine.cloud');
}

export function createPage() {
  let conv = newConversation();
  let controller = null;

  function newConversation() {
    return { id: null, title: '', messages: [], createdAt: Date.now() };
  }

  /* ------------------------------ Cabeçalho ----------------------------- */
  const titleEl = h('strong', { class: 'chat-title' });
  const engineBtn = h('button', { type: 'button', class: 'chip', onclick: openEngineSheet });
  const head = h('div', { class: 'chat-head' },
    h('div', { class: 'row nowrap grow' }, iconButton('history', t('chat.history'), openHistory), titleEl),
    engineBtn,
    iconButton('plus', t('chat.new'), () => { if (!controller) loadConversation(newConversation()); }));

  /* ------------------------------ Mensagens ----------------------------- */
  const list = h('div', { class: 'chat-list', role: 'log', 'aria-live': 'polite' });
  const loadCard = h('div', { class: 'progress-card', hidden: true });
  const loadBar = progressBar();
  const loadText = h('span');
  loadCard.append(h('div', { class: 'row between' }, h('span', { class: 'row nowrap' }, icon('cpu', 'sm'), loadText)), loadBar);

  /* ------------------------------ Compositor ---------------------------- */
  const input = h('textarea', {
    rows: 1, placeholder: t('chat.placeholder'), 'aria-label': t('chat.placeholder'),
    onkeydown: (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
    },
  });
  const fit = autoGrow(input);
  const sendBtn = h('button', { class: 'btn primary icon-only', type: 'button', title: t('chat.send'), 'aria-label': t('chat.send'), onclick: () => (controller ? controller.abort() : send()) }, icon('send'));
  const composer = h('div', { class: 'composer' }, input, sendBtn);

  function setSending(on) {
    render(sendBtn, icon(on ? 'stop' : 'send'));
    sendBtn.title = on ? t('chat.stop') : t('chat.send');
    sendBtn.setAttribute('aria-label', sendBtn.title);
  }

  function refreshHead() {
    titleEl.textContent = conv.title || t('chat.newTitle');
    render(engineBtn, icon(getSettings().chatEngine === 'webllm' ? 'cpu' : getSettings().chatEngine === 'openai' ? 'server' : 'cloud', 'sm'), engineLabel(getSettings()));
  }

  function bubble(msg, index) {
    const isUser = msg.role === 'user';
    const content = h('div', { class: isUser ? 'bubble-text' : 'bubble-text md' });
    if (isUser) content.textContent = msg.content;
    else setAssistantContent(content, msg.content);
    const actions = isUser ? null : h('div', { class: 'bubble-actions' },
      iconButton('copy', t('common.copy'), async () => { await copyText(stripThinking(msg.content).text); toast(t('common.copied'), { type: 'success' }); }),
      iconButton('share', t('common.share'), async () => { const txt = stripThinking(msg.content).text; if (!(await shareText(txt))) { await copyText(txt); toast(t('common.copied')); } }),
      iconButton('image', t('chat.toImage'), () => sendTo('imagem', { prompt: extractPromptCandidate(msg.content) })),
      iconButton('fileText', t('chat.saveNote'), async () => {
        await addItem({ kind: 'text', text: stripThinking(msg.content).text, title: conv.title || t('chat.note'), source: 'chat' });
        toast(t('chat.noteSaved'), { type: 'success' });
      }),
      index === conv.messages.length - 1 ? iconButton('refresh', t('chat.regenerate'), regenerate) : null);
    return h('div', { class: `bubble ${isUser ? 'user' : 'assistant'}` },
      isUser ? null : h('span', { class: 'avatar' }, icon('sparkles', 'sm')),
      h('div', { class: 'bubble-body' }, content, actions));
  }

  function setAssistantContent(el, raw) {
    const { text, thinking } = stripThinking(raw);
    // renderMarkdown escapa todo o HTML antes de formatar (seguro contra XSS).
    el.innerHTML = renderMarkdown(text);
    if (thinking || !text) el.append(h('p', { class: 'subtle thinking' }, h('span', { class: 'spinner' }), thinking ? t('chat.thinking') : t('chat.typing')));
  }

  function extractPromptCandidate(text) {
    const clean = stripThinking(text).text;
    const code = clean.match(/```[\w-]*\n([\s\S]*?)```/);
    const line = (code ? code[1] : clean).split('\n').map((l) => l.replace(/^[#>*\-\s"]+|["\s]+$/g, '')).find((l) => l.length > 20);
    return (line || clean).slice(0, 1200);
  }

  function renderMessages() {
    if (!conv.messages.length) {
      render(list, h('div', { class: 'chat-empty' },
        h('img', { src: './icons/icon.svg', width: 64, height: 64, alt: '' }),
        h('h2', null, t('chat.emptyTitle')),
        h('p', { class: 'muted' }, t('chat.emptyText')),
        h('div', { class: 'suggestions' }, SUGGESTIONS.map((k) => h('button', { type: 'button', class: 'suggestion', onclick: () => { input.value = t(k); fit(); send(); } }, t(k))))));
      return;
    }
    render(list, conv.messages.map((m, i) => bubble(m, i)));
  }

  function scrollToEnd() {
    requestAnimationFrame(() => list.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'smooth' }));
  }

  async function persist() {
    const saved = await saveChat({ ...conv, id: conv.id || undefined });
    conv.id = saved.id;
  }

  async function runAssistant() {
    const settings = getSettings();
    const system = SYSTEM_PRESETS[settings.systemPreset] || SYSTEM_PRESETS.assistant;
    const history = trimHistory([{ role: 'system', content: system }, ...conv.messages.map(({ role, content }) => ({ role, content }))]);
    const msg = { role: 'assistant', content: '', ts: Date.now() };
    conv.messages.push(msg);
    renderMessages();
    const bubbleEl = list.lastElementChild;
    const contentEl = bubbleEl.querySelector('.bubble-text');
    setAssistantContent(contentEl, '');
    scrollToEnd();

    controller = new AbortController();
    setSending(true);
    let pending = false;
    try {
      await chat(normalizeChatEngine(settings.chatEngine), {
        messages: history,
        temperature: settings.temperature,
        signal: controller.signal,
        onProgress: (p) => {
          if (p.stage === 'download') {
            loadCard.hidden = false;
            loadText.textContent = `${t('chat.loadingModel')} ${Math.round(p.progress)}%`;
            loadBar.set(p.progress);
          } else if (p.stage === 'queue') {
            loadCard.hidden = false;
            loadText.textContent = p.model ? t('chat.hordeQueueModel', { model: p.model }) : t('chat.hordeQueue');
            loadBar.set(null);
          } else if (p.stage === 'ready' || p.stage === 'running') loadCard.hidden = true;
        },
        onToken: (piece) => {
          loadCard.hidden = true;
          msg.content += piece;
          if (!pending) {
            pending = true;
            requestAnimationFrame(() => { pending = false; setAssistantContent(contentEl, msg.content); scrollToEnd(); });
          }
        },
      }, settings);
    } catch (err) {
      if (err.name !== 'AbortError') {
        msg.content += `${msg.content ? '\n\n' : ''}⚠️ ${err.message || err}`;
        if (err.code === 'NO_WEBGPU') toast(t('chat.noWebgpu'), { type: 'error', action: { label: t('chat.useCloud'), onClick: () => { set({ chatEngine: 'horde' }); refreshHead(); } } });
      }
    } finally {
      loadCard.hidden = true;
      controller = null;
      setSending(false);
      if (!msg.content.trim()) msg.content = `_${t('chat.stopped')}_`;
      renderMessages();
      scrollToEnd();
      await persist().catch(() => {});
    }
  }

  async function send() {
    const text = input.value.trim();
    if (!text || controller) return;
    input.value = '';
    fit();
    if (!conv.title) conv.title = chatTitle(text);
    conv.messages.push({ role: 'user', content: text, ts: Date.now() });
    refreshHead();
    await runAssistant();
  }

  async function regenerate() {
    if (controller) return;
    if (conv.messages.at(-1)?.role === 'assistant') conv.messages.pop();
    await runAssistant();
  }

  function loadConversation(c) {
    conv = c;
    refreshHead();
    renderMessages();
    scrollToEnd();
  }

  /* ------------------------------ Histórico ----------------------------- */
  async function openHistory() {
    const chats = await listChats();
    const body = chats.length ? h('div', { class: 'list' }, chats.map((c) => h('div', { class: 'row nowrap' },
      h('button', {
        type: 'button', class: `list-item ${c.id === conv.id ? 'active' : ''}`,
        onclick: async () => { modal.close(); loadConversation(await getChat(c.id)); },
      }, icon('chat', 'sm'), h('div', { class: 'grow' }, h('strong', null, c.title || t('chat.newTitle')), h('span', null, `${c.messages.length} ${t('chat.messages')} · ${timeAgo(c.updatedAt)}`))),
      iconButton('trash', t('common.delete'), async () => {
        if (!(await confirmDialog(t('chat.deleteConfirm'), { danger: true, okLabel: t('common.delete') }))) return;
        await deleteChat(c.id);
        if (c.id === conv.id) loadConversation(newConversation());
        modal.close();
        openHistory();
      }))))
      : h('div', { class: 'empty' }, icon('history'), h('strong', null, t('chat.noHistory')));
    const modal = openModal({
      title: t('chat.history'),
      body,
      actions: [button(t('chat.new'), { variant: 'primary', icon: 'plus', onClick: () => { modal.close(); loadConversation(newConversation()); } })],
    });
  }

  /* ---------------------------- Motor / modelo ---------------------------- */
  async function openEngineSheet() {
    const s = getSettings();
    const box = h('div', { class: 'stack' });
    const renderBox = async () => {
      const cur = getSettings();
      const parts = [];
      if (cur.chatEngine === 'webllm') {
        const opts = await Promise.all(WEBLLM_MODELS.map(async (m) => {
          const cached = await isWebLLMCached(m.id);
          const rec = m.note === 'recommended' ? ` · ${t('common.recommended')}` : '';
          return { value: m.id, label: `${m.label} — ${cached ? t('chat.downloaded') : m.size}${rec}` };
        }));
        parts.push(field(t('chat.model'), select(opts, cur.webllmModel, (v) => set({ webllmModel: v })), t('chat.webllmHelp')));
        if (webllmLoadedModel()) parts.push(h('p', { class: 'subtle' }, `${t('chat.loaded')}: ${webllmLoadedModel()}`));
      } else if (cur.chatEngine === 'horde') {
        parts.push(h('p', { class: 'subtle' }, t('chat.hordeHelp')));
        const sel = select([{ value: '', label: t('chat.hordeAuto') }], cur.hordeTextModel, (v) => set({ hordeTextModel: v }));
        parts.push(field(t('chat.model'), sel));
        listHordeTextModels(cur).then((list) => {
          for (const id of list) sel.append(h('option', { value: id, selected: id === cur.hordeTextModel }, id));
        }).catch(() => sel.append(h('option', { disabled: true }, t('chat.hordeOffline'))));
      } else {
        parts.push(h('p', { class: 'subtle' }, `${cur.openaiUrl} · ${cur.openaiModel}`), h('a', { href: '#/ajustes', onclick: () => modal.close() }, t('chat.configureServer')));
      }
      parts.push(field(t('chat.preset'), select(Object.keys(SYSTEM_PRESETS).map((k) => ({ value: k, label: t(`preset.${k}`) })), cur.systemPreset, (v) => set({ systemPreset: v }))));
      const temp = h('input', { type: 'range', min: 0, max: 1.5, step: 0.1, value: String(cur.temperature) });
      const tempLbl = h('span', null, String(cur.temperature));
      temp.oninput = () => { tempLbl.textContent = temp.value; set({ temperature: Number(temp.value) }); };
      parts.push(h('div', { class: 'field' }, h('span', { class: 'label' }, t('chat.creativity'), tempLbl), temp));
      render(box, parts);
    };
    const engineSeg = segmented([
      { value: 'webllm', label: t('engine.deviceShort') },
      { value: 'horde', label: t('engine.cloudShort') },
      { value: 'openai', label: t('engine.serverShort') },
    ], s.chatEngine, (v) => { set({ chatEngine: v }); renderBox(); });
    await renderBox();
    const modal = openModal({
      title: t('chat.engineTitle'),
      body: [engineSeg, box],
      actions: [button(t('common.done'), { variant: 'primary', onClick: () => modal.close() })],
      onClose: refreshHead,
    });
  }

  const el = h('div', { class: 'chat-page' }, head, loadCard, list, composer);
  refreshHead();
  renderMessages();

  return {
    el,
    onShow() {
      refreshHead();
      const intent = takeIntent('chat');
      if (intent?.text) { input.value = intent.text; fit(); input.focus(); }
    },
  };
}
