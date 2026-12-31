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
- Controles do serviço systemd do usuário para iniciar/parar o agente de comunicação.
- Pareamento do host com token individual, salvo em arquivo local com permissão 600.
- Indicador de heartbeat remoto consultado no Supabase.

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

### 5. Parear com a Vercel

1. Abra https://gamehub-cloud.vercel.app/admin/launcher com sua conta administradora.
2. Na seção **Registrar host CachyOS**, informe um nome e clique em **Cadastrar e gerar token**.
3. Copie o ID do host e o token exibido. O token aparece uma única vez.
4. No Host Manager, abra **Configurações**, informe a URL https://gamehub-cloud.vercel.app, o ID e o token.
5. Salve e abra a aba **Comunicação**.
6. Clique em **Iniciar comunicação**. O daemon fará heartbeat HTTPS e consultará a fila de comandos a cada poucos segundos.

O token fica em ~/.config/skyhub/agent.json, com permissão 0600; não é gravado no SQLite. A variável SUPABASE_SERVICE_ROLE_KEY deve permanecer exclusivamente nas variáveis privadas da Vercel Production. Nunca a copie para o CachyOS.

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

## Comunicação remota e limites atuais

O daemon skyhub-communication.py faz conexão de saída HTTPS com a Vercel,
autentica o host com token individual, envia heartbeat e consulta comandos
autorizados. Não abre porta de entrada no CachyOS. O painel web consegue
solicitar encerramento de sessão e colocar o comando na fila do host.

O executor local skyhub-agent.py aceita perfis allowlist e pode registrar
processos iniciados com um ID de sessão (start ID_DO_JOGO --session-id UUID).
O comando remoto de encerramento só consegue finalizar processos que tenham
sido iniciados e registrados dessa forma. A inicialização automática de jogos
a partir de novas sessões da plataforma, o isolamento multiusuário completo,
cgroups e o streaming ainda precisam ser integrados e testados antes de liberar
jogadores reais.

O indicador de comunicação diferencia serviço local ativo de heartbeat remoto
recente. Se o serviço estiver ativo, mas não houver heartbeat, confira a rede,
o token e os logs do serviço com journalctl --user -u skyhub-communication.service.

A exportação de games.json não instala jogos nem inicia streaming. Após
revisar os perfis, o registro deve ser copiado para /etc/skyhub/games.json
e permanecer administrado pelo host. Não execute o agente como root.

## Remover

Remover o aplicativo e preservar os dados locais:

```bash
bash uninstall.sh
```

Remover também banco SQLite, configurações e registros:

```bash
bash uninstall.sh --purge-data
```
