"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Player = { id: string; email: string | null; display_name: string | null; wallet_balance_cents: number; is_admin: boolean; created_at: string };
type Session = { id: string; user_id: string; game_id: string; status: string; requested_at: string; started_at: string | null; ended_at: string | null; failure_reason: string | null; games: { title: string } | null; profiles: { email: string | null; display_name: string | null } | null };
type Host = { id: string; name: string; status: string; last_heartbeat_at: string | null };
const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function OperaçõesAdminPage() {
  const supabase = useMemo(() => createClient(), []);
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [players, setPlayers] = useState<Player[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [amount, setAmount] = useState("10,00");
  const [direction, setDirection] = useState<"credit" | "debit">("credit");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [hostName, setHostName] = useState("skyhub-windows10-01");
  const [pairing, setPairing] = useState<{id:string;name:string;token:string}|null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [activeModule, setActiveModule] = useState<"overview" | "players" | "wallet" | "sessions" | "hosts">("overview");

  const refresh = useCallback(async () => {
    const [p, s, h] = await Promise.all([
      supabase.from("profiles").select("id,email,display_name,wallet_balance_cents,is_admin,created_at").order("created_at", { ascending: false }),
      supabase.from("game_sessions").select("id,user_id,game_id,status,requested_at,started_at,ended_at,failure_reason,games(title),profiles!game_sessions_user_id_fkey(email,display_name)").order("requested_at", { ascending: false }).limit(100),
      supabase.from("hosts").select("id,name,status,last_heartbeat_at").order("created_at", { ascending: false }),
    ]);
    if (p.error) setMessage("Erro ao carregar jogadores: " + p.error.message);
    else setPlayers((p.data ?? []) as Player[]);
    if (s.error) setMessage("Erro ao carregar sessões: " + s.error.message);
    else setSessions((s.data ?? []) as unknown as Session[]);
    if (h.error) setMessage("Erro ao carregar hosts: " + h.error.message);
    else setHosts((h.data ?? []) as Host[]);
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (!alive) return;
      const ok = data.user?.app_metadata?.role === "admin";
      setAuthorized(ok);
      if (ok) await refresh();
      setChecking(false);
    })();
    return () => { alive = false; };
  }, [refresh, supabase]);

  async function adjustWallet(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount.replace(",", "."));
    if (!selected || !Number.isFinite(value) || value <= 0 || value > 1000000 || reason.trim().length < 3) {
      setMessage("Selecione um jogador, informe um valor válido e descreva o motivo.");
      return;
    }
    const cents = Math.round(value * 100) * (direction === "credit" ? 1 : -1);
    setBusy(true); setMessage("");
    const { error } = await supabase.rpc("admin_adjust_wallet", {
      p_user_id: selected, p_amount_cents: cents, p_description: reason.trim(),
    });
    setBusy(false);
    if (error) { setMessage("Não foi possível ajustar a carteira: " + error.message); return; }
    setMessage("Carteira atualizada e lançamento registrado no extrato.");
    setReason("");
    await refresh();
  }

  async function enrollHost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPairingBusy(true); setPairing(null); setMessage("");
    try {
      const response = await fetch("/api/admin/hosts/enroll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: hostName }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível cadastrar o host.");
      setPairing({ id: result.host.id, name: result.host.name, token: result.token });
      setMessage("Host cadastrado. Copie o token agora; ele será exibido somente nesta tela.");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Falha ao cadastrar host."); }
    finally { setPairingBusy(false); }
  }

  async function stopSession(session: Session) {
    if (!window.confirm("Solicitar encerramento da sessão de " + (session.profiles?.display_name || session.profiles?.email || "jogador") + "?")) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/sessions/" + session.id + "/stop", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Encerrada pelo administrador no Operações" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Falha ao enviar comando ao host.");
      setMessage(result.command_queued ? "Comando de encerramento enviado ao host. Aguardando confirmação do agente." : "Sessão atualizada; não há host atribuído para receber o comando.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível encerrar a sessão.");
    } finally { setBusy(false); }
    await refresh();
  }

  if (checking) return <main className="admin-shell"><p>Verificando acesso...</p></main>;
  if (!authorized) return <main className="admin-shell"><a className="admin-back" href="/admin/catalogo">← Painel administrativo</a><section className="admin-login"><h1>Acesso restrito</h1><p>Entre com uma conta administrativa para acessar o Operações.</p><a href="/admin/catalogo">Abrir login administrativo</a></section></main>;

  const active = sessions.filter(s => ["queued","provisioning","active","stopping"].includes(s.status));
  const filteredPlayers = players.filter(p => [p.email, p.display_name].some(v => (v || "").toLowerCase().includes(search.toLowerCase())));
  return <main className="admin-shell">
    <header className="admin-header">
      <div><a className="admin-back" href="/admin/catalogo">← Painel administrativo</a><span className="admin-eyebrow">SKY HUB • OPERAÇÕES</span><h1>Central de operações</h1><p>Gerencie jogadores, créditos, sessões, hosts e catálogo em uma interface visual.</p></div>
      <button className="admin-secondary" type="button" disabled={busy} onClick={() => void refresh()}>Atualizar dados</button>
    </header>
    <nav className="admin-tabs" aria-label="Módulos do painel administrativo"><a href="/admin/catalogo">Painel administrativo</a><a className="active" href="/admin/catalogo">Operações</a><a href="/admin/launcher/streaming">Streaming WebRTC</a></nav>
    <nav className="admin-tabs" aria-label="Módulos do Operações">
      <button className={activeModule === "overview" ? "active" : ""} onClick={() => setActiveModule("overview")}>Visão geral</button>
      <button className={activeModule === "players" ? "active" : ""} onClick={() => setActiveModule("players")}>Jogadores</button>
      <button className={activeModule === "wallet" ? "active" : ""} onClick={() => setActiveModule("wallet")}>Carteiras e créditos</button>
      <button className={activeModule === "sessions" ? "active" : ""} onClick={() => setActiveModule("sessions")}>Sessões</button>
      <button className={activeModule === "hosts" ? "active" : ""} onClick={() => setActiveModule("hosts")}>Hosts e conexão</button>
    </nav>
    {activeModule === "overview" && <>
    <section className="admin-metrics">
      <article><span>JOGADORES</span><strong>{players.length}</strong></article>
      <article><span>SESSÕES EM ANDAMENTO</span><strong>{active.length}</strong></article>
      <article><span>HOSTS CADASTRADOS</span><strong>{hosts.length}</strong></article>
      <article><span>HOSTS ONLINE</span><strong>{hosts.filter(h => h.status === "ready" || h.status === "busy").length}</strong></article>
    </section>
    </>}
    {activeModule === "wallet" && <section className="admin-single-panel">
      <span className="admin-eyebrow">CARTEIRA DO JOGADOR</span><h2>Adicionar ou descontar créditos</h2>
      <p>Todo ajuste exige motivo e gera um lançamento de auditoria no extrato. O saldo nunca pode ficar negativo.</p>
      <form className="admin-form" onSubmit={adjustWallet}>
        <label>Jogador<select required value={selected} onChange={e => setSelected(e.target.value)}><option value="">Selecione um jogador</option>{players.filter(p => !p.is_admin).map(p => <option key={p.id} value={p.id}>{p.display_name || p.email || p.id} — {money(p.wallet_balance_cents)}</option>)}</select></label>
        <div className="admin-two-col">
          <label>Operação<select value={direction} onChange={e => setDirection(e.target.value as "credit" | "debit")}><option value="credit">Adicionar créditos</option><option value="debit">Descontar créditos</option></select></label>
          <label>Valor (R$)<input required type="number" min="0.01" max="1000000" step="0.01" value={amount.replace(",", ".")} onChange={e => setAmount(e.target.value)} /></label>
        </div>
        <label>Motivo / observação<input required minLength={3} maxLength={240} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: ajuste autorizado pelo suporte" /></label>
        <button type="submit" disabled={busy || !selected}>{busy ? "Processando..." : direction === "credit" ? "Adicionar créditos" : "Descontar créditos"}</button>
      </form>
    </section>}
    {activeModule === "sessions" && <section className="admin-single-panel">
      <span className="admin-eyebrow">SESSÕES E CONTROLE DO HOST</span><h2>Sessões de jogo</h2>
      <p>O encerramento de uma sessão ativa envia o estado para <code>stopping</code>. A finalização do processo no CachyOS depende do agente conectado e de a sessão ter sido iniciada pelo agente com seu identificador registrado.</p>
      {active.length === 0 ? <p className="admin-hint">Nenhuma sessão pendente ou ativa.</p> : <div className="admin-user-list">{active.map(s => <article key={s.id}>
        <div><strong>{s.games?.title || "Jogo"} — {s.profiles?.display_name || s.profiles?.email || "Jogador"}</strong><span>Status: {s.status} • Solicitada: {new Date(s.requested_at).toLocaleString("pt-BR")}</span><small>ID: {s.id}</small>{s.failure_reason && <small>{s.failure_reason}</small>}</div>
        <button className="admin-secondary" type="button" disabled={busy || s.status === "stopping"} onClick={() => void stopSession(s)}>{s.status === "queued" ? "Cancelar fila" : "Bloquear / encerrar sessão"}</button>
      </article>)}</div>}
    </section>}
    {activeModule === "players" && <section className="admin-single-panel">
      <span className="admin-eyebrow">DIRETÓRIO DE JOGADORES</span><h2>Usuários e saldos</h2>
      <input aria-label="Buscar jogador" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por nome ou e-mail..." />
      <div className="admin-user-list">{filteredPlayers.map(p => <article key={p.id}><div><strong>{p.display_name || "Jogador sem nome"}</strong><span>{p.email || "E-mail não disponível"}</span><small>{p.is_admin ? "Administrador" : "Jogador"} • Cadastro {new Date(p.created_at).toLocaleDateString("pt-BR")}</small></div><strong>{money(p.wallet_balance_cents)}</strong></article>)}</div>
    </section>}
    {activeModule === "hosts" && <>
    <section className="admin-single-panel">
      <span className="admin-eyebrow">PAREAMENTO SEGURO</span><h2>Registrar host Windows 10 / Linux</h2>
      <p>Gere uma credencial individual para este computador. O token é mostrado uma única vez e deve ser inserido na aba Configurações do Host Manager.</p>
      <form className="admin-form" onSubmit={enrollHost}>
        <label>Nome do host<input required minLength={3} maxLength={80} value={hostName} onChange={e => setHostName(e.target.value)} /></label>
        <button type="submit" disabled={pairingBusy}>{pairingBusy ? "Gerando credencial..." : "Cadastrar e gerar token"}</button>
      </form>
      {pairing && <div className="admin-message" role="status"><strong>Host: {pairing.name}</strong><p>ID: <code>{pairing.id}</code></p><label>Token de pareamento (copie agora)<input readOnly value={pairing.token} onFocus={e => e.currentTarget.select()} /></label><button type="button" className="admin-secondary" onClick={() => void navigator.clipboard.writeText(pairing.token)}>Copiar token</button><p>Configure o ID e o token no Sky Hub Stream Host do Windows 10 ou no agente Linux. Não compartilhe a credencial.</p></div>}
    </section>
    <section className="admin-single-panel">
      <span className="admin-eyebrow">INFRAESTRUTURA WINDOWS / LINUX</span><h2>Hosts registrados</h2>
      <p>Os hosts cadastrados reportam presença quando o Sky Hub Stream Host no Windows 10 ou o agente Linux está em execução.</p>
      {hosts.length === 0 ? <p className="admin-hint">Nenhum host reportou presença ao Supabase.</p> : <div className="admin-user-list">{hosts.map(h => <article key={h.id}><div><strong>{h.name}</strong><span>Último heartbeat: {h.last_heartbeat_at ? new Date(h.last_heartbeat_at).toLocaleString("pt-BR") : "Nunca"}</span></div><span className="admin-role">{h.status === "maintenance" ? "maintenance" : h.last_heartbeat_at && Date.now() - Date.parse(h.last_heartbeat_at) < 45000 ? h.status : "offline"}</span></article>)}</div>}
    </section>
    </>}
    {message && <p className="admin-message admin-global-message">{message}</p>}
    <footer className="admin-footnote">Operações administrativas protegidas por Supabase Auth, app_metadata.role e funções SQL com verificação de autorização.</footer>
  </main>;
}
