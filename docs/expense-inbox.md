# Gmail and Friends & Splits

Friends & Splits is available in Personal. Both Gmail import modes are limited to pre-production until Google approves restricted access. Keep production Gmail credentials and scheduling disabled until approval.

Tracking [#304](https://github.com/theharithsa/finbuddy/issues/304) and [#305](https://github.com/theharithsa/finbuddy/issues/305). In Personal, open Expenses for Gmail or More → Friends & Splits for shared payments. Shared profiles and demo ledgers do not opt into these features.

## Import automatically

Choose Import from Gmail → Enable automatic import. Use your verified Google account. Approve ongoing read access only if you want background processing. Check now runs one batch. Disconnect stops future batches and deletes the stored grant. Remove FinBuddy in [Google connections](https://myaccount.google.com/connections) to confirm revocation. This does not erase saved entries.

A new automatic connection checks the previous 60 days. Existing connections continue from their last checkpoint. Each batch considers up to eight receipt, order, invoice, payment or UPI messages. The server reads text or HTML, checks Gmail authentication results and extracts the final paid INR amount, date, merchant and suggested category using the shared receipt classifier and your recent expenses. Automatic import supports selected merchants including Swiggy, Zomato, Blinkit and Amazon India. Unpaid bills, refunds, unknown senders, missing dates, ambiguous amounts and attachments alone do not trigger an automatic charge.

Choose bills manually to browse the last 60 days. Use Load older bills for the next ten results. Filter loaded messages by sender or subject. Select a message to compare its plain text and extracted attachment text (PDF or supported image up to 5 MB) with the suggested amount, date, merchant and category. Back to bills discards the draft without saving. Link an existing SMS or manual expense when the payment is the same. Only choose a separate purchase if you paid twice. The server remembers the message per account. It links a single matching date, amount and merchant, and holds ambiguous matches for review. A later SMS can replace an untouched automatic entry when there is one exact merchant match and no split. This follow-up checks the latest 30 watched entries within 31 days. Payments with different dates or descriptions may still require reconciliation.

## Share dinner with Rahul

1. Save the ₹1,000 debit. Choose Friends & Splits, the payment, Rahul’s email and a short note. The initial share is half. Check the address before saving. You can also enter your UPI ID for payment and his for bank email matching.
2. Save the split. The account keeps the ₹1,000 debit. Your personal share is ₹500, and Rahul owes ₹500. Use Email payment link to open your mail app and send it, or copy the link. Anyone with the link can see the amount, date, note and optional payment address for up to 30 days. Keep the link private.
3. Rahul can verify your UPI ID, open his payment app and pay without a FinBuddy account. Opening a link never confirms payment. On web sign-in with the verified invited email, even after payment, his personal account imports his ₹500 share once. Review unexpected entries under Friends & Splits and choose Remove from my expenses. A payer cannot cancel a share after it is posted to another ledger.
4. A supported bank email with a unique UPI reference, matching sender VPA, date, amount and exactly one open request can automatically add repayment income. Otherwise choose Record repayment, check your bank and link an existing credit or confirm new income. No bank balance or transfer is initiated by FinBuddy. ₹1,000 paid less ₹500 received leaves ₹500 spent. The overview includes the ₹500 credit in income once. Rahul’s settlement does not add a second expense.

### If Rahul pays cash and signs up later

Open Friends & Splits → Record repayment. If you already entered the money as income, choose that credit. Otherwise select Cash or offline payment, choose the date you received it and confirm. FinBuddy keeps the original ₹1,000 debit and records ₹500 income once. Cash must be confirmed by the payer.

After 30 days the guest link stops working. The payment history remains. Even if Rahul first signs in on day 31, his verified email imports one ₹500 expense dated on the original purchase day. The split shows the settlement date and ₹0 to pay. If you have yet to confirm the cash payment, you can still record it after the link expires. Expiration alone never marks a payment as received.

## Split a group payment

In Personal → More → Friends & Splits select a saved payment, write a note and enter an email for each person using **Add friend**. Choose Equal, Percent or Amount. For a ₹1,000 dinner, enter 25% for Rahul and 30% for Asha. You keep 45% (₹450). Check the breakdown before choosing Save split. Each friend gets a separate link and sees only their own share and the payer’s details. After Rahul pays, net spending is ₹750. After both repay it is ₹450. Record each payment separately.

The API still accepts a single email and share. For groups, POST to /api/v1/inbox/splits with expenseId, total, label, mode (equal, percent or amount) and friends (email, optional friendUpi and value for percentage or rupees). The server assigns any leftover paise by largest remainder. Everyone must retain at least one paise. The daily limit is 20 invitations including guests.

 Recurring bill payments and incoming shares cannot be split again. Repayments are recorded on the credit date. The original expense stays in its purchase month. Changing a payment before settlement requires review.

## Operations and release

All personal inbox operations require Firebase sessions. Share claims require a current verified address, with UID binding on first claim or invitation to an existing verified account. Only the guest payment lookup accepts a private code without sign-in. Restrict Firestore access to server-only expenseSplits, gmailSync and creates journals under each environment. No raw email or refresh token belongs in logs or analytics. Test with synthetic accounts. Review privacy, account erasure and Google Limited Use obligations before public rollout.

For each environment separately, use the following Google Cloud setup in finbuddy-2025.

1. Enable Gmail API, Secret Manager and Cloud Scheduler. Register a Google web OAuth client with the exact authorized JavaScript origin https://preprod.myfinbuddy.app or https://myfinbuddy.app. Use dedicated test identities until [restricted Gmail scope review](https://developers.google.com/workspace/gmail/api/auth/scopes) is complete. The popup authorization code exchange uses the same origin. Verify offline access, revocation and reconnect.
2. Store a JSON object with clientId, clientSecret and key (a fresh 32-byte random AES key encoded as 64 lowercase hexadecimal characters) in Secret Manager as finbuddy-gmail-preprod or finbuddy-gmail-prod. Give only the corresponding FinBuddy API runtime access to its secret. Never commit credentials. Grants use authenticated encryption bound to the account and namespace. Reconnect accounts before retiring the key.
3. Create the dedicated Cloud Scheduler identity finbuddy-gmail-ENV@finbuddy-2025.iam.gserviceaccount.com with ENV set to preprod or prod. Send an authenticated POST every minute directly to the environment’s deployed HTTPS function URL with /api/v1/internal/gmail appended. Use the matching custom origin plus /api/v1/internal/gmail as the OIDC audience. The handler checks the Google signature, audience and verified service account. Do not pass a shared token in the URL. Verify foreign callers receive 403.
4. Observe a synthetic receipt with the browser closed. Up to four due accounts run per invocation. Completed scans become due in 15 minutes. A one-minute lease prevents overlapping jobs. Retry temporarily unavailable accounts after 30 minutes. Monitor backlog, Firebase reads and Gmail quota before scaling. Pause the scheduler for rollback and disconnect test grants.

Run the web suite, API tests and both emulator policies. Verify concurrent imports, SMS-first and Gmail-first delivery, unmatched credits, stale payment edits, private link expiry, rejection, duplicate login, repayment before signup and disconnect during processing.
