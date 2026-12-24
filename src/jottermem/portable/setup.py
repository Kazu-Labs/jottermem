"""Interactive setup wizard for a jottermem memory folder.

Run with `jottermem-setup` after installing (`python -m pip install "jottermem[mcp]"`
gets you the MCP server this wizard wires up). Walks through choosing a
backend (a local folder, or a folder inside your own Google Drive),
creates the folder, and writes ready-to-use connection config for Claude
Desktop, Claude Code and other clients that support local MCP servers.
For any chat, use Copy context in the editor to share selected details.
"""

from __future__ import annotations

import argparse
import json
import shlex
import shutil
from importlib.util import find_spec
from pathlib import Path

from .store import PortableStore


def _prompt(question: str, default: str | None = None) -> str:
    suffix = f" [{default}]" if default else ""
    answer = input(f"{question}{suffix}: ").strip()
    return answer or (default or "")


def _find_drive_folders() -> list[Path]:
    """Google Drive for Desktop's mount points on this machine, if any.

    `Path.home()` itself is cross-platform, so the two flat candidates
    below (legacy "Backup and Sync" naming, and modern "Mirror files"
    naming) get checked on Windows and Linux too, not just macOS — only
    the `~/Library/CloudStorage/...` layout is actually Mac-specific.
    """
    candidates = []
    cloud_storage = Path.home() / "Library" / "CloudStorage"
    if cloud_storage.is_dir():
        for entry in sorted(cloud_storage.iterdir()):
            if entry.name.startswith("GoogleDrive-"):
                my_drive = entry / "My Drive"
                candidates.append(my_drive if my_drive.is_dir() else entry)
    for name in ("Google Drive", "My Drive"):
        flat = Path.home() / name
        if flat.is_dir() and flat not in candidates:
            candidates.append(flat)
    return candidates


def _resolve_command(name: str) -> str:
    return shutil.which(name) or name


def _looks_drive_synced(path: Path) -> bool:
    """Best-effort check that `path` actually lives inside a Drive-synced
    location, so choosing the Drive backend doesn't silently produce a
    plain local folder that never syncs anywhere — an easy-to-miss failure
    mode for the "your memory follows you across devices" promise, since
    nothing else would catch a mistyped or non-synced path."""
    resolved = path.resolve()
    for folder in _find_drive_folders():
        try:
            resolved.relative_to(folder.resolve())
            return True
        except ValueError:
            continue
    markers = ("CloudStorage", "GoogleDrive-", "Google Drive")
    return any(marker in part for part in resolved.parts for marker in markers)


def _mcp_config_snippet(store_path: Path) -> dict:
    return {
        "mcpServers": {
            "jottermem": {
                "command": _resolve_command("jottermem-portable-mcp"),
                "env": {"JOTTERMEM_PORTABLE_PATH": str(store_path.resolve())},
            }
        }
    }


def _connect_markdown(store_path: Path, backend: str) -> str:
    command = _resolve_command("jottermem-portable-mcp")
    lines = [
        "# Connect your AI assistants to this memory folder",
        "",
        f"Memory folder: `{store_path}`",
        f"Backend: {'Google Drive (synced folder)' if backend == 'drive' else 'local folder'}",
        "",
        "Each topic is a plain Markdown file. Open, read or hand-edit",
        "any of them at any time. `index.json` just lists what topics exist so",
        "an assistant doesn't have to read every file to see what's there.",
        "",
        "## Claude Desktop",
        "",
        "1. Open Claude Desktop -> Settings -> Developer -> Edit Config. Back up the file.",
        "2. Copy the `jottermem` entry from `connect/claude_desktop_config.json` into",
        "   that file, under `mcpServers` (alongside any servers you already have).",
        "3. Restart Claude Desktop.",
        "",
        "## Claude Code",
        "",
        "Copy `connect/mcp.json` to `.mcp.json` in a project (or merge it into",
        "an existing one). Keep personal paths out of Git. In a POSIX shell you can also run:",
        "",
        "```",
        f"claude mcp add --env JOTTERMEM_PORTABLE_PATH={shlex.quote(str(store_path))} jottermem -- {shlex.quote(command)}",
        "```",
        "",
        "## ChatGPT",
        "",
        "In the editor, choose Copy context. Review the preview and paste it into a chat.",
        "",
    ]
    if backend == "drive":
        lines += [
            "A synced folder alone does not connect a remote client. The experimental",
            "jottermem-relay requires HTTPS hosting, Google OAuth and a client that",
            "accepts a manually supplied bearer token. Check compatibility first.",
            "[Drive relay guide](https://github.com/Kazu-Labs/jottermem/blob/main/src/jottermem/relay/README.md)",
        ]
    else:
        lines += [
            "Automatic access from a remote-only client: Not supported yet for a local folder.",
            "Keep the editor local. Its browser address is not an MCP endpoint.",
        ]
    lines += [
        "",
        "## Any other MCP-aware assistant",
        "",
        "Point it at the same command and env var as the Claude Code snippet",
        "above — any MCP client that supports local (stdio) servers can read",
        "and write this same folder. Only connect clients you trust.",
        "",
        "## Check the connection",
        "",
        "Ask the assistant to save “Show a short example first.” under Learning,",
        "then search for “example”. Refresh the editor and check the Learning topic.",
        "If the topic is missing, compare the Local folder path with JOTTERMEM_PORTABLE_PATH.",
        "The SQLite server (jottermem-mcp) uses a separate database.",
        "",
    ]
    return "\n".join(lines)


