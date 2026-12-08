/**
 * Faísca 3D — crie modelos 3D de graça: relevo de foto, letras/chaveiros,
 * litofanias e modelos completos com IA aberta (Hugging Face). Sem cadastro,
 * sem créditos e sem anúncios. Tudo fica salvo só no aparelho.
 */
import { h, render, icon, toast, downloadBlob, shareOrDownload, formatBytes } from './dom.js';
import { gallery, loadSettings, saveSettings } from './store.js';
import { reliefHeights, lithophaneHeights, buildSolid, gridSize, safeFileName } from './mesh.js';
import { loadImageCanvas, brightnessField, depthCanvas, depthField, sample } from './image.js';
import { prompt3D, describeCloudError, CLOUD_ENGINES } from './cloud-utils.js';

const page = document.getElementById('page');
const nav = document.getElementById('nav');

let settings = loadSettings();
let viewerMod = null; // módulo viewer.js (three.js), carregado sob demanda
let viewer = null;
const state = {
  photo: null, // { canvas, name, depth? }
  current: null, // { obj, meta, title, savedId }
  onCurrent: null,
  cloudJob: null,
  hordeJob: null,
  generatedImage: null, // { blob, url, prompt }
};

/* ---------------- Utilidades de interface ---------------- */

function topbar(title, { back = false, actions = [] } = {}) {
  return h('header', { class: 'topbar' },
    back ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Voltar', onclick: () => (history.length > 1 ? history.back() : go('#/')) }, icon('back')) : null,
    h('h1', { class: 'topbar-title' }, title),
    h('div', { class: 'topbar-actions' }, actions));
}

const go = (hash) => { if (location.hash !== hash) location.hash = hash; else route(); };
const fmt = (n, d = 0) => Number(n).toFixed(d).replace('.', ',');

function range(params, key, label, { min, max, step = 1, unit = '', digits = 0, hint = '' }, onChange) {
  const out = h('output', null, `${fmt(params[key], digits)}${unit}`);
  return h('label', { class: 'field range' },
    h('span', { class: 'field-head' }, h('span', null, label), out),
    h('input', {
      type: 'range', min, max, step, 'aria-label': label,
      oninput: (e) => { params[key] = Number(e.target.value); out.textContent = `${fmt(params[key], digits)}${unit}`; onChange(); },
      value: params[key],
    }),
    hint ? h('small', { class: 'hint' }, hint) : null);
}

function check(params, key, label, onChange) {
  return h('label', { class: 'field check' },
    h('input', { type: 'checkbox', onchange: (e) => { params[key] = e.target.checked; onChange(); }, checked: !!params[key] }),
    h('span', null, label));
}

function segmented(params, key, label, options, onChange) {
  const wrap = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label });
  const paint = () => wrap.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === String(params[key]))));
  for (const [v, text] of options) {
    wrap.append(h('button', { type: 'button', role: 'radio', dataset: { v }, onclick: () => { params[key] = v; paint(); onChange(); } }, text));
  }
  paint();
  return h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), wrap);
}

function status() {
  const el = h('p', { class: 'status', role: 'status' });
  return {
    el,
    set(text, kind = '') { el.textContent = text || ''; el.className = `status ${kind}`.trim(); },
  };
}

/** Executa fn com atraso e nunca duas vezes ao mesmo tempo. */
function scheduler(fn, delay = 160) {
  let timer, running = false, again = false;
  const run = async () => {
    if (running) { again = true; return; }
    running = true;
    try { await fn(); } finally {
      running = false;
      if (again) { again = false; run(); }
    }
  };
  const s = () => { clearTimeout(timer); timer = setTimeout(run, delay); };
  s.now = run;
  return s;
}

/* ---------------- Visualizador ---------------- */

async function ensureViewer() {
  if (viewer) return viewer;
  viewerMod ??= await import('./viewer.js');
  if (!viewerMod.webglAvailable()) return null;
  viewer = new viewerMod.Viewer();
  return viewer;
}

async function mountViewer(slot) {
  const v = await ensureViewer();
  if (!v) {
    render(slot, h('div', { class: 'viewer viewer-off' }, h('p', null, 'Seu navegador não tem WebGL ativado, então a prévia 3D não aparece. Os arquivos ainda podem ser gerados e baixados.')));
    return null;
  }
  v.mount(slot);
  return v;
}

function setCurrent(obj, meta, title, { keepCamera = false } = {}) {
  state.current = { obj, meta, title, savedId: null };
  viewer?.setObject(obj, meta, { keepCamera });
  state.onCurrent?.();
}

function clearCurrent() {
  state.current = null;
  viewer?.clear();
  state.onCurrent?.();
}

/* ---------------- Salvar e exportar ---------------- */

async function saveCurrent({ glbBlob = null } = {}) {
  const cur = state.current;
  if (!cur) return null;
  if (cur.savedId) return cur.savedId;
  const glb = glbBlob || await viewerMod.exportGLB(cur.obj, cur.meta);
  const thumb = viewer ? await viewer.thumbnail() : null;
  const item = await gallery.add({ title: cur.title, kind: cur.meta.kind, glb, thumb, meta: cur.meta });
  cur.savedId = item.id;
  state.onCurrent?.();
  return item.id;
}

