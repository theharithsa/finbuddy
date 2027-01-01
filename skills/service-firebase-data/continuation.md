# Firebase data continuation

[Group payments and Gmail review](../../docs/expense-inbox.md) Track remaining invitations in the source lock (legacy default one). Cancel or decline only the individual share. A settled or active sibling keeps the payment locked. Expose source IDs only to the payer.

[Offline settlement #305](../../docs/expense-inbox.md#if-rahul-pays-cash-and-signs-up-later) Keep settlement and claim independent. Late signup creates share-{id} once on the original date and preserves the linked householdIncome record. Test under both emulator policies.

[#304 and #305](../../docs/expense-inbox.md) Keep gmailSync grants, expenseSplits and matching journals server-only per namespace. Test both delivery orders, guest signup after settlement and one linked householdIncome credit. Never reduce the payer debit. Verify live Google grants and background processing before rollout.


[Android landing page](https://github.com/theharithsa/finbuddy/issues/299) The changing landscape, bank alert example and report gallery are local previews. Verify only public sample captures are copied and no receipt, profile, SMS or account request is needed. Check the merged revision against the deployed build before claiming publication.

[Android tour #296](https://github.com/theharithsa/finbuddy/issues/296) changes only the HTML and CSS input digests in the Android lock. The sample balance and spending example read no household data. Keep the existing release checks for both policies and account boundaries.

[Android launch #290](https://github.com/theharithsa/finbuddy/issues/290) updates the site files in the Android source pin. The existing SMS source and test hashes match the previous revision. The changes require no record migration, access changes or Firebase rules deployment.

Reviewed cb8d68b for [#271](https://github.com/theharithsa/finbuddy/issues/271). Issues #267 and #269 added server-controlled SMS assignment and history import. A one-time import may run without an active assignment if another phone does not hold the profile. Automatic imports require the assigned installation.

[Shared profiles (#244)](https://github.com/theharithsa/finbuddy/issues/244). Memberships, invitations, shared financial rows and receipts use separate server-owned paths. Keep direct client access closed. Archive and restore rotate the membership generation and preserve financial records.

[Custom expense apps (#234)](https://github.com/theharithsa/finbuddy/issues/234) stores names under `{env}/data/users/{uid}/expenseApps`. The web and REST writers save the expense and custom name atomically. Check owner isolation and reuse after deleting an expense. Receipt files use `{env}/receipts/{uid}/`.

Current architecture correction, [#184](https://github.com/theharithsa/finbuddy/issues/184), supersedes the two-project plan below. Both branches deploy to `finbuddy-2025`, Hosting targets `prod` and `preprod`, with `prod/data` and `preprod/data` roots and environment-bound backend/token/receipt paths. FinVision is explicitly preserved. Follow [consolidation](../../docs/firebase-consolidation.md) and current issue evidence; historical deployments below are not acceptance of this migration. The owner authorised the configured India CS MCP credential for the production ingest secret; do not treat a new credential as a prerequisite.


Release controls for [#172](https://github.com/theharithsa/finbuddy/issues/172) isolate `finbuddy-preprod` and `finbuddy-2025`, including their runtime and GitHub OIDC release identities. The hosted suite must prove owner/signed-out/second-account receipt denials and pre-production identity denial against production database/bucket/secret endpoints. Its synthetic record-plus-file restore is distinct from customer backup coverage. Current provider/acceptance receipts stay in #174/#169; no household schema or production data migration is part of this release.

The 20 November hosted receipt check blocked acceptance. A private advisory tracks receipt authorization hardening and the legacy-owner reconciliation decision. The private patch removes overlapping compatibility permission and adds direct Storage owner/second-account/signed-out read, metadata-update and delete coverage. Production policy cutover remains blocked until existing legacy receipt references have a verified, explicitly authorized recovery/migration path. No production file or record has been changed during discovery. Application deployment now records Storage policy identities and requires the reviewed source digest to match the independently released policy prerequisite.

At 05:43 UTC on 20 November, trusted staging run 44681995913 attempt 1 passed all 26 hosted scenarios for public application source `80c13600f758847c23e49bf03cd181916bc54ac1`, with cleanup complete. This rehearsal used the separately deployed strict pre-production Storage policy; its read-back digest matches the private patch. The rebuilt strict-policy API emulator suite passed eight tests, and restoring the former policy in the emulator made the new denial regression fail as expected. Production policy and data are unchanged. The composite rehearsal is not final source/policy acceptance, and the promotion PR remains draft without an acceptance status. Track provider receipts and remaining owner decisions in #174; do not publish private remediation details before mitigation.

Fresh source-filtered India CS queries found joined API logs/spans, the request metric and three synthetic expense event types with distinct event IDs and no sampled forbidden fields. Native browser events were joined to the tagged synthetic sessions during the hosted test interval. Native RUM uses `start_time`, not the log `timestamp` field. Browser-to-REST navigation, finished-session replay state and interactive Google login remain separate from those passing tests. Production also still needs its dedicated ingest secret. Do not close runtime issues or tag the release from the staging result alone.

Inspected `22fdc36bf8e6f7aa2f2a31f9b394dcb04575b115` on 10 November 2026. The Firebase project is `finbuddy-2025`. Google Cloud reports the default Firestore database in `asia-south1` and the receipt bucket `finbuddy-2025.firebasestorage.app` in `US-EAST1`.

- Auth preserves the existing identity and Google and email sign-in flow. The public demo uses synthetic records. Browser emulator scenarios use `demo-finbuddy`.
- Firestore records include expenses, budgets, custom categories and people, templates, household income, bills, holdings and payment links. Public library collections require an explicit rule and a separate access review.
- Storage uses the existing receipt compatibility path. Before any rules release, verify owner and second-account outcomes with synthetic receipts, including older records. Audit overlaps and provider policy before claiming isolation.
- The latest Hosting workflow deployed the web artifact. It did not publish Firestore or Storage rules. The Rules API read was denied with HTTP 403 during this audit, so deployed rule parity remains unverified.
- Next verification for a rules change is a read-back of the target releases, emulator coverage for owner, second-account and signed-out access, and an approved rollback source. See [release plan](../../docs/release-plan.md).

A server-owned planner root and overlapping-rule checks protect adopted goals and schedules. Preprod source fixtures live under its own namespace. [FinVision pilot](../../docs/finvision.md).
