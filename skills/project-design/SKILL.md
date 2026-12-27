---
name: project-design
description: Design FinBuddy journeys, Material 3 screens, and financial data contracts before implementing a feature.
---

# FinBuddy design

Keep the Android choice compact. Use one native dialog with keyboard dismissal, a visible browser action, an optional beta link and browser-first recovery. Check the illustration at 320 px and remove it in short landscape windows.

Separate page entrances from frequent feedback. Keep money values, grid columns and focus targets stable. Use the existing CSS motion tokens, reserve circular controls for icons and match nested radii to the inset. Inspect actual phone and desktop frames with motion enabled and reduced.

Review the [Spending Calendar prototype](../../design/spending-calendar.html) alongside the shared ledger. Use the same centred columns for weekdays, dates and totals. Keep navigation targets at least 44 px, abbreviate large amounts only in constrained cells, and show the full amount in the day breakdown. Day amounts use the selected profile’s expense date. Show zero only for loaded days, leave future dates blank and distinguish unavailable data. Keep the selected total readable without colour. A streak describes gaps in recorded spending, never a financial achievement.

Read the [approved decisions](../../docs/decisions.md), [design](../../docs/design.md), and affected [service skills](../README.md). Record unresolved decisions using the [App Launchpad discovery procedure](../../.agents/skills/app-launchpad/references/discovery.md).

- Start with the household task and the smallest action it needs. Reuse the workspace shell, Material 3 roles, shared monochrome glyphs, INR formatting, and device-local appearance settings. Check narrow screens, keyboard focus, dark mode, and reduced motion.
- Distinguish ledger activity, future bill commitments, and dated holding values. Map each value to its owning record and date. Use the existing bill payment link when a payment already exists.
- Define visible loading, empty, denial, retry and conflict states. Preserve unsaved form values through reversible confirmation steps.
- Keep the sample workspace synthetic. For account or sharing changes, define identity, ownership, consent and account switching before the UI contract.
- If a proposal changes cloud reads, uploads, model use or retention, run [FinOps](../project-finops/SKILL.md) before selecting defaults.
