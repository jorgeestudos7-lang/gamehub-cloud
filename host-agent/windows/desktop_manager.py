from __future__ import annotations
import json, os, subprocess, sys, threading, urllib.request, urllib.error, tkinter as tk
from pathlib import Path
from tkinter import ttk, messagebox, filedialog, simpledialog

APP = "Sky Hub Games Cloud"
ROOT = Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData")) / "SkyHub" / "HostAgent"
CONFIG_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "SkyHub" / "HostAgent"
CONFIG = CONFIG_DIR / "stream-agent.json"
GAMES = ROOT / "games.json"

def http(url, method="GET", payload=None, headers=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    with urllib.request.urlopen(req, timeout=20) as response:
        raw = response.read()
        return json.loads(raw) if raw else {}

class Manager(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Sky Hub • Gerenciador Windows")
        self.geometry("1120x820"); self.minsize(980, 700)
        self.configure(bg="#101827")
        self.access_token = ""; self.admin_email = ""; self.games = {}
        self.worker = None
        self.config_data = self.read_config()
        self.style = ttk.Style(self); self.style.theme_use("clam")
        self.style.configure("TNotebook", background="#101827", borderwidth=0)
        self.style.configure("TNotebook.Tab", padding=(20, 13), font=("Segoe UI", 10, "bold"))
        self.style.configure("TButton", padding=(12, 9), font=("Segoe UI", 9, "bold"))
        self.style.configure("TEntry", padding=7)
        self.style.configure("TLabel", background="#172235", foreground="#edf2fa", font=("Segoe UI", 10))
        self.style.configure("TFrame", background="#172235")
        self.style.configure("TLabel", background="#172235", foreground="#edf2fa", font=("Segoe UI", 10))
        self.style.configure("Title.TLabel", font=("Segoe UI", 19, "bold"))
        self.style.configure("TButton", padding=8)
        self.build()
        self.refresh_games(); self.refresh_status()

    def read_config(self):
        try: return json.loads(CONFIG.read_text(encoding="utf-8-sig"))
        except Exception: return {"cloud_url":"https://gamehub-cloud.vercel.app","games_root":r"C:\SkyHub\Games"}

    def save_config(self):
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        CONFIG.write_text(json.dumps(self.config_data, indent=2), encoding="utf-8")
        try:
            import ctypes
            user = os.environ.get("USERNAME", "")
            subprocess.run(["icacls", str(CONFIG), "/inheritance:r", "/grant:r", "SYSTEM:F", "BUILTIN\\Administrators:F", f"{user}:F"], capture_output=True)
        except Exception: pass

    def build(self):
        header=ttk.Frame(self,padding=18); header.pack(fill="x")
        ttk.Label(header,text="SKY HUB GAMES CLOUD",font=("Segoe UI",9,"bold")).pack(anchor="w")
        ttk.Label(header,text="Gerenciador do computador host",style="Title.TLabel").pack(anchor="w",pady=(4,0))
        ttk.Label(header,text="Conecte ao servidor, cadastre jogos e controle a transmissão WebRTC.").pack(anchor="w")
        self.status=ttk.Label(header,text="● Desconectado"); self.status.pack(anchor="e")
        self.tabs=ttk.Notebook(self); self.tabs.pack(fill="both",expand=True,padx=16,pady=12)
        self.home=ttk.Frame(self.tabs,padding=18); self.tabs.add(self.home,text="Visão geral")
        self.connection=ttk.Frame(self.tabs,padding=18); self.tabs.add(self.connection,text="Servidor e conta")
        self.catalog=ttk.Frame(self.tabs,padding=18); self.tabs.add(self.catalog,text="Biblioteca de jogos")
        self.stream=ttk.Frame(self.tabs,padding=18); self.tabs.add(self.stream,text="Streaming")
        self.build_home(); self.build_connection(); self.build_catalog(); self.build_stream()

    def build_home(self):
        ttk.Label(self.home,text="Estado do host",style="Title.TLabel").pack(anchor="w")
        self.home_info=ttk.Label(self.home,text="Configure o servidor e cadastre os jogos para começar.",wraplength=760)
        self.home_info.pack(anchor="w",pady=14)
        row=ttk.Frame(self.home); row.pack(fill="x",pady=10)
        ttk.Button(row,text="Abrir configuração",command=lambda:self.tabs.select(self.connection)).pack(side="left",padx=4)
        ttk.Button(row,text="Gerenciar jogos",command=lambda:self.tabs.select(self.catalog)).pack(side="left",padx=4)
        ttk.Button(row,text="Iniciar host",command=self.start_worker).pack(side="left",padx=4)
        ttk.Button(row,text="Parar host",command=self.stop_worker).pack(side="left",padx=4)
        ttk.Label(self.home,text="Como funciona: o jogo é iniciado como processo filho no desktop interativo do Windows. O host captura a tela/áudio e transmite ao navegador por WebRTC.",wraplength=780).pack(anchor="w",pady=18)

    def build_connection(self):
        ttk.Label(self.connection,text="Conexão com a plataforma",style="Title.TLabel").pack(anchor="w",pady=(0,12))
        self.url=tk.StringVar(value=self.config_data.get("cloud_url","https://gamehub-cloud.vercel.app"))
        self.hostid=tk.StringVar(value=self.config_data.get("host_id",""))
        self.token=tk.StringVar(value=self.config_data.get("host_token",""))
        self.rootdir=tk.StringVar(value=self.config_data.get("games_root",r"C:\SkyHub\Games"))
        for label,var,show in [("URL do servidor",self.url,""),("ID do computador host",self.hostid,""),("Token individual do host",self.token,"•"),("Pasta permitida para instalação dos jogos",self.rootdir,"")]:
            ttk.Label(self.connection,text=label).pack(anchor="w",pady=(8,2))
            ttk.Entry(self.connection,textvariable=var,show=show,width=90).pack(fill="x")
        ttk.Button(self.connection,text="Selecionar pasta raiz",command=self.choose_root).pack(anchor="w",pady=6)
        ttk.Button(self.connection,text="Salvar conexão do host",command=self.save_host).pack(anchor="w",pady=8)
        ttk.Separator(self.connection).pack(fill="x",pady=14)
        ttk.Label(self.connection,text="Acesso administrativo — código por e-mail",style="Title.TLabel").pack(anchor="w")
        ttk.Label(self.connection,text="Use o mesmo e-mail de administrador cadastrado no Sky Hub. O código de uso único será enviado pelo Supabase Auth; não há senha local.").pack(anchor="w",pady=6)
        self.email=tk.StringVar(); ttk.Label(self.connection,text="E-mail do administrador").pack(anchor="w",pady=(10,2)); ttk.Entry(self.connection,textvariable=self.email,width=55).pack(anchor="w",pady=5)
        self.otp=tk.StringVar(); ttk.Label(self.connection,text="Código de 6 dígitos recebido").pack(anchor="w",pady=(8,2)); ttk.Entry(self.connection,textvariable=self.otp,width=25).pack(anchor="w",pady=5)
        row=ttk.Frame(self.connection); row.pack(anchor="w")
        ttk.Button(row,text="Enviar código",command=self.send_otp).pack(side="left",padx=3)
        ttk.Button(row,text="Confirmar código",command=self.verify_otp).pack(side="left",padx=3)
        ttk.Button(row,text="Sair da conta",command=self.logout).pack(side="left",padx=3)
        self.auth_label=ttk.Label(self.connection,text="Administrador não autenticado"); self.auth_label.pack(anchor="w",pady=8)

    def build_catalog(self):
        ttk.Label(self.catalog,text="Biblioteca local de jogos",style="Title.TLabel").pack(anchor="w")
        ttk.Label(self.catalog,text="Cadastre o executável real (.exe), a pasta de trabalho e os argumentos opcionais. O ID deve corresponder ao slug do jogo no catálogo web.").pack(anchor="w",pady=6)
        self.game_list=tk.Listbox(self.catalog,height=12,background="#0e1725",foreground="#edf2fa",selectbackground="#2456a6",borderwidth=0)
        self.game_list.pack(fill="both",expand=True,pady=8)
        form=ttk.Frame(self.catalog); form.pack(fill="x")
        self.gid=tk.StringVar(); self.gtitle=tk.StringVar(); self.exe=tk.StringVar(); self.workdir=tk.StringVar(); self.args=tk.StringVar(); self.image=tk.StringVar()
        fields=[("ID / slug do catálogo",self.gid),("Nome para exibição",self.gtitle),("Arquivo de inicialização (.exe ou outro)",self.exe),("Pasta de trabalho do jogo",self.workdir),("Argumentos de inicialização",self.args),("Imagem de capa do jogo",self.image)]
        for label,var in fields:
            ttk.Label(form,text=label).pack(anchor="w",pady=(5,1)); ttk.Entry(form,textvariable=var).pack(fill="x")
        row=ttk.Frame(self.catalog); row.pack(anchor="w",pady=8)
        ttk.Button(row,text="Selecionar arquivo",command=self.choose_exe).pack(side="left",padx=3)
        ttk.Button(row,text="Selecionar pasta do jogo",command=self.choose_game_folder).pack(side="left",padx=3)
        ttk.Button(row,text="Selecionar capa / foto",command=self.choose_image).pack(side="left",padx=3)
        ttk.Button(row,text="Adicionar / atualizar jogo",command=self.add_game).pack(side="left",padx=3)
        ttk.Button(row,text="Remover jogo",command=self.remove_game).pack(side="left",padx=3)
        ttk.Button(row,text="Recarregar",command=self.refresh_games).pack(side="left",padx=3)
        self.game_list.bind("<<ListboxSelect>>",self.select_game)

    def build_stream(self):
        ttk.Label(self.stream,text="Controle de transmissão",style="Title.TLabel").pack(anchor="w")
        self.stream_info=ttk.Label(self.stream,text="Host parado",wraplength=780); self.stream_info.pack(anchor="w",pady=12)
        row=ttk.Frame(self.stream); row.pack(anchor="w",pady=8)
        ttk.Button(row,text="Iniciar serviço de streaming",command=self.start_worker).pack(side="left",padx=4)
        ttk.Button(row,text="Encerrar streaming",command=self.stop_worker).pack(side="left",padx=4)
        ttk.Button(row,text="Verificar estado",command=self.refresh_status).pack(side="left",padx=4)
        ttk.Label(self.stream,text="As sessões são solicitadas pelo painel web de operações. Quando uma sessão é atribuída, este aplicativo abre o executável configurado, estabelece WebRTC e envia vídeo/áudio ao player do navegador.",wraplength=780).pack(anchor="w",pady=18)

    def choose_root(self):
        p=filedialog.askdirectory()
        if p:self.rootdir.set(p)
    def choose_exe(self):
        p=filedialog.askopenfilename(filetypes=[("Arquivos de inicialização","*.exe;*.bat;*.cmd;*.lnk"),("Todos os arquivos","*.*")])
        if p:
            self.exe.set(p); self.workdir.set(str(Path(p).parent))
            if not self.gid.get(): self.gid.set(Path(p).parent.name.lower().replace(" ","-"))
            if not self.gtitle.get(): self.gtitle.set(Path(p).parent.name)
    def choose_game_folder(self):
        p=filedialog.askdirectory(initialdir=self.rootdir.get() or None)
        if p:
            self.workdir.set(p)
            if not self.exe.get(): self.exe.set(str(Path(p)))
            if not self.gid.get(): self.gid.set(Path(p).name.lower().replace(" ","-"))
            if not self.gtitle.get(): self.gtitle.set(Path(p).name)
    def choose_image(self):
        p=filedialog.askopenfilename(filetypes=[("Imagens","*.png;*.jpg;*.jpeg;*.webp"),("Todos os arquivos","*.*")])
        if p:self.image.set(p)
    def save_host(self):
        url=self.url.get().strip().rstrip("/")
        if not url.startswith("https://") or not self.hostid.get().strip() or len(self.token.get().strip())<40:
            messagebox.showerror(APP,"Informe URL HTTPS, ID e token válidos."); return
        root=Path(self.rootdir.get()).resolve()
        if not root.is_dir(): messagebox.showerror(APP,"A pasta raiz precisa existir."); return
        self.config_data.update(cloud_url=url,host_id=self.hostid.get().strip(),host_token=self.token.get().strip(),games_root=str(root))
        self.save_config(); messagebox.showinfo(APP,"Conexão do host salva com proteção de permissões do Windows."); self.refresh_status()
    def auth_headers(self):
        return {"apikey":self.config_data.get("supabase_anon_key",""),"Authorization":"Bearer "+self.access_token,"Content-Type":"application/json"}
    def load_public_auth_config(self):
        cloud=self.url.get().strip().rstrip("/")
        data=http(cloud+"/api/host-manager/config")
        self.config_data["supabase_url"]=data["supabase_url"]
        self.config_data["supabase_anon_key"]=data["supabase_anon_key"]
    def supabase_base(self): return self.config_data.get("supabase_url","").rstrip("/")
    def send_otp(self):
        email=self.email.get().strip().lower()
        if not email: messagebox.showerror(APP,"Informe seu e-mail."); return
        try:
            self.load_public_auth_config()
            http(self.supabase_base()+"/auth/v1/otp", "POST", {"email":email,"create_user":False},
                 {"apikey":self.config_data.get("supabase_anon_key",""),"Content-Type":"application/json"})
            self.admin_email=email; messagebox.showinfo(APP,"Se o e-mail estiver cadastrado, o código foi enviado. Confira a caixa de entrada e o spam.")
        except Exception as e: messagebox.showerror(APP,"Não foi possível enviar o código. Verifique URL e chave pública do Supabase.\\n"+str(e))
    def verify_otp(self):
        try:
            data=http(self.supabase_base()+"/auth/v1/verify", "POST", {"email":self.admin_email,"token":self.otp.get().strip(),"type":"email"},
                      {"apikey":self.config_data.get("supabase_anon_key",""),"Content-Type":"application/json"})
            user=data.get("user") or {}
            if (user.get("app_metadata") or {}).get("role")!="admin":
                try:http(self.supabase_base()+"/auth/v1/logout","POST",None,{"apikey":self.config_data.get("supabase_anon_key",""),"Authorization":"Bearer "+data.get("access_token","")})
                except Exception:pass
                raise ValueError("Este e-mail não possui a função de administrador.")
            self.access_token=data["access_token"]; self.auth_label.configure(text="Administrador autenticado: "+self.admin_email)
            messagebox.showinfo(APP,"Identidade administrativa confirmada por código de e-mail.")
        except Exception as e: messagebox.showerror(APP,"Falha na confirmação: "+str(e))
    def logout(self):
        if self.access_token:
            try:http(self.supabase_base()+"/auth/v1/logout","POST",None,{"apikey":self.config_data.get("supabase_anon_key",""),"Authorization":"Bearer "+self.access_token})
            except Exception:pass
        self.access_token="";self.admin_email="";self.auth_label.configure(text="Administrador não autenticado")
    def refresh_games(self):
        try:
            data=json.loads(GAMES.read_text(encoding="utf-8-sig")) if GAMES.exists() else {"games":{}}
            self.games=data.get("games",{})
        except Exception:self.games={}
        self.game_list.delete(0,"end")
        for gid,p in sorted(self.games.items()):self.game_list.insert("end",f"{p.get('title',gid)}  |  {gid}  |  {'ATIVO' if p.get('enabled') else 'DESATIVADO'}")
    def select_game(self,_event=None):
        sel=self.game_list.curselection()
        if not sel:return
        gid=sorted(self.games)[sel[0]];p=self.games[gid]
        self.gid.set(gid);self.gtitle.set(p.get("title",gid));self.exe.set(p.get("executable",""));self.workdir.set(p.get("working_directory",""));self.args.set(" ".join(p.get("args",[])));self.image.set(p.get("image_path",""))
    def upload_cover(self,gid):
        path=Path(self.image.get().strip()).resolve()
        if not path.is_file(): raise ValueError("Selecione uma imagem de capa existente.")
        if path.suffix.lower() not in (".png",".jpg",".jpeg",".webp"): raise ValueError("Formato de imagem não suportado.")
        mime={".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp"}[path.suffix.lower()]
        key=f"{gid}/{path.name}"
        req=urllib.request.Request(self.supabase_base()+"/storage/v1/object/game-covers/"+key,data=path.read_bytes(),method="POST",headers={"apikey":self.config_data.get("supabase_anon_key",""),"Authorization":"Bearer "+self.access_token,"Content-Type":mime,"x-upsert":"true"})
        with urllib.request.urlopen(req,timeout=60): pass
        return self.supabase_base()+"/storage/v1/object/public/game-covers/"+key
    def add_game(self):
        gid=self.gid.get().strip().lower();exe=Path(self.exe.get().strip());root=Path(self.rootdir.get()).resolve()
        if not gid or any(c not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for c in gid):messagebox.showerror(APP,"ID inválido. Use slug com letras, números e hífen.");return
        try:exe=exe.resolve();work=Path(self.workdir.get().strip() or exe.parent).resolve()
        except Exception:messagebox.showerror(APP,"Caminho inválido.");return
        if not exe.is_file() or exe.suffix.lower() != ".exe" or (root not in exe.parents and exe!=root) or (root not in work.parents and work!=root) or not work.is_dir():
            messagebox.showerror(APP,"O .exe e a pasta de trabalho precisam existir dentro da pasta raiz permitida.");return
        title=self.gtitle.get().strip() or gid
        if self.access_token:
            try:
                payload={"slug":gid,"title":title,"description":"Jogo cadastrado pelo Gerenciador Windows.","genre":None,"platform":"Windows","image_url":self.upload_cover(gid) if self.image.get().strip() else None,"image_alt":None,"image_source_url":None,"image_credit":None,"enabled":True,"published":True,"sort_order":100}
                http(self.supabase_base()+"/rest/v1/games?on_conflict=slug","POST",payload,{**self.auth_headers(),"Prefer":"resolution=merge-duplicates,return=representation"})
            except Exception as e:
                messagebox.showerror(APP,"Não foi possível registrar no catálogo web. O perfil local não foi salvo.\\n"+str(e));return
        self.games[gid]={"title":title,"enabled":True,"executable":str(exe),"args":__import__("shlex").split(self.args.get(),posix=False),"working_directory":str(work),"image_path":self.image.get().strip()}
        ROOT.mkdir(parents=True,exist_ok=True);GAMES.write_text(json.dumps({"games":self.games},indent=2),encoding="utf-8")
        self.refresh_games()
        messagebox.showinfo(APP,"Jogo sincronizado e publicado no catálogo web; perfil local salvo." if self.access_token else "Perfil local salvo. Entre como administrador para sincronizar e publicar no catálogo web.")
    def remove_game(self):
        gid=self.gid.get().strip()
        if gid not in self.games:return
        if messagebox.askyesno(APP,"Remover o perfil local deste jogo?"):
            self.games.pop(gid);GAMES.write_text(json.dumps({"games":self.games},indent=2),encoding="utf-8");self.refresh_games()
    def start_worker(self):
        if self.worker and self.worker.poll() is None:messagebox.showinfo(APP,"Host já está em execução.");return
        if not CONFIG.exists():
            self.save_host()
            if not CONFIG.exists(): return
        exe=Path(sys.executable)
        try:self.worker=subprocess.Popen([str(exe),"--worker"],cwd=str(exe.parent),creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        except Exception as e:messagebox.showerror(APP,"Não foi possível iniciar o host: "+str(e));return
        self.refresh_status()
    def stop_worker(self):
        if self.worker and self.worker.poll() is None:
            self.worker.terminate();self.worker=None
        self.refresh_status()
    def refresh_status(self):
        running=bool(self.worker and self.worker.poll() is None)
        label="● Host em execução" if running else "● Host parado / aguardando início"
        self.status.configure(text=label);self.stream_info.configure(text=label)
        self.home_info.configure(text=f"Servidor: {self.config_data.get('cloud_url','não configurado')}
Jogos locais: {len(self.games)}
Agente de streaming: {'em execução' if running else 'parado'}")

if __name__=="__main__":
    if "--worker" in sys.argv:
        from stream_host import main
        raise SystemExit(main())
    Manager().mainloop()
