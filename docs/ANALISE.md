# Análise técnica do projeto original (Open Generative AI 2.0.0)

> Fonte: `Open-Generative-AI-main.zip` (cópia intacta em [`legacy/open-generative-ai/`](../legacy/open-generative-ai/)).

## 1. Licença e atribuição

| Item | Situação |
|---|---|
| Licença | **MIT** — "Copyright (c) 2026 Open Generative AI Contributors" |
| Permite uso, modificação e redistribuição? | Sim, desde que o aviso de copyright e a licença sejam mantidos |
| Como foi respeitada | O arquivo [`LICENSE`](../LICENSE) do Faísca mantém o aviso original e acrescenta o das modificações; [`NOTICE.md`](../NOTICE.md) e a tela **Ajustes → Sobre** dão os créditos |
| Segredos/chaves no código | **Nenhum encontrado** (varredura por `api_key`, `token`, `secret`, `.env`). A chave MuAPI era digitada pelo usuário e guardada no `localStorage` |

## 2. Linguagens, arquitetura e tecnologias

O ZIP contém **três aplicativos sobrepostos** que compartilham parte do código:

| Camada | Tecnologia | Pastas |
|---|---|---|
| Web principal | Next.js 15 + React 19 (App Router), rotas `/studio`, `/agents`, `/workflow`, `/zh` | `app/`, `components/`, `middleware.js` |
| Pacote de estúdios | React (JSX), ~1,3 MB de catálogo de modelos (`models.js`) | `packages/studio/` |
| App "standalone" | Vite + JavaScript puro + Tailwind v4 | `src/`, `index.html`, `vite.config.mjs` |
| Desktop | Electron 33 + electron-builder; inferência local com **sd.cpp** e **Wan2GP** | `electron/`, `scripts/`, `build/` |
| Testes | `node --test` (polling, chaves, downloads locais, Wan2GP) | `tests/` |

Submódulos Git declarados em `.gitmodules` (`Vibe-Workflow`, `Open-Poe-AI`,
`Open-AI-Design-Agent`) **vieram vazios** — por isso as páginas Agentes, Workflows e
Design Agent não compilam a partir do ZIP.

## 3. Dependências e serviços externos

| Serviço / dependência | Uso | Custo |
|---|---|---|
| **MuAPI** (`api.muapi.ai`) | Praticamente todas as gerações (imagem, vídeo, áudio, lip sync, agentes, workflows, upload) | **Pago por créditos** — erro 402 "Insufficient credits" no próprio código |
| cdn.muapi.ai | Miniaturas e mídias geradas | Vinculado à MuAPI |
| sd.cpp / Wan2GP | Inferência local de imagem/vídeo | Gratuito, mas **só no app desktop** com GPU (CUDA/ROCm/Metal) |
| Next.js, React, axios, react-hot-toast, Electron | Framework/UI | Código aberto |

## 4. Funcionalidades existentes

Image Studio (texto→imagem e imagem→imagem, multi-imagem), Video Studio, Audio Studio,
Lip Sync, Cinema Studio (câmera, lente, focal, abertura → prompt cinematográfico),
Marketing, Recast, AI Influencer, Clipping, Vibe Motion, Layers, Workflows, Agentes,
Design Agent, MCP/CLI, histórico em `localStorage`, histórico de uploads, internacionalização
EN/ZH, tema claro/escuro, gerenciador de modelos locais (desktop).

## 5. Erros, limitações e riscos encontrados

1. **Dependência total de API paga** (MuAPI): sem créditos, nenhum estúdio funciona na web.
2. **Não roda num celular sem computador**: Next.js precisa de servidor Node; Electron e
   os motores locais (sd.cpp, Wan2GP) exigem desktop/GPU.
3. **Build quebrado a partir do ZIP**: os submódulos `packages/*` estão vazios, mas são
   dependências (`workflow-builder`, `ai-agent`, `design-agent`).
4. **Código duplicado**: cada estúdio existe duas vezes (`src/components/*.js` e
   `packages/studio/src/components/*.jsx`), somando ~1,5 MB de JS de interface.
5. **Histórico frágil**: guarda apenas URLs remotas no `localStorage` (limite ~5 MB,
   links que expiram); se a URL expira, a imagem some.
6. **Uso de `innerHTML` com dados dinâmicos** em vários componentes (risco de XSS).
7. **Chave de API em `localStorage`** e enviada em cabeçalho a terceiros; `console.log`
   de payloads em produção.
8. **Catálogo de 1,3 MB** carregado no bundle principal (lento em redes móveis).
9. **Sem PWA**: não instala, não funciona offline, sem integração com o Android.
10. Textos do README promovem "sem filtros/sem guardrails" — não adotado no novo app.

## 6. O que foi aproveitado no Faísca

| Original | Novo |
|---|---|
| `promptUtils.js` (mapas de câmera, lente, focal, abertura; `buildNanoBananaPrompt`) | `src/lib/cinema.js` — Modo Cinema do estúdio de imagem, traduzido |
| `public/assets/cinema/*.webp` | Miniaturas do Modo Cinema |
| `ENHANCE_TAGS` / `QUICK_PROMPTS` | `src/lib/prompts.js` — melhorador offline e atalhos |
| `uploadHistory.js` (miniaturas) | `src/lib/image.js` — miniaturas para a galeria |
| Padrão "montar páginas uma vez e só esconder" do `main.js` | Roteador do Faísca (gerações continuam ao trocar de aba) |
| Cabeçalhos de segurança do `middleware.js` | CSP via `<meta>` no build |
| Ideia de motores locais (sd.cpp/Wan2GP) | Motores locais **no navegador** (WebGPU) e servidor local opcional (Termux/LAN) |

## 7. Decisões

- **Plataforma**: PWA estática (Vite + JavaScript puro). Abre no Chrome do Galaxy S25 Ultra,
  instala como app, funciona offline e é publicada de graça no GitHub Pages.
- **IA gratuita**: modelos rodando no próprio aparelho (WebGPU/WASM: WebLLM, transformers.js,
  ONNX Runtime Web), rede comunitária gratuita (AI Horde; a primeira versão usava o Pollinations, que deixou de ser gratuito) e servidores locais opcionais
  (Ollama, llama.cpp, LM Studio, Automatic1111/Forge — inclusive via Termux).
- **MuAPI removida do novo app** (paga). O código original continua preservado em `legacy/`.
- **Vídeo, lip sync e agentes** dependiam 100% da MuAPI e não têm equivalente gratuito
  viável num navegador de celular hoje; ficaram fora, documentados como trabalho futuro.
