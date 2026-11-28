# Instalar o Maestro — passo a passo

> **Tempo:** uns 3 minutos. **Precisa saber programar?** Não. **Custa algo?** Não.
>
> Funciona no **Google Chrome**, **Microsoft Edge**, **Brave**, **Vivaldi**, **Opera** e outros navegadores baseados no Chromium, no Windows, no macOS e no Linux.

Este guia tem 6 passos. Siga na ordem e olhe as figuras: os círculos roxos numerados mostram exatamente onde clicar.

- [1. Baixar](#1-baixar)
- [2. Extrair o arquivo](#2-extrair-o-arquivo)
- [3. Abrir a página de extensões](#3-abrir-a-página-de-extensões)
- [4. Carregar o Maestro](#4-carregar-o-maestro)
- [5. Fixar o ícone na barra](#5-fixar-o-ícone-na-barra)
- [6. Dizer qual é a sua música](#6-dizer-qual-é-a-sua-música)
- [E o Spotify do computador?](#e-o-spotify-do-computador)
- [Atualizar para uma versão nova](#atualizar-para-uma-versão-nova)
- [Desinstalar](#desinstalar)

---

## 1. Baixar

Clique neste link: **[⬇️ baixar Maestro.zip](https://github.com/Fabio-araujo-silva/maestro/releases/latest/download/Maestro.zip)**

Ou, se preferir, abra a [página de versões](https://github.com/Fabio-araujo-silva/maestro/releases/latest) e clique em **Maestro.zip** (não precisa baixar os "Source code").

![Na página de versões, clique em Maestro.zip](img/passo-1-baixar.svg)

## 2. Extrair o arquivo

O arquivo baixado é um `.zip` (uma "pasta compactada"). Ele precisa virar uma pasta normal.

![Extraindo o zip no Windows e no Mac](img/passo-2-extrair.svg)

- **Windows:** abra a pasta **Downloads**, clique com o **botão direito** em `Maestro.zip` → **Extrair Tudo…** → **Extrair**.
- **macOS:** dê **dois cliques** em `Maestro.zip` na pasta **Downloads**.
- **Linux:** botão direito → **Extrair aqui**.

> [!IMPORTANT]
> **Mova a pasta `Maestro` para um lugar fixo**, como **Documentos**, antes de continuar.
> O Chrome usa os arquivos dessa pasta o tempo todo: se ela for apagada (ou se a pasta Downloads for limpa), a extensão para de funcionar.

## 3. Abrir a página de extensões

1. Clique na **barra de endereço** do Chrome (onde fica o endereço dos sites), apague o que estiver lá e digite:

   ```
   chrome://extensions
   ```

   e aperte **Enter**.
2. No canto superior direito da página, ligue a chave **Modo do desenvolvedor**.

![Página de extensões com o Modo do desenvolvedor ligado](img/passo-3-extensoes.svg)

| Navegador | Endereço |
| --- | --- |
| Google Chrome | `chrome://extensions` |
| Microsoft Edge | `edge://extensions` (a chave fica na **barra lateral esquerda**) |
| Brave | `brave://extensions` |
| Opera | `opera://extensions` |
| Vivaldi | `vivaldi://extensions` |

> [!NOTE]
> "Modo do desenvolvedor" parece coisa de programador, mas aqui só significa "deixar instalar uma extensão que não veio da loja". Deixe-o **ligado**: em algumas versões do Chrome, extensões carregadas desse jeito são desativadas quando o modo é desligado.

## 4. Carregar o Maestro

1. Clique no botão **Carregar sem compactação** (que apareceu depois de ligar o modo do desenvolvedor).
2. Na janela que abrir, entre na pasta **Maestro**, clique **uma vez** na pasta **extensao** e confirme em **Selecionar pasta**.

![Escolhendo a pasta extensao](img/passo-4-carregar.svg)

Pronto: o cartão **Maestro — sua música dá a vez** aparece na lista, e uma página de boas-vindas abre sozinha.

> [!TIP]
> Apareceu "Manifest file is missing or unreadable"? Você escolheu a pasta errada: tem que ser a pasta **extensao**, que fica *dentro* da pasta Maestro (é nela que está o arquivo `manifest.json`).

## 5. Fixar o ícone na barra

Clique na **peça de quebra-cabeça** 🧩 no canto superior direito do Chrome e depois no **alfinete** 📌 ao lado de **Maestro**.

![Fixando o Maestro na barra](img/passo-5-fixar.svg)

O ícone fixado mostra, de relance, o que o Maestro está fazendo:

| Selo no ícone | Significado |
| --- | --- |
| *(nada)* | ainda não sabe qual é a sua música |
| ♪ | de olho na sua música |
| ❚❚ | música pausada porque outro áudio está tocando |
| ↓ | música abaixada (modo "só abaixar") |
| off | Maestro desligado |
| ! | algo deu errado — clique para ver |

## 6. Dizer qual é a sua música

1. Abra sua música — por exemplo, uma playlist no **YouTube** ou no **YouTube Music** — e dê play.
2. Clique no ícone do Maestro e escolha **Esta aba**.

![Escolhendo a aba da música no popup](img/passo-6-escolher.svg)

Pronto! Agora é só usar o computador normalmente. Quando você der play em **qualquer outro áudio** — um vídeo, uma aula, um áudio do WhatsApp Web, uma chamada —, a música abaixa suavemente e pausa. Quando esse áudio parar, ela volta do ponto exato onde estava.

<p align="center">
  <img src="img/tela-popup-tocando.png" width="300" alt="Popup do Maestro com a música tocando">
  &nbsp;&nbsp;
  <img src="img/tela-popup-pausado.png" width="300" alt="Popup do Maestro com a música pausada por uma aula">
</p>

> [!TIP]
> Atalho: com a aba da música aberta, aperte <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>M</kbd> para transformá-la na sua música sem abrir o popup.

---

## E o Spotify do computador?

Se a sua música toca no **aplicativo do Spotify** (aquele instalado no Windows ou no Mac, não o site), o Maestro precisa de um **ajudante**: um programinha que o Chrome usa para pausar e tocar o Spotify. Ele é instalado uma vez só e leva 1 minuto.

- 🪟 **Windows:** [guia ilustrado do ajudante para Windows](ajudante-windows.md)
- 🍎 **macOS:** [guia ilustrado do ajudante para Mac](ajudante-mac.md)

Depois, no popup do Maestro, escolha **Spotify** em vez de "Esta aba".

> Usa o Spotify **no navegador** (open.spotify.com)? Aí não precisa de ajudante: abra o Spotify numa aba e escolha **Esta aba**.

---

## Atualizar para uma versão nova

1. Baixe o `Maestro.zip` novo ([link](https://github.com/Fabio-araujo-silva/maestro/releases/latest/download/Maestro.zip)) e extraia.
2. Substitua a pasta `Maestro` antiga pela nova (mesmo lugar, mesmo nome).
3. Em `chrome://extensions`, clique no botãozinho de **recarregar** ↻ no cartão do Maestro.

Suas configurações continuam salvas. Se a versão nova trouxer mudanças no ajudante, rode o instalador do ajudante de novo (as notas da versão avisam).

## Desinstalar

- **Extensão:** em `chrome://extensions`, clique em **Remover** no cartão do Maestro.
- **Ajudante (se instalou):** rode `desinstalar.cmd` (Windows) ou `desinstalar.command` (Mac), que ficam na mesma pasta do instalador. Ele também devolve o volume do Spotify se algo tiver ficado pela metade.

---

Algo não funcionou? Veja **[Problemas comuns e soluções](problemas.md)**.
