from __future__ import annotations
import argparse, asyncio, base64, ctypes, json, os, subprocess, sys, time, urllib.request, urllib.error
from pathlib import Path

import av
import mss
import numpy as np
import soundcard as sc
from PIL import Image
from aiortc import RTCPeerConnection, RTCSessionDescription, RTCConfiguration, RTCIceServer, VideoStreamTrack, AudioStreamTrack
from aiortc.sdp import candidate_from_sdp

ROOT = Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData")) / "SkyHub" / "HostAgent"
CONFIG = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "SkyHub" / "HostAgent" / "stream-agent.json"
GAMES = ROOT / "games.json"
VK = {"SPACE":0x20,"ENTER":0x0D,"ESC":0x1B,"TAB":0x09,"SHIFT":0x10,"CTRL":0x11,"ALT":0x12,
      "UP":0x26,"DOWN":0x28,"LEFT":0x25,"RIGHT":0x27,"BACKSPACE":0x08}
for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ": VK[c] = ord(c)
for c in "0123456789": VK[c] = ord(c)
for i in range(1,13): VK[f"F{i}"] = 0x70+i-1
KEYEVENTF_KEYUP=0x0002
MOUSEEVENTF_LEFTDOWN=0x0002; MOUSEEVENTF_LEFTUP=0x0004
MOUSEEVENTF_RIGHTDOWN=0x0008; MOUSEEVENTF_RIGHTUP=0x0010
MOUSEEVENTF_MIDDLEDOWN=0x0020; MOUSEEVENTF_MIDDLEUP=0x0040

def load_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def request(url, token, method="GET", payload=None, command_id=None):
    data = None if payload is None else json.dumps(payload).encode()
    headers={"Authorization":"Bearer "+token,"Accept":"application/json"}
    if data is not None: headers["Content-Type"]="application/json"
    if command_id: headers["X-Command-Id"]=command_id
    req=urllib.request.Request(url,data=data,headers=headers,method=method)
    with urllib.request.urlopen(req,timeout=20) as res:
        raw=res.read()
        return json.loads(raw) if raw else {}

class ScreenTrack(VideoStreamTrack):
    def __init__(self):
        super().__init__()
        self.capture=mss.mss()
        self.monitor=self.capture.monitors[1]
        self.width=int(self.monitor["width"]); self.height=int(self.monitor["height"])
    async def recv(self):
        pts, time_base = await self.next_timestamp()
        shot=self.capture.grab(self.monitor)
        frame=Image.frombytes("RGB",shot.size,shot.rgb).resize((1280,720),Image.Resampling.BILINEAR)
        video=av.VideoFrame.from_ndarray(np.asarray(frame),format="rgb24")
        video.pts=pts; video.time_base=time_base
        return video
    def stop(self):
        try: self.capture.close()
        except Exception: pass
        super().stop()

class DesktopAudioTrack(AudioStreamTrack):
    def __init__(self):
        super().__init__()
        self.recorder=None
        self.open_error=None
        try:
            speaker=sc.default_speaker()
            microphone=sc.get_microphone(id=speaker.name,include_loopback=True)
            self.recorder=microphone.recorder(samplerate=48000,channels=2,blocksize=960)
            self.recorder.__enter__()
        except Exception as exc:
            self.open_error=str(exc)
    async def recv(self):
        pts,time_base=await self.next_timestamp()
        if self.recorder:
            try: data=self.recorder.record(numframes=960)
            except Exception: data=np.zeros((960,2),dtype=np.float32)
        else: data=np.zeros((960,2),dtype=np.float32)
        pcm=np.clip(data,-1,1)
        pcm=(pcm*32767).astype(np.int16).T.copy()
        frame=av.AudioFrame.from_ndarray(pcm,format="s16p",layout="stereo")
        frame.sample_rate=48000; frame.pts=pts; frame.time_base=time_base
        return frame
    def stop(self):
        try:
            if self.recorder: self.recorder.__exit__(None,None,None)
        except Exception: pass
        super().stop()

