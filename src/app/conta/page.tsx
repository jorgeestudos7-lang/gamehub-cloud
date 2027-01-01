"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";


type AccountUser = { id: string; email?: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> };
type PlayerProfile = { id: string; email: string | null; display_name: string | null; wallet_balance_cents: number; created_at: string };
type CreditOrder = {
  id: string; amount_cents: number; credits_cents: number; status: "pending" | "paid" | "expired" | "failed";
  provider_payment_id: string | null; payment_method?: string | null; status_detail?: string | null; pix_br_code: string | null; pix_qr_base64: string | null;
  expires_at: string | null; paid_at: string | null; created_at: string;
};
type CreditTransaction = { id: string; transaction_type: string; amount_cents: number; balance_after_cents: number; description: string; created_at: string };
type PlayerGame = { id: string; slug: string; title: string; description: string | null; genre: string | null; image_url: string | null; enabled: boolean };
type PlayerSession = { id: string; status: string; requested_at: string; started_at: string | null; ended_at: string | null; queue_position: number | null; failure_reason: string | null; games?: { title: string } | { title: string }[] | null };

type CreditPackage = { amount_cents: number; name: string; detail: string; enabled: boolean; sort_order?: number };

function money(cents: number | null | undefined) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((Number(cents) || 0) / 100);
}
function dateTime(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
function sessionGameTitle(session: PlayerSession) {
  const relation = session.games;
  if (Array.isArray(relation)) return relation[0]?.title || "Jogo";
  return relation?.title || "Jogo";
}

export default function AccountPage() {
  const supabase = useMemo(() => createClient(), []);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [otp, setOtp] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [orders, setOrders] = useState<CreditOrder[]>([]);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [sessions, setSessions] = useState<PlayerSession[]>([]);
  const [games, setGames] = useState<PlayerGame[]>([]);
  const [hourlyRateCents, setHourlyRateCents] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<"inicio" | "creditos" | "jogos" | "historico" | "perfil">("inicio");
  const [selectedAmount, setSelectedAmount] = useState(5000);
  const [creditPackages, setCreditPackages] = useState<CreditPackage[]>([]);
  const [pixCpf, setPixCpf] = useState("");
  const [pixAttemptKey, setPixAttemptKey] = useState<string | null>(null);
  const [payment, setPayment] = useState<CreditOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [launchingGameId, setLaunchingGameId] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active) {
        setUser(data.user as AccountUser | null);
        setCheckingSession(false);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user as AccountUser | null);
      setCheckingSession(false);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [supabase]);

  useEffect(() => {
    if (user?.app_metadata?.role === "admin") window.location.replace("/admin/catalogo");
  }, [user]);

  const loadDashboard = useCallback(async () => {
    if (!user?.id || user.app_metadata?.role === "admin") return;
    const [profileResult, orderResult, transactionResult, sessionResult, gameResult, settingsResult] = await Promise.all([
      supabase.from("profiles").select("id,email,display_name,wallet_balance_cents,created_at").eq("id", user.id).maybeSingle(),
      supabase.from("credit_orders").select("id,amount_cents,credits_cents,status,provider,provider_payment_id,payment_method,status_detail,pix_br_code,pix_qr_base64,expires_at,paid_at,created_at").order("created_at", { ascending: false }).limit(20),
      supabase.from("credit_transactions").select("id,transaction_type,amount_cents,balance_after_cents,description,created_at").order("created_at", { ascending: false }).limit(30),
      supabase.from("game_sessions").select("id,status,requested_at,started_at,ended_at,queue_position,failure_reason,games(title)").order("requested_at", { ascending: false }).limit(20),
      supabase.from("games").select("id,slug,title,description,genre,image_url,enabled").eq("published", true).order("sort_order", { ascending: true }),
      supabase.from("platform_settings").select("hourly_rate_cents,credit_packages").eq("id", true).maybeSingle(),
    ]);
    if (profileResult.data) {
      setProfile(profileResult.data as PlayerProfile);
      setDisplayName(profileResult.data.display_name || "");
    }
    if (orderResult.data) {
      const nextOrders = orderResult.data as CreditOrder[];
      setOrders(nextOrders);
      setPayment(current => current ? (nextOrders.find(order => order.id === current.id) || current) : (nextOrders.find(order => order.status === "pending" && order.provider_payment_id) || null));
    }
    if (transactionResult.data) setTransactions(transactionResult.data as CreditTransaction[]);
    if (sessionResult.data) setSessions(sessionResult.data as PlayerSession[]);
    if (gameResult.data) setGames(gameResult.data as PlayerGame[]);
    if (!settingsResult.error) {
      setHourlyRateCents(settingsResult.data?.hourly_rate_cents ?? null);
      const configured = Array.isArray(settingsResult.data?.credit_packages)
        ? (settingsResult.data.credit_packages as CreditPackage[]).filter(item => item.enabled && Number.isInteger(item.amount_cents) && item.amount_cents >= 2000)
        : [];
      setCreditPackages(configured.sort((left, right) => (left.sort_order || 0) - (right.sort_order || 0)));
      if (configured.length) setSelectedAmount(current => configured.some(item => item.amount_cents === current) ? current : configured[0].amount_cents);
    }
  }, [supabase, user]);

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    const orderId = params.get("order_id");
    if (!checkout) return;
    setActiveTab("creditos");
    if (checkout === "processing") setMessage("Estamos verificando seu pagamento com o Mercado Pago. Esta tela será atualizada assim que recebermos a confirmação.");
    else if (checkout === "failure") setMessage("O Mercado Pago informou que o pagamento não foi aprovado. Nenhum crédito foi liberado.");
    else if (checkout === "pending") setMessage("Pagamento em processamento. Assim que o Mercado Pago confirmar, seus créditos serão liberados automaticamente.");
    if (orderId) {
      void fetch(`/api/payments/${encodeURIComponent(orderId)}/status`, { cache: "no-store" })
        .then(async response => { const data = await response.json(); if (response.ok && data.order) { setPayment(data.order as CreditOrder); if (data.order.status === "paid") { setMessage("Pagamento concluído! Seus créditos foram adicionados à carteira."); await loadDashboard(); } } })
        .catch(() => undefined);
    }
    window.history.replaceState({}, "", "/conta");
  }, [user, loadDashboard]);

  useEffect(() => {
    if (!payment?.id || payment.status !== "pending") return;
    const interval = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/payments/${payment.id}/status`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok || !result.order) return;
        setPayment(result.order as CreditOrder);
        if (result.order.status === "paid") { setMessage("Pagamento confirmado pelo Mercado Pago. Seus créditos foram adicionados à carteira."); await loadDashboard(); }
        else if (result.order.status === "failed") { setMessage("O pagamento não foi aprovado. Você pode tentar novamente."); await loadDashboard(); }
      } catch { /* tenta novamente no próximo intervalo */ }
    }, 4000);
    return () => window.clearInterval(interval);
  }, [payment?.id, payment?.status, loadDashboard]);

  useEffect(() => {
    if (!user || user.app_metadata?.role === "admin") return;
    void loadDashboard();
    const interval = window.setInterval(() => { void loadDashboard(); }, 8000);
    return () => window.clearInterval(interval);
  }, [user, loadDashboard]);

  async function sendCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: { shouldCreateUser: true, data: displayName.trim() ? { display_name: displayName.trim() } : {} },
    });
    setBusy(false);
    if (error) { setMessage("Não foi possível enviar o código: " + error.message); return; }
    setCodeSent(true);
    setMessage("Se o endereço puder ser utilizado, enviaremos um código de 6 dígitos. Confira a caixa de entrada e o spam.");
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: otp.trim(), type: "email" });
    setBusy(false);
    if (error) { setMessage("Código inválido ou expirado. Solicite um novo código. " + error.message); return; }
    setUser(data.user as AccountUser); setOtp("");
    setMessage("E-mail confirmado e acesso iniciado com sucesso.");
  }

  async function signOut() {
    setBusy(true);
    const { error } = await supabase.auth.signOut();
    setBusy(false);
    if (error) { setMessage("Não foi possível sair: " + error.message); return; }
    setUser(null); setProfile(null); setOrders([]); setTransactions([]); setSessions([]); setPayment(null);
    setCodeSent(false); setOtp(""); setMessage("Você saiu da sua conta.");
  }

  async function startGame(game: PlayerGame) {
    if (!game.enabled || launchingGameId) return;
    setLaunchingGameId(game.id);
    setMessage("");
    try {
      const response = await fetch("/api/sessions/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game_id: game.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.play_url) {
          setMessage(result.error || "Você já possui uma sessão em andamento. Abrindo o player.");
          window.location.assign(result.play_url);
          return;
        }
        throw new Error(result.error || "Não foi possível iniciar o jogo.");
      }
      setMessage(result.notice || "Preparando seu jogo...");
      window.location.assign(result.play_url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao iniciar o streaming.");
    } finally {
      setLaunchingGameId(null);
    }
  }

  async function buyCredits() {
    setBusy(true); setMessage("");
    const attemptKey = crypto.randomUUID();
    try {
      const response = await fetch("/api/payments/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountCents: selectedAmount, idempotencyKey: attemptKey }) });
      const result = await response.json();
      if (!response.ok || typeof result.checkoutUrl !== "string") throw new Error(result.error || "Não foi possível abrir o checkout.");
      setMessage("Abrindo o ambiente seguro do Mercado Pago...");
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao iniciar o pagamento. Tente novamente.");
      setBusy(false);
    }
  }

  async function buyPix() {
    const cpf = pixCpf.replace(/\D/g, "");
    if (cpf.length !== 11) { setMessage("Informe um CPF válido com 11 números para gerar o Pix."); return; }
    setBusy(true); setMessage("");
    const attemptKey = pixAttemptKey || crypto.randomUUID();
    setPixAttemptKey(attemptKey);
    try {
      const response = await fetch("/api/payments/pix", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents: selectedAmount, cpf, idempotencyKey: attemptKey }),
      });
      const result = await response.json();
      if (!response.ok || !result.order) throw new Error(result.error || "Não foi possível gerar o Pix.");
      setPayment(result.order as CreditOrder);
      setPixAttemptKey(null);
      setMessage("Pix gerado! Escaneie o QR Code ou copie o código para pagar. A confirmação será automática.");
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao gerar o Pix. Tente novamente.");
    } finally { setBusy(false); }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setSavingProfile(true); setMessage("");
    const cleanName = displayName.trim();
    if (cleanName.length < 2 || cleanName.length > 60) {
      setSavingProfile(false); setMessage("Informe um nome entre 2 e 60 caracteres."); return;
    }
    const { error } = await supabase.from("profiles").update({ display_name: cleanName, updated_at: new Date().toISOString() }).eq("id", user.id);
    setSavingProfile(false);
    if (error) { setMessage("Não foi possível salvar seu perfil: " + error.message); return; }
    setProfile(current => current ? { ...current, display_name: cleanName } : current);
    setMessage("Perfil atualizado com sucesso.");
  }


  if (checkingSession) {
    return <main className="admin-shell"><section className="admin-login account-panel"><span className="admin-eyebrow">SKY HUB • ÁREA DO JOGADOR</span><h1>Carregando sua conta...</h1></section></main>;
  }

  if (user?.app_metadata?.role === "admin") {
    return <main className="admin-shell"><section className="admin-login account-panel"><span className="admin-eyebrow">SKY HUB • ADMINISTRAÇÃO</span><h1>Redirecionando para o painel...</h1></section></main>;
  }

  if (user) {
    const balance = Number(profile?.wallet_balance_cents || 0);
    const estimatedMinutes = hourlyRateCents && hourlyRateCents > 0 ? Math.floor(balance * 60 / hourlyRateCents) : null;
    const activePayment = payment;
    const paymentExpired = Boolean(activePayment?.expires_at && new Date(activePayment.expires_at).getTime() < Date.now() && activePayment.status === "pending");
    return (
      <main className="player-shell">
        <header className="player-topbar">
          <a className="brand" href="/" aria-label="Sky Hub Games Cloud"><span className="brand-symbol"><span /></span><span className="brand-name">SKY HUB <b>GAMES CLOUD</b></span></a>
          <div className="player-top-actions"><span className="player-account-email">{user.email}</span><button type="button" onClick={() => void signOut()} disabled={busy}>Sair</button></div>
        </header>
        <section className="player-welcome">
          <div><span className="admin-eyebrow">CENTRAL DO JOGADOR</span><h1>Olá, <em>{profile?.display_name || displayName || "jogador"}</em>.</h1><p>Gerencie seus créditos, acompanhe suas compras e prepare sua próxima sessão.</p></div>
          <div className="player-balance-card"><span>SALDO DISPONÍVEL</span><strong>{money(balance)}</strong><small>{estimatedMinutes === null ? "Valor por hora ainda não configurado" : `Estimativa de ${Math.floor(estimatedMinutes / 60)}h ${estimatedMinutes % 60}min de jogo`}</small><button type="button" onClick={() => setActiveTab("creditos")}>Adicionar créditos <b>↗</b></button></div>
        </section>
        <nav className="player-tabs" aria-label="Navegação da conta">
          {([["inicio","Visão geral"],["creditos","Comprar créditos"],["jogos","Meus jogos"],["historico","Histórico"],["perfil","Meu perfil"]] as const).map(([key,label]) => <button key={key} type="button" className={activeTab === key ? "active" : ""} onClick={() => { setActiveTab(key); setMessage(""); }}>{label}</button>)}
        </nav>
        {message && <p className="player-message" role="status">{message}</p>}

        {activeTab === "inicio" && <section className="player-content">
          <div className="player-summary-grid">
            <article><span>MEU SALDO</span><strong>{money(balance)}</strong><small>Créditos disponíveis</small></article>
            <article><span>COMPRAS APROVADAS</span><strong>{orders.filter(order => order.status === "paid").length}</strong><small>Pedidos confirmados</small></article>
            <article><span>SESSÕES REGISTRADAS</span><strong>{sessions.length}</strong><small>Histórico de utilização</small></article>
          </div>
          <div className="player-section-heading"><div><span className="admin-eyebrow">CONTINUE DE ONDE PAROU</span><h2>Atividade recente</h2></div><button type="button" onClick={() => setActiveTab("historico")}>Ver histórico ↗</button></div>
          {transactions.length ? <div className="player-list">{transactions.slice(0,4).map(item => <article key={item.id}><div><strong>{item.description}</strong><small>{dateTime(item.created_at)}</small></div><b className={item.amount_cents >= 0 ? "positive" : "negative"}>{item.amount_cents >= 0 ? "+" : "−"}{money(Math.abs(item.amount_cents))}</b></article>)}</div> : <div className="player-empty"><strong>Seu histórico começa aqui.</strong><span>Quando você comprar créditos ou utilizar uma sessão, as movimentações aparecerão nesta área.</span></div>}
          <div className="player-section-heading"><div><span className="admin-eyebrow">VITRINE</span><h2>Jogos do catálogo</h2></div><button type="button" onClick={() => setActiveTab("jogos")}>Explorar ↗</button></div>
          <div className="player-game-grid">{games.slice(0,3).map(game => <article key={game.id}>{game.image_url && <img src={game.image_url} alt={game.title} />}<div><strong>{game.title}</strong><small>{game.genre || "Cloud gaming"}</small><span>{game.enabled ? "Preparando streaming" : "Em breve"}</span></div></article>)}</div>
        </section>}

        {activeTab === "creditos" && <section className="player-content">
          <div className="player-section-heading"><div><span className="admin-eyebrow">CARTEIRA DIGITAL</span><h2>Adicionar créditos</h2><p>Escolha um pacote e conclua o pagamento no ambiente oficial e protegido do Mercado Pago.</p></div></div>
          <div className="credit-package-grid">{creditPackages.map(pack => <button type="button" key={pack.amount_cents} className={selectedAmount === pack.amount_cents ? "selected" : ""} onClick={() => setSelectedAmount(pack.amount_cents)}><span>{pack.name}</span><strong>{money(pack.amount_cents)}</strong><small>{pack.detail}</small><i>CRÉDITOS</i></button>)}</div>
          {!creditPackages.length && <div className="player-empty">Nenhum pacote de créditos está disponível no momento. Entre em contato com o suporte.</div>}
          <div className="credit-purchase-footer"><div><span>VOCÊ RECEBE</span><strong>{money(selectedAmount)} em créditos</strong><small>1 crédito equivale a R$ 1,00 de saldo na carteira.</small></div><div className="player-payment-actions"><button type="button" className="player-primary-button" onClick={() => void buyCredits()} disabled={busy || !creditPackages.length}>{busy ? "Abrindo Mercado Pago..." : "Outras formas de pagamento"}</button></div></div>
          <div className="player-payment-card">
            <div className="player-section-heading"><div><span className="admin-eyebrow">PIX INTEGRADO</span><h2>Pagar com Pix sem sair da Sky Hub</h2><p>Informe seu CPF para gerar um QR Code oficial do Mercado Pago nesta mesma tela.</p></div></div>
            <label className="player-profile-form">CPF do pagador<input inputMode="numeric" autoComplete="off" maxLength={14} value={pixCpf} onChange={event => setPixCpf(event.target.value.replace(/\D/g, "").slice(0,11))} placeholder="Somente números" /></label>
            <button type="button" className="player-primary-button" onClick={() => void buyPix()} disabled={busy || !creditPackages.length}>{busy ? "Gerando Pix..." : "Gerar QR Code Pix"}</button>
          </div>
          {activePayment && <div className="player-payment-card">
            <div className="player-section-heading"><div><span className="admin-eyebrow">PEDIDO {activePayment.id.slice(0,8).toUpperCase()}</span><h2>{activePayment.status === "paid" ? "Pagamento confirmado" : activePayment.status === "failed" ? "Pagamento não aprovado" : paymentExpired ? "Pedido expirado" : activePayment.status === "pending" ? "Aguardando pagamento" : "Pagamento"}</h2></div><span className={activePayment.status === "paid" ? "payment-status paid" : activePayment.status === "failed" || paymentExpired ? "payment-status expired" : "payment-status pending"}>{activePayment.status === "paid" ? "PAGO" : activePayment.status === "failed" ? "NÃO APROVADO" : paymentExpired ? "EXPIRADO" : "AGUARDANDO PAGAMENTO"}</span></div>
            {activePayment.status === "paid" ? <div className="player-payment-success"><strong>Créditos adicionados à sua carteira!</strong><span>{money(activePayment.credits_cents)} foram liberados.</span></div>
              : activePayment.status === "failed" ? <p>O Mercado Pago não aprovou esta tentativa. Você pode tentar novamente com outro método de pagamento.</p>
              : paymentExpired ? <p>Este pedido expirou. Inicie uma nova compra para continuar.</p>
              : <div><strong>{money(activePayment.amount_cents)}</strong><p>{activePayment.pix_br_code ? "Pague usando o QR Code ou Pix Copia e Cola abaixo. A Sky Hub verificará a confirmação automaticamente." : "Conclua o pagamento no checkout do Mercado Pago. Estamos verificando a confirmação automaticamente; seus créditos só serão liberados após a validação do pagamento."}</p>
                {activePayment.pix_qr_base64 && <img className="player-pix-qr" src={activePayment.pix_qr_base64.startsWith("data:") ? activePayment.pix_qr_base64 : "data:image/png;base64," + activePayment.pix_qr_base64} alt="QR Code Pix Mercado Pago" />}
                {activePayment.pix_br_code && <div className="player-pix-copy"><textarea readOnly rows={3} value={activePayment.pix_br_code} aria-label="Código Pix copia e cola" /><button type="button" onClick={() => { void navigator.clipboard.writeText(activePayment.pix_br_code || "").then(() => setMessage("Código Pix copiado.")); }}>Copiar código Pix</button></div>}
                <small>Detalhe: {activePayment.status_detail || "aguardando confirmação"}</small></div>}
          </div>}
          <div className="player-payment-note"><strong>Pagamento protegido pelo Mercado Pago</strong><span>O Pix é gerado e exibido nesta página pelo servidor integrado ao Mercado Pago. Para cartão e outras opções, você pode abrir o checkout oficial. A Sky Hub não recebe nem armazena dados do cartão. O saldo só é liberado após validação do pagamento no servidor.</span></div>
          <div className="player-section-heading"><div><span className="admin-eyebrow">PEDIDOS</span><h2>Minhas compras</h2></div></div>
          <div className="player-list">{orders.length ? orders.slice(0,8).map(order => <article key={order.id}><div><strong>Compra de créditos • {money(order.amount_cents)}</strong><small>{dateTime(order.created_at)}</small></div><b className={order.status === "paid" ? "positive" : "muted"}>{order.status === "paid" ? "Pago" : order.status === "expired" ? "Expirado" : order.status === "failed" ? "Falhou" : "Pendente"}</b></article>) : <div className="player-empty"><span>Você ainda não possui compras.</span></div>}</div>
        </section>}

        {activeTab === "jogos" && <section className="player-content">
          <div className="player-section-heading"><div><span className="admin-eyebrow">CATÁLOGO SKY HUB</span><h2>Jogos disponíveis na plataforma</h2><p>Explore os títulos publicados. Quando uma sessão de streaming for liberada para sua conta, você poderá abri-la pelo Histórico.</p></div></div>
          <div className="player-full-game-grid">{games.map(game => <article key={game.id}>{game.image_url ? <img src={game.image_url} alt={game.title} /> : <div className="player-game-placeholder">SKY HUB</div>}<div><span>{game.genre || "CLOUD GAMING"}</span><strong>{game.title}</strong><small>{game.description || "Prepare-se para jogar nas nuvens."}</small><b>{game.enabled ? "HABILITADO PARA STREAMING" : "EM BREVE"}</b><button type="button" className="player-primary-button" disabled={!game.enabled || launchingGameId !== null} onClick={() => void startGame(game)}>{launchingGameId === game.id ? "PREPARANDO JOGO..." : game.enabled ? "JOGAR AGORA ↗" : "INDISPONÍVEL"}</button></div></article>)}</div>
          {!games.length && <div className="player-empty">Nenhum jogo publicado no momento.</div>}
        </section>}

        {activeTab === "historico" && <section className="player-content">
          <div className="player-section-heading"><div><span className="admin-eyebrow">TRANSPARÊNCIA</span><h2>Histórico da conta</h2><p>Consulte compras, créditos e sessões registradas.</p></div></div>
          <h3 className="player-subheading">Movimentações de créditos</h3>
          <div className="player-list">{transactions.length ? transactions.map(item => <article key={item.id}><div><strong>{item.description}</strong><small>{dateTime(item.created_at)} • Saldo após movimento: {money(item.balance_after_cents)}</small></div><b className={item.amount_cents >= 0 ? "positive" : "negative"}>{item.amount_cents >= 0 ? "+" : "−"}{money(Math.abs(item.amount_cents))}</b></article>) : <div className="player-empty">Nenhuma movimentação registrada.</div>}</div>
          <h3 className="player-subheading">Sessões de jogo</h3>
          <div className="player-list">{sessions.length ? sessions.map(session => <article key={session.id}><div><strong>{sessionGameTitle(session)}</strong><small>{dateTime(session.requested_at)}{session.started_at ? " • Início: " + dateTime(session.started_at) : ""}</small></div><div><b className="muted">{session.status === "completed" ? "Concluída" : session.status === "active" ? "Em andamento" : session.status === "queued" ? "Na fila" : session.status === "failed" ? "Falhou" : session.status}</b>{session.status === "active" && <a href={"/play/" + session.id}>Abrir streaming ↗</a>}</div></article>) : <div className="player-empty">Suas sessões aparecerão aqui depois que o serviço de streaming for ativado.</div>}</div>
          <h3 className="player-subheading">Pedidos de compra</h3>
          <div className="player-list">{orders.length ? orders.map(order => <article key={order.id}><div><strong>{money(order.amount_cents)} em créditos</strong><small>{dateTime(order.created_at)} • {order.id.slice(0,8)}</small></div><b className={order.status === "paid" ? "positive" : "muted"}>{order.status === "paid" ? "Pago" : order.status === "expired" ? "Expirado" : order.status === "failed" ? "Falhou" : "Pendente"}</b></article>) : <div className="player-empty">Nenhum pedido registrado.</div>}</div>
        </section>}

        {activeTab === "perfil" && <section className="player-content player-profile-panel">
          <div className="player-section-heading"><div><span className="admin-eyebrow">DADOS DA CONTA</span><h2>Meu perfil</h2><p>Atualize seu nome de exibição. Seu e-mail é usado para entrar com o código de segurança.</p></div></div>
          <form className="player-profile-form" onSubmit={saveProfile}>
            <label>Nome de exibição<input type="text" minLength={2} maxLength={60} required value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="Seu nome" /></label>
            <label>E-mail da conta<input type="email" value={user.email || ""} readOnly /></label>
            <label>Conta criada<input type="text" value={profile?.created_at ? new Date(profile.created_at).toLocaleDateString("pt-BR") : "—"} readOnly /></label>
            <button className="player-primary-button" type="submit" disabled={savingProfile}>{savingProfile ? "Salvando..." : "Salvar perfil"}</button>
          </form>
        </section>}
        <footer className="player-footer"><a href="/">← Voltar para a loja</a><span>SKY HUB GAMES CLOUD • SUA CONTA, SEU JOGO.</span></footer>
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
            <label>Nome (opcional)<input type="text" autoComplete="name" value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="Como podemos chamar você?" /></label>
            <label>E-mail<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="voce@exemplo.com" /></label>
            <button type="submit" disabled={busy}>{busy ? "Enviando código..." : "Enviar código de acesso"}</button>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="admin-form">
            <label>Código de 6 dígitos<input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} pattern="[0-9]{6}" required value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" /></label>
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
