#!/usr/bin/env python3
"""Outbound-only Sky Hub host communication daemon."""
from __future__ import annotations
import hashlib, json, os, re, ssl, subprocess, sys, time, urllib.error, urllib.request
from pathlib import Path

CONFIG=Path(os.environ.get("SKYHUB_AGENT_CONFIG",str(Path.home()/".config"/"skyhub"/"agent.json")))
def load():
    c=json.loads(CONFIG.read_text())
    for k in ("cloud_url","host_token","host_id"):
        if not c.get(k): raise RuntimeError(f"Configuração ausente: {k}")
    return c
def request(url, token, method="GET", payload=None, command_id=None):
    data=None if payload is None else json.dumps(payload).encode()
    headers={"Authorization":"Bearer "+token,"Accept":"application/json"}
    if data is not None: headers["Content-Type"]="application/json"
    if command_id: headers["X-Command-Id"]=command_id
    req=urllib.request.Request(url,data=data,headers=headers,method=method)
    ctx=ssl.create_default_context()
    with urllib.request.urlopen(req,timeout=15,context=ctx) as r: return json.loads(r.read())
def main():
    c=load(); base=c["cloud_url"].rstrip("/")+"/api/host-agent"; token=c["host_token"]
    while True:
        try:
            request(base,token,"POST",{"action":"heartbeat"})
            result=request(base,token)
            for cmd in result.get("commands",[]):
                # Only explicitly supported, non-shell command types are accepted.
                status="failed"; message="unsupported_command"
                if cmd.get("command")=="ping":
                    status="completed"; message="pong"
                elif cmd.get("command")=="stop_session":
                    session_id=(cmd.get("payload") or {}).get("session_id","")
                    if re.fullmatch(r"[0-9a-fA-F-]{36}",session_id):
                        agent=Path(__file__).with_name("skyhub-agent.py")
                        try:
                            stopped=subprocess.run([sys.executable,str(agent),"stop-session",session_id],capture_output=True,text=True,timeout=15,check=False)
                            status="completed" if stopped.returncode==0 else "failed"
                            message=(stopped.stdout or stopped.stderr or "stop_session finished").strip()[:500]
                        except (OSError,subprocess.TimeoutExpired) as exc:
                            status="failed"; message=str(exc)[:500]
                    else:
                        status="failed"; message="invalid_session_id"
                request(base,token,"POST",{"action":"ack","status":status,"result":message},cmd.get("id"))
            time.sleep(max(3,min(30,int(result.get("poll_after_seconds",5)))))
        except (OSError,ValueError,KeyError,urllib.error.URLError,RuntimeError) as exc:
            print(f"Sky Hub communication temporarily unavailable: {exc}",flush=True)
            time.sleep(10)
if __name__=="__main__": main()