def apply_input(channel, payload, screen):
    kind=payload.get("type")
    user32=ctypes.windll.user32
    if kind in ("keydown","keyup"):
        key=str(payload.get("key","")).upper()
        code=VK.get(key)
        if code is None: return
        user32.keybd_event(code,0,0 if kind=="keydown" else KEYEVENTF_KEYUP,0)
    elif kind=="pointer":
        x=max(0.0,min(1.0,float(payload.get("x",0))))
        y=max(0.0,min(1.0,float(payload.get("y",0))))
        user32.SetCursorPos(int(x*(screen.width-1)),int(y*(screen.height-1)))
    elif kind=="click":
        button=str(payload.get("button","left"))
        flags={"left":(MOUSEEVENTF_LEFTDOWN,MOUSEEVENTF_LEFTUP),
               "right":(MOUSEEVENTF_RIGHTDOWN,MOUSEEVENTF_RIGHTUP),
               "middle":(MOUSEEVENTF_MIDDLEDOWN,MOUSEEVENTF_MIDDLEUP)}.get(button)
        if flags:
            user32.mouse_event(flags[0],0,0,0,0); user32.mouse_event(flags[1],0,0,0,0)

async def wait_ice_complete(pc):
    deadline=time.monotonic()+20
    while pc.iceGatheringState!="complete" and time.monotonic()<deadline:
        await asyncio.sleep(.1)
    if pc.iceGatheringState!="complete":
        sdp=pc.localDescription.sdp if pc.localDescription else ""
        if "a=candidate:" not in sdp: raise TimeoutError("ICE gathering timed out without usable candidates")

async def receive_trickled_candidates(config, session_id, pc, known_candidates):
    """Recebe atualizações do SDP do jogador e aplica candidatos ICE incrementais."""
    base=config["cloud_url"].rstrip("/")+"/api/host-agent/stream?session_id="+session_id
    while pc.connectionState not in ("connected","failed","closed"):
        try:
            result=request(base,config["host_token"])
            offer=result.get("offer") or {}
            sdp=offer.get("sdp") if isinstance(offer,dict) else None
            if isinstance(sdp,str):
                media_index=-1
                current_mid=None
                for line in sdp.splitlines():
                    if line.startswith("m="):
                        media_index+=1
                        current_mid=None
                    elif line.startswith("a=mid:"):
                        current_mid=line[6:].strip()
                    elif line.startswith("a=candidate:") and line not in known_candidates:
                        candidate=candidate_from_sdp(line[2:])
                        candidate.sdpMid=current_mid
                        candidate.sdpMLineIndex=max(media_index,0)
                        await pc.addIceCandidate(candidate)
                        known_candidates.add(line)
                    elif line=="a=end-of-candidates":
                        # Não encerra a sessão; candidatos podem ter sido publicados em snapshots anteriores.
                        continue
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            print("Aviso ao receber candidato ICE: "+str(exc)[:180],flush=True)
        await asyncio.sleep(.5)

