#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
APP_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/skyhub-manager"
BIN_HOME="$HOME/.local/bin"
DESKTOP_HOME="$HOME/.local/share/applications"
mkdir -p "$APP_HOME/app" "$APP_HOME/agent" "$BIN_HOME" "$DESKTOP_HOME" "$HOME/.config/systemd/user" "$HOME/.config/skyhub" "$HOME/.local/share/skyhub-agent"
command -v python3 >/dev/null || { echo "Python 3 não encontrado. Instale com: sudo pacman -S python"; exit 1; }
python3 -m venv "$APP_HOME/venv"
"$APP_HOME/venv/bin/python" -m pip install --upgrade pip
"$APP_HOME/venv/bin/pip" install -r "$ROOT/requirements.txt"
install -m 0644 "$ROOT/skyhub_manager.py" "$APP_HOME/app/skyhub_manager.py"
install -m 0755 "$ROOT/../host-agent/skyhub-communication.py" "$APP_HOME/agent/skyhub-communication.py"
install -m 0755 "$ROOT/../host-agent/skyhub-agent.py" "$APP_HOME/agent/skyhub-agent.py"
install -m 0644 "$ROOT/../host-agent/skyhub-communication.service" "$HOME/.config/systemd/user/skyhub-communication.service"
systemctl --user daemon-reload
cat > "$BIN_HOME/skyhub-host-manager" <<EOF
#!/usr/bin/env bash
exec "$APP_HOME/venv/bin/python" "$APP_HOME/app/skyhub_manager.py" "\$@"
EOF
chmod 0755 "$BIN_HOME/skyhub-host-manager"
cat > "$DESKTOP_HOME/skyhub-host-manager.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Sky Hub Host Manager
Comment=Gerenciamento do host Sky Hub Games Cloud
Exec=$BIN_HOME/skyhub-host-manager
Terminal=false
Categories=System;Settings;
StartupNotify=true
EOF
chmod 0644 "$DESKTOP_HOME/skyhub-host-manager.desktop"
echo
echo "Instalação concluída."
echo "Abra 'Sky Hub Host Manager' no menu de aplicativos ou execute: $BIN_HOME/skyhub-host-manager"
if [[ ":$PATH:" != *":$BIN_HOME:"* ]]; then echo "Se quiser usar o comando no terminal, adicione $BIN_HOME ao PATH."; fi
