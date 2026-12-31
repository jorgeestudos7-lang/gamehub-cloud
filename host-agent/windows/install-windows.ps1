[CmdletBinding()]
param([switch]$AllowUnsupportedWindows10)
$ErrorActionPreference="Stop"
$id=[Security.Principal.WindowsIdentity]::GetCurrent()
$pr=New-Object Security.Principal.WindowsPrincipal($id)
if(-not $pr.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw "Execute como Administrador."}
$os=Get-CimInstance Win32_OperatingSystem
if([string]$os.Caption -notmatch "Windows 10"){throw "Este instalador exige Windows 10. Detectado: $($os.Caption)"}
if(-not [Environment]::Is64BitOperatingSystem){throw "Windows 32 bits não é suportado."}
if([int]$os.BuildNumber -lt 19045){Write-Warning "Windows anterior à versão 22H2/build 19045."}
Write-Warning "O suporte geral do Windows 10 terminou em 14/10/2025. Use ESU quando elegível e planeje migrar para um Windows suportado."
if(-not $AllowUnsupportedWindows10){$a=Read-Host "Confirma instalar o agente local apesar do aviso? Digite SIM";if($a -cne "SIM"){throw "Instalação cancelada."}}
$src=Split-Path -Parent $MyInvocation.MyCommand.Path
$dst=Join-Path $env:ProgramData "SkyHub\HostAgent";$games="C:\SkyHub\Games"
New-Item -ItemType Directory -Path $dst -Force | Out-Null
New-Item -ItemType Directory -Path $games -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $src "skyhub-agent.ps1") -Destination (Join-Path $dst "skyhub-agent.ps1") -Force
if(-not(Test-Path (Join-Path $dst "agent.json"))){@{games_root=$games;registry=(Join-Path $dst "games.json")}|ConvertTo-Json|Set-Content (Join-Path $dst "agent.json") -Encoding UTF8}
if(-not(Test-Path (Join-Path $dst "games.json"))){@{games=@{}}|ConvertTo-Json -Depth 5|Set-Content (Join-Path $dst "games.json") -Encoding UTF8}
icacls (Join-Path $dst "games.json") /grant "BUILTIN\Users:M" | Out-Null
$acl=Get-Acl $dst;$acl.SetAccessRuleProtection($true,$false)
$sys=New-Object Security.AccessControl.FileSystemAccessRule("SYSTEM","FullControl","ContainerInherit,ObjectInherit","None","Allow")
$adm=New-Object Security.AccessControl.FileSystemAccessRule("BUILTIN\Administrators","FullControl","ContainerInherit,ObjectInherit","None","Allow")
$usr=New-Object Security.AccessControl.FileSystemAccessRule("BUILTIN\Users","ReadAndExecute","ContainerInherit,ObjectInherit","None","Allow")
$acl.SetAccessRule($sys);$acl.SetAccessRule($adm);$acl.SetAccessRule($usr);Set-Acl -LiteralPath $dst -AclObject $acl
$cmd=Join-Path $dst "SkyHub Host Agent.cmd"
('@echo off'+[Environment]::NewLine+'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0skyhub-agent.ps1" %*')|Set-Content -LiteralPath $cmd -Encoding ASCII
$desk=[Environment]::GetFolderPath("CommonDesktopDirectory");$w=New-Object -ComObject WScript.Shell
$lnk=$w.CreateShortcut((Join-Path $desk "Sky Hub Host Agent.lnk"));$lnk.TargetPath=$cmd;$lnk.WorkingDirectory=$dst;$lnk.Description="Gerenciador local Sky Hub Games Cloud";$lnk.Save()
Write-Host "Agente instalado em $dst" -ForegroundColor Green
Write-Host "Jogos em $games. Cadastre perfis em $dst\games.json."
Write-Host "Streaming WebRTC instalado. Configure o host pelo atalho Configurar conexão Sky Hub e inicie Sky Hub Stream Host."