async def stream_session(config, session_id, game_id, processes):
    profiles=load_json(GAMES).get("games",{})
    profile=profiles.get(game_id)
    if not isinstance(profile,dict) or profile.get("enabled") is not True:
        raise RuntimeError("Jogo não está habilitado na lista local.")
    root=Path(config.get("games_root",r"C:\SkyHub\Games")).resolve()
    exe=Path(str(profile.get("executable",""))).resolve()
    work=Path(str(profile.get("working_directory") or exe.parent)).resolve()
    rom_text=profile.get("rom_path")
    rom=Path(str(rom_text)).resolve() if rom_text else None
    is_project64_rom=bool(rom and exe.name.casefold()=="project64.exe")
    exe_inside_root=root in exe.parents or exe==root
    if not exe.is_file() or not work.is_dir() or (not exe_inside_root and not is_project64_rom) or (root not in work.parents and work!=root):
        raise RuntimeError("Caminhos do jogo inválidos. O Project64 pode estar instalado fora de games_root somente para abrir uma ROM N64 dentro da pasta permitida.")
    args=profile.get("args",[])
    if not isinstance(args,list) or not all(isinstance(x,str) for x in args):
        raise RuntimeError("Argumentos locais inválidos.")
    launch_args=list(args)
    if rom:
        if rom.suffix.lower() not in (".z64",".n64",".v64") or not rom.is_file() or (root not in rom.parents and rom!=root):
            raise RuntimeError("ROM N64 ausente, inválida ou fora de games_root.")
        launch_args.append(str(rom))
    screen=ScreenTrack(); audio=DesktopAudioTrack()
    try:
        process=subprocess.Popen([str(exe),*launch_args],cwd=str(work),shell=False)
    except Exception:
        screen.stop(); audio.stop()
        raise
    processes[session_id]=process
    pc=None
    completed=False
    try:
        deadline=time.monotonic()+180
        offer=None
        while time.monotonic()<deadline:
            result=request(config["cloud_url"].rstrip("/")+"/api/host-agent/stream?session_id="+session_id,config["host_token"])
            if result.get("offer"):
                offer=result["offer"]
                # aiortc não oferece RTCPeerConnection.setConfiguration().
                # A conexão mantém os servidores ICE definidos no construtor.
                servers=result.get("ice_servers") or []
                if servers:
                    print("Configuração ICE recebida; usando servidores suportados na criação do peer.",flush=True)
                break
            await asyncio.sleep(1)
        if not offer: raise TimeoutError("O jogador não iniciou o player WebRTC.")
        offer_sdp=offer["sdp"]
        ice_servers=[RTCIceServer(urls=["stun:stun.l.google.com:19302","stun:stun1.l.google.com:19302"])]
        marker=next((line.split(":",1)[1].strip() for line in offer_sdp.splitlines() if line.startswith("a=x-skyhub-ice:")),None)
        if marker:
            try:
                raw=base64.urlsafe_b64decode(marker+"="*((4-len(marker)%4)%4))
                supplied=json.loads(raw.decode("utf-8"))
                parsed=[]
                for server in supplied:
                    if not isinstance(server,dict): continue
                    urls=server.get("urls",[])
                    if isinstance(urls,str): urls=[urls]
                    if not isinstance(urls,list): continue
                    stun=[u for u in urls if isinstance(u,str) and u.startswith("stun:")]
                    turn=[u for u in urls if isinstance(u,str) and u.startswith("turn:") and "transport=udp" in u]
                    if stun: parsed.append(RTCIceServer(urls=stun))
                    if turn and server.get("username") and server.get("credential"):
                        parsed.append(RTCIceServer(urls=turn,username=server["username"],credential=server["credential"]))
                if parsed: ice_servers=parsed
            except Exception as exc:
                raise RuntimeError("Credenciais ICE recebidas do player são inválidas: "+str(exc)[:160])
        clean_sdp="\r\n".join(line for line in offer_sdp.splitlines() if not line.startswith("a=x-skyhub-ice:"))
        pc=RTCPeerConnection(RTCConfiguration(iceServers=ice_servers))
        pc.addTrack(screen); pc.addTrack(audio)
        @pc.on("datachannel")
        def on_datachannel(channel):
            @channel.on("message")
            def on_message(message):
                if not isinstance(message,str) or len(message)>2048: return
                try:
                    payload=json.loads(message)
                    if isinstance(payload,dict): apply_input(channel,payload,screen)
                except Exception: pass
        await pc.setRemoteDescription(RTCSessionDescription(sdp=clean_sdp,type="offer"))
        known_candidates={line for line in clean_sdp.splitlines() if line.startswith("a=candidate:")}
        candidate_task=asyncio.create_task(receive_trickled_candidates(config,session_id,pc,known_candidates))
        answer=await pc.createAnswer()
        await pc.setLocalDescription(answer)
        await wait_ice_complete(pc)
        request(config["cloud_url"].rstrip("/")+"/api/host-agent/stream?session_id="+session_id,config["host_token"],"POST",{"type":"answer","sdp":pc.localDescription.sdp})
        print(f"Streaming ativo: sessão {session_id} / jogo {game_id}",flush=True)
        disconnected_at=None
        connection_deadline=time.monotonic()+45
        while pc.connectionState not in ("failed","closed") and process.poll() is None:
            if pc.connectionState=="connected":
                connection_deadline=None
                disconnected_at=None
            elif pc.connectionState=="disconnected":
                disconnected_at=disconnected_at or time.monotonic()
                if time.monotonic()-disconnected_at>15: raise ConnectionError("Conexão WebRTC perdida.")
            elif connection_deadline and time.monotonic()>connection_deadline:
                raise TimeoutError("A conexão ICE não foi estabelecida em 45 segundos.")
            await asyncio.sleep(1)
        if pc.connectionState=="failed": raise ConnectionError("Conexão WebRTC falhou.")
        completed=True
    finally:
        if "candidate_task" in locals():
            candidate_task.cancel()
            try: await candidate_task
            except BaseException: pass
        if pc is not None:
            await pc.close()
        screen.stop(); audio.stop()
        task=asyncio.current_task()
        cancelled=bool(task and task.cancelling())
        if process.poll() is None and cancelled:
            subprocess.run(["taskkill.exe","/PID",str(process.pid),"/T","/F"],capture_output=True,timeout=15)
            processes.pop(session_id,None)
        elif process.poll() is None:
            print(f"Jogo mantido aberto após falha de conexão; sessão {session_id}. Use Encerrar sessão para fechar.",flush=True)
        else:
            processes.pop(session_id,None)
        if completed:
            try: request(config["cloud_url"].rstrip("/")+"/api/host-agent/stream?session_id="+session_id,config["host_token"],"DELETE")
            except Exception: pass

