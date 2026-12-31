# Sky Hub Host Agent — CachyOS

Primeira etapa do agente Linux: um executor local e restrito de perfis de jogos.
Ele ainda não abre portas de rede, não recebe comandos do navegador e não está
ligado à API web. Isso é intencional: a integração remota só será adicionada
depois de autenticação forte, autorização por sessão e isolamento por jogador.

## Requisitos

- CachyOS/Arch Linux atualizado
- Python 3.11+
- Usuário de sistema dedicado `skyhub` (não root)
- Jogos instalados em `/srv/skyhub/games`

## Instalação inicial

Crie o usuário e os diretórios como administrador:

```bash
sudo useradd --system --create-home --home-dir /var/lib/skyhub --shell /usr/bin/nologin skyhub
sudo install -d -o root -g skyhub -m 0750 /opt/skyhub/agent
sudo install -d -o skyhub -g skyhub -m 0750 /srv/skyhub/games
sudo install -d -o root -g skyhub -m 0750 /etc/skyhub
```

Copie `skyhub-agent.py` para `/opt/skyhub/agent/`, `agent.example.json`
para `/etc/skyhub/agent.json` e `games.example.json` para
`/etc/skyhub/games.json`. Ajuste proprietário e permissões para que o
usuário skyhub possa ler os arquivos, mas não alterá-los.

## Uso

```bash
sudo -u skyhub python /opt/skyhub/agent/skyhub-agent.py list
sudo -u skyhub python /opt/skyhub/agent/skyhub-agent.py start example-game
```

O perfil de exemplo vem desabilitado. Só habilite um jogo depois de instalar
e validar seu executável. Os caminhos de executável e diretório de trabalho
precisam permanecer dentro de `games_root`.

## Controles já aplicados

- Lista de permissões por ID de jogo.
- Executável absoluto e confinado à raiz de jogos.
- Argumentos vêm exclusivamente do registro administrado no host.
- Execução com lista de argumentos, sem shell.
- Ambiente reduzido e sem stdin.
- O agente não escuta rede e não aceita instruções do jogador.

## Próximas etapas

1. Inventariar GPU, driver, áudio, display e codecs no host CachyOS.
2. Selecionar backend de sessão/streaming e validar um jogo de teste.
3. Executar cada sessão em usuário/namespace ou contêiner isolado, com cgroups.
4. Criar daemon remoto com mTLS, tokens de curta duração, replay protection,
   rate limit e autorização vinculada a uma sessão ativa.
5. Integrar o agente ao backend Sky Hub sem expor portas administrativas.

Não execute o agente como root. Não exponha uma API de execução remota. Este
protótipo não constitui ainda uma sandbox completa: antes de aceitar jogadores,
o isolamento de processos, arquivos, GPU, áudio e rede deve ser implementado
e testado no host real.
