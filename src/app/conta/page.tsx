"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type AccountUser = { id: string; email?: string; user_metadata?: Record<string, unknown> };

export default function AccountPage() {
  const supabase = createClient();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [user, setUser] = useState<AccountUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active) setUser(data.user as AccountUser | null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user as AccountUser | null);
    });
    const params = new URLSearchParams(window.location.search);
    if (params.get("confirmado") === "1") setMessage("E-mail confirmado! Agora você já pode entrar na sua conta.");
    if (params.get("erro") === "confirmacao") setMessage("Não foi possível confirmar o e-mail. Solicite um novo cadastro ou confira se o link ainda está válido.");
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();

    if (mode === "signup") {
      if (password.length < 8) {
        setBusy(false);
        setMessage("Use uma senha com pelo menos 8 caracteres.");
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: displayName.trim() ? { display_name: displayName.trim() } : {},
          emailRedirectTo: window.location.origin + "/auth/confirm?next=%2Fconta",
        },
      });
      setBusy(false);
      if (error) { setMessage("Não foi possível criar a conta: " + error.message); return; }
      if (data.session && data.user) {
        setUser(data.user as AccountUser);
        setMessage("Conta criada e acesso iniciado com sucesso.");
      } else {
        setMode("login");
        setPassword("");
        setMessage("Cadastro iniciado! Enviamos um e-mail de confirmação. Abra a mensagem e confirme seu endereço antes de entrar. Confira também o spam.");
      }
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    setBusy(false);
    if (error) { setMessage("Não foi possível entrar: " + error.message); return; }
    setUser(data.user as AccountUser);
    setPassword("");
    setMessage("Login realizado com sucesso.");
  }

  async function signOut() {
    setBusy(true);
    const { error } = await supabase.auth.signOut();
    setBusy(false);
    if (error) { setMessage("Não foi possível sair: " + error.message); return; }
    setUser(null);
    setMessage("Você saiu da sua conta.");
  }

  if (user) {
    return (
      <main className="admin-shell">
        <a className="admin-back" href="/">← Voltar para a Sky Hub</a>
        <section className="admin-login account-panel">
          <span className="admin-eyebrow">SKY HUB • SUA CONTA</span>
          <h1>Você está conectado.</h1>
          <p>Conta autenticada com sucesso. Use este acesso para acompanhar os próximos recursos da plataforma.</p>
          <div className="account-user"><span>E-MAIL DA CONTA</span><strong>{user.email}</strong></div>
          {message && <p className="admin-message">{message}</p>}
          <button type="button" onClick={() => void signOut()} disabled={busy}>{busy ? "Saindo..." : "Sair da conta"}</button>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <a className="admin-back" href="/">← Voltar para a Sky Hub</a>
      <section className="admin-login account-panel">
        <span className="admin-eyebrow">SKY HUB • ÁREA DO JOGADOR</span>
        <h1>{mode === "signup" ? "Crie sua conta." : "Entre para jogar."}</h1>
        <p>{mode === "signup" ? "Cadastre seu e-mail e crie uma senha. Enviaremos uma mensagem para confirmar que o endereço é seu." : "Entre com o e-mail e a senha cadastrados na Sky Hub Games Cloud."}</p>
        <form onSubmit={submit} className="admin-form">
          {mode === "signup" && (
            <label>Nome (opcional)
              <input type="text" autoComplete="name" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Como podemos chamar você?" />
            </label>
          )}
          <label>E-mail
            <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="voce@exemplo.com" />
          </label>
          <label>Senha
            <input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} required value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" />
          </label>
          <button type="submit" disabled={busy}>{busy ? "Aguarde..." : mode === "signup" ? "Criar minha conta" : "Entrar"}</button>
        </form>
        <button type="button" className="admin-secondary account-switch" disabled={busy} onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setPassword(""); setMessage(""); }}>
          {mode === "signup" ? "Já tenho uma conta — entrar" : "Ainda não tenho conta — criar cadastro"}
        </button>
        {message && <p className="admin-message">{message}</p>}
        <p className="account-note">Sua conta de jogador não concede acesso administrativo. O painel administrativo possui autenticação e permissões separadas.</p>
      </section>
    </main>
  );
}
