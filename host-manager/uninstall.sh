#!/usr/bin/env bash
set -euo pipefail
APP_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/skyhub-manager"
systemctl --user disable --now skyhub-communication.service >/dev/null 2>&1 || true
rm -f "$HOME/.config/systemd/user/skyhub-communication.service"
systemctl --user daemon-reload >/dev/null 2>&1 || true
rm -f "$HOME/.local/bin/skyhub-host-manager" "$HOME/.local/share/applications/skyhub-host-manager.desktop"
if [[ "${1:-}" == "--purge-data" ]]; then
  rm -rf "$APP_HOME" "$HOME/.config/skyhub" "$HOME/.local/share/skyhub-agent"
  echo "Aplicativo, pareamento e dados locais removidos."
else
  rm -rf "$APP_HOME/app" "$APP_HOME/agent" "$APP_HOME/venv"
  echo "Aplicativo removido. Banco SQLite, configurações e token de pareamento foram preservados."
  echo "Para apagar também os dados e o token, execute: bash uninstall.sh --purge-data"
fi
