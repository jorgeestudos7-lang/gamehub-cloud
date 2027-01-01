from __future__ import annotations
import json, os, subprocess, sys, urllib.request, tkinter as tk, hashlib, tempfile, threading, base64, ctypes, ctypes.wintypes
from pathlib import Path
from tkinter import ttk, messagebox, filedialog

APP = "WINMANAGER — Sky Hub Games Cloud"
# Catalog synchronization authenticates with the current administrator Supabase access token.
def get_app_version():
    # PyInstaller --onedir places --add-data files under _internal on current
    # bootloaders. Check both frozen and source layouts before using the fallback.
    candidates = []
    try:
        if getattr(sys, "frozen", False):
            candidates.append(Path(sys.executable).parent / "_internal" / "VERSION.txt")
            candidates.append(Path(sys.executable).parent / "VERSION.txt")
            bundle_dir = getattr(sys, "_MEIPASS", None)
            if bundle_dir:
                candidates.append(Path(bundle_dir) / "VERSION.txt")
        else:
            candidates.append(Path(__file__).resolve().parent / "VERSION.txt")
    except Exception:
        pass
    for version_file in candidates:
        try:
            if version_file.is_file():
                value = version_file.read_text(encoding="utf-8-sig").strip()
                parts = value.split(".")
                if len(parts) == 3 and all(part.isdigit() for part in parts):
                    return value
        except Exception:
            continue
    return "0.3.1"

APP_VERSION = get_app_version()
ROOT = Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData")) / "SkyHub" / "HostAgent"
CONFIG_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "SkyHub" / "HostAgent"
CONFIG = CONFIG_DIR / "stream-agent.json"
GAMES = ROOT / "games.json"

BG = "#0B0E14"
SIDEBAR = "#10141d"
PANEL = "#131822"
PANEL_ALT = "#1a2230"
TEXT = "#f3f6fc"
MUTED = "#929db0"
ACCENT = "#3B82F6"
GREEN = "#35c995"
RED = "#ff6b78"
BORDER = "#1F2937"

