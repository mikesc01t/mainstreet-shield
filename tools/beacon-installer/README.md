# Beacon unattended installer (spaceworker-style)

Generates per-customer VBS/PS1 carriers and packaged-installer sources that
install the Beacon agent silently and pop a PDF guide after install. The
enrollment token is baked in at mint time (one-click, no typing).

## Files
- `carrier-mint.js` — mint per-customer carrier/installer source (`--mode vbs|iss|wxs`)
- `build/windows/BeaconSetup.iss` — Inno Setup 6 template (EXE installer)
- `msi-builder/src/Product.beacon.wxs` — WiX 3.x MSI source template
- `build/windows/build-msi.bat` — Windows MSI build commands (candle+light)
- `msi-builder/src/installer-beacon.vbs.template` — VBS template reference
- `pdf/` — drop your guide PDF here (or host it at a URL)
- `output/beacon-agent.exe` — Windows agent (built from beacon/agent, Go)
- `output/beacon-agent-linux-amd64` — Linux agent

## How it works
1. Carrier/installer places `beacon-agent.exe` + `guide.pdf`.
2. Writes `%ProgramData%\Beacon\enrollment-bootstrap.json` (server_url + token) **before** service start.
3. Runs `beacon-agent.exe install --server-url <url>` (UAC/admin).
   - Agent installs as Windows service `BeaconAgent` (auto-start, auto-restart).
   - Agent consumes bootstrap, enrolls, stores device credential.
4. Opens the PDF guide (`explorer.exe guide.pdf`).
5. Cleans up temp payload (VBS mode).

**Hard red line:** the enrollment token is written ONLY to
`enrollment-bootstrap.json` — it is NEVER passed on the command line.

Token is one-time at mint; device keeps its own credential after first enroll.

## Mint (per company / per customer)

```bash
# 1) get/create an enrollment token (auto-approve on) in dashboard:
#    Company -> Enrollment Tokens -> Create (or via API)
# 2) host agent exe + pdf at public URLs (R2 / Pages / any https URL)
```

### VBS + PS1 carrier (default, downloads exe+pdf at install time)

```bash
node carrier-mint.js \
  --mode vbs \
  --token "<ENROLLMENT_TOKEN>" \
  --server "https://beacon-rmm.myrate619.workers.dev" \
  --agent-url "https://YOUR_HOST/beacon-agent.exe" \
  --pdf-url "https://YOUR_HOST/guide.pdf" \
  --name "VantraAgent" \
  --out ./output
# -> output/VantraAgent-installer.vbs  (+ .ps1)
```

### Inno Setup EXE source (embeds exe+pdf at build time)

```bash
node carrier-mint.js --mode iss --token "<ENROLLMENT_TOKEN>" \
  --server "https://beacon-rmm.myrate619.workers.dev" \
  --name "VantraAgent" --out ./output
# -> output/VantraAgent-Setup.iss  (values baked in)
```

### WiX MSI source (embeds exe+pdf at build time)

```bash
node carrier-mint.js --mode wxs --token "<ENROLLMENT_TOKEN>" \
  --server "https://beacon-rmm.myrate619.workers.dev" \
  --name "VantraAgent" --out ./output
# -> output/VantraAgent.wxs + output/enrollment-bootstrap.json
```

Rename: set `--name "WhateverYouWant"`.

## Build the Windows installers (run on Windows)

### EXE (Inno Setup 6)
1. Install Inno Setup 6: `choco install innosetup -y` (or download https://jrsoftware.org/isinfo.php)
2. Put `beacon-agent.exe` and `guide.pdf` in the same folder as the minted `.iss`.
3. Build (one command):
```bat
"C:\Program Files (x86)\Inno Setup 6\ISCC.exe" VantraAgent-Setup.iss
```
Silent install: `VantraAgent-Setup.exe /SILENT /SUPPRESSMSGBOXES` (also `/VERYSILENT`).

### MSI (WiX 3.11 / candle+light — matches shipped .wxs)
1. Install WiX Toolset 3.11: `choco install wixtoolset -y` (adds `candle.exe`/`light.exe` to PATH). (WiX 5: `dotnet tool install --global wix --version 5.0.2`)
2. Put `beacon-agent.exe`, `guide.pdf`, the minted `<name>.wxs`, and `enrollment-bootstrap.json` in the same folder as `build-msi.bat`.
3. Build (one command):
```bat
build-msi.bat VantraAgent
```
(Equivalent manual commands:)
```bat
candle.exe -nologo -arch x64 -out VantraAgent.wixobj VantraAgent.wxs
light.exe -nologo -ext WixUtilExtension -out VantraAgent.msi VantraAgent.wixobj
```
Silent install: `msiexec /i VantraAgent.msi /qn /norestart`.

> WiX 5 note: the shipped `.wxs` uses the WiX v3 schema (candle/light). For WiX 5 (`wix build`), convert/update the xmlns to v4/v5 or use WiX 3.11 above.

## VBS regression (Mac/Linux)

```bash
node carrier-mint.js --token DEMO --server https://beacon-rmm.myrate619.workers.dev \
  --agent-url https://x/a.exe --pdf-url https://x/g.pdf --name RMMTest --out /tmp/wrap-test
# expect: /tmp/wrap-test/RMMTest-installer.vbs + .ps1, and the install command contains no token argument
```

## Beacon admin (for minting tokens)
- Dashboard: https://beacon-rmm-dashboard.pages.dev
- API: https://beacon-rmm.myrate619.workers.dev
- Emergency ADMIN_SECRET: ~/server-migration-backup/beacon-deploy-secrets.env

## Notes
- Linux/macOS: `sudo ./beacon-agent-linux-amd64 install --server-url <url>` then place bootstrap JSON (or pass token once) — see agent `--help`.
- Free plan capacity ~240 devices (per CF Durable Object WebSocket limits).
- Rotate the CF token used during setup (it was pasted in chat).
