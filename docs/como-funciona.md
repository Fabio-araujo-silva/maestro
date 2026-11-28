# Como o Maestro funciona

Este documento explica, por dentro, como o Maestro decide quando pausar e quando devolver a sua música — e por que ele faz isso sem travar, sem "pipocar" a música entre um vídeo e outro e sem mexer no que você não pediu.

![Arquitetura do Maestro](img/arquitetura.svg)

## As peças

| Peça | Arquivo | O que faz |
| --- | --- | --- |
| **Gancho da página** | [`extensao/content/gancho-pagina.js`](../extensao/content/gancho-pagina.js) | Roda dentro de cada página (no "mundo" da própria página, em todos os quadros/iframes). Percebe quando algum `<video>`/`<audio>` começa ou para de tocar **com som** e, na aba da música, executa fade, pausa e retomada. |
| **Ponte** | [`extensao/content/ponte.js`](../extensao/content/ponte.js) | Roda no mundo isolado da extensão. Leva os avisos da página para a extensão e traz os comandos de volta. |
| **Motor** | [`extensao/background/motor.js`](../extensao/background/motor.js) | O cérebro: uma máquina de estados pura, sem nada de Chrome, testada com relógio falso. Decide *quando* agir. |
| **Fontes** | [`extensao/background/fontes.js`](../extensao/background/fontes.js) | Sabe *como* agir: comandos para a aba da música ou pedidos ao ajudante. |
| **Service worker** | [`extensao/background/service-worker.js`](../extensao/background/service-worker.js) | Liga o motor às APIs do Chrome (abas, mensagens, armazenamento, atalhos, menus). |
| **Ajudante** | [`ajudante/`](../ajudante) | Programa do computador (Windows ou Mac) que controla apps de música fora do navegador, via [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). |

## Como ele percebe "outro áudio"

Duas fontes de informação, combinadas:

1. **Mídia na página (rápido e preciso).** O gancho observa os eventos `play`, `pause`, `ended`, `volumechange`… de todos os elementos de mídia. Para não perder nada, ele também:
   - intercepta `HTMLMediaElement.prototype.play`, para ver áudios criados com `new Audio()` que nunca entram na página e elementos escondidos em *shadow DOM*;
   - roda em **todos os quadros** (vídeos embutidos em iframes, como players de aulas);
   - é injetado nas abas que já estavam abertas quando a extensão foi instalada.

   Um elemento só conta se estiver **tocando com som**: não pausado, não mudo, volume acima de zero e duração maior que o mínimo configurado (3 s por padrão). Assim, vídeos mudos em autoplay (feeds de redes sociais) e "plins" de notificação não pausam a sua música.

2. **O indicador de som da aba (para todo o resto).** Jogos, chamadas e players feitos com *Web Audio* não usam `<video>`/`<audio>`. Para eles, o Maestro usa o "alto-falante" que o próprio Chrome mostra na aba (`tabs.audible`). Esse sinal só conta se durar um tempo mínimo (1,2 s por padrão), porque é mais "grosso".

   Um detalhe importante: depois que um vídeo para, o Chrome ainda mostra a aba como "tocando" por uns 2 segundos. O motor sabe disso e **ignora esse eco** por 3 s após a última mídia parar — senão a música demoraria a voltar.

Abas silenciadas (botão direito → "Desativar som do site"), a própria aba da música e os sites da lista de ignorados nunca contam.

## A máquina de estados

```mermaid
stateDiagram-v2
    direction LR
    [*] --> ocioso
    ocioso --> armando: outro áudio começou
    armando --> ocioso: parou antes do\natraso de ativação (250 ms)
    armando --> pausando: continuou tocando
    pausando --> pausado: fade de saída + pausa
    pausando --> ocioso: a música já estava parada\n(nada a fazer)
    pausado --> aguardando: o outro áudio parou
    aguardando --> pausado: voltou a tocar\n(próximo vídeo, anúncio…)
    aguardando --> retomando: passou a tolerância (1,5 s)
    retomando --> ocioso: play + fade de entrada
    pausado --> ocioso: você deu play na música\n(o Maestro respeita)
```

Algumas regras que fazem diferença no dia a dia:

- **Cada interrupção é tratada uma vez só.** Se a sua música estava pausada quando a aula começou, o Maestro não a liga depois. Se você mesmo der play na música no meio da aula, ele entende que você quer as duas coisas e não mexe mais até a aula acabar.
- **Tolerância antes de voltar.** Entre um vídeo e o próximo (ou num anúncio, ou numa pausa rápida para anotar), passa-se 1 ou 2 segundos sem som. O Maestro espera 1,5 s (configurável) antes de devolver a música, para ela não "pipocar".
- **Só devolve o que ele mesmo pausou.** O estado `aplicado` guarda se foi ele quem pausou (ou abaixou) a música.
- **Falhas não travam nada.** Se a página da música não responder, o motor registra o erro, volta para `ocioso` e trata normalmente a próxima interrupção.

Os cenários estão todos em [`tests/unit/motor.test.js`](../tests/unit/motor.test.js), rodando com um relógio falso — por exemplo, *"vídeo seguinte começa dentro da tolerância → música continua pausada"*.

## Fade sem "estalo"