def http(url, method="GET", payload=None, headers=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    with urllib.request.urlopen(req, timeout=25) as response:
        raw = response.read()
        return json.loads(raw) if raw else {}

class Manager(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Sky Hub Games Cloud v" + APP_VERSION)
        self.geometry("1440x940")
        self.minsize(1180, 760)
        self.configure(bg=BG)
        self.access_token = ""
        self.admin_email = ""
        self.games = {}
        self.catalog_games = {}
        self.worker = None
        self.current_page = "dashboard"
        self.config_data = self.read_config()
        self.style = ttk.Style(self)
        self.style.theme_use("clam")
        self.style.configure("TFrame", background=PANEL)
        self.style.configure("TLabel", background=PANEL, foreground=TEXT, font=("Segoe UI", 10))
        self.style.configure("Muted.TLabel", background=PANEL, foreground=MUTED, font=("Segoe UI", 9))
        self.style.configure("Heading.TLabel", background=PANEL, foreground=TEXT, font=("Segoe UI", 21, "bold"))
        self.style.configure("Subheading.TLabel", background=PANEL, foreground=MUTED, font=("Segoe UI", 10))
        self.style.configure("TButton", font=("Segoe UI", 9, "bold"), padding=(13, 9), background=PANEL_ALT, foreground=TEXT, borderwidth=0)
        self.style.map("TButton", background=[("active", "#29466e")], foreground=[("active", TEXT)])
        self.style.configure("Accent.TButton", background=ACCENT, foreground="#ffffff")
        self.style.map("Accent.TButton", background=[("active", "#4777df")])
        self.style.configure("Danger.TButton", background="#512735", foreground="#ffdce0")
        self.style.configure("TEntry", fieldbackground="#0e192b", foreground=TEXT, insertcolor=TEXT, padding=9, bordercolor=BORDER)
        self.style.configure("Treeview", background="#0e192b", fieldbackground="#0e192b", foreground=TEXT, rowheight=34, borderwidth=0)
        self.style.configure("Treeview.Heading", background=PANEL_ALT, foreground=TEXT, font=("Segoe UI", 9, "bold"), padding=8)
        self.style.map("Treeview", background=[("selected", "#294c82")])
        self.build_shell()
        self.restore_admin_session()
        self.refresh_games()
        self.refresh_status()
        self.after(1800, lambda: self.check_for_updates(show_dialog=False))

    def read_config(self):
        try:
            return json.loads(CONFIG.read_text(encoding="utf-8-sig"))
        except Exception:
            return {"cloud_url": "https://gamehub-cloud.vercel.app", "games_root": r"C:\SkyHub\Games"}

    def save_config(self):
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        CONFIG.write_text(json.dumps(self.config_data, indent=2), encoding="utf-8")
        try:
            user = os.environ.get("USERNAME", "")
            subprocess.run(["icacls", str(CONFIG), "/inheritance:r", "/grant:r", "SYSTEM:F", "BUILTIN\\Administrators:F", f"{user}:F"], capture_output=True)
        except Exception:
            pass

    def panel(self, parent, padding=18):
        return tk.Frame(parent, bg=PANEL, padx=padding, pady=padding, highlightthickness=1, highlightbackground=BORDER)

    def build_shell(self):
        self.sidebar = tk.Frame(self, bg=SIDEBAR, width=238)
        self.sidebar.pack(side="left", fill="y")
        self.sidebar.pack_propagate(False)
        brand = tk.Frame(self.sidebar, bg=SIDEBAR, padx=22, pady=24)
        brand.pack(fill="x")
        tk.Label(brand, text="◈  WINMANAGER", bg=SIDEBAR, fg="#ffffff", font=("Segoe UI", 16, "bold")).pack(anchor="w")
        tk.Label(brand, text="SKY HUB GAMES CLOUD  /  v" + APP_VERSION, bg=SIDEBAR, fg="#7f96b8", font=("Segoe UI", 8, "bold")).pack(anchor="w", pady=(5, 0))
        tk.Frame(self.sidebar, bg=BORDER, height=1).pack(fill="x", padx=18, pady=(2, 16))
        tk.Label(self.sidebar, text="WORKSPACE", bg=SIDEBAR, fg="#7186a5", font=("Segoe UI", 8, "bold")).pack(anchor="w", padx=22, pady=(0, 8))
        self.nav_buttons = {}
        for key, label in [
            ("dashboard", "▦   Visão geral"),
            ("connection", "◎   Servidor e conta"),
            ("catalog", "▤   Biblioteca de jogos"),
            ("stream", "◉   Streaming & sessões"),
            ("settings", "⚙   Configurações"),
        ]:
            b = tk.Button(self.sidebar, text=label, anchor="w", relief="flat", bd=0, padx=18, pady=13,
                          bg=SIDEBAR, fg="#aebdd2", activebackground="#1b3150", activeforeground="#ffffff",
                          font=("Segoe UI", 10, "bold"), cursor="hand2", command=lambda k=key: self.show_page(k))
            b.pack(fill="x", padx=10, pady=2)
            self.nav_buttons[key] = b
        tk.Frame(self.sidebar, bg=BORDER, height=1).pack(fill="x", padx=18, pady=18)
        tk.Label(self.sidebar, text="COMPUTADOR HOST", bg=SIDEBAR, fg="#7186a5", font=("Segoe UI", 8, "bold")).pack(anchor="w", padx=22)
        self.side_status = tk.Label(self.sidebar, text="●  Host parado", bg=SIDEBAR, fg="#f0bd73", font=("Segoe UI", 9, "bold"))
        self.side_status.pack(anchor="w", padx=22, pady=9)
        tk.Label(self.sidebar, text="Sky Hub Games Cloud\nGerenciador Windows", bg=SIDEBAR, fg="#7186a5",
                 font=("Segoe UI", 8), justify="left").pack(side="bottom", anchor="w", padx=22, pady=20)

        self.main = tk.Frame(self, bg=BG)
        self.main.pack(side="left", fill="both", expand=True)
        top = tk.Frame(self.main, bg=BG, padx=30, pady=20)
        top.pack(fill="x")
        self.page_title = tk.Label(top, text="Visão geral", bg=BG, fg=TEXT, font=("Segoe UI", 19, "bold"))
        self.page_title.pack(side="left")
        self.status_badge = tk.Label(top, text="●  HOST OFFLINE", bg="#392b28", fg="#f4bd83",
                                     padx=13, pady=8, font=("Segoe UI", 8, "bold"))
        self.status_badge.pack(side="right")
        self.update_status = tk.Label(top, text="●  Verificando atualizações…", bg=BG, fg=MUTED, font=("Segoe UI", 8, "bold"))
        self.update_status.pack(side="right", padx=(0, 12))
        ttk.Button(top, text="Atualizações", command=lambda: self.check_for_updates(show_dialog=True)).pack(side="right", padx=(0, 10))
        tk.Frame(self.main, bg=BORDER, height=1).pack(fill="x", padx=30)
        self.content = tk.Frame(self.main, bg=BG, padx=30, pady=24)
        self.content.pack(fill="both", expand=True)
        self.pages = {}
        self.build_dashboard()
        self.build_connection()
        self.build_catalog()
        self.build_stream()
        self.build_settings()
        self.show_page("dashboard")

    def show_page(self, key):
        self.current_page = key
        titles = {"dashboard": "Dashboard", "connection": "Servidor e autenticação", "catalog": "Biblioteca de jogos", "stream": "Streaming e sessões", "settings": "Configurações"}
        self.page_title.configure(text=titles[key])
        for name, frame in self.pages.items():
            frame.pack_forget()
            active = name == key
            self.nav_buttons[name].configure(bg="#203b62" if active else SIDEBAR,
                                             fg="#ffffff" if active else "#aebdd2")
        self.pages[key].pack(fill="both", expand=True)

    def page_heading(self, parent, title, subtitle):
        tk.Label(parent, text=title, bg=BG, fg=TEXT, font=("Segoe UI", 21, "bold")).pack(anchor="w")
        tk.Label(parent, text=subtitle, bg=BG, fg=MUTED, font=("Segoe UI", 10)).pack(anchor="w", pady=(5, 18))

    def metric_card(self, parent, title, value, note, accent):
        card = self.panel(parent, 17)
        card.pack(fill="both", expand=True)
        tk.Frame(card, bg=accent, width=4).pack(side="left", fill="y", padx=(0, 14))
        body = tk.Frame(card, bg=PANEL)
        body.pack(side="left", fill="both", expand=True)
        tk.Label(body, text=title.upper(), bg=PANEL, fg=MUTED, font=("Segoe UI", 8, "bold")).pack(anchor="w")
        value_label = tk.Label(body, text=value, bg=PANEL, fg=TEXT, font=("Segoe UI", 21, "bold"))
        value_label.pack(anchor="w", pady=(6, 2))
        tk.Label(body, text=note, bg=PANEL, fg=MUTED, font=("Segoe UI", 8)).pack(anchor="w")
        return value_label

    def build_dashboard(self):
        page = tk.Frame(self.content, bg=BG)
        self.pages["dashboard"] = page
        self.page_heading(page, "Bem-vindo ao Sky Hub", "Central de controle do computador que executa e transmite seus jogos.")
        cards = tk.Frame(page, bg=BG)
        cards.pack(fill="x")
        for i in range(4):
            cards.grid_columnconfigure(i, weight=1, uniform="metrics")
        self.host_metric = self.metric_card(cards, "Servidor host", "Parado", "Estado do agente local", ACCENT)
        self.network_metric = self.metric_card(cards, "Conectividade", "Aguardando", "Última verificação", "#8b5cf6")
        self.games_metric = self.metric_card(cards, "Jogos cadastrados", "0", "Biblioteca deste computador", GREEN)
        self.auth_metric = self.metric_card(cards, "Autenticação", "Desconectada", "Conta administrativa", "#b18cff")
        # metric_card cards are inserted into parent through pack; reposition into a responsive grid
        for child in list(cards.winfo_children()):
            child.pack_forget()
        for i, child in enumerate(list(cards.winfo_children())):
            child.grid(row=0, column=i, sticky="nsew", padx=(0 if i == 0 else 8, 0), pady=0)
        lower = tk.Frame(page, bg=BG)
        lower.pack(fill="both", expand=True, pady=(18, 0))
        left = self.panel(lower, 20)
        left.pack(side="left", fill="both", expand=True, padx=(0, 9))
        tk.Label(left, text="Ações rápidas", bg=PANEL, fg=TEXT, font=("Segoe UI", 13, "bold")).pack(anchor="w")
        tk.Label(left, text="Gerencie a conexão, cadastre títulos e controle o agente.", bg=PANEL, fg=MUTED, font=("Segoe UI", 9)).pack(anchor="w", pady=(5, 16))
        ttk.Button(left, text="Configurar servidor e autenticação", style="Accent.TButton", command=lambda: self.show_page("connection")).pack(anchor="w", pady=5)
        ttk.Button(left, text="Abrir biblioteca de jogos", command=lambda: self.show_page("catalog")).pack(anchor="w", pady=5)
        row = tk.Frame(left, bg=PANEL)
        row.pack(anchor="w", pady=(12, 0))
        ttk.Button(row, text="Iniciar host", style="Accent.TButton", command=self.start_worker).pack(side="left", padx=(0, 7))
        ttk.Button(row, text="Parar host", style="Danger.TButton", command=self.stop_worker).pack(side="left")
        right = self.panel(lower, 20)
        right.pack(side="left", fill="both", expand=True, padx=(9, 0))
        tk.Label(right, text="Como funciona", bg=PANEL, fg=TEXT, font=("Segoe UI", 13, "bold")).pack(anchor="w")
        tk.Label(right, text="1. Configure o endereço e o token do host.\n\n2. Entre com uma conta que tenha função administrativa.\n\n3. Cadastre os jogos e suas capas na biblioteca.\n\n4. Inicie o agente. As sessões são solicitadas pelo painel web e transmitidas ao navegador via WebRTC.",
                 bg=PANEL, fg=MUTED, font=("Segoe UI", 10), justify="left", wraplength=430).pack(anchor="w", pady=15)

    def field(self, parent, label, variable, show=None, width=None):
        wrap = tk.Frame(parent, bg=PANEL)
        wrap.pack(fill="x", pady=(7, 3))
        tk.Label(wrap, text=label, bg=PANEL, fg="#c5d2e5", font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 5))
        entry = ttk.Entry(wrap, textvariable=variable, show=show or "", width=width)
        entry.pack(fill="x")
        return entry

    def build_connection(self):
        page = tk.Frame(self.content, bg=BG)
        self.pages["connection"] = page
        self.page_heading(page, "Servidor e autenticação", "Conecte este computador à plataforma e valide o acesso administrativo.")
        columns = tk.Frame(page, bg=BG)
        columns.pack(fill="both", expand=True)
        server = self.panel(columns, 20)
        server.pack(side="left", fill="both", expand=True, padx=(0, 9))
        tk.Label(server, text="Conexão do computador host", bg=PANEL, fg=TEXT, font=("Segoe UI", 13, "bold")).pack(anchor="w")
        tk.Label(server, text="Dados usados pelo agente para se comunicar com a plataforma.", bg=PANEL, fg=MUTED, font=("Segoe UI", 9)).pack(anchor="w", pady=(5, 12))
        self.url = tk.StringVar(value=self.config_data.get("cloud_url", "https://gamehub-cloud.vercel.app"))
        self.hostid = tk.StringVar(value=self.config_data.get("host_id", ""))
        self.token = tk.StringVar(value=self.config_data.get("host_token", ""))
        self.rootdir = tk.StringVar(value=self.config_data.get("games_root", r"C:\SkyHub\Games"))
        self.field(server, "URL da plataforma", self.url)
        self.field(server, "ID deste computador host", self.hostid)
        self.field(server, "Token individual do host", self.token, show="•")
        self.field(server, "Pasta raiz permitida para os jogos", self.rootdir)
        ttk.Button(server, text="Selecionar pasta raiz", command=self.choose_root).pack(anchor="w", pady=(8, 4))
        ttk.Button(server, text="Salvar conexão", style="Accent.TButton", command=self.save_host).pack(anchor="w", pady=(8, 0))
        auth = self.panel(columns, 20)
        auth.pack(side="left", fill="both", expand=True, padx=(9, 0))
        tk.Label(auth, text="Acesso administrativo", bg=PANEL, fg=TEXT, font=("Segoe UI", 13, "bold")).pack(anchor="w")
        tk.Label(auth, text="Autenticação segura por código de uso único enviado por e-mail.", bg=PANEL, fg=MUTED, font=("Segoe UI", 9), wraplength=400).pack(anchor="w", pady=(5, 12))
        self.email = tk.StringVar()
        self.otp = tk.StringVar()
        self.field(auth, "E-mail do administrador", self.email)
        ttk.Button(auth, text="Enviar código de acesso", style="Accent.TButton", command=self.send_otp).pack(anchor="w", pady=8)
        tk.Frame(auth, bg=BORDER, height=1).pack(fill="x", pady=14)
        self.field(auth, "Código de 6 dígitos recebido por e-mail", self.otp)
        ttk.Button(auth, text="Confirmar e entrar", style="Accent.TButton", command=self.verify_otp).pack(anchor="w", pady=8)
        ttk.Button(auth, text="Sair da conta", style="Danger.TButton", command=self.logout).pack(anchor="w", pady=3)
        self.auth_label = tk.Label(auth, text="●  Administrador não autenticado", bg=PANEL, fg="#f0bd73", font=("Segoe UI", 9, "bold"))
        self.auth_label.pack(anchor="w", pady=(18, 0))

    def build_catalog(self):
        page = tk.Frame(self.content, bg=BG)
        self.pages["catalog"] = page
        self.page_heading(page, "Biblioteca de jogos", "Selecione a pasta, o executável e a arte de capa. Com login administrativo, publique no catálogo web.")
        body = tk.Frame(page, bg=BG)
        body.pack(fill="both", expand=True)
        listing = self.panel(body, 14)
        listing.pack(side="left", fill="both", expand=True, padx=(0, 10))
        tk.Label(listing, text="Jogos cadastrados neste host", bg=PANEL, fg=TEXT, font=("Segoe UI", 12, "bold")).pack(anchor="w", padx=4, pady=(0, 10))
        cols = ("title", "slug", "status")
        self.game_list = ttk.Treeview(listing, columns=cols, show="headings", selectmode="browse")
        self.game_list.heading("title", text="JOGO")
        self.game_list.heading("slug", text="ID / SLUG")
        self.game_list.heading("status", text="ESTADO")
        self.game_list.column("title", width=190)
        self.game_list.column("slug", width=130)
        self.game_list.column("status", width=90)
        self.game_list.pack(fill="both", expand=True)
        self.game_list.bind("<<TreeviewSelect>>", self.select_game)
        actions = tk.Frame(listing, bg=PANEL)
        actions.pack(fill="x", pady=(10, 0))
        ttk.Button(actions, text="Recarregar", command=self.refresh_games).pack(side="left", padx=(0, 6))
        ttk.Button(actions, text="Sincronizar catálogo web", style="Accent.TButton", command=lambda: self.refresh_games(show_errors=True)).pack(side="left", padx=(0, 6))
        ttk.Button(actions, text="Remover vínculo", style="Danger.TButton", command=self.remove_game).pack(side="left")
        form_shell = self.panel(body, 10)
        form_shell.pack(side="left", fill="y", padx=(10, 0))
        form_shell.configure(width=440)
        form_shell.pack_propagate(False)
        form_area = tk.Frame(form_shell, bg=PANEL)
        form_area.pack(fill="both", expand=True)
        form_canvas = tk.Canvas(form_area, bg=PANEL, highlightthickness=0, bd=0)
        form_scroll = ttk.Scrollbar(form_area, orient="vertical", command=form_canvas.yview)
        form_canvas.configure(yscrollcommand=form_scroll.set)
        form_scroll.pack(side="right", fill="y")
        form_canvas.pack(side="left", fill="both", expand=True)
        form = tk.Frame(form_canvas, bg=PANEL)
        form_window = form_canvas.create_window((0, 0), window=form, anchor="nw")
        form.bind("<Configure>", lambda _e: form_canvas.configure(scrollregion=form_canvas.bbox("all")))
        form_canvas.bind("<Configure>", lambda e: form_canvas.itemconfigure(form_window, width=e.width))
        form_canvas.bind_all("<MouseWheel>", lambda e: form_canvas.yview_scroll(int(-1 * (e.delta / 120)), "units") if self.current_page == "catalog" else None)
        form_footer = tk.Frame(form_shell, bg=PANEL)
        form_footer.pack(fill="x", side="bottom", pady=(8, 0))
        tk.Frame(form_footer, bg=BORDER, height=1).pack(fill="x", pady=(0, 8))
        ttk.Button(form_footer, text="SALVAR E PUBLICAR NO SERVIDOR", style="Accent.TButton", command=self.link_selected_game).pack(fill="x", pady=(0, 5))
        ttk.Button(form_footer, text="Cadastrar novo jogo no catálogo", command=self.add_game).pack(fill="x")
        tk.Label(form, text="Adicionar / editar jogo", bg=PANEL, fg=TEXT, font=("Segoe UI", 13, "bold")).pack(anchor="w")
        tk.Label(form, text="Os caminhos devem permanecer dentro da pasta raiz permitida.", bg=PANEL, fg=MUTED, font=("Segoe UI", 8), wraplength=370).pack(anchor="w", pady=(5, 8))
        self.gid = tk.StringVar()
        self.gtitle = tk.StringVar()
        self.exe = tk.StringVar()
        self.rom = tk.StringVar()
        self.workdir = tk.StringVar()
        self.args = tk.StringVar()
        self.image = tk.StringVar()
        self.field(form, "ID / slug do catálogo", self.gid)
        self.field(form, "Nome para exibição", self.gtitle)
        self.field(form, "Executável do jogo (.exe)", self.exe)
        ttk.Button(form, text="Procurar executável (jogo .exe ou Project64.exe)", command=self.choose_exe).pack(anchor="w", pady=(2, 3))
        self.field(form, "ROM Nintendo 64 (.z64, .n64, .v64) — opcional; abre pelo Project64", self.rom)
        ttk.Button(form, text="Selecionar ROM N64", command=self.choose_rom).pack(anchor="w", pady=(2, 3))
        self.field(form, "Pasta de trabalho do jogo", self.workdir)
        ttk.Button(form, text="Selecionar pasta do jogo", command=self.choose_game_folder).pack(anchor="w", pady=(2, 3))
        self.field(form, "Argumentos opcionais", self.args)
        self.field(form, "Imagem de capa (PNG, JPG ou WebP)", self.image)
        ttk.Button(form, text="Selecionar imagem de capa", command=self.choose_image).pack(anchor="w", pady=(2, 8))


    def build_stream(self):
        page = tk.Frame(self.content, bg=BG)
        self.pages["stream"] = page
        self.page_heading(page, "Streaming em tempo real", "Controle o agente WebRTC que transmite a área de trabalho do computador host.")
        row = tk.Frame(page, bg=BG)
        row.pack(fill="x")
        status = self.panel(row, 22)
        status.pack(fill="x")
        self.stream_state = tk.Label(status, text="HOST PARADO", bg=PANEL, fg="#f0bd73", font=("Segoe UI", 18, "bold"))
        self.stream_state.pack(anchor="w")
        self.stream_info = tk.Label(status, text="O agente ainda não foi iniciado neste computador.", bg=PANEL, fg=MUTED, font=("Segoe UI", 10))
        self.stream_info.pack(anchor="w", pady=(8, 14))
        controls = tk.Frame(status, bg=PANEL)
        controls.pack(anchor="w")
        ttk.Button(controls, text="Iniciar serviço de streaming", style="Accent.TButton", command=self.start_worker).pack(side="left", padx=(0, 8))
        ttk.Button(controls, text="Encerrar streaming", style="Danger.TButton", command=self.stop_worker).pack(side="left", padx=8)
        ttk.Button(controls, text="Atualizar estado", command=self.refresh_status).pack(side="left", padx=8)
        info = self.panel(page, 20)
        info.pack(fill="x", pady=(18, 0))
        tk.Label(info, text="Fluxo de operação", bg=PANEL, fg=TEXT, font=("Segoe UI", 12, "bold")).pack(anchor="w")
        tk.Label(info, text="O painel web de operações solicita uma sessão. O agente local recebe a solicitação, inicia o executável cadastrado e estabelece a conexão WebRTC com o navegador do jogador. Mantenha o computador ligado, conectado à internet e com o aplicativo aberto.",
                 bg=PANEL, fg=MUTED, font=("Segoe UI", 10), justify="left", wraplength=850).pack(anchor="w", pady=(8, 0))

    def build_settings(self):
        page = tk.Frame(self.content, bg=BG)
        self.pages["settings"] = page
        self.page_heading(page, "Configurações do WinManager", "Preferências locais, diagnóstico e informações desta instalação.")
        overview = tk.Frame(page, bg=BG)
        overview.pack(fill="x")
        for title, value, note in [("APLICATIVO", "WINMANAGER v" + APP_VERSION, "Gerenciador Windows do Sky Hub"), ("PLATAFORMA", "Sky Hub Games Cloud", "Conexão HTTPS configurável"), ("SEGURANÇA", "Allowlist ativa", "Somente executáveis cadastrados são iniciados")]:
            card = self.panel(overview, 16)
            card.pack(side="left", fill="both", expand=True, padx=(0, 9))
            tk.Label(card, text=title, bg=PANEL, fg=MUTED, font=("Segoe UI", 8, "bold")).pack(anchor="w")
            tk.Label(card, text=value, bg=PANEL, fg=TEXT, font=("Segoe UI", 13, "bold")).pack(anchor="w", pady=(8, 3))
            tk.Label(card, text=note, bg=PANEL, fg=MUTED, font=("Segoe UI", 8)).pack(anchor="w")
        details = self.panel(page, 20)
        details.pack(fill="x", pady=(16, 0))
        tk.Label(details, text="Diagnóstico e caminhos locais", bg=PANEL, fg=TEXT, font=("Segoe UI", 13, "bold")).pack(anchor="w")
        tk.Label(details, text="Configuração do agente:", bg=PANEL, fg=MUTED, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(14, 3))
        tk.Label(details, text=str(CONFIG), bg=PANEL, fg=TEXT, font=("Consolas", 9), wraplength=900).pack(anchor="w")
        tk.Label(details, text="Registro de jogos:", bg=PANEL, fg=MUTED, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(12, 3))
        tk.Label(details, text=str(GAMES), bg=PANEL, fg=TEXT, font=("Consolas", 9), wraplength=900).pack(anchor="w")
        controls = tk.Frame(details, bg=PANEL)
        controls.pack(anchor="w", pady=(18, 0))
        ttk.Button(controls, text="Abrir pasta de configuração", command=lambda: os.startfile(str(CONFIG_DIR)) if CONFIG_DIR.exists() else messagebox.showinfo(APP, "A pasta ainda não foi criada.")).pack(side="left", padx=(0, 8))
        ttk.Button(controls, text="Atualizar diagnóstico", command=self.refresh_status).pack(side="left")
        warning = self.panel(page, 18)
        warning.pack(fill="x", pady=(14, 0))
        tk.Label(warning, text="Importante", bg=PANEL, fg="#f0bd73", font=("Segoe UI", 10, "bold")).pack(anchor="w")
        tk.Label(warning, text="O estado de conectividade e streaming depende do agente local, da rede e do host. Esta tela não simula métricas: os indicadores refletem apenas verificações efetivamente realizadas pelo aplicativo.", bg=PANEL, fg=MUTED, font=("Segoe UI", 9), wraplength=900, justify="left").pack(anchor="w", pady=(5, 0))

    def choose_root(self):
        p = filedialog.askdirectory()
        if p:
            self.rootdir.set(p)

    def choose_exe(self):
        p = filedialog.askopenfilename(filetypes=[("Executável Windows", "*.exe"), ("Todos os arquivos", "*.*")])
        if p:
            self.exe.set(p)
            selected = Path(p).resolve()
            try:
                root = Path(self.rootdir.get()).resolve()
                if self.rom.get().strip():
                    self.workdir.set(str(Path(self.rom.get().strip()).resolve().parent))
                elif root in selected.parents or selected == root:
                    self.workdir.set(str(selected.parent))
            except Exception:
                pass
            if not self.gid.get():
                self.gid.set(Path(p).parent.name.lower().replace(" ", "-"))
            if not self.gtitle.get():
                self.gtitle.set(Path(p).parent.name)

    def choose_rom(self):
        p = filedialog.askopenfilename(filetypes=[("ROM Nintendo 64", "*.z64 *.n64 *.v64"), ("Todos os arquivos", "*.*")])
        if p:
            self.rom.set(p)
            if not self.workdir.get().strip():
                self.workdir.set(str(Path(p).parent))

    def choose_game_folder(self):
        p = filedialog.askdirectory(initialdir=self.rootdir.get() or None)
        if p:
            self.workdir.set(p)
            if not self.gid.get():
                self.gid.set(Path(p).name.lower().replace(" ", "-"))
            if not self.gtitle.get():
                self.gtitle.set(Path(p).name)

    def choose_image(self):
        p = filedialog.askopenfilename(filetypes=[("Imagens", "*.png;*.jpg;*.jpeg;*.webp"), ("Todos os arquivos", "*.*")])
        if p:
            self.image.set(p)

    def save_host(self):
        url = self.url.get().strip().rstrip("/")
        if not url.startswith("https://") or not self.hostid.get().strip() or len(self.token.get().strip()) < 40:
            messagebox.showerror(APP, "Informe URL HTTPS, ID e token válidos.")
            return
        try:
            root = Path(self.rootdir.get()).resolve()
            if not root.is_dir():
                raise ValueError("A pasta raiz precisa existir.")
        except Exception as e:
            messagebox.showerror(APP, str(e))
            return
        self.config_data.update(cloud_url=url, host_id=self.hostid.get().strip(), host_token=self.token.get().strip(), games_root=str(root))
        self.save_config()
        messagebox.showinfo(APP, "Conexão do host salva com proteção de permissões do Windows.")
        self.refresh_status()

    def auth_headers(self):
        return {"apikey": self.config_data.get("supabase_anon_key", ""), "Authorization": "Bearer " + self.access_token, "Content-Type": "application/json"}

    def load_public_auth_config(self):
        cloud = self.url.get().strip().rstrip("/")
        data = http(cloud + "/api/host-manager/config")
        self.config_data["supabase_url"] = data["supabase_url"]
        self.config_data["supabase_anon_key"] = data["supabase_anon_key"]

    def supabase_base(self):
        return self.config_data.get("supabase_url", "").rstrip("/")

    def send_otp(self):
        email = self.email.get().strip().lower()
        if not email:
            messagebox.showerror(APP, "Informe seu e-mail.")
            return
        try:
            self.load_public_auth_config()
            http(self.supabase_base() + "/auth/v1/otp", "POST", {"email": email, "create_user": False},
                 {"apikey": self.config_data.get("supabase_anon_key", ""), "Content-Type": "application/json"})
            self.admin_email = email
            messagebox.showinfo(APP, "Se o e-mail estiver cadastrado, o código foi enviado. Confira a caixa de entrada e o spam.")
        except Exception as e:
            messagebox.showerror(APP, "Não foi possível enviar o código. Verifique URL e chave pública do Supabase.\n" + str(e))

    def verify_otp(self):
        if not self.admin_email:
            messagebox.showerror(APP, "Solicite primeiro um código de acesso.")
            return
        try:
            data = http(self.supabase_base() + "/auth/v1/verify", "POST",
                        {"email": self.admin_email, "token": self.otp.get().strip(), "type": "email"},
                        {"apikey": self.config_data.get("supabase_anon_key", ""), "Content-Type": "application/json"})
            user = data.get("user") or {}
            if (user.get("app_metadata") or {}).get("role") != "admin":
                try:
                    http(self.supabase_base() + "/auth/v1/logout", "POST", None,
                         {"apikey": self.config_data.get("supabase_anon_key", ""), "Authorization": "Bearer " + data.get("access_token", "")})
                except Exception:
                    pass
                raise ValueError("Este e-mail não possui a função de administrador.")
            self.access_token = data["access_token"]
            self.admin_email = (user.get("email") or self.admin_email).strip().lower()
            refresh_token = data.get("refresh_token", "")
            if refresh_token:
                self.config_data["admin_refresh_token_dpapi"] = self.protect_session_secret(refresh_token)
                self.config_data["admin_email"] = self.admin_email
                self.save_config()
            self.auth_label.configure(text="●  Administrador autenticado: " + self.admin_email, fg=GREEN)
            self.auth_metric.configure(text="Conectada")
            self.refresh_games(show_errors=True)
            messagebox.showinfo(APP, "Identidade administrativa confirmada por código de e-mail.")
        except Exception as e:
            messagebox.showerror(APP, "Falha na confirmação: " + str(e))

    def logout(self):
        if self.access_token:
            try:
                http(self.supabase_base() + "/auth/v1/logout", "POST", None,
                     {"apikey": self.config_data.get("supabase_anon_key", ""), "Authorization": "Bearer " + self.access_token})
            except Exception:
                pass
        self.access_token = ""
        self.admin_email = ""
        self.config_data.pop("admin_refresh_token_dpapi", None)
        self.config_data.pop("admin_email", None)
        self.save_config()
        self.auth_label.configure(text="●  Administrador não autenticado", fg="#f0bd73")
        self.auth_metric.configure(text="Desconectada")

    def protect_session_secret(self, value):
        """Encrypt refresh token with Windows DPAPI, scoped to this Windows user."""
        if os.name != "nt":
            raise RuntimeError("A proteção da sessão exige Windows.")
        class DATA_BLOB(ctypes.Structure):
            _fields_ = [("cbData", ctypes.wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_byte))]
        raw = value.encode("utf-8")
        source_buffer = ctypes.create_string_buffer(raw)
        source = DATA_BLOB(len(raw), ctypes.cast(source_buffer, ctypes.POINTER(ctypes.c_byte)))
        output = DATA_BLOB()
        if not ctypes.windll.crypt32.CryptProtectData(ctypes.byref(source), ctypes.c_wchar_p("SkyHub admin session"), None, None, None, 0, ctypes.byref(output)):
            raise ctypes.WinError()
        try:
            return base64.b64encode(ctypes.string_at(output.pbData, output.cbData)).decode("ascii")
        finally:
            ctypes.windll.kernel32.LocalFree(output.pbData)

    def unprotect_session_secret(self, value):
        """Decrypt the refresh token for the current Windows user."""
        if os.name != "nt":
            raise RuntimeError("A proteção da sessão exige Windows.")
        class DATA_BLOB(ctypes.Structure):
            _fields_ = [("cbData", ctypes.wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_byte))]
        raw = base64.b64decode(value)
        source_buffer = ctypes.create_string_buffer(raw)
        source = DATA_BLOB(len(raw), ctypes.cast(source_buffer, ctypes.POINTER(ctypes.c_byte)))
        output = DATA_BLOB()
        description = ctypes.c_wchar_p()
        if not ctypes.windll.crypt32.CryptUnprotectData(ctypes.byref(source), ctypes.byref(description), None, None, None, 0, ctypes.byref(output)):
            raise ctypes.WinError()
        try:
            return ctypes.string_at(output.pbData, output.cbData).decode("utf-8")
        finally:
            ctypes.windll.kernel32.LocalFree(output.pbData)
            if description:
                ctypes.windll.kernel32.LocalFree(description)

    def restore_admin_session(self):
        """Restore saved session silently and persist Supabase refresh-token rotation."""
        encrypted = self.config_data.get("admin_refresh_token_dpapi", "")
        if not encrypted:
            return False
        try:
            refresh_token = self.unprotect_session_secret(encrypted)
            self.load_public_auth_config()
            data = http(self.supabase_base() + "/auth/v1/token?grant_type=refresh_token", "POST",
                        {"refresh_token": refresh_token},
                        {"apikey": self.config_data.get("supabase_anon_key", ""), "Content-Type": "application/json"})
            user = data.get("user") or {}
            if (user.get("app_metadata") or {}).get("role") != "admin":
                raise ValueError("A conta salva não possui mais permissão administrativa.")
            self.access_token = data["access_token"]
            self.admin_email = (user.get("email") or self.config_data.get("admin_email", "")).strip().lower()
            rotated = data.get("refresh_token")
            if rotated:
                self.config_data["admin_refresh_token_dpapi"] = self.protect_session_secret(rotated)
            self.config_data["admin_email"] = self.admin_email
            self.save_config()
            self.email.set(self.admin_email)
            self.auth_label.configure(text="●  Administrador autenticado: " + self.admin_email, fg=GREEN)
            self.auth_metric.configure(text="Conectada")
            return True
        except Exception:
            self.access_token = ""
            self.admin_email = ""
            self.config_data.pop("admin_refresh_token_dpapi", None)
            self.config_data.pop("admin_email", None)
            self.save_config()
            self.auth_label.configure(text="●  Sessão expirada — entre novamente", fg="#f0bd73")
            self.auth_metric.configure(text="Desconectada")
            return False

    def refresh_games(self, show_errors=False):
        try:
            data = json.loads(GAMES.read_text(encoding="utf-8-sig")) if GAMES.exists() else {"games": {}}
            self.games = data.get("games", {})
            if not isinstance(self.games, dict):
                self.games = {}
        except Exception:
            self.games = {}

        self.catalog_games = {}
        if self.access_token and self.config_data.get("host_id"):
            try:
                cloud = self.config_data.get("cloud_url", "").rstrip("/")
                host_id = self.config_data["host_id"]
                result = http(cloud + "/api/host-manager/catalog?host_id=" + host_id, headers=self.auth_headers())
                self.catalog_games = {g["slug"]: g for g in result.get("games", []) if g.get("slug")}
            except Exception as exc:
                if show_errors:
                    messagebox.showerror(APP, "Não foi possível sincronizar o catálogo web.\n" + str(exc))
        elif show_errors:
            messagebox.showwarning(APP, "Entre como administrador e configure o ID do host para sincronizar o catálogo.")

        for item in self.game_list.get_children():
            self.game_list.delete(item)
        if self.catalog_games:
            for gid, game in sorted(self.catalog_games.items(), key=lambda item: (item[1].get("sort_order", 100), item[1].get("title", ""))):
                profile = self.games.get(gid)
                linked = bool(profile and profile.get("executable") and Path(profile["executable"]).is_file())
                if game.get("host_enabled") and linked and profile.get("enabled"):
                    status = "LIBERADO"
                elif linked:
                    status = "VINCULADO"
                elif not game.get("published"):
                    status = "RASCUNHO"
                else:
                    status = "SEM EXECUTÁVEL"
                self.game_list.insert("", "end", iid=gid, values=(game.get("title", gid), gid, status))
        else:
            for gid, profile in sorted(self.games.items()):
                self.game_list.insert("", "end", iid=gid, values=(profile.get("title", gid), gid, "LOCAL" if profile.get("enabled") else "DESATIVADO"))
        if hasattr(self, "games_metric"):
            self.games_metric.configure(text=str(len(self.games)))

    def select_game(self, _event=None):
        sel = self.game_list.selection()
        if not sel:
            return
        gid = sel[0]
        game = self.catalog_games.get(gid, {})
        profile = self.games.get(gid, {})
        self.gid.set(gid)
        self.gtitle.set(game.get("title") or profile.get("title", gid))
        self.exe.set(profile.get("executable", ""))
        self.rom.set(profile.get("rom_path") or "")
        self.workdir.set(profile.get("working_directory", ""))
        self.args.set(" ".join(profile.get("args", [])))
        self.image.set(profile.get("image_path", ""))

    def upload_cover(self, gid):
        path = Path(self.image.get().strip()).resolve()
        if not path.is_file():
            raise ValueError("Selecione uma imagem de capa existente.")
        if path.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            raise ValueError("Formato de imagem não suportado.")
        mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}[path.suffix.lower()]
        key = f"{gid}/{path.name}"
        req = urllib.request.Request(self.supabase_base() + "/storage/v1/object/game-covers/" + key,
                                     data=path.read_bytes(), method="POST",
                                     headers={"apikey": self.config_data.get("supabase_anon_key", ""), "Authorization": "Bearer " + self.access_token,
                                              "Content-Type": mime, "x-upsert": "true"})
        with urllib.request.urlopen(req, timeout=60):
            pass
        return self.supabase_base() + "/storage/v1/object/public/game-covers/" + key

    def add_game(self):
        if not self.access_token or not self.config_data.get("host_id"):
            messagebox.showerror(APP, "Configure o host e entre como administrador antes de cadastrar e liberar um novo jogo.")
            return
        gid = self.gid.get().strip().lower()
        if not gid or any(c not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for c in gid):
            messagebox.showerror(APP, "ID inválido. Use slug com letras, números, hífen ou sublinhado.")
            return
        try:
            exe_text = os.path.expandvars(self.exe.get().strip().strip('"').strip())
            if not exe_text:
                raise ValueError("Selecione o executável do jogo ou o Project64.exe.")
            exe = Path(exe_text).expanduser().resolve(strict=True)
            root = Path(self.rootdir.get()).expanduser().resolve()
            rom_text = os.path.expandvars(self.rom.get().strip().strip('"').strip())
            rom = Path(rom_text).expanduser().resolve(strict=True) if rom_text else None
            work_text = self.workdir.get().strip().strip('"').strip()
            work = Path(work_text).expanduser().resolve() if work_text else (rom.parent if rom else exe.parent)
        except Exception:
            messagebox.showerror(APP, "Caminho inválido.")
            return
        is_project64_rom = bool(rom and exe.name.casefold() == "project64.exe")
        exe_inside_root = root in exe.parents or exe == root
        if not exe.is_file() or exe.suffix.casefold() != ".exe" or (not exe_inside_root and not is_project64_rom) or (root not in work.parents and work != root) or not work.is_dir():
            messagebox.showerror(APP, "Executável inválido: " + str(exe) + "\\nSelecione o Project64.exe real (não um atalho .lnk) e mantenha a ROM N64 dentro da pasta raiz.")
            return
        if rom and (not rom.is_file() or rom.suffix.lower() not in (".z64", ".n64", ".v64") or root not in rom.parents):
            messagebox.showerror(APP, "A ROM deve existir e estar dentro da pasta raiz permitida. Formatos aceitos: .z64, .n64 ou .v64.")
            return
        try:
            from urllib.parse import quote
            existing = http(self.supabase_base() + "/rest/v1/games?slug=eq." + quote(gid) + "&select=id", headers=self.auth_headers())
            if existing:
                messagebox.showwarning(APP, "Este jogo já existe no catálogo. Selecione-o na lista e use 'Vincular executável'.")
                self.refresh_games()
                return
            import shlex
            payload = {"slug": gid, "title": self.gtitle.get().strip() or gid,
                       "description": "Jogo cadastrado pelo WinManager.", "genre": None, "platform": "Windows",
                       "image_url": self.upload_cover(gid) if self.image.get().strip() else None,
                       "image_alt": None, "image_source_url": None, "image_credit": None,
                       "enabled": False, "published": True, "sort_order": 100}
            created = http(self.supabase_base() + "/rest/v1/games", "POST", payload,
                           {**self.auth_headers(), "Prefer": "return=representation"})
            if not created or not created[0].get("id"):
                raise ValueError("O catálogo não retornou o identificador do novo jogo.")
            profile = {"title": payload["title"], "enabled": False, "game_id": created[0]["id"],
                       "executable": str(exe), "args": shlex.split(self.args.get(), posix=False), "rom_path": str(rom) if rom else None,
                       "working_directory": str(work), "image_path": self.image.get().strip()}
            self.games[gid] = profile
            ROOT.mkdir(parents=True, exist_ok=True)
            tmp = GAMES.with_suffix(".json.tmp")
            tmp.write_text(json.dumps({"games": self.games}, indent=2), encoding="utf-8")
            tmp.replace(GAMES)
            http(self.config_data["cloud_url"].rstrip("/") + "/api/host-manager/catalog", "POST",
                 {"host_id": self.config_data["host_id"], "game_id": created[0]["id"],
                  "enabled": True, "executable_name": exe.name}, self.auth_headers())
            profile["enabled"] = True
            tmp.write_text(json.dumps({"games": self.games}, indent=2), encoding="utf-8")
            tmp.replace(GAMES)
            self.refresh_games()
            messagebox.showinfo(APP, "Novo jogo cadastrado, executável validado e disponibilidade liberada no catálogo web.")
        except Exception as exc:
            messagebox.showerror(APP, "O jogo não foi liberado. O perfil local permanece desativado até concluir a sincronização.\n" + str(exc))
            self.refresh_games()

    def link_selected_game(self):
        selection = self.game_list.selection()
        gid = selection[0] if selection else self.gid.get().strip()
        game = self.catalog_games.get(gid)
        if not game:
            messagebox.showerror(APP, "Sincronize o catálogo e selecione um jogo publicado antes de salvar.")
            return
        if not self.access_token or not self.config_data.get("host_id"):
            messagebox.showerror(APP, "Configure o ID do host e entre como administrador.")
            return
        if not game.get("published"):
            messagebox.showwarning(APP, "Este jogo ainda não está publicado no catálogo web.")
            return
        try:
            exe_text = self.exe.get().strip()
            root = Path(self.rootdir.get()).resolve()
            rom_text = self.rom.get().strip()
            rom = Path(rom_text).resolve() if rom_text else None
            if not root.is_dir():
                raise ValueError("A pasta raiz permitida não existe.")
            if not exe_text and rom:
                messagebox.showinfo(APP, "Para abrir uma ROM de Nintendo 64, o WinManager também precisa do emulador Project64.exe. Selecione o executável do Project64 na próxima janela.")
                selected_exe = filedialog.askopenfilename(
                    title="Selecione o Project64.exe",
                    initialdir=str(root),
                    filetypes=[("Project64", "Project64.exe"), ("Executável Windows", "*.exe")])
                if not selected_exe:
                    raise ValueError("Nenhum emulador foi selecionado. Escolha o Project64.exe e tente salvar novamente.")
                self.exe.set(selected_exe)
                exe_text = selected_exe
                if not self.workdir.get().strip():
                    self.workdir.set(str(Path(selected_exe).parent))
            if not exe_text:
                raise ValueError("Selecione o executável do jogo (.exe). Para ROMs N64, selecione o Project64.exe.")
            exe = Path(os.path.expandvars(exe_text.strip().strip('"'))).expanduser().resolve(strict=True)
            work = Path(self.workdir.get().strip() or (rom.parent if rom else exe.parent)).resolve()
            is_project64_rom = bool(rom and exe.name.casefold() == "project64.exe")
            exe_inside_root = root in exe.parents or exe == root
            if not exe.is_file() or exe.suffix.casefold() != ".exe" or (not exe_inside_root and not is_project64_rom):
                raise ValueError("Arquivo selecionado não é um .exe válido: " + str(exe) + ". Selecione Project64.exe real (não atalho .lnk) e mantenha uma ROM N64 selecionada.")
            if not work.is_dir() or (root not in work.parents and work != root):
                raise ValueError("A pasta de trabalho precisa existir dentro da pasta raiz permitida.")
            if rom and (not rom.is_file() or rom.suffix.lower() not in (".z64", ".n64", ".v64") or (root not in rom.parents and rom != root)):
                raise ValueError("A ROM deve existir dentro da pasta raiz permitida. Formatos aceitos: .z64, .n64 ou .v64.")
            import shlex
            profile = {"title": game.get("title", gid), "enabled": False, "game_id": game["id"],
                       "executable": str(exe), "args": shlex.split(self.args.get(), posix=False),
                       "rom_path": str(rom) if rom else None, "working_directory": str(work),
                       "image_path": self.image.get().strip()}
            self.games[gid] = profile
            ROOT.mkdir(parents=True, exist_ok=True)
            tmp = GAMES.with_suffix(".json.tmp")
            tmp.write_text(json.dumps({"games": self.games}, indent=2), encoding="utf-8")
            tmp.replace(GAMES)
            cloud = self.config_data["cloud_url"].rstrip("/")
            result = http(cloud + "/api/host-manager/catalog", "POST",
                          {"host_id": self.config_data["host_id"], "game_id": game["id"],
                           "enabled": True, "executable_name": exe.name}, self.auth_headers())
            if not result.get("ok") or not result.get("enabled") or not result.get("game_enabled"):
                raise RuntimeError("O servidor não confirmou a disponibilidade do jogo.")
            profile["enabled"] = True
            tmp.write_text(json.dumps({"games": self.games}, indent=2), encoding="utf-8")
            tmp.replace(GAMES)
            self.refresh_games(show_errors=True)
            self.game_list.selection_set(gid)
            self.game_list.see(gid)
            self.game_list.set(gid, "status", "LIBERADO")
            messagebox.showinfo(APP, f"Salvo com sucesso! {game.get('title', gid)} foi vinculado a este host e liberado no catálogo web.")
        except Exception as exc:
            profile = self.games.get(gid)
            if profile:
                profile["enabled"] = False
                tmp = GAMES.with_suffix(".json.tmp")
                tmp.write_text(json.dumps({"games": self.games}, indent=2), encoding="utf-8")
                tmp.replace(GAMES)
            self.refresh_games()
            messagebox.showerror(APP, "Não foi possível salvar/publicar o jogo. Ele permanece desativado.\n\nDetalhes: " + str(exc))

    def remove_game(self):
        selection = self.game_list.selection()
        gid = selection[0] if selection else self.gid.get().strip()
        if not gid:
            messagebox.showwarning(APP, "Selecione um jogo para remover o vínculo.")
            return

        profile = self.games.get(gid)
        game = self.catalog_games.get(gid, {})
        game_id = (profile or {}).get("game_id") or game.get("id")
        if not profile and not game_id:
            messagebox.showwarning(APP, "O jogo selecionado não possui vínculo neste host.")
            return
        if not messagebox.askyesno(APP, f"Deseja remover o vínculo de \"{(profile or {}).get('title') or game.get('title') or gid}\" deste computador? O jogo continuará no catálogo da plataforma."):
            return

        # Primeiro desabilita o vínculo remoto. Se a API falhar, preserva o perfil local.
        try:
            if game_id:
                if not self.access_token or not self.config_data.get("host_id"):
                    raise ValueError("Entre como administrador e configure o ID do host antes de remover um vínculo remoto.")
                cloud = self.config_data.get("cloud_url", "").rstrip("/")
                http(cloud + "/api/host-manager/catalog", "POST",
                     {"host_id": self.config_data["host_id"], "game_id": game_id,
                      "enabled": False}, self.auth_headers())

            if gid in self.games:
                del self.games[gid]
                ROOT.mkdir(parents=True, exist_ok=True)
                tmp = GAMES.with_suffix(".json.tmp")
                tmp.write_text(json.dumps({"games": self.games}, indent=2), encoding="utf-8")
                tmp.replace(GAMES)

            self.gid.set("")
            self.gtitle.set("")
            self.exe.set("")
            self.workdir.set("")
            self.args.set("")
            self.image.set("")
            self.refresh_games()
            messagebox.showinfo(APP, "Vínculo removido deste host. O jogo permanece no catálogo web.")
        except Exception as exc:
            messagebox.showerror(APP, "Não foi possível remover o vínculo. O perfil local foi preservado.\\n" + str(exc))
            self.refresh_games()

    def start_worker(self):
        if self.worker and self.worker.poll() is None:
            messagebox.showinfo(APP, "Host já está em execução.")
            return
        if not CONFIG.exists():
            self.save_host()
            if not CONFIG.exists():
                return
        exe = Path(sys.executable)
        try:
            self.worker = subprocess.Popen([str(exe), "--worker"], cwd=str(exe.parent),
                                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except Exception as e:
            messagebox.showerror(APP, "Não foi possível iniciar o host: " + str(e))
            return
        self.refresh_status()

    def stop_worker(self):
        if self.worker and self.worker.poll() is None:
            self.worker.terminate()
            self.worker = None
        self.refresh_status()

    def refresh_status(self):
        running = bool(self.worker and self.worker.poll() is None)
        if running:
            self.status_badge.configure(text="●  HOST ONLINE", bg="#163d36", fg="#7ce4bc")
            self.side_status.configure(text="●  Host em execução", fg=GREEN)
            self.stream_state.configure(text="HOST EM EXECUÇÃO", fg=GREEN)
            self.stream_info.configure(text="Agente local iniciado. Aguardando solicitações de sessão do painel web.")
            self.host_metric.configure(text="Em execução")
        else:
            self.status_badge.configure(text="●  HOST OFFLINE", bg="#392b28", fg="#f4bd83")
            self.side_status.configure(text="●  Host parado", fg="#f0bd73")
            self.stream_state.configure(text="HOST PARADO", fg="#f0bd73")
            self.stream_info.configure(text="O agente ainda não foi iniciado neste computador.")
            self.host_metric.configure(text="Parado")
        self.games_metric.configure(text=str(len(self.games)))
        self.auth_metric.configure(text="Conectada" if self.access_token else "Desconectada")
        self.network_metric.configure(text="Configurada" if self.config_data.get("cloud_url") and self.config_data.get("host_id") else "Pendente")

    def check_for_updates(self, show_dialog=True):
        if getattr(self, "update_busy", False):
            return
        if hasattr(self, "update_status"):
            self.update_status.configure(text="●  Consultando servidor de atualizações…", fg="#f0bd73")
        try:
            req = urllib.request.Request(
                "https://api.github.com/repos/jorgeestudos7-lang/gamehub-cloud/releases/latest",
                headers={"Accept": "application/vnd.github+json", "User-Agent": "SkyHub-Windows"})
            with urllib.request.urlopen(req, timeout=20) as response:
                release = json.loads(response.read().decode("utf-8"))
            tag = str(release.get("tag_name", ""))
            prefix = "skyhub-stream-v"
            if not tag.startswith(prefix):
                raise ValueError("Versão da central inválida.")
            latest = tag[len(prefix):]

            def ver(value):
                parts = value.split(".")
                if len(parts) != 3 or not all(part.isdigit() for part in parts):
                    raise ValueError("Formato de versão inválido.")
                return tuple(map(int, parts))

            if ver(latest) <= ver(APP_VERSION):
                self.update_status.configure(text="●  Servidor conectado · Aplicativo atualizado", fg=GREEN)
                if show_dialog:
                    messagebox.showinfo(APP, "O Sky Hub já está atualizado.\nVersão instalada: " + APP_VERSION)
                return

            self.update_status.configure(text="●  Nova versão " + latest + " disponível", fg=GREEN)
            if not messagebox.askyesno(
                APP, "Nova versão " + latest + " disponível (instalada: " + APP_VERSION +
                "). Deseja baixar e instalar agora?"):
                return

            assets = {asset.get("name"): asset.get("browser_download_url") for asset in release.get("assets", [])}
            installer_url = assets.get("SkyHub-Streaming-Host-Setup.exe")
            checksum_url = assets.get("SkyHub-Streaming-Host-Setup.exe.sha256")
            if not installer_url or not checksum_url:
                raise ValueError("A central não publicou o instalador e o checksum SHA-256.")

            self.update_busy = True
            panel = tk.Frame(self.content, bg=PANEL, padx=34, pady=30,
                             highlightthickness=1, highlightbackground=BORDER)
            panel.place(relx=0.035, rely=0.04, relwidth=0.93, relheight=0.88)
            panel.lift()
            tk.Label(panel, text="◈  SKY HUB  /  CENTRAL DE ATUALIZAÇÃO",
                     bg=PANEL, fg=ACCENT, font=("Segoe UI", 9, "bold")).pack(anchor="w")
            tk.Label(panel, text="Atualizando o sistema",
                     bg=PANEL, fg=TEXT, font=("Segoe UI", 23, "bold")).pack(anchor="w", pady=(14, 5))
            tk.Label(panel, text="Versão instalada " + APP_VERSION + "   →   Nova versão " + latest,
                     bg=PANEL, fg=GREEN, font=("Segoe UI", 10, "bold")).pack(anchor="w")
            status = tk.Label(panel, text="Preparando download seguro…", bg=PANEL, fg=MUTED,
                              font=("Segoe UI", 10), anchor="w")
            status.pack(fill="x", pady=(34, 12))
            progress = ttk.Progressbar(panel, mode="determinate", maximum=100)
            progress.pack(fill="x")
            percent = tk.Label(panel, text="0%", bg=PANEL, fg=TEXT, font=("Segoe UI", 10, "bold"))
            percent.pack(anchor="e", pady=(7, 0))
            detail = tk.Label(panel, text="O instalador será validado por SHA-256 antes de qualquer alteração.",
                              bg=PANEL, fg=MUTED, font=("Segoe UI", 9))
            detail.pack(anchor="w", pady=(20, 0))
            tk.Label(panel, text="Não desligue o computador durante a instalação.",
                     bg=PANEL, fg=MUTED, font=("Segoe UI", 8)).pack(anchor="w", side="bottom", pady=(24, 0))

            def ui_call(callback):
                try:
                    self.after(0, callback)
                except Exception:
                    pass

            def set_status(message, value=None):
                def update():
                    if not status.winfo_exists():
                        return
                    status.configure(text=message)
                    if value is not None:
                        progress.configure(value=max(0, min(100, value)))
                        percent.configure(text=str(max(0, min(100, int(value)))) + "%")
                ui_call(update)

            def worker():
                temp_path = None
                try:
                    def download(url, label, low, high):
                        set_status(label, low)
                        with urllib.request.urlopen(
                            urllib.request.Request(url, headers={"User-Agent": "SkyHub-Windows"}),
                            timeout=180) as response:
                            total = int(response.headers.get("Content-Length", "0") or 0)
                            chunks = []
                            received = 0
                            while True:
                                chunk = response.read(256 * 1024)
                                if not chunk:
                                    break
                                chunks.append(chunk)
                                received += len(chunk)
                                value = low + ((received / total) * (high - low) if total else 0)
                                if total:
                                    set_status(label + "  " + str(int(received * 100 / total)) + "%", value)
                        return b"".join(chunks)

                    checksum_data = download(checksum_url, "Baixando checksum de segurança…", 0, 5)
                    checksum = checksum_data.decode("ascii").strip().split()[0].lower()
                    data = download(installer_url, "Baixando instalador…", 5, 85)
                    set_status("Validando integridade SHA-256…", 90)
                    if hashlib.sha256(data).hexdigest() != checksum:
                        raise ValueError("Checksum SHA-256 inválido. Instalação cancelada.")

                    fd, temp_path = tempfile.mkstemp(prefix="SkyHub-Update-", suffix=".exe")
                    with os.fdopen(fd, "wb") as stream:
                        stream.write(data)
                    set_status("Download concluído e validado. Preparando instalação…", 100)

                    def install_and_restart():
                        try:
                            status.configure(text="Aguardando confirmação do Windows (UAC)…")
                            detail.configure(text="A tela do instalador mostrará o andamento da instalação. O Sky Hub será reaberto ao terminar.")
                            helper_path = Path(tempfile.gettempdir()) / ("SkyHub-Update-" + str(os.getpid()) + ".ps1")
                            app_path = Path(sys.executable).resolve()
                            helper = (
                                "param([int]$ParentPid, [string]$Installer, [string]$AppPath)\n"
                                "$ErrorActionPreference = 'Stop'\n"
                                "try {\n"
                                "  while (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 300 }\n"
                                "  $p = Start-Process -FilePath $Installer -ArgumentList '/SILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS' -Verb RunAs -Wait -PassThru\n"
                                "  if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 4) { throw ('Instalador finalizou com código ' + $p.ExitCode) }\n"
                                "  if (-not (Test-Path -LiteralPath $AppPath -PathType Leaf)) { throw ('Aplicativo atualizado não encontrado: ' + $AppPath) }\n"
                                "  Start-Process -FilePath $AppPath -WorkingDirectory (Split-Path -Parent $AppPath)\n"
                                "} catch {\n"
                                "  Add-Type -AssemblyName PresentationFramework\n"
                                "  [System.Windows.MessageBox]::Show(('A atualização falhou: ' + $_.Exception.Message), 'Sky Hub Games Cloud', 'OK', 'Error') | Out-Null\n"
                                "} finally { Remove-Item -LiteralPath $Installer -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue }\n"
                            )
                            helper_path.write_text(helper, encoding="utf-8-sig")
                            subprocess.Popen([
                                "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden",
                                "-File", str(helper_path), "-ParentPid", str(os.getpid()),
                                "-Installer", str(Path(temp_path).resolve()), "-AppPath", str(app_path)],
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                            self.destroy()
                            os._exit(0)
                        except Exception as exc:
                            self.update_busy = False
                            status.configure(text="Não foi possível iniciar o instalador: " + str(exc)[:160], fg=RED)
                            ttk.Button(panel, text="Fechar", command=panel.destroy).pack(anchor="e", pady=18)

                    ui_call(install_and_restart)
                except Exception as exc:
                    def failed(error=str(exc)):
                        self.update_busy = False
                        status.configure(text="Falha na atualização: " + error[:180], fg=RED)
                        status.configure(fg=RED)
                        detail.configure(text="Nenhum arquivo do aplicativo foi substituído. Corrija a conexão e tente novamente.")
                        ttk.Button(panel, text="Fechar", command=panel.destroy).pack(anchor="e", pady=18)
                        self.update_status.configure(text="●  Falha na atualização", fg=RED)
                    ui_call(failed)

            threading.Thread(target=worker, daemon=True).start()
        except Exception as exc:
            if hasattr(self, "update_status"):
                self.update_status.configure(text="●  Servidor de atualizações indisponível", fg=RED)
            if show_dialog:
                messagebox.showerror(APP, "Falha ao verificar atualização: " + str(exc))


if __name__ == "__main__":
    if "--worker" in sys.argv:
        from stream_host import main
        raise SystemExit(main())
    Manager().mainloop()
