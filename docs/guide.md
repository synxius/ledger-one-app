# Using Ledger One

Ledger One keeps a personal INR ledger on your phone. Start with a single account and one expense. You can add other accounts or turn on detection later.

[Get started](#get-started) · [Transactions](#transactions) · [Email filters](#choose-email-sources) · [Payment detection](#payment-detection) · [Investments](#update-investments) · [Reminders](#reminders) · [Backups](#backups-and-excel) · [Updates](#updates)

> This guide follows the 0.1.4 source. Public test releases can be older. Check the version at the bottom of **More**. Email filters and update alerts first appear in 0.1.4.

## Get started

1. **Install on Android.** Open [GitHub Releases](https://github.com/synxius/ledger-one-app/releases) and select the file ending in `.apk` under Assets. Use Android 11 or newer. Keep Play Protect on. If you see a security warning, stop and review it. An Android APK cannot be installed on iPhone.
2. **Start a ledger.** Tap **Start with an account** or **More → Accounts**. Choose a bank, wallet, cash or credit card. Use the balance immediately before your first entry. For a card with ₹1,200 due, enter −₹1,200 as `-1200`. Only enter the optional last four digits for matching.
3. **Already tracking in Excel?** Use **More → Import from Excel** instead. Read [Backups and Excel](#backups-and-excel) before replacing a ledger.
4. **Make Home yours.** Open **More → Customize dashboard**. Pick your headline, move sections with the arrows and hide sections you rarely use. Save the layout. The eye control masks amounts on the dashboard.

<p><img src="dashboard.png" width="260" alt="Example dashboard with account balance and spending breakdown"> <img src="layout.png" width="260" alt="Customize dashboard with section toggles and arrows"></p>

## Transactions

Tap **+**, choose a type, enter the amount, date, account and description, then tap **Save transaction**. Use **Activity** to search, filter, edit or remove entries. Android Back closes the open picker or form first.

| What happened | How to record it |
| --- | --- |
| Bought groceries with a card | Record an **Expense** against the card and choose Groceries. |
| Paid the card bill | Record a **Transfer** from your bank to the card. Counting it as another expense doubles your spending. |
| Received salary or a dividend | Use **Income** and the account that received the money. |
| Expect a partial refund | On the expense, expand the details and enter the expected refund. When the credit arrives, open **More → Refunds & claims** and record the receipt against the claim. |
| Lent or borrowed money | Open **More → Lent & borrowed**. Record the loan and any repayments there. For an older loan, check whether it is already reflected in your opening balance. |
| Bought an investment | Enter an **Investment** transaction for money leaving your account and update the holding separately under **Invest**. |

Set spending targets under **More → Category budgets**. Select a month and view the spending breakdown on Home to inspect the transactions behind a category.

## Choose email sources

### Android

Ledger One uses incoming notification previews from Gmail, Outlook, Samsung Email, Thunderbird and K-9 Mail. There is no mailbox sign-in or scan of historical email.

1. Go to **More → Transaction detection → Email filters**. You can prepare rules before enabling access. If **Email previews** is already on, existing detection continues until you save changes.
2. Expand **Mail apps** and keep the apps you use. For a specific account, turn on **Only selected inboxes**. Type the receiving address and press **+**. Repeat for another inbox.
3. Turn on **Only selected senders** to limit matches to the bank addresses you enter. If the notification shows only a display name, you can enter that exact title. A title can be imitated, so check every suggested payment.
4. Tap **Save filters**. Turn on **Email previews** if needed, review the access disclosure and confirm. Android notification access may expose sensitive notifications. If Android restricts access, leave it off and use **Paste an alert**.
5. With previews enabled, leave an individual mail notification visible and tap **Choose from notifications** inside **Email filters**. Pick an inbox or sender to add it. Repeat for other choices, then save. The picker reads the visible headers on request. It never lists message bodies.

<p><img src="email-filters.png" width="285" alt="Choosing one personal inbox and a bank sender in Email filters"></p>

**Example.** You receive bank alerts in both work and personal Gmail accounts. Select only `personal@example.org` as the inbox and `alerts@bank.example` as the sender. A preview must match both. Within a single list, any saved entry can match. Matching ignores letter case. Remove an entry with ×, or turn the corresponding switch off to remove that restriction.

**Getting no suggestions?** Some mail apps hide the account or sender, combine messages or show a subject as the title. If a required field is missing, Ledger One skips the preview. A sender address in the message body cannot satisfy a sender filter. Only use a title you recognize. Share or paste a single alert if necessary. Changes apply to new previews and leave previous suggestions and transactions intact.

### iPhone

For an iOS test build, use **Shortcuts → Automation → Email**. Set **Sender** and **Account** before passing the payment text to **Review a payment alert**. Test the automation and review the suggestion in Ledger One. See [Apple’s communication triggers](https://support.apple.com/guide/shortcuts/apdd711f9dff/ios). You can also paste a single payment message in Ledger One.

## Payment detection

- In **More → Transaction detection**, start with **Always ask**. Turn on only the sources you need. Email filters leave bank SMS, payment app notifications, pasted alerts and shared text independent.
- Tap **Test Kotak** or **Test ICICI** to check parsing with fictional details. These samples do not save a transaction or test delivery permissions.
- For a live check, wait for your next ordinary payment notification. The preview needs an amount and wording such as “debited” or “paid”. Check **Last match** and open **Review inbox**. **Ready** means the app has permission.
- Confirm the merchant, amount, date, account and category. Use **Edit details**, **Log payment** or **Ignore**. Check for duplicates when an SMS and an email describe the same purchase. Email suggestions always need your confirmation.

<img src="review.png" width="260" alt="Reviewing an example payment before logging it">

## Update investments

Use **Invest → Add asset** to enter a holding. A contribution changes your account balance. A valuation changes the portfolio amount without adding a transaction.

- **Quick update.** Tap **Update values** and enter new totals for any holdings. Leave others blank to keep their values and dates. Review the portfolio change before saving.
- **CSV or paste.** Tap **Import prices or balances → Save CSV template**. Fill in the Value column in rupees and optionally Date in YYYY-MM-DD format. Keep the Name column unchanged. Choose the file or paste the table including its headers. Only use files you trust. The template contains holding names in plain text.
- **Mutual funds.** Save the units and exact scheme code or ISIN under **Units & price matching**. Select the [AMFI Complete NAV Report](https://www.amfiindia.com/net-asset-value/nav-download) text file in **Import prices or balances**. Check the plan, option and NAV date. Adjust units after purchases and sales.
- **Other assets.** Use Name or Code and Price for holdings with saved units, including grams for gold. Use Value for a total balance such as a deposit or EPFO. Ledger One does not download live prices or calculate interest.

## Reminders

Open **More → Reminders**. Set independent times for transactions and investments. Choose every day, selected weekdays or a monthly date from 1 to 28. Save, allow notifications and try **Send test reminder**. You can keep all detection sources off. Android power saving or iOS Focus can delay reminders.

## Backups and Excel

| Goal | Where to go |
| --- | --- |
| Keep a recoverable copy | **More → Privacy & backups → Save a portable backup**. Save the encrypted `.ldo` outside app storage. Keep its password separately. There is no password reset. |
| Restore after changing phones | **More → Privacy & backups → Restore from a file**. Use the password, check the totals and confirm replacement. The receiving device keeps its permissions, detection filters, schedules and update preferences. |
| Import an existing sheet | **More → Import from Excel** reads supported Personal Finance Tracker and Ledger One `.xlsx` layouts. Review balances, cards, refunds and holdings. Confirming replaces your ledger. Back it up first. |
| Share a report | **More → Export to Excel** lets you select a date range, accounts and categories. Filtered reports omit unrelated accounts and portfolio totals. Excel files are readable by anyone with file access. |

Enable **App lock** under **Privacy & backups**. Set **Lock after** or use **Lock now** before handing your phone to someone else. A local recovery copy is lost if the app is uninstalled.

## Updates

**GitHub edition.** Open **More → Update alerts**, turn on **Notify me about updates**, save and allow notifications. This is optional. Your phone checks the public release list when online, usually about every 12 hours. The operating system decides when checks run. GitHub receives normal connection details such as your IP address. Checks never include your financial data or email filters.

<img src="update-alerts.png" width="285" alt="Opt-in GitHub update alert setting">

- Android looks for a newer published version with an APK, including public alphas. Tap the notification to view release notes. You can also tap **More → Check for updates** anytime. Back up first, download the signed APK and choose **Update**. Stop if the installer asks you to uninstall unexpectedly.
- The iOS test app announces project releases. An alert can refer to an Android release. Follow the distribution instructions for your iOS build.
- Play and F-Droid editions use their respective store clients. Automatic GitHub checks are absent from those editions.
- To turn alerts off, return to **Update alerts**, switch them off and save. Manual checks remain available in the GitHub edition.

## Need help?

See the [privacy notice](../PRIVACY.md) or [report a bug](https://github.com/synxius/ledger-one-app/issues). Include your app version, phone OS and steps to reproduce the issue with made-up data. Never upload statements, real email addresses, alerts, personal screenshots, backups or passwords.
