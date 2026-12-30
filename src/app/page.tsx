const games = [
  { title: "Cyberpunk 2077", genre: "AÇÃO • RPG", platform: "NIGHT CITY", art: "cyber", accent: "NEON DISTRICT" },
  { title: "Forza Horizon 5", genre: "CORRIDA • MUNDO ABERTO", platform: "MÉXICO", art: "racing", accent: "FULL THROTTLE" },
  { title: "Minecraft", genre: "SANDBOX • CRIATIVIDADE", platform: "SEU PRÓPRIO MUNDO", art: "craft", accent: "BUILD ANYTHING" },
  { title: "Elden Ring", genre: "AÇÃO • FANTASIA", platform: "THE LANDS BETWEEN", art: "elden", accent: "RISE, TARNISHED" },
  { title: "Fortnite", genre: "BATTLE ROYALE", platform: "DROP IN", art: "fortnite", accent: "LAST ONE STANDING" },
  { title: "Red Dead Redemption 2", genre: "AVENTURA • WESTERN", platform: "THE FRONTIER", art: "western", accent: "A WILD WORLD" },
];

const features = [
  { number: "01", title: "Jogue no navegador", text: "A proposta é acessar seus jogos por streaming, sem precisar instalar um cliente dedicado." },
  { number: "02", title: "Uma sessão por vez", text: "Uma fila organizada controla o acesso e mantém a experiência justa para todos." },
  { number: "03", title: "Segurança em primeiro lugar", text: "O host de jogos será isolado, sem abrir acesso aos arquivos ou à rede pessoal." },
];

export default function Home() {
  return (
    <main className="site-shell">
      <nav className="topbar">
        <a className="brand" href="#" aria-label="Sky Hub Games Cloud - início">
          <span className="brand-symbol"><span /></span>
          <span className="brand-name">SKY HUB <b>GAMES CLOUD</b></span>
        </a>
        <div className="nav-links"><a href="#catalogo">Jogos</a><a href="#como-funciona">Como funciona</a></div>
        <a className="nav-cta" href="#catalogo">Explorar <span>↗</span></a>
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
          <div className="orbit orbit-a" /><div className="orbit orbit-b" />
          <div className="planet planet-back" /><div className="planet planet-main"><div className="planet-shine" /></div>
          <div className="floating-chip chip-top"><span>✦</span> PLAY BEYOND LIMITS</div>
          <div className="floating-chip chip-bottom"><span className="chip-live" /> CLOUD SYSTEM / ONLINE SOON</div>
          <div className="art-cross cross-one">✳</div><div className="art-cross cross-two">✧</div>
        </div>
        <div className="hero-bottom-line"><span>PLAY WITHOUT LIMITS</span><span>SCROLL TO EXPLORE ↓</span></div>
      </section>

      <section className="catalog-section" id="catalogo">
        <div className="section-heading">
          <div><div className="section-kicker">ESCOLHA SUA PRÓXIMA AVENTURA</div><h2>Um catálogo de <em>possibilidades.</em></h2></div>
          <p>Uma vitrine inicial dos universos que queremos trazer para a Sky Hub. Os títulos são demonstrativos e ainda dependem de compatibilidade, licenciamento e configuração do host.</p>
        </div>
        <div className="catalog-toolbar"><span><b>01—06</b> / VITRINE DE JOGOS</span><span className="catalog-status"><i /> CATÁLOGO EM PREPARAÇÃO</span></div>
        <div className="game-grid">
          {games.map((game, index) => (
            <article className="game-card" key={game.title}>
              <div className={`game-art art-${game.art}`}>
                <div className="art-topline"><span>SKY HUB SELECT</span><span>0{index + 1}</span></div>
                <div className="art-graphic"><span className="graphic-word">{game.accent}</span><span className="graphic-orb" /></div>
                <span className="coming-tag">EM BREVE</span>
              </div>
              <div className="game-info"><div><span className="game-genre">{game.genre}</span><h3>{game.title}</h3><span className="game-platform">{game.platform}</span></div><span className="game-arrow">↗</span></div>
            </article>
          ))}
        </div>
        <div className="catalog-footnote"><span>ⓘ</span> Vitrine conceitual. Nenhum destes jogos está confirmado como disponível para jogar neste momento.</div>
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
