---
name: project-testing
description: Select and run FinBuddy foundation, web, emulator, and callable checks and report their evidence separately.
---

# FinBuddy testing

Run tests/browser/android-choice.spec.ts for ordinary Android entry, tab dismissal, failure recovery, keyboard, reduced motion and bypass links. Verify that the browser choice is stored before the click handler returns so immediate navigation cannot show the dialog again. Browser emulation can inspect the intent but cannot establish Android package resolution. Require the paired native emulator test and a Play-installed smoke test before announcing availability.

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
