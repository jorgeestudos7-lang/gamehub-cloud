# Sky Hub Games Cloud — arquitetura CachyOS

## Decisão

CachyOS será a distribuição Linux de referência para os hosts de jogos. A
aplicação web, autenticação, carteira e pagamentos continuam independentes do
sistema operacional do host.

## Componentes

- **Web/API:** Next.js na Vercel.
- **Dados e identidade:** Supabase.
- **Host de jogos:** CachyOS, com agente local Sky Hub.
- **Runtime:** Steam/Proton e demais runtimes apenas conforme compatibilidade
  verificada de cada título.
- **Sessões:** processos isolados por jogador, com limites de CPU/RAM e
  política de rede.
- **Streaming:** backend ainda a selecionar e validar; não presumir que
  streaming já está operacional.

## Fluxo pretendido

1. Jogador autentica-se e seleciona um jogo publicado e operacional.
2. Backend valida direito de uso, saldo e capacidade disponível.
3. Backend emite uma autorização de sessão de curta duração.
4. Host valida autorização e perfil local previamente aprovado.
5. Runtime inicia dentro do isolamento atribuído à sessão.
6. Streaming entrega áudio/vídeo/controles ao jogador.
7. Ao terminar, o host encerra os processos e backend liquida a sessão.

## Regras de segurança

- Nunca aceitar shell, caminho de executável, argumentos ou variáveis de
  ambiente fornecidos pelo jogador.
- Nunca executar o agente como root.
- Não publicar uma API administrativa diretamente na internet.
- Usar identidade mútua entre backend e host, autorização de curta duração,
  proteção contra replay e logs auditáveis.
- Isolar processos, arquivos, dispositivos, GPU e rede por sessão.
- Só liberar catálogo para execução após teste real de compatibilidade.

## Estado

O primeiro protótipo do agente local está em `host-agent/`. Ele só executa
perfis locais explicitamente autorizados, não oferece endpoint de rede e não
deve ser considerado pronto para produção ou multiusuário.
