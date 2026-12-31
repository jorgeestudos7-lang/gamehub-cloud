#!/usr/bin/env python3
"""Sky Hub Games Cloud host agent — local, allowlisted game runner.

This first iteration intentionally exposes no network listener and accepts no
player-supplied command, executable, path, or environment variable.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

CONFIG = Path(os.environ.get("SKYHUB_AGENT_CONFIG", "/etc/skyhub/agent.json"))
DEFAULT_REGISTRY = Path("/etc/skyhub/games.json")
STATE_DIR = Path(os.environ.get("XDG_DATA_HOME", str(Path.home()/".local"/"share")))/"skyhub-agent"
SESSIONS_FILE = STATE_DIR/"sessions.json"


def load_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise SystemExit(f"Arquivo não encontrado: {path}")
    except (OSError, json.JSONDecodeError) as exc:
        raise SystemExit(f"Não foi possível ler {path}: {exc}")
    if not isinstance(value, dict):
        raise SystemExit(f"Formato inválido em {path}: esperado objeto JSON")
    return value


def paths() -> tuple[Path, Path]:
    config = load_json(CONFIG)
    root = Path(config.get("games_root", "/srv/skyhub/games")).resolve()
    registry = Path(config.get("registry", str(DEFAULT_REGISTRY))).resolve()
    return root, registry


def load_profiles() -> tuple[Path, dict[str, Any]]:
    root, registry = paths()
    data = load_json(registry)
    profiles = data.get("games", {})
    if not isinstance(profiles, dict):
        raise SystemExit("games.json: 'games' deve ser um objeto")
    return root, profiles


def validate_profile(game_id: str, profile: Any, root: Path) -> list[str]:
    errors: list[str] = []
    if not isinstance(profile, dict):
        return ["perfil deve ser um objeto"]
    if profile.get("enabled") is not True:
        errors.append("perfil não está habilitado")
    executable = profile.get("executable")
    if not isinstance(executable, str) or not executable.startswith("/"):
        errors.append("executable deve ser um caminho absoluto")
    else:
        binary = Path(executable).resolve()
        if not binary.is_relative_to(root):
            errors.append("executável fora de games_root")
        elif not binary.is_file() or not os.access(binary, os.X_OK):
            errors.append("executável não existe ou não tem permissão de execução")
    args = profile.get("args", [])
    if not isinstance(args, list) or not all(isinstance(x, str) for x in args):
        errors.append("args deve ser uma lista de strings")
    workdir = profile.get("working_directory", str(root))
    if not isinstance(workdir, str):
        errors.append("working_directory deve ser texto")
    else:
        directory = Path(workdir).resolve()
        if not directory.is_relative_to(root) or not directory.is_dir():
            errors.append("diretório de trabalho inválido ou fora de games_root")
    if not isinstance(game_id, str) or not game_id or len(game_id) > 80:
        errors.append("identificador inválido")
    return errors


def list_games() -> int:
    root, profiles = load_profiles()
    if not profiles:
        print("Nenhum perfil de jogo cadastrado.")
        return 0
    for game_id, profile in profiles.items():
        errors = validate_profile(game_id, profile, root)
        state = "PRONTO" if not errors else "BLOQUEADO"
        print(f"{game_id}: {state}")
        for error in errors:
            print(f"  - {error}")
    return 0


def process_start_ticks(pid: int) -> str | None:
    try:
        raw = Path(f"/proc/{pid}/stat").read_text(encoding="utf-8")
        fields = raw.rsplit(")", 1)[1].split()
        return fields[19]
    except (OSError, IndexError):
        return None


def load_sessions() -> dict[str, Any]:
    try:
        value = json.loads(SESSIONS_FILE.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def save_sessions(value: dict[str, Any]) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    temporary = SESSIONS_FILE.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, indent=2), encoding="utf-8")
    os.chmod(temporary, 0o600)
    temporary.replace(SESSIONS_FILE)


def launch(game_id: str, session_id: str | None = None) -> int:
    root, profiles = load_profiles()
    profile = profiles.get(game_id)
    if profile is None:
        raise SystemExit("Jogo não autorizado: ID ausente na lista permitida.")
    errors = validate_profile(game_id, profile, root)
    if errors:
        raise SystemExit("Inicialização bloqueada:\n- " + "\n- ".join(errors))

    executable = str(Path(profile["executable"]).resolve())
    args = profile.get("args", [])
    cwd = str(Path(profile.get("working_directory", str(root))).resolve())
    # No shell, no player-controlled input, and a deliberately small environment.
    env = {"HOME": os.environ.get("HOME", "/var/lib/skyhub"),
           "PATH": "/usr/bin:/bin", "LANG": "C.UTF-8"}
    if session_id and not re.fullmatch(r"[0-9a-fA-F-]{36}", session_id):
        raise SystemExit("ID de sessão inválido.")
    process = subprocess.Popen([executable, *args], cwd=cwd, env=env,
                               stdin=subprocess.DEVNULL, close_fds=True,
                               start_new_session=True)
    if session_id:
        sessions = load_sessions()
        sessions[session_id] = {"game_id": game_id, "pid": process.pid,
                                "pgid": os.getpgid(process.pid),
                                "start_ticks": process_start_ticks(process.pid)}
        save_sessions(sessions)
    print(json.dumps({"game_id": game_id, "session_id": session_id, "pid": process.pid, "status": "started"}))
    return 0


def stop_session(session_id: str) -> int:
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", session_id):
        raise SystemExit("ID de sessão inválido.")
    sessions = load_sessions()
    record = sessions.get(session_id)
    if not isinstance(record, dict):
        raise SystemExit("Sessão não encontrada no registro local deste host.")
    pid, pgid = record.get("pid"), record.get("pgid")
    start_ticks = record.get("start_ticks")
    if not isinstance(pid, int) or not isinstance(pgid, int) or not start_ticks:
        raise SystemExit("Registro local da sessão inválido.")
    if process_start_ticks(pid) != start_ticks:
        sessions.pop(session_id, None); save_sessions(sessions)
        raise SystemExit("Processo já encerrou ou PID foi reutilizado; registro removido.")
    try:
        os.killpg(pgid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline and process_start_ticks(pid) == start_ticks:
        time.sleep(0.2)
    if process_start_ticks(pid) == start_ticks:
        raise SystemExit("O processo não encerrou após SIGTERM; sessão mantida no registro.")
    sessions.pop(session_id, None); save_sessions(sessions)
    print(json.dumps({"session_id": session_id, "status": "terminated"}))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="skyhub-agent",
        description="Gerenciador local de jogos autorizados do Sky Hub.")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("list", help="listar e validar perfis locais")
    start = sub.add_parser("start", help="iniciar um perfil autorizado")
    start.add_argument("game_id")
    start.add_argument("--session-id")
    stop = sub.add_parser("stop-session", help="encerrar um processo registrado por ID de sessão")
    stop.add_argument("session_id")
    args = parser.parse_args()
    if args.command == "list": return list_games()
    if args.command == "stop-session": return stop_session(args.session_id)
    return launch(args.game_id, args.session_id)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
