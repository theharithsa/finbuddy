# API continuation

[Release scope](../../docs/expense-inbox.md) Until Google approves Gmail access, reject production configuration before secret lookup. Verify connect and sync return 503, preserve disconnect and keep splits available.

[Group payments and Gmail review](../../docs/expense-inbox.md) Keep the single invite contract and atomic group requests on POST /inbox/splits. Allocate equal, percent or amount shares in paise. Count each recipient against quota. New automatic Gmail connections start 60 days back.

[Offline settlement #305](../../docs/expense-inbox.md#if-rahul-pays-cash-and-signs-up-later) Use the same 30-day limit for guest lookup and link sharing. A verified claim must retain the settlement state, payment date and offline flag even after expiry.

[#304 and #305](../../docs/expense-inbox.md) Verify Google scheduler identity and audience separately from Firebase sessions. Test private guest codes, verified address claims, idempotent bank credits and transactional SMS reconciliation. See docs/expense-inbox.md. Verify live Google grants and background processing before rollout.


[Android landing page](https://github.com/theharithsa/finbuddy/issues/299) For a screenshot-only Android integration, compare every existing API digest including tests against the previous pin. Allow only reviewed public images and landing files to change. Verify both sync groups independently. Check the merged revision against the deployed build before claiming publication.

[Android tour #296](https://github.com/theharithsa/finbuddy/issues/296) changes the pinned website HTML and CSS. No Android API source, test, SMS permission or policy change is expected. Check the digests before promotion.

[Android launch #290](https://github.com/theharithsa/finbuddy/issues/290) moves the shared Android source pin for public pages. The follow-up web sign-in links change only Android HTML and CSS from the initial candidate. The API source and test digests remain unchanged. No SMS contract, permissions or data changes are required.

The [Android repository](https://github.com/theharithsa/FinBuddy-Mobile-Android/tree/main/integration) owns the SMS import source. This API compiles the [pinned Android files](../../api/android-source.lock.json) and serves the existing routes. [Android issue #3](https://github.com/theharithsa/FinBuddy-Mobile-Android/issues/3) covers the one-phone assignment and parsed-expense import. Preserve the server-only assignment documents, Expenses permission check and stable expense identifiers.

Reviewed cb8d68b for [#271](https://github.com/theharithsa/finbuddy/issues/271). The [backend workflow](https://github.com/theharithsa/finbuddy/actions/runs/49970136944) passed. Check all three routes against the Android client before changing response fields. Google Play approval is separate.

[Android issue #9](https://github.com/theharithsa/FinBuddy-Mobile-Android/issues/9) covers the session-only history route. The batch transaction checks phone assignment and compares amounts inside the destination ledger. Use the isolated API tests to verify retries and per-alert results. Keep SMS bodies and senders out of API payloads and telemetry.

[Profile API (#249)](https://github.com/theharithsa/finbuddy/issues/249). A profile token discovers only its own workspace with GET /profiles. Read current grants at GET /profiles/{profileId}. Only its owner can PATCH profile metadata with a read/write token. Archive, restore and membership use a session. Catalogs and saved payment apps follow the same financial scope as expenses. Keep the OpenAPI tool grants and real two-account journey in sync.

[Shared profiles (#244)](https://github.com/theharithsa/finbuddy/issues/244). Shared finances use /profiles/{profileId} and the existing financial schemas. Check membership and tool grants on requests and again inside write transactions. Exercise recipient-bound invitations, role changes and stale tokens with two synthetic accounts.

[Expense apps (#234)](https://github.com/theharithsa/finbuddy/issues/234) uses the existing expense `app` field. A new name on create or update appears in that owner’s `GET /catalog` platforms. Validate read-only token access, other-account exclusion and idempotent retries in the emulators.

Current architecture correction, [#184](https://github.com/theharithsa/finbuddy/issues/184), supersedes the two-project plan below. Both branches deploy to `finbuddy-2025`, Hosting targets `prod` and `preprod`, with `prod/data` and `preprod/data` roots and environment-bound backend/token/receipt paths. FinVision is explicitly preserved. Follow [consolidation](../../docs/firebase-consolidation.md) and current issue evidence; historical deployments below are not acceptance of this migration. The owner authorised the configured India CS MCP credential for the production ingest secret; do not treat a new credential as a prerequisite.


The release-control implementation for [#172](https://github.com/theharithsa/finbuddy/issues/172) uses isolated pre-production and production runtime identities, explicit source markers and environment-local secret bindings. `finbuddyExpenseAudit` captures committed expense changes without values/owner identifiers. `api/tests/live.ts` adds guarded synthetic API, ownership, receipt, expiry/revocation and record/file recovery checks. Follow [release controls](../../docs/release-controls.md); current provider and tenant evidence stays in [#174](https://github.com/theharithsa/finbuddy/issues/174) and [#169](https://github.com/theharithsa/finbuddy/issues/169).

- [Issue #119](https://github.com/theharithsa/finbuddy/issues/119) completed in [PR #120](https://github.com/theharithsa/finbuddy/pull/120). The first production API revision was `finbuddyapi-00001-sav` in `asia-south1`. Direct and Hosting API smoke checks passed. A synthetic signed-in browser test generated and revoked a token in production.
- [Issue #122](https://github.com/theharithsa/finbuddy/issues/122) adds optional non-expiring tokens. Deploy the API before the sidebar update and retain a null-aware API and Settings revision for recovery after non-expiring credentials are issued.
- Source includes the HTTP API, Swagger UI, shared finance and token contracts, and Settings Developer Options.
- The [application workflow](../../.github/workflows/finbuddy.yml) runs the API contract and isolated emulator suites. Review the current PR head checks for evidence.
- The Gen 2 release uses the dedicated `finbuddy-api` codebase in `asia-south1`. Release it before publishing the Hosting rewrite.
- Deploy the API and expense audit with the environment-specific ingest secret and verify the resulting signals in the matching Dynatrace segment. Follow [observability delivery](../../docs/observability.md#production-delivery). The CI observer uses a separate credential and service identity.

Planning adds session-owner adoption and projection routes, scoped personal-token reads and writes, revision checks and a private adoption receipt. [FinVision pilot](../../docs/finvision.md).

The owner-scoped FinVision summary derives goal-date and maturity forecasts from the same shared calculation as the dashboard. Keep the standalone projection input contract compatible. Cover previously saved schedules and a synthetic two-owner summary test on each release. [Planner contract](../../docs/api.md)
