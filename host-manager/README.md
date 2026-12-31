# Sky Hub Host Manager (CachyOS)

Aplicativo desktop nativo em PySide6 para administrar o host sem terminal. Esta é
a primeira base da interface: configurações locais, autenticação administrativa
por e-mail/senha contra Supabase, trilha local de auditoria e controles do serviço
de comunicação via systemd do usuário.

## Instalação de desenvolvimento

```bash
sudo pacman -S python python-pip
cd host-manager
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python skyhub_manager.py
```

## Banco local

O aplicativo cria `~/.local/share/skyhub-manager/manager.sqlite3` (SQLite) para
URL/chave pública do Supabase, nome do host e histórico local. Senhas não são
armazenadas. Tokens de renovação são mantidos no chaveiro do sistema via
Python keyring (Secret Service/KWallet), não no SQLite.

## Identidade

O login usa Supabase Auth e exige `app_metadata.role = admin`. A chave
publishable/anon pode ser guardada localmente; nunca use service_role ou chave
secreta no desktop. O administrador precisa existir no projeto Supabase e ter
o papel atribuído por um operador autorizado.

## Comunicação

Os botões controlam exclusivamente o serviço de usuário
`skyhub-communication.service` com `systemctl --user`. Eles não executam
comandos arbitrários, não usam sudo e não abrem portas. O daemon de comunicação
remota ainda precisa ser implementado, instalado e protegido antes de o estado
de conexão representar uma ligação real com a Vercel. Neste estágio, o painel
só controla a presença/estado do serviço local.

## Próximas entregas

- Daemon de comunicação de saída autenticada (mTLS, credenciais curtas,
  replay protection e heartbeats).
- Provisionamento seguro do serviço systemd e pareamento do host.
- Telas para jogos, perfis locais, GPU/driver, streaming e isolamento.
- Sincronização das configurações operacionais com o painel web, mantendo
  SQLite como cache/configuração local do host.
