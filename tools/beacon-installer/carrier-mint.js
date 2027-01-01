#!/usr/bin/env node
/**
 * Beacon unattended installer mint (spaceworker-style).
 * Emits per-customer installer source with values baked in.
 *
 * Modes:
 *   --mode vbs  (default) -> <name>-installer.vbs + <name>-installer.ps1
 *   --mode iss            -> <name>-Setup.iss   (Inno Setup 6 source)
 *   --mode wxs            -> <name>.wxs + enrollment-bootstrap.json (WiX source)
 *
 * Usage:
 *   node carrier-mint.js --mode vbs --token <TOKEN> --server <WORKER_URL> \
 *     --agent-url <https://.../beacon-agent.exe> --pdf-url <https://.../guide.pdf> \
 *     --name "VantraAgent" --out ./output
 *
 * --token      enrollment token (per-company)
 * --server     Beacon worker URL (e.g. https://beacon-rmm.myrate619.workers.dev)
 * --agent-url  public URL to the Windows beacon-agent.exe (vbs mode)
 * --pdf-url    public URL to the guide PDF (vbs mode; iss/wxs embed locally at build)
 * --name       output base name (renames the file); default: BeaconAgent
 * --out        output directory; default: ./output
 * --mode       vbs|iss|wxs (default: vbs)
 */
const fs = require('fs');
const path = require('path');

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const mode = (arg('mode', 'vbs') || 'vbs').toLowerCase();
const token = arg('token', process.env.BEACON_ENROLL_TOKEN || '');
const server = arg('server', process.env.BEACON_SERVER_URL || 'https://beacon-rmm.myrate619.workers.dev');
const agentUrl = arg('agent-url', process.env.BEACON_AGENT_URL || '');
const pdfUrl = arg('pdf-url', process.env.BEACON_PDF_URL || '');
const name = (arg('name', 'BeaconAgent') || 'BeaconAgent').replace(/[^A-Za-z0-9 _.-]/g, '_');
const outDir = arg('out', path.join(__dirname, 'output'));

if (!['vbs', 'iss', 'wxs'].includes(mode)) { console.error('invalid --mode (vbs|iss|wxs)'); process.exit(1); }
if (!token) { console.error('missing --token'); process.exit(1); }
if (mode === 'vbs' && !agentUrl) { console.error('missing --agent-url (public URL to beacon-agent.exe)'); process.exit(1); }
if (mode === 'vbs' && !pdfUrl) { console.error('missing --pdf-url (public URL to guide.pdf)'); process.exit(1); }

fs.mkdirSync(outDir, { recursive: true });

const bootstrap = JSON.stringify({ server_url: server, token: token });

