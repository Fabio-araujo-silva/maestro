<p align="center">
  <img src="docs/img/banner.svg" alt="Maestro — sua música dá a vez e volta sozinha" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Fabio-araujo-silva/maestro/releases/latest/download/Maestro.zip"><img src="https://img.shields.io/badge/⬇_baixar-Maestro.zip-7c3aed?style=for-the-badge" alt="Baixar Maestro.zip"></a>
  &nbsp;
  <a href="docs/instalacao.md"><img src="https://img.shields.io/badge/guia-instalação_ilustrada-22d3ee?style=for-the-badge" alt="Guia de instalação ilustrado"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome%20·%20Edge%20·%20Brave-Manifest%20V3-8b5cf6" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Windows%20·%20macOS%20·%20Linux-sim-22c55e" alt="Windows, macOS e Linux">
  <img src="https://img.shields.io/badge/dados%20coletados-nenhum-22c55e" alt="Nenhum dado coletado">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licença-MIT-blue" alt="Licença MIT"></a>
</p>

<p align="center"><b>Português</b> · <a href="README.en.md">English</a></p>

---

Você está estudando com uma playlist tocando. Aí abre a aula, um vídeo, um áudio do WhatsApp Web… e precisa ir lá pausar a música. Depois, lembrar de dar play de novo.

**O Maestro faz isso sozinho.** Escolha uma vez qual é a sua música — uma aba do YouTube, YouTube Music, Spotify Web… ou o **aplicativo do Spotify** do computador. A partir daí:

- 🎬 **Outro áudio começou?** A música abaixa suavemente e pausa.
- ⏯️ **Ele parou?** A música volta do **ponto exato** onde estava, crescendo devagar até o volume normal.
- 🧠 **Sem pegadinhas:** não pausa com vídeo mudo, "plim" de notificação ou prévia do YouTube; não devolve a música se foi você quem pausou; não "pipoca" a música entre um vídeo e o próximo.

<p align="center">
  <img src="docs/img/tela-popup-tocando.png" width="290" alt="Popup do Maestro com a música tocando">
  &nbsp;
  <img src="docs/img/tela-popup-pausado.png" width="290" alt="Popup do Maestro com a música pausada porque uma aula está tocando">
  &nbsp;
  <img src="docs/img/tela-popup-claro.png" width="290" alt="Popup do Maestro no tema claro">
</p>

## 📦 Instalar em 4 passos

> Não precisa saber programar. Leva uns 3 minutos. O **[guia ilustrado](docs/instalacao.md)** mostra cada clique.

