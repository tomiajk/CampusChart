# Phase 20.5 • Verified onboarding

The verified account bootstrap imports 48 universities across Nigeria's
36 states and the FCT. This is a starter selection. Other higher education
institutions can be added through the existing administration workflow.
The National Universities Commission lists informed the selection on
1 January 2027.

- [Federal universities](https://www.nuc.edu.ng/nigerian-univerisities/federal-univeristies/)
- [State universities](https://www.nuc.edu.ng/nigerian-univerisities/state-univerisity/)
- [Private universities](https://www.nuc.edu.ng/nigerian-univerisities/private-univeristies/)

The migration image includes campuses.sql. Run the verified accounts bootstrap
with CC_PROVISION_ACCOUNTS=yes and suspend the migration service afterwards.
The import uses a fixed registered_by UUID for provenance. Matching names or
initials are skipped, including retired entries. SRU is retired in place.
Existing selections remain on their original IDs. Users can change a fan
affiliation or use the normal artist transfer process. Never delete rows
to roll back. Retire incorrect entries through institution administration.

Build apps/web and run node stack.mjs --registration from infrastructure/local.
Repeat with --with-media for local object storage. Disposable PostgreSQL checks
repeat import, stable IDs, pagination, SRU exclusion and alias search. Two
separate browser sessions verify email through the local sink, choose
UNILAG by initials and Akoka by alias, reload their profiles, check artist
studio access and confirm the fan follow in the library. Logout must revoke
profile access. No real inbox or Google consent is exercised.
