"""Build the unpacked extension ZIP and embed it in the offline demo."""

import argparse
import re
from base64 import b64encode
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]


def extension_files():
    for path in sorted((root / "extension").iterdir()):
        if path.suffix in (".js", ".mjs", ".css", ".json", ".svg", ".png", ".html"):
            yield path


def build_extension(output, chrome_id="", edge_id=""):
    for identifier in (chrome_id, edge_id):
        if identifier and not re.fullmatch("[a-p]{32}", identifier):
            raise ValueError("Expected a 32-letter browser store extension ID.")
    output.mkdir(parents=True, exist_ok=True)
    archive = output / "Jottermem-extension.zip"
    with ZipFile(archive, "w") as package:
        for path in extension_files():
            entry = ZipInfo(path.name)
            entry.external_attr = 0o100644 << 16
            package.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)

    # Keep the source checkout useful on its own. The distribution includes the
    # matching extension, so a visitor never has to navigate the source tree.
    html = (root / "docs/index.html").read_text(encoding="utf-8")
    start = html.index('<a class="primary setup"')
    end = html.index("</a>", start) + len("</a>")
    payload = b64encode(archive.read_bytes()).decode("ascii")
    html = (
        html[:start]
        + f'<a class="primary setup" download="{archive.name}" '
        + f'href="data:application/zip;base64,{payload}">Download extension ZIP</a>'
        + html[end:]
    )
    start = html.index('<span id="folder-name">')
    end = html.index("</span>", start)
    html = (
        html[:start]
        + '<span id="folder-name">the extracted folder containing <strong>manifest.json</strong>'
        + html[end:]
    )
    # Only direct visitors to approved listings configured by the maintainer.
    html = html.replace(
        'data-chrome="" data-edge=""',
        f'data-chrome="{chrome_id}" data-edge="{edge_id}"',
    )
    (output / "Jottermem-demo.html").write_text(html, encoding="utf-8")
    return archive


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?", default=root / "dist")
    parser.add_argument(
        "--chrome-id", default="", help="Published Chrome Web Store item ID"
    )
    parser.add_argument(
        "--edge-id", default="", help="Published Microsoft Edge Add-ons item ID"
    )
    args = parser.parse_args()
    build_extension(args.output, args.chrome_id, args.edge_id)
