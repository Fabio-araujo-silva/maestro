# Ajudante do Spotify — Windows

O Chrome, por segurança, não deixa extensões mexerem em outros programas do computador. Para o Maestro conseguir **pausar e tocar o aplicativo do Spotify**, existe um *ajudante*: um programinha que o Chrome chama só quando precisa. Ele é instalado **uma vez**, leva **1 minuto** e **não precisa de senha de administrador**.

> Você só precisa disto se a música toca no **aplicativo** do Spotify (ou do Apple Music, Deezer, Amazon Music, TIDAL…). Para música em abas do navegador — YouTube, YouTube Music, Spotify Web — não precisa.

**Requisitos:** Windows 10 (versão 1809 ou mais nova) ou Windows 11. Nada mais: tudo o que o ajudante usa já vem no Windows.

## 1. Rode o instalador

Na pasta **Maestro** que você baixou e extraiu, abra **ajudante** → **windows** e dê **dois cliques** em **`instalar.cmd`**.

![Pasta ajudante/windows com o instalar.cmd destacado](img/win-1-instalar.svg)

## 2. Se o Windows mostrar um aviso azul

Na primeira vez, o Windows pode mostrar **"O Windows protegeu o computador"**. Isso acontece com qualquer programa que não tenha uma assinatura digital paga — não quer dizer que há algo errado.

1. Clique em **Mais informações**.
2. Clique em **Executar assim mesmo**.

![Aviso do SmartScreen: Mais informações, depois Executar assim mesmo](img/win-2-aviso.svg)

> [!NOTE]
> O código do ajudante é aberto e curto: são três arquivos de texto ([`maestro-ajudante.ps1`](../ajudante/windows/maestro-ajudante.ps1), [`MaestroAudio.cs`](../ajudante/windows/MaestroAudio.cs) e o [instalador](../ajudante/windows/instalar.ps1)). Dá para abrir com o Bloco de Notas e ler tudo o que eles fazem.

Pode aparecer também uma janelinha *"Deseja executar este arquivo?"* com o botão **Executar** — clique nele.

## 3. Espere o "Pronto!"

Uma janela preta abre, mostra os passos e termina com **Pronto!**. A primeira vez leva uns segundos a mais (o ajudante se prepara).

![Janela do instalador terminando com Pronto!](img/win-3-pronto.svg)

Pode fechar a janela.

## 4. Escolha o Spotify no Maestro

1. Abra o Spotify e dê play em qualquer música (assim o Windows "conhece" o Spotify).
2. Clique no ícone do Maestro e escolha **Spotify**.

Para conferir: nas **Configurações** do Maestro → **App do computador**, deve aparecer *"Ajudante instalado e funcionando"*. Com uma música tocando no Spotify, o botão **Testar agora** pausa por 1 segundo e devolve.

> Não precisa reiniciar o Chrome.

## Outros apps de música

O ajudante do Windows conversa com qualquer app que aparece nos **controles de mídia do Windows** (o quadradinho que surge quando você aperta as teclas de volume): Spotify, Apple Music, Deezer, Amazon Music, TIDAL, Windows Media Player, VLC (com a opção ligada) e muitos outros.

Em **Configurações → App do computador → App de música**, escolha qual deles o Maestro controla. O app precisa estar aberto e ter tocado algo para aparecer na lista.

## Como funciona (para os curiosos)

- **Pausar e tocar:** o ajudante usa os *Controles de Transporte de Mídia do Sistema* do Windows — os mesmos das teclas de mídia do teclado —, mas mira **só no app escolhido**. Por isso ele nunca pausa outra coisa por engano.
- **Fade suave:** o volume do Spotify desce e sobe pelo **Mixer de volume** do Windows (o volume *daquele app*, não o volume geral). Se algo der errado no meio do caminho — o Chrome fechar, o computador travar —, o volume original fica salvo e é devolvido na próxima vez que o ajudante abrir.
- **Onde fica instalado:** `%LOCALAPPDATA%\Maestro\ajudante` (só para o seu usuário). O registro do Windows ganha uma chave por navegador em `HKEY_CURRENT_USER\Software\…\NativeMessagingHosts\com.maestro.ajudante`, apontando para lá.
- **Quando roda:** só quando a extensão precisa (ou enquanto a sua música é um app do computador, para responder na hora). Não fica no "Iniciar com o Windows" e não aparece na bandeja.

## Desinstalar

Dê dois cliques em **`desinstalar.cmd`** (na mesma pasta do instalador). Ele remove as chaves do registro, apaga a pasta do ajudante e devolve o volume do Spotify se algum fade tiver ficado pela metade.

## Algo deu errado?

| O que aparece | O que fazer |
| --- | --- |
| *"Ajudante não instalado"* nas Configurações | Rode o `instalar.cmd` de novo e clique em **Verificar de novo**. Usa outro navegador além do Chrome? O instalador já configura Edge, Brave, Vivaldi e Chromium. |
| *"O app de música não está aberto"* | Abra o Spotify e dê play pelo menos uma vez. |
| O Spotify pausa, mas sem o fade | Normal se o Spotify não estiver tocando som no momento do fade. Se acontecer sempre, mande o arquivo `%LOCALAPPDATA%\Maestro\ajudante.log` num [relato de problema](https://github.com/Fabio-araujo-silva/maestro/issues/new). |
| O volume do Spotify ficou baixo | Abra o Maestro (ou rode `desinstalar.cmd`): o volume salvo é devolvido. Também dá para ajustar no **Mixer de volume** do Windows. |
| *"Não deu certo: …"* no instalador | Veja a mensagem e o guia de [problemas comuns](problemas.md#ajudante-do-windows). |

Diagnóstico manual (para quem gosta): no PowerShell, rode

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Maestro\ajudante\maestro-ajudante.ps1" -Verificar
```

Ele lista os apps de mídia que o Windows conhece e as sessões de áudio.
