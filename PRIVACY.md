# Ledger One App privacy notice

This notice covers Ledger One 0.1.4 and its test builds maintained by the [Ledger One App project](https://github.com/synxius/ledger-one-app). The app is a personal ledger. It does not operate bank accounts, send payments, provide loans or execute trades.

## Your records

The app keeps your accounts, transaction descriptions, budgets, loans, investment values, settings, suggestions and imported data on your device. The project operates no account or cloud sync service. The app includes no advertising or analytics SDK. The Android version encrypts local ledger files using a key managed by Android Keystore. iOS uses device file protection. Device authentication returns a result to the app. The app never receives your biometric template, device PIN or password.

## Optional payment suggestions

You can use the ledger without granting message or notification access. You can share text to the Android app, use iOS Shortcuts or paste an individual alert.

- **New bank SMS** allows Android to deliver incoming SMS to the app. This can include sensitive and unrelated messages. Local filters look for transaction wording and amounts. The app does not read your SMS history or send SMS.
- **Bank and payment apps** and **Email accounts** rely on Android notification access, which can expose sensitive notification contents. The app checks supported source apps and the text made available in notifications. It does not connect to your inbox or sign in to email.
- **Email accounts** requires a list of receiving addresses. The Android system picker returns the Google account you choose, or you can enter an address manually. Ledger One does not request access to list all accounts or read your mailbox. It compares the receiving label in new mail notifications with your saved addresses before processing payment text. An unknown or unselected inbox is ignored. The matched address accompanies its encrypted queued preview for a second check before review. The iOS email action checks the receiving address supplied by your Shortcuts automation. Changes leave saved transactions in place.
- Detection can run in the background. Matching snippets of up to 1,600 characters are stored in an encrypted queue until processed on opening or resuming the app. The app retains the last matching time by source and parsed details such as amount, merchant, reference and account suffix. Rules can make mistakes. Suggestions are reviewed by default. Optional logging of recognized expenses is limited to supported SMS and payment notifications. Email preview suggestions still require review.
- Turn off a source under **More → Transaction detection** and revoke the corresponding permission in Android settings. Previously queued or saved data may remain. Keep system security protections enabled.

## Investment updates and reminders

The app matches the prices and balances you choose or paste on the device. It never sends holdings to AMFI or a broker. A saved valuation replaces the previous value and date. Optional reminders use the phone’s notification scheduler. Notifications contain a generic prompt with no amounts, names or account details. Android stores the schedule in app preferences to restore it after reboot or time changes. To stop reminders, disable each schedule under **More → Reminders**. Restoring a ledger keeps the receiving device’s reminder settings.

## Connections and files

The Play and F-Droid builds omit Internet and network state permissions. The direct Android APK and iOS test app contact GitHub when you tap **Check for updates** or turn on **More → Update alerts**. Alerts are off by default. Enabling them allows periodic GitHub requests while the app is closed, normally about every 12 hours when connected. The direct APK checks network availability to schedule the work. The phone stores a last check time and version information to avoid repeated alerts. Turning off update alerts stops future scheduled checks.

Checks send no ledger records, selected email addresses or message content. GitHub receives ordinary network information, including your IP address. External links such as **User guide** open in another app. Its privacy policy applies there. Restoring a backup or importing a workbook keeps locally selected inboxes and release alert preferences.

Excel exports are readable files. Portable backups are encrypted using your password. File destinations are chosen by you. Storage providers can sync selected files outside your device. The project has no copy of your password or backup.

## Retention and removal

Saved entries persist until you change, delete or replace them or remove app data. A local recovery copy may retain earlier entries until the next snapshot. You can clear the app's storage or uninstall it to remove local app data. Save a backup first if needed. Delete copies and exports from any storage locations you selected separately.

## Contact

For general privacy questions, contact the maintainers through the [project issue tracker](https://github.com/synxius/ledger-one-app/issues). The tracker is public. Do not post account details, screenshots of financial information, real alerts, verification codes or backup files.
