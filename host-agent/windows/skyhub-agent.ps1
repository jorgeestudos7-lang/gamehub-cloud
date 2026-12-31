[CmdletBinding()]
param(
 [Parameter(Mandatory=$true,Position=0)][ValidateSet("list","start","stop-session")][string]$Command,
 [Parameter(Position=1)][string]$GameId,
 [Parameter(Position=2)][string]$SessionId
)
$ErrorActionPreference="Stop"
$Root=Join-Path $env:ProgramData "SkyHub\HostAgent"
$ConfigPath=Join-Path $Root "agent.json"
$StateDir=Join-Path $env:LOCALAPPDATA "SkyHub\HostAgent"
$SessionsPath=Join-Path $StateDir "sessions.json"
function Read-Json([string]$Path) {
 if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Arquivo não encontrado: $Path" }
 $v=Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json
 if ($null -eq $v) { throw "JSON inválido: $Path" }; return $v
}
function Get-HostConfig {
 $c=Read-Json $ConfigPath
 return @{Root=[IO.Path]::GetFullPath([string]$c.games_root);Registry=[IO.Path]::GetFullPath([string]$c.registry)}
}
function Test-UnderRoot([string]$Path,[string]$Base) {
 $p=[IO.Path]::GetFullPath($Path).TrimEnd('\')
 $basePath=[IO.Path]::GetFullPath($Base).TrimEnd('\')
 if ($p.Equals($basePath,[StringComparison]::OrdinalIgnoreCase)) { return $true }
 $b=$basePath+'\'
 return $p.StartsWith($b,[StringComparison]::OrdinalIgnoreCase)
}
function Get-Profiles {
 $c=Get-HostConfig; $d=Read-Json $c.Registry
 if ($null -eq $d.games) { throw "games.json precisa conter games." }
 return @{Root=$c.Root;Games=$d.games}
}
function Get-Errors([string]$Id,$P,[string]$RootPath) {
 $e=@()
 if ($null -eq $P) { return @("perfil não encontrado") }
 if ($P.enabled -ne $true) { $e+="perfil desabilitado" }
 $x=[string]$P.executable
 if ([string]::IsNullOrWhiteSpace($x) -or -not [IO.Path]::IsPathRooted($x)) { $e+="executable precisa ser caminho absoluto" }
 else { try { $f=[IO.Path]::GetFullPath($x); if (-not (Test-UnderRoot $f $RootPath)) {$e+="executável fora de games_root"} elseif (-not (Test-Path -LiteralPath $f -PathType Leaf)) {$e+="executável não encontrado"} } catch {$e+="caminho do executável inválido"} }
 $w=[string]$P.working_directory; if ([string]::IsNullOrWhiteSpace($w)) {$w=$RootPath}
 try {$f=[IO.Path]::GetFullPath($w); if (-not (Test-UnderRoot $f $RootPath)) {$e+="diretório de trabalho fora de games_root"} elseif (-not (Test-Path -LiteralPath $f -PathType Container)) {$e+="diretório de trabalho não encontrado"}} catch {$e+="diretório de trabalho inválido"}
 if ($null -ne $P.args -and @($P.args | Where-Object {$_ -isnot [string]}).Count -gt 0) {$e+="args precisa ser lista de textos"}
 if ($Id -notmatch '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$') {$e+="ID de jogo inválido"}
 return $e
}
function Load-Sessions {
 if (-not (Test-Path $SessionsPath)) {return @{}}
 $raw=Get-Content -LiteralPath $SessionsPath -Raw -Encoding UTF8
 if ([string]::IsNullOrWhiteSpace($raw)) {return @{}}
 $o=ConvertFrom-Json $raw; $m=@{}
 if ($o -is [System.Management.Automation.PSCustomObject]) {foreach($p in $o.PSObject.Properties){$m[$p.Name]=$p.Value}}
 return $m
}
function Save-Sessions($S) {
 if (-not (Test-Path $StateDir)) {New-Item -ItemType Directory -Path $StateDir -Force | Out-Null}
 $tmp="$SessionsPath.tmp"; $S | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $tmp -Encoding UTF8
 Move-Item -LiteralPath $tmp -Destination $SessionsPath -Force
}
function Quote-Arg([string]$v) {
 if ($v.Length -eq 0) {return '""'}; if ($v -notmatch '[\s"]') {return $v}
 $q=$v -replace '(\\*)"', '$1$1\"'; $q=$q -replace '(\\+)$', '$1$1'
 return '"'+$q+'"'
}
function Start-Game([string]$Id) {
 if ($Id -notmatch '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$') {throw "ID inválido."}
 $l=Get-Profiles; $p=$l.Games.PSObject.Properties[$Id].Value
 if ($null -eq $p) {throw "Jogo não autorizado: ID ausente na allowlist local."}
 $errors=@(Get-Errors $Id $p $l.Root)
 if ($errors.Count -gt 0) {throw ("Inicialização bloqueada: "+($errors -join "; "))}
 $exe=[IO.Path]::GetFullPath([string]$p.executable); $wd=[string]$p.working_directory
 if ([string]::IsNullOrWhiteSpace($wd)) {$wd=$l.Root}
 $arguments=@($p.args | ForEach-Object {Quote-Arg ([string]$_)})
 $psi=New-Object Diagnostics.ProcessStartInfo
 $psi.FileName=$exe; $psi.WorkingDirectory=[IO.Path]::GetFullPath($wd); $psi.Arguments=$arguments -join " "
 $psi.UseShellExecute=$false; $psi.CreateNoWindow=$false
 $proc=[Diagnostics.Process]::Start($psi); if ($null -eq $proc) {throw "O Windows não iniciou o processo."}
 $sid=[guid]::NewGuid().ToString(); $s=Load-Sessions
 $s[$sid]=@{session_id=$sid;game_id=$Id;pid=$proc.Id;start_ticks=$proc.StartTime.ToUniversalTime().Ticks;created_at=[DateTime]::UtcNow.ToString("o")}
 Save-Sessions $s
 [pscustomobject]@{game_id=$Id;session_id=$sid;pid=$proc.Id;status="started"} | ConvertTo-Json -Compress
}
function Stop-Session([string]$Id) {
 $g=[guid]::Empty; if (-not [guid]::TryParse($Id,[ref]$g)) {throw "ID de sessão inválido."}
 $s=Load-Sessions; $key=$g.ToString(); if (-not $s.ContainsKey($key)) {throw "Sessão não encontrada neste usuário."}
 $r=$s[$key]; $p=Get-Process -Id ([int]$r.pid) -ErrorAction SilentlyContinue
 if ($null -eq $p) {$s.Remove($key);Save-Sessions $s;throw "Processo já encerrou; registro removido."}
 if ($p.StartTime.ToUniversalTime().Ticks -ne [long]$r.start_ticks) {$s.Remove($key);Save-Sessions $s;throw "PID reutilizado; processo não foi encerrado."}
 & "$env:SystemRoot\System32\taskkill.exe" /PID ([string]$p.Id) /T /F | Out-Null
 if ($LASTEXITCODE -ne 0) {throw "Windows não confirmou encerramento da árvore de processos."}
 $s.Remove($key);Save-Sessions $s
 [pscustomobject]@{session_id=$key;status="terminated"} | ConvertTo-Json -Compress
}
try {
 switch($Command) {
  "list" {$l=Get-Profiles;foreach($p in $l.Games.PSObject.Properties){$e=@(Get-Errors $p.Name $p.Value $l.Root);[pscustomobject]@{game_id=$p.Name;status=$(if($e.Count -eq 0){"READY"}else{"BLOCKED"});errors=$e}}}
  "start" {if([string]::IsNullOrWhiteSpace($GameId)){throw "Informe o ID do jogo."};Start-Game $GameId}
  "stop-session" {if([string]::IsNullOrWhiteSpace($SessionId)){$SessionId=$GameId};if([string]::IsNullOrWhiteSpace($SessionId)){throw "Informe o UUID da sessão."};Stop-Session $SessionId}
 }
} catch {[Console]::Error.WriteLine("Sky Hub Host Agent: "+$_.Exception.Message);exit 1}
