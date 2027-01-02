# 20.20 • Staging acceptance record

## Scope and decision

Proceed with frontend repair. The [recovery drill](phase-20-19.md) and
[verified catalogue](verified-catalogue.md) use isolated PostgreSQL clusters.
The full browser run covers public browsing, fan activity, artist publication,
review, staff grants, alerts and audit. Recheck the changed user journeys
on the rebuilt web application. This is a staging decision only.

## Reproduce the contract audit

Build apps/web with npm run build. From infrastructure/local in PowerShell 7,
use a private temporary directory for these local logs. Run sequentially.
Never commit raw output. Discard it after the audit.

```powershell
$logs = [System.IO.Directory]::CreateTempSubdirectory("cc-audit-").FullName
function Invoke-CampusRun($name, $flags) {
    node stack.mjs --test --production-web @flags *> (Join-Path $logs "$name.log")
    if ($LASTEXITCODE) { throw "Failed $name" }
}
Invoke-CampusRun qualification @()
Invoke-CampusRun verified @("--registration", "--founder", "--with-media", "--catalogue")
Invoke-CampusRun lifecycle @("--lifecycle-only")
Invoke-CampusRun bootstrap @("--bootstrap-only")
node acceptance.mjs $logs
```

The audit matches HTTP methods and registered path templates to the current
OpenAPI contract. A success is an observed 2xx or 3xx. Redirects do not
establish provider success. A completed run can include expected denials.
Missing operations remain gaps even when domain tests exercise their logic.
The audit rejects missing completion markers, empty traces, duplicate
operations and registered requests that returned a server error.

## Outstanding evidence

Keep external mail delivery, real third-party OAuth, live artwork and
independent live chart publication separate from synthetic results.
Observe normal traffic and provider records. Do not inject test content
into staging. Managed backups and web rollback need separate operational
evidence. M04 remains deferred.

## Results • 2 January 2027

The baseline cross-role run and the rebuilt verified, lifecycle and bootstrap
runs passed. No matched operation returned HTTP 5xx. The fan retry test
intercepts one browser request before it reaches the API. This observation
covers workflows, with the following gaps in HTTP coverage.

194 operations, 166 successful
Error-only 3 finishGoogle, disableFactor, readAdminMedia
Unobserved 25 startSyntheticSession, continueLogin, unlinkGoogle,
logoutEverywhere, revokeDevice, reportProfile, approveMedia, searchSongs,
reportLink, primaryChannel, importSuggestion, getFanRecap, downloadRecap,
myRankingBreakdown, rankingDecisionHistory, activateChartRules, genreDiscovery,
submitMyAppeal, listStaffGrants, listStaffApprovals, retryStaffMail,
listStaffIncidents, createStaffIncident, updateStaffIncident, readStaffSupport

Track these gaps before a full endpoint sign-off. Review the chart filter,
collection retry and artist linking defects in the frontend repair phase.
