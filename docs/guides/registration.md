# Verified staging registration

The demo remains available until the operator switches profiles. No application
credentials belong in Git, screenshots, shell history or chat.

1. In [Resend](https://resend.com/domains), verify a sender domain you control.
   Create a sending-only key scoped to it. The shared Render hostname cannot
   supply DNS verification. Set RESEND_API_KEY and CC_EMAIL_FROM (bare email
   address) in the API service environment. An existing compatible gateway
   can instead supply CC_DELIVERY_URL and CC_DELIVERY_TOKEN.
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
5. Set CC_ACCOUNT_MODE=verified on the API and remove the synthetic CC_DEMO
   web setting in the Blueprint and service. Deploy the API and web together.
   Check the deployed capability list and worker completion in Render. Only
   email and Google enrollment are offered. Media features stay disabled
   pending R2. Use SRU for onboarding until a real directory is approved.
6. For rollback restore demo mode and the synthetic banner. Preserve the
   separate account database and key. Switching modes does not transfer
   sessions. Use a clean browser profile to avoid stale cookies.

The free cluster expires. Do not onboard users expecting permanent accounts.
