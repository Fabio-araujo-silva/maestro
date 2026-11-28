# Desenvolvimento

Guia para quem quer mexer no código do Maestro.

## Estrutura

```
maestro/
├── extensao/                  ← a extensão (é esta pasta que se carrega no Chrome)
│   ├── manifest.json          ← Manifest V3, com "key" fixa (ID estável: dkmoimkkieiklgncfmbiofbkekanbmjm)
│   ├── background/
│   │   ├── service-worker.js  ← liga tudo às APIs do Chrome
│   │   ├── motor.js           ← máquina de estados (pura, testável)
│   │   ├── fontes.js          ← ações sobre aba/app
│   │   ├── ajudante.js        ← cliente de Native Messaging
│   │   ├── config.js          ← configurações e normalização
│   │   ├── icone.js           ← selo do ícone
│   │   └── registro.js        ← registro de diagnóstico
│   ├── content/
│   │   ├── gancho-pagina.js   ← mundo MAIN: detecta mídia, faz fade/pausa/retomada
│   │   └── ponte.js           ← mundo ISOLATED: leva e traz mensagens
│   ├── popup/  opcoes/  boas-vindas/  comum/
│   ├── _locales/pt_BR · en
│   └── icones/
├── ajudante/
│   ├── windows/               ← PowerShell + C# (Core Audio) + instaladores .cmd
│   └── mac/                   ← JavaScript for Automation + instaladores .command
├── tests/
│   ├── unit/                  ← motor, config, ajudante, fontes, ícone (Node, sem navegador)
│   ├── host/                  ← ajudante do Windows (real) e do Mac (simulador de JXA)
│   └── e2e/                   ← Chrome de testes + extensão + páginas de cenário
├── scripts/                   ← empacotar, verificar, gerar ícones, capturas
└── docs/
```

## Preparar

Precisa de [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
git clone https://github.com/Fabio-araujo-silva/maestro.git
cd maestro
npm install          # baixa o Puppeteer e um Chrome de testes (só para os testes)
```

Para usar a sua cópia, carregue a pasta `extensao/` em `chrome://extensions` (Modo do desenvolvedor → Carregar sem compactação). Depois de editar, clique em ↻ no cartão do Maestro e recarregue as abas de teste.

## Testes

| Comando | O que roda | Tempo |
| --- | --- | --- |
| `npm test` | testes de unidade (motor com relógio falso, config, ajudante, fontes, ícone) | ~1 s |
| `npm run test:host` | ajudante do Windows de verdade com um player silencioso (só no Windows) + ajudante do Mac no simulador de JXA | ~30 s |
| `npm run test:e2e` | Chrome de testes com a extensão, páginas reais tocando áudio (mudo) | ~1 min |
| `MAESTRO_E2E_JANELA=1 npm run test:e2e` | igual, com janela (fora da tela) — necessário para o teste de Web Audio, porque o modo headless não calcula o "audível" das abas | ~1 min |
| `npm run lint` | consistência: ID da extensão, versões, traduções, arquivos do manifest, BOM dos `.ps1` | ~1 s |

Os testes de ponta a ponta usam `--disable-audio-output`: o áudio toca de verdade para o Chrome, mas nada sai nas caixas de som.

O teste [`tests/e2e/app.test.js`](../tests/e2e/app.test.js) instala o ajudante do Windows numa pasta temporária e registra só a chave do Chromium (que é a que o Chrome de testes lê), guardando e devolvendo qualquer valor que já existisse.

## Depurar

- **Service worker:** `chrome://extensions` → Maestro → *service worker*. No console:
  ```js
  maestro.motor.estado()          // o que o motor está pensando
  maestro.registro.linhas()       // últimas decisões
  maestro.ajudante.resumo()       // estado do ajudante
  ```
- **Página:** o gancho conversa com a ponte por eventos `__maestro:*` no `document`. Dá para espiar no console da página:
  ```js
  document.addEventListener('__maestro:estado', (e) => console.log(e.detail))
  document.dispatchEvent(new CustomEvent('__maestro:ola'))
  ```
- **Ajudante do Windows:** `powershell -File ajudante\windows\maestro-ajudante.ps1 -Verificar`; registro em `%LOCALAPPDATA%\Maestro\ajudante.log`.
- **Ajudante do Mac:** `osascript -l JavaScript ajudante/mac/maestro-ajudante.js --verificar`; registro em `~/Library/Application Support/Maestro/ajudante.log`.

## Convenções

- Código e comentários em português; nomes de APIs do navegador ficam como são.
- O motor não pode depender de `chrome.*`: ele recebe ações injetadas e um relógio. Toda regra nova de comportamento ganha um teste em `tests/unit/motor.test.js`.
- Arquivos `.ps1` são salvos em **UTF-8 com BOM** e CRLF (o PowerShell 5 lê acentos errado sem BOM). O `.gitattributes` cuida dos finais de linha; o `npm run lint` confere o BOM.
- Os arquivos do Mac precisam do bit de execução no Git (`git update-index --chmod=+x`).
- Textos visíveis vão em `_locales/pt_BR` **e** `_locales/en`.

## Gerar o pacote e publicar uma versão

```bash
npm run lint && npm test
npm run build                      # gera dist/Maestro.zip
```

1. Atualize a versão em `extensao/manifest.json`, `package.json`, `ajudante/windows/maestro-ajudante.ps1` e `ajudante/mac/maestro-ajudante.js` (o `npm run lint` avisa se esquecer algum).
2. Anote as mudanças no [`CHANGELOG.md`](../CHANGELOG.md).
3. Crie a tag e a release com o zip:
   ```bash
   git tag v1.0.1 && git push --tags
   gh release create v1.0.1 dist/Maestro.zip --title "Maestro v1.0.1" --notes-file notas.md
   ```

O link de download da documentação (`releases/latest/download/Maestro.zip`) aponta sempre para a release mais nova, então o nome do arquivo precisa continuar `Maestro.zip`.

## Outras ferramentas

- `node scripts/gerar-icones.mjs` — refaz os PNGs a partir de `extensao/icones/icone.svg`.
- `node scripts/capturas.mjs` — refaz as capturas de tela da documentação (`docs/img/tela-*.png`).
