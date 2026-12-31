$ErrorActionPreference="Stop"
$root=Join-Path $env:LOCALAPPDATA "SkyHub\HostAgent"
New-Item -ItemType Directory -Path $root -Force|Out-Null
Write-Host "Configuração de conexão do Sky Hub Games Cloud" -ForegroundColor Cyan
$cloud=Read-Host "URL da plataforma (ex.: https://gamehub-cloud.vercel.app)"
$hostId=Read-Host "ID do host gerado no painel administrativo"
$secureToken=Read-Host "Token de pareamento (entrada oculta)" -AsSecureString
$token=[System.Net.NetworkCredential]::new("",$secureToken).Password
if($cloud -notmatch '^https://[^/]+/?$'){throw "Informe uma URL HTTPS válida, sem caminho adicional."}
if($hostId -notmatch '^[0-9a-fA-F-]{36}$'){throw "ID de host inválido."}
if($token.Length -lt 40 -or $token.Length -gt 256){throw "Token inválido."}
$gamesRoot=Read-Host "Pasta raiz dos jogos (Enter para C:\SkyHub\Games)"
if([string]::IsNullOrWhiteSpace($gamesRoot)){$gamesRoot="C:\SkyHub\Games"}
if(-not [IO.Path]::IsPathRooted($gamesRoot) -or -not (Test-Path -LiteralPath $gamesRoot -PathType Container)){throw "A pasta raiz informada precisa existir e ser um caminho absoluto."}
$gamesRoot=[IO.Path]::GetFullPath($gamesRoot)
$registry=Join-Path $env:ProgramData "SkyHub\HostAgent\games.json"
$config=@{cloud_url=$cloud.TrimEnd('/');host_id=$hostId;host_token=$token;games_root=$gamesRoot;registry=$registry}
$path=Join-Path $root "stream-agent.json"
$config|ConvertTo-Json|Set-Content -LiteralPath $path -Encoding UTF8
$acl=Get-Acl $path;$acl.SetAccessRuleProtection($true,$false)
$rules=@(
 [System.Security.AccessControl.FileSystemAccessRule]::new("SYSTEM","FullControl","Allow"),
 [System.Security.AccessControl.FileSystemAccessRule]::new("BUILTIN\Administrators","FullControl","Allow"),
 [System.Security.AccessControl.FileSystemAccessRule]::new([System.Security.Principal.WindowsIdentity]::GetCurrent().User,"FullControl","Allow")
)
foreach($entry in $rules){$acl.SetAccessRule($entry)}
Set-Acl -LiteralPath $path -AclObject $acl
Write-Host "Host configurado. Inicie Sky Hub Stream Host pelo atalho da área de trabalho." -ForegroundColor Green
