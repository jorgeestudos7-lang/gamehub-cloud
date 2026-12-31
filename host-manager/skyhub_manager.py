#!/usr/bin/env python3
"""Sky Hub Host Manager: native CachyOS administration desktop."""
from __future__ import annotations
import datetime, json, os, shutil, sqlite3, subprocess, sys, time, urllib.request
from pathlib import Path
from PySide6.QtCore import QTimer, Qt
from PySide6.QtWidgets import (QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QFormLayout, QLineEdit, QPushButton, QLabel, QTabWidget, QMessageBox, QPlainTextEdit,
    QTableWidget, QTableWidgetItem, QHeaderView, QDialog, QDialogButtonBox, QSpinBox,
    QCheckBox, QGroupBox, QInputDialog)
from supabase import create_client
import keyring
try:
    import psutil
except ImportError:
    psutil = None

APP_DIR = Path(os.environ.get("XDG_DATA_HOME", str(Path.home()/".local"/"share")))/"skyhub-manager"
DB_PATH = APP_DIR/"manager.sqlite3"
REGISTRY_PATH = APP_DIR/"games.json"
SERVICE = "skyhub-communication.service"
KEYRING_SERVICE = "skyhub-manager"


class Store:
    def __init__(self):
        APP_DIR.mkdir(parents=True, exist_ok=True)
        self.db=sqlite3.connect(DB_PATH)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)")
        self.db.execute("CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,event TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP)")
        self.db.execute("""CREATE TABLE IF NOT EXISTS games(
          game_id TEXT PRIMARY KEY,title TEXT NOT NULL,executable TEXT NOT NULL,working_directory TEXT NOT NULL,
          args_json TEXT NOT NULL DEFAULT '[]',enabled INTEGER NOT NULL DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)""")
        self.db.commit()
    def get(self,k,d=""):
        r=self.db.execute("SELECT value FROM settings WHERE key=?",(k,)).fetchone(); return r[0] if r else d
    def set(self,k,v):
        self.db.execute("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",(k,v)); self.db.commit()
    def log(self,e):
        self.db.execute("INSERT INTO audit(event) VALUES(?)",(e,)); self.db.commit()
    def games(self): return self.db.execute("SELECT game_id,title,executable,working_directory,args_json,enabled FROM games ORDER BY title").fetchall()


class GameDialog(QDialog):
    def __init__(self,parent=None,game=None):
        super().__init__(parent); self.setWindowTitle("Perfil de jogo"); self.resize(520,300)
        form=QFormLayout(self)
        self.gid=QLineEdit(game[0] if game else "")
        self.title=QLineEdit(game[1] if game else "")
        self.exe=QLineEdit(game[2] if game else "")
        self.cwd=QLineEdit(game[3] if game else "")
        self.args=QLineEdit(game[4] if game else "[]")
        self.enabled=QCheckBox("Perfil habilitado"); self.enabled.setChecked(bool(game[5]) if game else False)
        form.addRow("ID interno",self.gid); form.addRow("Nome",self.title); form.addRow("Executável absoluto",self.exe)
        form.addRow("Diretório de trabalho",self.cwd); form.addRow("Argumentos JSON",self.args); form.addRow("",self.enabled)
        buttons=QDialogButtonBox(QDialogButtonBox.Save|QDialogButtonBox.Cancel); buttons.accepted.connect(self.accept); buttons.rejected.connect(self.reject); form.addRow(buttons)
    def value(self):
        try: args=json.loads(self.args.text())
        except Exception: raise ValueError("Argumentos devem ser uma lista JSON válida.")
        if not isinstance(args,list) or not all(isinstance(x,str) for x in args): raise ValueError("Argumentos devem ser uma lista JSON de textos.")
        gid=self.gid.text().strip()
        if not gid or len(gid)>80 or not all(c.isalnum() or c in "-_" for c in gid): raise ValueError("ID inválido: use letras, números, hífen e sublinhado.")
        if not self.title.text().strip() or not self.exe.text().startswith("/") or not self.cwd.text().startswith("/"): raise ValueError("Informe nome e caminhos absolutos.")
        return (gid,self.title.text().strip(),self.exe.text().strip(),self.cwd.text().strip(),json.dumps(args),int(self.enabled.isChecked()))


