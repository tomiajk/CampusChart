# Verified staging registration

Verified account mode is active on Render. No application
credentials belong in Git, screenshots, shell history or chat.

1. In [Brevo](https://app.brevo.com/), add CampusCharts as a sender, verify
   the address using the code sent to its inbox and check that transactional
   sending is active. A free mailbox may appear under a rewritten sender domain.
   Generate a [Brevo API key](https://help.brevo.com/hc/en-us/articles/209467485)
   and set BREVO_API_KEY and CC_EMAIL_FROM (the verified bare email address)
   in the [Render API environment](https://dashboard.render.com/web/srv-dcr1bumc6qcc738465p0/env).
   Use the HTTP API key, not an SMTP credential. Leave RESEND_API_KEY,
   CC_DELIVERY_URL and CC_DELIVERY_TOKEN unset.
2. Create a [Google Web OAuth client](https://console.cloud.google.com/auth/clients).
   Configure the audience and test users as appropriate. Use
   https://campuschart-tomiajk-deha.onrender.com as the origin and
   https://campuschart-tomiajk-deha.onrender.com/v1/auth/google/callback
   as the exact authorized redirect. Use openid and email. Store
   CC_GOOGLE_CLIENT_ID and CC_GOOGLE_CLIENT_SECRET in the API environment.
3. Apply the reviewed Blueprint. Keep ACCOUNT_SESSION_SEED stable. Run the
   migration service, confirm the account database commit and suspend it.
   Both database logins are supplied through Render service references.
4. Before admitting users, qualify delivery and consent with controlled
   accounts in a disposable provider environment. Use the [local rehearsal](../testing/phase-20-3.md)
   for automated tests. Keep public signup disabled until the provider checks pass.
5. Set CC_ACCOUNT_MODE=verified on the API and CC_DEMO=off on the web
   service. Keep the migration service settings unchanged. Deploy the API and web together.
   Check the deployed capability list and worker completion in Render. Only
   email and Google enrollment are offered. Follow [Phase 20.4](../testing/phase-20-4.md) for private R2 storage. Search by campus name, initials or alias from the [verified directory](../testing/phase-20-5.md).
6. For rollback set CC_ACCOUNT_MODE=demo on the API and CC_DEMO=synthetic on web. Preserve the
   separate account database and key. Switching modes does not transfer
   sessions. Use a clean browser profile to avoid stale cookies.

The free cluster expires. Do not onboard users expecting permanent accounts.
