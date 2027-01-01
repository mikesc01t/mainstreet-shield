; Beacon Agent — Inno Setup 6 installer (minted)
; Values below are injected by mint-carrier.js --mode iss. Do not hand-edit.
#ifndef ServerUrl
  #define ServerUrl "https://beacon-rmm.myrate619.workers.dev"
#endif
#ifndef Token
  #define Token "REPLACE_ME"
#endif
#ifndef AgentName
  #define AgentName "BeaconAgent"
#endif

#define MyAppName "Beacon Agent"
#define MyAppExeName "beacon-agent.exe"
#define MyAppPublisher "Beacon"
#define MyAppVersion "1.0.0"

[Setup]
AppId={{D1B4A2E1-7A3C-4D5E-9F10-BEAC0A11A001}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\Beacon Agent
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputBaseFilename={#AgentName}-Setup
Compression=lzma2
SolidCompression=yes
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
; Silent mode: /SILENT /SUPPRESSMSGBOXES
DisableWelcomePage=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
; Embed the agent and the guide (place these next to this .iss before building)
Source: "beacon-agent.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "guide.pdf"; DestDir: "{app}"; Flags: ignoreversion

[Code]
function EscapeJson(const S: string): string;
var
  I: Integer;
begin
  Result := '';
  for I := 1 to Length(S) do
  begin
    case S[I] of
      '"':  Result := Result + '\"';
      '\':  Result := Result + '\\';
      Chr(13):  Result := Result + '\r';
      Chr(10):  Result := Result + '\n';
      Chr(9):   Result := Result + '\t';
    else
      Result := Result + S[I];
    end;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  BootstrapDir: string;
  BootstrapFile: string;
  BootstrapJson: string;
  ResultCode: Integer;
begin
  { Write enrollment bootstrap BEFORE service start (token never on command line). }
  if CurStep = ssPostInstall then
  begin
    BootstrapDir := ExpandConstant('{commonappdata}\Beacon');
    ForceDirectories(BootstrapDir);
    BootstrapFile := BootstrapDir + '\enrollment-bootstrap.json';
    BootstrapJson := '{"server_url":"' + EscapeJson('{#ServerUrl}') + '","token":"' + EscapeJson('{#Token}') + '"}';
    SaveStringToFile(BootstrapFile, BootstrapJson, False);

    { Install Windows service. Token is ONLY in the bootstrap file above. }
    Exec(ExpandConstant('{app}\{#MyAppExeName}'),
         'install --server-url "' + '{#ServerUrl}' + '"',
         '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

    { Open guide PDF after install. }
    Exec(ExpandConstant('{sys}\explorer.exe'),
         '"' + ExpandConstant('{app}\guide.pdf') + '"',
         '', SW_SHOWNORMAL, ewNoWait, ResultCode);
  end;
end;