async function exportAs(fmtName, obj, meta, title, { share = false } = {}) {
  try {
    let blob;
    if (fmtName === 'stl') blob = viewerMod.exportSTL(obj, meta, settings.printSize);
    else if (fmtName === 'obj') blob = viewerMod.exportOBJ(obj);
    else blob = await viewerMod.exportGLB(obj, meta);
    const name = safeFileName(title, fmtName);
    if (share) {
      const r = await shareOrDownload(blob, name, title);
      if (r === 'downloaded') toast(`Baixado: ${name}`);
    } else {
      downloadBlob(blob, name);
      toast(`Baixado: ${name} (${formatBytes(blob.size)})`);
    }
  } catch (err) {
    toast(`Não foi possível exportar: ${err.message}`, { error: true });
  }
}

function exportButtons(getModel) {
  const btn = (label, fmtName, sub, opts) => h('button', {
    class: 'btn', type: 'button',
    onclick: () => { const m = getModel(); if (m) exportAs(fmtName, m.obj, m.meta, m.title, opts); },
  }, icon(opts?.share ? 'share' : fmtName === 'stl' ? 'printer' : 'download'), h('span', null, label, sub ? h('small', null, sub) : null));
  return h('div', { class: 'actions' },
    btn('STL', 'stl', 'impressão 3D'),
    btn('GLB', 'glb', 'apps e jogos'),
    btn('OBJ', 'obj', 'editores'),
    btn('Compartilhar', 'glb', 'arquivo GLB', { share: true }));
}

/** Barra de resultado das telas de criação: dimensões, salvar e baixar. */
function resultBar() {
  const dims = h('p', { class: 'dims' });
  const saveBtn = h('button', {
    class: 'btn primary', type: 'button',
    onclick: async () => {
      saveBtn.disabled = true;
      try {
        await saveCurrent();
        toast('Salvo na galeria');
      } catch (err) {
        toast(`Não foi possível salvar: ${err.message}`, { error: true });
      }
      update();
    },
  });
  const exports = exportButtons(() => state.current);
  const el = h('section', { class: 'result', hidden: true }, dims, saveBtn, exports);
  function update() {
    const cur = state.current;
    el.hidden = !cur;
    if (!cur) return;
    const [x, y, z] = viewerMod.measure(cur.obj, cur.meta, settings.printSize);
    dims.textContent = `Tamanho para impressão: ${fmt(x)} × ${fmt(y)} × ${fmt(z, 1)} mm`;
    saveBtn.disabled = !!cur.savedId;
    render(saveBtn, icon(cur.savedId ? 'check' : 'save'), cur.savedId ? 'Salvo na galeria' : 'Salvar na galeria');
  }
  state.onCurrent = update;
  return el;
}

/* ---------------- Foto ---------------- */

function photoPicker(onPick, { label = 'Escolha uma foto' } = {}) {
  const thumb = h('div', { class: 'photo-thumb' });
  const paint = () => {
    if (!state.photo) { render(thumb, icon('image', 'big')); return; }
    const c = document.createElement('canvas');
    const src = state.photo.canvas;
    const k = 160 / Math.max(src.width, src.height);
    c.width = Math.round(src.width * k);
    c.height = Math.round(src.height * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    render(thumb, c);
  };
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      state.photo = { canvas: await loadImageCanvas(file, 1024), name: file.name.replace(/\.[^.]+$/, '') };
      paint();
      onPick();
    } catch (err) {
      toast(err.message, { error: true });
    }
  };
  const gal = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: pick });
  const cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: pick });
  paint();
  return h('div', { class: 'photo-picker' },
    thumb,
    h('div', { class: 'photo-buttons' },
      h('p', { class: 'field-label' }, label),
      h('button', { class: 'btn', type: 'button', onclick: () => gal.click() }, icon('image'), 'Galeria'),
      h('button', { class: 'btn', type: 'button', onclick: () => cam.click() }, icon('photo'), 'Câmera')),
    gal, cam);
}

async function ensureDepth(st) {
  const p = state.photo;
  if (p.depth) return p.depth;
  st.set('Preparando a IA de profundidade (só na primeira vez baixa ~27 MB)…');
  viewer?.setBusy('Calculando profundidade…');
  try {
    p.depth = await depthCanvas(p.canvas, {
      onProgress: (e) => {
        if (e.stage === 'download') st.set(`Baixando a IA de profundidade… ${Math.round(e.progress || 0)}%`);
        else if (e.stage === 'running') st.set('Calculando a profundidade da foto…');
      },
    });
    st.set('');
    return p.depth;
  } finally {
    viewer?.setBusy('');
  }
}

/* ---------------- Telas ---------------- */

