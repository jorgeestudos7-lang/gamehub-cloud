import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type CatalogGame = {
  id: string; slug: string; title: string; description: string | null; genre: string | null;
  platform: string | null; image_url: string | null; image_alt: string | null;
  image_source_url: string | null; image_credit: string | null; enabled: boolean;
  published: boolean; sort_order: number;
};

const features = [
  { number: "01", title: "Jogue no navegador", text: "A proposta é acessar seus jogos por streaming, sem precisar instalar um cliente dedicado." },
  { number: "02", title: "Uma sessão por vez", text: "Uma fila organizada controla o acesso e mantém a experiência justa para todos." },
  { number: "03", title: "Segurança em primeiro lugar", text: "O host de jogos será isolado, sem abrir acesso aos arquivos ou à rede pessoal." },
];

async function getCatalog(): Promise<CatalogGame[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("games")
      .select("id,slug,title,description,genre,platform,image_url,image_alt,image_source_url,image_credit,enabled,published,sort_order")
      .eq("published", true).order("sort_order", { ascending: true }).order("title", { ascending: true });
    if (error) { console.error("Catalog query failed:", error.message); return []; }
    return (data ?? []) as CatalogGame[];
  } catch (error) {
    console.error("Catalog unavailable:", error);
    return [];
  }
}

