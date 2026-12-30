# GameHub Cloud

Base inicial do GameHub Cloud: interface web, arquitetura de controle de sessões e esquema inicial do banco.

## Estado desta entrega

- Interface inicial em Next.js App Router.
- Modelo de dados para perfis, catálogo, hosts e sessões.
- Restrição no banco para impedir mais de uma sessão ocupada simultaneamente.
- RLS habilitada nas quatro tabelas.
- Projeto Supabase dedicado em São Paulo; migration inicial aplicada e verificada.
- Sem conexão com host de jogos ou streaming ainda.
- Nenhuma credencial secreta incluída neste repositório.

## Requisitos

- Node.js 22+
- npm
- Projeto Supabase

## Executar localmente

```bash
npm install
cp .env.example .env.local
npm run dev
```

Preencha `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` no `.env.local`. Sem essas variáveis, a interface inicial permanece em modo de demonstração.

## Banco de dados

A migration `supabase/migrations/202612300001_initial_gamehub.sql` corresponde ao esquema inicial já aplicado no projeto Supabase GameHub Cloud. Revise-a antes de aplicar em outro ambiente.

## Próximas etapas

1. Implementar cadastro/login com sessão SSR por cookies e confirmação de e-mail.
2. Implementar operações server-side transacionais para reservar/liberar a sessão única.
3. Implementar Game Host Agent com conexão de saída autenticada e protocolo restrito.
4. Integrar streaming WebRTC e testar latência, banda e TURN.
5. Adicionar monitoramento, limites de sessão e proteção contra abuso.
6. Integrar jogos somente após validação de origem e licença.

## Segurança

- Nunca colocar `service_role`, `sb_secret_*`, JWT secret, senha do banco ou tokens em arquivos versionados ou variáveis `NEXT_PUBLIC_*`.
- A chave publicável do Supabase é destinada ao cliente; RLS e autorização server-side continuam obrigatórias.
- O navegador não escolhe caminhos de executáveis nem envia comandos de shell.
- O host deve aceitar somente tarefas autenticadas e assinadas, com IDs de jogos previamente permitidos.
- O Game Host deve rodar em ambiente isolado, sem acesso aos volumes pessoais.
- A restrição de sessão única no banco é proteção adicional; não substitui autorização server-side.
- Arquivos `.env*` locais são ignorados pelo Git.
