# Desenvolvendo o Faísca só com o celular

Este guia assume um **Samsung Galaxy S25 Ultra** (ou outro Android) e **nenhum computador**.

## 1. Usar o app

1. Abra <https://deiabeto007-dotcom.github.io/Andreia/> no **Chrome**.
2. Menu **⋮ → Instalar app**.
3. Em **Ajustes → Armazenamento**, toque em **Ativar** em "Armazenamento persistente"
   (evita que o Android apague modelos e a galeria quando faltar espaço).
4. Na primeira vez que usar cada ferramenta local, prefira Wi-Fi: os modelos são baixados
   uma única vez e ficam no aparelho.

### Quanto espaço os modelos ocupam

| Recurso | Download (uma vez) |
|---|---|
| Remover fundo | ~25 MB |
| Ampliar 2× | ~5 MB |
| Mapa de profundidade | ~100 MB |
| Descrever imagem | ~250 MB |
| Transcrição (Whisper Base) | ~200 MB |
| Chat no aparelho (Qwen 2.5 1.5B, padrão) | ~1 GB |
| Imagem no aparelho (SD-Turbo, experimental) | ~2,5 GB |

Para liberar espaço: **Ajustes → Armazenamento e modelos → Liberar espaço**.

## 2. Editar o código pelo celular

Escolha um caminho:

**a) Claude Code no app Claude / navegador** — peça as alterações em linguagem natural; ele
edita, testa e faz o commit nesta branch.

**b) Editor do GitHub no navegador** — no Chrome, abra o repositório, ative
**⋮ → Site para computador** e troque `github.com` por `github.dev` no endereço. Abre o VS Code
no navegador; edite, faça commit pela barra lateral "Source Control".

**c) App GitHub** — bom para revisar e fazer merge de Pull Requests.

**d) Termux (rodar tudo no próprio celular)** — instale o Termux pelo **F-Droid** e:

```bash
pkg update && pkg install git nodejs
git clone https://github.com/deiabeto007-dotcom/Andreia.git
cd Andreia
npm install
npm test
npm run dev -- --host 127.0.0.1
```

Depois abra `http://127.0.0.1:5173` no Chrome. Alterações nos arquivos recarregam a página na hora.

## 3. Publicar

Todo push na branch `main` dispara o workflow **"Publicar no GitHub Pages"**, que roda os testes,
gera o build e o envia para a branch `gh-pages`; o GitHub Pages publica em seguida. Acompanhe em **Actions** no app ou site do GitHub. O workflow **CI** roda
em qualquer branch, inclusive testes ponta a ponta num viewport de celular, e guarda capturas de
tela como artefato.

## 4. Depurar sem computador

- Abra o app com **`?debug=1`** no final do endereço (ex.: `.../Andreia/?debug=1`): aparece um
  botão de console (eruda) com logs, rede e armazenamento.
- **Ajustes → Dispositivo** mostra se o WebGPU está ativo e os limites da GPU.
- Se o celular esquentar, use **Ajustes → Liberar memória** para descarregar os modelos.

## 5. IA ainda mais forte, ainda grátis: servidores no próprio celular

- **Ollama no Termux** (chat com modelos maiores): os comandos prontos, já com a origem correta
  no `OLLAMA_ORIGINS`, estão em **Ajustes → Servidor de IA próprio → Como rodar o Ollama**.
  No chat, escolha o motor **Servidor**.
- **Stable Diffusion** (Automatic1111/Forge): para quem tem acesso a um servidor; inicie com
  `--api --cors-allow-origins=<endereço do app>` e use o motor **Servidor** no Estúdio de Imagem.

> Por segurança, o navegador só permite endereços `http://` para `localhost`/`127.0.0.1`.
> Para outro aparelho da rede, use HTTPS.
