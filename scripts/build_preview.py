"""Package the preview editor and unpacked extension together from a local wheel."""

import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("wheel_file", type=Path)
parser.add_argument("archive", type=Path)
args = parser.parse_args()
wheel_file, archive = args.wheel_file, args.archive
if (
    not wheel_file.name.startswith("jottermem-")
    or wheel_file.suffix != ".whl"
    or archive.suffix != ".zip"
):
    parser.error("Supply a Jottermem wheel and a .zip output path.")
with ZipFile(archive, "w", compression=ZIP_DEFLATED) as z:

    def add(name, text, executable=False):
        item = ZipInfo("Jottermem/" + name)
        item.external_attr = (0o100755 if executable else 0o100644) << 16
        item.compress_type = ZIP_DEFLATED
        z.writestr(item, text)

    add("Start here.html", (root / "docs/preview.html").read_bytes())
    add("LICENSE", (root / "LICENSE").read_bytes())
    add(
        "start.py",
        '''"""Start the bundled Jottermem editor using the Python standard library."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / "editor"))
from jottermem.portable.app import main

if __name__ == "__main__":
    main()
''',
    )
    add(
        "Mac.command",
        '#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec python3 start.py --port 0\n',
        True,
    )
    add(
        "Windows.cmd",
        """@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python start.py --port 0
) else (
  py -3 start.py --port 0
)
if errorlevel 1 pause
""".replace("\n", "\r\n"),
        True,
    )
    with ZipFile(wheel_file) as wheel:
        for f in wheel.namelist():
            if f.startswith("jottermem/"):
                add("editor/" + f, wheel.read(f))
    for path in sorted((root / "extension").iterdir()):
        if path.suffix in (".js", ".mjs", ".css", ".json", ".svg", ".html"):
            add(path.relative_to(root).as_posix(), path.read_bytes())
