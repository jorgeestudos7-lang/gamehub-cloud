#!/usr/bin/env python3
"""Sky Hub Host Manager — native CachyOS desktop control panel."""
from __future__ import annotations
import json, sqlite3, subprocess, sys
from pathlib import Path
from PySide6.QtCore import Qt
from PySide6.QtWidgets import (QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QFormLayout, QLineEdit, QPushButton, QLabel, QTabWidget, QMessageBox, QPlainTextEdit)
from supabase import create_client
import keyring

APP_DIR = Path.home() / ".local" / "share" / "skyhub-manager"
DB_PATH = APP_DIR / "manager.sqlite3"
SERVICE = "skyhub-communication.service"
KEYRING_SERVICE = "skyhub-manager"


class LocalStore:
    """SQLite stores non-secret settings and a small local audit trail only."""
    def __init__(self):
        APP_DIR.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(DB_PATH)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        self.db.execute("CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, event TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)")
        self.db.commit()

    def get(self, key, default=""):
        row = self.db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row[0] if row else default

    def set(self, key, value):
        self.db.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))
        self.db.commit()

    def log(self, event):
        self.db.execute("INSERT INTO audit(event) VALUES(?)", (event,))
        self.db.commit()


class Manager(QMainWindow):
    def __init__(self):
        super().__init__()
        self.store = LocalStore()
        self.client = None
        self.user = None
        self.setWindowTitle("Sky Hub • Gerenciador do Host")
        self.resize(1040, 700)
        self.setStyleSheet("""
            QMainWindow,QWidget { background:#101722; color:#e8eef7; font-size:14px; }
            QLineEdit,QPlainTextEdit { background:#192536; border:1px solid #34445a; border-radius:7px; padding:9px; color:#fff; }
            QPushButton { background:#2563eb; border:0; border-radius:7px; padding:10px 16px; color:white; font-weight:600; }
            QPushButton:hover { background:#1d4ed8; }
            QLabel#muted { color:#9aaabd; }
            QTabWidget::pane { border:1px solid #2b3b50; border-radius:8px; }
            QTabBar::tab { background:#192536; padding:12px 18px; margin:2px; }
            QTabBar::tab:selected { background:#25446b; }
        """)
        self.tabs = QTabWidget()
        self.setCentralWidget(self.tabs)
        self.build_connection_tab()
        self.build_settings_tab()
        self.build_audit_tab()
        self.refresh_service_state()

    def build_connection_tab(self):
        page = QWidget(); layout = QVBoxLayout(page); layout.setSpacing(16)
        layout.addWidget(QLabel("<h1>Central de Comunicação</h1>"))
        self.state = QLabel("Verificando serviço local…"); self.state.setObjectName("muted")
        layout.addWidget(self.state)
        self.details = QLabel("O gerenciador controla o serviço local de comunicação do host.")
        layout.addWidget(self.details)
        buttons = QHBoxLayout()
        self.start_btn = QPushButton("Iniciar comunicação")
        self.stop_btn = QPushButton("Encerrar comunicação")
        self.start_btn.clicked.connect(lambda: self.service_action("start"))
        self.stop_btn.clicked.connect(lambda: self.service_action("stop"))
        buttons.addWidget(self.start_btn); buttons.addWidget(self.stop_btn); buttons.addStretch()
        layout.addLayout(buttons)
        self.login_status = QLabel("Autenticação: não conectada")
        layout.addWidget(self.login_status)
        layout.addStretch()
        self.tabs.addTab(page, "Comunicação")

    def build_settings_tab(self):
        page = QWidget(); layout = QVBoxLayout(page)
        layout.addWidget(QLabel("<h1>Configurações do host</h1>"))
        form = QFormLayout()
        self.url = QLineEdit(self.store.get("supabase_url"))
        self.anon = QLineEdit(self.store.get("supabase_anon_key")); self.anon.setEchoMode(QLineEdit.Password)
        self.host_name = QLineEdit(self.store.get("host_name", "skyhub-host-01"))
        self.url.setPlaceholderText("https://seu-projeto.supabase.co")
        self.anon.setPlaceholderText("Chave publishable/anon do Supabase")
        form.addRow("URL Supabase", self.url); form.addRow("Chave pública", self.anon); form.addRow("Nome deste host", self.host_name)
        layout.addLayout(form)
        save = QPushButton("Salvar configurações locais"); save.clicked.connect(self.save_settings)
        layout.addWidget(save)
        layout.addWidget(QLabel("<h2>Autenticação administrativa</h2>"))
        self.email = QLineEdit(); self.email.setPlaceholderText("E-mail do administrador")
        self.password = QLineEdit(); self.password.setPlaceholderText("Senha da conta"); self.password.setEchoMode(QLineEdit.Password)
        layout.addWidget(self.email); layout.addWidget(self.password)
        login = QPushButton("Entrar com e-mail"); login.clicked.connect(self.login)
        logout = QPushButton("Sair"); logout.clicked.connect(self.logout)
        row=QHBoxLayout(); row.addWidget(login); row.addWidget(logout); layout.addLayout(row)
        layout.addWidget(QLabel("A autenticação é validada no Supabase. A senha não é gravada. O token de renovação, quando emitido, fica no chaveiro seguro do sistema."))
        layout.addStretch()
        self.tabs.addTab(page, "Configurações")

    def build_audit_tab(self):
        page=QWidget(); layout=QVBoxLayout(page)
        layout.addWidget(QLabel("<h1>Histórico local</h1>"))
        self.audit=QPlainTextEdit(); self.audit.setReadOnly(True); layout.addWidget(self.audit)
        self.tabs.addTab(page,"Atividades")
        self.refresh_audit()

    def save_settings(self):
        self.store.set("supabase_url", self.url.text().strip())
        self.store.set("supabase_anon_key", self.anon.text().strip())
        self.store.set("host_name", self.host_name.text().strip())
        self.store.log("Configurações locais atualizadas")
        QMessageBox.information(self,"Salvo","Configurações salvas no banco local SQLite.")

    def login(self):
        url=self.url.text().strip(); key=self.anon.text().strip()
        if not url or not key or not self.email.text().strip() or not self.password.text():
            QMessageBox.warning(self,"Dados necessários","Informe URL, chave pública, e-mail e senha."); return
        try:
            self.client=create_client(url,key)
            result=self.client.auth.sign_in_with_password({"email":self.email.text().strip(),"password":self.password.text()})
            user=result.user
            metadata=getattr(user,"app_metadata",{}) or {}
            if metadata.get("role") != "admin":
                self.client.auth.sign_out(); raise RuntimeError("Esta conta não possui a função administrativa.")
            if result.session and result.session.refresh_token:
                keyring.set_password(KEYRING_SERVICE,"refresh_token",result.session.refresh_token)
            self.user=user
            self.login_status.setText("Autenticado: "+(user.email or "administrador"))
            self.store.log("Login administrativo: "+(user.email or "e-mail não informado"))
            self.refresh_audit()
            QMessageBox.information(self,"Autenticado","Acesso administrativo confirmado.")
        except Exception as exc:
            QMessageBox.critical(self,"Falha na autenticação",str(exc))

    def logout(self):
        try:
            if self.client: self.client.auth.sign_out()
        except Exception: pass
        keyring.delete_password(KEYRING_SERVICE,"refresh_token") if keyring.get_password(KEYRING_SERVICE,"refresh_token") else None
        self.client=None; self.user=None
        self.login_status.setText("Autenticação: não conectada")
        self.store.log("Logout administrativo"); self.refresh_audit()

    def service_action(self, action):
        if not self.user:
            QMessageBox.warning(self,"Autenticação necessária","Entre com uma conta administradora antes de controlar a comunicação."); return
        # Only controls the dedicated unprivileged user service; never invokes a shell or sudo.
        try:
            result=subprocess.run(["systemctl","--user",action,SERVICE],capture_output=True,text=True,timeout=15,check=False)
            if result.returncode:
                raise RuntimeError((result.stderr or result.stdout or "Serviço não instalado.").strip())
            self.store.log("Solicitado systemctl --user "+action+" "+SERVICE)
            self.refresh_service_state(); self.refresh_audit()
        except Exception as exc:
            QMessageBox.warning(self,"Não foi possível alterar a conexão",f"{exc}\n\nO serviço de comunicação precisa ser instalado e configurado antes de poder ser iniciado.")

    def refresh_service_state(self):
        try:
            r=subprocess.run(["systemctl","--user","is-active",SERVICE],capture_output=True,text=True,timeout=5,check=False)
            active=r.stdout.strip()=="active"
            self.state.setText("● Comunicação local ativa" if active else "○ Comunicação local parada")
            self.state.setStyleSheet("color:#4ade80;font-size:20px;font-weight:600" if active else "color:#fbbf24;font-size:20px;font-weight:600")
            self.stop_btn.setEnabled(active); self.start_btn.setEnabled(not active)
        except Exception:
            self.state.setText("Estado do serviço indisponível")

    def refresh_audit(self):
        rows=self.store.db.execute("SELECT created_at,event FROM audit ORDER BY id DESC LIMIT 100").fetchall()
        self.audit.setPlainText("\n".join(f"[{when}] {event}" for when,event in rows))


def main():
    app=QApplication(sys.argv)
    window=Manager(); window.show()
    sys.exit(app.exec())

if __name__=="__main__": main()
