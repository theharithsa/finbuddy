---
name: service-web
description: Maintain FinBuddy's React workspace, account and demo entrypoints, and Firebase Hosting artifact.
---

# FinBuddy web

[Release scope](../../docs/expense-inbox.md) Show Friends & Splits in both environments. Keep Gmail manual and automatic controls in preprod only until restricted-scope approval. Test the production shortcut without Google consent.

[Group payments and Gmail review](../../docs/expense-inbox.md) Use Personal → More → Friends & Splits. Require explicit payment selection when a sibling share already has a matching credit. Keep the Expenses shortcut pointing to the same page. Review each Gmail message as inert text, with a back action, sender, date and pagination through 60 days. Never send preview text with the expense.

Show settled offline shares with zero due and no payment prompt. Hide expired links while keeping Record repayment available to the payer for an unpaid split.

Keep Gmail automatic permission separate from manual review. Check Friends & Splits, verified sign-in claims and /app#pay guest links. Show the gross payment and personal share separately. A UPI launch cannot confirm receipt. Skip browser telemetry on private guest routes and show net spending only for matching income IDs.

Wait for the final promotion check before deciding a branch sync is necessary. If branch history needs a sync PR, repeat hosted verification and acceptance on the resulting commit even when the site files match.


For site/index.html, refresh site/media/web-*.jpg in a clean browser using /app?demo=1 and /finvision?demo=1. Capture Home, Expenses, Calendar, Savings and the FinVision dashboard at 1200 × 820 (1.5×) and 390 × 730 (2×). Review for sample-only data. Keep the home preview available without scripts and check the pinned Android landscape and phone assets after any source change.

The mobile landing page uses sample Android captures and day/night landscape layers. Compare the merged Android tree with the reviewed commit before advancing the pin. Confirm the pin includes all PNGs and both site files. Test the report selector, dinner switch, dining example and answers on Hosting and Pages.

The Android tour belongs to FinBuddy-Mobile-Android/integration/site. Update the reviewed source pin after the Android PR merges. Test the Home Day and Night preview, interactive food example, expandable questions, Google Play listing and web alternatives on Hosting and Pages.

Use site/landing.css for public motion shared with Android and guides, and src/styles/motion.css for the React workspace. Keep movement inside the no-preference media query. Do not animate amount values or recreate interactive controls to replay an entrance. The Android source remains pinned separately.

For Calendar releases, check that the month total matches the unfiltered ledger, then verify a filtered List survives a round trip. Exercise mutations with a disposable signed-in editor. Demo cards intentionally omit editing and deletion.

The [calendar design](../../design/spending-calendar.html) is a standalone review file outside Hosting. Expenses → Calendar uses SpendingCalendar.tsx with all current profile expenses, independent of List filters. Keep ExpenseCard callbacks shared so viewers retain read-only access. Keep the selection ring distinct from pointer hover after scrolling. Verify both npm run typecheck and npm run typecheck:release because their library targets differ. Verify weekday alignment, Previous month, Today, keyboard selection and the return to the filtered list. Sum in paise, count linked payments once, and clear selection on profile switches. Do not publish sample data as a live fallback.

For a shared lint dependency advisory check the root and historical Functions lockfiles separately. After root dependency updates run npm ci, npm audit --audit-level=low, lint, typecheck and the browser suite. Check Radix Switch with keyboard and pointer input. Run the DOM tests against the locked jsdom on Node 24.

The public build incorporates the [pinned Android source](../../api/android-source.lock.json) for the Android landing page, Android privacy section and hosted reviewer media. Update that source through the Android repository. Keep the existing URLs and anchors on Firebase Hosting and GitHub Pages.

Check that the Google Play badge and install guide open the public details page for app.myfinbuddy.android directly. Keep the Android feature link, /android redirect, #join fragment, Android privacy anchor and both reviewer videos working. Check Play without a tester session before claiming availability. When the listing is unavailable, keep web sign-in beside the Play link. Verify same-origin sign-in on both Hosting targets and the configured app origin from Pages.

Read the [continuation](continuation.md), [design](../../docs/design.md), and [release plan](../../docs/release-plan.md). The web service uses React, Vite and TypeScript with `src/main.tsx` and `src/App.tsx` as entrypoints.

- Switch through ProfileHub and key the shared workspace by profile, role and tools. Exercise the photo menu, a two-account invitation and returning to Personal at desktop and mobile widths.
- The static homepage at `/` leads to `/signin`, `/app?demo=1` and `/finvision?demo=1`. Vite and Firebase map only the application routes to `app.html`. Keep old homepage deep links and return a real HTTP 404 for missing routes.
- `AccountApp.tsx` owns the signed-in workspace and sign-in view. `DemoWorkspace.tsx` is lazy-loaded separately and uses synthetic data. Keep the demo independent of account Firebase requests.
- In Add expense, load OCR and PDF assets only when a bill is selected. Keep worker, engine and language files on the same origin. Use the synthetic photo and PDF browser tests to verify the actual model, manual edits and demo isolation.
- Keep FinVision reachable from Home, Savings and More. Use the shared forecast for the signed-in dashboard, the public demo and the deposit preview. Verify saved and estimated balances independently at desktop and phone widths.
- Reuse the Material 3 styles, shared filled glyphs, device-local appearance provider, and accessible dialog patterns. Preserve Google account photos and the initials fallback.
- Keep Preferences as the first Settings view. Developer Options uses the same section navigation for signed-in accounts, with the token form mounted only while that view is open. The demo shows Preferences without token requests.
- Use the [Firebase data skill](../service-firebase-data/SKILL.md) for identity, stored records and receipts. The Kautilya route currently shows Coming soon. Inspect the live route before changing a historical component.
- Run the [web checks](../../docs/testing.md) and use the served SHA and asset verifier for Hosting. Review listener or payload growth with [FinOps](../project-finops/SKILL.md) before changing resource usage.
