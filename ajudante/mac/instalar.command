#!/bin/bash
# Instala o ajudante do Maestro no macOS (só para o seu usuário, sem senha de administrador).
#
# Jeito mais fácil: abra o Terminal, digite "bash " (com espaço), arraste este arquivo
# para a janela e aperte Enter.
#
# O que ele faz:
#  1. copia o ajudante para ~/Library/Application Support/Maestro/ajudante
#  2. cria o "manifesto" que diz ao navegador onde o ajudante está e qual extensão pode usá-lo
#  3. coloca o manifesto nas pastas do Chrome, Edge, Brave, Vivaldi, Chromium e Arc
#  4. testa se tudo funciona

set -euo pipefail

NOME_HOST="com.maestro.ajudante"
ID_EXTENSAO="dkmoimkkieiklgncfmbiofbkekanbmjm"
ORIGEM="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUPORTE="$HOME/Library/Application Support"
DESTINO="${MAESTRO_DESTINO:-$SUPORTE/Maestro/ajudante}"
AJUDANTE="$DESTINO/maestro-ajudante.js"

roxo=$'\033[35m'; verde=$'\033[32m'; ciano=$'\033[36m'; amarelo=$'\033[33m'; vermelho=$'\033[31m'; cinza=$'\033[90m'; fim=$'\033[0m'

passo() { echo "  ${ciano}→${fim} $1"; }
ok() { echo "  ${verde}✔${fim} $1"; }

falhou() {
  echo
  echo "  ${vermelho}✖ Não deu certo:${fim} $1"
  echo "  ${cinza}Dicas: https://github.com/Fabio-araujo-silva/maestro/blob/main/docs/problemas.md${fim}"
  echo
  exit 1
}
trap 'falhou "erro inesperado na linha $LINENO"' ERR

echo
echo "  ${roxo}♪ Maestro — instalando o ajudante do Spotify${fim}"
echo "  ${cinza}─────────────────────────────────────────────${fim}"

[ "$(uname)" = "Darwin" ] || [ -n "${MAESTRO_TESTE:-}" ] || falhou "este instalador é para macOS. No Windows use ajudante/windows/instalar.cmd."
[ -f "$ORIGEM/maestro-ajudante.js" ] || falhou "maestro-ajudante.js não está ao lado do instalador. Extraia o .zip inteiro antes."

# 1. Copiar
passo "Copiando arquivos…"
mkdir -p "$DESTINO"
cp "$ORIGEM/maestro-ajudante.js" "$AJUDANTE"
chmod 755 "$AJUDANTE"
# Arquivos baixados da internet ganham uma "quarentena"; o ajudante é nosso, então liberamos.
xattr -d com.apple.quarantine "$AJUDANTE" 2>/dev/null || true
ok "Arquivos em $DESTINO"

# 2 e 3. Manifesto em cada navegador
passo "Avisando os navegadores…"
manifesto() {
  cat <<JSON
{
  "name": "$NOME_HOST",
  "description": "Maestro — ajudante que pausa e toca apps de música do computador",
  "path": "$AJUDANTE",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$ID_EXTENSAO/"]
}
JSON
}

configurados=()
instalar_em() { # $1 = nome do navegador, $2 = pasta de dados dele, $3 = sempre (1) ou só se existir (0)
  local dados="$SUPORTE/$2"
  if [ "$3" = "1" ] || [ -d "$dados" ]; then
    mkdir -p "$dados/NativeMessagingHosts"
    manifesto > "$dados/NativeMessagingHosts/$NOME_HOST.json"
    configurados+=("$1")
  fi
}
if [ -n "${MAESTRO_PASTAS_EXTRAS:-}" ]; then
  # Usado nos testes automatizados (pastas separadas por |).
  IFS='|' read -r -a extras <<< "$MAESTRO_PASTAS_EXTRAS"
  for p in "${extras[@]}"; do mkdir -p "$p"; manifesto > "$p/$NOME_HOST.json"; configurados+=("$p"); done
else
  instalar_em "Chrome" "Google/Chrome" 1
  instalar_em "Chrome Beta" "Google/Chrome Beta" 0
  instalar_em "Chromium" "Chromium" 0
  instalar_em "Edge" "Microsoft Edge" 0
  instalar_em "Brave" "BraveSoftware/Brave-Browser" 0
  instalar_em "Vivaldi" "Vivaldi" 0
  instalar_em "Arc" "Arc/User Data" 0
fi
ok "Configurado: ${configurados[*]}"

# 4. Teste
if [ -z "${MAESTRO_SEM_TESTE:-}" ]; then
  passo "Testando…"
  if saida="$(/usr/bin/osascript -l JavaScript "$AJUDANTE" --verificar 2>&1)" && [[ "$saida" == *'"ok":true'* ]]; then
    ok "Ajudante respondendo"
    if [[ "$saida" == *'"id":"spotify"'* ]]; then ok "Spotify encontrado"; else echo "    ${cinza}(Abra o Spotify quando quiser usar: o Maestro encontra sozinho.)${fim}"; fi
  else
    falhou "o teste do ajudante falhou: $saida"
  fi
fi

echo
echo "  ${verde}Pronto!${fim} Volte ao Chrome, abra o Maestro e escolha “Spotify”."
echo "  ${amarelo}Na primeira pausa, o Mac vai perguntar se o Chrome pode controlar o Spotify: clique em OK.${fim}"
echo
