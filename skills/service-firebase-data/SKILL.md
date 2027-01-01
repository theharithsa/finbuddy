---
name: service-firebase-data
description: Maintain FinBuddy Firebase Auth boundaries, Firestore records and indexes, and receipt storage and rules.
---

# FinBuddy Firebase data

[Group payments and Gmail review](../../docs/expense-inbox.md) Track remaining invitations in the source lock (legacy default one). Cancel or decline only the individual share. A settled or active sibling keeps the payment locked. Expose source IDs only to the payer.

Keep settlement and claim independent. Late signup creates share-{id} once on the original date and preserves the linked householdIncome record. Test under both emulator policies.

Keep gmailSync grants, expenseSplits and matching journals server-only per namespace. Test both delivery orders, guest signup after settlement and one linked householdIncome credit. Never reduce the payer debit.


The changing landscape, bank alert example and report gallery are local previews. Verify only public sample captures are copied and no receipt, profile, SMS or account request is needed.

When updating the shared Android pin for the public website, verify the sync and SMS code digests separately from HTML and CSS. Keep the tour examples local to the page and verify no Firestore or Storage policy changes.

The Admin SDK owns androidSmsProfiles and androidSmsInstallations under each environment namespace. Keep both closed to browser writes. Test phone reassignment, lost membership, competing devices and history import against the [pinned transaction source](../../api/android-source.lock.json). Only parsed fields and fingerprints leave the device. Exclude message bodies and senders from logs.

Read the [continuation](continuation.md) and [test catalog](../../docs/testing.md). `src/lib/firebase.ts` and `src/lib/household-firestore.ts` implement browser data access. The root `firestore.rules`, `firestore.indexes.json`, `storage.rules` and `firebase.json` define the checked-in provider contract.

- Memberships, invitations, shared financial rows and receipts use separate server-owned paths. Keep direct client access closed. Archive and restore rotate the membership generation and preserve financial records.
- Remember each custom payment app under the owner’s `expenseApps` collection using the shared normalized key. Removing an expense must keep that app available. Remove replaced receipt blobs only inside the current environment and owner path.
- Preserve Firebase UIDs and private documents under the selected `prod/data/users/{uid}` or `preprod/data/users/{uid}` root. Validate legacy dates and receipt references. Store household amounts as integer paise and keep the existing INR ledger conversion at the boundary.
- Use the household transaction when recording or linking bill payments. A linked payment and its ledger entry represent one expense.
- Keep Auth domain and provider settings separate from Hosting releases. Test signed-out and second-account access, including receipt paths and all applicable rules. A browser-generated owner path alone is insufficient evidence of isolation.
- Review overlapping Storage matches: an owner rule does not override a broader allow. Exercise direct Storage reads, metadata updates and deletes with a second account, not only the owner-checked REST API. Flat receipt paths require an explicit, verified owner migration before a production policy cutover; do not silently retain a shared compatibility rule.
- Review deployed policy and known-client compatibility before changing rules or indexes. Use only the authorized target and the scoped rule or index release described in the [release plan](../../docs/release-plan.md).
- Check index and listener effects, reconnect reads and receipt byte/operation costs with [FinOps](../project-finops/SKILL.md).

- Follow the [shared-project migration contract](../../docs/firebase-consolidation.md). Preserve FinVision's existing policy and data. Client rules do not restrict Admin SDK IAM; verify explicit server namespaces, token stores and receipt prefixes. Never copy production households into pre-production.

When a landing page update changes the shared Android source pin, confirm the SMS route and test hashes are unchanged. Publishing an install link requires no changes to Auth, device assignments, Firestore or Storage rules.
