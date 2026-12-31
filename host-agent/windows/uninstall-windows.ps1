[CmdletBinding()]
param([switch]$RemoveGameFiles)
$ErrorActionPreference="Stop"
$id=[Security.Principal.WindowsIdentity]::GetCurrent();$pr=New-Object Security.Principal.WindowsPrincipal($id)
if(-not $pr.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw "Execute como Administrador."}
$dst=Join-Path $env:ProgramData "SkyHub\HostAgent";$lnk=Join-Path ([Environment]::GetFolderPath("CommonDesktopDirectory")) "Sky Hub Host Agent.lnk"
if(Test-Path $lnk){Remove-Item -LiteralPath $lnk -Force};if(Test-Path $dst){Remove-Item -LiteralPath $dst -Recurse -Force}
if($RemoveGameFiles -and (Test-Path "C:\SkyHub\Games")){$a=Read-Host "Apagar jogos em C:\SkyHub\Games? Digite APAGAR";if($a -ceq "APAGAR"){Remove-Item -LiteralPath "C:\SkyHub\Games" -Recurse -Force}else{Write-Host "Jogos preservados."}}
Write-Host "Agente removido; jogos preservados por padrão." -ForegroundColor Green
