import { h, icon, render, button, segmented, select, toggle, formatBytes } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { getSettings, set, reset } from '../core/settings.js';
import { getGpuInfo, deviceSummary, getStorageInfo, requestPersistentStorage, listModelCaches, clearModelCaches } from '../core/device.js';
import { canInstall, promptInstall } from '../core/pwa.js';
import { validateEndpoint, joinUrl } from '../lib/url.js';
import { listOpenAIModels, unloadWebLLM } from '../providers/text.js';
import { unloadWebGPU } from '../providers/image.js';
import { unloadLocalAI } from '../providers/local-ai.js';
import { copyText } from '../core/files.js';
import { toast } from '../ui/toast.js';
import { confirmDialog } from '../ui/modal.js';

/* global __APP_VERSION__ */
const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

function section(iconName, title, ...children) {
  return h('section', { class: 'card settings-section' }, h('div', { class: 'card-title' }, icon(iconName, 'sm'), title), children);
}

function row(title, desc, control) {
  return h('div', { class: 'setting-row' }, h('div', { class: 'text' }, h('strong', null, title), desc ? h('span', null, desc) : null), control);
}

/** Campo de texto que valida e salva ao sair do campo. */
function textSetting(key, label, { type = 'text', validate = false, placeholder = '', hint = '' } = {}) {
  const err = h('span', { class: 'hint field-error', hidden: true });
  const input = h('input', {
    class: 'input', type, value: getSettings()[key], placeholder, autocomplete: 'off', spellcheck: 'false',
    onchange: () => {
      const v = input.value.trim();
      if (validate && v) {
        const r = validateEndpoint(v);
        if (!r.ok) { err.hidden = false; err.textContent = t(`settings.urlError.${r.reason}`); return; }
        input.value = r.url;
        set({ [key]: r.url });
      } else set({ [key]: v });
      err.hidden = true;
      toast(t('settings.saved'), { type: 'success', duration: 1500 });
    },
  });
  const id = `s-${key}`;
  input.id = id;
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('span', { class: 'hint' }, hint) : null, err);
}

function codeBlock(text) {
  return h('div', { class: 'code-block' }, h('pre', null, h('code', null, text)),
    button(t('common.copy'), { variant: 'sm ghost', icon: 'copy', onClick: async () => { await copyText(text); toast(t('common.copied'), { type: 'success' }); } }));
}

