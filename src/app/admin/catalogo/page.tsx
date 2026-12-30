"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Game = {
  id: string; slug: string; title: string; description: string | null; genre: string | null;
  platform: string | null; image_url: string | null; image_alt: string | null;
  image_source_url: string | null; image_credit: string | null; enabled: boolean;
  published: boolean; sort_order: number;
};
type Draft = Omit<Game, "id">;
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
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<{ email?: string; app_metadata?: Record<string, unknown> } | null>(null);
  const [checking, setChecking] = useState(true);
  const [games, setGames] = useState<Game[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadGames() {
    const { data, error } = await supabase.from("games").select("*").order("sort_order").order("title");
    if (error) { setMessage(error.message); return; }
    setGames((data ?? []) as Game[]);
  }
  async function checkUser() {
    const { data } = await supabase.auth.getUser();
    setUser(data.user as typeof user);
    if (data.user?.app_metadata?.role === "admin") await loadGames();
    setChecking(false);
  }
  useEffect(() => { void checkUser(); }, []);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setUser(data.user as typeof user);
    if (data.user.app_metadata?.role === "admin") await loadGames();
    else setMessage("Login realizado, mas esta conta ainda não possui permissão de administrador do catálogo.");
    setPassword("");
  }
  async function signOut() {
    await supabase.auth.signOut(); setUser(null); setGames([]); setMessage("");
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
        <span className="admin-eyebrow">SKY HUB • ÁREA RESTRITA</span><h1>Gerenciar catálogo</h1>
        <p>Entre com sua conta de administrador para adicionar jogos, trocar imagens e controlar a publicação da vitrine.</p>
        <form onSubmit={signIn} className="admin-form">
          <label>E-mail<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label>Senha<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button type="submit" disabled={busy}>{busy ? "Entrando..." : "Entrar"}</button>
        </form>
        {message && <p className="admin-message">{message}</p>}
      </section>
    </main>
  );
  if (user.app_metadata?.role !== "admin") return (
    <main className="admin-shell">
      <a className="admin-back" href="/">← Voltar para a Sky Hub</a>
      <section className="admin-login">
        <span className="admin-eyebrow">ACESSO NÃO AUTORIZADO</span><h1>Permissão de administrador necessária</h1>
        <p>A conta {user.email || "autenticada"} não possui a função <code>role: admin</code> nos metadados protegidos do Supabase.</p>
        <p>O administrador principal deve atribuir essa função em Authentication → Users → usuário → Raw App Metadata. Não use User Metadata para permissões.</p>
        <button type="button" onClick={signOut}>Sair</button>
        {message && <p className="admin-message">{message}</p>}
      </section>
    </main>
  );

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div><a className="admin-back" href="/">← Ver site</a><span className="admin-eyebrow">SKY HUB • PAINEL ADMINISTRATIVO</span><h1>Catálogo de jogos</h1><p>Gerencie imagens, textos, ordem e disponibilidade sem alterar o código do site.</p></div>
        <button type="button" className="admin-secondary" onClick={signOut}>Sair ({user.email})</button>
      </header>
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
            <p className="admin-hint">“Disponível para jogar” é apenas um estado visual neste momento; a liberação real exige integração e validação do host.</p>
            <button type="submit" disabled={busy}>{busy ? "Salvando..." : editingId ? "Salvar alterações" : "Adicionar ao catálogo"}</button>
          </form>
          {message && <p className="admin-message">{message}</p>}
        </section>
        <section className="admin-list">
          <div className="admin-panel-heading"><h2>Jogos cadastrados ({games.length})</h2><button type="button" className="admin-text-button" onClick={newGame}>+ Novo</button></div>
          {games.map(game => (
            <article className="admin-game-row" key={game.id}>
              {game.image_url ? <img src={game.image_url} alt="" /> : <div className="admin-no-image">SEM FOTO</div>}
              <div className="admin-game-details"><strong>{game.title}</strong><span>{game.genre || "Sem gênero"} • {game.published ? "Publicado" : "Rascunho"} • {game.enabled ? "Disponível" : "Em breve"}</span></div>
              <button type="button" className="admin-text-button" onClick={() => editGame(game)}>Editar</button>
              <button type="button" className="admin-delete" onClick={() => void deleteGame(game)} aria-label={"Excluir " + game.title}>×</button>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
