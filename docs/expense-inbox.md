# Bills and shared expenses

Review build for issues [#304](https://github.com/theharithsa/finbuddy/issues/304) and [#305](https://github.com/theharithsa/finbuddy/issues/305). These controls appear in **Personal → Expenses** after sign-in. They are absent from demo and shared profiles.

## Link a receipt from Gmail

1. Choose **Import from Gmail → Connect Gmail**. Select the same Google account you use for FinBuddy. Google requests read access to the mailbox. FinBuddy searches up to ten recent matching messages from the last 30 days by subject. There is no scheduled sync.
2. Choose a subject. The browser reads the selected message and checks its first supported PDF or attached photo (5 MB maximum), otherwise the email text. Correct the paid amount, date, description and category.
3. If the bank SMS already recorded the debit, choose that payment. An unambiguous Android SMS match on merchant, amount and date is suggested. If the description differs, compare the other payments of that amount. Only choose a separate purchase if money actually left twice.
4. Save. Linking preserves the existing record. Reopening the same message uses its previous link. If the linked record was deleted, review Expenses before entering a replacement manually.

Close the dialog to discard the list. To withdraw permission, remove the app from [Google connections](https://myaccount.google.com/connections). Revocation does not delete expenses. The browser sends reviewed expense fields and a per-account hash of the Gmail message ID to FinBuddy. The API stores the hash-derived link in a private journal. It does not archive the message or attachment. Use manual entry if Google declines access.

## Share a dinner payment

1. Record the full ₹1,000 once. Choose **Split expenses**, select the payment, enter your friend’s verified FinBuddy email, a note and their ₹500 share. The note, date, your email and both amounts are visible to them. Check the address before sending.
2. Ask them to open **Expenses → Split expenses** in their account. Invitations are in-app only. A pending request does not confirm whether an account exists. If the address was wrong or your friend signed up later, cancel and send a new request.
3. Acceptance reduces your expense to ₹500 and adds ₹500 to theirs under Other in one transaction. Declining or cancelling leaves both accounts unchanged. If the original changes first, cancel and review it again.
4. When your friend pays you back, mark it received. This changes the status only. No money moves through FinBuddy.

One friend per payment. Recurring bill payments are excluded. After acceptance, edits to either expense are independent. The split retains the agreed total and both shares.

## Release checks

All four /api/v1/inbox operations require a Firebase session. Split actions also require verified email. The API binds a pending invitation to the existing account UID and address, limits invitations to 20 per sender per UTC day and keeps contact details in the environment-specific expenseSplits collection. Keep direct client access denied. Exercise repeated bill imports, two simultaneous acceptances, changed payments and third-party rejection with synthetic accounts.

Before public rollout, confirm Gmail API enablement, OAuth consent and [restricted scope requirements](https://developers.google.com/workspace/gmail/api/auth/scopes), review retention, account erasure and privacy disclosures for both features, and verify telemetry excludes email content and credentials. Test grant, revocation and a synthetic receipt with approved test accounts. Do not use personal mail or real friend data for QA.
