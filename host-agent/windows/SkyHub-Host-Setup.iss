#define MyAppName "Sky Hub Host Agent"
#define MyAppVersion "0.1.0"
#define MyPublisher "Sky Hub Games Cloud"
#define SourceDir AddBackslash(SourcePath)

[Setup]
AppId={{6CDBB1C8-95D6-4A4E-9E4D-8A37B6A21D41}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyPublisher}
DefaultDirName={autopf64}\Sky Hub\Host Agent
DefaultGroupName=Sky Hub Host Agent
OutputDir=output
OutputBaseFilename=SkyHub-Host-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
UninstallDisplayName=Sky Hub Host Agent
Uninstallable=yes
CloseApplications=no
DisableProgramGroupPage=yes
SetupLogging=yes

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Files]
Source: "{#SourceDir}skyhub-agent.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceDir}install-windows.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceDir}uninstall-windows.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceDir}games.example.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceDir}README.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\Sky Hub Host Agent - Instrucoes"; Filename: "{app}\README.md"
Name: "{autodesktop}\Sky Hub Host Agent"; Filename: "{cmd}"; Parameters: "/c powershell.exe -NoProfile -ExecutionPolicy Bypass -File ""%ProgramData%\SkyHub\HostAgent\skyhub-agent.ps1"" list"; WorkingDir: "{app}"; IconFilename: "{sys}\shell32.dll"; IconIndex: 25

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\install-windows.ps1"" -AllowUnsupportedWindows10"; StatusMsg: "Instalando o agente local Sky Hub..."; Flags: runhidden waituntilterminated; RunOnceId: "SkyHubHostInstall"

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\uninstall-windows.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "SkyHubHostUninstall"

[Code]
function InitializeSetup(): Boolean;
var
  ResultCode: Integer;
begin
  if not IsWin64 then
  begin
    MsgBox('O Sky Hub Host exige Windows de 64 bits.', mbError, MB_OK);
    Result := False;
    exit;
  end;
  if (GetWindowsVersion < 100000000) then
  begin
    MsgBox('Este instalador exige Windows 10.', mbError, MB_OK);
    Result := False;
    exit;
  end;
  Result := MsgBox(
    'ATENCAO: o suporte geral do Windows 10 terminou em 14/10/2025.' + #13#10 +
    'Mantenha o Windows atualizado e use ESU quando elegivel.' + #13#10#13#10 +
    'Esta versao instala somente o agente local. Ela NAO transmite jogos para o navegador.' + #13#10#13#10 +
    'Deseja continuar?',
    mbConfirmation, MB_YESNO) = IDYES;
end;
