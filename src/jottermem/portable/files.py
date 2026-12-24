"""Local file operations shared by the browser editor and MCP process."""

from __future__ import annotations

import sys
from contextlib import contextmanager
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Iterator


@contextmanager
def folder_lock(root: Path) -> Iterator[None]:
    # Keep one stable inode across atomic replacements of the actual files.
    with (root / ".jottermem.lock").open("a+b") as lock:
        if sys.platform == "win32":
            import msvcrt

            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(lock, fcntl.LOCK_EX)
        yield  # closing the handle releases the lock, including on errors


def replace_text(path: Path, content: str) -> None:
    """Readers should only ever see complete UTF-8 files."""
    temp = NamedTemporaryFile(dir=path.parent, delete=False)
    staged = Path(temp.name)
    try:
        with temp:
            temp.write(content.encode("utf-8"))
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)
