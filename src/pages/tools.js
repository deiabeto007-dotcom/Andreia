import { h, icon, render, button, field, select, progressBar, chipGroup } from '../core/dom.js';
import { t, getLocale } from '../core/i18n.js';
import { getSettings, set } from '../core/settings.js';
import { addItem } from '../core/db.js';
import { navigate, takeIntent, sendTo } from '../core/router.js';
import { pickFiles, copyText, downloadBlob, safeFileName, extFromType } from '../core/files.js';
import { toast } from '../ui/toast.js';
import { shareItem } from '../ui/viewer.js';
import { pickFromGallery } from '../ui/gallery-picker.js';
import { runImageTask, transcribe, TASKS, WHISPER_MODELS } from '../providers/local-ai.js';
import { downscale, rgbaToBlob, blobToImage, canvasToBlob, makeThumbnail } from '../lib/image.js';
import { decodeForWhisper, startRecording, formatDuration } from '../lib/audio.js';

const TOOLS = [
  { id: 'remover-fundo', icon: 'eraser', key: 'removeBg', ai: 'removeBg' },
  { id: 'ampliar', icon: 'maximize', key: 'upscale', ai: 'upscale' },
  { id: 'descrever', icon: 'eye', key: 'caption', ai: 'caption' },
  { id: 'profundidade', icon: 'layers', key: 'depth', ai: 'depth' },
  { id: 'editor', icon: 'sliders', key: 'editor' },
  { id: 'transcrever', icon: 'mic', key: 'transcribe' },
  { id: 'ler', icon: 'volume', key: 'tts' },
];

/** Entrada de imagem compartilhada entre as ferramentas (encadeamento). */
const shared = { blob: null, name: '' };

function progressText(p) {
  if (p.stage === 'download') return `${t('common.downloadingModel')} ${Math.round(p.progress || 0)}%`;
  if (p.stage === 'fallback') return t('tools.fallbackCpu');
  if (p.stage === 'running') return t('tools.processing');
  return t('common.preparingModel');
}

/** Comparador antes/depois arrastável. */
function compareView(beforeUrl, afterUrl) {
  const el = h('div', { class: 'compare', style: { '--pos': '50%' } },
    h('img', { src: beforeUrl, alt: t('tools.before') }),
    h('div', { class: 'after' }, h('img', { src: afterUrl, alt: t('tools.after') })),
    h('div', { class: 'handle' }),
    h('span', { class: 'lbl', style: { left: '8px' } }, t('tools.before')),
    h('span', { class: 'lbl', style: { right: '8px' } }, t('tools.after')));
  const move = (x) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--pos', `${Math.max(0, Math.min(100, ((x - r.left) / r.width) * 100))}%`);
  };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); move(e.clientX); });
  el.addEventListener('pointermove', (e) => { if (e.buttons) move(e.clientX); });
  return el;
}

/** Bloco de entrada de imagem (arquivo, câmera, galeria). */
function imageInput(onChange) {
  const preview = h('div');
  const show = () => {
    if (!shared.blob) {
      render(preview, h('div', {
        class: 'dropzone', role: 'button', tabindex: 0,
        onclick: () => choose(), onkeydown: (e) => { if (e.key === 'Enter') choose(); },
        ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('drag'); },
        ondragleave: (e) => e.currentTarget.classList.remove('drag'),
        ondrop: (e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f?.type.startsWith('image/')) setBlob(f, f.name); },
      }, icon('imagePlus'), h('strong', null, t('tools.chooseImage')), h('span', { class: 'subtle' }, t('tools.chooseImageHint'))));
      return;
    }
    const url = URL.createObjectURL(shared.blob);
    const img = h('img', { src: url, alt: '', class: 'input-preview', onload: () => setTimeout(() => URL.revokeObjectURL(url), 2000) });
    render(preview, h('div', { class: 'input-card' }, h('div', { class: 'checker' }, img),
      h('div', { class: 'row' }, button(t('tools.change'), { variant: 'sm', icon: 'refresh', onClick: () => choose() }))));
  };
  const setBlob = (blob, name) => { shared.blob = blob; shared.name = name || ''; show(); onChange?.(); };
  const choose = async (capture) => {
    const [f] = await pickFiles({ accept: 'image/*', capture });
    if (f) setBlob(f, f.name);
  };
  const el = h('div', { class: 'stack' }, preview,
    h('div', { class: 'row' },
      button(t('tools.file'), { variant: 'sm', icon: 'upload', onClick: () => choose() }),
      button(t('tools.camera'), { variant: 'sm', icon: 'camera', onClick: () => choose('environment') }),
      button(t('tools.fromGallery'), { variant: 'sm', icon: 'grid', onClick: async () => { const it = await pickFromGallery(); if (it?.blob) setBlob(it.blob, it.prompt); } })));
  show();
  return { el, refresh: show };
}

