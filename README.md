# Ledger One App

[![Mobile checks](https://github.com/synxius/ledger-one-app/actions/workflows/build.yml/badge.svg)](https://github.com/synxius/ledger-one-app/actions/workflows/build.yml) · [Android releases](https://github.com/synxius/ledger-one-app/releases) · [Apache 2.0](LICENSE)

An offline personal finance tracker for India. Keep one INR ledger on your phone, see where your money goes, and review possible payments before they become records. No sign-in, server, tracking SDK or advertising.

<p>
  <img src="docs/dashboard.png" width="24%" alt="Monthly spending and recent purchases">
  <img src="docs/review.png" width="24%" alt="Review, edit or ignore a payment suggestion">
  <img src="docs/investments.png" width="24%" alt="Portfolio chart and holding values">
  <img src="docs/layout.png" width="24%" alt="Select a main figure and rearrange sections">
</p>

*The screens above use fictional data. New installations start empty.*

The current 0.1.2 source is a test build. Public releases may be older. This project has no Google Play approval or public Play listing at this stage. Keep Play Protect on. If your device flags an app, stop and review the warning before proceeding. Restricted access is optional.

## Try the Android alpha

1. Download the signed test APK from [Releases](https://github.com/synxius/ledger-one-app/releases). Use Android 11 or newer with an up-to-date Android System WebView. Keep a separate copy of your financial records while testing.
2. Tap **Start with an account** or **Import from Excel**. For an existing credit card balance enter the outstanding amount as a negative opening balance. An optional four-digit suffix helps match future alerts.
3. Use **+** to log a purchase. Record a card bill as a transfer from your bank to the card to avoid counting the purchase twice.
4. Tap the sliders on the home card. Pick a main figure, toggle sections, move them with the arrows, then tap **Save layout**.
5. Open **More → Transaction detection** and select **Test Kotak** or **Test ICICI** for a preview. These checks run without permissions and leave no transactions or pending suggestions.
6. Under **More → Privacy & backups**, create a password-protected `.ldo` file before uninstalling or changing builds. Keep your password separately. The app has no password recovery service.

## Navigation and updates

Under **More → Haptic feedback**, enable or disable light feedback on control presses. The device must support haptics and have touch feedback enabled. Keyboard feedback is controlled by the operating system.

Turn on **More → Privacy & backups → App lock**. **Lock after** defaults to five minutes away and can be set to immediately, 1, 2, 5, 10 or 15 minutes. Anyone holding the unlocked phone can open the app during that interval. Use **Lock now** before handing over a device. Android ends the session on screen off, iOS when protected data becomes unavailable, and both on process restart. The timer runs locally in memory.

On Android, Back dismisses the current picker and then the form. Use Back again to return to previously visited screens, including your last filters and scroll position. At Home, press Back twice within 2.5 seconds to close. Tap Home to return there directly. Search for accounts by name or last four digits and search for categories by name.

**More → Check for updates** makes a manual request to GitHub for published releases, including alpha versions. If a newer Android release is available, **Download update** opens the APK in your browser. Open the download and choose **Update**. If Android requests an uninstall, stop and check that you have a backup and the correct signing key. The first alpha requires a one-time download from [Releases](https://github.com/synxius/ledger-one-app/releases).

The direct Android APK declares Internet permission for this user-initiated version check. The check sends a fixed GitHub API request with no financial data, account details or message content. GitHub can see normal connection information such as your IP address. The ledger interface blocks network loading, works offline and makes no background update checks. Repository, release notes and APK links open outside the ledger. The Play build uses Google Play for updates and omits Internet permission.

## What you can track

- Bank accounts, cash, wallets, cards, issuer limits and personal spending caps.
- Income, expenses, transfers, refunds, reimbursements, expected receipts, investments and balance adjustments. Search and filter by dates, account, type and category.
- Category budgets, cash flow, spending breakdowns and estimated net worth. The estimate includes expected refunds, money lent less money owed, and the latest entered holding values.
- Stocks, mutual funds, ETFs, EPFO, PPF, NPS, fixed deposits and gold. Update values and dates manually. Contributions and holding valuations are separate. This build makes no market-data requests.
- Money lent and borrowed, due dates and partial repayments.

## Import and export

**Import from Excel** accepts the supported Personal Finance Tracker layout or a Ledger One `.xlsx` workbook. It reads stored values from named sheets, including Transactions, Accounts and Investments. It never runs formulas or macros. It groups matching reimbursable and personal portions of a purchase. Save the source workbook with calculated values before import. Bank statement formats and arbitrary column layouts are unsupported.

**Review the preview and balances.** Confirming a second import replaces your existing ledger. There is no merge. Input files are limited to 16 MB. Verify credit limits, optional account suffixes, pending claims and valuation dates after importing.

**More → Export to Excel** saves an unencrypted workbook. Set an inclusive date range or filter by account, type, category or search text. Notes and references are optional. Filtered reports omit unrelated account details, opening balances, loans and holdings. Use an encrypted backup for a complete restore, including settings. Keep the destination local if you want to avoid cloud storage.

## Alerts and privacy

### Test on Android

1. Under **More → Accounts**, add the last four digits to each bank account and card you want to match. Use a separate entry for each card.
2. Open **More → Transaction detection**, keep **Always ask**, then turn on **New bank SMS** and/or **Email previews**. Grant the permissions Android offers. Allow notifications from Ledger One if you want to see review prompts.
3. For email, make sure your supported mail app displays the amount and debit or credit text in its notifications. Optional **Bank & payment apps** can pick up eligible payment notifications separately.
4. **Ready** means the source is enabled and permission has been granted. **Needs access** leads to Android settings. Some installations restrict SMS or notification access. Use sharing or paste if a source is unavailable.
5. Run **Test Kotak** and **Test ICICI** for synthetic samples. Then wait for a genuine alert from your next normal transaction. Return to the detection screen to check **Last match** and **Review inbox**. A last match records when the device filter accepted a candidate. Duplicates can be suppressed. Verify the date, amount, account and category before saving.

### Data handling

- Detection is opt-in. Android can process new SMS and eligible bank, payment or mail notification previews. It does not log in to email or read historic inboxes. Notification access is broad. Enable it only if you are comfortable with that permission. Availability varies by device, installer and notification settings. You can also paste an alert or share text to the app.
- Android queues matching message snippets locally until processed when the app opens or resumes. The review inbox holds extracted suggestions. Amounts, merchant names, dates and categories may be wrong. The proposed date is the day the alert was received. Check matches against your account.
- **Always ask** is the default. Optional auto-logging is limited to recognized expenses from enabled SMS or payment notifications with a prior merchant match, a unique account suffix, a reference and no detected duplicate. Sender identity is not verified. Keep review enabled when testing. Shared text and email previews require review.
- iOS supports pasted text and the **Review a payment alert** Shortcuts action. No background mailbox or SMS access is required.
- Android uses a Keystore-backed AES-GCM key for local files. iOS uses complete file protection. Device authentication is optional. A single local recovery copy can be updated on the first save each day. Clearing storage or uninstalling can remove all local data. Portable backups use PBKDF2-SHA256 and AES-GCM.
- This is experimental software. Verify your balances. Use fictional examples in issues and pull requests and keep financial records, alert contents, passwords and signing keys private.

## Build and test

The shared HTML, CSS and JavaScript interface is packaged in the mobile apps. Money uses integer paise. The Android Java host supplies device storage, file pickers and alert handling. The UI uses Material 3 Expressive styling. A SwiftUI host supplies native iOS navigation with Liquid Glass on iOS 26 and a material fallback on older releases.

### Android

Install Python 3, JDK 17 and Android SDK command-line tools. Set `JAVA_HOME` and `ANDROID_HOME`. With SDK tools on your path, run these commands from the repository root.

```sh
sdkmanager "platforms;android-36" "build-tools;36.0.0" "platform-tools"
python3 android/build.py
```

The script compiles, aligns, signs and verifies `build/Ledger-One-App-0.1.2.apk`. Its local preview key is for testing only. A locally signed APK and a release APK can have different signers. Back up before changing installations.

### Google Play test builds

Set `BUNDLETOOL_JAR` to the verified [bundletool 1.18.3](https://github.com/google/bundletool/releases/tag/1.18.3) JAR and run `python3 android/build.py --play`. This builds a separate Play variant. The self-signed `internal-sharing.aab` output is only for [Internal App Sharing](https://support.google.com/googleplay/android-developer/answer/9844679). Use your own managed upload key with the unsigned bundle before requesting a Play Console track release. The workflow validates packages without uploading or publishing them. See the [privacy notice](PRIVACY.md) and verify current [SMS permission requirements](https://support.google.com/googleplay/android-developer/answer/10208820) before testing or distribution.

### iOS

Use macOS with Xcode 26 and XcodeGen. Deployment starts at iOS 17. The simulator build is unsigned. Physical installation requires your signing team and a suitable bundle identifier.

```sh
cd ios
xcodegen generate
xcodebuild -project LedgerOne.xcodeproj -scheme LedgerOne -destination 'generic/platform=iOS Simulator' -configuration Debug CODE_SIGNING_ALLOWED=NO build
```

### Checks

Run `node --test tests/ledger.test.cjs` with Node.js 22 or newer. GitHub Actions also builds both platforms and exercises the Android app on a disposable emulator. The generated test workbook contains fictional values. See [the workflow](.github/workflows/build.yml).

## License

[Apache License 2.0](LICENSE). Bundled code and icons retain their respective licenses for [fflate](licenses/fflate.txt) and [Lucide](licenses/lucide.txt).
