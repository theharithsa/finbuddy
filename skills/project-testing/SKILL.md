---
name: project-testing
description: Select and run FinBuddy foundation, web, emulator, and callable checks and report their evidence separately.
---

# FinBuddy testing

[Release scope](../../docs/expense-inbox.md) Check the production Gmail boundary separately from preprod. Production must offer splits without Gmail consent and reject new Gmail grants.

[Group payments and Gmail review](../../docs/expense-inbox.md) Check group percentage overflow, rounding to paise, independent repayments and concurrent invitations under both policies. Test manual Gmail pagination, inert preview and return without saving over a 60-day window.

Test both sequences for #305. Settle before a 31-day delay and settle an overdue split after its link expires. Verify the verified guest sees one historical expense with zero due on repeated sign-in.

Run the mail parser and emulator checks for duplicate imports, revoked grants, unknown senders, delayed signup and concurrent settlement. Prove offline sync separately with a Google test account.


Run tests/browser/public-site.spec.ts and motion.spec.ts after homepage changes. Use arrow keys through all four gallery options. Verify the mobile source at 620 px and below, 125% text, tour playback, demo and FinVision routes. Include the Android suite when editing shared styles.

Check the root npm audit including dev dependencies. The jsdom test environment uses ws, so review its locked version separately from the Android API pin. Run tests/browser/android-tour.spec.ts after changing the Android site pin. Decode every inline screenshot and bring all three reports forward with the keyboard. Check enlarged text and the static motion path.

Check the root npm audit including dev dependencies. The jsdom test environment uses ws, so review its locked version separately from the Android API pin. Run tests/browser/android-tour.spec.ts at 320, 390, 768 and 1366 px. Verify both scenario balances, keyboard theme switching and 125% text. Check both published URLs with an Android user agent.

Run tests/browser/motion.spec.ts alongside spending-calendar.spec.ts. Check keyboard opening and focus return, reduced motion, responsive controls and rupee glyphs with the bundled font loaded. Confirm a phone still shows the demo action beside its label.

Run the [hosted calendar checks](../../docs/testing.md#spending-calendar) for each release target. Record widths, source revision and synthetic cleanup alongside the hosted results.

Run the SpendingCalendar unit tests for leap years, date boundaries, paise and complete ledgers. Run tests/browser/spending-calendar.spec.ts for alignment, date selection and returning to List. Check empty and future days separately.

Run `python scripts/check_skill_updates.py origin/preprod HEAD` on the committed branch and `python -m unittest discover -s tests -p test_skill_updates.py` for ownership changes. When a receipt journey times out, distinguish OCR completion from saving and reload. Verify the stored file, selected date, app and fixture cleanup before attributing the failure to scanning.

Use the [test catalog](../../docs/testing.md) and the [service catalog](../catalog.json) to select checks. Run `sh scripts/check.sh` for catalog, skill, evidence and Markdown changes.

| Affected boundary | Verification |
| --- | --- |
| Web | Lint, unit tests and build. Use Playwright against synthetic Firebase emulator accounts for changed journeys. |
| Auth, Firestore or Storage | Exercise the actual emulator entrypoints with the owner, a second account and a signed-out client. Include legacy records, upload rejection and changed query or index shapes. |
| Functions | Build the Functions package. Treat an authenticated callable contract test and deployed runtime evidence as separate checks. |
| Hosting | Verify the exact revision and assets through the [release plan](../../docs/release-plan.md). Record CI and later runtime results separately. |

Use the fixture project `demo-finbuddy` for writes. The [test catalog](../../docs/testing.md) gives the pinned emulator invocation and runtime prerequisites. Record failed, blocked and skipped checks with their reasons.
