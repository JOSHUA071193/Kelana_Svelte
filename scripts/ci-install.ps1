<#
  `npm ci` for the deploy runner, skipped when package-lock.json is the one the runner's
  node_modules was installed from (its hash is kept in node_modules\.kelana-lock-hash). The
  workflow checks out with clean: false so node_modules survives between runs; a full
  install took ~4 minutes on PNU-SERVER, a skipped one takes none. Delete the marker file
  (or node_modules) to force a fresh install. Windows PowerShell 5.1, ASCII only.
#>
$ErrorActionPreference = 'Stop'

$hash = (Get-FileHash 'package-lock.json' -Algorithm SHA256).Hash
$marker = 'node_modules\.kelana-lock-hash'

if ((Test-Path $marker) -and ((Get-Content $marker -Raw).Trim() -eq $hash)) {
	Write-Host 'package-lock.json tidak berubah - npm ci dilewati.'
	exit 0
}

npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Written last, so a half-finished install never looks current.
Set-Content $marker $hash
