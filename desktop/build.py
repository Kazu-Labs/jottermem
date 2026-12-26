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
target_options = []
if system == "Darwin":
    arch = "universal2"
    target_options = ["--target-architecture", arch]

subprocess.run(
    [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--windowed",
        *target_options,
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
os_name = "macos" if system == "Darwin" else system.lower()
archive = target / f"{name}-{os_name}-{arch}"
if system == "Darwin":
    subprocess.run(
        ["ditto", "-c", "-k", "--keepParent", str(bundle), str(archive) + ".zip"],
        check=True,
    )
else:
    filename = shutil.make_archive(
        str(archive), "zip" if system == "Windows" else "gztar", target, bundle.name
    )


# Start the extracted download, including the native controller and bundled Tk.
with tempfile.TemporaryDirectory() as demo:
    if system == "Darwin":
        subprocess.run(["ditto", "-x", "-k", str(archive) + ".zip", demo], check=True)
    else:
        shutil.unpack_archive(filename, demo)
    binary = (
        Path(demo)
        / bundle.name
        / {
            "Windows": "Jottermem.exe",
            "Darwin": "Contents/MacOS/Jottermem",
        }.get(system, name)
    )
    if system == "Darwin":
        # Check both executable slices and bundled libraries, including Tk.
        for path in binary.parents[1].rglob("*"):
            if path.is_symlink() or not path.is_file():
                continue
            with path.open("rb") as stream:
                magic = stream.read(4)
            if (
                path == binary
                or path.suffix in {".so", ".dylib"}
                or magic
                in {b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe", b"\xca\xfe\xba\xbf"}
            ):
                subprocess.run(
                    ["lipo", str(path), "-verify_arch", "arm64", "x86_64"], check=True
                )
    subprocess.run(
        [str(binary), "--smoke-test"],
        check=True,
        cwd=demo,
        timeout=60,
        env={**os.environ, "JOTTERMEM_PORTABLE_PATH": demo},
    )
    if not (Path(demo) / "smoke-ok").exists():
        raise RuntimeError("Packaged editor did not start")
