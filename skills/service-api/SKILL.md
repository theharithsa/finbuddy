---
name: service-api
description: Maintain FinBuddy's owner-scoped REST API, personal API tokens, Swagger contract, and isolated Firebase release.
---

# FinBuddy REST API

[Release scope](../../docs/expense-inbox.md) Until Google approves Gmail access, reject production configuration before secret lookup. Verify connect and sync return 503, preserve disconnect and keep splits available.

[Group payments and Gmail review](../../docs/expense-inbox.md) Keep the single invite contract and atomic group requests on POST /inbox/splits. Allocate equal, percent or amount shares in paise. Count each recipient against quota. New automatic Gmail connections start 60 days back.

Use the same 30-day limit for guest lookup and link sharing. A verified claim must retain the settlement state, payment date and offline flag even after expiry.

Verify Google scheduler identity and audience separately from Firebase sessions. Test private guest codes, verified address claims, idempotent bank credits and transactional SMS reconciliation. See docs/expense-inbox.md.


For a screenshot-only Android integration, compare every existing API digest including tests against the previous pin. Allow only reviewed public images and landing files to change. Verify both sync groups independently.

A visual Android tour revision updates the shared source lock. Compare all api/ file digests to the preceding lock independently of the full API artifact hash, which includes the lock itself.

Android uses Firebase sessions for POST /android/sms-import/device, /expenses and /history under the same prefix. See [SMS import](../../docs/api.md#android-sms-import). Recheck Expenses edit access and the installation inside the transaction. History accepts up to 20 ordered alerts and compares amounts in paise across the profile, including earlier additions in the batch. Test retries, previously removed expenses and assignment conflicts.

Read the [continuation](continuation.md), [API guide](../../docs/api.md), and [release plan](../../docs/release-plan.md). The Node.js 22 Gen 2 HTTP function is `api/src/index.ts` in the `finbuddy-api` Firebase codebase. Use [its own Firebase configuration](../../firebase.api.json) for deployment and emulator tests. Hosting rewrites `/api/v1/**` to the deployed function.

- Shared finances use /profiles/{profileId} and the existing financial schemas. Check membership and tool grants on requests and again inside write transactions. Exercise recipient-bound invitations, role changes and stale tokens with two synthetic accounts.
- Derive the owner UID from the validated credential. Admin SDK calls bypass Firestore rules, so use only the owned collection for data requests. Keep `finbuddyApiTokens` and `finbuddyDeveloper` outside the browser-owned data tree.
- Store the verifier hash and token metadata. Only return the raw credential on successful issuance. Keep private responses uncached and verify session-only access for Developer Options, owner planning, profile administration and Android SMS operations against the route definitions.
- The token contract uses a UTC timestamp for dated credentials and `expiresAt: null` for non-expiring credentials. Apply the same expiry check when authenticating, listing, and pruning tokens. Revocation and account disablement apply to both kinds.
- Keep write validators, operation routing, and Swagger schemas aligned. Use the shared household transaction for bill payments and the create transaction's idempotency record for retries.
- Load the Android SMS operations from the [pinned Android source](../../api/android-source.lock.json). The API build verifies source checksums before compiling it. Keep Firebase session authentication, published paths and ledger transactions compatible with installed Android builds.
- Protect receipt references with the owner prefix, configured bucket, and response size cap. Do not fetch arbitrary receipt URLs or return their download tokens.
- Write custom expense app names in the same owner-scoped transaction as the expense. Verify GET /catalog cannot return another owner’s apps.
- Use the isolated Auth, Firestore, Functions and Storage emulators. Keep optional OTel resource identity `finbuddy-api` and emit only the registered route, method and status.
- Keep the Firebase Admin and Functions SDK versions compatible. Import the HTTP request and response types from the Functions SDK so they match the Express version it runs.
- The API and committed-expense audit deploy as `finbuddy-api` to `asia-south1` with `finbuddy-runtime@<selected-project>.iam.gserviceaccount.com`. Bind only that project's ingest secret and receipt bucket. The pre-production runtime must be denied production data/files/secrets.
- Keep live synthetic acceptance under `api/tests/live.ts` and the root orchestration script. Generate credentials in memory, verify token and resource isolation, and clean only guarded `finbuddy-release-` fixture identities, including external token/idempotency documents and receipt objects. An interactive Google login is separate from this Admin-provisioned email test.

Use the shared planning forecast for goal and schedule estimates in the summary. Preserve the recorded progress fields, ownership checks and the standalone projection inputs.

The planning endpoints also accept an owner Firebase session. Personal tokens must explicitly include planning access before reading or writing goals and SIPs. [FinVision pilot](../../docs/finvision.md).

The Android source pin also selects public assets. On site-only updates, compare every API and test checksum with the previous pin and verify both source groups before release. The browser fallback belongs in the site group and does not need an API redirect.
