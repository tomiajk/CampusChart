# Run locally from any directory with PowerShell 7 and the API's Go toolchain.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot/../.."
$api = Join-Path $root 'apps/api'
$overlay = [System.IO.Path]::GetTempFileName()
Push-Location $api
try {
    $target = Join-Path $api 'internal/app/integration_audit_test.go'
    $source = Join-Path $PSScriptRoot 'testdata/integration_audit_test.go'
    @{ Replace = @{ $target = $source } } | ConvertTo-Json |
        Set-Content -LiteralPath $overlay -Encoding utf8NoBOM
    go test -overlay $overlay ./internal/app -count=1 -run '^(TestContract|TestIntegrationAudit)$' -v
    if ($LASTEXITCODE -ne 0) { throw 'Phase 19.1 audit failed' }
}
finally {
    Pop-Location
    Remove-Item -LiteralPath $overlay
}
