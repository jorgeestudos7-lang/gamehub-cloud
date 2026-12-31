# Sky Hub Games Cloud — host Windows

## Primeira entrega

host-agent/windows contém instalador PowerShell e executor local de perfis allowlist para preparar o Windows como computador host.

## Componentes

- install-windows.ps1: valida Windows 10 x64, alerta sobre fim do suporte, cria diretórios e ACLs.
- skyhub-agent.ps1: lista perfis, inicia perfil autorizado e encerra sessão local registrada.
- games.json: registro administrado no host.
- uninstall-windows.ps1: remove agente e atalho; preserva jogos por padrão.

O agente roda como usuário interativo, não como serviço, para preservar desktop, GPU e áudio.

## Segurança e limites

Não há listener de rede ou execução remota. Jogador não fornece executável, caminho, argumentos ou variáveis de ambiente. Executável e diretório de trabalho devem permanecer em games_root. Sessões registram UUID, PID e horário de início. Ainda não há sandbox forte, isolamento multiusuário, mTLS, autorização remota ou quotas.

## Streaming — próxima etapa

Validar GPU e encoder (NVENC, AMF ou Intel Quick Sync), captura de tela/áudio, transporte de baixa latência, player web com teclado/mouse/Gamepad API, TURN/STUN, tokens de sessão, reconexão e testes reais.

Sunshine pode ser avaliado, mas seu modelo usual utiliza clientes Moonlight. A interface web do Sunshine configura e pareia; não substitui o player web Sky Hub. Verificar a matriz de sistemas operacionais da versão escolhida antes de automatizar sua instalação no Windows 10.

Esta entrega não abre portas de firewall, não instala driver de gamepad e não publica o host na internet.