def _write_connect_files(store: PortableStore, backend: str) -> Path:
    connect_dir = store.root / "connect"
    connect_dir.mkdir(exist_ok=True)
    snippet = _mcp_config_snippet(store.root)

    (connect_dir / "mcp.json").write_text(json.dumps(snippet, indent=2) + "\n")
    (connect_dir / "claude_desktop_config.json").write_text(json.dumps(snippet, indent=2) + "\n")
    (connect_dir / "CONNECT.md").write_text(_connect_markdown(store.root, backend), encoding="utf-8")
    return connect_dir


def _choose_backend() -> str:
    drive_folders = _find_drive_folders()
    print("Where should your memory folder live?")
    print("  1) A local folder on this computer")
    if drive_folders:
        print(f"  2) A folder inside your Google Drive (found {len(drive_folders)} on this Mac)")
    else:
        print("  2) A folder inside your Google Drive (you'll enter the path)")
    choice = _prompt("Choose 1 or 2", default="1")
    return "drive" if choice.strip() == "2" else "local"


def _choose_path(backend: str) -> Path:
    if backend == "drive":
        drive_folders = _find_drive_folders()
        if drive_folders:
            print("\nFound Google Drive folder(s):")
            for i, folder in enumerate(drive_folders, 1):
                print(f"  {i}) {folder}")
            print(f"  {len(drive_folders) + 1}) Enter a different path")
            idx = _prompt("Choose one", default="1")
            try:
                choice_num = int(idx)
                if choice_num == len(drive_folders) + 1:
                    raise ValueError
                selected = drive_folders[choice_num - 1]
            except (ValueError, IndexError):
                selected = Path(_prompt("Path to your Google Drive folder")).expanduser()
        else:
            selected = Path(
                _prompt(
                    "Path to your Google Drive folder (e.g. "
                    "~/Library/CloudStorage/GoogleDrive-you@gmail.com/My Drive)"
                )
            ).expanduser()
        default_path = selected / "jottermem"
    else:
        default_path = Path.home() / "jottermem"

    return Path(_prompt("Folder to store your memory in", default=str(default_path))).expanduser()


def run_wizard(*, backend: str | None = None, path: str | None = None) -> Path:
    print("jottermem setup")
    print("================\n")
    print("This sets up a folder that assistants with local MCP support can")
    print("read from and write to. Your client may share retrieved details")
    print("with its AI provider. Only connect clients you trust.\n")

    if backend is None:
        backend = _choose_backend()

    store_path = Path(path).expanduser() if path else _choose_path(backend)

    if backend == "drive" and not _looks_drive_synced(store_path):
        print(
            f"\nWarning: {store_path} doesn't look like it's inside a Google Drive-synced\n"
            "folder — double check the path, or this memory won't actually follow you\n"
            "to other devices the way the Drive backend is supposed to. Proceeding anyway.\n"
        )

    store = PortableStore(store_path.resolve())
    print(f"\nMemory folder ready at: {store.root}")

    connect_dir = _write_connect_files(store, backend)
    print(f"Connection instructions written to: {connect_dir / 'CONNECT.md'}\n")
    print(_connect_markdown(store.root, backend))
    print(f"Open this folder in your browser: jottermem-app --path {shlex.quote(str(store.root))}\n")

    if shutil.which("jottermem-portable-mcp") is None:
        print(
            "Note: `jottermem-portable-mcp` isn't on your PATH yet, so the config just\n"
            "written won't work until you install it — run `pip install \"jottermem[mcp]\"`\n"
            "(Python 3.11+ recommended), then restart whichever assistant you connected.\n"
        )
    elif find_spec("mcp") is None:
        print('Install the MCP tools with pip install "jottermem[mcp]" before connecting a client.')
    return store.root


def main() -> None:
    parser = argparse.ArgumentParser(description="Set up a jottermem memory folder.")
    parser.add_argument("--backend", choices=["local", "drive"], default=None)
    parser.add_argument("--path", default=None)
    args = parser.parse_args()
    run_wizard(backend=args.backend, path=args.path)


if __name__ == "__main__":
    main()
