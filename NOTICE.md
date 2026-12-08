# Avisos de terceiros e atribuições

O **Faísca** é distribuído sob a licença MIT (veja [`LICENSE`](LICENSE)). Ele é um trabalho
derivado de:

- **Open Generative AI** — <https://github.com/Anil-matcha/Open-Generative-AI> — MIT,
  "Copyright (c) 2026 Open Generative AI Contributors". Reaproveitados: mapas do Modo Cinema
  (`promptUtils.js` → `src/lib/cinema.js`), atalhos/etiquetas de prompt e as miniaturas
  `public/assets/cinema/*.webp` (recomprimidas). A cópia original completa está em
  [`legacy/open-generative-ai/`](legacy/open-generative-ai/).
- O exemplo **sd-turbo** do repositório `microsoft/onnxruntime-inference-examples` (MIT)
  serviu de referência para `src/workers/sd-turbo.worker.js`.

## Bibliotecas (incluídas no build)

| Biblioteca | Licença |
|---|---|
| [@huggingface/transformers](https://github.com/huggingface/transformers.js) | Apache-2.0 |
| [@huggingface/tokenizers](https://github.com/huggingface/tokenizers.js) | Apache-2.0 |
| [@mlc-ai/web-llm](https://github.com/mlc-ai/web-llm) | Apache-2.0 |
| [onnxruntime-web](https://github.com/microsoft/onnxruntime) | MIT |
| [Vite](https://vitejs.dev) (somente desenvolvimento) | MIT |
| [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB) (somente testes) | Apache-2.0 |
| [eruda](https://github.com/liriliri/eruda) (carregado só com `?debug=1`) | MIT |

## Modelos de IA (baixados sob demanda, do Hugging Face)

Os pesos **não** fazem parte deste repositório; cada modelo é baixado pelo navegador do
usuário e segue a licença do seu autor.

| Uso no app | Modelo | Licença |
|---|---|---|
| Remover fundo | `Xenova/modnet` (MODNet) | Apache-2.0 |
| Ampliar 2× | `Xenova/swin2SR-classical-sr-x2-64` | Apache-2.0 |
| Descrever imagem | `Xenova/vit-gpt2-image-captioning` | Apache-2.0 |
| Profundidade | `onnx-community/depth-anything-v2-small` | Apache-2.0 |
| Transcrição | `onnx-community/whisper-{tiny,base,small}` (OpenAI Whisper) | MIT |
| Imagem no aparelho | `schmuell/sd-turbo-ort-web` (Stability AI SD-Turbo) | Stability AI Community License — uso pessoal/não comercial; uso comercial requer licença da Stability AI |
| Tokenizador CLIP | `Xenova/clip-vit-base-patch16` | MIT |
| Chat — Qwen 2.5 0.5B/1.5B, Qwen 3 | Alibaba Qwen | Apache-2.0 |
| Chat — Qwen 2.5 3B | Alibaba Qwen | Qwen Research License (não comercial) |
| Chat — Llama 3.2 1B/3B | Meta | Llama 3.2 Community License |
| Chat — Gemma 2 2B | Google | Gemma Terms of Use |
| Chat — Phi 3.5 mini | Microsoft | MIT |

## Serviços externos opcionais

- **AI Horde** (`aihorde.net`, `oai.aihorde.net`): rede comunitária, gratuita e de código aberto
  (AGPL-3.0) de GPUs voluntárias, usada apenas quando o usuário escolhe o motor "Nuvem grátis".
  Acesso anônimo por padrão; a chave gratuita é opcional. Sujeita às regras e filas do próprio serviço.
  (O Pollinations, usado na primeira versão, deixou de oferecer acesso gratuito sem chave e foi removido.)
- **jsDelivr** (`cdn.jsdelivr.net`): entrega os arquivos WebAssembly do ONNX Runtime.
- **Hugging Face** (`huggingface.co`): hospedagem dos pesos dos modelos.

## Betão Music (`public/musica/`)

O Betão Music não hospeda nenhuma música. Ele toca conteúdo de serviços públicos e gratuitos:

- **[Audius](https://audius.co)** — faixas completas publicadas pelos próprios artistas, pela
  API pública (`api.audius.co`). Os direitos de cada faixa são dos seus artistas.
- **[Radio Browser](https://www.radio-browser.info)** — diretório comunitário e aberto de rádios
  na internet. O áudio vem direto do servidor de cada emissora.

A capa (`public/musica/img/capa.jpg`) é gerada por `tools/capa/` a partir da foto do Betão,
com arte original (sem logotipos ou marcas de terceiros).

## Faísca 3D (`public/3d/`)

Código próprio (MIT). Bibliotecas e recursos incluídos em `public/3d/vendor/`:

| Componente | Autor | Licença |
|---|---|---|
| three.js r171 (núcleo, OrbitControls, loaders e exporters) | three.js authors | MIT (`vendor/three/LICENSE`) |
| @gradio/client 2.9.0 | Hugging Face / Gradio | ISC |
| Fontes Droid Sans Bold e Droid Serif Bold (formato typeface) | Android Open Source Project | Apache-2.0 (`vendor/fonts/NOTICE`) |

Modelos e serviços usados sob demanda (nada é hospedado aqui):

| Uso | Modelo / serviço | Licença / termos |
|---|---|---|
| Profundidade no aparelho | Depth Anything V2 Small (`onnx-community/depth-anything-v2-small`) via transformers.js (jsDelivr) | Apache-2.0 |
| Foto → 3D (nuvem) | TRELLIS (Microsoft), Space `trellis-community/TRELLIS` | MIT |
| Foto → 3D (nuvem) | TripoSR (Stability AI + Tripo), Space `stabilityai/TripoSR` | MIT |
| Foto → 3D (nuvem) | Hunyuan3D-2 (Tencent), Space `tencent/Hunyuan3D-2` | Tencent Hunyuan Community License (veja restrições de uso comercial e territoriais) |
| Texto → imagem | AI Horde (`aihorde.net`) | serviço comunitário gratuito |

Os Spaces do Hugging Face são gratuitos com cota diária de GPU por pessoa (maior com um token
gratuito). O Faísca 3D não cria contas automáticas nem contorna limites de serviços pagos.
