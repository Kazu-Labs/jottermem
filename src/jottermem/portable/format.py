"""Shared flat-file memory format: one markdown file per topic, each fact a
timestamped bullet line, plus a JSON index. Used by both the local
`PortableStore` and the Drive-backed relay store (`jottermem.relay.drive_store`)
so the two backends read and write byte-for-byte compatible files.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Iterator, NamedTuple

INDEX_FILENAME = "index.json"
INDEX_VERSION = 1

_SLUG_RE = re.compile(r"[^a-z0-9]+")
_LINE_RE = re.compile(r"^-\s+(?:\[([0-9]{4}-[0-9]{2}-[0-9]{2}[^\]]*)\]\s+)?(.+)$")


def slugify(topic: str) -> str:
    slug = _SLUG_RE.sub("-", topic.strip().lower()).strip("-")
    return slug or "general"


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Fact(NamedTuple):
    line: int
    timestamp: str
    text: str


def iter_facts(content: str) -> Iterator[Fact]:
    """Read timestamped entries and plain Markdown bullets added by hand."""
    for number, line in enumerate(content.splitlines()):
        match = _LINE_RE.match(line.strip())
        if match:
            yield Fact(number, match[1] or "", match[2])


def fact_texts(content: str) -> list[str]:
    return [fact.text for fact in iter_facts(content)]


def single_line(text: str) -> str:
    """A memory occupies exactly one bullet, even for pasted paragraphs."""
    return " ".join(part.strip() for part in text.splitlines() if part.strip())


def append_fact(content: str, text: str, timestamp: str | None = None) -> str:
    if content and not content.endswith("\n"):
        content += "\n"
    return content + f"- [{timestamp or now()}] {text}\n"


def new_file(topic: str) -> str:
    return f"# {topic}\n\n"
