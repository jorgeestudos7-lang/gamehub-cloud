# Sky Hub Games Cloud

Plataforma de cloud gaming em desenvolvimento, com catálogo público gerenciado pelo Supabase.

## Infraestrutura de jogos Linux\n\n- CachyOS definido como sistema operacional de referência dos hosts de jogos.\n- Protótipo local do agente Linux em `host-agent/`, com perfis allowlist e sem endpoint de rede.\n- Arquitetura documentada em `docs/architecture-cachyos.md`.\n- O host ainda não está conectado à aplicação e o streaming não está habilitado.\n\n## Estado desta entrega\n
- Interface Next.js App Router.
- Catálogo público alimentado dinamicamente pela tabela public.games do Supabase.
- Imagens de divulgação externas com URL de origem e crédito registrados por jogo.
- Painel web em /admin/catalogo para criar, editar, ordenar, publicar e remover jogos.
- Controle de acesso do painel por app_metadata.role = "admin", validado novamente por RLS no banco.
- Catálogo e painel usam o mesmo Supabase tanto na Vercel quanto em execução local, conforme as variáveis de ambiente.
- Títulos de demonstração aparecem como "EM BREVE"; não estão confirmados para streaming.
- Sem conexão com host de jogos ou streaming ainda.

## Executar localmente

    npm install
    cp .env.example .env.local
    npm run dev

Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY no .env.local. A aplicação local e a publicada consultam o mesmo catálogo quando apontam para o mesmo projeto Supabase.

## Administração do catálogo

Acesse /admin/catalogo e entre com uma conta autenticada que tenha app_metadata.role = "admin".

Para conceder a primeira permissão:
1. No Supabase, abra Authentication → Users e selecione a conta que será administradora.
2. Edite Raw App Metadata, preservando os campos existentes e acrescentando "role": "admin".
3. Salve e faça logout/login novamente para renovar o JWT.

Não use user_metadata para permissões: esse campo é editável pelo próprio usuário. O banco valida a função em app_metadata através de RLS. Nunca exponha service_role ou chaves secretas no navegador.

O painel aceita URL HTTPS de imagem, URL da página de origem e crédito/atribuição. Prefira imagens oficiais ou cujo uso esteja autorizado; uma imagem publicamente acessível não é automaticamente livre de direitos autorais. A URL de origem fica registrada para consulta.

## Banco de dados

- Migration inicial: supabase/migrations/202612300001_initial_gamehub.sql
- Catálogo e gestão: supabase/migrations/202612300002_catalogue_media_and_management.sql

published controla a visibilidade na vitrine. enabled é um estado operacional separado e não libera uma sessão por si só. A autorização real de jogos dependerá do backend e do host.

## Segurança

- RLS habilitada nas tabelas expostas.
- Leitura pública apenas de jogos publicados; operações de escrita somente para administradores.
- O navegador usa apenas chave publishable.
- Nenhum comando arbitrário ou caminho de executável vem do jogador.
- O host de jogos deverá operar isolado e sem acesso aos volumes pessoais.
