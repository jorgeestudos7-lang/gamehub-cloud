# Sky Hub Games Cloud — host Windows 10

## Componentes do host

- `install-windows.ps1`: prepara diretórios e ACLs do host Windows 10 x64.
- `skyhub-agent.ps1`: executor local antigo, com allowlist de jogos.
- `stream_host.py`: host WebRTC empacotado como `SkyHub-Stream-Host.exe` no instalador.
- `configure-stream-host.ps1`: grava URL, ID do host e token no perfil do usuário Windows.
- `games.json`: registro local de jogos permitido, mantido por administrador.
- `SkyHub-Host-Setup.iss`: empacota o host e dependências no instalador Inno Setup.

O processo de streaming roda na sessão interativa do usuário Windows, não como serviço, para acessar desktop, áudio e entrada. O host faz polling HTTPS de comandos autenticados e nunca abre uma porta HTTP de controle.

## Fluxo de sessão beta

1. Um administrador registra o host e copia a credencial individual.
2. O host Windows é configurado e inicia heartbeat pelo endpoint `/api/host-agent`.
3. O painel de operações cria uma sessão de teste para jogador, jogo e host online.
4. O host recebe apenas o ID/slug do jogo, valida o perfil na allowlist local e inicia o executável.
5. O navegador autenticado do dono da sessão publica uma oferta SDP; o host responde com SDP por endpoints protegidos por credenciais do host.
6. A mídia segue diretamente por WebRTC P2P: captura de tela, áudio WASAPI loopback e DataChannel de teclado/mouse.

O SDP é armazenado temporariamente na tabela `game_session_signals`, protegida por RLS sem acesso direto de anon/authenticated. Os endpoints server-side validam a propriedade da sessão ou a credencial vinculada ao host.

## Escopo e limites da versão beta

- Windows 10 x64; captura do monitor principal em 1280×720, com codificação WebRTC por software.
- Áudio do dispositivo padrão via WASAPI loopback quando suportado pelo driver.
- Teclado e mouse via DataChannel; gamepad ainda não está incluído.
- STUN público para conexão direta. TURN não foi configurado, portanto NAT restritivo, CGNAT ou firewall podem impedir a conexão.
- Uma sessão ocupada por vez, conforme índice de exclusividade da base.
- Sessões criadas pelo painel administrativo são testes sem cobrança automática por tempo.
- Sem encoder de hardware NVENC/AMF/QSV, bitrate adaptativo, múltiplos monitores, HDR ou reconexão transparente.
- O host transmite a tela principal inteira; fechar janelas e notificações privadas antes de iniciar.
- Não há sandbox forte para o jogo; só são aceitos perfis configurados localmente e caminhos confinados a `C:\SkyHub\Games`.

## Segurança

- O token de host é armazenado como hash no banco; o arquivo local fica no perfil do usuário Windows.
- O host usa HTTPS para controle e WebRTC para mídia; não encaminhe portas do roteador.
- O browser só sinaliza sessões pertencentes ao usuário autenticado.
- O host só aceita jogos habilitados no arquivo local; nunca aceita comando, caminho ou argumento arbitrário do navegador.
- O Windows 10 encerrou suporte geral em 14/10/2025. O instalador avisa, mas não remove nem contorna a necessidade de atualizações de segurança.

## Validação pendente

GitHub Actions compila o executável Windows e o instalador. Ainda são necessários testes em hardware Windows 10 real, diferentes GPUs/drivers, áudio WASAPI, redes domésticas/CGNAT e latência sob carga. A compilação em runner Windows não substitui validação de ponta a ponta.