function resultActions(blob, { title, prompt, source }) {
  const item = { kind: 'image', blob, title, prompt: prompt || '', source };
  return h('div', { class: 'row' },
    button(t('common.download'), { variant: 'sm', icon: 'download', onClick: () => downloadBlob(blob, safeFileName(title, extFromType(blob.type))) }),
    button(t('common.share'), { variant: 'sm', icon: 'share', onClick: () => shareItem(item) }),
    button(t('tools.saveGallery'), {
      variant: 'sm', icon: 'heart',
      onClick: async (e) => {
        e.currentTarget.disabled = true;
        await addItem({ ...item, thumb: await makeThumbnail(blob).catch(() => null) });
        toast(t('tools.saved'), { type: 'success' });
      },
    }),
    button(t('tools.useAsInput'), {
      variant: 'sm', icon: 'wand',
      onClick: () => { shared.blob = blob; shared.name = title; navigate('ferramentas'); toast(t('tools.inputReady')); },
    }));
}

/* ======================= Ferramentas de imagem com IA ======================= */
function aiImageTool(tool) {
  const spec = TASKS[tool.ai];
  const out = h('div', { class: 'stack' });
  const bar = progressBar();
  const status = h('span');
  const prog = h('div', { class: 'progress-card', hidden: true }, h('div', { class: 'row' }, h('span', { class: 'spinner' }), status), bar);
  let controller = null;
  let bgMode = 'transparent';
  let bgColor = '#ffffff';
  let lastResult = null;

  const input = imageInput(() => render(out));
  const runBtn = button(t(`tools.run.${tool.key}`), { variant: 'primary lg block', icon: tool.icon, onClick: () => (controller ? controller.abort() : run()) });

  async function composeBackground(blob) {
    if (bgMode === 'transparent') return blob;
    const img = await blobToImage(blob);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgMode === 'white' ? '#ffffff' : bgMode === 'black' ? '#000000' : bgColor;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return canvasToBlob(c, 'image/jpeg', 0.95);
  }

  async function showImageResult(resultBlob, inputBlob) {
    lastResult = resultBlob;
    const finalBlob = tool.ai === 'removeBg' ? await composeBackground(resultBlob) : resultBlob;
    const before = URL.createObjectURL(inputBlob);
    const after = URL.createObjectURL(finalBlob);
    const parts = [compareView(before, after)];
    if (tool.ai === 'removeBg') {
      const colorInput = h('input', { type: 'color', value: bgColor, class: 'color-input', oninput: (e) => { bgColor = e.target.value; bgMode = 'color'; showImageResult(lastResult, inputBlob); } });
      parts.push(h('div', { class: 'field' }, h('span', { class: 'label' }, t('tools.background')),
        h('div', { class: 'row' }, chipGroup([
          { value: 'transparent', label: t('tools.bgTransparent') },
          { value: 'white', label: t('tools.bgWhite') },
          { value: 'black', label: t('tools.bgBlack') },
          { value: 'color', label: t('tools.bgColor') },
        ], bgMode, (v) => { bgMode = v; showImageResult(lastResult, inputBlob); }), colorInput)));
    }
    parts.push(resultActions(finalBlob, { title: `${t(`tools.${tool.key}`)} ${shared.name || ''}`.trim(), source: `tool:${tool.id}` }));
    render(out, h('h2', { class: 'section-title' }, t('tools.result')), parts);
  }

  async function run() {
    if (!shared.blob) { toast(t('tools.needImage'), { type: 'error' }); return; }
    controller = new AbortController();
    render(runBtn, icon('stop', 'sm'), h('span', null, t('common.cancel')));
    prog.hidden = false;
    status.textContent = t('common.preparingModel');
    bar.set(null);
    render(out);
    try {
      const maxSide = spec.maxSide || 1600;
      const { blob: inputBlob, scaled } = await downscale(shared.blob, maxSide);
      if (scaled && tool.ai === 'upscale') toast(t('tools.upscaleLimited', { n: maxSide }));
      const res = await runImageTask(tool.ai, inputBlob, {
        signal: controller.signal,
        onProgress: (p) => { status.textContent = progressText(p); bar.set(p.stage === 'download' ? p.progress : null); },
      });
      if (res.text != null) {
        const text = res.text;
        render(out, h('h2', { class: 'section-title' }, t('tools.result')),
          h('div', { class: 'card' }, h('p', { class: 'caption-text' }, text || '—'), h('p', { class: 'subtle', style: { marginTop: '8px' } }, t('tools.captionNote'))),
          h('div', { class: 'row' },
            button(t('common.copy'), { variant: 'sm', icon: 'copy', onClick: async () => { await copyText(text); toast(t('common.copied'), { type: 'success' }); } }),
            button(t('tools.usePrompt'), { variant: 'sm', icon: 'image', onClick: () => sendTo('imagem', { prompt: text }) }),
            button(t('tools.askChat'), { variant: 'sm', icon: 'chat', onClick: () => sendTo('chat', { text: `${t('tools.translateAsk')}\n\n${text}` }) })));
      } else {
        const blob = await rgbaToBlob(res.image.data, res.image.width, res.image.height);
        await showImageResult(blob, inputBlob);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        render(out, h('div', { class: 'card warn flat' }, h('strong', null, t('tools.failed')), h('p', { class: 'subtle' }, String(err.message || err))));
      }
    } finally {
      controller = null;
      prog.hidden = true;
      render(runBtn, icon(tool.icon, 'sm'), h('span', null, t(`tools.run.${tool.key}`)));
    }
  }

  return {
    el: h('div', { class: 'stack' },
      input.el,
      h('p', { class: 'subtle' }, icon('cpu', 'sm'), ' ', t('tools.localNote', { size: spec.size, model: spec.model })),
      runBtn, prog, out),
    refresh: input.refresh,
  };
}

