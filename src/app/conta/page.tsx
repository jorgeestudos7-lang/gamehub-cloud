"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type AccountUser = { id: string; email?: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> };

export default function AccountPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [otp, setOtp] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (user?.app_metadata?.role === "admin") {
      window.location.replace("/admin/catalogo");
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active) setUser(data.user as AccountUser | null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user as AccountUser | null);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  async function sendCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: {
        shouldCreateUser: true,
        data: displayName.trim() ? { display_name: displayName.trim() } : {},
      },
    });
    setBusy(false);
    if (error) {
      setMessage("Não foi possível enviar o código: " + error.message);
      return;
    }
    setCodeSent(true);
    setMessage("Se o endereço puder ser utilizado, enviaremos um código de 6 dígitos. Confira a caixa de entrada e o spam.");
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: otp.trim(),
      type: "email",
    });
    setBusy(false);
    if (error) {
      setMessage("Código inválido ou expirado. Solicite um novo código. " + error.message);
      return;
    }
    setUser(data.user as AccountUser);
    setOtp("");
    setMessage("E-mail confirmado e acesso iniciado com sucesso.");
  }

  async function signOut() {
    setBusy(true);
    const { error } = await supabase.auth.signOut();
    setBusy(false);
    if (error) { setMessage("Não foi possível sair: " + error.message); return; }
    setUser(null);
    setCodeSent(false);
    setOtp("");
    setMessage("Você saiu da sua conta.");
  }

  if (user) {
    return (
      <main className="admin-shell">
        <a className="admin-back" href="/">← Voltar para a Sky Hub</a>
        <section className="admin-login account-panel">
          <span className="admin-eyebrow">SKY HUB • SUA CONTA</span>
          <h1>Você está conectado.</h1>
          <p>Conta autenticada com sucesso. {user.app_metadata?.role === "admin" ? "Redirecionando para o painel administrativo..." : "Use este acesso para acompanhar os próximos recursos da plataforma."}</p>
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
        <h1>{codeSent ? "Confira seu e-mail." : "Entre ou crie sua conta."}</h1>
        <p>{codeSent ? "Enviamos um código de segurança para seu endereço. Digite os 6 números abaixo para confirmar o e-mail e acessar sua conta." : "Informe seu e-mail. Se já tiver uma conta, você entra; se for seu primeiro acesso, a conta será criada automaticamente. Não precisa criar nem lembrar senha."}</p>
        {!codeSent ? (
          <form onSubmit={sendCode} className="admin-form">
            <label>Nome (opcional)
              <input type="text" autoComplete="name" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Como podemos chamar você?" />
            </label>
            <label>E-mail
              <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="voce@exemplo.com" />
            </label>
            <button type="submit" disabled={busy}>{busy ? "Enviando código..." : "Enviar código de acesso"}</button>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="admin-form">
            <label>Código de 6 dígitos
              <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} pattern="[0-9]{6}" required value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" />
            </label>
            <button type="submit" disabled={busy || otp.length !== 6}>{busy ? "Validando..." : "Confirmar e entrar"}</button>
            <button type="button" className="admin-secondary account-switch" disabled={busy} onClick={() => { setCodeSent(false); setOtp(""); setMessage(""); }}>Usar outro e-mail / reenviar</button>
          </form>
        )}
        {message && <p className="admin-message">{message}</p>}
        <p className="account-note">O acesso é sempre feito por código temporário enviado ao e-mail. Nenhuma senha é solicitada ou necessária. Sua conta de jogador não concede acesso administrativo.</p>
      </section>
    </main>
  );
}