function pageHome() {
  const card = (hash, ico, title, desc, tag) => h('a', { class: 'card', href: hash },
    h('span', { class: 'card-icon' }, icon(ico)),
    h('span', { class: 'card-body' }, h('strong', null, title), h('span', null, desc),
      tag ? h('span', { class: `tag ${tag[1]}` }, tag[0]) : null));
  const fileIn = h('input', { type: 'file', accept: '.glb,.gltf,.stl,.obj,model/gltf-binary,model/stl', hidden: true, onchange: (e) => openFile(e) });
  render(page,
    h('header', { class: 'hero' },
      h('img', { src: './icons/icon.svg', width: 56, height: 56, alt: '' }),
      h('div', null, h('h1', null, 'Faísca 3D'), h('p', null, 'Crie modelos 3D de graça — sem cadastro, sem créditos, sem anúncios.'))),
    h('nav', { class: 'cards', 'aria-label': 'O que criar' },
      card('#/relevo', 'relief', 'Foto → Relevo 3D', 'Transforma qualquer foto em uma peça 3D em relevo, com as cores da foto.', ['No aparelho', 'ok']),
      card('#/ia', 'sparkle', 'Foto → Modelo 3D com IA', 'Um objeto da foto vira um modelo 3D completo (dá para girar 360°).', ['Nuvem grátis', 'cloud']),
      card('#/texto-ia', 'text', 'Texto → Modelo 3D com IA', 'Descreva o que quer ("um dragão de brinquedo") e a IA cria.', ['Nuvem grátis', 'cloud']),
      card('#/letras', 'cube', 'Letras 3D e chaveiros', 'Nomes, placas e chaveiros com furo para argola, prontos para imprimir.', ['No aparelho', 'ok']),
      card('#/litofania', 'lamp', 'Litofania', 'Foto impressa em 3D que aparece quando colocada contra a luz.', ['No aparelho', 'ok'])),
    h('button', { class: 'card card-btn', type: 'button', onclick: () => fileIn.click() },
      h('span', { class: 'card-icon' }, icon('file')),
      h('span', { class: 'card-body' }, h('strong', null, 'Abrir arquivo 3D'), h('span', null, 'Veja e converta arquivos GLB, STL e OBJ (ex.: GLB → STL para imprimir).'))),
    fileIn,
    h('section', { class: 'note' },
      h('h2', null, 'Por que é grátis?'),
      h('p', null, 'Relevo, letras e litofania são calculados no seu próprio celular. Os modelos com IA usam projetos de código aberto (TRELLIS, TripoSR, Hunyuan3D) nos servidores gratuitos do Hugging Face e da AI Horde, que têm uma cota diária por pessoa — se ela acabar, é só esperar ou usar as opções no aparelho.')));
}

async function openFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  try {
    await ensureViewer();
    viewerMod ??= await import('./viewer.js');
    const meta = ext === 'stl' ? { upAxis: 'z', unit: 'mm', kind: 'arquivo' } : { upAxis: 'y', kind: 'arquivo' };
    const obj = await viewerMod.loadModel(file, ext);
    const glb = ext === 'glb' ? file : await viewerMod.exportGLB(obj, meta);
    const item = await gallery.add({ title: file.name.replace(/\.[^.]+$/, ''), kind: 'arquivo', glb, thumb: null, meta });
    go(`#/modelo/${item.id}`);
  } catch (err) {
    toast(`Não foi possível abrir: ${err.message}`, { error: true });
  }
}

/* ----- Relevo ----- */

const relief = { method: 'ia', height: 6, detail: 160, smooth: 1, cutoff: 0, invert: false, width: 100, base: 2, color: true };

async function pageRelief() {
  const st = status();
  const slot = h('div', { class: 'viewer-slot' });
  let photoKey = null;
  const rebuild = scheduler(async () => {
    const p = state.photo;
    if (!p) return;
    let field;
    const { w, h: gh } = gridSize(p.canvas.width, p.canvas.height, relief.detail);
    if (relief.method === 'ia') {
      try {
        field = depthField(await ensureDepth(st), w, gh);
      } catch (err) {
        relief.method = 'brilho';
        methodEl.replaceWith(methodEl = methodField());
        console.warn('profundidade:', err);
        st.set('A IA de profundidade não carregou agora (ela precisa de internet na primeira vez). Usando o brilho da foto, que funciona sem internet.', 'warn');
      }
    }
    field ??= brightnessField(p.canvas, w, gh);
    const heights = reliefHeights(field, w, gh, relief);
    const solid = buildSolid(heights, w, gh, { width: relief.width, base: relief.base });
    const obj = viewerMod.meshFromSolid(solid, { image: relief.color ? p.canvas : null });
    const same = photoKey === p.canvas;
    photoKey = p.canvas;
    setCurrent(obj, { upAxis: 'z', unit: 'mm', kind: 'relevo' }, p.name || 'Relevo', { keepCamera: same });
  });
  const methodField = () => segmented(relief, 'method', 'Profundidade', [['ia', 'IA (melhor)'], ['brilho', 'Brilho da foto']], rebuild);
  let methodEl = methodField();
  render(page,
    topbar('Foto → Relevo 3D', { back: true }),
    slot,
    photoPicker(rebuild),
    st.el,
    resultBar(),
    h('section', { class: 'panel' },
      methodEl,
      range(relief, 'height', 'Altura do relevo', { min: 1, max: 25, step: 0.5, unit: ' mm', digits: 1 }, rebuild),
      range(relief, 'cutoff', 'Recortar o fundo', { min: 0, max: 0.7, step: 0.02, digits: 2, hint: 'Achata as partes mais distantes (o fundo da foto).' }, rebuild),
      range(relief, 'smooth', 'Suavizar', { min: 0, max: 5, step: 1 }, rebuild),
      range(relief, 'detail', 'Detalhe', { min: 48, max: 256, step: 8, unit: ' pontos', hint: 'Mais detalhe = arquivo maior e mais lento no celular.' }, rebuild),
      range(relief, 'width', 'Largura', { min: 30, max: 250, step: 5, unit: ' mm' }, rebuild),
      range(relief, 'base', 'Espessura da base', { min: 0.6, max: 8, step: 0.2, unit: ' mm', digits: 1 }, rebuild),
      check(relief, 'invert', 'Inverter (o que é alto fica baixo)', rebuild),
      check(relief, 'color', 'Mostrar as cores da foto', rebuild)),
    h('p', { class: 'tip' }, 'Dica: para desenhos e logotipos (traço escuro em fundo claro), use "Brilho da foto" com "Inverter".'));
  await mountViewer(slot);
  if (state.photo) rebuild.now(); else clearCurrent();
}

