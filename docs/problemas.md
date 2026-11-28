# Problemas comuns e soluções

Ache o sintoma na lista. Se nada resolver, [abra um relato](https://github.com/Fabio-araujo-silva/maestro/issues/new/choose) e cole o **diagnóstico** (veja [no fim desta página](#copiar-o-diagnóstico) como pegar).

- [Instalação](#instalação)
- [A música não pausa](#a-música-não-pausa)
- [A música pausa quando não devia](#a-música-pausa-quando-não-devia)
- [A música não volta (ou demora)](#a-música-não-volta-ou-demora)
- [Ajudante do Windows](#ajudante-do-windows)
- [Ajudante do Mac](#ajudante-do-mac)
- [Copiar o diagnóstico](#copiar-o-diagnóstico)

---

## Instalação

**"Manifest file is missing or unreadable" ao carregar.**
Você escolheu a pasta errada. Tem que ser a pasta **`extensao`**, que fica *dentro* da pasta Maestro. Ela contém o arquivo `manifest.json`.

**Não acho o botão "Carregar sem compactação".**
Ligue o **Modo do desenvolvedor** no canto superior direito de `chrome://extensions` (no Edge, fica na barra lateral esquerda).

**O Maestro sumiu / ficou com erro depois de um tempo.**
A pasta foi movida ou apagada (muita gente deixa em Downloads e limpa a pasta depois). Coloque a pasta `Maestro` num lugar fixo, remova a extensão e carregue de novo.

**O ícone não aparece na barra.**
Clique na peça de quebra-cabeça 🧩 e no alfinete 📌 ao lado de Maestro.

## A música não pausa

**Escolhi a fonte, mas nada acontece quando outro vídeo toca.**
1. O ícone mostra **♪**? Se mostra **off**, o Maestro está desligado (clique e ligue). Se não mostra nada, a fonte não foi escolhida.
2. A aba da música estava aberta **antes** de instalar o Maestro? Recarregue a aba da música e a do outro vídeo (F5).
3. O outro vídeo está **mudo**? Vídeos mudos (inclusive os de redes sociais em autoplay) não contam, de propósito.
4. O site está na lista de **sites ignorados** (Configurações → Detecção)?

**Funciona com vídeos, mas não com jogos/chamadas.**
Confira se **Reagir a qualquer som do navegador** está ligado (Configurações → Detecção). Esses sons precisam durar pelo menos o tempo de "Duração mínima desses sons" (1,2 s por padrão).

**A aba da música é uma página do Chrome (chrome://…) ou a Chrome Web Store.**
O Chrome não deixa nenhuma extensão mexer nessas páginas.

**O popup diz "O Chrome bloqueou o play automático nesta aba".**
Acontece se a aba da música nunca recebeu um clique seu. Clique uma vez em qualquer lugar da página da música e tente de novo.

## A música pausa quando não devia

**Pausa com sons de notificação.**
Aumente **Ignorar sons curtos** (Configurações → Detecção). Por padrão, áudios com menos de 3 s não contam.

**Pausa quando passo o mouse sobre vídeos do YouTube.**
As prévias do YouTube tocam sem som e não deveriam contar. Se você ativou o som das prévias, elas contam — aumente **Tempo mínimo do outro áudio** (ex.: 800 ms).

**Quero música de fundo durante reuniões (Meet, Zoom, Teams no navegador).**
Adicione o site em **Sites que nunca pausam a música** (ex.: `meet.google.com`). Ou use o modo **Só abaixar**.

## A música não volta (ou demora)

**Demora uns segundos para voltar.**
É a **Espera antes de voltar** (1,5 s por padrão), que evita a música voltar entre um vídeo e o próximo. Diminua em Configurações → Comportamento se preferir.

**Não voltou depois que eu fechei a aula.**
Abra o popup: se mostra "Música pausada", clique em **Voltar agora**. Isso não deveria acontecer — por favor, [relate](https://github.com/Fabio-araujo-silva/maestro/issues/new/choose) com o diagnóstico.

**A música não volta se eu pausei ela mesmo antes.**
De propósito: o Maestro só devolve o que ele mesmo pausou.

**Voltou do começo da faixa / pulou um pedaço.**
Alguns sites recarregam o vídeo ao pausar por muito tempo. Se quiser retomar um pouco antes (bom para podcasts), use **Voltar um pouquinho ao retomar**.

## Ajudante do Windows

**"Ajudante não instalado" mesmo depois de instalar.**
- Rode o `instalar.cmd` de novo e veja se termina com **Pronto!**.
- Clique em **Verificar de novo** nas Configurações do Maestro.
- Usa um navegador diferente (Opera, Arc…)? O instalador configura Chrome, Edge, Brave, Vivaldi e Chromium. [Peça o seu](https://github.com/Fabio-araujo-silva/maestro/issues/new/choose).

**"O app de música não está aberto (ou não está tocando nada)".**
Abra o Spotify e dê play pelo menos uma vez — só então o Windows passa a conhecê-lo.

**A janela do instalador fecha na hora / dá erro de "política de execução".**
O instalador já roda com a política liberada só para ele. Se o seu computador for da empresa/escola, pode haver uma regra que bloqueia scripts; nesse caso, fale com o suporte de TI.

**O volume do Spotify ficou baixo.**
Abra o Maestro ou rode `desinstalar.cmd`: o volume salvo é devolvido. Ou ajuste no **Mixer de volume** do Windows (botão direito no ícone de som → Abrir mixer de volume).

## Ajudante do Mac

**"O macOS bloqueou o controle do Spotify".**
Ajustes do Sistema → Privacidade e Segurança → **Automação** → Google Chrome → ligue **Spotify**.

**"bash: …: No such file or directory".**
O caminho não foi colado inteiro. Digite `bash ` (com espaço) e arraste o `instalar.command` de novo.

**Nada acontece com o Spotify fechado.**
De propósito: o Maestro nunca abre um app que estava fechado.

## Copiar o diagnóstico

O diagnóstico ajuda muito a entender um problema. Ele contém o estado do Maestro, suas configurações e as últimas decisões — **nada** sobre os sites além do título das abas envolvidas.

1. Clique no ícone do Maestro → **Configurações**.
2. Lá embaixo, em **Sobre**, clique em **Copiar diagnóstico**.
3. Cole (<kbd>Ctrl</kbd> + <kbd>V</kbd> ou <kbd>⌘</kbd> + <kbd>V</kbd>) no relato do problema.

<details>
<summary>Para quem gosta de detalhes: pelo console do service worker</summary>

Em `chrome://extensions`, no cartão do Maestro, clique em **service worker** e, na aba **Console**, rode:

```js
copy(JSON.stringify({ estado: maestro.motor.estado(), abas: maestro.motor.serializar().abas, registro: maestro.registro.linhas() }, null, 2))
```

</details>
