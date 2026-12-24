"""Run only on a disposable CI emulator. All test values are fictional."""
import os
import re
import shutil
import subprocess
import sys
import tempfile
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


def scroll_to_tools():
    # On small displays the Tools rows can start below the fixed bottom navigation.
    find("Your money")
    width, height = map(int, re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1])
    adb("shell", "input", "swipe", str(width//2), str(height*3//4),
        str(width//2), str(height//3), "550")


def sms_delivery():
    """Exercise the normal permission prompts on an emulator, never a personal phone."""
    if adb("shell", "getprop", "ro.kernel.qemu").strip() != "1":
        return
    launch()
    find("More", tap=True)
    scroll_to_tools()
    find("Transaction detection", tap=True)
    find("New bank SMS", tap=True)
    find("Continue", tap=True)
    for _ in range(3):
        choice = find("Allow", "Ready", "Needs access")
        if choice != "Allow":
            break
        find("Allow", tap=True)
    if choice == "Needs access":
        print("SMS access unavailable on this image. No live delivery test.")
        return
    assert choice == "Ready"
    adb("shell", "input", "keyevent", "KEYCODE_HOME")
    time.sleep(1)
    adb("emu", "sms", "send", "5550200",
        "Rs. 245.00 debited from Kotak Bank A/c XX1234 to Blue Fig Cafe via UPI. Ref 100000000001")
    adb("emu", "sms", "send", "5550201",
        "ICICI Bank Acct XX5678 debited for INR 860.00 at Sample Market on 05 Jan. UPI Ref No 100000000002")
    time.sleep(4)
    launch()
    find("Review inbox", tap=True)
    find("Blue Fig Cafe")
    find("Sample Market")
    print("Kotak and ICICI synthetic SMS arrived in the review inbox through Android.")


def reminders():
    if adb("shell", "getprop", "ro.kernel.qemu").strip() != "1":
        return
    adb("shell", "am", "force-stop", PACKAGE)
    launch()
    find("More", tap=True)
    scroll_to_tools()
    find("Reminders", tap=True)
    find("Update transactions", tap=True)
    find("Save reminder", tap=True)
    if find("Allow", "Reminders") == "Allow":
        find("Allow", tap=True)
    find("Reminders")
    assert PACKAGE + ".DUE.activity" in adb("shell", "dumpsys", "alarm")
    find("Reminders", tap=True)
    find("Send test reminder", tap=True)
    time.sleep(2)
    assert "local_reminders" in adb("shell", "dumpsys", "notification", "--noredact").split("Ranking Config")[0]
    print("Local reminder scheduled and test notification posted.")
    adb("shell", "am", "force-stop", PACKAGE)


def update_alerts():
    if adb("shell", "getprop", "ro.kernel.qemu").strip() != "1":
        return
    launch()
    find("More", tap=True)
    find("Your money")
    width, height = map(int, re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1])
    for _ in range(3):
        adb("shell", "input", "swipe", str(width//2), str(height*3//4),
            str(width//2), str(height//5), "400")
    find("User guide")
    find("Update alerts", tap=True)
    find("Notify me about updates", tap=True)
    find("Save settings", tap=True)
    time.sleep(2)
    assert any(PACKAGE in line and "ReleaseJob" in line for line in
               adb("shell", "dumpsys", "jobscheduler").splitlines())
    print("Opting in scheduled the GitHub release job.")
    adb("shell", "am", "force-stop", PACKAGE)


def verify_release_notice():
    """Exercise the Android notification with a future version, without publishing a test release."""
    if os.environ.get("GITHUB_ACTIONS") != "true" or adb("shell", "getprop", "ro.kernel.qemu").strip() != "1":
        return
    # Build only inside a temporary workspace. Use the disposable CI key to retain the opt-in above.
    key = Path("build/preview.p12").resolve()
    assert key.is_file()
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        for folder in ("android", "web"):
            shutil.copytree(folder, root / folder)
        job = root / "android/src/ReleaseJob.java"
        source = job.read_text()
        fetch = "Updates.fetch(params.getNetwork())"
        assert source.count(fetch) == 1
        job.write_text(source.replace(fetch, 'new JSONArray().put("v999.1.0").put("v0.1.0")'))
        subprocess.run([sys.executable, "android/build.py"], cwd=root, check=True,
                       env=dict(os.environ, LEDGER_TEST_KEY=str(key)))
        adb("install", "-r", str(root / "build/Ledger-One-App-0.1.4.apk"))
        launch()
        find("Home")
        adb("shell", "cmd", "jobscheduler", "run", "-f", PACKAGE, "405")
        for _ in range(15):
            time.sleep(1)
            active = adb("shell", "dumpsys", "notification", "--noredact").split("Ranking Config")[0]
            if "Ledger One update available" in active and "v999.1.0" in active:
                print("Android posted the update notification for the newest simulated version.")
                return
        raise AssertionError("Expected the opted-in update job to post an Android notification")


def main():
    sample = Path("build") / SAMPLE
    subprocess.run(["node", "tests/workbook.cjs", str(sample)], check=True)
    dest = "/sdcard/Download/" + SAMPLE
    print(adb("install", "-r", "build/Ledger-One-App-0.1.4.apk"))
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
    reminders()
    update_alerts()
    sms_delivery()
    verify_release_notice()


if __name__ == "__main__":
    main()