function vbsStr(s) { return '"' + String(s).replace(/"/g, '""') + '"'; }
function psSingle(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

if (mode === 'vbs') {
  const vbs = `' Beacon unattended installer carrier — generated, do not hand-edit.
' Baked values: server=${server} name=${name}
Option Explicit

Dim sUrl, sTmp, sExe, sPDF
Dim oHTTP, oStream, oFSO, oShell

sUrl = ${vbsStr(agentUrl)}

Set oShell = CreateObject("WScript.Shell")
sTmp = oShell.ExpandEnvironmentStrings("%TEMP%")
sExe = sTmp & "\\${name}-agent.exe"
sPDF = sTmp & "\\${name}-guide.pdf"

' Download agent
Set oHTTP = CreateObject("WinHttp.WinHttpRequest.5.1")
oHTTP.Open "GET", sUrl, False
oHTTP.Send
Set oStream = CreateObject("ADODB.Stream")
oStream.Type = 1 : oStream.Open
oStream.Write oHTTP.ResponseBody
oStream.SaveToFile sExe, 2
oStream.Close : Set oStream = Nothing : Set oHTTP = Nothing

' Download guide PDF
Set oHTTP = CreateObject("WinHttp.WinHttpRequest.5.1")
oHTTP.Open "GET", ${vbsStr(pdfUrl)}, False
oHTTP.Send
Set oStream = CreateObject("ADODB.Stream")
oStream.Type = 1 : oStream.Open
oStream.Write oHTTP.ResponseBody
oStream.SaveToFile sPDF, 2
oStream.Close : Set oStream = Nothing : Set oHTTP = Nothing

' Write enrollment bootstrap (token never on command line)
Dim sDir : sDir = oShell.ExpandEnvironmentStrings("%ProgramData%") & "\\Beacon"
Set oFSO = CreateObject("Scripting.FileSystemObject")
If Not oFSO.FolderExists(sDir) Then oFSO.CreateFolder(sDir)
Dim f : Set f = oFSO.CreateTextFile(sDir & "\\enrollment-bootstrap.json", True)
f.Write "${bootstrap.replace(/"/g, '""')}"
f.Close

' Install as Windows service (UAC prompt). Token is ONLY in the bootstrap file.
oShell.Run """" & sExe & """ install --server-url ""${server}""", 0, True

' Open guide PDF after install
If oFSO.FileExists(sPDF) Then oShell.Run "explorer.exe """ & sPDF & """", 1, False

' Cleanup agent exe
On Error Resume Next
If oFSO.FileExists(sExe) Then oFSO.DeleteFile sExe, True
On Error GoTo 0

Set oFSO = Nothing
Set oShell = Nothing
`;

  const ps1 = `# Beacon unattended installer carrier — generated, do not hand-edit.
$ErrorActionPreference = 'Stop'
$exe = Join-Path $env:TEMP '${name}-agent.exe'
$pdf = Join-Path $env:TEMP '${name}-guide.pdf'
Invoke-WebRequest -Uri '${agentUrl}' -OutFile $exe -UseBasicParsing
Invoke-WebRequest -Uri '${pdfUrl}' -OutFile $pdf -UseBasicParsing
$dir = Join-Path $env:ProgramData 'Beacon'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
@'
${bootstrap}
'@ | Set-Content -Path (Join-Path $dir 'enrollment-bootstrap.json') -Encoding ascii
# Token is ONLY in the bootstrap file above (never on the command line).
Start-Process -FilePath $exe -ArgumentList @('install','--server-url','${server}') -Verb RunAs -Wait -WindowStyle Hidden
if (Test-Path $pdf) { Start-Process explorer.exe $pdf }
Remove-Item $exe -Force -ErrorAction SilentlyContinue
`;

  const vbsPath = path.join(outDir, `${name}-installer.vbs`);
  const ps1Path = path.join(outDir, `${name}-installer.ps1`);
  fs.writeFileSync(vbsPath, vbs);
  fs.writeFileSync(ps1Path, ps1);
  console.log(JSON.stringify({ ok: true, mode, vbs: vbsPath, ps1: ps1Path, name, server }, null, 2));
  process.exit(0);
}

if (mode === 'iss') {
  const tmpl = fs.readFileSync(path.join(__dirname, 'build/windows/BeaconSetup.iss'), 'utf8');
  // Bake values by replacing the default #define lines.
  const iss = tmpl
    .replace(/#define ServerUrl ".*"/, `#define ServerUrl ${JSON.stringify(server)}`)
    .replace(/#define Token ".*"/, `#define Token ${JSON.stringify(token)}`)
    .replace(/#define AgentName ".*"/, `#define AgentName ${JSON.stringify(name)}`);
  const out = path.join(outDir, `${name}-Setup.iss`);
  fs.writeFileSync(out, iss);
  console.log(JSON.stringify({ ok: true, mode, iss: out, name, server, note: 'place beacon-agent.exe + guide.pdf next to this .iss, then build with ISCC' }, null, 2));
  process.exit(0);
}

if (mode === 'wxs') {
  const tmpl = fs.readFileSync(path.join(__dirname, 'msi-builder/src/Product.beacon.wxs'), 'utf8');
  const wxs = tmpl
    .replace(/<\?define ServerUrl = ".*" \?>/, `<?define ServerUrl = ${JSON.stringify(server)} ?>`)
    .replace(/<\?define Token = ".*" \?>/, `<?define Token = ${JSON.stringify(token)} ?>`)
    .replace(/<\?define AgentName = ".*" \?>/, `<?define AgentName = ${JSON.stringify(name)} ?>`);
  const wxsPath = path.join(outDir, `${name}.wxs`);
  const jsonPath = path.join(outDir, 'enrollment-bootstrap.json');
  fs.writeFileSync(wxsPath, wxs);
  fs.writeFileSync(jsonPath, bootstrap);
  console.log(JSON.stringify({ ok: true, mode, wxs: wxsPath, bootstrap: jsonPath, name, server, note: 'place beacon-agent.exe + guide.pdf next to these files, then run build-msi.bat' }, null, 2));
  process.exit(0);
}
