# Privacidade

**Resumo: o Maestro não coleta, não guarda e não envia nenhum dado seu. Tudo acontece no seu computador.**

## O que o Maestro vê

Para saber quando outro áudio começa, o Maestro precisa observar as páginas que você abre. Por isso o Chrome avisa, na instalação, que a extensão pode *"ler e alterar todos os seus dados em todos os sites"*. Na prática, o que ele observa é só isto:

- se algum **vídeo ou áudio** da página está tocando com som (sim/não), a duração e o volume;
- o **título** e o **endereço** das abas (para mostrar no popup, por exemplo "Aula 7 — Cálculo I está tocando");
- os **metadados de mídia** que o próprio site publica (título e artista da faixa), para mostrar o que está tocando.

Ele **não** lê o texto das páginas, formulários, senhas, cookies ou histórico.

## O que o Maestro guarda

| Onde | O quê | Por quanto tempo |
| --- | --- | --- |
| `chrome.storage.sync` | suas configurações (fade, tolerância, sites ignorados…) | até você remover a extensão; o Chrome sincroniza entre os seus computadores se a sincronização estiver ligada |
| `chrome.storage.session` | o estado atual (qual é a fonte, quem está tocando) e um registro de diagnóstico | só na memória; some quando o navegador fecha |
| Ajudante (Windows) | `%LOCALAPPDATA%\Maestro\ajudante.log` — linhas como "ajudante iniciou" e erros | até 256 KB, no seu computador |
| Ajudante (Mac) | `~/Library/Application Support/Maestro/ajudante.log` | até ~200 KB, no seu computador |
| Ajudante | `volume-backup.json` — o volume do app enquanto um fade está em andamento | apagado ao terminar o fade |

## O que o Maestro envia

**Nada.** A extensão não faz nenhuma requisição de rede: não há servidor, analytics, anúncios, telemetria ou atualização automática. Você pode conferir no código: não existe `fetch`, `XMLHttpRequest` ou `WebSocket` em nenhum arquivo da extensão ou do ajudante.

## Permissões e por que cada uma existe

| Permissão | Para quê |
| --- | --- |
| Acesso a todos os sites (`<all_urls>`) | perceber mídia tocando em qualquer site e controlar a aba da música |
| `scripting` | colocar o observador nas abas que já estavam abertas quando você instalou |
| `storage` | guardar as configurações e o estado |
| `nativeMessaging` | conversar com o ajudante do Spotify (se instalado) |
| `contextMenus` | itens no menu do botão direito do ícone |
| `alarms` | conferir, durante uma pausa longa, se quem interrompeu ainda existe |

## Ajudante e permissões do sistema

- **Windows:** o ajudante só controla o app de música escolhido, pelos controles de mídia do Windows e pelo volume daquele app no Mixer. Ele é instalado só para o seu usuário, sem administrador.
- **macOS:** o macOS pede sua permissão para o Chrome controlar o Spotify (Automação). O ajudante usa isso só para pausar, tocar e ajustar o volume do app.

Dúvidas? Abra uma [issue](https://github.com/Fabio-araujo-silva/maestro/issues).