export function createPage() {
  const deviceBox = h('div', { class: 'stack' });
  const storageBox = h('div', { class: 'stack' });
  const serverResult = h('div');

  async function renderDevice() {
    const gpu = await getGpuInfo();
    const d = deviceSummary();
    render(deviceBox, h('dl', { class: 'kv' },
      h('dt', null, 'WebGPU'), h('dd', null, gpu.supported ? `✓ ${[gpu.vendor, gpu.architecture, gpu.description].filter(Boolean).join(' · ') || t('home.gpuGeneric')}` : `✗ ${t('home.gpuNoText')}`),
      gpu.supported ? [h('dt', null, t('settings.gpuBuffer')), h('dd', null, `${gpu.maxBufferMB} MB${gpu.f16 ? ' · shader-f16' : ''}`)] : null,
      h('dt', null, t('settings.memory')), h('dd', null, d.memoryGB ? `≥ ${d.memoryGB} GB` : '—'),
      h('dt', null, t('settings.cores')), h('dd', null, String(d.cores || '—')),
      h('dt', null, t('settings.mode')), h('dd', null, d.standalone ? t('settings.modeApp') : t('settings.modeBrowser'))),
    !d.standalone && canInstall() ? button(t('pwa.install'), { variant: 'primary sm', icon: 'install', onClick: promptInstall }) : null,
    !d.standalone && !canInstall() ? h('p', { class: 'subtle' }, t('settings.installHint')) : null);
  }

  async function renderStorage() {
    const info = await getStorageInfo();
    const caches = await listModelCaches();
    const pct = info.quota ? Math.min(100, (info.usage / info.quota) * 100) : 0;
    render(storageBox,
      h('div', { class: 'progress' }, h('span', { style: { width: `${pct}%` } })),
      h('p', { class: 'subtle' }, t('settings.storageUsed', { used: formatBytes(info.usage), quota: formatBytes(info.quota) })),
      row(t('settings.persist'), info.persisted ? t('settings.persistOn') : t('settings.persistOff'),
        info.persisted ? h('span', { class: 'badge ok' }, t('common.active')) : button(t('settings.persistBtn'), {
          variant: 'sm', onClick: async () => { const ok = await requestPersistentStorage(); toast(ok ? t('settings.persistOn') : t('settings.persistDenied'), { type: ok ? 'success' : 'info' }); renderStorage(); },
        })),
      row(t('settings.models'), t('settings.modelsDesc', { n: caches.length }),
        button(t('settings.clearModels'), {
          variant: 'sm danger', icon: 'trash',
          onClick: async () => {
            if (!(await confirmDialog(t('settings.clearModelsConfirm'), { danger: true, okLabel: t('settings.clearModels') }))) return;
            unloadLocalAI(); unloadWebGPU(); await unloadWebLLM();
            const n = await clearModelCaches();
            toast(t('settings.clearedModels', { n }), { type: 'success' });
            renderStorage();
          },
        })),
      row(t('settings.unload'), t('settings.unloadDesc'), button(t('settings.unloadBtn'), {
        variant: 'sm', onClick: async () => { unloadLocalAI(); unloadWebGPU(); await unloadWebLLM(); toast(t('settings.unloaded'), { type: 'success' }); },
      })));
  }

  async function testOpenAI() {
    render(serverResult, h('p', { class: 'subtle' }, t('settings.testing')));
    try {
      const models = await listOpenAIModels(getSettings());
      render(serverResult, h('div', { class: 'stack' },
        h('p', { class: 'subtle' }, `✓ ${t('settings.connected', { n: models.length })}`),
        models.length ? select(models.map((m) => ({ value: m, label: m })), getSettings().openaiModel, (v) => { set({ openaiModel: v }); toast(t('settings.saved'), { type: 'success' }); }) : null));
    } catch (err) {
      render(serverResult, h('p', { class: 'field-error' }, `✗ ${t('settings.connectFail')} (${err.message})`));
    }
  }

  async function testA1111() {
    const r = validateEndpoint(getSettings().a1111Url);
    if (!r.ok) { toast(t('settings.urlError.invalid'), { type: 'error' }); return; }
    try {
      const res = await fetch(joinUrl(r.url, 'sdapi/v1/sd-models'), { signal: AbortSignal.timeout(8000) });
      const json = await res.json();
      toast(`✓ ${t('settings.connected', { n: json.length })}`, { type: 'success' });
    } catch (err) {
      toast(`${t('settings.connectFail')} (${err.message})`, { type: 'error' });
    }
  }

  const s = getSettings();
  const el = h('div', { class: 'stack settings' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, t('settings.title')), h('p', null, t('settings.subtitle')))),

    section('palette', t('settings.appearance'),
      row(t('settings.theme'), null, segmented([
        { value: 'auto', label: t('settings.themeAuto') },
        { value: 'dark', label: t('settings.themeDark') },
        { value: 'light', label: t('settings.themeLight') },
      ], s.theme, (v) => set({ theme: v }), { label: t('settings.theme') })),
      row(t('settings.language'), null, select([{ value: 'pt', label: 'Português (Brasil)' }, { value: 'en', label: 'English' }], s.locale, (v) => set({ locale: v })))),

    section('shield', t('settings.privacy'),
      row(t('settings.autoSave'), t('settings.autoSaveDesc'), toggle('', s.autoSave, (v) => set({ autoSave: v }))),
      h('p', { class: 'subtle' }, t('settings.privacyText'))),

    section('cloud', t('settings.pollinations'),
      h('p', { class: 'subtle' }, t('settings.pollinationsText')),
      textSetting('pollinationsImageUrl', t('settings.pollImageUrl'), { validate: true }),
      textSetting('pollinationsTextUrl', t('settings.pollTextUrl'), { validate: true }),
      textSetting('pollinationsTextModel', t('settings.pollTextModel')),
      textSetting('pollinationsToken', t('settings.pollToken'), { type: 'password', hint: t('settings.pollTokenHint') })),

    section('server', t('settings.server'),
      h('p', { class: 'subtle' }, t('settings.serverText')),
      textSetting('openaiUrl', t('settings.openaiUrl'), { validate: true, placeholder: 'http://127.0.0.1:11434/v1' }),
      textSetting('openaiModel', t('settings.openaiModel'), { placeholder: 'llama3.2:3b' }),
      textSetting('openaiKey', t('settings.openaiKey'), { type: 'password', hint: t('settings.openaiKeyHint') }),
      h('div', { class: 'row' }, button(t('settings.test'), { variant: 'sm', icon: 'zap', onClick: testOpenAI })),
      serverResult,
      h('details', { class: 'disclosure' },
        h('summary', null, t('settings.termuxTitle')),
        h('div', { class: 'disclosure-body' },
          h('p', { class: 'subtle' }, t('settings.termuxText')),
          codeBlock(`pkg update && pkg install ollama\nOLLAMA_ORIGINS="${location.origin}" ollama serve &\nollama pull llama3.2:3b`),
          h('p', { class: 'subtle' }, t('settings.termuxNote'))))),

    section('image', t('settings.a1111'),
      h('p', { class: 'subtle' }, t('settings.a1111Text')),
      textSetting('a1111Url', t('settings.a1111Url'), { validate: true, placeholder: 'http://127.0.0.1:7860' }),
      h('div', { class: 'row' }, button(t('settings.test'), { variant: 'sm', icon: 'zap', onClick: testA1111 })),
      codeBlock(`./webui.sh --api --cors-allow-origins=${location.origin}`)),

    section('cpu', t('settings.device'), deviceBox),
    section('database', t('settings.storage'), storageBox),

    section('info', t('settings.about'),
      h('dl', { class: 'kv' },
        h('dt', null, t('settings.version')), h('dd', null, VERSION),
        h('dt', null, t('settings.license')), h('dd', null, 'MIT'),
        h('dt', null, t('settings.basedOn')), h('dd', null, h('a', { href: 'https://github.com/Anil-matcha/Open-Generative-AI', target: '_blank', rel: 'noopener noreferrer' }, 'Open Generative AI'), ' (MIT)')),
      h('p', { class: 'subtle' }, t('settings.credits')),
      h('div', { class: 'row' },
        button(t('settings.reset'), {
          variant: 'sm danger', onClick: async () => {
            if (await confirmDialog(t('settings.resetConfirm'), { danger: true })) { reset(); location.reload(); }
          },
        }))));

  return {
    el,
    onShow() { renderDevice(); renderStorage(); },
  };
}