/* ============================== Editor rápido ============================== */
const FILTER_PRESETS = {
  original: { brightness: 100, contrast: 100, saturate: 100, sepia: 0, grayscale: 0, hue: 0, blur: 0 },
  vivid: { brightness: 105, contrast: 115, saturate: 140, sepia: 0, grayscale: 0, hue: 0, blur: 0 },
  bw: { brightness: 105, contrast: 120, saturate: 100, sepia: 0, grayscale: 100, hue: 0, blur: 0 },
  sepia: { brightness: 100, contrast: 105, saturate: 90, sepia: 80, grayscale: 0, hue: 0, blur: 0 },
  cool: { brightness: 100, contrast: 105, saturate: 110, sepia: 0, grayscale: 0, hue: 190, blur: 0 },
  warm: { brightness: 104, contrast: 105, saturate: 120, sepia: 25, grayscale: 0, hue: -10, blur: 0 },
  dream: { brightness: 110, contrast: 90, saturate: 120, sepia: 10, grayscale: 0, hue: 0, blur: 1 },
};

function editorTool() {
  const st = { ...FILTER_PRESETS.original, rotate: 0, flip: false, format: 'image/jpeg', quality: 0.9, maxSide: 0 };
  const canvas = h('canvas', { class: 'editor-canvas checker' });
  const controls = h('div', { class: 'stack' });
  let img = null;
  const filterString = () => `brightness(${st.brightness}%) contrast(${st.contrast}%) saturate(${st.saturate}%) sepia(${st.sepia}%) grayscale(${st.grayscale}%) hue-rotate(${st.hue}deg) blur(${st.blur}px)`;

  function draw(target = canvas, limit = 1080) {
    if (!img) return;
    const w0 = img.naturalWidth;
    const h0 = img.naturalHeight;
    const maxSide = limit || st.maxSide || Math.max(w0, h0);
    const scale = Math.min(1, maxSide / Math.max(w0, h0));
    const w = Math.round(w0 * scale);
    const hh = Math.round(h0 * scale);
    const rot = ((st.rotate % 360) + 360) % 360;
    target.width = rot % 180 ? hh : w;
    target.height = rot % 180 ? w : hh;
    const ctx = target.getContext('2d');
    ctx.save();
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.translate(target.width / 2, target.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    if (st.flip) ctx.scale(-1, 1);
    ctx.filter = filterString();
    ctx.drawImage(img, -w / 2, -hh / 2, w, hh);
    ctx.restore();
  }

  const slider = (key, min, max, step = 1) => {
    const lbl = h('span', null, String(st[key]));
    const r = h('input', { type: 'range', min, max, step, value: String(st[key]), oninput: (e) => { st[key] = Number(e.target.value); lbl.textContent = e.target.value; draw(); } });
    return h('div', { class: 'field' }, h('span', { class: 'label' }, t(`editor.${key}`), lbl), r);
  };

  function renderControls() {
    render(controls,
      h('div', { class: 'section-title' }, t('editor.presets')),
      chipGroup(Object.keys(FILTER_PRESETS).map((k) => ({ value: k, label: t(`editor.preset.${k}`) })), null, (k) => { Object.assign(st, FILTER_PRESETS[k]); renderControls(); draw(); }),
      h('div', { class: 'row' },
        button(t('editor.rotate'), { variant: 'sm', icon: 'refresh', onClick: () => { st.rotate += 90; draw(); } }),
        button(t('editor.flip'), { variant: 'sm', icon: 'maximize', onClick: () => { st.flip = !st.flip; draw(); } })),
      h('div', { class: 'grid-2' }, slider('brightness', 50, 150), slider('contrast', 50, 150), slider('saturate', 0, 200), slider('hue', -180, 180), slider('sepia', 0, 100), slider('grayscale', 0, 100)),
      h('div', { class: 'grid-2' },
        field(t('editor.format'), select([{ value: 'image/jpeg', label: 'JPG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }], st.format, (v) => { st.format = v; })),
        field(t('editor.size'), select([{ value: '0', label: t('editor.sizeOriginal') }, { value: '2048', label: '2048 px' }, { value: '1080', label: '1080 px' }, { value: '720', label: '720 px' }], String(st.maxSide), (v) => { st.maxSide = Number(v); }))));
  }

  const exportBtn = button(t('editor.export'), {
    variant: 'primary lg block', icon: 'download',
    onClick: async () => {
      if (!img) { toast(t('tools.needImage'), { type: 'error' }); return; }
      const c = document.createElement('canvas');
      draw(c, st.maxSide || 0);
      const blob = await canvasToBlob(c, st.format, st.quality);
      render(out, h('h2', { class: 'section-title' }, t('tools.result')), resultActions(blob, { title: `${t('tools.editor')} ${shared.name || ''}`.trim(), source: 'tool:editor' }));
    },
  });
  const out = h('div', { class: 'stack' });

  const load = async () => {
    render(out);
    img = shared.blob ? await blobToImage(shared.blob) : null;
    canvas.hidden = !img;
    draw();
  };
  const input = imageInput(load);
  renderControls();
  load();
  return { el: h('div', { class: 'stack' }, input.el, canvas, controls, exportBtn, out), refresh: () => { input.refresh(); load(); } };
}

/* ============================== Transcrição ============================== */
function transcribeTool(initialAudio) {
  const s = getSettings();
  let audioBlob = initialAudio || null;
  let recorder = null;
  let timer = null;
  let controller = null;
  const lang = getLocale() === 'pt' ? 'portuguese' : 'english';
  let language = lang;

  const info = h('div');
  const recBtn = button(t('voice.record'), { variant: 'lg', icon: 'mic', onClick: toggleRec });
  const recLabel = recBtn.querySelector('span');
  const runBtn = button(t('tools.run.transcribe'), { variant: 'primary lg block', icon: 'fileText', onClick: () => (controller ? controller.abort() : run()) });
  const bar = progressBar();
  const status = h('span');
  const prog = h('div', { class: 'progress-card', hidden: true }, h('div', { class: 'row' }, h('span', { class: 'spinner' }), status), bar);
  const out = h('div', { class: 'stack' });

  function showAudio() {
    if (!audioBlob) { render(info, h('p', { class: 'subtle' }, t('voice.noAudio'))); return; }
    const url = URL.createObjectURL(audioBlob);
    render(info, h('audio', { src: url, controls: true, style: { width: '100%' } }));
  }

  async function toggleRec() {
    if (recorder) {
      clearInterval(timer);
      audioBlob = await recorder.stop();
      recorder = null;
      recBtn.classList.remove('danger');
      recLabel.textContent = t('voice.record');
      showAudio();
      return;
    }
    try {
      recorder = await startRecording();
      recBtn.classList.add('danger');
      timer = setInterval(() => { recLabel.textContent = `${t('voice.stop')} · ${formatDuration((Date.now() - recorder.startedAt) / 1000)}`; }, 500);
      recLabel.textContent = t('voice.stop');
    } catch (err) {
      toast(t('voice.micDenied'), { type: 'error' });
    }
  }

  async function run() {
    if (!audioBlob) { toast(t('voice.noAudio'), { type: 'error' }); return; }
    controller = new AbortController();
    render(runBtn, icon('stop', 'sm'), h('span', null, t('common.cancel')));
    prog.hidden = false;
    status.textContent = t('voice.decoding');
    bar.set(null);
    try {
      const { audio, duration } = await decodeForWhisper(audioBlob);
      const res = await transcribe(audio, {
        model: getSettings().whisperModel,
        language: language === 'auto' ? null : language,
        signal: controller.signal,
        onProgress: (p) => { status.textContent = p.stage === 'running' ? `${t('voice.transcribing')} (${formatDuration(duration)})` : progressText(p); bar.set(p.stage === 'download' ? p.progress : null); },
      });
      const text = res.text;
      const ta = h('textarea', { class: 'textarea', rows: 6, value: text });
      render(out, h('h2', { class: 'section-title' }, t('tools.result')), ta,
        h('div', { class: 'row' },
          button(t('common.copy'), { variant: 'sm', icon: 'copy', onClick: async () => { await copyText(ta.value); toast(t('common.copied'), { type: 'success' }); } }),
          button(t('tools.saveGallery'), { variant: 'sm', icon: 'heart', onClick: async () => { await addItem({ kind: 'text', text: ta.value, title: t('voice.transcriptTitle'), source: 'tool:transcribe' }); toast(t('tools.saved'), { type: 'success' }); } }),
          button(t('tools.askChat'), { variant: 'sm', icon: 'chat', onClick: () => sendTo('chat', { text: ta.value }) }),
          button(t('tools.tts'), { variant: 'sm', icon: 'volume', onClick: () => { ttsText = ta.value; navigate('ferramentas/ler'); } })));
    } catch (err) {
      if (err.name !== 'AbortError') render(out, h('div', { class: 'card warn flat' }, h('strong', null, t('tools.failed')), h('p', { class: 'subtle' }, String(err.message || err))));
    } finally {
      controller = null;
      prog.hidden = true;
      render(runBtn, icon('fileText', 'sm'), h('span', null, t('tools.run.transcribe')));
    }
  }

  showAudio();
  return {
    el: h('div', { class: 'stack' },
      h('div', { class: 'card stack' },
        h('div', { class: 'row' }, recBtn, button(t('voice.pickFile'), { variant: 'lg outline', icon: 'upload', onClick: async () => { const [f] = await pickFiles({ accept: 'audio/*,video/*' }); if (f) { audioBlob = f; showAudio(); } } })),
        info),
      h('div', { class: 'grid-2' },
        field(t('voice.language'), select([
          { value: 'portuguese', label: 'Português' }, { value: 'english', label: 'English' },
          { value: 'spanish', label: 'Español' }, { value: 'auto', label: t('voice.auto') },
        ], language, (v) => { language = v; })),
        field(t('voice.model'), select(WHISPER_MODELS.map((m) => ({ value: m.id, label: `${m.label} (${m.size})` })), s.whisperModel, (v) => set({ whisperModel: v })))),
      h('p', { class: 'subtle' }, icon('shield', 'sm'), ' ', t('voice.privacy')),
      runBtn, prog, out),
    setAudio(blob) { audioBlob = blob; showAudio(); },
  };
}

/* ============================ Ler em voz alta ============================ */
let ttsText = '';
function ttsTool() {
  const s = getSettings();
  const synth = globalThis.speechSynthesis;
  const ta = h('textarea', { class: 'textarea', rows: 6, placeholder: t('tts.placeholder'), value: ttsText });
  const voiceSel = h('select', { class: 'select' });
  const rate = h('input', { type: 'range', min: 0.5, max: 2, step: 0.1, value: String(s.ttsRate) });
  const pitch = h('input', { type: 'range', min: 0.5, max: 2, step: 0.1, value: String(s.ttsPitch) });
  const rateLbl = h('span', null, String(s.ttsRate));
  const pitchLbl = h('span', null, String(s.ttsPitch));
  rate.oninput = () => { rateLbl.textContent = rate.value; set({ ttsRate: Number(rate.value) }); };
  pitch.oninput = () => { pitchLbl.textContent = pitch.value; set({ ttsPitch: Number(pitch.value) }); };

  function loadVoices() {
    if (!synth) return;
    const pref = getLocale() === 'pt' ? 'pt' : 'en';
    const voices = synth.getVoices().sort((a, b) => Number(b.lang.startsWith(pref)) - Number(a.lang.startsWith(pref)));
    render(voiceSel, voices.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === getSettings().ttsVoice }, `${v.name} (${v.lang})${v.localService ? '' : ' ☁'}`)));
  }
  voiceSel.onchange = () => set({ ttsVoice: voiceSel.value });
  if (synth) { loadVoices(); synth.addEventListener?.('voiceschanged', loadVoices); }

  const speak = () => {
    if (!synth) return;
    const text = ta.value.trim();
    if (!text) { toast(t('tts.empty'), { type: 'error' }); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = synth.getVoices().find((x) => x.voiceURI === voiceSel.value);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = getLocale() === 'pt' ? 'pt-BR' : 'en-US';
    u.rate = Number(rate.value);
    u.pitch = Number(pitch.value);
    synth.speak(u);
  };

  if (!synth) return { el: h('div', { class: 'card warn flat' }, t('tts.unsupported')) };
  return {
    el: h('div', { class: 'stack' }, ta,
      field(t('tts.voice'), voiceSel),
      h('div', { class: 'grid-2' },
        h('div', { class: 'field' }, h('span', { class: 'label' }, t('tts.rate'), rateLbl), rate),
        h('div', { class: 'field' }, h('span', { class: 'label' }, t('tts.pitch'), pitchLbl), pitch)),
      h('div', { class: 'row' },
        button(t('tts.play'), { variant: 'primary lg', icon: 'play', onClick: speak }),
        button(t('tts.pause'), { variant: 'lg', onClick: () => (synth.paused ? synth.resume() : synth.pause()) }),
        button(t('tts.stop'), { variant: 'lg ghost', icon: 'stop', onClick: () => synth.cancel() })),
      h('p', { class: 'subtle' }, t('tts.note'))),
    setText(text) { ta.value = text; },
  };
}

/* ================================= Página ================================= */
export function createPage() {
  const hubView = h('div', { class: 'stack' });
  const toolView = h('div', { class: 'stack', hidden: true });
  const instances = new Map();

  function renderHub() {
    const banner = shared.blob ? h('div', { class: 'card warn flat row nowrap' }, icon('image'), h('div', { class: 'grow' }, h('strong', null, t('tools.inputReady')), h('p', { class: 'subtle' }, t('tools.inputReadyText'))),
      button(t('common.clear'), { variant: 'sm ghost', onClick: () => { shared.blob = null; renderHub(); } })) : null;
    const tileFor = (tool) => h('a', { class: 'tile', href: `#/ferramentas/${tool.id}` },
      h('span', { class: `tile-icon ${tool.ai ? '' : 'accent'}` }, icon(tool.icon)),
      tool.ai || tool.id === 'transcrever' ? h('span', { class: 'badge ok' }, t('common.local')) : null,
      h('strong', null, t(`tools.${tool.key}`)),
      h('span', null, t(`tools.${tool.key}Text`)));
    render(hubView,
      h('div', { class: 'page-head' }, h('div', null, h('h1', null, t('tools.title')), h('p', null, t('tools.subtitle')))),
      banner,
      h('h2', { class: 'section-title' }, t('tools.imageSection')),
      h('div', { class: 'grid-2' }, TOOLS.slice(0, 5).map(tileFor)),
      h('h2', { class: 'section-title' }, t('tools.voiceSection')),
      h('div', { class: 'grid-2' }, TOOLS.slice(5).map(tileFor)),
      h('div', { class: 'card notice flat', style: { marginTop: '16px' } }, h('div', { class: 'card-title' }, icon('cpu', 'sm'), t('tools.howTitle')), h('p', { class: 'muted' }, t('tools.howText'))));
  }

  function openTool(id) {
    const tool = TOOLS.find((x) => x.id === id);
    if (!tool) { navigate('ferramentas'); return; }
    let inst = instances.get(id);
    if (!inst) {
      inst = tool.ai ? aiImageTool(tool) : tool.id === 'editor' ? editorTool() : tool.id === 'transcrever' ? transcribeTool() : ttsTool();
      instances.set(id, inst);
    } else {
      inst.refresh?.();
    }
    if (id === 'ler' && ttsText) { inst.setText?.(ttsText); ttsText = ''; }
    render(toolView,
      h('div', { class: 'tool-head' },
        h('a', { class: 'btn icon-only ghost', href: '#/ferramentas', 'aria-label': t('common.back'), title: t('common.back') }, icon('chevronLeft')),
        h('span', { class: 'tile-icon' }, icon(tool.icon)),
        h('div', null, h('h1', null, t(`tools.${tool.key}`)), h('p', { class: 'subtle' }, t(`tools.${tool.key}Text`)))),
      inst.el);
  }

  return {
    el: h('div', null, hubView, toolView),
    onShow(params) {
      const intent = takeIntent('ferramentas');
      if (intent?.blob) { shared.blob = intent.blob; shared.name = intent.name || ''; }
      const id = params?.[0];
      if (intent?.audio) {
        openTool('transcrever');
        instances.get('transcrever')?.setAudio(intent.audio);
      }
      if (id) { hubView.hidden = true; toolView.hidden = false; openTool(id); } else { toolView.hidden = true; hubView.hidden = false; renderHub(); }
    },
  };
}

