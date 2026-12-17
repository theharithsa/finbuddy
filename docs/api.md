# FinBuddy API v1

Open **More → Settings → Developer Options** in the signed-in workspace. Generate a token, copy it once, and choose **Authorize** in the Swagger reference. Use a read-only token for exports and a read/write token for automations that change records.

The [read-only MCP pilot scope](mcp-scope.md) maps the planned desktop tools to the current REST operations.

## Shared profiles

Open the profile you want to automate before generating a token. Developer Options displays its ID. For a monthly export, use `GET /api/v1/profiles/{profileId}/expenses` and follow `nextCursor`. A read/write token can create an expense at the same path with an `Idempotency-Key`. Swagger documents the optional JPEG, PNG, WebP or PDF attachment (5 MB maximum). Use the expense’s `/receipt` route with your token to read the file.

An account session manages profiles, invitations, members and archives. A member’s token follows their current tool permissions and role. Removal and archiving end its access, including after a subsequent invitation. In Personal, Developer Options lists every token you issued so you can revoke an unused token even after leaving the profile. Personal tokens continue to use the original paths. Shared FinVision starts empty and its API requires explicit planning access.

### Find a profile and log an expense

Use the same base URL as the site where you generated the token, such as `https://preprod.myfinbuddy.app/api/v1` on pre-production. These paths are relative to that base.

1. Send a profile token to `GET /profiles`. Read `profiles[0].id`, `role` and `tools`. A profile token returns one active profile. A Firebase session returns the signed-in person’s profiles, archives and invitations.
2. Use `GET /profiles/{profileId}` to check your current membership. The response contains the profile name, kind, colour, role and permitted tools. An owner can update the name, kind or colour with a session or their profile-bound read/write token. Send a partial body such as `{"name":"Family","color":"forest"}` to `PATCH /profiles/{profileId}`. Invitations, membership changes, archive and restore require the owner’s session.
3. With Expenses access, request `GET /profiles/{profileId}/catalog` for this profile’s categories, people and payment methods. To remember an app in advance, send `{"name":"Metro card"}` to `POST /profiles/{profileId}/expense-apps`. Repeating the name returns the existing option. `GET /profiles/{profileId}/expense-apps` returns the choices shown in the expense form.
4. Send an expense using a read/write token held by an owner or editor. Keep the same idempotency key if you retry the same expense. Use the returned `id` for subsequent reads and updates.

```sh
FINBUDDY_API_BASE=https://preprod.myfinbuddy.app/api/v1
curl --fail-with-body "$FINBUDDY_API_BASE/profiles/$PROFILE_ID/expenses" \
  -H "Authorization: Bearer $FINBUDDY_API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: commute-2026-12-12" \
  -d '{"amount":85,"category":"Transportation","description":"Metro commute","app":"Metro card","date":"2026-12-12"}'
```

A viewer can read permitted tools. A change to membership takes effect on the next request. Swagger lists the required tools on each profile finance operation. A `401` means sign-in or a valid token is required. A `403` means the profile, role, token rights or tool grant do not allow the operation.

## Android SMS import

The Android app uses a Firebase session to check, assign or release its installation through `POST /android/sms-import/device`. Personal is represented by a null profile ID. Household and Business require the signed-in member to have Expenses edit access. A profile can be assigned to one phone. Moving a phone’s imports to an available profile releases its previous profile in the same transaction.

`POST /android/sms-import/expenses` verifies that installation and current Expenses access again when committing the expense. Retries use a stable expense ID and preserve existing edits. Only parsed expense fields and a transaction fingerprint are sent. The message, sender and local attachment stay on the phone.

`POST /android/sms-import/history` accepts up to 20 parsed alerts in review order. A signed-in member can run a one-time import for a profile available to this phone. The transaction verifies Expenses access and checks whether another phone holds an active assignment. Each result reports whether the expense was added, already imported, previously removed, or skipped because that profile already has the same amount. Amounts are compared in paise across the entire profile, including expenses added earlier in the batch.

## Endpoints

All routes use `/api/v1`. Swagger is at `/api/v1/docs` and the machine-readable OpenAPI 3.1 document is at `/api/v1/openapi.json`.

