import { h, icon } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { takeSharedFiles } from '../core/files.js';
import { sendTo, navigate } from '../core/router.js';

/** Recebe arquivos enviados pelo menu "Compartilhar" do Android e encaminha. */
export function createPage() {
  const el = h('div', { class: 'empty' }, h('span', { class: 'spinner' }), h('strong', null, t('shared.receiving')));
  return {
    el,
    async onShow() {
      const { files, text } = await takeSharedFiles().catch(() => ({ files: [], text: '' }));
      const image = files.find((f) => f.type.startsWith('image/'));
      const audio = files.find((f) => f.type.startsWith('audio/'));
      if (image) sendTo('ferramentas', { blob: image, name: image.name });
      else if (audio) sendTo('ferramentas/transcrever', { audio });
      else if (text) sendTo('chat', { text });
      else {
        el.replaceChildren(icon('info'), h('strong', null, t('shared.nothing')));
        setTimeout(() => navigate(''), 1500);
      }
    },
  };
}