export default async function Home() {
  const games = await getCatalog();
  return (
    <main className="site-shell">
      <nav className="topbar">
        <a className="brand" href="#" aria-label="Sky Hub Games Cloud - início"><span className="brand-symbol"><span /></span><span className="brand-name">SKY HUB <b>GAMES CLOUD</b></span></a>
        <div className="nav-links"><a href="#catalogo">Jogos</a><a href="#como-funciona">Como funciona</a></div>
        <a className="nav-cta" href="/conta">Entrar / Criar conta <span>↗</span></a>
      </nav>
      <section className="hero">
        <div className="hero-glow hero-glow-one" /><div className="hero-glow hero-glow-two" />
        <div className="hero-content">
          <div className="hero-kicker"><span className="pulse-dot" /> A NOVA EXPERIÊNCIA DE CLOUD GAMING</div>
          <h1>O seu universo<br />de jogos, <em>nas nuvens.</em></h1>
          <p className="hero-description">Grandes mundos. Grandes partidas. A liberdade de jogar direto do navegador está chegando.</p>
          <div className="hero-actions"><a className="button-primary" href="#catalogo">Ver catálogo <span>↗</span></a><span className="launch-note"><i /> Plataforma em desenvolvimento</span></div>
          <div className="hero-stats"><div><strong>01</strong><span>JOGADOR POR SESSÃO</span></div><div><strong>0</strong><span>INSTALAÇÕES NO NAVEGADOR</span></div><div><strong>∞</strong><span>POSSIBILIDADES</span></div></div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="game-stack">
            {games[1]?.image_url && <div className="hero-game-card hero-game-left"><img src={games[1].image_url} alt="" /><span>{games[1].title}</span></div>}
            {games[2]?.image_url && <div className="hero-game-card hero-game-right"><img src={games[2].image_url} alt="" /><span>{games[2].title}</span></div>}
            <div className="hero-game-card hero-game-main">
              {games[0]?.image_url ? <img src={games[0].image_url} alt="" /> : <div className="hero-game-fallback"><span>SKY HUB</span><b>GAMES</b></div>}
              <div className="hero-game-overlay"><span>SKY HUB EXCLUSIVE</span><strong>{games[0]?.title || "SUA PRÓXIMA PARTIDA"}</strong><small>JOGUE DIRETO DO NAVEGADOR</small></div>
            </div>
          </div>
          <div className="floating-chip chip-top"><span>✦</span> SEU PRÓXIMO JOGO COMEÇA AQUI</div>
          <div className="floating-chip chip-bottom"><span className="chip-live" /> CLOUD GAMING / EM DESENVOLVIMENTO</div>
          <div className="hero-controller" aria-hidden="true"><svg viewBox="0 0 120 72" fill="none"><path d="M34 13h52c10 0 17 7 20 17l9 25c3 9-7 16-15 11L79 51H41L20 66C12 72 2 64 5 55l9-25c3-10 10-17 20-17Z" fill="currentColor" fillOpacity=".12" stroke="currentColor" strokeWidth="2"/><path d="M30 29v18M21 38h18" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/><circle cx="83" cy="32" r="4" fill="currentColor"/><circle cx="96" cy="43" r="4" fill="currentColor"/><circle cx="70" cy="43" r="4" fill="currentColor"/></svg></div>
        </div>
        <div className="hero-bottom-line"><span>PLAY WITHOUT LIMITS</span><span>SCROLL TO EXPLORE ↓</span></div>
      </section>
      <section className="catalog-section" id="catalogo">
        <div className="section-heading">
          <div><div className="section-kicker">ESCOLHA SUA PRÓXIMA AVENTURA</div><h2>Um catálogo de <em>possibilidades.</em></h2></div>
          <p>Conheça os títulos da vitrine Sky Hub. A disponibilidade para jogar será informada individualmente em cada card, conforme compatibilidade, licenciamento e configuração do host.</p>
        </div>
        <div className="catalog-toolbar"><span><b>01—{String(games.length).padStart(2, "0")}</b> / VITRINE DE JOGOS</span><span className="catalog-status"><i /> CATÁLOGO ATUALIZADO PELA PLATAFORMA</span></div>
        {games.length > 0 ? (
          <div className="game-grid">
            {games.map((game, index) => (
              <article className="game-card" key={game.id}>
                <div className="game-art">
                  {game.image_url ? <img className="game-image" src={game.image_url} alt={game.image_alt || ("Imagem de " + game.title)} loading={index < 3 ? "eager" : "lazy"} /> : <div className="art-graphic art-placeholder"><span className="graphic-word">{game.title}</span><span className="graphic-orb" /></div>}
                  <div className="art-topline"><span>SKY HUB SELECT</span><span>{String(index + 1).padStart(2, "0")}</span></div>
                  <span className={game.enabled ? "coming-tag available-tag" : "coming-tag"}>{game.enabled ? "DISPONÍVEL" : "EM BREVE"}</span>
                </div>
                <div className="game-info"><div>
                  <span className="game-genre">{game.genre || "JOGO • CLOUD GAMING"}</span><h3>{game.title}</h3>
                  <span className="game-platform">{game.platform || "PLATAFORMA A CONFIRMAR"}</span>
                  {game.description && <p className="game-description">{game.description}</p>}
                  {game.image_source_url && <a className="game-credit" href={game.image_source_url} target="_blank" rel="noreferrer">Crédito da imagem: {game.image_credit || "fonte original"}</a>}
                </div><span className="game-arrow" aria-hidden="true">↗</span></div>
              </article>
            ))}
          </div>
        ) : <div className="catalog-empty"><strong>Estamos atualizando a vitrine.</strong><span>Os jogos aparecerão aqui assim que forem publicados no painel de catálogo.</span></div>}
        <div className="catalog-footnote"><span>ⓘ</span> A presença de um título no catálogo não significa que ele já esteja liberado para streaming. A disponibilidade depende de compatibilidade, licenciamento e validação técnica.</div>
      </section>
      <section className="experience-section" id="como-funciona">
        <div className="experience-intro"><div className="section-kicker">MAIS QUE JOGAR. É JOGAR COM LIBERDADE.</div><h2>Feita para a diversão.<br /><em>Construída com cuidado.</em></h2><p>A Sky Hub está sendo desenvolvida para oferecer acesso simples, sessões controladas e uma infraestrutura que respeita a privacidade.</p></div>
        <div className="feature-list">{features.map((feature) => <article className="feature-row" key={feature.number}><span className="feature-number">{feature.number}</span><div><h3>{feature.title}</h3><p>{feature.text}</p></div><span className="feature-plus">↗</span></article>)}</div>
      </section>
      <section className="closing-banner"><div><div className="section-kicker">SUA PRÓXIMA PARTIDA COMEÇA AQUI</div><h2>Prepare-se para<br /><em>jogar nas nuvens.</em></h2></div><a className="button-primary" href="#catalogo">Explorar jogos <span>↑</span></a><div className="banner-orb" /></section>
      <footer className="footer"><a className="brand" href="#"><span className="brand-symbol"><span /></span><span className="brand-name">SKY HUB <b>GAMES CLOUD</b></span></a><span>© 2026 SKY HUB GAMES CLOUD</span><span>FEITO PARA JOGAR. PROJETADO PARA PROTEGER.</span></footer>
    </main>
  );
}
