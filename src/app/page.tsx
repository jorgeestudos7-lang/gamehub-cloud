const features = [
  { number: "01", title: "Acesso pelo navegador", text: "A experiência será entregue por streaming, sem instalar um cliente de jogo." },
  { number: "02", title: "Fila transparente", text: "A plataforma organizará os pedidos e permitirá apenas uma sessão de jogo por vez." },
  { number: "03", title: "Ambiente isolado", text: "O computador pessoal não será disponibilizado diretamente aos jogadores." },
];

export default function Home() {
  return (
    <main className="shell">
      <nav className="nav">
        <a className="brand" href="#"><span className="brand-mark">G</span> GAMEHUB <span className="brand-light">CLOUD</span></a>
        <span className="status"><i /> NÚCLEO EM PREPARAÇÃO</span>
      </nav>

      <section className="hero">
        <div className="eyebrow"><span /> CLOUD GAMING • BETA EM DESENVOLVIMENTO</div>
        <h1>Seu próximo jogo.<br /><em>Direto no navegador.</em></h1>
        <p className="lead">Uma nova forma de jogar, com acesso remoto controlado, fila inteligente e transmissão de baixa latência.</p>
        <div className="actions">
          <a className="primary" href="#plataforma">Conhecer a plataforma <span>↗</span></a>
          <span className="note">Acesso antecipado em breve</span>
        </div>
        <div className="preview">
          <div className="preview-top"><div className="dots"><b/><b/><b/></div><span>GAMEHUB / CONTROL CENTER</span><span className="live">● SYSTEM READY</span></div>
          <div className="preview-body">
            <div className="preview-copy"><small>PAINEL DE SESSÃO</small><h2>Uma experiência.<br/>Um jogador por vez.</h2><p>Infraestrutura preparada para controlar cada sessão com segurança.</p></div>
            <div className="session-card"><div className="session-head"><span>STATUS DO HOST</span><span className="pill">AGUARDANDO</span></div><div className="host-icon">▣</div><strong>Game Host</strong><small>Conexão ainda não configurada</small><div className="meter"><i/></div><div className="session-foot"><span>SESSÕES ATIVAS</span><b>0 / 1</b></div></div>
          </div>
        </div>
      </section>

      <section className="features" id="plataforma">
        <div className="section-head"><div><div className="eyebrow">A BASE DA PLATAFORMA</div><h2>Feito para jogar.<br/><em>Projetado para proteger.</em></h2></div><p>Estamos construindo primeiro a camada de controle e segurança. O streaming e a integração com o host entram nas próximas etapas.</p></div>
        <div className="feature-grid">{features.map((item) => <article className="feature" key={item.number}><span>{item.number}</span><h3>{item.title}</h3><p>{item.text}</p></article>)}</div>
      </section>
      <footer><a className="brand" href="#"><span className="brand-mark">G</span> GAMEHUB <span className="brand-light">CLOUD</span></a><span>© 2026 GameHub Cloud · Em desenvolvimento</span></footer>
    </main>
  );
}
