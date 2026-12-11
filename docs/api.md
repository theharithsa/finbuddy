# FinBuddy API v1

Open **More → Settings → Developer Options** in the signed-in workspace. Generate a token, copy it once, and choose **Authorize** in the Swagger reference. Use a read-only token for exports and a read/write token for automations that change records.

The [read-only MCP pilot scope](mcp-scope.md) maps the planned desktop tools to the current REST operations.

## Shared profiles

Open the profile you want to automate before generating a token. Developer Options displays its ID. For a monthly export, use `GET /api/v1/profiles/{profileId}/expenses` and follow `nextCursor`. A read/write token can create an expense at the same path with an `Idempotency-Key`. Swagger documents the optional JPEG, PNG, WebP or PDF attachment (5 MB maximum). Use the expense’s `/receipt` route with your token to read the file.

An account session manages profiles, invitations, members and archives. A member’s token follows their current tool permissions and role. Removal and archiving end its access, including after a subsequent invitation. In Personal, Developer Options lists every token you issued so you can revoke an unused token even after leaving the profile. Personal tokens continue to use the original paths. Shared FinVision starts empty and its API requires explicit planning access.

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

Choose 7, 30, or 90 days, or **Never expires**. The default in Settings is 30 days. Send `days: null` in the create request for a non-expiring token. The API returns `expiresAt: null` for that token and a UTC timestamp for dated tokens. Both kinds can be revoked in Developer Options. Token generation requires a recent sign-in. A personal API token can access only the account that created it. Developer Options uses Firebase ID tokens and is the only route family that accepts them. The OpenAPI reference keeps Swagger authorization in memory for the current tab.

Send the token in the `Authorization: Bearer` header. Keep it in your integration's secret store. The API is same-origin for browsers and can be called by server-side HTTP clients.

```sh
curl --fail-with-body "$FINBUDDY_BASE_URL/api/v1/summary?month=2026-01" \
  -H "Authorization: Bearer $FINBUDDY_API_TOKEN"
```

A create requires an `Idempotency-Key` header. The first successful create returns `201 Created`; repeating the key with the same body returns the same record with `200 OK`. A different body with the same key returns a conflict. Bill payments instead deduplicate by bill and due month. List routes support `limit` from 1 to 100 and an opaque `nextCursor`. IDs, dates and request sizes are validated. PATCH updates supplied fields.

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
