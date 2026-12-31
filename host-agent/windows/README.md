# Sky Hub Streaming Host — Windows 10 x64

Host de streaming WebRTC para Windows 10 x64. O computador executa o jogo localmente e envia vídeo e áudio ao player web Sky Hub, recebendo teclado e mouse pelo canal de dados WebRTC.

## O que esta versão implementa

- Captura a tela principal do Windows e transmite vídeo por WebRTC (VP8).
- Captura o áudio de saída do Windows via WASAPI loopback quando o dispositivo permite.
- Recebe teclado e mouse do navegador pelo DataChannel.
- Conecta ao backend Sky Hub por HTTPS com token individual do host.
- Só inicia IDs de jogos presentes em `C:\ProgramData\SkyHub\HostAgent\games.json` e habilitados.
- Executa o jogo na sessão interativa do usuário; não instala serviço de sistema.
- Usa STUN público para tentativa de conexão direta entre host e navegador.

## Limitações importantes desta primeira versão

- É uma versão beta técnica, não uma promessa de compatibilidade universal. A compatibilidade do processo de captura depende de drivers, GPU, áudio e permissões do Windows.
- A conexão P2P pode falhar em redes com NAT restritivo, CGNAT ou firewall; TURN ainda não está configurado.
- O vídeo usa codificação WebRTC por software e resolução inicial 1280×720; desempenho varia conforme CPU/GPU e jogo.
- Captura somente o monitor principal. Feche janelas e notificações privadas antes de transmitir.
- Entrada inicial cobre teclado e mouse; gamepad, múltiplos monitores, HDR, encoder NVENC/AMF/QSV, bitrate adaptativo e reconexão transparente ainda não estão implementados.
- A sessão de teste criada pelo painel administrativo não desconta créditos nem calcula cobrança por duração.
- O Windows 10 encerrou o suporte geral em 14/10/2025. Este instalador não remove avisos de compatibilidade nem substitui atualizações de segurança.

## Instalação

1. Execute `SkyHub-Streaming-Host-Setup.exe` como Administrador.
2. No painel Sky Hub, abra **Administração → Operações → Hosts e conexão** e cadastre este computador. Copie o ID e o token gerados.
3. No menu Iniciar, abra **Configurar conexão Sky Hub** e informe:
   - URL: `https://gamehub-cloud.vercel.app`
   - ID do host
   - Token de pareamento
4. Cadastre jogos em \`C:\ProgramData\SkyHub\HostAgent\games.json\`. Use \`games.example.json\` como modelo. Durante a configuração você escolhe a raiz permitida: o padrão é \`C:\SkyHub\Games\`, mas pode informar a pasta \`steamapps\common\` para aproveitar jogos já instalados na Steam. Cada executável e diretório de trabalho precisa ficar dentro da raiz escolhida; habilite apenas jogos instalados e licenciados.
5. Entre no Windows com o usuário que executará os jogos e inicie **Sky Hub Stream Host** pela Área de Trabalho. Mantenha a janela aberta durante as sessões.

As credenciais do host ficam em `%LOCALAPPDATA%\SkyHub\HostAgent\stream-agent.json`, protegidas pelas permissões da conta Windows. Não compartilhe esse arquivo nem o token.

## Iniciar uma sessão de teste

1. Deixe o host conectado e confirme que aparece como **online** em Operações.
2. Abra **Streaming WebRTC** no painel administrativo.
3. Selecione jogador, jogo habilitado e host online; crie a sessão de teste.
4. Compartilhe o link do player com o jogador. O jogador precisa estar autenticado na própria conta Sky Hub.

## Segurança

- O host não aceita executáveis, comandos, argumentos ou caminhos enviados pelo navegador. O servidor só encaminha IDs de jogos configurados localmente.
- O token de host é armazenado como hash no backend e mantido no perfil local do usuário Windows.
- Não encaminhe portas do roteador para o computador host. O transporte de mídia tenta conexão WebRTC direta.
- O DataChannel aceita apenas teclas mapeadas e movimentos/cliques de mouse.
- Este beta não deve ser exposto em computadores compartilhados nem em sessões Windows com dados pessoais abertos.

## Diagnóstico

- Se o host não ficar online, confira URL, ID, token, acesso HTTPS e se o executável está em execução.
- Se a sessão não iniciar, confira o ID do jogo e os caminhos em `games.json`.
- Se a tela não chegar ao navegador, a rede pode exigir TURN; STUN sozinho não atravessa todos os tipos de NAT.
- Se não houver áudio, verifique o dispositivo de saída padrão do Windows e se WASAPI loopback é suportado pelo driver.
- Se a captura ficar lenta, teste um jogo menos exigente e feche programas em segundo plano.

## Remoção

Execute o desinstalador do Windows. Os jogos e as credenciais no perfil do usuário não são apagados automaticamente; remova-os manualmente se desejar.
