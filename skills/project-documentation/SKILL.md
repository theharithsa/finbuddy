---
name: project-documentation
description: Update FinBuddy user help, service references, and release records from checked code and runtime evidence.
---

# FinBuddy documentation

Explain both Android entry actions and how to continue on the web when an older installation cannot open browser links. Keep the Android feature page reachable without triggering the chooser.

For guide styling changes, check deep links, mobile Browse guides, keyboard navigation and reduced motion. Keep instructional text visible without scroll animation support.

Keep the [calendar walkthrough](https://myfinbuddy.app/docs/product.html#spending-calendar) linked from the README and release notes. Verify the anchor on both Hosting and Pages. Distinguish zero recorded expenses from an unrecorded purchase.

Explain that Calendar includes the full profile month, while search and filters remain in List. Verify the user can find a date and check its exact amount before documenting a rounded cell total.

For Android changes compare the mobile release notes, [API contract](../../docs/api.md) and the public privacy guide. Verify the group, Play invitation and installation links in order. Label previews clearly. Keep the synthetic reviewer recordings separate from the product tour and confirm the linked version plays anonymously.

Use the [service inventory](../../docs/services.md) and current source to identify the owning document. Edit `docs/public-guides.json` for handbook and policy content, `site/` for the homepage and shared styles, and `scripts/public_site.py` for shared navigation, old page addresses and error views. Build both public sites with `python scripts/build_public_docs.py` and follow changed links on desktop and phone, and update the relevant skills and continuation for operational changes.

- Distinguish available web features, the synthetic demo and planned capabilities. Check named routes, field defaults, screenshots and release labels against the actual UI before publication.
- Use the [product launch procedure](../../.agents/skills/app-launchpad/references/product-launch.md) to refresh the public README, sample household media, and GitHub Pages site.
- Use approved synthetic screenshots for explanations. Apply the bundled [illustration skill](../ian-xiaohei-illustrations/SKILL.md) when an illustration helps explain a flow, and preserve its notices.
- Source current deployment and cost claims from their providers. Preserve failed and later passing observations as separate entries in [release evidence](../../qa/evidence.json).
- Keep the GitHub links canonical, preserve the upstream template and third-party notices, and run the [local link checker](../../scripts/check_links.py) with the foundation checks.

For chooser guidance, describe the Google Play install action separately from opening the native app. Keep the browser route available if the installed build lacks the deep link.