/* ----- Litofania ----- */

const litho = { width: 100, min: 0.8, max: 3.2, frame: 3, detail: 200, light: true };

async function pageLitho() {
  const slot = h('div', { class: 'viewer-slot' });
  let photoKey = null;
  const rebuild = scheduler(async () => {
    const p = state.photo;
    if (!p) return;
    const { w, h: gh } = gridSize(p.canvas.width, p.canvas.height, litho.detail);
    const lum = brightnessField(p.canvas, w, gh);
    const cell = litho.width / (w - 1);
    const min = Math.min(litho.min, litho.max - 0.2);
    const t = lithophaneHeights(lum, w, gh, { min, max: litho.max, frame: Math.round(litho.frame / cell), smooth: 0 });
    const base = 0.2;
    for (let i = 0; i < t.length; i++) t[i] -= base;
    const solid = buildSolid(t, w, gh, { width: litho.width, base });
    // Prévia "contra a luz": partes finas ficam claras.
    let image = null;
    if (litho.light) {
      image = document.createElement('canvas');
      image.width = w;
      image.height = gh;
      const ctx = image.getContext('2d');
      const img = ctx.createImageData(w, gh);
      for (let i = 0; i < t.length; i++) {
        const v = Math.round(255 * Math.exp(-((t[i] + base - min) / Math.max(0.1, litho.max - min)) * 2.2));
        img.data[i * 4] = Math.min(255, v + 18);
        img.data[i * 4 + 1] = Math.min(255, Math.round(v * 0.93) + 10);
        img.data[i * 4 + 2] = Math.round(v * 0.78);
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }
    const obj = viewerMod.meshFromSolid(solid, { image, color: '#f3efe6', sideColor: '#d8d2c4' });
    const same = photoKey === p.canvas;
    photoKey = p.canvas;
    setCurrent(obj, { upAxis: 'z', unit: 'mm', kind: 'litofania' }, `Litofania ${p.name || ''}`.trim(), { keepCamera: same });
  });
  render(page,
    topbar('Litofania', { back: true }),
    slot,
    photoPicker(rebuild),
    resultBar(),
    h('section', { class: 'panel' },
      range(litho, 'width', 'Largura', { min: 50, max: 250, step: 5, unit: ' mm' }, rebuild),
      range(litho, 'min', 'Espessura mínima (partes claras)', { min: 0.4, max: 2, step: 0.1, unit: ' mm', digits: 1 }, rebuild),
      range(litho, 'max', 'Espessura máxima (partes escuras)', { min: 1.6, max: 6, step: 0.1, unit: ' mm', digits: 1 }, rebuild),
      range(litho, 'frame', 'Moldura', { min: 0, max: 10, step: 1, unit: ' mm' }, rebuild),
      range(litho, 'detail', 'Detalhe', { min: 80, max: 320, step: 10, unit: ' pontos' }, rebuild),
      check(litho, 'light', 'Prévia contra a luz', rebuild)),
    h('p', { class: 'tip' }, 'Para imprimir: filamento branco, peça em pé, 100% de preenchimento e camadas finas (0,12 mm). Depois, coloque contra uma janela ou lâmpada.'));
  await mountViewer(slot);
  if (state.photo) rebuild.now(); else clearCurrent();
}

/* ----- Letras ----- */

const letters = { text: 'Faísca', font: 'sans', size: 14, depth: 3, plate: 'chaveiro', plateDepth: 2, bevel: true, color: '#ffb347', plateColor: '#5b4b8a' };

async function pageLetters() {
  const slot = h('div', { class: 'viewer-slot' });
  const st = status();
  let first = true;
  const rebuild = scheduler(async () => {
    try {
      const obj = await viewerMod.textObject(letters);
      setCurrent(obj, { upAxis: 'z', unit: 'mm', kind: 'letras' }, letters.text.split('\n')[0] || 'Letras 3D', { keepCamera: !first });
      first = false;
      st.set('');
    } catch (err) {
      st.set(`Não foi possível montar as letras: ${err.message}`, 'error');
    }
  }, 250);
  const color = (key, label) => h('label', { class: 'field color' }, h('span', null, label),
    h('input', { type: 'color', oninput: (e) => { letters[key] = e.target.value; rebuild(); }, value: letters[key] }));
  render(page,
    topbar('Letras 3D', { back: true }),
    slot,
    h('section', { class: 'panel' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Texto (até 2 linhas)'),
        h('textarea', {
          rows: 2, maxlength: 60, 'aria-label': 'Texto',
          oninput: (e) => { letters.text = e.target.value.split('\n').slice(0, 2).join('\n'); rebuild(); },
          value: letters.text,
        })),
      segmented(letters, 'plate', 'Fundo', [['chaveiro', 'Chaveiro'], ['placa', 'Placa'], ['none', 'Só letras']], rebuild),
      segmented(letters, 'font', 'Fonte', [['sans', 'Moderna'], ['serif', 'Clássica']], rebuild),
      range(letters, 'size', 'Altura das letras', { min: 5, max: 60, step: 1, unit: ' mm' }, rebuild),
      range(letters, 'depth', 'Relevo das letras', { min: 0.6, max: 12, step: 0.2, unit: ' mm', digits: 1 }, rebuild),
      range(letters, 'plateDepth', 'Espessura do fundo', { min: 1, max: 6, step: 0.2, unit: ' mm', digits: 1 }, rebuild),
      check(letters, 'bevel', 'Bordas arredondadas', rebuild),
      h('div', { class: 'colors' }, color('color', 'Cor das letras'), color('plateColor', 'Cor do fundo'))),
    st.el,
    resultBar());
  await mountViewer(slot);
  if (!viewerMod) viewerMod = await import('./viewer.js');
  rebuild.now();
}

/* ----- IA: foto → 3D ----- */

async function runCloud(engineId, onUpdate) {
  if (!state.photo) return;
  const controller = new AbortController();
  const engine = CLOUD_ENGINES.find((e) => e.id === engineId);
  const job = { status: 'Começando…', controller, engine, error: null, done: false, onUpdate };
  state.cloudJob = job;
  const notify = () => job.onUpdate?.();
  notify();
  try {
    const { generateCloud } = await import('./cloud.js');
    const image = await new Promise((res) => state.photo.canvas.toBlob(res, 'image/png'));
    const { blob, ext, space } = await generateCloud({
      engineId, image, settings, signal: controller.signal,
      onStatus: (t) => { job.status = t; notify(); },
    });
    await ensureViewer();
    viewerMod ??= await import('./viewer.js');
    const meta = { upAxis: 'y', kind: 'ia', engine: engine.name, space };
    const obj = await viewerMod.loadModel(blob, ext);
    meta.colored = viewerMod.hasColors(obj);
    let glb = ext === 'glb' ? blob : null;
    if (!meta.colored) {
      // O servidor devolveu só a forma: pinta com a própria foto, projetada de frente.
      job.status = 'Pintando o modelo com a sua foto…';
      notify();
      viewerMod.paintWithPhoto(obj, state.photo.canvas, { front: '+z', mirror: false });
      meta.colored = 'foto';
      meta.paint = { front: '+z', mirror: false };
      glb = null;
    }
    glb ??= await viewerMod.exportGLB(obj, meta);
    const photo = await new Promise((res) => state.photo.canvas.toBlob(res, 'image/jpeg', 0.9));
    const title = `${state.photo.name || 'Modelo'} (${engine.name})`;
    const item = await gallery.add({ title, kind: 'ia', glb, thumb: null, meta, photo });
    job.done = true;
    job.itemId = item.id;
    job.status = 'Pronto! Salvo na galeria.';
    toast(meta.colored === 'foto' ? 'Pronto! O modelo foi pintado com a sua foto' : 'Modelo 3D pronto e salvo na galeria');
  } catch (err) {
    job.error = err.name === 'AbortError' ? 'Cancelado.' : describeCloudError(err);
    job.status = '';
  } finally {
    if (state.cloudJob === job) notify();
  }
}

async function pageCloud() {
  const st = status();
  const engineParams = { engine: settings.cloudEngine };
  const goBtn = h('button', { class: 'btn primary big', type: 'button' }, icon('sparkle'), 'Gerar modelo 3D');
  const cancelBtn = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => state.cloudJob?.controller.abort() }, icon('close'), 'Cancelar');
  const fallback = h('div', { class: 'actions', hidden: true },
    h('a', { class: 'btn', href: '#/relevo' }, icon('relief'), 'Fazer relevo no aparelho'));
  const paint = () => {
    const job = state.cloudJob;
    const running = job && !job.done && !job.error;
    goBtn.disabled = !!running || !state.photo;
    cancelBtn.hidden = !running;
    fallback.hidden = !job?.error;
    if (!job) { st.set(state.photo ? '' : 'Escolha uma foto para começar.'); return; }
    if (job.error) st.set(job.error, 'error');
    else st.set(job.status, running ? 'busy' : 'ok');
    if (job.done && job.itemId && !job.shown) { job.shown = true; go(`#/modelo/${job.itemId}`); }
  };
  goBtn.addEventListener('click', () => {
    settings = saveSettings({ cloudEngine: engineParams.engine });
    runCloud(engineParams.engine, paint);
  });
  if (state.cloudJob) state.cloudJob.onUpdate = paint;
  const engines = h('div', { class: 'engines', role: 'radiogroup', 'aria-label': 'Modelo de IA' },
    CLOUD_ENGINES.map((e) => h('label', { class: 'engine' },
      h('input', { type: 'radio', name: 'engine', onchange: () => { engineParams.engine = e.id; }, checked: e.id === engineParams.engine }),
      h('span', null, h('strong', null, e.name, h('small', null, ` · ${e.by}`)), h('span', null, e.note)))));
  render(page,
    topbar('Foto → Modelo 3D com IA', { back: true }),
    photoPicker(() => { if (state.cloudJob?.error || state.cloudJob?.done) state.cloudJob = null; paint(); }, { label: 'Foto de UM objeto, inteiro, com fundo simples' }),
    h('section', { class: 'panel' }, h('span', { class: 'field-label' }, 'Modelo de IA (todos gratuitos e abertos)'), engines),
    h('div', { class: 'actions' }, goBtn, cancelBtn),
    st.el,
    fallback,
    h('p', { class: 'tip' }, 'A geração roda nos servidores gratuitos do Hugging Face, com fila e cota diária por pessoa. Pode deixar esta tela: quando terminar, o modelo é salvo na galeria. Com um token grátis do Hugging Face (em Ajustes) a cota aumenta.'));
  paint();
}

