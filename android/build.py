"""Compile and sign an offline preview with stock Android SDK tools."""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser()
distribution = parser.add_mutually_exclusive_group()
distribution.add_argument("--play", action="store_true", help="Build an Android App Bundle for Play testing")
distribution.add_argument("--fdroid", action="store_true", help="Build an unsigned offline APK for F-Droid")
options = parser.parse_args()
java = Path(os.environ["JAVA_HOME"])
sdk = Path(os.environ.get("ANDROID_HOME", "."))
tools = Path(os.environ.get("LEDGER_BUILD_TOOLS", sdk / "build-tools/36.0.0"))
platform = Path(os.environ.get("LEDGER_PLATFORM", sdk / "platforms/android-36/android.jar"))
out = root / "build"
out.mkdir(exist_ok=True)
keyfile = Path(os.environ.get("LEDGER_TEST_KEY", out / "preview.p12")).resolve()
exe = ".exe" if os.name == "nt" else ""
java_bin = java / "bin" / ("java" + exe)
def run(*args, cwd=None):
    subprocess.run([str(x) for x in args], check=True, cwd=cwd)

def play_bundle(tmp, linked):
    """Build a base module in protobuf format. The preview signature is for Internal App Sharing only."""
    bundletool = Path(os.environ["BUNDLETOOL_JAR"])
    module = tmp / "base.zip"
    with ZipFile(linked) as packaged, ZipFile(module, "w", ZIP_DEFLATED) as base:
        for name in packaged.namelist():
            target = "manifest/AndroidManifest.xml" if name == "AndroidManifest.xml" else name
            base.writestr(target, packaged.read(name))
        base.write(tmp / "classes.dex", "dex/classes.dex")
    unsigned = out / "Ledger-One-App-0.1.4-unsigned.aab"
    if unsigned.exists():
        unsigned.unlink()
    run(java_bin, "-jar", bundletool, "build-bundle", "--modules=" + str(module), "--output=" + str(unsigned))
    signed = out / "Ledger-One-App-0.1.4-internal-sharing.aab"
    signer = java / "bin" / ("jarsigner" + exe)
    run(signer, "-keystore", keyfile, "-storepass", "android", "-signedjar", signed, unsigned, "preview")
    run(signer, "-verify", signed)
    run(java_bin, "-jar", bundletool, "validate", "--bundle=" + str(signed))
    print("Private internal sharing bundle:", signed)

if not options.fdroid and not keyfile.exists():
    run(java / "bin" / ("keytool" + exe), "-genkeypair", "-keystore", keyfile,
        "-alias", "preview", "-storepass", "android", "-keypass", "android",
        "-keyalg", "RSA", "-keysize", "3072", "-validity", "3650", "-dname", "CN=Ledger One Test Build")
with tempfile.TemporaryDirectory(dir=out) as folder:
    tmp = Path(folder)
    classes = tmp / "classes"
    classes.mkdir()
    manifest = root / "android/AndroidManifest.xml"
    sources = sorted((root / "android/src").glob("*.java"))
    if options.play or options.fdroid:
        # Rely on the store client for updates in both of these distributions.
        ns = "http://schemas.android.com/apk/res/android"
        ET.register_namespace("android", ns)
        xml = ET.parse(manifest)
        for node in xml.findall("uses-permission"):
            if node.get("{" + ns + "}name") in ("android.permission.INTERNET","android.permission.ACCESS_NETWORK_STATE"):
                xml.getroot().remove(node)
        app = xml.getroot().find("application")
        for node in app.findall("service"):
            if node.get("{" + ns + "}name") == ".ReleaseJob":
                app.remove(node)
        manifest = tmp / "AndroidManifest.xml"
        xml.write(manifest, encoding="utf-8", xml_declaration=True)
        channel = "play" if options.play else "fdroid"
        sources = [s for s in sources if s.name not in ("Updates.java", "ReleaseJob.java")] + [root / "android" / channel / "Updates.java"]
    # Resource source paths are embedded in the bundle. Never include the local user's home path.
    run((tools / ("aapt2" + exe)).resolve(), "compile", "--dir", "android/res", "-o", tmp / "res.zip", cwd=root)
    run(tools / ("aapt2" + exe), "link", *(["--proto-format"] if options.play else []),
        "-I", platform, "--manifest", manifest,
        "-A", root / "web", "-o", tmp / "app.apk", tmp / "res.zip")
    run(java / "bin" / ("javac" + exe), "-encoding", "UTF-8", "--release", "11",
        "-classpath", platform, "-d", classes, *sources)
    run(java_bin, "-cp", tools / "lib/d8.jar", "com.android.tools.r8.D8",
        "--min-api", "30", "--lib", platform, "--output", tmp, *sorted(classes.rglob("*.class")))
    if options.play:
        play_bundle(tmp, tmp / "app.apk")
        sys.exit(0)
    with ZipFile(tmp / "app.apk","a",ZIP_DEFLATED) as apk:
        apk.write(tmp / "classes.dex", "classes.dex")
    run(tools / ("zipalign"+exe), "-P", "16", "-f", "4", tmp / "app.apk", tmp / "aligned.apk")
    if options.fdroid:
        target = out / "ledger-one-fdroid-unsigned.apk"
        shutil.copyfile(tmp / "aligned.apk", target)
        print("Unsigned F-Droid APK:", target)
        sys.exit(0)
    target = out / "Ledger-One-App-0.1.4.apk"
    run(java_bin, "-jar", tools / "lib/apksigner.jar", "sign", "--ks", keyfile,
        "--ks-pass", "pass:android", "--out", target, tmp / "aligned.apk")
    run(java_bin, "-jar", tools / "lib/apksigner.jar", "verify", "--verbose", target)
    print("APK:", target, target.stat().st_size)
