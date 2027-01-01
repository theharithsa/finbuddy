# FinBuddy web continuation

[Release scope](../../docs/expense-inbox.md) Show Friends & Splits in both environments. Keep Gmail manual and automatic controls in preprod only until restricted-scope approval. Test the production shortcut without Google consent.

[Group payments and Gmail review](../../docs/expense-inbox.md) Use Personal → More → Friends & Splits. Keep the Expenses shortcut pointing to the same page. Review each Gmail message as inert text, with a back action, sender, date and pagination through 60 days. Never send preview text with the expense.

[Offline settlement #305](../../docs/expense-inbox.md#if-rahul-pays-cash-and-signs-up-later) Show settled offline shares with zero due and no payment prompt. Hide expired links while keeping Record repayment available to the payer for an unpaid split.

[#304 and #305](../../docs/expense-inbox.md) Keep Gmail automatic permission separate from manual review. Check Friends & Splits, verified sign-in claims and /app#pay guest links. Show the gross payment and personal share separately. A UPI launch cannot confirm receipt. Verify live Google grants and background processing before rollout.


#306 promoted the tested #303 source at 0568d459. The #307 skill-only sync landed on preprod afterwards and was outside that production release. Wait for final checks before acting on an interim behind status.

[Web homepage #302](https://github.com/theharithsa/finbuddy/issues/302) uses separate desktop and phone demo captures. Switching views is local to the page. Test the two build targets, gallery selection, monthly breakdown, sign-in, Android and the captioned tour. Verify the deployed revision before announcing publication.

[Android landing page](https://github.com/theharithsa/finbuddy/issues/299) Android PR #28 merged at 918bc45749c629bd51c15a7290436c05b26a968c with the reviewed source tree. The mobile landing page uses sample Android captures and day/night landscape layers. Confirm the pin includes all PNGs and both site files. Test the report selector, dinner switch, dining example and answers on Hosting and Pages. Check the merged revision against the deployed build before claiming publication.

[Android tour #296](https://github.com/theharithsa/finbuddy/issues/296) consumes [Android PR #26](https://github.com/theharithsa/FinBuddy-Mobile-Android/pull/26). Confirm the full production and Pages tour, including the day/night preview and the ₹800 example. Both websites must use the reviewed Android HTML and CSS.

[Motion and spacing #285](https://github.com/theharithsa/finbuddy/issues/285) covers the public site and workspace. Check 320, 390, 768 and 1366 px in both motion modes. Recheck the More drawer, demo banner, Calendar and sign-in actions after changes to shared controls. The [v3.9.0 production verification](https://github.com/theharithsa/finbuddy/issues/280#issuecomment-8123538618) predates this UI change.

[Calendar #280](https://github.com/theharithsa/finbuddy/issues/280) now uses the shared Ledger. The demo passed alignment and navigation checks at 320, 390 and 1366 px and visual inspection at 960 px. Checked both appearance modes and exact four-digit phone totals. The full web build requires an ES2020-compatible latest-day lookup. The [PR #282 staging run](https://github.com/theharithsa/finbuddy/actions/runs/52060911510) passed 49 hosted cases at a7f0d06. For the v3.9.0 guide and version changes, require a fresh receipt and record the final revisions and cleanup on #280. No Firestore or API changes.

[#281](https://github.com/theharithsa/finbuddy/issues/281) combines #227 and #228 with a jsdom update. The candidate locks ESLint 10.16.0, Radix Switch 1.4.4, jsdom 27.4.0 and parse5 8.1.1. The isolated npm audit reported zero findings. Check PR #272 for browser results before release.

[Android launch #290](https://github.com/theharithsa/finbuddy/issues/290) points the Play badge and install guide to the public Android listing. Keep the separate Android tour link. The [source pin](../../api/android-source.lock.json) supplies its landing page and privacy section from [Android #24](https://github.com/theharithsa/FinBuddy-Mobile-Android/pull/24). Check Hosting and Pages together. On 30 December, build 9 was in review and the public URL returned 404. The badge, Android install page and mobile guide offer web sign-in alongside the direct store link. Check the public Play response separately from the website release. The PR also refreshes the minimatch development dependency to 11.0.31 in both lint trees. Run all three low-level audits, typecheck, lint and the browser suite.

Reviewed cb8d68b for [#271](https://github.com/theharithsa/finbuddy/issues/271). The [Android tour release](https://github.com/theharithsa/finbuddy/issues/264#issuecomment-7747016954) passed four viewport checks. Installation with an enrolled account remains unverified.

[Profile parity (#249)](https://github.com/theharithsa/finbuddy/issues/249). Personal, Household and Business share MoneyHome, Overview, Ledger, the expense editor, deletion dialog and expense libraries. SharedCatalog connects the same library components to profile API callbacks. Keep starter-template amount preferences scoped per user and profile. Check both widths and exercise an Expenses-only viewer.

[Shared profiles (#244)](https://github.com/theharithsa/finbuddy/issues/244). Switch through ProfileHub and key the shared workspace by profile, role and tools. Exercise the photo menu, a two-account invitation and returning to Personal at desktop and mobile widths.

[Receipt dates (#243)](https://github.com/theharithsa/finbuddy/issues/243) covers paid versus order dates, written months, unclear dates and manual corrections. Test across a month boundary with fictional receipts.

[Receipt totals (#240)](https://github.com/theharithsa/finbuddy/issues/240) covers discounted delivery orders, separately positioned PDF prices and typing during a scan. Exercise the final Paid row, an unclear total and a manual override with synthetic receipts. Keep member receipts out of fixtures and release evidence.

[Receipt picker (#237)](https://github.com/theharithsa/finbuddy/issues/237) covers the native keyboard chooser, desktop file drop, local thumbnail cleanup and inline validation. Check the empty and selected states at phone and desktop widths with both light and dark appearance.

[Receipt-assisted expenses (#234)](https://github.com/theharithsa/finbuddy/issues/234) adds local English OCR, editable suggestions and custom app entry in Add expense. Exercise a photo, a text PDF and a scanned PDF in the demo. Verify that saving an account expense uploads the selected file once.

[Product tour and domain (#218)](https://github.com/theharithsa/finbuddy/issues/218) adopts App Launchpad v1.14.3 and preserves FinBuddy’s site generator. The player, captions, chapters and transcript cover ten filmed household tasks. The approved DNS and provider certificate state is tracked independently from the website release.

[Public site and help (#215)](https://github.com/theharithsa/finbuddy/issues/215) brings the product homepage to both Hosting targets. Check the homepage, sign-in, demo, legacy help links and a nested missing address against the accepted revision. Browse the same guides under the GitHub Pages project path. Policies and error actions share the site navigation.

Current architecture correction, [#184](https://github.com/theharithsa/finbuddy/issues/184), supersedes the two-project plan below. Both branches deploy to `finbuddy-2025`, Hosting targets `prod` and `preprod`, with `prod/data` and `preprod/data` roots and environment-bound backend/token/receipt paths. FinVision is explicitly preserved. Follow [consolidation](../../docs/firebase-consolidation.md) and current issue evidence; historical deployments below are not acceptance of this migration. The owner authorised the configured India CS MCP credential for the production ingest secret; do not treat a new credential as a prerequisite.


Release controls for [#172](https://github.com/theharithsa/finbuddy/issues/172) build both Firebase environment bundles from one staging source and preserve their artifact identities through promotion. The production and public handbook source markers use that accepted source, with the promotion merge SHA tracked separately. Hosted desktop/mobile verification uses only guarded synthetic accounts; runtime acceptance, recovery and fresh RUM evidence belong to #174/#169. No household workflow or data schema changes in this delivery update.

[PR #120](https://github.com/theharithsa/finbuddy/pull/120) released the signed-in token manager at `ef4020b601eb9d236aff6c8692b0c4b4b9b5ccce`. Hosting published the artifact and the initial workflow probe saw the older revision. A later live revision check and synthetic browser token lifecycle passed. [Hosting workflow](https://github.com/theharithsa/finbuddy/actions/runs/42805609215).

[Issue #122](https://github.com/theharithsa/finbuddy/issues/122) moves the appearance controls to Preferences and the token manager to Developer Options. Publish the compatible API before Hosting and verify both revisions.

Inspected `22fdc36bf8e6f7aa2f2a31f9b394dcb04575b115` on 10 November 2026. [PR #112](https://github.com/theharithsa/finbuddy/pull/112) merged the household workspace, isolated demo, shared filled icons, Google profile photo, spending insights, and record edit accessibility and draft fixes. [Issue #111](https://github.com/theharithsa/finbuddy/issues/111) is completed.

- Firebase Hosting serves the merge revision on `finbuddy-2025.web.app`. Version `59d6e65f6a84d2f9` and live release `1794261161186000` identify the artifact. The deploy action succeeded, its first smoke check saw a revision mismatch, and a later read-only smoke check passed. See [release evidence](../../qa/evidence.json).
- The immutable [v3.0.0 tag](https://github.com/theharithsa/finbuddy/tree/v3.0.0) records the earlier production revision `48ce818`, whose Hosting version `5092852b479e2d27` is the preceding rollback candidate.
- The checked web runtime uses Firebase Auth and the existing ledger, budgets, templates and household paths. The demo uses no account SDK. Metrics Explorer and KautilyaAI show Coming soon.
- FinVision has an in-app personal planning pilot. Firebase lists its separate Hosting site under the same project. Verify its client identity and stored data before any integration or migration. Keep the [data](../service-firebase-data/SKILL.md) and [release](../../docs/release-plan.md) boundaries when adding an in-app feature.

Home, Savings and More open /finvision in signed-in and demo workspaces. The goal dashboard and deposit editor use api/shared/planning-forecast.ts for monthly projections. Test an RD through entry, preview, save, reload and removal on desktop and mobile. Holdings and cash flow come from existing household data. [FinVision pilot](../../docs/finvision.md).
