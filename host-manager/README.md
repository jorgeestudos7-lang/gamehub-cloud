# Sky Hub Host Manager — CachyOS

Aplicativo desktop nativo para administrar o host de cloud gaming sem usar a
linha de comando no uso cotidiano. A interface é construída com PySide6.

## O que esta versão oferece

- Dashboard com identificação do host e métricas locais de CPU, RAM e disco.
- Login por e-mail/senha no Supabase Auth, exigindo `app_metadata.role=admin`.
- Configurações locais em SQLite: URL, chave publishable, nome do host e raiz de jogos.
- Biblioteca local de perfis de jogos: adicionar, editar, remover e habilitar/desabilitar.
- Validação básica de executáveis e diretórios dentro da raiz de jogos.
- Exportação do registro local para `games.json`.
- Consulta de sessões no Supabase, quando autenticado e autorizado pelas políticas RLS.
- Histórico local de atividades.
- Controles do serviço systemd do usuário para iniciar/parar o serviço de comunicação.

## Instalação no CachyOS

### 1. Preparar dependências do sistema

Abra o terminal uma única vez:

```bash
sudo pacman -S --needed python python-pip python-virtualenv
```

### 2. Baixar o projeto

```bash
git clone https://github.com/jorgeestudos7-lang/gamehub-cloud.git
cd gamehub-cloud/host-manager
```

Se o repositório já estiver no computador, entre na pasta `host-manager`.

### 3. Instalar a interface

```bash
bash install.sh
```

O instalador cria um ambiente Python isolado em
`~/.local/share/skyhub-manager/venv`, instala as dependências e adiciona
**Sky Hub Host Manager** ao menu de aplicativos do ambiente gráfico.

Para iniciar manualmente:

```bash
~/.local/bin/skyhub-host-manager
```

### 4. Configurar a plataforma

Na aba **Configurações**:

1. Informe a URL do projeto Supabase.
2. Informe somente a chave publishable/anon (nunca service_role).
3. Defina um nome para este host.
4. Informe a raiz de instalação dos jogos, por padrão `/srv/skyhub/games`.
5. Clique em **Salvar configurações**.
6. Entre com o e-mail e senha de uma conta com `app_metadata.role=admin`.

A senha não é armazenada. O token de renovação, quando suportado pelo chaveiro
desktop, fica no Secret Service/KWallet; o SQLite guarda configurações não
secretas e histórico local.

## Banco local e arquivos

- Banco SQLite: `~/.local/share/skyhub-manager/manager.sqlite3`
- Registro exportado: `~/.local/share/skyhub-manager/games.json`
- Aplicativo: `~/.local/share/skyhub-manager/app/`
- Ambiente Python: `~/.local/share/skyhub-manager/venv/`

Faça backup de `~/.local/share/skyhub-manager` para preservar configurações
e cadastros locais. Não compartilhe o banco sem revisar seu conteúdo.

## Limitações desta entrega

Esta versão entrega a interface administrativa local e a base de gerenciamento.
O daemon remoto que estabelece conexão segura de saída com a Vercel ainda não
está implementado. O indicador atual informa o estado do serviço systemd local,
não confirma conectividade com a nuvem. Os botões de comunicação só funcionarão
depois que o daemon real e a unidade `skyhub-communication.service` forem
instalados.

A exportação de `games.json` não instala jogos nem inicia streaming. O agente
de execução atual é um protótipo local. Antes de aceitar jogadores, será
necessário implementar pareamento seguro do host, autorização curta, heartbeat,
isolamento por sessão, cgroups e backend de streaming validado.

Nunca coloque service_role, chaves privadas, certificados ou credenciais de host
no código ou no SQLite.

## Remover

Remover o aplicativo e preservar os dados locais:

```bash
bash uninstall.sh
```

Remover também banco SQLite, configurações e registros:

```bash
bash uninstall.sh --purge-data
```
