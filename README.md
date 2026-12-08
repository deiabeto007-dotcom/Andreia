<p align="center"><img src="public/icons/icon.svg" width="96" height="96" alt="Faísca"></p>

<h1 align="center">Faísca — Estúdio de IA</h1>

<p align="center">
Estúdio de IA criativa <b>gratuito</b>, de <b>código aberto</b> e feito para o celular.<br>
Gere imagens, converse com IA, remova fundos, amplie fotos e transcreva áudios —<br>
com modelos que rodam <b>no próprio aparelho</b>. Sem assinatura, sem créditos, sem cadastro.
</p>

<p align="center">
<img src="docs/screenshots/inicio.png" width="200" alt="Início">
<img src="docs/screenshots/imagem.png" width="200" alt="Estúdio de imagem">
<img src="docs/screenshots/chat.png" width="200" alt="Chat">
<img src="docs/screenshots/ferramentas.png" width="200" alt="Ferramentas">
</p>

## Abrir no celular

Depois de publicado (veja [Publicação](#publicação-gratuita-no-github-pages)), o app fica em:

**https://deiabeto007-dotcom.github.io/Andreia/**

No Chrome do Android: menu **⋮ → Instalar app**. O Faísca vira um app na tela inicial,
abre em tela cheia, funciona offline e aparece no menu **Compartilhar** do Android
(envie uma foto da galeria direto para "Remover fundo", ou um áudio do WhatsApp para "Transcrever").

## Funcionalidades

| Área | O que faz | Onde roda | Custo |
|---|---|---|---|
| **Estúdio de Imagem** | Texto → imagem, 7 proporções, até 4 por vez, seed fixa, 12 estilos, atalhos, "Surpresa", melhorador de prompt (com IA ou offline) | Nuvem grátis (**AI Horde**, rede comunitária de voluntários), **no aparelho** (SD-Turbo via WebGPU, experimental) ou seu servidor Automatic1111/Forge | Grátis |
| **Modo Cinema** | Câmera, lente, distância focal e abertura viram um prompt cinematográfico (herdado do projeto original) | Qualquer motor acima | Grátis |
| **Chat** | Conversas com streaming, histórico salvo, 6 personalidades, Markdown seguro, "usar como prompt de imagem", salvar resposta na galeria | **No aparelho** (WebLLM: Qwen, Llama, Gemma, Phi), nuvem grátis (AI Horde) ou Ollama/llama.cpp/LM Studio (inclusive no **Termux**) | Grátis |
| **Remover fundo** | Recorte automático, fundo transparente/branco/preto/cor, comparador antes/depois | No aparelho (MODNet) | Grátis |
| **Ampliar 2×** | Super-resolução | No aparelho (Swin2SR) | Grátis |
| **Descrever imagem** | Legenda automática, reaproveitável como prompt | No aparelho (ViT-GPT2) | Grátis |
| **Mapa de profundidade** | Estimativa de profundidade | No aparelho (Depth Anything V2) | Grátis |
| **Editor rápido** | 7 filtros, brilho/contraste/saturação/matiz, girar, espelhar, exportar JPG/PNG/WebP | No aparelho | Grátis |
| **Transcrever áudio** | Grava do microfone ou abre arquivo (áudio/vídeo), PT/EN/ES | No aparelho (Whisper) | Grátis |
| **Ler em voz alta** | Vozes do sistema Android, velocidade e tom | No aparelho | Grátis |
| **Galeria** | Imagens e textos salvos no aparelho (IndexedDB), busca, favoritos, compartilhar, backup/restauração | No aparelho | Grátis |

**Privacidade:** não há servidor do Faísca nem coleta de dados. Fotos e áudios processados
pelas ferramentas locais nunca saem do aparelho. Só há envio de dados quando você escolhe a
"Nuvem grátis" (AI Horde) ou o seu próprio servidor.

## 🎵 Betão Music — app de música grátis

<p align="center"><img src="public/musica/img/capa.jpg" width="320" alt="Capa do Betão Music"></p>

Um segundo app neste repositório, em [`public/musica/`](public/musica/), publicado em
**https://deiabeto007-dotcom.github.io/Andreia/musica/** (Chrome do Android: menu **⋮ → Instalar app**).

- **Grátis, sem anúncios e sem cadastro** — nada de assinatura "premium".
- **Músicas completas sob demanda** de artistas independentes ([Audius](https://audius.co)).
- **Milhares de rádios ao vivo** do Brasil e do mundo ([Radio Browser](https://www.radio-browser.info)) —
  é por elas que tocam os grandes sucessos.
- **56 estilos**, com destaque para **Anos 80 internacional** (sucessos dos anos 80, flashback, pop,
  rock, new wave, dance/disco, italo disco, baladas românticas, anos 70 e 90 — rádios que tocam os
  hits originais da época), além de funk, pagode, samba, MPB, forró, piseiro, gospel, axé, bossa nova,
  rap nacional, brega, rock nacional, pop, rock, hip-hop, eletrônica, house, techno, lo-fi, jazz,
  blues, clássica, R&B, reggae, reggaeton, K-pop, metal, indie, country, trilhas sonoras, sertanejo… e
  momentos (relaxar, foco, treino, festa, dormir, romântica, infantil). Fora dos estilos brasileiros,
  rádios sertanejas ficam de fora.
- Curtidas, rádios salvas, **playlists**, histórico, busca, fila (tocar a seguir, aleatório,
  repetir), **rádio infinita** (continua com músicas parecidas), **timer para dormir**,
  controles na tela de bloqueio/fone Bluetooth, retomada de onde parou, backup da biblioteca.
- Funciona como app instalado (PWA) e sua biblioteca fica **só no seu aparelho**.

Sem build: são arquivos estáticos (HTML/CSS/JS puros). Testes: `npm test` (lógica) e
`npm run build && npm run test:e2e:musica` (ponta a ponta, com serviços simulados).
A capa é gerada com `node tools/capa/render.mjs`.

## 🧊 Faísca 3D — modelos 3D grátis

<p align="center">
<img src="docs/screenshots/3d-inicio.png" width="200" alt="Faísca 3D — início">
<img src="docs/screenshots/3d-relevo.png" width="200" alt="Foto → relevo 3D">
<img src="docs/screenshots/3d-letras.png" width="200" alt="Letras 3D e chaveiros">
</p>

Um terceiro app neste repositório, em [`public/3d/`](public/3d/), publicado em
**https://deiabeto007-dotcom.github.io/Andreia/3d/** (Chrome do Android: menu **⋮ → Instalar app**).

| Ferramenta | O que faz | Onde roda |
|---|---|---|
| **Foto → Relevo 3D** | Qualquer foto vira uma peça em relevo, com as cores da foto. Profundidade por IA (Depth Anything V2) ou pelo brilho da foto (sem internet). | No aparelho |
| **Foto → Modelo 3D com IA** | Um objeto da foto vira um modelo 3D completo (360°) com **TRELLIS**, **TripoSR** ou **Hunyuan3D-2** | Nuvem grátis (Spaces do Hugging Face) |
| **Texto → Modelo 3D com IA** | Descreva o objeto; a AI Horde desenha e depois vira 3D | Nuvem grátis |
| **Letras 3D e chaveiros** | Nomes, placas e chaveiros com furo para argola | No aparelho |
| **Litofania** | Foto que aparece quando a peça é colocada contra a luz | No aparelho |
| **Abrir arquivo 3D** | Visualiza e converte GLB/GLTF/STL/OBJ | No aparelho |

- Exporta **STL** (impressão 3D: Z para cima, apoiado na mesa, em milímetros — relevo,
  letras e litofania saem como sólidos fechados), **GLB** e **OBJ**; compartilha pelo menu do Android.
- Galeria salva só no aparelho (IndexedDB), visualizador 3D com toque (girar, zoom, malha).
- **Grátis de verdade:** sem cadastro, sem créditos, sem anúncios. Os modelos de IA são de código
  aberto e rodam nos servidores gratuitos do Hugging Face/AI Horde, com cota diária por pessoa
  (um token gratuito do Hugging Face, em Ajustes, aumenta a cota). Nada de contas falsas ou
  truques para burlar limites de serviços pagos.

Sem build (HTML/CSS/JS puros, three.js incluído em `public/3d/vendor/`). Testes:
`npm test` (geometria: o sólido gerado é conferido como fechado/estanque) e
`npm run build && npm run test:e2e:3d` (ponta a ponta, com a internet simulada).

## Tecnologias

- **Vite + JavaScript puro (ES modules)** — sem framework, carregamento por página sob demanda.
- **PWA** — service worker com cache offline, manifesto com atalhos e *share target*.
- **IA local** — [transformers.js](https://github.com/huggingface/transformers.js),
  [WebLLM](https://github.com/mlc-ai/web-llm) e [ONNX Runtime Web](https://onnxruntime.ai)
  com **WebGPU** (GPU Adreno do Galaxy S25 Ultra), todos em **Web Workers** para a interface não travar.
- **IndexedDB** para galeria e conversas; `localStorage` só para ajustes.
- **Segurança** — CSP restritiva, nenhum `innerHTML` com dados do usuário/modelo,
  Markdown com escape total, validação de endereços (HTTP só para `localhost`).

## Estrutura

```
src/
  app.js, main.js          shell, roteador e inicialização
  core/                    DOM seguro, i18n (pt/en), ajustes, IndexedDB, PWA, dispositivo
  lib/                     cinema, prompts, markdown, SSE, imagem, áudio, float16, SD math
  providers/               motores de imagem/texto e tarefas locais
  workers/                 transformers.js, WebLLM e SD-Turbo (fora da thread principal)
  pages/                   início, imagem, chat, ferramentas, galeria, ajustes
  styles/                  tokens de design, base, componentes, páginas
tests/unit/                35 testes de lógica (node --test)
tests/e2e/run.mjs          13 testes ponta a ponta com Playwright (viewport Galaxy)
legacy/open-generative-ai/ cópia intacta do projeto original
docs/                      análise técnica e guia de desenvolvimento pelo celular
```

## Desenvolvimento

Tudo pode ser feito **só com o celular** — veja [docs/CELULAR.md](docs/CELULAR.md).

```bash
npm install
npm run dev          # servidor local (http://localhost:5173)
npm test             # testes unitários
npm run check:i18n   # confere as traduções
npm run build        # build de produção em dist/
npm run test:e2e     # testes ponta a ponta (requer Playwright + Chromium)
```

Abra o app com `?debug=1` no endereço para ter um console de depuração dentro do próprio celular.

## Publicação gratuita no GitHub Pages

Cada push na `main` roda os testes, gera o site e o envia para a branch `gh-pages`
(`.github/workflows/deploy.yml`), que o GitHub Pages publica em poucos minutos.
Em **Settings → Pages**, a origem deve ser **Deploy from a branch → `gh-pages` / (root)**.

## Créditos e licença

MIT. Baseado no [Open Generative AI](https://github.com/Anil-matcha/Open-Generative-AI)
(MIT, © Open Generative AI Contributors). Licenças de bibliotecas, modelos e serviços em
[NOTICE.md](NOTICE.md). A análise do projeto original está em [docs/ANALISE.md](docs/ANALISE.md).

### Spotify no Betão Music (opcional)

A tela `#/spotify` oferece busca de faixas oficiais e reprodução interativa pelo Spotify Web Playback SDK. Para ativar:

1. Crie um aplicativo em https://developer.spotify.com/dashboard.
2. Copie o **Client ID** (não informe nem publique Client Secret no navegador).
3. Nas configurações do aplicativo Spotify, cadastre como Redirect URI exatamente o endereço mostrado na tela Spotify do Betão Music (incluindo `/musica/`, se esse for o caminho publicado).
4. No Betão Music, abra **Spotify**, informe o Client ID e toque em **Conectar Spotify**.
5. Autorize o acesso e toque em **Ativar player**. Pesquise por artista, faixa ou gênero e selecione uma música.

**Limitações:** a reprodução completa pelo Web Playback SDK exige Spotify Premium e depende das regras, disponibilidade e permissões da plataforma. A conexão do Spotify no Claude é separada: ela não autentica automaticamente o Betão Music. O app usa OAuth Authorization Code com PKCE; não armazena Client Secret. A integração é para reprodução pessoal e interativa, não para retransmitir rádio ou transmitir música em estabelecimentos.