async def report_failure(config, session_id, message):
    try:
        request(config["cloud_url"].rstrip("/")+"/api/host-agent/stream?session_id="+session_id,config["host_token"],"POST",{"type":"failed","error":str(message)[:400]})
    except Exception as exc:
        print("Falha ao reportar erro da sessão: "+str(exc)[:200],flush=True)

async def main_loop():
    config=load_json(CONFIG)
    for key in ("cloud_url","host_id","host_token"):
        if not config.get(key): raise RuntimeError("Configuração ausente: "+key)
    base=config["cloud_url"].rstrip("/")+"/api/host-agent"
    running={}
    processes={}
    while True:
        try:
            request(base,config["host_token"],"POST",{"action":"heartbeat"})
            result=request(base,config["host_token"])
            for command in result.get("commands",[]):
                command_id=command.get("id")
                cmd=command.get("command")
                payload=command.get("payload") or {}
                status="failed"; message="unsupported_command"
                if cmd=="start_stream":
                    sid=str(payload.get("session_id","")); gid=str(payload.get("game_id",""))
                    if sid and gid and sid not in running:
                        for old_sid,old_process in list(processes.items()):
                            if old_process.poll() is None:
                                subprocess.run(["taskkill.exe","/PID",str(old_process.pid),"/T","/F"],capture_output=True,timeout=15)
                            processes.pop(old_sid,None)
                        task=asyncio.create_task(stream_session(config,sid,gid,processes))
                        running[sid]=task
                        def completed(done, session=sid):
                            running.pop(session,None)
                            if not done.cancelled():
                                error=done.exception()
                                if error: asyncio.create_task(report_failure(config,session,error))
                        task.add_done_callback(completed)
                        await asyncio.sleep(.5)
                        status="completed"; message="stream_agent_started"
                elif cmd=="stop_session":
                    sid=str(payload.get("session_id",""))
                    task=running.get(sid)
                    if task:
                        task.cancel()
                        try: await task
                        except BaseException: pass
                        running.pop(sid,None)
                    process=processes.pop(sid,None)
                    if process and process.poll() is None:
                        subprocess.run(["taskkill.exe","/PID",str(process.pid),"/T","/F"],capture_output=True,timeout=15)
                    status="completed"; message="session_stopped"
                elif cmd=="ping":
                    status="completed"; message="pong"
                if command_id:
                    request(base,config["host_token"],"POST",{"action":"ack","status":status,"result":message},command_id)
            await asyncio.sleep(max(3,min(15,int(result.get("poll_after_seconds",5)))))
        except asyncio.CancelledError: raise
        except Exception as exc:
            print("Conexão Sky Hub indisponível: "+str(exc)[:300],flush=True)
            await asyncio.sleep(10)

def main():
    if not CONFIG.exists():
        print(f"Configure primeiro: {CONFIG}",file=sys.stderr); return 2
    asyncio.run(main_loop())

if __name__=="__main__": main()
