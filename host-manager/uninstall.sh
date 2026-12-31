#!/usr/bin/env bash
set -euo pipefail
APP_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/skyhub-manager"
rm -f "$HOME/.local/bin/skyhub-host-manager" "$HOME/.local/share/applications/skyhub-host-manager.desktop"
if [[ "${1:-}" == "--purge-data" ]]; then
  rm -rf "$APP_HOME"
  echo "Aplicativo e dados locais removidos."
else
  rm -rf "$APP_HOME/app" "$APP_HOME/venv"
  echo "Aplicativo removido. Configurações e banco SQLite foram preservados em $APP_HOME."
  echo "Para apagar também os dados, execute: bash uninstall.sh --purge-data"
fi
