import { h, icon, render, button, iconButton, autoGrow, segmented, chipGroup, field, select, toggle, progressBar } from '../core/dom.js';
import { t, getLocale } from '../core/i18n.js';
import { getSettings, set } from '../core/settings.js';
import { addItem } from '../core/db.js';
import { takeIntent, sendTo } from '../core/router.js';
import { copyText } from '../core/files.js';
import { getGpuInfo } from '../core/device.js';
import { toast } from '../ui/toast.js';
import { downloadItem, shareItem } from '../ui/viewer.js';
import { generateImage, HORDE_MODELS, normalizeImageEngine } from '../providers/image.js';
import { complete, webllmLoadedModel } from '../providers/text.js';
import { ASPECT_RATIOS, dimsForRatio, ratioToCss, makeThumbnail, randomSeed } from '../lib/image.js';
import { QUICK_PROMPTS, STYLES, applyStyle, randomPrompt, enhanceOffline, PROMPT_ENGINEER_SYSTEM, cleanLlmPrompt } from '../lib/prompts.js';
import { CAMERAS, LENSES, FOCALS, APERTURES, DEFAULT_CINEMA, buildCinemaPrompt } from '../lib/cinema.js';

const ENGINE_INFO = {
  horde: { icon: 'cloud', badge: 'common.free' },
  webgpu: { icon: 'cpu', badge: 'common.experimental' },
  a1111: { icon: 'server', badge: 'common.local' },
};

function pickCard(item, selected, onPick, label) {
  return h('button', {
    type: 'button', class: 'pick-card', 'aria-pressed': String(selected),
    onclick: onPick, title: label,
  }, item.img ? h('img', { src: `./assets/cinema/${item.img}`, alt: '', loading: 'lazy' }) : null, h('span', null, label));
}

