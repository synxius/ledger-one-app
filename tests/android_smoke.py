"""Install the preview on a disposable CI Android emulator and verify its first screen."""
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

def adb(*args):
    return subprocess.check_output(["adb",*args], text=True,timeout=45)

package="app.ledgerone.mobile"
apk=next(Path("build").glob("*.apk"))
print(adb("install","-r",str(apk)))
print(adb("shell","am","start","-W","-n",package+"/.MainActivity"))
for attempt in range(8):
    time.sleep(3)
    try:
        adb("shell","uiautomator","dump","/sdcard/ledger.xml")
        tree=ET.fromstring(adb("shell","cat","/sdcard/ledger.xml"))
        labels=[n.get("text","")+" "+n.get("content-desc","") for n in tree.iter()]
        if any("Import from Excel" in s for s in labels):
            print("Ledger One opened successfully on the emulator.")
            break
    except (subprocess.SubprocessError,ET.ParseError):
        continue
else:
    print(adb("shell","logcat","-d","-s","AndroidRuntime:E","chromium:E")[-4000:])
    raise AssertionError("Could not find the import screen.")