| Area | Endpoints |
| --- | --- |
| Ledger and budgets | List, create, retrieve, update and delete expenses and budgets |
| Organization | Manage private categories and people, recurring bill templates and budget templates |
| Household | Manage income, bills, and savings and investment holdings |
| Bill payments | List payment links and record or link one payment per bill occurrence |
| Account and reporting | Read the profile, built-in categories, people and platforms, and the monthly summary |
| Receipts | Download an existing owner-prefixed receipt through the expense route |
| Developer Options | List, generate and revoke tokens using a Firebase sign-in session |

To remember an expense app, send its name in the existing `app` field on `POST /expenses` or `PATCH /expenses/{id}`. `GET /catalog` returns built-in platforms and your saved names, even after the expense is deleted. Custom apps have category `General`. OCR runs in the web expense editor.

The API uses the same account data as the workspace. Device-local appearance, demo data, public publishing, Kautilya, and FinVision have separate lifecycles. Shared records can be read by their owner through the API and edited from the workspace. Use the workspace to upload or remove receipt attachments, or to delete an expense with an attachment. Legacy receipts without the caller's owner prefix are excluded from API downloads.

## Authentication and requests

Choose 7, 30, or 90 days, or **Never expires**. The default in Settings is 30 days. Send `days: null` in the create request for a non-expiring token. The API returns `expiresAt: null` for that token and a UTC timestamp for dated tokens. Both kinds can be revoked in Developer Options. Token generation requires a recent sign-in. A personal API token can access only the account that created it. Firebase sessions also work for profile management, shared finance routes and the documented FinVision operations. The OpenAPI reference keeps Swagger authorization in memory for the current tab.

Send the token in the `Authorization: Bearer` header. Keep it in your integration's secret store. The API is same-origin for browsers and can be called by server-side HTTP clients.

```sh
curl --fail-with-body "$FINBUDDY_BASE_URL/api/v1/summary?month=2026-01" \
  -H "Authorization: Bearer $FINBUDDY_API_TOKEN"
```

Creating a financial record requires an `Idempotency-Key` header. The first successful create returns `201 Created`; repeating the key with the same body returns the same record with `200 OK`. A different body with the same key returns a conflict. Bill payments instead deduplicate by bill and due month. List routes support `limit` from 1 to 100 and an opaque `nextCursor`. IDs, dates and request sizes are validated. PATCH updates supplied fields.

Expense and budget amounts are in INR with up to two decimal places. Household and summary amounts use integer paise. The monthly summary reads a bounded set of records for the requested month and current holdings and budgets. Its remaining amount subtracts recorded expenses from recorded income. It does not subtract unpaid bills.

## Local verification

Use Node.js 22 for the API runtime and Java 21 for the Firestore and Storage emulators. Run the root app with `VITE_FIREBASE_EMULATORS=true` and the [isolated API configuration](../firebase.api.json). The Vite development server forwards `/api/v1` to the local function. The demo project keeps all synthetic writes out of production.

```sh
npm --prefix api ci
npm --prefix api test
npx --yes firebase-tools@15.37.0 emulators:exec --config firebase.api.json --only auth,firestore,functions,storage --project demo-finbuddy "npm --prefix api run test:emulator"
```

See the [release procedure](release-plan.md) for the first API deployment and Hosting cutover.

FinVision resources are documented in Swagger. Include the planning scope for personal tokens. Session-only adoption and projection routes bind identity to Firebase Auth. Read the current revision before writing. [FinVision pilot](finvision.md).

`GET /api/v1/finvision/summary` returns each goal’s recorded progress and a `forecast` with future principal, explicitly included past principal, estimated interest, balance at target, shortfall and extra monthly saving needed. Each schedule has `maturity` (whole term), `atGoal` (whole schedule through the linked deadline) and `remaining` (future instalments through maturity). Amounts use integer paise. An absent horizon or an amount outside the safe integer range yields a null estimate. Existing accounts and schedules use future-only contributions by default. `includePastInstalments` counts earlier deposits the owner has excluded from linked holdings. `balanceThroughMonth` skips contributions already included in a recorded balance.
