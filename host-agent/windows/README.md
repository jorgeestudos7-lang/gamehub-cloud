# Sky Hub Host Agent — Windows 10

Instalador inicial do agente local para computadores Windows 10 x64 que atuarão como hosts.

## O que esta versão faz

- Instala em C:\ProgramData\SkyHub\HostAgent e cria C:\SkyHub\Games.
- Cria atalho na Área de Trabalho.
- Usa allowlist de jogos, caminho absoluto e confinamento ao diretório de jogos.
- Inicia um jogo por ID autorizado e encerra sessão registrada por UUID.
- Não instala Sunshine, não abre portas, não recebe comandos da internet e não transmite áudio/vídeo.

**Esta é a base local do host, não uma integração de cloud gaming concluída.**

## Requisitos

Windows 10 x64, preferencialmente 22H2/build 19045, e PowerShell 5.1.
O suporte geral do Windows 10 terminou em 14/10/2025. Use ESU quando elegível e planeje migrar para um sistema com suporte. Não exponha um host desatualizado diretamente à internet.

## Instalação

1. Baixe ou clone o repositório.
2. Abra PowerShell como Administrador.
3. Acesse host-agent\windows.
4. Execute:
   
   Set-ExecutionPolicy -Scope Process Bypass
   .\install-windows.ps1

5. Leia o aviso e digite SIM para confirmar.

## Cadastrar jogos

Edite C:\ProgramData\SkyHub\HostAgent\games.json como administrador. Use games.example.json como modelo, alterando ID e caminhos para jogos instalados dentro de C:\SkyHub\Games. Mantenha enabled como false até validar licença, compatibilidade e execução local.

## Comandos

No PowerShell do usuário que executará o jogo:

   $agent = "$env:ProgramData\SkyHub\HostAgent\skyhub-agent.ps1"
   & $agent list
   & $agent start exemplo-jogo
   & $agent stop-session "UUID-retornado-no-start"

O processo roda na sessão interativa do usuário para acessar desktop, GPU e áudio. Não é um serviço Windows e ainda não oferece sandbox completa ou uso multiusuário simultâneo.

## Remoção

Como Administrador, execute .\uninstall-windows.ps1. Os jogos são preservados. Use -RemoveGameFiles somente se também quiser apagá-los.

## Próxima etapa: streaming no navegador

Sunshine é um host voltado a clientes Moonlight. Sua interface web é para configuração e pareamento, não é um player de jogos no navegador. Antes de incluí-lo no instalador, precisamos validar a compatibilidade da versão com Windows 10 e escolher uma solução que entregue vídeo, áudio e controles ao player web Sky Hub. Esta versão não abre portas no firewall nem no roteador.