/* ----- IA: texto → imagem → 3D ----- */

async function pageTextAI() {
  const st = status();
  const params = { prompt: state.generatedImage?.prompt || '' };
  const preview = h('div', { class: 'gen-preview' });
  const goBtn = h('button', { class: 'btn primary big', type: 'button' }, icon('sparkle'), 'Criar imagem');
  const cancelBtn = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => state.hordeJob?.controller.abort() }, icon('close'), 'Cancelar');
  const next = h('div', { class: 'actions', hidden: true },
    h('button', { class: 'btn primary', type: 'button', onclick: () => usePhoto('#/ia') }, icon('sparkle'), 'Virar modelo 3D (IA)'),
    h('button', { class: 'btn', type: 'button', onclick: () => usePhoto('#/relevo') }, icon('relief'), 'Virar relevo (no aparelho)'));
  async function usePhoto(hash) {
    const g = state.generatedImage;
    if (!g) return;
    state.photo = { canvas: await loadImageCanvas(g.blob, 1024), name: g.prompt.slice(0, 30) };
    if (state.cloudJob?.done || state.cloudJob?.error) state.cloudJob = null;
    go(hash);
  }
  const paint = () => {
    const job = state.hordeJob;
    const running = job && !job.done && !job.error;
    goBtn.disabled = !!running;
    cancelBtn.hidden = !running;
    const g = state.generatedImage;
    render(preview, g ? h('img', { src: g.url, alt: `Imagem gerada: ${g.prompt}` }) : null);
    next.hidden = !g || !!running;
    if (!job) st.set('');
    else if (job.error) st.set(job.error, 'error');
    else st.set(job.status, running ? 'busy' : 'ok');
  };
  goBtn.addEventListener('click', async () => {
    const text = params.prompt.trim();
    if (text.length < 3) { st.set('Escreva o que você quer criar.', 'error'); return; }
    const { hordeImage } = await import('./horde.js');
    const job = { status: 'Enviando para a fila da AI Horde…', controller: new AbortController() };
    state.hordeJob = job;
    job.onUpdate = paint;
    paint();
    try {
      const blob = await hordeImage({
        prompt: prompt3D(text), apiKey: settings.hordeKey, signal: job.controller.signal,
        onProgress: ({ position, wait, processing }) => {
          job.status = processing ? 'Desenhando…' : `Na fila: posição ${position ?? '?'} · ~${Math.max(1, Math.round((wait || 0)))} s`;
          job.onUpdate?.();
        },
      });
      if (state.generatedImage?.url) URL.revokeObjectURL(state.generatedImage.url);
      state.generatedImage = { blob, url: URL.createObjectURL(blob), prompt: text };
      job.done = true;
      job.status = 'Imagem pronta! Agora transforme em 3D:';
    } catch (err) {
      job.error = err.name === 'AbortError' ? 'Cancelado.' : err.message;
    }
    job.onUpdate?.();
  });
  if (state.hordeJob) state.hordeJob.onUpdate = paint;
  render(page,
    topbar('Texto → Modelo 3D', { back: true }),
    h('section', { class: 'panel' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'O que você quer criar?'),
        h('textarea', { rows: 3, maxlength: 400, placeholder: 'ex.: a cute toy robot, um vaso de cerâmica azul, a red sports car', oninput: (e) => { params.prompt = e.target.value; }, value: params.prompt })),
      h('small', { class: 'hint' }, 'Funciona em português, mas em inglês a IA costuma acertar mais. Descreva um único objeto.')),
    h('div', { class: 'actions' }, goBtn, cancelBtn),
    st.el,
    preview,
    next,
    h('p', { class: 'tip' }, 'Passo 1: a AI Horde (rede gratuita de voluntários) desenha o objeto. Passo 2: você escolhe virar modelo 3D completo com IA ou relevo no aparelho.'));
  paint();
}

