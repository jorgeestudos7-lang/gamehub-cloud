# Arquitetura inicial

## Componentes

- **Web app**: Next.js, executado na Vercel.
- **Identity + database**: Supabase Auth e PostgreSQL.
- **Control plane**: operações server-side para fila, reserva, heartbeat e encerramento.
- **Game Host Agent**: processo dedicado no host isolado; conexão sempre iniciada pelo host para fora.
- **Media plane**: WebRTC com signaling autenticado e TURN quando necessário.

## Limites de confiança

1. O browser do jogador é não confiável.
2. O browser nunca recebe chaves privilegiadas.
3. O host nunca executa comandos arbitrários enviados pela nuvem ou pelo jogador.
4. Cada jogo terá um identificador e caminho de executável fixos em allowlist local.
5. O host de jogos não terá acesso aos volumes que guardam dados pessoais.
6. A sessão será autorizada no backend e confirmada pelo agente do host.

## Máquina de estados

`queued -> provisioning -> active -> stopping -> completed`

Falhas podem encerrar em `failed`; o usuário pode desistir enquanto `queued`, terminando em `cancelled`.

Apenas `provisioning`, `active` e `stopping` ocupam o slot único do host.

## Fluxo de rede

O agente do host inicia conexões de saída autenticadas. Não se prevê encaminhamento de portas no roteador nem exposição direta do Windows pessoal. O plano de mídia WebRTC pode exigir TURN conforme os testes de conectividade.
