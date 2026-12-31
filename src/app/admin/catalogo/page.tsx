"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import OperationsAdminPage from "../launcher/page";

type Game = {
  id: string; slug: string; title: string; description: string | null; genre: string | null;
  platform: string | null; image_url: string | null; image_alt: string | null;
  image_source_url: string | null; image_credit: string | null; enabled: boolean;
  published: boolean; sort_order: number;
};
type Draft = Omit<Game, "id">;
type AdminUser = { id: string; email?: string; app_metadata?: Record<string, unknown> };
type PlatformSettings = { id: boolean; hourly_rate_cents: number | null; currency: string; credit_packages: CreditPackage[] };
type CreditPackage = { amount_cents: number; name: string; detail: string; enabled: boolean; sort_order: number };
type PlayerProfile = { id: string; email: string | null; display_name: string | null; is_admin: boolean; created_at: string };
const emptyDraft: Draft = {
  slug: "", title: "", description: "", genre: "", platform: "", image_url: "",
  image_alt: "", image_source_url: "", image_credit: "", enabled: false, published: false, sort_order: 100,
};
function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export default function CatalogAdminPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [games, setGames] = useState<Game[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"catalogo" | "precos" | "creditos" | "usuarios" | "pagamentos" | "operacoes">("catalogo");
  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogFilter, setCatalogFilter] = useState<"todos" | "publicados" | "rascunhos" | "disponiveis" | "em-breve">("todos");
  const [playerSearch, setPlayerSearch] = useState("");
  const [hourlyPrice, setHourlyPrice] = useState("");
  const [creditPackages, setCreditPackages] = useState<CreditPackage[]>([]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadGames() {
    const { data, error } = await supabase.from("games").select("*").order("sort_order").order("title");
    if (error) { setMessage(error.message); return; }
    setGames((data ?? []) as Game[]);
  }
  async function loadPlayers() {
    const { data, error } = await supabase.from("profiles").select("id,email,display_name,is_admin,created_at").order("created_at", { ascending: false });
    if (error) { setMessage("Não foi possível carregar os usuários. Confira se a migration de diretório de jogadores foi aplicada: " + error.message); return; }
    setPlayers((data ?? []) as PlayerProfile[]);
  }
  async function loadSettings() {
    const { data, error } = await supabase.from("platform_settings").select("id,hourly_rate_cents,currency,credit_packages").eq("id", true).maybeSingle();
    if (error) { setMessage("Não foi possível carregar os preços: " + error.message); return; }
    setHourlyPrice(data?.hourly_rate_cents == null ? "" : (data.hourly_rate_cents / 100).toFixed(2));
    setCreditPackages(Array.isArray(data?.credit_packages) ? data.credit_packages as CreditPackage[] : []);
    setSettingsLoaded(true);
  }
  async function checkUser() {
    const { data } = await supabase.auth.getUser();
    const current = data.user as AdminUser | null;
    setUser(current);
    if (current?.app_metadata?.role === "admin") { await Promise.all([loadGames(), loadSettings(), loadPlayers()]); }
    setChecking(false);
  }
  useEffect(() => { void checkUser(); }, []);

  async function sendCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false },
    });
    setBusy(false);
    if (error) { setMessage("Não foi possível enviar o código: " + error.message); return; }
    setCodeSent(true);
    setMessage("Se este e-mail estiver cadastrado no Supabase, você receberá um código de acesso. Confira também o spam.");
  }
  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const { data, error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(), token: otp.trim(), type: "email",
    });
    setBusy(false);
    if (error) { setMessage("Código inválido ou expirado. Solicite outro código. " + error.message); return; }
    const current = data.user as AdminUser | null;
    setUser(current);
    if (current?.app_metadata?.role === "admin") {
      await Promise.all([loadGames(), loadSettings(), loadPlayers()]);
      setMessage("Acesso administrativo confirmado.");
    } else {
      await supabase.auth.signOut();
      setUser(null);
      setMessage("Este e-mail foi autenticado, mas não possui a função de administrador. O acesso foi encerrado.");
    }
    setOtp("");
  }
  async function signOut() {
    await supabase.auth.signOut(); setUser(null); setGames([]); setMessage(""); setCodeSent(false);
  }
  async function savePricing(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number(hourlyPrice.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 99999) { setMessage("Informe um valor por hora válido, maior que zero."); return; }
    const cents = Math.round(parsed * 100);
    setBusy(true); setMessage("");
    const { error } = await supabase.from("platform_settings").upsert({
      id: true, hourly_rate_cents: cents, currency: "BRL", updated_at: new Date().toISOString(), updated_by: user?.id,
    }, { onConflict: "id" });
    setBusy(false);
    if (error) { setMessage("Falha ao salvar o preço: " + error.message); return; }
    setHourlyPrice((cents / 100).toFixed(2));
    setMessage("Preço por hora salvo com sucesso.");
  }
  async function saveCreditPackages() {
    const normalized = creditPackages.map((item, index) => ({
      amount_cents: Math.round(Number(item.amount_cents)),
      name: item.name.trim().slice(0, 40),
      detail: item.detail.trim().slice(0, 100),
      enabled: Boolean(item.enabled),
      sort_order: Number.isFinite(item.sort_order) ? item.sort_order : (index + 1) * 10,
    }));
    if (!normalized.length) { setMessage("Cadastre pelo menos um pacote de créditos."); return; }
    if (normalized.some(item => !Number.isInteger(item.amount_cents) || item.amount_cents < 2000 || item.amount_cents > 100000000 || !item.name)) {
      setMessage("Cada pacote precisa ter nome e valor entre R$ 20,00 e R$ 1.000.000,00."); return;
    }
    if (new Set(normalized.map(item => item.amount_cents)).size !== normalized.length) {
      setMessage("Não pode haver dois pacotes com o mesmo valor."); return;
    }
    setBusy(true); setMessage("");
    const { error } = await supabase.from("platform_settings").update({
      credit_packages: normalized, updated_at: new Date().toISOString(), updated_by: user?.id,
    }).eq("id", true);
    setBusy(false);
    if (error) { setMessage("Falha ao salvar os pacotes: " + error.message); return; }
    setCreditPackages(normalized);
    setMessage("Pacotes de créditos atualizados. Os novos valores já estão disponíveis para os jogadores.");
  }
  function editGame(game: Game) {
    setEditingId(game.id);
    setDraft({
      slug: game.slug, title: game.title, description: game.description || "", genre: game.genre || "",
      platform: game.platform || "", image_url: game.image_url || "", image_alt: game.image_alt || "",
      image_source_url: game.image_source_url || "", image_credit: game.image_credit || "",
      enabled: game.enabled, published: game.published, sort_order: game.sort_order,
    });
    setMessage(""); window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function newGame() { setEditingId(null); setDraft(emptyDraft); setMessage(""); }
  async function saveGame(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.title.trim()) { setMessage("Informe o nome do jogo."); return; }
    const payload = {
      ...draft, slug: draft.slug.trim() || slugify(draft.title),
      description: draft.description || null, genre: draft.genre || null, platform: draft.platform || null,
      image_url: draft.image_url || null, image_alt: draft.image_alt || null,
      image_source_url: draft.image_source_url || null, image_credit: draft.image_credit || null,
      sort_order: Number(draft.sort_order) || 100, updated_at: new Date().toISOString(),
    };
    if (payload.image_url && !payload.image_url.startsWith("https://")) { setMessage("A imagem precisa usar um endereço HTTPS."); return; }
    if (payload.image_source_url && !payload.image_source_url.startsWith("https://")) { setMessage("A fonte da imagem precisa usar HTTPS."); return; }
    setBusy(true); setMessage("");
    const result = editingId
      ? await supabase.from("games").update(payload).eq("id", editingId)
      : await supabase.from("games").insert(payload);
    setBusy(false);
    if (result.error) { setMessage(result.error.message); return; }
    setMessage(editingId ? "Jogo atualizado." : "Jogo cadastrado.");
    setEditingId(null); setDraft(emptyDraft); await loadGames();
  }
  async function setGameFlag(game: Game, field: "published" | "enabled", value: boolean) {
    setBusy(true); setMessage("");
    const { error } = await supabase.from("games").update({ [field]: value, updated_at: new Date().toISOString() }).eq("id", game.id);
    setBusy(false);
    if (error) { setMessage("Não foi possível atualizar " + game.title + ": " + error.message); return; }
    setGames(current => current.map(item => item.id === game.id ? { ...item, [field]: value } : item));
    setMessage(field === "published" ? (value ? "Jogo publicado." : "Jogo retirado da página inicial.") : (value ? "Jogo marcado como disponível." : "Jogo marcado como em breve."));
  }
  async function deleteGame(game: Game) {
    if (!window.confirm("Excluir " + game.title + " do catálogo?")) return;
    const { error } = await supabase.from("games").delete().eq("id", game.id);
    if (error) { setMessage(error.message); return; }
    setMessage("Jogo removido."); await loadGames();
  }

  if (checking) return <main className="admin-shell"><p>Verificando acesso...</p></main>;
  if (!user) return (
    <main className="admin-shell">
      <a className="admin-back" href="/">← Voltar para a Sky Hub</a>
      <section className="admin-login">
        <span className="admin-eyebrow">SKY HUB • ACESSO RESTRITO</span><h1>Painel administrativo</h1>
        <p>Informe o e-mail já cadastrado na autenticação do Supabase. Enviaremos um código de segurança de 6 dígitos; não há cadastro público nem senha neste painel.</p>
        {!codeSent ? (
          <form onSubmit={sendCode} className="admin-form">
            <label>E-mail do administrador<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@seudominio.com" /></label>
            <button type="submit" disabled={busy}>{busy ? "Enviando código..." : "Enviar código por e-mail"}</button>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="admin-form">
            <label>Código de 6 dígitos recebido por e-mail<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} pattern="[0-9]{6}" required value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="000000" /></label>
            <button type="submit" disabled={busy || otp.trim().length !== 6}>{busy ? "Validando..." : "Confirmar e entrar"}</button>
            <button type="button" className="admin-secondary" disabled={busy} onClick={() => { setCodeSent(false); setOtp(""); setMessage(""); }}>Usar outro e-mail / reenviar</button>
          </form>
        )}
        {message && <p className="admin-message">{message}</p>}
      </section>
    </main>
  );
  if (user.app_metadata?.role !== "admin") return (
    <main className="admin-shell"><section className="admin-login">
      <span className="admin-eyebrow">ACESSO NÃO AUTORIZADO</span><h1>Administrador necessário</h1>
      <p>A conta {user.email || "autenticada"} não possui <code>role: admin</code> nos metadados protegidos do Supabase.</p>
      <p>O acesso foi encerrado. O papel precisa ser atribuído pelo proprietário do projeto em Authentication → Users → usuário → Raw App Metadata. Não use User Metadata para permissões.</p>
      <button type="button" onClick={signOut}>Voltar ao login</button>
    </section></main>
  );

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div><a className="admin-back" href="/">← Ver site</a><span className="admin-eyebrow">SKY HUB • CENTRAL DE CONTROLE</span><h1>Painel administrativo</h1><p>Catálogo, preços e preparação dos meios de pagamento em um só lugar.</p></div>
        <button type="button" className="admin-secondary" onClick={signOut}>Sair ({user.email})</button>
      </header>
      <nav className="admin-tabs" aria-label="Seções administrativas">\n        <button className={activeTab === "operacoes" ? "active" : ""} onClick={() => { setActiveTab("operacoes"); setMessage(""); }}>Operações e infraestrutura</button>
        <button className={activeTab === "catalogo" ? "active" : ""} onClick={() => { setActiveTab("catalogo"); setMessage(""); }}>Catálogo de games</button>
        <button className={activeTab === "precos" ? "active" : ""} onClick={() => { setActiveTab("precos"); setMessage(""); }}>Valor por hora</button>
        <button className={activeTab === "creditos" ? "active" : ""} onClick={() => { setActiveTab("creditos"); setMessage(""); }}>Pacotes de créditos</button>
        <button className={activeTab === "usuarios" ? "active" : ""} onClick={() => { setActiveTab("usuarios"); setMessage(""); }}>Jogadores ({players.length})</button>
        <button className={activeTab === "pagamentos" ? "active" : ""} onClick={() => { setActiveTab("pagamentos"); setMessage(""); }}>Pagamentos</button>
      </nav>
      {activeTab === "operacoes" && <OperationsAdminPage />}\n      {activeTab === "catalogo" && <>
      <section className="admin-metrics">
        <article><span>JOGOS CADASTRADOS</span><strong>{games.length}</strong></article>
        <article><span>PUBLICADOS</span><strong>{games.filter(g => g.published).length}</strong></article>
        <article><span>DISPONÍVEIS</span><strong>{games.filter(g => g.enabled && g.published).length}</strong></article>
        <article><span>EM BREVE</span><strong>{games.filter(g => !g.enabled).length}</strong></article>
      </section>
      <div className="admin-catalog-toolbar">
        <input aria-label="Buscar jogos" value={catalogSearch} onChange={e => setCatalogSearch(e.target.value)} placeholder="Buscar por nome, gênero ou slug..." />
        <select aria-label="Filtrar catálogo" value={catalogFilter} onChange={e => setCatalogFilter(e.target.value as typeof catalogFilter)}>
          <option value="todos">Todos os jogos</option><option value="publicados">Publicados</option><option value="rascunhos">Rascunhos</option><option value="disponiveis">Disponíveis</option><option value="em-breve">Em breve</option>
        </select>
      </div>
      <div className="admin-layout">
        <section className="admin-editor">
          <div className="admin-panel-heading"><h2>{editingId ? "Editar jogo" : "Adicionar jogo"}</h2>{editingId && <button type="button" className="admin-text-button" onClick={newGame}>Cancelar edição</button>}</div>
          <form className="admin-form" onSubmit={saveGame}>
            <div className="admin-two-col">
              <label>Nome do jogo<input required value={draft.title} onChange={e => setDraft({...draft,title:e.target.value,slug: draft.slug || slugify(e.target.value)})} placeholder="Ex.: Cyberpunk 2077" /></label>
              <label>Identificador (slug)<input required value={draft.slug} onChange={e => setDraft({...draft,slug:e.target.value})} placeholder="cyberpunk-2077" /></label>
            </div>
            <label>Descrição<textarea rows={3} value={draft.description || ""} onChange={e => setDraft({...draft,description:e.target.value})} /></label>
            <div className="admin-two-col">
              <label>Gênero<input value={draft.genre || ""} onChange={e => setDraft({...draft,genre:e.target.value})} placeholder="AÇÃO • RPG" /></label>
              <label>Plataforma / cenário<input value={draft.platform || ""} onChange={e => setDraft({...draft,platform:e.target.value})} placeholder="PC • NIGHT CITY" /></label>
            </div>
            <label>URL pública da imagem (HTTPS)<input type="url" value={draft.image_url || ""} onChange={e => setDraft({...draft,image_url:e.target.value})} placeholder="https://..." /></label>
            {draft.image_url && <div className="admin-image-preview"><img src={draft.image_url} alt={draft.image_alt || "Prévia da imagem do jogo"} /><span>Prévia da imagem</span></div>}
            <label>Texto alternativo da imagem<input value={draft.image_alt || ""} onChange={e => setDraft({...draft,image_alt:e.target.value})} placeholder="Descrição objetiva da imagem" /></label>
            <label>URL da fonte / página de origem<input type="url" value={draft.image_source_url || ""} onChange={e => setDraft({...draft,image_source_url:e.target.value})} placeholder="https://..." /></label>
            <label>Crédito / atribuição<input value={draft.image_credit || ""} onChange={e => setDraft({...draft,image_credit:e.target.value})} placeholder="Ex.: imagem oficial do fabricante" /></label>
            <label>Posição no catálogo<input type="number" min="0" value={draft.sort_order} onChange={e => setDraft({...draft,sort_order:Number(e.target.value)})} /></label>
            <div className="admin-checks">
              <label><input type="checkbox" checked={draft.published} onChange={e => setDraft({...draft,published:e.target.checked})} /> Publicar na página inicial</label>
              <label><input type="checkbox" checked={draft.enabled} onChange={e => setDraft({...draft,enabled:e.target.checked})} /> Marcar como disponível para jogar</label>
            </div>
            <p className="admin-hint">“Disponível para jogar” é apenas um estado visual; a liberação real depende da integração e validação do host.</p>
            <button type="submit" disabled={busy}>{busy ? "Salvando..." : editingId ? "Salvar alterações" : "Adicionar ao catálogo"}</button>
          </form>
        </section>
        <section className="admin-list">
          <div className="admin-panel-heading"><h2>Jogos cadastrados ({games.length})</h2><button type="button" className="admin-text-button" onClick={newGame}>+ Novo</button></div>
          {games.filter(game => {
            const q = catalogSearch.trim().toLowerCase();
            const matches = !q || [game.title, game.slug, game.genre, game.platform].some(value => (value || "").toLowerCase().includes(q));
            const filtered = catalogFilter === "todos" || (catalogFilter === "publicados" && game.published) || (catalogFilter === "rascunhos" && !game.published) || (catalogFilter === "disponiveis" && game.enabled) || (catalogFilter === "em-breve" && !game.enabled);
            return matches && filtered;
          }).map(game => <article className="admin-game-row" key={game.id}>
            {game.image_url ? <img src={game.image_url} alt="" /> : <div className="admin-no-image">SEM FOTO</div>}
            <div className="admin-game-details"><strong>{game.title}</strong><span>{game.genre || "Sem gênero"} • {game.published ? "Publicado" : "Rascunho"} • {game.enabled ? "Disponível" : "Em breve"}</span></div>
            <div className="admin-game-actions">
              <button type="button" className="admin-text-button" onClick={() => void setGameFlag(game, "published", !game.published)} disabled={busy}>{game.published ? "Despublicar" : "Publicar"}</button>
              <button type="button" className="admin-text-button" onClick={() => void setGameFlag(game, "enabled", !game.enabled)} disabled={busy}>{game.enabled ? "Desativar" : "Ativar"}</button>
              <button type="button" className="admin-text-button" onClick={() => editGame(game)}>Editar</button>
            </div>
            <button type="button" className="admin-delete" onClick={() => void deleteGame(game)} aria-label={"Excluir " + game.title}>×</button>
          </article>)}
        </section>
      </div>
      </>}
      {activeTab === "creditos" && <section className="admin-single-panel">
        <span className="admin-eyebrow">CONFIGURAÇÃO DA CARTEIRA</span><h2>Pacotes de créditos disponíveis</h2>
        <p>Defina os valores e nomes que aparecerão na área do jogador. O valor mínimo atual é R$ 20,00 por pacote; os pedidos novos só aceitam valores habilitados nesta lista. Pedidos antigos não são alterados.</p>
        <div className="admin-credit-package-list">
          {creditPackages.map((item, index) => <article className="admin-credit-package-row" key={index}>
            <label>Nome do pacote<input value={item.name} maxLength={40} onChange={event => setCreditPackages(current => current.map((entry, i) => i === index ? { ...entry, name: event.target.value } : entry))} /></label>
            <label>Valor (R$)<input type="number" min="20" max="1000000" step="0.01" value={(item.amount_cents / 100).toFixed(2)} onChange={event => setCreditPackages(current => current.map((entry, i) => i === index ? { ...entry, amount_cents: Math.round(Number(event.target.value) * 100) } : entry))} /></label>
            <label>Descrição<input value={item.detail} maxLength={100} onChange={event => setCreditPackages(current => current.map((entry, i) => i === index ? { ...entry, detail: event.target.value } : entry))} /></label>
            <label className="admin-check-label"><input type="checkbox" checked={item.enabled} onChange={event => setCreditPackages(current => current.map((entry, i) => i === index ? { ...entry, enabled: event.target.checked } : entry))} /> Disponível para compra</label>
            <button type="button" className="admin-delete" aria-label="Remover pacote" onClick={() => setCreditPackages(current => current.filter((_, i) => i !== index))}>×</button>
          </article>)}
        </div>
        <div className="admin-credit-package-actions">
          <button type="button" className="admin-secondary" onClick={() => setCreditPackages(current => [...current, { amount_cents: 2000, name: "Novo pacote", detail: "", enabled: true, sort_order: (current.length + 1) * 10 }])}>+ Adicionar pacote</button>
          <button type="button" onClick={() => void saveCreditPackages()} disabled={busy || !settingsLoaded}>{busy ? "Salvando..." : "Salvar pacotes de créditos"}</button>
        </div>
      </section>}
      {activeTab === "usuarios" && <section className="admin-single-panel admin-users-panel">
        <span className="admin-eyebrow">GESTÃO DE CONTAS</span><h2>Jogadores e administradores</h2>
        <p>Diretório sincronizado com as contas do Supabase Auth. A função administrativa é somente leitura nesta tela: permissões privilegiadas continuam sendo controladas nos metadados protegidos do Supabase, nunca pelo navegador.</p>
        <div className="admin-users-toolbar"><input aria-label="Buscar usuários" value={playerSearch} onChange={e => setPlayerSearch(e.target.value)} placeholder="Buscar por e-mail ou nome..." /><button type="button" className="admin-secondary" onClick={() => void loadPlayers()} disabled={busy}>Atualizar lista</button></div>
        <div className="admin-user-stats"><span>{players.length} contas registradas</span><span>{players.filter(p => p.is_admin).length} administradores</span><span>{players.filter(p => !p.is_admin).length} jogadores</span></div>
        <div className="admin-user-list">{players.filter(p => [p.email, p.display_name].some(v => (v || "").toLowerCase().includes(playerSearch.trim().toLowerCase()))).map(player => <article key={player.id}>
          <div><strong>{player.display_name || "Jogador sem nome"}</strong><span>{player.email || "E-mail não disponível"}</span><small>Desde {new Date(player.created_at).toLocaleDateString("pt-BR")}</small></div>
          <span className={player.is_admin ? "admin-role admin-role-admin" : "admin-role"}>{player.is_admin ? "ADMINISTRADOR" : "JOGADOR"}</span>
        </article>)}{players.length === 0 && <p className="admin-hint">Nenhuma conta sincronizada ainda. Novos usuários serão adicionados automaticamente após a migration.</p>}</div>
      </section>}
      {activeTab === "precos" && <section className="admin-single-panel">
        <span className="admin-eyebrow">CONFIGURAÇÃO COMERCIAL</span><h2>Preço de acesso por hora</h2>
        <p>Defina o valor-base que será usado no cálculo das sessões e, futuramente, na criação das cobranças. O preço não inicia nem cobra sessões por conta própria.</p>
        <form className="admin-form admin-price-form" onSubmit={savePricing}>
          <label>Valor por hora (R$)<input type="number" min="0.01" max="99999" step="0.01" required value={hourlyPrice} onChange={e => setHourlyPrice(e.target.value)} placeholder="Ex.: 5,90" /></label>
          <div className="admin-price-preview"><span>PREÇO CONFIGURADO</span><strong>{hourlyPrice ? Number(hourlyPrice.replace(",", ".")).toLocaleString("pt-BR", {style:"currency",currency:"BRL"}) : "Ainda não definido"}</strong><small>por hora de jogo • BRL</small></div>
          <button type="submit" disabled={busy || !settingsLoaded}>{busy ? "Salvando..." : "Salvar valor por hora"}</button>
        </form>
      </section>}
      {activeTab === "pagamentos" && <section className="admin-single-panel">
        <span className="admin-eyebrow">PROVEDOR DE PAGAMENTO</span><h2>Mercado Pago • Pix integrado + Checkout Pro</h2>
        <div className="admin-integration-status"><span className="status-indicator" /> Integração de Pix e cartão implementada • aguardando credenciais privadas e teste real</div>
        <p>O Pix é criado no servidor pela API oficial de pagamentos do Mercado Pago e exibido nesta página por QR Code e código Copia e Cola. Cartões e demais opções usam o Checkout Pro hospedado pelo Mercado Pago.</p>
        <div className="admin-integration-grid">
          <article><span>01 / PIX</span><strong>QR Code + copia e cola</strong><p>Geração no servidor, validade de 30 minutos, chave de idempotência e consulta automática do estado.</p></article>
          <article><span>02 / CARTÃO</span><strong>Checkout Pro hospedado</strong><p>Cartões e outros meios são processados no ambiente oficial do Mercado Pago, sem trafegar dados de cartão pelos servidores da Sky Hub.</p></article>
          <article><span>03 / CARTEIRA</span><strong>Crédito automático protegido</strong><p>O banco confere pedido, pagamento, valor e idempotência. Apenas status aprovado libera saldo.</p></article>
        </div>
        <div className="admin-integration-grid">
          <article><span>VARIÁVEL PRIVADA OBRIGATÓRIA</span><strong>MP_ACCESS_TOKEN</strong><p>Cadastre o Access Token de produção no ambiente Production da Vercel como variável sensível. Não use Client Secret no lugar dele.</p></article>
          <article><span>VARIÁVEL PRIVADA OBRIGATÓRIA</span><strong>MP_WEBHOOK_SECRET</strong><p>Gere/revele a Assinatura secreta em Mercado Pago → Suas integrações → Webhooks e cadastre-a como variável sensível na Vercel.</p></article>
          <article><span>CONFIGURAÇÃO PÚBLICA</span><strong>MP_PUBLIC_KEY + APP_BASE_URL</strong><p>A Public Key já está preparada para o checkout. APP_BASE_URL deve apontar para https://gamehub-cloud.vercel.app.</p></article>
        </div>
        <p className="admin-hint">Webhook de produção: <code>https://gamehub-cloud.vercel.app/api/webhooks/mercadopago</code>. No painel do Mercado Pago, habilite notificações do tópico <code>payment</code>. Os webhooks RivooPay antigos permanecem ativos apenas para concluir pedidos históricos; novas compras usam Mercado Pago.</p>
      </section>}
      {message && <p className="admin-message admin-global-message">{message}</p>}
      <footer className="admin-footnote">Acesso protegido por Supabase Auth + app_metadata.role = admin + políticas RLS no banco.</footer>
    </main>
  );
}