/* ----- Galeria ----- */

const KIND = { relevo: 'Relevo', litofania: 'Litofania', letras: 'Letras', ia: 'IA', arquivo: 'Arquivo' };
const thumbUrls = [];

async function pageGallery() {
  thumbUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  const list = h('div', { class: 'grid' });
  render(page, topbar('Galeria'), list);
  const items = await gallery.list();
  if (!items.length) {
    render(list, h('div', { class: 'empty' }, icon('gallery', 'big'), h('p', null, 'Seus modelos salvos aparecem aqui.'), h('a', { class: 'btn primary', href: '#/' }, icon('create'), 'Criar um modelo')));
    return;
  }
  render(list, items.map((it) => {
    let img;
    if (it.thumb) {
      const u = URL.createObjectURL(it.thumb);
      thumbUrls.push(u);
      img = h('img', { src: u, alt: '', loading: 'lazy' });
    } else img = icon('cube', 'big');
    return h('a', { class: 'tile', href: `#/modelo/${it.id}` },
      h('span', { class: 'tile-img' }, img),
      h('span', { class: 'tile-title' }, it.title || 'Modelo'),
      h('span', { class: 'tile-sub' }, `${KIND[it.kind] || '3D'} · ${new Date(it.created).toLocaleDateString('pt-BR')}`));
  }));
}

