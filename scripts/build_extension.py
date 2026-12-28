"""Build the unpacked extension ZIP and embed it in the offline demo."""

import argparse
import json
import re
from base64 import b64encode
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]


def extension_files():
    for path in sorted((root / "extension").iterdir()):
        if path.suffix in (".js", ".mjs", ".css", ".json", ".svg", ".png", ".html"):
            yield path


def firefox_file(path):
    """Use a Firefox event page, sidebar and Promise-based WebExtension APIs."""
    if path.name == "sidebar.mjs":
        return b"export function openReview() { return browser.sidebarAction.open(); }\n"
    if path.name == "manifest.json":
        manifest = json.loads(path.read_text(encoding="utf-8"))
        del (
            manifest["minimum_chrome_version"],
            manifest["side_panel"],
            manifest["version_name"],
        )
        manifest["permissions"].remove("sidePanel")
        manifest["background"] = {"scripts": ["worker.mjs"], "type": "module"}
        manifest["sidebar_action"] = {
            "default_title": "Jottermem",
            "default_panel": "panel.html",
            "open_at_install": False,
        }
        manifest["browser_specific_settings"] = {
            "gecko": {"id": "jottermem@kazulabs.com", "strict_min_version": "140.0"}
        }
        return (json.dumps(manifest, indent=2) + "\n").encode()
    if path.suffix in (".js", ".mjs") and not path.name.startswith("vendor-"):
        return re.sub(rb"\bchrome\.", b"browser.", path.read_bytes())
    return path.read_bytes()


def package_files(output, *, firefox=False):
    output.mkdir(parents=True, exist_ok=True)
    archive = output / (
        "Jottermem-firefox.zip" if firefox else "Jottermem-extension.zip"
    )
    with ZipFile(archive, "w") as package:
        for path in extension_files():
            entry = ZipInfo(path.name)
            entry.external_attr = 0o100644 << 16
            data = firefox_file(path) if firefox else path.read_bytes()
            package.writestr(entry, data, compress_type=ZIP_DEFLATED)
    return archive


def build_extension(output, chrome_id="", edge_id=""):
    for identifier in (chrome_id, edge_id):
        if identifier and not re.fullmatch("[a-p]{32}", identifier):
            raise ValueError("Expected a 32-letter browser store extension ID.")
    archive = package_files(output)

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
    parser.add_argument(
        "--firefox",
        action="store_true",
        help="Also build an unsigned Firefox developer preview",
    )
    args = parser.parse_args()
    if args.firefox:
        package_files(args.output, firefox=True)
    build_extension(args.output, args.chrome_id, args.edge_id)