class Manager(QMainWindow):
    def __init__(self):
        super().__init__(); self.store=Store(); self.client=None; self.user=None; self.access_token=None
        self.setWindowTitle("Sky Hub Host Manager"); self.resize(1180,780)
        self.setStyleSheet("""
        QMainWindow,QWidget{background:#101722;color:#e8eef7;font-size:13px}
        QLineEdit,QPlainTextEdit,QTableWidget,QSpinBox{background:#192536;border:1px solid #34445a;border-radius:6px;padding:7px;color:#fff}
        QPushButton{background:#2563eb;border:0;border-radius:7px;padding:9px 14px;color:white;font-weight:600}
        QPushButton:hover{background:#1d4ed8} QPushButton:disabled{background:#435064;color:#aab4c2}
        QTabWidget::pane{border:1px solid #2b3b50;border-radius:8px}
        QTabBar::tab{background:#192536;padding:12px 18px;margin:2px}
        QTabBar::tab:selected{background:#25446b}
        QHeaderView::section{background:#243449;color:#e8eef7;padding:7px;border:0}
        QGroupBox{border:1px solid #34445a;border-radius:8px;margin-top:12px;padding:12px}
        QGroupBox::title{subcontrol-origin:margin;left:10px;padding:0 5px}
        """)
        self.tabs=QTabWidget(); self.setCentralWidget(self.tabs)
        self.build_overview(); self.build_communication(); self.build_games(); self.build_sessions(); self.build_users(); self.build_settings(); self.build_audit()
        self.timer=QTimer(self); self.timer.timeout.connect(self.refresh_overview); self.timer.start(5000)
        self.remote_timer=QTimer(self); self.remote_timer.timeout.connect(self.refresh_remote_status); self.remote_timer.start(15000)
        self.refresh_overview(); self.refresh_remote_status(); self.refresh_games(); self.refresh_audit()

    def heading(self,text):
        l=QLabel("<h1>"+text+"</h1>"); return l
    def build_overview(self):
        p=QWidget(); v=QVBoxLayout(p); v.addWidget(self.heading("Visão geral do host"))
        self.host_summary=QLabel("Carregando informações…"); self.host_summary.setStyleSheet("font-size:18px;padding:12px")
        v.addWidget(self.host_summary)
        self.metrics=QLabel(); self.metrics.setStyleSheet("font-size:15px;padding:16px;background:#192536;border-radius:8px")
        v.addWidget(self.metrics)
        self.overview_auth=QLabel("Administrador: não autenticado"); v.addWidget(self.overview_auth); v.addStretch()
        self.tabs.addTab(p,"Visão geral")
    def build_communication(self):
        p=QWidget(); v=QVBoxLayout(p); v.addWidget(self.heading("Central de Comunicação"))
        self.comm_state=QLabel("Verificando serviço…"); self.comm_state.setStyleSheet("font-size:22px;font-weight:700;padding:16px")
        v.addWidget(self.comm_state)
        v.addWidget(QLabel("Agente HTTPS de saída para a Vercel. O estado remoto é confirmado pelo heartbeat, não apenas pelo serviço local."))
        row=QHBoxLayout(); self.start_btn=QPushButton("Iniciar comunicação"); self.stop_btn=QPushButton("Encerrar comunicação")
        self.start_btn.clicked.connect(lambda:self.service_action("start")); self.stop_btn.clicked.connect(lambda:self.service_action("stop"))
        row.addWidget(self.start_btn); row.addWidget(self.stop_btn); row.addStretch(); v.addLayout(row)
        self.comm_info=QLabel("Estado local não significa, por si só, que o host esteja conectado à nuvem."); v.addWidget(self.comm_info)
        v.addStretch(); self.tabs.addTab(p,"Comunicação")
    def build_games(self):
        p=QWidget(); v=QVBoxLayout(p); v.addWidget(self.heading("Biblioteca local de jogos"))
        v.addWidget(QLabel("Cadastre perfis locais autorizados. O executável e o diretório precisam estar dentro da raiz de jogos configurada no host-agent."))
        self.game_table=QTableWidget(0,5); self.game_table.setHorizontalHeaderLabels(["ID","Jogo","Executável","Ativo","Validação"])
        self.game_table.horizontalHeader().setSectionResizeMode(2,QHeaderView.Stretch)
        v.addWidget(self.game_table)
        row=QHBoxLayout()
        for label,fn in [("Adicionar",self.add_game),("Editar",self.edit_game),("Remover",self.delete_game),("Exportar games.json",self.export_games)]:
            b=QPushButton(label); b.clicked.connect(fn); row.addWidget(b)
        row.addStretch(); v.addLayout(row); self.tabs.addTab(p,"Jogos")
    def build_sessions(self):
        p=QWidget(); v=QVBoxLayout(p); v.addWidget(self.heading("Sessões na plataforma"))
        v.addWidget(QLabel("Consulta de sessões no Supabase. Ações de encerramento e cobrança dependem da integração segura do agente e do backend."))
        self.session_table=QTableWidget(0,6); self.session_table.setHorizontalHeaderLabels(["Solicitada","Jogador","Jogo","Estado","Host","Início"])
        self.session_table.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch); v.addWidget(self.session_table)
        row=QHBoxLayout(); b=QPushButton("Atualizar sessões"); b.clicked.connect(self.refresh_sessions); row.addWidget(b)
        stop=QPushButton("Encerrar sessão selecionada"); stop.clicked.connect(self.stop_selected_session); row.addWidget(stop); row.addStretch(); v.addLayout(row)
        self.tabs.addTab(p,"Sessões")
    def build_users(self):
        p=QWidget(); v=QVBoxLayout(p); v.addWidget(self.heading("Usuários e carteira"))
        v.addWidget(QLabel("Consulte contas e faça ajustes auditados de créditos. O saldo nunca pode ficar negativo."))
        self.user_table=QTableWidget(0,5); self.user_table.setHorizontalHeaderLabels(["Nome","E-mail","Saldo (R$)","Administrador","ID"])
        self.user_table.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch); v.addWidget(self.user_table)
        row=QHBoxLayout(); refresh=QPushButton("Atualizar usuários"); refresh.clicked.connect(self.refresh_users); row.addWidget(refresh)
        adjust=QPushButton("Adicionar / descontar créditos"); adjust.clicked.connect(self.adjust_selected_user); row.addWidget(adjust); row.addStretch(); v.addLayout(row)
        self.tabs.addTab(p,"Usuários")
    def refresh_users(self):
        if not self.client or not self.user: return
        try:
            users=self.client.table("profiles").select("id,email,display_name,wallet_balance_cents,is_admin").order("created_at",desc=True).limit(500).execute().data or []
            self.user_table.setRowCount(len(users))
            for i,u in enumerate(users):
                vals=[u.get("display_name") or "",u.get("email") or "",f'{(u.get("wallet_balance_cents") or 0)/100:.2f}',"Sim" if u.get("is_admin") else "Não",u.get("id","")]
                for j,val in enumerate(vals): self.user_table.setItem(i,j,QTableWidgetItem(str(val)))
        except Exception as e: QMessageBox.warning(self,"Consulta de usuários",str(e))
    def adjust_selected_user(self):
        if not self.client or not self.user: QMessageBox.warning(self,"Login necessário","Entre como administrador."); return
        row=self.user_table.currentRow()
        if row<0: QMessageBox.information(self,"Selecione","Selecione um usuário."); return
        uid=self.user_table.item(row,4).text(); email=self.user_table.item(row,1).text()
        amount,ok=QInputDialog.getDouble(self,"Ajustar carteira","Valor em reais (positivo adiciona, negativo desconta):",0.0,-1000000,1000000,2)
        if not ok or round(amount*100)==0: return
        reason,ok=QInputDialog.getText(self,"Motivo do ajuste","Informe o motivo (obrigatório):")
        if not ok or len(reason.strip())<3: QMessageBox.warning(self,"Motivo inválido","Informe pelo menos 3 caracteres."); return
        try:
            self.client.rpc("admin_adjust_wallet",{"p_user_id":uid,"p_amount_cents":round(amount*100),"p_description":reason.strip()}).execute()
            self.store.log(f"Ajuste de carteira para {email}: R$ {amount:.2f}"); self.refresh_users(); self.refresh_audit()
            QMessageBox.information(self,"Concluído","Ajuste de carteira realizado e registrado.")
        except Exception as e: QMessageBox.critical(self,"Falha no ajuste",str(e))
    def stop_selected_session(self):
        if not self.client or not self.user: QMessageBox.warning(self,"Login necessário","Entre como administrador."); return
        row=self.session_table.currentRow()
        if row<0: QMessageBox.information(self,"Selecione","Selecione uma sessão."); return
        item=self.session_table.item(row,0); session_id=item.data(Qt.UserRole) if item else None
        if not session_id: QMessageBox.warning(self,"Sessão","Não foi possível identificar a sessão selecionada."); return
        reason,ok=QInputDialog.getText(self,"Encerrar sessão","Motivo do encerramento:")
        if not ok or len(reason.strip())<3: return
        if QMessageBox.question(self,"Confirmar","Solicitar encerramento desta sessão?")!=QMessageBox.Yes: return
        try:
            session=self.client.auth.get_session()
            token=getattr(session,"access_token",None) or self.access_token
            if not token: raise RuntimeError("Sessão administrativa expirada. Entre novamente.")
            url=self.store.get("cloud_url","https://gamehub-cloud.vercel.app").rstrip("/")+"/api/admin/sessions/"+str(session_id)+"/stop"
            req=urllib.request.Request(url,data=json.dumps({"reason":reason.strip()}).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"},method="POST")
            with urllib.request.urlopen(req,timeout=20) as response: result=json.loads(response.read().decode("utf-8"))
            self.store.log("Solicitado encerramento remoto de sessão "+str(session_id)); self.refresh_sessions(); self.refresh_audit(); self.refresh_remote_status()
            QMessageBox.information(self,"Solicitação enviada","Pedido enviado à Vercel. Fila do host: "+("comando enfileirado." if result.get("command_queued") else "nenhum host atribuído à sessão."))
        except Exception as e: QMessageBox.critical(self,"Falha ao encerrar",str(e))
    def build_settings(self):
        p=QWidget(); v=QVBoxLayout(p); v.addWidget(self.heading("Configurações e autenticação"))
        form=QFormLayout()
        self.url=QLineEdit(self.store.get("supabase_url")); self.key=QLineEdit(self.store.get("supabase_anon_key")); self.key.setEchoMode(QLineEdit.Password)
        self.host=QLineEdit(self.store.get("host_name","skyhub-host-01")); self.root=QLineEdit(self.store.get("games_root","/srv/skyhub/games"))
        self.cloud_url=QLineEdit(self.store.get("cloud_url","https://gamehub-cloud.vercel.app"))
        self.agent_host_id=QLineEdit(self.store.get("agent_host_id",""))
        self.agent_token=QLineEdit(); self.agent_token.setEchoMode(QLineEdit.Password); self.agent_token.setPlaceholderText("Cole o token gerado no painel web")
        form.addRow("URL Supabase",self.url); form.addRow("Chave publishable",self.key); form.addRow("Identificação do host",self.host); form.addRow("Raiz dos jogos",self.root)
        form.addRow("URL da Vercel",self.cloud_url); form.addRow("ID do host pareado",self.agent_host_id); form.addRow("Token de pareamento",self.agent_token); v.addLayout(form)
        v.addWidget(QLabel("O token fica em arquivo local com permissão 600; não é enviado ao SQLite nem exibido em texto."))
        save=QPushButton("Salvar configurações"); save.clicked.connect(self.save_settings); v.addWidget(save,alignment=Qt.AlignLeft)
        v.addWidget(QLabel("<h2>Conta administrativa</h2>"))
        self.email=QLineEdit(); self.email.setPlaceholderText("E-mail"); self.password=QLineEdit(); self.password.setPlaceholderText("Senha"); self.password.setEchoMode(QLineEdit.Password)
        v.addWidget(self.email); v.addWidget(self.password)
        row=QHBoxLayout(); login=QPushButton("Entrar"); login.clicked.connect(self.login); logout=QPushButton("Sair"); logout.clicked.connect(self.logout)
        row.addWidget(login); row.addWidget(logout); row.addStretch(); v.addLayout(row)
        self.auth_status=QLabel("Não autenticado"); v.addWidget(self.auth_status)
        v.addWidget(QLabel("A senha nunca é salva. O login exige app_metadata.role=admin. Use somente chave publishable/anon, nunca service_role."))
        v.addStretch(); self.tabs.addTab(p,"Configurações")
    def build_audit(self):
        p=QWidget(); v=QVBoxLayout(p); v.addWidget(self.heading("Histórico e auditoria"))
        self.audit=QPlainTextEdit(); self.audit.setReadOnly(True); v.addWidget(self.audit); self.tabs.addTab(p,"Atividades")
    def save_settings(self):
        for k,w in [("supabase_url",self.url),("supabase_anon_key",self.key),("host_name",self.host),("games_root",self.root),("cloud_url",self.cloud_url),("agent_host_id",self.agent_host_id)]: self.store.set(k,w.text().strip())
        config_dir=Path.home()/".config"/"skyhub"; config_dir.mkdir(parents=True,exist_ok=True)
        config_path=config_dir/"agent.json"
        existing={}
        try: existing=json.loads(config_path.read_text(encoding="utf-8"))
        except Exception: pass
        token=self.agent_token.text().strip() or existing.get("host_token","")
        host_id=self.agent_host_id.text().strip()
        if bool(token) != bool(host_id):
            QMessageBox.warning(self,"Pareamento incompleto","Informe juntos o ID do host e o token. Para salvar outras configurações, preencha ambos ou deixe ambos vazios."); return
        agent_config={"games_root":self.root.text().strip() or "/srv/skyhub/games","registry":"/etc/skyhub/games.json","cloud_url":self.cloud_url.text().strip().rstrip("/"),"host_id":host_id,"host_token":token}
        if host_id and not agent_config["cloud_url"].startswith("https://"):
            QMessageBox.warning(self,"URL inválida","A URL da Vercel deve usar HTTPS."); return
        config_path.write_text(json.dumps(agent_config,indent=2)+"\n",encoding="utf-8"); os.chmod(config_path,0o600)
        self.agent_token.clear()
        self.store.log("Configurações locais atualizadas; arquivo de pareamento protegido em "+str(config_path)); self.refresh_audit()
        QMessageBox.information(self,"Salvo","Configurações gravadas. O token foi armazenado em arquivo local protegido. Reinicie a comunicação para aplicar o pareamento.")
    def login(self):
        if not all([self.url.text().strip(),self.key.text().strip(),self.email.text().strip(),self.password.text()]):
            QMessageBox.warning(self,"Dados necessários","Preencha URL, chave pública, e-mail e senha."); return
        try:
            self.client=create_client(self.url.text().strip(),self.key.text().strip())
            result=self.client.auth.sign_in_with_password({"email":self.email.text().strip(),"password":self.password.text()})
            if (getattr(result.user,"app_metadata",{}) or {}).get("role")!="admin":
                self.client.auth.sign_out(); self.client=None; raise RuntimeError("A conta não possui permissão administrativa.")
            self.user=result.user
            self.access_token=result.session.access_token if result.session else None
            self.refresh_users()
            try:
                if result.session and result.session.refresh_token: keyring.set_password(KEYRING_SERVICE,"refresh_token",result.session.refresh_token)
            except Exception: pass
            self.password.clear(); self.auth_status.setText("Autenticado: "+(self.user.email or "administrador"))
            self.overview_auth.setText("Administrador: "+(self.user.email or "autenticado"))
            self.store.log("Login administrativo: "+(self.user.email or "sem e-mail")); self.refresh_audit(); self.refresh_sessions(); self.refresh_remote_status()
            QMessageBox.information(self,"Acesso autorizado","Login administrativo realizado.")
        except Exception as e: QMessageBox.critical(self,"Falha no login",str(e))
    def logout(self):
        try:
            if self.client: self.client.auth.sign_out()
        except Exception: pass
        try: keyring.delete_password(KEYRING_SERVICE,"refresh_token")
        except Exception: pass
        self.client=None; self.user=None; self.access_token=None; self.auth_status.setText("Não autenticado"); self.overview_auth.setText("Administrador: não autenticado")
        self.store.log("Logout administrativo"); self.refresh_audit()
    def service_action(self,action):
        if not self.user:
            QMessageBox.warning(self,"Autenticação necessária","Entre como administrador antes de controlar o serviço."); return
        if action=="stop" and QMessageBox.question(self,"Confirmar desconexão","Deseja encerrar o serviço local de comunicação?")!=QMessageBox.Yes: return
        try:
            r=subprocess.run(["systemctl","--user",action,SERVICE],capture_output=True,text=True,timeout=15,check=False)
            if r.returncode: raise RuntimeError((r.stderr or r.stdout or "Serviço não disponível").strip())
            self.store.log("systemctl --user "+action+" "+SERVICE); self.refresh_overview(); self.refresh_remote_status(); self.refresh_audit()
        except Exception as e: QMessageBox.warning(self,"Falha no serviço",str(e)+"\nConfirme se o daemon foi instalado.")
    def service_active(self):
        try:
            r=subprocess.run(["systemctl","--user","is-active",SERVICE],capture_output=True,text=True,timeout=4,check=False)
            return r.stdout.strip()=="active"
        except Exception: return False
    def refresh_overview(self):
        active=self.service_active()
        self.comm_state.setText("● Serviço local ativo" if active else "○ Serviço local parado")
        self.comm_state.setStyleSheet("font-size:22px;font-weight:700;padding:16px;color:" + ("#4ade80" if active else "#fbbf24"))
        self.start_btn.setEnabled(not active); self.stop_btn.setEnabled(active)
        self.host_summary.setText("Host: "+self.store.get("host_name","skyhub-host-01")+"    •    CachyOS/Linux")
        if psutil:
            cpu=psutil.cpu_percent(interval=None); mem=psutil.virtual_memory(); disk=psutil.disk_usage("/")
            self.metrics.setText(f"CPU: {cpu:.0f}%     RAM: {mem.percent:.0f}% ({mem.used//(1024**3)} / {mem.total//(1024**3)} GB)     Disco /: {disk.percent:.0f}%")
        else: self.metrics.setText("Instale psutil para exibir métricas de CPU, RAM e disco.")
    def refresh_remote_status(self):
        if not self.service_active():
            self.comm_info.setText("Comunicação remota parada. Inicie o serviço para conectar à Vercel.")
            return
        config_path=Path.home()/".config"/"skyhub"/"agent.json"
        try: config=json.loads(config_path.read_text(encoding="utf-8"))
        except Exception:
            self.comm_info.setText("Serviço local ativo, mas a configuração de pareamento não foi encontrada.")
            return
        host_id=config.get("host_id")
        if not host_id or not config.get("host_token"):
            self.comm_info.setText("Serviço local ativo, mas este computador ainda não foi pareado no painel web.")
            return
        if not self.client or not self.user:
            self.comm_info.setText("Agente em execução. Entre como administrador para consultar o último heartbeat remoto.")
            return
        try:
            rows=self.client.table("hosts").select("id,name,status,last_heartbeat_at").eq("id",host_id).limit(1).execute().data or []
            if not rows:
                self.comm_info.setText("Credencial local configurada, mas o host não foi localizado no Supabase.")
                return
            host=rows[0]; stamp=host.get("last_heartbeat_at")
            if not stamp:
                self.comm_info.setText("Host cadastrado: "+host.get("name","")+" • aguardando primeiro heartbeat.")
                return
            age=time.time()-datetime.datetime.fromisoformat(stamp.replace("Z","+00:00")).timestamp()
            if age <= 45:
                self.comm_info.setText("CONECTADO À VERCEL • "+host.get("name","")+" • estado: "+host.get("status","unknown")+" • heartbeat há "+str(max(0,int(age)))+" s")
            else:
                self.comm_info.setText("SEM HEARTBEAT RECENTE • último contato há "+str(int(age))+" s. Verifique rede, token e logs do serviço.")
        except Exception as e:
            self.comm_info.setText("Não foi possível consultar o estado remoto: "+str(e))

    def refresh_games(self):
        games=self.store.games(); self.game_table.setRowCount(len(games)); root=Path(self.store.get("games_root","/srv/skyhub/games")).resolve()
        for i,g in enumerate(games):
            gid,title,exe,cwd,args,enabled=g
            for j,val in enumerate([gid,title,exe,"Sim" if enabled else "Não"]): self.game_table.setItem(i,j,QTableWidgetItem(str(val)))
            valid=False
            try: valid=Path(exe).resolve().is_relative_to(root) and Path(exe).is_file() and os.access(exe,os.X_OK) and Path(cwd).resolve().is_relative_to(root) and Path(cwd).is_dir()
            except Exception: pass
            self.game_table.setItem(i,4,QTableWidgetItem("Pronto" if valid and enabled else ("Desabilitado" if not enabled else "Revisar caminhos/permissões")))
    def selected_game(self):
        row=self.game_table.currentRow()
        if row<0: return None
        gid=self.game_table.item(row,0).text()
        return next((g for g in self.store.games() if g[0]==gid),None)
    def add_game(self):
        d=GameDialog(self)
        if d.exec()==QDialog.Accepted:
            try:
                g=d.value(); self.store.db.execute("INSERT INTO games(game_id,title,executable,working_directory,args_json,enabled) VALUES(?,?,?,?,?,?)",g); self.store.db.commit()
                self.store.log("Perfil de jogo criado: "+g[0]); self.refresh_games(); self.refresh_audit()
            except Exception as e: QMessageBox.warning(self,"Não foi possível salvar",str(e))
    def edit_game(self):
        g=self.selected_game()
        if not g: QMessageBox.information(self,"Selecione","Selecione um jogo."); return
        d=GameDialog(self,g)
        if d.exec()==QDialog.Accepted:
            try:
                n=d.value(); self.store.db.execute("UPDATE games SET game_id=?,title=?,executable=?,working_directory=?,args_json=?,enabled=?,updated_at=CURRENT_TIMESTAMP WHERE game_id=?",(*n,g[0])); self.store.db.commit()
                self.store.log("Perfil de jogo atualizado: "+g[0]); self.refresh_games(); self.refresh_audit()
            except Exception as e: QMessageBox.warning(self,"Erro",str(e))
    def delete_game(self):
        g=self.selected_game()
        if g and QMessageBox.question(self,"Remover perfil","Remover "+g[1]+" da configuração local?")==QMessageBox.Yes:
            self.store.db.execute("DELETE FROM games WHERE game_id=?",(g[0],)); self.store.db.commit(); self.store.log("Perfil removido: "+g[0]); self.refresh_games(); self.refresh_audit()
    def export_games(self):
        root=Path(self.store.get("games_root","/srv/skyhub/games")).resolve(); games={}
        for gid,title,exe,cwd,args,enabled in self.store.games():
            try: parsed=json.loads(args)
            except Exception: parsed=[]
            games[gid]={"enabled":bool(enabled),"executable":exe,"args":parsed,"working_directory":cwd,"title":title}
        REGISTRY_PATH.write_text(json.dumps({"games_root":str(root),"games":games},indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
        self.store.log("Registro local exportado para "+str(REGISTRY_PATH)); self.refresh_audit()
        QMessageBox.information(self,"Exportado","Arquivo criado em:\n"+str(REGISTRY_PATH)+"\n\nCopie-o para o caminho configurado pelo agente após revisar as permissões.")
    def refresh_sessions(self):
        if not self.client or not self.user: return
        try:
            sessions=self.client.table("game_sessions").select("id,user_id,game_id,host_id,status,requested_at,started_at").order("requested_at",desc=True).limit(100).execute().data or []
            uids=list({x["user_id"] for x in sessions if x.get("user_id")}); gids=list({x["game_id"] for x in sessions if x.get("game_id")})
            users={x["id"]:x for x in (self.client.table("profiles").select("id,email,display_name").in_("id",uids).execute().data or [])} if uids else {}
            games={x["id"]:x for x in (self.client.table("games").select("id,title").in_("id",gids).execute().data or [])} if gids else {}
            self.session_table.setRowCount(len(sessions))
            for i,s in enumerate(sessions):
                u=users.get(s.get("user_id"),{}); g=games.get(s.get("game_id"),{})
                vals=[s.get("requested_at",""),u.get("email") or u.get("display_name",""),g.get("title",""),s.get("status",""),s.get("host_id",""),s.get("started_at","")]
                for j,val in enumerate(vals): self.session_table.setItem(i,j,QTableWidgetItem(str(val or "")))
                if self.session_table.item(i,0): self.session_table.item(i,0).setData(Qt.UserRole,s.get("id"))
        except Exception as e: QMessageBox.warning(self,"Consulta de sessões",str(e))
    def refresh_audit(self):
        rows=self.store.db.execute("SELECT created_at,event FROM audit ORDER BY id DESC LIMIT 200").fetchall()
        self.audit.setPlainText("\n".join(f"[{a}] {b}" for a,b in rows))


def main():
    app=QApplication(sys.argv); w=Manager(); w.show(); sys.exit(app.exec())
if __name__=="__main__": main()