Volume não é percebido de forma linear: cair de 100% para 50% soa como uma mudança pequena; de 10% para 0%, enorme. Por isso o fade do Maestro interpola **em decibéis** (geometricamente) e usa uma curva suave nas pontas (*smoothstep*):

```
v(t) = a · (b / a) ^ (3t² − 2t³)        a, b = volumes inicial e final (mínimo −46 dB)
```

A mesma curva é usada nas três implementações: na página (`gancho-pagina.js`), no Windows (`MaestroAudio.cs`) e no Mac (`maestro-ajudante.js`).

Outros cuidados:

- A rampa é calculada pelo **tempo real decorrido**, não pelo número de passos: se o navegador atrasar um passo, a curva continua certa e termina no horário.
- Na volta, o fade só começa quando o som **realmente** voltou a sair (`readyState ≥ 3`), e não no clique de play — senão, numa música que ainda está carregando, metade do fade se perderia.
- Depois de pausar, o volume original é devolvido ao elemento **60 ms depois** (150 ms nos apps), quando o buffer de áudio já esvaziou. Sem isso, dá para ouvir um "tic" no volume cheio.
- Sites com controles próprios de mídia (registrados na *Media Session*, como Spotify Web e SoundCloud) são pausados **pelos botões do próprio site**, para a interface deles continuar certa. Se o site não tiver, o Maestro usa `pause()`/`play()` no elemento.

## Números medidos

Medidos com o YouTube de verdade (dois vídeos, um como música e outro como "aula") no Chrome, com as configurações padrão. Para repetir: `MAESTRO_E2E_JANELA=1 npm run validar:youtube`.

| O quê | Resultado |
| --- | --- |
| Do play na aula até a música estar pausada | **≈ 0,7 s** (250 ms de atraso de ativação + 350 ms de fade + a pausa) |
| Posição da música | pausou em **11,49 s**, ficou parada a aula inteira, retomou de **11,49 s** |
| Do fim da aula até a música voltar | **≈ 1,5 s** (a tolerância) |
| Fade de volta | 0,005 → 0,007 → 0,018 → 0,058 → 0,183 → 0,417 → **0,506** em ≈ 0,9 s |
| Volume final | exatamente o de antes (0,506, o volume normalizado do YouTube) |
| Ajudante do Windows, primeira resposta | ≈ 0,9 s (partida a frio); depois ≈ 10 ms por comando |

## Sobrevivendo ao Manifest V3

Extensões modernas do Chrome rodam num *service worker* que o Chrome **desliga sozinho depois de ~30 s sem eventos**. Uma aula de 50 minutos é bem mais que isso. O Maestro lida com isso em três camadas:

1. **Durante uma interrupção ele não dorme.** Enquanto há uma música pausada, uma chamada leve de API a cada 20 s mantém o worker acordado (e um alarme a cada 30 s confere se quem interrompeu ainda existe).
2. **Todo o estado é salvo** em `chrome.storage.session` (que fica na memória e some ao fechar o navegador): fase, fonte, quem está tocando em cada quadro de cada aba.
3. **Se mesmo assim ele reiniciar**, restaura o estado e espera 400 ms para as abas se reapresentarem antes de concluir qualquer coisa. Há um teste de ponta a ponta que derruba o worker no meio de uma pausa e confere que a música volta.

## O ajudante (Native Messaging)

O ajudante é um programa comum que o Chrome abre e com o qual conversa pela entrada/saída padrão: cada mensagem é um JSON precedido de 4 bytes com o tamanho. O manifesto instalado diz ao Chrome **qual** programa abrir e **qual extensão** pode falar com ele (só a do Maestro, identificada pela chave fixa em `manifest.json`).

Comandos (iguais no Windows e no Mac):

| Comando | Resposta |
| --- | --- |
| `ola` | versão, sistema, apps de música abertos |
| `listar` | apps de música disponíveis |
| `status {app}` | se está aberto, tocando, e a faixa atual |
| `pausar {app, fadeMs}` | fade de saída, pausa e devolve o volume |
| `tocar {app, fadeMs, voltarSegundos}` | play e fade de entrada |
| `abaixar {app, fadeMs, nivel}` / `restaurar {app, fadeMs}` | modo "só abaixar" |
| `diagnostico` | informações para depuração |

- **Windows** ([`maestro-ajudante.ps1`](../ajudante/windows/maestro-ajudante.ps1)): PowerShell (vem no Windows). Pausa/toca pela API `GlobalSystemMediaTransportControlsSessionManager` — os controles de mídia do sistema —, mirando a sessão do app escolhido. O fade usa a Core Audio API (`ISimpleAudioVolume`, o volume por app do Mixer), num pequeno trecho em C# compilado na primeira execução e guardado em cache.
- **macOS** ([`maestro-ajudante.js`](../ajudante/mac/maestro-ajudante.js)): JavaScript for Automation (vem no Mac). Usa os comandos de AppleScript do Spotify e do Música (`playerState`, `pause`, `play`, `soundVolume`).

Enquanto a sua música é um app do computador, o Maestro mantém o ajudante aberto: a partida a frio no Windows leva ~0,9 s; com ele aberto, cada comando responde em ~10 ms.

## Privacidade

Nada sai do seu computador. O Maestro não tem servidor, não usa analytics e não faz requisições de rede. Detalhes em [privacidade.md](privacidade.md).