| | |
| :-- | :-- |
| **1. Baixe** o **[Maestro.zip](https://github.com/Fabio-araujo-silva/maestro/releases/latest/download/Maestro.zip)** e extraia (Windows: botão direito → *Extrair Tudo*; Mac: dois cliques). Guarde a pasta `Maestro` num lugar fixo, como Documentos. | <img src="docs/img/passo-2-extrair.svg" width="420" alt="Extraindo o zip"> |
| **2. Abra** `chrome://extensions` e ligue o **Modo do desenvolvedor** (canto superior direito). | <img src="docs/img/passo-3-extensoes.svg" width="420" alt="Ligando o modo do desenvolvedor"> |
| **3. Clique** em **Carregar sem compactação** e escolha a pasta **`extensao`** que está dentro da pasta Maestro. | <img src="docs/img/passo-4-carregar.svg" width="420" alt="Carregando a pasta extensao"> |
| **4. Escolha a música:** com ela tocando, clique no ícone do Maestro (fixe-o pela 🧩) e escolha **Esta aba**. | <img src="docs/img/passo-6-escolher.svg" width="420" alt="Escolhendo a música no popup"> |

Pronto. 🎉

### 🎧 Spotify (e outros apps) do computador

O Chrome não deixa extensões mexerem em outros programas sozinhas. Para o Maestro controlar o **aplicativo** do Spotify, instale o **ajudante** — uma vez só, 1 minuto, sem administrador:

| 🪟 Windows | 🍎 macOS |
| :-- | :-- |
| Na pasta Maestro: `ajudante` → `windows` → dois cliques em **`instalar.cmd`**. <br>**[Guia ilustrado →](docs/ajudante-windows.md)** | No Terminal: `bash ` + arraste `ajudante/mac/instalar.command` + Enter. <br>**[Guia ilustrado →](docs/ajudante-mac.md)** |
| Funciona com Spotify, Apple Music, Deezer, Amazon Music, TIDAL e qualquer app que apareça nos controles de mídia do Windows. | Funciona com Spotify e Apple Music. |

Depois, no popup do Maestro, escolha **Spotify**.

## ✨ O que ele faz de especial

| | |
| --- | --- |
| 🎚️ **Fade de verdade** | O volume desce e sobe numa curva em decibéis, como em uma mesa de som — sem cortes secos, sem "estalos". Inclusive no app do Spotify. |
| 📍 **Volta do mesmo ponto** | A música é pausada, não parada: retoma exatamente de onde estava. Opcional: voltar alguns segundos (ótimo para podcasts). |
| 🔎 **Percebe qualquer áudio** | `<video>` e `<audio>` em qualquer site e em iframes, áudios criados por código (`new Audio()`), players escondidos em *shadow DOM* — e até jogos, chamadas e Web Audio, pelo indicador de som da aba. |
| 🙅 **Ignora o que não importa** | Vídeos mudos em autoplay, sons curtos de notificação, abas que você silenciou e sites que você escolher. |
| 🤝 **Respeita você** | Se você der play na música no meio da aula, ele não pausa de novo. Se a música já estava pausada, ele não liga depois. |
| ⏱️ **Não pipoca** | Espera 1,5 s antes de devolver a música, para ela não voltar entre um vídeo e o próximo (ajustável). |
| 🔉 **Modo "só abaixar"** | Em vez de pausar, deixa a música baixinha de fundo enquanto o outro áudio toca. |
| 🛟 **À prova de travadas** | O Chrome desliga extensões ociosas; o Maestro salva tudo e se recupera sozinho. Se algo falhar no meio de um fade, o volume original é devolvido. |
| ⌨️ **Atalhos** | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> usa a aba atual como música; <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> liga/desliga. |
| 🔒 **Privado** | Não coleta nada e não faz nenhuma requisição de rede. [Detalhes](docs/privacidade.md). |
| 🌍 **Português e inglês** | Segue o idioma do navegador; tema claro e escuro automáticos. |

## ⚙️ Configurações

Tudo vem ajustado, mas dá para mudar: tempo dos fades, espera antes de voltar, duração mínima do outro áudio, sons curtos ignorados, sites que nunca pausam a música, volume no modo "só abaixar", qual app do computador controlar e mais.

<p align="center">
  <img src="docs/img/tela-opcoes.png" width="760" alt="Página de configurações do Maestro">
</p>

## 📚 Documentação

- 📖 [Instalação passo a passo](docs/instalacao.md) (com figuras)
- 🪟 [Ajudante do Spotify no Windows](docs/ajudante-windows.md)
- 🍎 [Ajudante do Spotify no Mac](docs/ajudante-mac.md)
- 🩺 [Problemas comuns e soluções](docs/problemas.md)
- 🧩 [Como funciona por dentro](docs/como-funciona.md)
- 🔒 [Privacidade e permissões](docs/privacidade.md)
- 🛠️ [Desenvolvimento e testes](docs/desenvolvimento.md)

## ❓ Perguntas rápidas

<details>
<summary><b>Por que não está na Chrome Web Store?</b></summary>

Ainda não foi publicado lá. Por enquanto, a instalação é pelo "Carregar sem compactação", que é seguro e oficial do Chrome — só exige o Modo do desenvolvedor ligado. O código inteiro está aqui para quem quiser conferir.
</details>

<details>
<summary><b>Funciona no Edge, Brave, Opera, Vivaldi?</b></summary>

Sim. Todos são baseados no Chromium. Use `edge://extensions`, `brave://extensions` etc. O ajudante do Spotify já configura Chrome, Edge, Brave, Vivaldi e Chromium (no Mac, também o Arc).
</details>

<details>
<summary><b>Funciona no Firefox ou no Safari?</b></summary>

Ainda não.
</details>

<details>
<summary><b>E se a minha música for o Spotify no navegador?</b></summary>

Melhor ainda: não precisa de ajudante. Abra o open.spotify.com numa aba e escolha "Esta aba". O Maestro usa os botões do próprio Spotify Web para pausar e tocar, então a interface dele fica certinha.
</details>

<details>
<summary><b>Ele pausa a música por causa de vídeos no Instagram/Twitter?</b></summary>

Só se o vídeo estiver com som. Vídeos que tocam mudos sozinhos no feed não contam.
</details>

<details>
<summary><b>Quero música de fundo nas reuniões do Meet/Teams/Zoom.</b></summary>

Coloque o site em **Configurações → Sites que nunca pausam a música**, ou use o modo **Só abaixar**.
</details>

<details>
<summary><b>O áudio de outro programa do computador (ex.: um vídeo no VLC) pausa a música?</b></summary>

Não: o Maestro reage ao que toca no navegador. A música pode estar no navegador ou num app (Spotify), mas o "outro áudio" é o do navegador.
</details>

## 🧪 Qualidade

- **120 testes automatizados**: o motor de decisão com relógio simulado, o ajudante do Windows contra um app de mídia real (silencioso), o ajudante do Mac num simulador da ponte ObjC, e testes de ponta a ponta num Chrome de verdade com áudio de verdade (mudo) — incluindo o Chrome derrubando o service worker no meio de uma pausa.
- **Validado no YouTube de verdade:** a música pausa ≈ 0,7 s depois de a aula começar e volta do mesmo segundo em que parou, com o volume subindo suave até exatamente o valor de antes ([números](docs/como-funciona.md#números-medidos)).
- **Nenhuma dependência** na extensão nem no ajudante: só APIs do navegador e do sistema.

## 📄 Licença

[MIT](LICENSE) — use, modifique e compartilhe à vontade.
