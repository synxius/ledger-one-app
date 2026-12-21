"""Compile and sign an offline preview with stock Android SDK tools."""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
java = Path(os.environ["JAVA_HOME"])
sdk = Path(os.environ.get("ANDROID_HOME", "."))
tools = Path(os.environ.get("LEDGER_BUILD_TOOLS", sdk / "build-tools/36.0.0"))
platform = Path(os.environ.get("LEDGER_PLATFORM", sdk / "platforms/android-36/android.jar"))
out = root / "build"
out.mkdir(exist_ok=True)
keyfile = Path(os.environ.get("LEDGER_TEST_KEY", out / "preview.p12")).resolve()
exe = ".exe" if os.name == "nt" else ""
java_bin = java / "bin" / ("java" + exe)
def run(*args):
    subprocess.run([str(x) for x in args], check=True)

if not keyfile.exists():
    run(java / "bin" / ("keytool" + exe), "-genkeypair", "-keystore", keyfile,
        "-alias", "preview", "-storepass", "android", "-keypass", "android",
        "-keyalg", "RSA", "-keysize", "3072", "-validity", "3650", "-dname", "CN=Ledger One Test Build")
with tempfile.TemporaryDirectory(dir=out) as folder:
    tmp = Path(folder)
    classes = tmp / "classes"
    classes.mkdir()
    run(tools / ("aapt2" + exe), "compile", "--dir", root / "android/res", "-o", tmp / "res.zip")
    run(tools / ("aapt2" + exe), "link", "-I", platform, "--manifest", root / "android/AndroidManifest.xml",
        "-A", root / "web", "-o", tmp / "app.apk", tmp / "res.zip")
    run(java / "bin" / ("javac" + exe), "-encoding", "UTF-8", "--release", "11",
        "-classpath", platform, "-d", classes, *sorted((root / "android/src").glob("*.java")))
    run(java_bin, "-cp", tools / "lib/d8.jar", "com.android.tools.r8.D8",
        "--min-api", "30", "--lib", platform, "--output", tmp, *sorted(classes.rglob("*.class")))
    with ZipFile(tmp / "app.apk","a",ZIP_DEFLATED) as apk:
        apk.write(tmp / "classes.dex", "classes.dex")
    run(tools / ("zipalign"+exe), "-P", "16", "-f", "4", tmp / "app.apk", tmp / "aligned.apk")
    target = out / "Ledger-One-App-0.1.1.apk"
    run(java_bin, "-jar", tools / "lib/apksigner.jar", "sign", "--ks", keyfile,
        "--ks-pass", "pass:android", "--out", target, tmp / "aligned.apk")
    run(java_bin, "-jar", tools / "lib/apksigner.jar", "verify", "--verbose", target)
    print("APK:", target, target.stat().st_size)
