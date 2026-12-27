# FinBuddy testing

The Firebase HTTP suite exercises profile discovery, owner metadata updates, role changes, saved apps and receipt access. In the desktop Business and mobile Household browser journeys, an owner uses the Personal expense screens, an Expenses-only viewer browses the ledger and an editor updates an expense. Switching back to Personal verifies ledger isolation.

Use Node.js 24, Python 3 and Java 21 for CI-equivalent checks. On Windows, put Git Bash on PATH for the foundation shell test. Install the repository lockfile with `npm ci`.

```sh
python scripts/check_foundation.py --ready
sh scripts/check.sh
npm run lint -- --quiet
npm run typecheck:release
npm run test:release-control
npm run test:run
npm run build
```

Vitest, its browser UI and the V8 coverage provider require matching versions. Dependabot groups those three development dependencies. Run `npm run test:coverage` to generate the HTML coverage report and `npm run test:ui` to open the interactive test runner.

The foundation check validates the PR's **Documentation impact** section in CI and builds the homepage, handbook, policies, legacy routes and error pages for both Firebase Hosting and the GitHub Pages project path, and checks their internal links and anchors. For a local handbook check, run `python scripts/build_public_docs.py` with Node.js on PATH. The public site and API build verify the [pinned Android source](../api/android-source.lock.json) before using it. Use the [FinBuddy SDLC](sdlc.md) to map the change to the required CI and release checks.

The [release-control tests](../tests/release-control.test.mts) reject failed/missing/stale acceptance, wrong source/tree/project, untrusted workflow/fork/PR runs, rerun attempts, changed artifacts and wrong acceptance actors. Root, API and historical Functions audits block on any reported vulnerability. The Functions build uses Node 22 and does not deploy the historical callable.

Hosted acceptance is a privileged release step, separate from these emulator tests. It requires an explicit environment and synthetic-write flag, keeps generated credentials in memory, and always cleans its guarded fixture accounts. Reports identify the actual API/browser/isolation/recovery scenarios and source. Use [release controls](release-controls.md) and #174/#169 for its authorized execution, independent tenant evidence and component recovery receipts.

To run the real browser scenarios against Firebase Auth, Firestore and Storage emulators:

```sh
npx --no-install playwright install chromium
npx --yes firebase-tools@15.37.0 emulators:exec --only auth,firestore,storage --project demo-finbuddy "npm run test:browser"
```

For an installed Chrome channel, set `FINBUDDY_BROWSER_CHANNEL=chrome`. Browser fixtures create disposable Auth users and synthetic finance records under the demo project. Run only against the emulator. Playwright starts its own local Vite process. The receipt scan suite uses synthetic PNG, text PDF and image-only PDF bills, including a phone viewport. It checks the actual model, corrected fields and custom app reuse. The API emulator suite verifies that a second account cannot list the first account’s app names.

| Case | Check |
| --- | --- |
| Public entry and help | Follow the product homepage to sign-in, the demo and FinVision. Open an old guide, check recovery from a nested 404 and confirm the squirrel animation respects reduced motion. Run `npx --no-install playwright test public-site.spec.ts` for these public checks. |
| FIN-01 | Create an account, validate quick entry and save with today’s date |
| FIN-05 | Save an expense with platform and synthetic receipt, reload, navigate months, search, edit, view the receipt and confirm deletion |
| FIN-02 | Open each workspace destination, verify reduced motion and keyboard dismissal, toggle and restore dark mode, and sign out at 390 × 844 |
| FIN-03 | Check leap month, local month boundaries, legacy ISO dates and paise arithmetic |
| FIN-04 | Verify exact deployed revision, immutable JavaScript, favicon, touch icon, install icons and shortcut images from Hosting |
| FIN-06 | Record income, link an existing bill payment, add another payment, and verify that savings stay separate after reload |
| FIN-07 | Submit concurrent payments, verify one ledger entry, and reject a different account’s read |
| FIN-08 | Carry overdue bills forward, handle short months and leap years, and restore an unpaid bill if its expense is removed |
| FIN-09 | Apply a bundled font, switch palettes and display mode, verify settings at phone width, reload, and reset appearance |
| FIN-10 | Open the public demo, check insight tiles and footer placement, and verify the demo makes no Firebase account requests |
| FIN-11 | Render a synthetic profile photo and restore initials if the image fails |
| FIN-12 | Verify single-fill, borderless glyphs for categories, people, icon pickers, mobile navigation and bill templates |
| FIN-13 | Verify editable row amounts and dates are available to assistive technology and Keep entry preserves edits and focus |
| FIN-14 | Open Preferences by default, navigate to Developer Options by keyboard, and create and revoke a non-expiring token in the narrow Settings layout. The API emulator verifies both token lifetimes, read-only scope, expiry cleanup and owner-only revocation. |

Live Google sign-in, tenant signal searchability and model responses require distinct verification. The [release plan](release-plan.md) describes the boundary between emulator and Hosting evidence.

## Spending Calendar

Run both web TypeScript checks (`npm run typecheck` and `npm run typecheck:release`) and the calendar unit and browser suites. Then repeat these checks on the deployed source.

1. Open `/app?demo=1` at 320, 390, 768, 960 and 1366 px. Compare Expenses → List without filters to Calendar for the same month. Check weekday alignment, amounts, visible focus and the month buttons in both themes.
2. Select a date by keyboard and pointer. Compare its full total to the purchases. Check Previous month and Today, blank future dates and the streak range. Return to a filtered List and verify the search persists.
3. Use a disposable signed-in editor on phone and desktop. Add ₹322.75 on an empty day, edit to ₹325.50 and delete it. Confirm ₹0 after deletion. Check a viewer cannot edit and switching profiles clears selection. Remove fixtures even after a failed assertion.
4. Follow the README and release links to the spending-calendar section on both documentation hosts. Record the deployed source, test results and cleanup in the release issue.

## Motion and spacing

Run `npm run test:browser -- motion.spec.ts spending-calendar.spec.ts` with the browser test prerequisites above. At 320, 390, 768 and 1366 px, compare the homepage, Android, help, error page, sign-in, demo and FinVision with motion enabled and reduced.

- Check that the first illustration settles without displacing the text. Jump directly to a guide section and confirm the instructions remain readable.
- Tab to More, press Enter, then Escape. Check that focus returns to More. On a phone the drawer should enter from below. On desktop it should enter from the side.
- With reduced motion enabled, repeat the journey and confirm no moving surfaces. Check the demo banner, button heights and weekday alignment after fonts load. The rupee sign must render as a single glyph.
