# Sky Hub Host Manager — desenho funcional

## Produto

O Launcher passa a ser entendido como **Sky Hub Host Manager**: um aplicativo
desktop nativo executado no CachyOS, não uma página web e não um conjunto de
comandos de terminal. Ele será a central operacional do host.

## Módulos previstos

1. Visão geral: estado do host, agente, Vercel, heartbeat, GPU, memória, CPU e
   sessões.
2. Central de Comunicação: iniciar/parar conexão, modo drenagem, desconexão
   imediata, latência, último heartbeat e histórico.
3. Catálogo e jogos: instalar/registrar jogos, validar executáveis, perfis
   aprovados, compatibilidade e estado de publicação.
4. Sessões: jogador, jogo, consumo, duração, iniciar/parar e motivo de falha.
5. Usuários e permissões: identidade administrativa e auditoria.
6. Streaming: encoder, resolução, FPS, bitrate, áudio, dispositivos e teste.
7. Host: GPU/driver, armazenamento, rede, atualizações e manutenção.
8. Configurações: Supabase, identidade do host, política de segurança e
   armazenamento local.

## Persistência

SQLite local é a fonte das configurações específicas do host e cache operacional.
Segredos devem ficar no chaveiro do sistema (Secret Service/KWallet), nunca em
texto puro no SQLite. O estado autoritativo de jogadores, saldo, pedidos e
sessões permanece no Supabase. A sincronização será explícita e auditável.

## Autenticação

Login por e-mail contra Supabase Auth. O servidor valida o papel
`app_metadata.role=admin`; a aplicação desktop nunca concede a si mesma
privilégios. Senha não é persistida. Tokens de renovação ficam no chaveiro do
desktop. O daemon de comunicação deverá receber credenciais próprias, curtas e
revogáveis, não reutilizar a senha do administrador.

## Comunicação segura

O agente deve iniciar conexão de saída autenticada, preferencialmente mTLS ou
protocolo equivalente com identidade por host, heartbeat e comandos assinados/
autorizados. Não expor endpoint administrativo de entrada no host. Parar a
conexão impede novas sessões; modo drenagem permite que sessões existentes
terminem. A desconexão imediata deve ser uma ação separada, confirmada e
auditada.

## Estado desta entrega

Foi criado o esqueleto desktop com autenticação Supabase, banco SQLite local,
chaveiro do sistema, trilha de auditoria e controles systemd. O daemon de rede,
pareamento real com a Vercel e as demais telas operacionais ainda não estão
implementados; não representar o botão como uma conexão remota já funcional.
