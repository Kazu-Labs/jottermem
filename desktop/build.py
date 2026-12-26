"""Build, check and archive the launcher on its target OS."""

from pathlib import Path
import os
import platform
import shutil
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
target = Path("dist").resolve()
name = "Jottermem"
system = platform.system()
arch = platform.machine().lower().replace("amd64", "x86_64").replace("aarch64", "arm64")
subprocess.run(
    [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--windowed",
        "--name",
        name,
        "--collect-data",
        "jottermem.portable",
        "--osx-bundle-identifier",
        "org.kazulabs.jottermem",
        str(root / "desktop" / "launcher.py"),
    ],
    check=True,
)
bundle = target / ("Jottermem.app" if system == "Darwin" else name)
binary = bundle / {
    "Windows": "Jottermem.exe",
    "Darwin": "Contents/MacOS/Jottermem",
}.get(system, name)
with tempfile.TemporaryDirectory() as demo:
    subprocess.run(
        [str(binary), "--smoke-test"],
        check=True,
        cwd=demo,
        timeout=60,
        env={**os.environ, "JOTTERMEM_PORTABLE_PATH": demo},
    )
    if not (Path(demo) / "smoke-ok").exists():
        raise RuntimeError("Packaged editor did not start")

archive = target / f"{name}-{system.lower()}-{arch}"
if system == "Darwin":
    subprocess.run(
        ["ditto", "-c", "-k", "--keepParent", str(bundle), str(archive) + ".zip"],
        check=True,
    )
else:
    shutil.make_archive(
        str(archive), "zip" if system == "Windows" else "gztar", target, bundle.name
    )
