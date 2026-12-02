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

## Jogo: A Última Missão — Salve Jesus

Junto com o app vai um jogo original de **ação e furtividade na Jerusalém do século I**,
baseado nos Evangelhos (Three.js, feito primeiro para Android em retrato, funciona offline):

**https://deiabeto007-dotcom.github.io/Andreia/jogo/**

Um viajante do tempo chega a Jerusalém seis dias antes da Páscoa para impedir a conspiração
contra Jesus. Em 8 capítulos — *A Chegada, O Conselho da Noite, Trinta Moedas, O Cenáculo,
Getsêmani, O Canto do Galo, Diante de Pilatos, O Terceiro Dia* — você investiga o conselho
de Caifás, segue Judas, conquista a confiança de Pedro, João e Maria Madalena, tenta impedir
a prisão no Getsêmani, enfrenta soldados romanos e leva provas a Pôncio Pilatos.

- **Controles:** arraste no lado livre da tela (ou WASD/setas/gamepad) para andar; **Ação**
  fala, examina (segurar), golpeia e derruba guardas por trás; **Esquiva** desvia do golpe
  telegrafado; **Furtivo** cobre a lanterna e agacha.
- **Escolhas com consequência:** levar ou memorizar a carta de Caifás, como confrontar Judas,
  o que prometer a Pedro e João, deixar ou não Pedro ferir Malco, consolar Pedro depois do
  galo, quais provas mostrar a Pilatos. Elas mudam rotas, guardas, entradas, falas e o epílogo.
- **Fidelidade:** falas bíblicas são paráfrases com referência na tela; combate não-letal
  (Jo 18:11); a crucificação é mostrada de longe; o desfecho é a Ressurreição (Jo 20).
- **Salvamento** automático no início de cada etapa; capítulos desbloqueados podem ser
  rejogados; diário com pistas, confiança e escolhas; qualidade gráfica baixa/média/alta.

**Arquivo único:** [`public/jogo/a-ultima-missao.html`](public/jogo/a-ultima-missao.html) tem o jogo
inteiro num só HTML (abre com dois cliques, sem servidor). Para regenerá-lo depois de mudar o
código: `node scripts/empacotar-jogo.mjs`.

A direção de arte está na **bíblia de arte**: [`public/jogo/biblia.html`](public/jogo/biblia.html)
(publicada em `/jogo/biblia.html`). Tudo fica em `public/jogo/` e não precisa de build:
`python3 -m http.server` dentro da pasta já roda o jogo. Modos especiais: `?promo` (arte
promocional) e `?vitrine` (elenco lado a lado).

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
