<#
  Deploys a fresh `npm run build` from this checkout to the IIS site - what DEPLOY.md's
  "Updating the app later" does by hand. Run by .github/workflows/deploy-iis.yml on the
  self-hosted runner that lives on the web server itself, from the repository root, after
  `npm run build`. Windows PowerShell 5.1; needs the rights to stop/start the app pool.

  1. Applies scripts/schema-app-tables.sql to the site's database (additive, safe to re-run).
     The DB_* settings are read from the site's own web.config, so no credentials live in
     GitHub - and the schema always goes to the database this very site uses.
  2. Installs production dependencies into a staging folder while the site keeps running -
     only when package-lock.json differs from the one the site's node_modules was installed
     from (its hash is kept in node_modules\.kelana-lock-hash). Delete that file to force a
     fresh install on the next deploy.
  3. Stops the app pool, copies build\, server.mjs and the package files over (node_modules\
     too when step 2 ran), starts it again. Only that copy is downtime. web.config, logs\ and
     anything else in the site folder are left alone.
  4. Requests /login until the site answers, so a broken start fails the run instead of
     passing silently. Through 127.0.0.1 rather than the public ORIGIN: PNU-SERVER can't
     reach its own public address (NAT), so the request goes to the local port with ORIGIN's
     host name in the Host header, which is what the IIS binding matches on.
#>
param(
	[Parameter(Mandatory)] [string] $SitePath,
	[Parameter(Mandatory)] [string] $AppPool
)

$ErrorActionPreference = 'Stop'
Import-Module WebAdministration

function Invoke-Native([string] $what, [scriptblock] $command) {
	& $command
	if ($LASTEXITCODE -ne 0) { throw "$what gagal (exit code $LASTEXITCODE)." }
}

# robocopy: 0-7 mean success (with or without changes), 8+ mean failure.
function Copy-Mirror([string] $from, [string] $to) {
	robocopy $from $to /MIR /NFL /NDL /NJH /NJS /NP /R:3 /W:2 | Out-Null
	if ($LASTEXITCODE -ge 8) { throw "Copy $from -> $to gagal (robocopy $LASTEXITCODE)." }
}

$webConfig = Join-Path $SitePath 'web.config'
if (-not (Test-Path $webConfig)) { throw "web.config tidak ditemukan di $SitePath." }
if (-not (Test-Path 'build\index.js')) { throw 'build\index.js tidak ada - jalankan npm run build dulu.' }

# --- 1. Settings from web.config, then the schema -------------------------------------------

[xml] $config = Get-Content $webConfig -Raw
$vars = @{}
foreach ($v in $config.configuration.'system.webServer'.httpPlatform.environmentVariables.environmentVariable) {
	$vars[$v.name] = $v.value
}
foreach ($name in 'DB_SERVER', 'DB_PORT', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD', 'DB_ENCRYPT', 'DB_TRUST_CERT') {
	if ($vars.ContainsKey($name)) { Set-Item "env:$name" $vars[$name] }
}

Write-Host "Schema -> $($vars['DB_DATABASE']) di $($vars['DB_SERVER'])"
Invoke-Native 'Schema database' { node scripts/db-apply-schema.mjs }

# --- 2. Stage the release ---------------------------------------------------------------------

$stage = Join-Path ([IO.Path]::GetTempPath()) "kelana-deploy-$AppPool"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory $stage | Out-Null

Copy-Mirror 'build' (Join-Path $stage 'build')
Copy-Item 'server.mjs', 'package.json', 'package-lock.json' $stage

$lockHash = (Get-FileHash 'package-lock.json' -Algorithm SHA256).Hash
$siteMarker = Join-Path $SitePath 'node_modules\.kelana-lock-hash'
$depsChanged = -not ((Test-Path $siteMarker) -and ((Get-Content $siteMarker -Raw).Trim() -eq $lockHash))

if ($depsChanged) {
	Write-Host 'package-lock.json berubah - install dependensi produksi.'
	Push-Location $stage
	try {
		Invoke-Native 'npm ci --omit=dev' { npm ci --omit=dev --no-audit --no-fund }
	} finally {
		Pop-Location
	}
	# Written last, so a half-finished install never looks current.
	Set-Content (Join-Path $stage 'node_modules\.kelana-lock-hash') $lockHash
} else {
	Write-Host 'package-lock.json sama dengan yang terpasang - node_modules tidak disentuh.'
}

# --- 3. Swap it in ----------------------------------------------------------------------------

Write-Host "Stop app pool $AppPool"
if ((Get-WebAppPoolState $AppPool).Value -ne 'Stopped') { Stop-WebAppPool $AppPool }
$deadline = (Get-Date).AddSeconds(60)
while ((Get-WebAppPoolState $AppPool).Value -ne 'Stopped') {
	if ((Get-Date) -gt $deadline) { throw "App pool $AppPool tidak berhenti dalam 60 detik." }
	Start-Sleep -Seconds 1
}

try {
	Write-Host "Copy ke $SitePath"
	Copy-Mirror (Join-Path $stage 'build') (Join-Path $SitePath 'build')
	if ($depsChanged) { Copy-Mirror (Join-Path $stage 'node_modules') (Join-Path $SitePath 'node_modules') }
	Copy-Item (Join-Path $stage 'server.mjs'), (Join-Path $stage 'package.json'), (Join-Path $stage 'package-lock.json') $SitePath -Force
	if (-not (Test-Path (Join-Path $SitePath 'logs'))) { New-Item -ItemType Directory (Join-Path $SitePath 'logs') | Out-Null }
} finally {
	# Whatever happened above, never leave the site switched off.
	Write-Host "Start app pool $AppPool"
	Start-WebAppPool $AppPool
}

Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue

# --- 4. Is it up? -----------------------------------------------------------------------------

$origin = $vars['ORIGIN']
if (-not $origin) {
	Write-Warning 'ORIGIN tidak ada di web.config - cek situs dilewati.'
	return
}
$public = [Uri] $origin
$url = "$($public.Scheme)://127.0.0.1:$($public.Port)/login"

# Windows PowerShell 5.1 may still default to TLS 1.0. The certificate names the public host,
# not 127.0.0.1, so it is not checked here - this request only asks "is the app up?".
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$previousCallback = [Net.ServicePointManager]::ServerCertificateValidationCallback
[Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
try {
	for ($i = 1; $i -le 20; $i++) {
		$res = $null
		try {
			$req = [Net.HttpWebRequest]::Create($url)
			$req.Host = $public.Authority
			$req.Timeout = 15000
			$req.AllowAutoRedirect = $false
			$res = $req.GetResponse()
			if ([int] $res.StatusCode -eq 200) {
				Write-Host "OK: $url (Host: $($public.Authority)) menjawab 200."
				return
			}
			Write-Host "Percobaan ${i}: HTTP $([int] $res.StatusCode)"
		} catch {
			Write-Host "Percobaan ${i}: $($_.Exception.InnerException.Message) $($_.Exception.Message)"
		} finally {
			if ($res) { $res.Close() }
		}
		Start-Sleep -Seconds 3
	}
} finally {
	[Net.ServicePointManager]::ServerCertificateValidationCallback = $previousCallback
}
throw "Situs tidak menjawab di $url (Host: $($public.Authority)) setelah deploy. Cek $SitePath\logs\stdout*.log."
