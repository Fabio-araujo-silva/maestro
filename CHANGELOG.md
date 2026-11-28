# Mudanças

Todas as mudanças importantes do Maestro ficam registradas aqui. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [1.0.0] — 2026-11-28

Primeira versão.

### Extensão
- Escolha da música: uma aba (YouTube, YouTube Music, Spotify Web, SoundCloud…) ou um app do computador.
- Pausa com fade quando outro áudio começa e retomada do ponto exato, com fade de entrada, quando ele termina.
- Detecção de `<video>`/`<audio>` em todos os quadros, de `new Audio()` fora da página e de mídia em *shadow DOM*; sons de Web Audio, jogos e chamadas pelo indicador de som da aba.
- Filtros: vídeos mudos, sons curtos, abas silenciadas, eco do indicador de som e sites ignorados.
- Tolerância antes de voltar, para a música não "pipocar" entre vídeos.
- Respeita quando a pessoa dá play na música durante a interrupção e nunca devolve uma música que já estava pausada.
- Modo "só abaixar" (ducking).
- Uso dos botões de mídia do próprio site (Media Session) quando existem.
- Popup com estado ao vivo, sugestões de abas tocando e botão "Voltar agora".
- Página de configurações, página de boas-vindas ilustrada, selo no ícone, atalhos de teclado e menu do ícone.
- Recuperação automática quando o Chrome desliga o service worker; worker mantido acordado durante interrupções.
- Botão "Copiar diagnóstico".
- Português do Brasil e inglês; tema claro e escuro.

### Ajudante
- Windows: PowerShell + controles de mídia do sistema + volume por app (Core Audio), instalador e desinstalador de dois cliques, sem administrador.
- macOS: JavaScript for Automation para Spotify e Apple Music, instalador e desinstalador pelo Terminal.
- Backup do volume em disco para nunca deixar um app "mudo" se algo falhar no meio de um fade.

[1.0.0]: https://github.com/Fabio-araujo-silva/maestro/releases/tag/v1.0.0
