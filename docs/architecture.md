# Arquitetura inicial

## Componentes

- Web app: Next.js, executado na Vercel ou localmente.
- Identity + database: Supabase Auth e PostgreSQL.
- Catálogo: tabela public.games; a vitrine consulta somente registros publicados.
- Administração: rota /admin/catalogo, autenticada, com autorização baseada em app_metadata.role = admin e reforçada por RLS.
- Control plane: operações server-side para fila, reserva, heartbeat e encerramento.
- Game Host Agent: processo dedicado no host isolado; conexão sempre iniciada pelo host para fora.
- Media plane: WebRTC com signaling autenticado e TURN quando necessário.

## Catálogo e mídia

Cada jogo armazena título, slug, descrição, gênero, plataforma, URL da imagem, texto alternativo, fonte/crédito, visibilidade pública, estado operacional e ordem de exibição. A imagem pode ser uma URL HTTPS pública ou, futuramente, um objeto em Supabase Storage. O painel web é a interface única de gestão; em desenvolvimento local, basta apontar o .env.local para o mesmo Supabase para administrar os mesmos dados.

A visibilidade pública (published) é independente da disponibilidade para iniciar uma sessão (enabled). O catálogo não promete que um jogo esteja tecnicamente pronto ou licenciado para streaming.

## Limites de confiança

1. O browser do jogador é não confiável.
2. O browser nunca recebe chaves privilegiadas.
3. O painel administrativo exige app_metadata.role = admin; RLS bloqueia escritas de qualquer outra conta.
4. Nunca usar user_metadata para autorização, pois o usuário pode editá-lo.
5. O host nunca executa comandos arbitrários enviados pela nuvem ou pelo jogador.
6. Cada jogo terá um identificador e caminho de executável fixos em allowlist local.
7. O host de jogos não terá acesso aos volumes que guardam dados pessoais.
8. A sessão será autorizada no backend e confirmada pelo agente do host.

## Máquina de estados

queued -> provisioning -> active -> stopping -> completed

Falhas podem encerrar em failed; o usuário pode desistir enquanto queued, terminando em cancelled.

Apenas provisioning, active e stopping ocupam o slot único do host.

## Fluxo de rede

O agente do host inicia conexões de saída autenticadas. Não se prevê encaminhamento de portas no roteador nem exposição direta do Windows pessoal. O plano de mídia WebRTC pode exigir TURN conforme os testes de conectividade.
