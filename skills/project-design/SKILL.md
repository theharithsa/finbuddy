---
name: project-design
description: Design FinBuddy journeys, Material 3 screens, and financial data contracts before implementing a feature.
---

# FinBuddy design

Show owed amounts separately from posted income in Friends & Splits. Keep guest payment links read-only and clearly distinguish manual and automatic Gmail consent. Test guest sheets, split totals and Gmail summaries in both Material color modes.


On the web homepage, keep the demo and tour next to the headline. Check the Home, Expenses, Calendar and Savings switcher at small sizes. Use compact buttons with visible focus, 44 px targets and enough space for enlarged labels.

Review the Android landing page at 320–1366 px. Check the fan of devices on first paint, landscape contrast in both modes, and each report brought forward. Preserve reduced motion and a readable static view.

Use the Android tour as the mobile reading check. Verify day and night, large text, keyboard focus and reduced motion. Keep the scenario clearly labelled as sample data.

Separate page entrances from frequent feedback. Keep money values, grid columns and focus targets stable. Use the existing CSS motion tokens, reserve circular controls for icons and match nested radii to the inset. Inspect actual phone and desktop frames with motion enabled and reduced.

Review the [Spending Calendar prototype](../../design/spending-calendar.html) alongside the shared ledger. Use the same centred columns for weekdays, dates and totals. Keep navigation targets at least 44 px, abbreviate large amounts only in constrained cells, and show the full amount in the day breakdown. Day amounts use the selected profile’s expense date. Show zero only for loaded days, leave future dates blank and distinguish unavailable data. Keep the selected total readable without colour. A streak describes gaps in recorded spending, never a financial achievement.

Read the [approved decisions](../../docs/decisions.md), [design](../../docs/design.md), and affected [service skills](../README.md). Record unresolved decisions using the [App Launchpad discovery procedure](../../.agents/skills/app-launchpad/references/discovery.md).

- Start with the household task and the smallest action it needs. Reuse the workspace shell, Material 3 roles, shared monochrome glyphs, INR formatting, and device-local appearance settings. Check narrow screens, keyboard focus, dark mode, and reduced motion.
- Distinguish ledger activity, future bill commitments, and dated holding values. Map each value to its owning record and date. Use the existing bill payment link when a payment already exists.
- Define visible loading, empty, denial, retry and conflict states. Preserve unsaved form values through reversible confirmation steps.
- Keep the sample workspace synthetic. For account or sharing changes, define identity, ownership, consent and account switching before the UI contract.
- If a proposal changes cloud reads, uploads, model use or retention, run [FinOps](../project-finops/SKILL.md) before selecting defaults.
