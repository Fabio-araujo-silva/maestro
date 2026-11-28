#!/bin/bash
# Remove o ajudante do Maestro do macOS e devolve o volume do app se um fade foi interrompido.
# Uso: no Terminal, digite "bash " (com espaço), arraste este arquivo e aperte Enter.

set -uo pipefail

NOME_HOST="com.maestro.ajudante"
SUPORTE="$HOME/Library/Application Support"
DADOS="$SUPORTE/Maestro"
DESTINO="${MAESTRO_DESTINO:-$DADOS/ajudante}"
AJUDANTE="$DESTINO/maestro-ajudante.js"

verde=$'\033[32m'; roxo=$'\033[35m'; cinza=$'\033[90m'; fim=$'\033[0m'

echo
echo "  ${roxo}♪ Maestro — removendo o ajudante${fim}"
echo "  ${cinza}───────────────────────────────${fim}"

# Abrir o ajudante uma vez devolve qualquer volume que tenha ficado abaixado.
if [ -f "$DADOS/volume-backup.json" ] && [ -f "$AJUDANTE" ]; then
  /usr/bin/osascript -l JavaScript "$AJUDANTE" --verificar >/dev/null 2>&1 || true
  echo "  ${verde}✔${fim} Volume do app devolvido"
fi

for pasta in "Google/Chrome" "Google/Chrome Beta" "Chromium" "Microsoft Edge" "BraveSoftware/Brave-Browser" "Vivaldi" "Arc/User Data"; do
  rm -f "$SUPORTE/$pasta/NativeMessagingHosts/$NOME_HOST.json"
done
if [ -n "${MAESTRO_PASTAS_EXTRAS:-}" ]; then
  IFS='|' read -r -a extras <<< "$MAESTRO_PASTAS_EXTRAS"
  for p in "${extras[@]}"; do rm -f "$p/$NOME_HOST.json"; done
fi
echo "  ${verde}✔${fim} Navegadores desconfigurados"

rm -rf "$DESTINO"
rm -f "$DADOS/volume-backup.json" "$DADOS/ajudante.log"
rmdir "$DADOS" 2>/dev/null || true
echo "  ${verde}✔${fim} Arquivos apagados"
echo
echo "  ${verde}Pronto. O ajudante foi removido.${fim}"
echo