async function pageModel(id) {
  const slot = h('div', { class: 'viewer-slot tall' });
  const st = status();
  const item = await gallery.get(id);
  if (!item) { render(page, topbar('Modelo', { back: true }), h('p', { class: 'empty' }, 'Modelo não encontrado.')); return; }
  const title = h('h1', { class: 'topbar-title' }, item.title);
  const model = { obj: null, meta: item.meta || {}, title: item.title };
  const dims = h('p', { class: 'dims' });
  const sizeParams = { printSize: settings.printSize };
  const paintDims = () => {
    if (!model.obj) return;
    const [x, y, z] = viewerMod.measure(model.obj, model.meta, sizeParams.printSize);
    dims.textContent = `Tamanho para impressão: ${fmt(x)} × ${fmt(y)} × ${fmt(z)} mm · arquivo ${formatBytes(item.glb?.size)}`;
  };
  const sizeField = model.meta.unit === 'mm' ? null : range(sizeParams, 'printSize', 'Maior lado no STL', { min: 20, max: 300, step: 5, unit: ' mm' }, () => {
    settings = saveSettings({ printSize: sizeParams.printSize });
    paintDims();
  });
  const paintPanel = h('section', { class: 'panel', hidden: true });
  render(page,
    h('header', { class: 'topbar' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Voltar', onclick: () => go('#/galeria') }, icon('back')),
      title,
      h('div', { class: 'topbar-actions' },
        h('button', {
          class: 'icon-btn', type: 'button', 'aria-label': 'Renomear',
          onclick: async () => {
            const name = prompt('Novo nome:', model.title);
            if (!name?.trim()) return;
            model.title = name.trim().slice(0, 80);
            title.textContent = model.title;
            await gallery.update(id, { title: model.title });
          },
        }, icon('edit')),
        h('button', {
          class: 'icon-btn', type: 'button', 'aria-label': 'Excluir',
          onclick: async () => {
            if (!confirm('Excluir este modelo da galeria?')) return;
            await gallery.remove(id);
            toast('Modelo excluído');
            go('#/galeria');
          },
        }, icon('trash')))),
    slot,
    paintPanel,
    st.el,
    dims,
    sizeField,
    exportButtons(() => model.obj && model),
    model.meta.kind === 'ia' ? h('p', { class: 'tip' }, 'Modelos de IA podem precisar de reparo antes de imprimir: abra o STL no fatiador (Cura, PrusaSlicer, Bambu Studio) e use "reparar malha", se ele pedir.') : null);
  await mountViewer(slot);
  viewerMod ??= await import('./viewer.js');
  try {
    viewer?.setBusy('Abrindo…');
    model.obj = await viewerMod.loadModel(item.glb, 'glb', model.meta);
    state.current = null;
    state.onCurrent = null;
    viewer?.setObject(model.obj, model.meta);
    paintDims();
    if (model.meta.kind === 'ia' || model.meta.colored === 'foto') setupPaint(item, model, paintPanel);
    if (!item.thumb && viewer) {
      requestAnimationFrame(async () => {
        const thumb = await viewer.thumbnail();
        if (thumb) await gallery.update(id, { thumb });
      });
    }
  } catch (err) {
    st.set(`Não foi possível abrir o modelo: ${err.message}`, 'error');
  } finally {
    viewer?.setBusy('');
  }
}

/** Painel "Cores da foto": pinta o modelo com a foto e deixa acertar o lado. */
async function setupPaint(item, model, panel) {
  const ps = { front: model.meta.paint?.front || '+z', mirror: !!model.meta.paint?.mirror };
  let photo = item.photo ? await loadImageCanvas(item.photo, 1024).catch(() => null) : null;
  let photoBlob = item.photo || null;
  const { nextFront } = await import('./paint.js');
  const info = h('p', { class: 'hint' });
  const saveBtn = h('button', { class: 'btn primary', type: 'button', disabled: true }, icon('save'), 'Salvar cores');
  const turnBtn = h('button', { class: 'btn', type: 'button' }, icon('rotate'), 'Girar a foto');
  const mirrorBtn = h('button', { class: 'btn', type: 'button' }, icon('photo'), 'Espelhar');
  const pickIn = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const pickBtn = h('button', { class: 'btn', type: 'button', onclick: () => pickIn.click() }, icon('image'), photo ? 'Outra foto' : 'Escolher a foto');
  const paint = () => {
    if (!photo) return;
    viewerMod.paintWithPhoto(model.obj, photo, ps);
    viewer?.setWireframe(viewer.wire);
    viewer?.requestRender();
    model.meta = { ...model.meta, colored: 'foto', paint: { ...ps } };
    saveBtn.disabled = false;
    paintInfo();
  };
  const paintInfo = () => {
    turnBtn.disabled = mirrorBtn.disabled = !photo;
    info.textContent = !photo
      ? 'Este modelo veio sem cores. Escolha a foto usada para gerar e o app pinta o modelo com ela.'
      : model.meta.colored === 'foto'
        ? 'As cores vêm da sua foto, projetada de frente. Se o rosto ficou de lado ou de costas, toque em "Girar a foto"; se ficou invertido, em "Espelhar".'
        : 'Pinte o modelo com as cores da foto.';
  };
  turnBtn.addEventListener('click', () => { ps.front = nextFront(ps.front); paint(); });
  mirrorBtn.addEventListener('click', () => { ps.mirror = !ps.mirror; paint(); });
  pickIn.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    photo = await loadImageCanvas(file, 1024);
    photoBlob = await new Promise((res) => photo.toBlob(res, 'image/jpeg', 0.9));
    render(pickBtn, icon('image'), 'Outra foto');
    paint();
  });
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      const glb = await viewerMod.exportGLB(model.obj, model.meta);
      const thumb = viewer ? await viewer.thumbnail() : item.thumb;
      await gallery.update(item.id, { glb, thumb, meta: model.meta, photo: photoBlob });
      item.glb = glb;
      toast('Cores salvas na galeria');
    } catch (err) {
      saveBtn.disabled = false;
      toast(`Não foi possível salvar: ${err.message}`, { error: true });
    }
  });
  render(panel, h('h2', null, 'Cores da foto'), info, h('div', { class: 'actions' }, turnBtn, mirrorBtn, pickBtn, saveBtn), pickIn);
  panel.hidden = false;
  paintInfo();
  if (photo && model.meta.colored !== 'foto') paint();
}

