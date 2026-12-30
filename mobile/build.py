"""Package the shared phone UI and the extension's sync implementation offline."""

from base64 import b64encode
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
OUTPUT = ROOT / "build" / "index.html"


def build():
    extension = ROOT.parent / "extension"
    sync = (extension / "sync.mjs").read_text().replace("export ", "")
    script = "\n".join(
        [
            '"use strict";',
            sync,
            (WEB / "bridge.js").read_text(),
            (WEB / "app.js").read_text(),
        ]
    )
    digest = b64encode(sha256(script.encode()).digest()).decode()
    html = (
        (WEB / "index.html")
        .read_text()
        .replace("<!--MARK-->", (extension / "mark.svg").read_text())
        .replace("/*STYLE*/", (WEB / "style.css").read_text())
        .replace("SCRIPT_HASH", "sha256-" + digest)
        .replace("/*CODE*/", script)
    )
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(html, encoding="utf-8")
    return OUTPUT


if __name__ == "__main__":
    print(build())
