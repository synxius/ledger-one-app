"""Run only on a disposable CI emulator. All test values are fictional."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = "app.ledgerone.mobile"
SAMPLE = "Sample.xlsx"


def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, timeout=45)


def launch():
    print(adb("shell", "am", "start", "-W", "-n", PACKAGE + "/.MainActivity"))


def find(*targets, tap=False, attempts=5):
    labels = []
    for _ in range(attempts):
        time.sleep(1.2)
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/ledger.xml")
            tree = ET.fromstring(adb("shell", "cat", "/sdcard/ledger.xml"))
        except (subprocess.SubprocessError, ET.ParseError):
            continue
        labels = [(n.get("text", "") + " " + n.get("content-desc", "")).strip() for n in tree.iter()]
        for target in targets:
            matches = sorted(zip(tree.iter(), labels), key=lambda pair: len(pair[1]))
            for n, label in matches:
                if target.lower() not in label.lower():
                    continue
                x, y, right, bottom = map(int, re.findall(r"-?\d+", n.get("bounds")))
                if right <= x or bottom <= y:
                    continue
                if tap:
                    adb("shell", "input", "tap", str((x + right) // 2), str((y + bottom) // 2))
                print("Found", target)
                return target
    print("Last screen", [s for s in labels if s])
    print(adb("shell", "logcat", "-d", "-s", "AndroidRuntime:E", "chromium:E")[-2400:])
    raise AssertionError(f"Could not find {targets}")


def back():
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    time.sleep(0.45)


def ledger_foreground():
    state = adb("shell", "dumpsys", "activity", "activities")
    return any(PACKAGE in line and "resumedactivity" in line.lower() for line in state.splitlines())


def navigation():
    find("Activity", tap=True)
    find("Invest", tap=True)
    find("More", tap=True)
    find("Your money")
    find("Add transaction", tap=True)
    find("Type, Expense", "Expense", tap=True)
    find("Transaction type")
    back()
    find("Merchant or description")
    back()
    find("Your money")
    back()
    find("Investments")
    back()
    find("Clear filters")
    back()
    find("9,800")
    assert ledger_foreground()
    back()
    assert ledger_foreground(), "First Back closed the app"
    back()
    time.sleep(1)
    assert not ledger_foreground(), "Confirmed Back left the app open"
    print("Back dismissed the picker, then the form, restored each tab and required a second press to exit.")


def main():
    sample = Path("build") / SAMPLE
    subprocess.run(["node", "tests/workbook.cjs", str(sample)], check=True)
    dest = "/sdcard/Download/" + SAMPLE
    print(adb("install", "-r", "build/Ledger-One-App-0.1.1.apk"))
    # sys.boot_completed can be set before shared storage has finished mounting.
    for attempt in range(15):
        try:
            adb("shell", "test", "-d", "/sdcard/Download")
            adb("push", str(sample), dest)
            break
        except subprocess.CalledProcessError:
            if attempt == 14:
                raise
            time.sleep(2)
    adb("shell", "am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
        "-d", "file://" + dest)
    launch()
    find("Import from Excel", tap=True, attempts=8)
    chosen = find(SAMPLE, "Show roots", "Show navigation drawer", "Downloads", tap=True)
    if chosen != SAMPLE:
        if chosen != "Downloads":
            find("Downloads", tap=True)
        find(SAMPLE, tap=True)
    find("Use this ledger", tap=True)
    find("9,850")
    adb("shell", "am", "force-stop", PACKAGE)
    launch()
    find("9,850")
    print("Excel file picker, calculation, save and relaunch verified.")
    # Android text sharing follows the same on-device queue as new payment alerts.
    adb("shell", "am", "start", "-W", "-a", "android.intent.action.SEND",
        "-t", "text/plain", "--es", "android.intent.extra.TEXT",
        "'INR 50 paid at Test Bakery via UPI from A/c XX1234'",
        "-n", PACKAGE + "/.MainActivity")
    find("Test Bakery", tap=True)
    find("Log payment", tap=True)
    adb("shell", "am", "force-stop", PACKAGE)
    launch()
    find("9,800")
    print("Reviewed payment was recorded once and persisted.")
    navigation()


if __name__ == "__main__":
    main()