/* ----- Ajustes ----- */

async function pageSettings() {
  const field = (label, key, { type = 'text', placeholder = '', hint = '', link = null } = {}) => h('label', { class: 'field' },
    h('span', { class: 'field-label' }, label),
    h('input', {
      type, placeholder, autocomplete: 'off', spellcheck: 'false',
      onchange: (e) => { settings = saveSettings({ [key]: e.target.value.trim() }); toast('Ajuste salvo'); },
      value: settings[key] || '',
    }),
    hint ? h('small', { class: 'hint' }, hint, link ? [' ', h('a', { href: link[1], target: '_blank', rel: 'noopener noreferrer' }, link[0])] : null) : null);
  const spaceFields = CLOUD_ENGINES.map((e) => h('label', { class: 'field' },
    h('span', { class: 'field-label' }, `Space do ${e.name}`),
    h('input', {
      type: 'text', placeholder: e.space, autocomplete: 'off', spellcheck: 'false',
      onchange: (ev) => { settings = saveSettings({ spaces: { ...settings.spaces, [e.id]: ev.target.value.trim() } }); toast('Ajuste salvo'); },
      value: settings.spaces?.[e.id] || '',
    })));
  const usage = h('p', { class: 'hint' });
  render(page,
    topbar('Ajustes'),
    h('section', { class: 'panel' },
      h('h2', null, 'Nuvem grátis (opcional)'),
      field('Token do Hugging Face', 'hfToken', { type: 'password', placeholder: 'hf_…', hint: 'Opcional. Uma conta grátis dá mais cota diária de GPU. Crie um token do tipo "Read" em', link: ['huggingface.co/settings/tokens', 'https://huggingface.co/settings/tokens'] }),
      field('Chave da AI Horde', 'hordeKey', { type: 'password', placeholder: 'anônimo', hint: 'Opcional. Uma chave grátis faz a fila andar mais rápido:', link: ['aihorde.net/register', 'https://aihorde.net/register'] }),
      h('details', null, h('summary', null, 'Avançado: trocar o Space de cada modelo'),
        h('p', { class: 'hint' }, 'Se um Space sair do ar, você pode apontar para uma cópia (formato dono/nome).'), spaceFields)),
    h('section', { class: 'panel' },
      h('h2', null, 'Galeria'),
      usage,
      h('button', {
        class: 'btn danger', type: 'button',
        onclick: async () => {
          if (!confirm('Apagar TODOS os modelos da galeria? Isso não pode ser desfeito.')) return;
          await gallery.clear();
          toast('Galeria apagada');
          paintUsage();
        },
      }, icon('trash'), 'Apagar toda a galeria')),
    h('section', { class: 'panel about' },
      h('h2', null, 'Sobre'),
      h('p', null, 'Faísca 3D é gratuito, de código aberto (MIT), sem anúncios e sem cadastro. Seus modelos e ajustes ficam só neste aparelho. Os tokens opcionais são enviados apenas ao serviço correspondente.'),
      h('p', null, 'Usa three.js (MIT), Depth Anything V2 (Apache-2.0) via transformers.js, Gradio client, fontes Droid (Apache-2.0), AI Horde e Spaces do Hugging Face: TRELLIS (MIT), TripoSR (MIT) e Hunyuan3D-2 (licença comunitária Tencent — veja os termos antes de uso comercial).'),
      h('p', null, h('a', { href: '../', rel: 'noopener' }, 'Conheça também o Faísca — Estúdio de IA'))));
  async function paintUsage() {
    const items = await gallery.list();
    const bytes = items.reduce((s, it) => s + (it.glb?.size || 0) + (it.thumb?.size || 0), 0);
    usage.textContent = `${items.length} ${items.length === 1 ? 'modelo' : 'modelos'} · ${formatBytes(bytes)} usados no aparelho.`;
  }
  paintUsage();
}

/* ---------------- Rotas ---------------- */

const ROUTES = {
  '': [pageHome, 'criar'],
  relevo: [pageRelief, 'criar'],
  litofania: [pageLitho, 'criar'],
  letras: [pageLetters, 'criar'],
  ia: [pageCloud, 'criar'],
  'texto-ia': [pageTextAI, 'criar'],
  galeria: [pageGallery, 'galeria'],
  modelo: [pageModel, 'galeria'],
  ajustes: [pageSettings, 'ajustes'],
};

let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  const [fn, tab] = ROUTES[name] || ROUTES[''];
  state.onCurrent = null;
  if (state.cloudJob) state.cloudJob.onUpdate = null;
  if (state.hordeJob) state.hordeJob.onUpdate = null;
  nav.querySelectorAll('a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  if (['relevo', 'litofania', 'letras', 'modelo'].includes(name)) viewerMod ??= await import('./viewer.js');
  if (seq !== routeSeq) return;
  window.scrollTo(0, 0);
  try {
    await fn(arg ? decodeURIComponent(arg) : undefined);
  } catch (err) {
    console.error(err);
    toast(`Erro: ${err.message}`, { error: true });
  }
}

window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Para testes e depuração.
window.__faisca3d = { state, gallery, sample };
