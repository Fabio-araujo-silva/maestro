# Ajudante do Spotify — macOS

O Chrome, por segurança, não deixa extensões mexerem em outros programas do computador. Para o Maestro conseguir **pausar e tocar o aplicativo do Spotify** (ou do **Apple Music**), existe um *ajudante*: um programinha que o Chrome chama só quando precisa. Ele é instalado **uma vez**, leva **1 minuto** e **não pede senha**.

> Você só precisa disto se a música toca no **aplicativo** do Spotify ou no **Música** (Apple Music) do Mac. Para música em abas do navegador — YouTube, YouTube Music, Spotify Web — não precisa.

**Requisitos:** macOS 10.15 (Catalina) ou mais novo. Nada para baixar além do Maestro: o ajudante é escrito em *JavaScript for Automation*, que já vem no Mac.

## 1. Rode o instalador pelo Terminal

Este é o jeito que funciona em qualquer versão do macOS, sem esbarrar nos avisos de segurança:

1. Abra o app **Terminal** (aperte <kbd>⌘</kbd> + <kbd>espaço</kbd>, digite **Terminal** e aperte <kbd>Enter</kbd>).
2. No Terminal, digite `bash` seguido de **um espaço** (não aperte Enter ainda).
3. No Finder, abra a pasta **Maestro** → **ajudante** → **mac** e **arraste** o arquivo **`instalar.command`** para dentro da janela do Terminal. O caminho do arquivo aparece escrito lá.
4. Aperte <kbd>Enter</kbd>.

![Terminal: bash, arrastar o instalar.command e Enter](img/mac-1-terminal.svg)

O Terminal mostra os passos e termina com **Pronto!**. Pode fechar a janela.

> [!TIP]
> Prefere dar dois cliques? Também funciona: clique com o **botão direito** em `instalar.command` → **Abrir** → **Abrir**. Se o macOS disser que "não pode ser aberto porque é de um desenvolvedor não identificado", vá em **Ajustes do Sistema → Privacidade e Segurança** e clique em **Abrir Mesmo Assim** lá embaixo. O jeito do Terminal evita tudo isso.

## 2. Escolha o Spotify no Maestro

Clique no ícone do Maestro e escolha **Spotify**.

## 3. Diga "OK" ao Mac (uma vez só)

Na **primeira vez** que o Maestro pausar o Spotify, o Mac pergunta se o **Google Chrome** pode controlar o **Spotify**. Clique em **OK**.

![Pergunta do macOS: Google Chrome quer controlar o Spotify — clique em OK](img/mac-2-permissao.svg)

Isso é a proteção do macOS funcionando: nenhum programa controla outro sem a sua licença. O Maestro só usa essa permissão para **pausar, tocar e mudar o volume** do Spotify — ele não lê suas playlists nem envia nada para lugar algum.

> [!IMPORTANT]
> Clicou em **Não Permitir** sem querer? Vá em **Ajustes do Sistema → Privacidade e Segurança → Automação → Google Chrome** e ligue **Spotify** (ou **Música**). O popup do Maestro avisa quando isso acontece.

## Conferir se funcionou

Nas **Configurações** do Maestro → **App do computador**, deve aparecer *"Ajudante instalado e funcionando"*. Com uma música tocando no Spotify, o botão **Testar agora** pausa por 1 segundo e devolve.

## Spotify ou Apple Music

Em **Configurações → App do computador → App de música**, escolha **Spotify** ou **Apple Music**. O app precisa estar aberto para aparecer na lista — o Maestro **nunca abre um app que está fechado**.

## Como funciona (para os curiosos)

- **Pausar e tocar:** o Spotify e o Música aceitam comandos de AppleScript (`pause`, `play`). O ajudante manda esses comandos só para o app escolhido.
- **Fade suave:** o volume *do próprio app* (o controle de volume dentro do Spotify) desce e sobe suavemente. O volume geral do Mac não é tocado. Se algo der errado no meio do caminho, o volume original fica salvo e é devolvido na próxima vez que o ajudante abrir.
- **Onde fica instalado:** `~/Library/Application Support/Maestro/ajudante`, mais um arquivo de manifesto em `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` (e nas pastas do Edge, Brave, Vivaldi, Chromium e Arc, se você os tiver).
- **Quando roda:** só quando a extensão precisa. Não fica rodando em segundo plano nem abre com o Mac.

## Desinstalar

No Terminal, digite `bash ` (com espaço), arraste **`desinstalar.command`** (na mesma pasta do instalador) e aperte <kbd>Enter</kbd>. Ele remove o ajudante e os manifestos e devolve o volume do Spotify se algum fade tiver ficado pela metade.

## Algo deu errado?

| O que aparece | O que fazer |
| --- | --- |
| *"Ajudante não instalado"* | Rode o instalador de novo e clique em **Verificar de novo** nas Configurações. |
| *"O macOS bloqueou o controle do Spotify"* | Ajustes do Sistema → Privacidade e Segurança → Automação → Google Chrome → ligue **Spotify**. |
| *"O app de música não está aberto"* | Abra o Spotify. O Maestro não abre apps fechados de propósito. |
| `bash: …instalar.command: No such file or directory` | O caminho não foi colado inteiro. Digite `bash ` de novo e arraste o arquivo outra vez. |

Mais soluções em [problemas comuns](problemas.md#ajudante-do-mac).

Diagnóstico manual: no Terminal,

```bash
osascript -l JavaScript ~/Library/Application\ Support/Maestro/ajudante/maestro-ajudante.js --verificar
```