export function createPage() {
  const s = getSettings();
  const lang = getLocale();
  const state = {
    mode: 'standard',
    style: 'none',
    cinema: { ...DEFAULT_CINEMA },
    engine: normalizeImageEngine(s.imageEngine),
    ratio: s.imageRatio,
    model: s.imageModel,
    count: 1,
    seed: randomSeed(),
    lockSeed: false,
    negative: '',
    steps: 20,
    cfg: 7,
    busy: false,
    controller: null,
  };

  /* ------------------------------ Prompt ------------------------------- */
  const textarea = h('textarea', {
    rows: 3, maxlength: 1800, placeholder: t('image.placeholder'), 'aria-label': t('image.prompt'),
    oninput: () => { counter.textContent = `${textarea.value.length}/1800`; },
  });
  const counter = h('span', { class: 'subtle', style: { marginLeft: 'auto' } }, '0/1800');
  const fit = autoGrow(textarea);
  const setPrompt = (text) => { textarea.value = text; counter.textContent = `${text.length}/1800`; fit(); };

  const enhanceBtn = button(t('image.enhance'), { variant: 'sm ghost', icon: 'sparkles', onClick: enhancePrompt });
  const promptBox = h('div', { class: 'prompt-box' },
    textarea,
    h('div', { class: 'prompt-actions' },
      enhanceBtn,
      button(t('image.surprise'), { variant: 'sm ghost', icon: 'dice', onClick: () => setPrompt(randomPrompt()) }),
      iconButton('x', t('common.clear'), () => { setPrompt(''); textarea.focus(); }),
      counter));

  const quick = chipGroup(QUICK_PROMPTS.map((q) => ({ value: q.id, label: q[lang] || q.pt })), null, (id) => {
    const q = QUICK_PROMPTS.find((x) => x.id === id);
    if (q) setPrompt(q.prompt);
  });

  /* ------------------------------- Estilo ------------------------------ */
  const styleChips = chipGroup(STYLES.map((st) => ({ value: st.id, label: st[lang] || st.pt })), state.style, (v) => { state.style = v; });
  const standardPanel = h('div', { class: 'stack' }, h('div', { class: 'section-title' }, t('image.style')), styleChips);

  /* ---------------------------- Modo Cinema ----------------------------- */
  const cinemaPanel = h('div', { class: 'stack', hidden: true });
  function renderCinema() {
    const c = state.cinema;
    const row = (items, key, getLabel) => h('div', { class: 'pick-row' }, items.map((it) => pickCard(it, (it.id ?? it.value) === c[key], () => { c[key] = it.id ?? it.value; renderCinema(); }, getLabel(it))));
    render(cinemaPanel,
      h('div', { class: 'section-title' }, t('cinema.camera')), row(CAMERAS, 'camera', (x) => x.label),
      h('div', { class: 'section-title' }, t('cinema.lens')), row(LENSES, 'lens', (x) => x.label),
      h('div', { class: 'section-title' }, t('cinema.focal')),
      chipGroup(FOCALS.map((f) => ({ value: f.value, label: `${f.value} mm` })), c.focal, (v) => { c.focal = v; }),
      h('div', { class: 'section-title' }, t('cinema.aperture')), row(APERTURES, 'aperture', (x) => x.value));
  }
  renderCinema();

  const modeSwitch = segmented([
    { value: 'standard', label: t('image.modeStandard') },
    { value: 'cinema', label: t('image.modeCinema') },
  ], state.mode, (v) => setMode(v), { label: t('image.mode') });

  function setMode(mode) {
    state.mode = mode;
    modeSwitch.setValue(mode);
    standardPanel.hidden = mode !== 'standard';
    cinemaPanel.hidden = mode !== 'cinema';
  }

  /* ------------------------------- Motor ------------------------------- */
  const engineHelp = h('p', { class: 'subtle' });
  const engineOptions = h('div', { class: 'stack' });
  const engineSwitch = segmented([
    { value: 'horde', label: t('engine.cloudShort') },
    { value: 'webgpu', label: t('engine.deviceShort') },
    { value: 'a1111', label: t('engine.serverShort') },
  ], state.engine, (v) => { state.engine = v; set({ imageEngine: v }); renderEngine(); }, { label: t('image.engine') });

  function renderEngine() {
    const e = state.engine;
    const info = ENGINE_INFO[e];
    render(engineHelp, icon(info.icon, 'sm'), ' ', h('span', { class: `badge ${e === 'webgpu' ? 'warn' : 'ok'}` }, t(info.badge)), ' ', t(`image.engineHelp.${e}`));
    engineHelp.style.display = 'flex';
    engineHelp.style.gap = '6px';
    engineHelp.style.alignItems = 'center';
    engineHelp.style.flexWrap = 'wrap';

    const ratioChips = chipGroup(ASPECT_RATIOS.map((r) => ({ value: r, label: r })), state.ratio, (v) => { state.ratio = v; set({ imageRatio: v }); });
    const countSeg = segmented([1, 2, 3, 4].map((n) => ({ value: n, label: String(n) })), state.count, (v) => { state.count = v; }, { label: t('image.count') });
    const seedInput = h('input', {
      class: 'input', type: 'number', min: 0, max: 2147483647, value: String(state.seed),
      oninput: (ev) => { state.seed = Math.max(0, Number(ev.target.value) || 0); },
    });
    const seedRow = h('div', { class: 'row nowrap' }, seedInput,
      iconButton('dice', t('image.newSeed'), () => { state.seed = randomSeed(); seedInput.value = String(state.seed); }, 'outline'));

    const parts = [];
    if (e === 'webgpu') {
      parts.push(h('div', { class: 'card warn flat' }, h('p', null, t('image.webgpuNote'))));
      getGpuInfo().then((g) => { if (!g.supported) parts[0].append(h('p', { class: 'subtle', style: { marginTop: '6px' } }, t('image.webgpuMissing'))); });
    } else {
      parts.push(h('div', { class: 'field' }, h('span', { class: 'label' }, t('image.ratio')), ratioChips));
    }
    if (e === 'horde') {
      parts.push(field(t('image.model'), select(HORDE_MODELS.map((m) => ({ value: m.id, label: m.id ? m.label : t('image.modelAuto') })), state.model, (v) => { state.model = v; set({ imageModel: v }); }), t('image.hordeHint')));
    }
    parts.push(h('div', { class: 'grid-2' },
      h('div', { class: 'field' }, h('span', { class: 'label' }, t('image.count')), countSeg),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Seed'), seedRow)));
    parts.push(toggle(t('image.lockSeed'), state.lockSeed, (v) => { state.lockSeed = v; }));
    if (e === 'horde' || e === 'a1111') {
      const neg = h('textarea', { class: 'textarea', rows: 2, value: state.negative, oninput: (ev) => { state.negative = ev.target.value; } });
      neg.style.minHeight = '70px';
      const steps = h('input', { type: 'range', min: 4, max: e === 'horde' ? 40 : 50, value: String(Math.min(state.steps, e === 'horde' ? 40 : 50)) });
      const cfg = h('input', { type: 'range', min: 1, max: 15, step: 0.5, value: String(state.cfg) });
      const stepsLbl = h('span', null, String(state.steps));
      const cfgLbl = h('span', null, String(state.cfg));
      steps.oninput = () => { state.steps = Number(steps.value); stepsLbl.textContent = steps.value; };
      cfg.oninput = () => { state.cfg = Number(cfg.value); cfgLbl.textContent = cfg.value; };
      parts.push(field(t('image.negative'), neg));
      parts.push(h('div', { class: 'field' }, h('span', { class: 'label' }, t('image.steps'), stepsLbl), steps));
      parts.push(h('div', { class: 'field' }, h('span', { class: 'label' }, 'CFG', cfgLbl), cfg));
      if (e === 'a1111') parts.push(h('p', { class: 'subtle' }, t('image.a1111Help'), ' ', h('a', { href: '#/ajustes' }, t('nav.settings'))));
    }
    render(engineOptions, parts);
  }
  renderEngine();

  /* ------------------------------ Resultados ---------------------------- */
  const results = h('div', { class: 'media-grid single results' });
  const resultsWrap = h('div', { class: 'stack', hidden: true },
    h('div', { class: 'row between' },
      h('h2', { class: 'section-title', style: { margin: 0 } }, t('image.results')),
      h('a', { href: '#/galeria', class: 'btn sm ghost' }, icon('grid', 'sm'), h('span', null, t('image.openGallery')))),
    results);

  const genBtn = button(t('image.generate'), { variant: 'primary lg block', icon: 'sparkles', onClick: () => (state.busy ? cancel() : generate()) });
  const genLabel = genBtn.querySelector('span');

  function composePrompt() {
    const base = textarea.value.trim();
    if (state.mode === 'cinema') return buildCinemaPrompt(base, state.cinema);
    return applyStyle(base, state.style);
  }

  function setBusy(busy) {
    state.busy = busy;
    genLabel.textContent = busy ? t('common.cancel') : t('image.generate');
    genBtn.classList.toggle('primary', !busy);
    genBtn.classList.toggle('danger', busy);
  }

  function cancel() {
    state.controller?.abort();
  }

  function placeholderCard(ratioCss) {
    const bar = progressBar();
    bar.set(null);
    const status = h('span', null, t('image.generating'));
    const card = h('article', { class: 'result-card' },
      h('div', { class: 'result-media' },
        h('div', { class: 'result-placeholder skeleton', style: { '--ar': ratioCss } },
          h('div', { class: 'inner' }, h('span', { class: 'spinner' }), status, h('div', { style: { width: '160px' } }, bar)))));
    return { card, bar, status };
  }

  function progressText(p) {
    if (p.stage === 'download') return `${t('common.downloadingModel')} ${Math.round(p.progress || 0)}%`;
    if (p.stage === 'compile') return t('common.preparingModel');
    if (p.stage === 'queue') {
      if (p.processing) return t('image.queueProcessing');
      if (p.position) return t('image.queue', { pos: p.position, s: Math.max(1, Math.round(p.wait || 0)) });
      return t('image.queueWaiting');
    }
    if (p.stage === 'running' && p.step) return t(`image.step.${p.step}`);
    return t('image.generating');
  }

  function fillResult(card, item, url) {
    const img = h('img', { src: url, alt: item.prompt, loading: 'lazy' });
    render(card,
      h('div', { class: 'result-media checker' }, img),
      h('div', { class: 'result-actions' },
        button(t('common.download'), { variant: 'sm', icon: 'download', onClick: () => downloadItem(item) }),
        button(t('common.share'), { variant: 'sm', icon: 'share', onClick: () => shareItem(item) }),
        button(t('image.variation'), {
          variant: 'sm', icon: 'refresh',
          onClick: () => { state.seed = randomSeed(); generate({ prompt: item.prompt, count: 1 }); },
        }),
        button(t('gallery.edit'), { variant: 'sm', icon: 'wand', onClick: () => sendTo('ferramentas', { blob: item.blob, name: item.prompt }) }),
        iconButton('copy', t('image.copyPrompt'), async () => { await copyText(item.prompt); toast(t('common.copied'), { type: 'success' }); })),
      h('p', { class: 'result-meta' }, `${item.meta.engine} · ${item.meta.model || ''} · ${item.meta.width}×${item.meta.height} · seed ${item.meta.seed}`));
  }

  async function generate(override = {}) {
    const raw = textarea.value.trim();
    if (!raw && !override.prompt) { toast(t('image.needPrompt'), { type: 'error' }); textarea.focus(); return; }
    const prompt = override.prompt || composePrompt();
    const count = override.count || state.count;
    const settings = getSettings();
    const engine = state.engine;
    const { width, height } = engine === 'webgpu' ? { width: 512, height: 512 } : dimsForRatio(state.ratio);
    const ratioCss = engine === 'webgpu' ? '1 / 1' : ratioToCss(state.ratio);

    state.controller = new AbortController();
    const { signal } = state.controller;
    setBusy(true);
    resultsWrap.hidden = false;
    let okCount = 0;

    for (let i = 0; i < count; i++) {
      if (signal.aborted) break;
      const seed = state.lockSeed ? state.seed + i : (i === 0 ? state.seed : randomSeed());
      const { card, bar, status } = placeholderCard(ratioCss);
      results.prepend(card);
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      try {
        const out = await generateImage(engine, {
          prompt, width, height, seed, ratio: state.ratio,
          model: engine === 'horde' ? state.model : engine === 'webgpu' ? 'sd-turbo' : 'local',
          negative: state.negative, steps: state.steps, cfg: state.cfg, signal,
          onProgress: (p) => { status.textContent = progressText(p); bar.set(p.progress ?? null); },
        }, settings);
        const engineName = engine === 'horde' ? 'AI Horde' : t(`engine.${engine === 'webgpu' ? 'device' : 'server'}`);
        const modelName = engine === 'horde' ? (out.model || state.model || 'auto') : engine === 'webgpu' ? 'SD-Turbo' : 'Stable Diffusion';
        const meta = { engine: engineName, model: modelName, width: out.width, height: out.height, seed: out.seed ?? seed, mode: state.mode };
        const item = { kind: 'image', blob: out.blob, prompt, title: raw.slice(0, 60) || prompt.slice(0, 60), meta, source: 'image-studio' };
        if (settings.autoSave) {
          item.thumb = await makeThumbnail(out.blob).catch(() => null);
          Object.assign(item, await addItem(item));
        }
        fillResult(card, item, URL.createObjectURL(out.blob));
        okCount++;
      } catch (err) {
        if (err.name === 'AbortError') { card.remove(); break; }
        render(card, h('div', { class: 'empty' }, icon('alert'), h('strong', null, t('image.failed')), h('p', null, String(err.message || err)),
          button(t('common.retry'), { variant: 'sm', icon: 'refresh', onClick: () => { card.remove(); generate({ prompt, count: 1 }); } })));
        if (err.code === 'NO_WEBGPU') break;
      }
    }
    if (!state.lockSeed) state.seed = randomSeed();
    renderEngine();
    setBusy(false);
    state.controller = null;
    if (okCount) toast(t(getSettings().autoSave ? 'image.savedGallery' : 'image.done', { n: okCount }), { type: 'success' });
  }

  async function enhancePrompt() {
    const raw = textarea.value.trim();
    if (!raw) { setPrompt(randomPrompt()); return; }
    const settings = getSettings();
    const engine = settings.chatEngine;
    const usable = engine !== 'webllm' || webllmLoadedModel() === settings.webllmModel;
    if (!usable) {
      setPrompt(enhanceOffline(raw));
      toast(t('image.enhancedOffline'));
      return;
    }
    enhanceBtn.disabled = true;
    const lbl = enhanceBtn.querySelector('span');
    lbl.textContent = t('image.enhancing');
    try {
      const out = cleanLlmPrompt(await complete(engine, PROMPT_ENGINEER_SYSTEM, raw, settings));
      if (out) { setPrompt(out); toast(t('image.enhanced'), { type: 'success' }); } else setPrompt(enhanceOffline(raw));
    } catch (err) {
      setPrompt(enhanceOffline(raw));
      toast(`${t('image.enhancedOffline')} (${err.message})`);
    } finally {
      enhanceBtn.disabled = false;
      lbl.textContent = t('image.enhance');
    }
  }

  const el = h('div', { class: 'stack image-studio' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, t('image.title')), h('p', null, t('image.subtitle')))),
    modeSwitch,
    promptBox,
    quick,
    standardPanel,
    cinemaPanel,
    h('details', { class: 'disclosure', open: true },
      h('summary', null, h('span', { class: 'row nowrap' }, icon('sliders', 'sm'), t('image.engineAndOptions'))),
      h('div', { class: 'disclosure-body' }, engineSwitch, engineHelp, engineOptions)),
    h('div', { class: 'sticky-action' }, genBtn),
    resultsWrap);

  return {
    el,
    onShow(params) {
      if (params?.[0] === 'cinema') setMode('cinema');
      const intent = takeIntent('imagem');
      if (intent?.prompt) setPrompt(intent.prompt);
    },
  };
}
