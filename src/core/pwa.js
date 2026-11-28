/** Registro do service worker, aviso de atualização e botão "Instalar app". */
import { toast } from '../ui/toast.js';
import { t } from './i18n.js';

let deferredPrompt = null;
const installListeners = new Set();

export function canInstall() { return !!deferredPrompt; }
export function onInstallAvailable(fn) { installListeners.add(fn); return () => installListeners.delete(fn); }

export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  installListeners.forEach((fn) => fn(false));
  return outcome === 'accepted';
}

export function setupPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installListeners.forEach((fn) => fn(true));
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installListeners.forEach((fn) => fn(false));
    toast(t('pwa.installed'), { type: 'success' });
  });
  window.addEventListener('offline', () => toast(t('pwa.offline')));
  window.addEventListener('online', () => toast(t('pwa.online'), { type: 'success' }));

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const offerUpdate = (worker) => {
        toast(t('pwa.update'), {
          duration: 0,
          action: { label: t('pwa.reload'), onClick: () => worker.postMessage('SKIP_WAITING') },
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(nw);
        });
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return;
        reloaded = true;
        location.reload();
      });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    } catch (err) {
      console.warn('[Faísca] Service worker não registrado:', err);
    }
  });
}
