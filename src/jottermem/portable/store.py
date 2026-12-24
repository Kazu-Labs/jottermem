from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

from .files import folder_lock, replace_text
from .format import (
    INDEX_FILENAME,
    INDEX_VERSION,
    append_fact,
    fact_texts,
    new_file,
    now,
    single_line,
    slugify,
)


@dataclass
class TopicInfo:
    topic: str
    slug: str
    file: str
    updated: str
    count: int


@dataclass
class SearchHit:
    topic: str
    line: str


class StaleTopic(ValueError):
    """An editor submitted a change based on an older file."""


def revision(content: str) -> str:
    return sha256(content.encode("utf-8")).hexdigest()


class PortableStore:
    """A memory folder: one plain-markdown file per topic, plus an index.

    Every file is human-readable and hand-editable — open `<root>/work.md`
    in any text editor and it's just a bulleted list of facts. This is the
    consumer-facing storage for the setup wizard (local folder or a
    Google-Drive-synced folder); it's a separate, simpler model from the
    SQLite-backed `jottermem.Memory` engine and doesn't do vector search,
    dedup-by-similarity, or key-based staleness — see the top-level README
    for which one fits a given use case.
    """

    def __init__(self, root: str | Path):
        self.root = Path(root).expanduser()
        self.root.mkdir(parents=True, exist_ok=True)
        self._index_path = self.root / INDEX_FILENAME
        with folder_lock(self.root):
            if not self._index_path.exists():
                self._write_index({"version": INDEX_VERSION, "topics": {}})

    def _read_index(self) -> dict:
        try:
            index = json.loads(self._index_path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {"version": INDEX_VERSION, "topics": {}}

        message = "Cannot read index.json. Restore the index from a backup before saving."
        if not isinstance(index, dict) or not isinstance(index.get("topics"), dict):
            raise ValueError(message)
        for slug, info in index["topics"].items():
            if (
                slug != slugify(slug)
                or not isinstance(info, dict)
                or not isinstance(info.get("topic", slug), str)
                or not isinstance(info.get("file"), str)
                or not isinstance(info.get("updated"), str)
            ):
                raise ValueError(message)
        return index

    def _write_index(self, index: dict) -> None:
        replace_text(self._index_path, json.dumps(index, indent=2, sort_keys=True) + "\n")

    def _topic_path(self, topic: str) -> Path:
        path = self.root / f"{slugify(topic)}.md"
        if path.is_symlink():
            raise ValueError("Topic files cannot be symbolic links.")
        return path

    def write(self, topic: str, text: str) -> bool:
        """Append `text` as a new fact under `topic`.

        Returns False without writing anything if an identical fact is
        already recorded under this topic, True if a new line was added.
        """
        with folder_lock(self.root):
            return self._write(single_line(topic), single_line(text))

    def _write(self, topic: str, text: str) -> bool:
        if not text:
            raise ValueError("text must not be empty")

        slug = slugify(topic)
        path = self._topic_path(topic)
        existing = path.read_text(encoding="utf-8") if path.exists() else new_file(topic)

        if text.lower() in (f.lower() for f in fact_texts(existing)):
            return False

        timestamp = now()
        index = self._read_index()
        replace_text(path, append_fact(existing, text, timestamp))
        topics = index.setdefault("topics", {})
        count = len(fact_texts(existing)) + 1
        topic = topics.get(slug, {}).get("topic", topic)
        topics[slug] = {"file": path.name, "topic": topic, "updated": timestamp, "count": count}
        self._write_index(index)
        return True

    def read(self, topic: str) -> str | None:
        path = self._topic_path(topic)
        return path.read_text(encoding="utf-8") if path.exists() else None

    def list_topics(self) -> list[TopicInfo]:
        index = self._read_index()
        return [
            TopicInfo(
                topic=info.get("topic", slug),
                slug=slug,
                file=info["file"],
                updated=info["updated"],
                count=info.get("count", 0),
            )
            for slug, info in sorted(index.get("topics", {}).items())
        ]

    def search(self, query: str, topic: str | None = None) -> list[SearchHit]:
        query_lower = query.strip().lower()
        if not query_lower:
            return []

        slugs = [slugify(topic)] if topic else [t.slug for t in self.list_topics()]
        hits: list[SearchHit] = []
        for slug in slugs:
            path = self._topic_path(slug)
            if not path.exists():
                continue
            for line in path.read_text(encoding="utf-8").splitlines():
                stripped = line.strip()
                if stripped.startswith("-") and query_lower in stripped.lower():
                    hits.append(SearchHit(topic=slug, line=stripped))
        return hits

    def overwrite(self, topic: str, content: str, *, expected: str | None = None) -> None:
        """Replace a topic file's full markdown content verbatim — e.g.
        after hand-editing in `jottermem-app` — and refresh its index entry
        (fact count, updated time) to match what the new content holds."""
        with folder_lock(self.root):
            self._check_revision(topic, expected)
            self._overwrite(topic, content)

    def _check_revision(self, topic: str, expected: str | None) -> str:
        current = self.read(topic)
        if expected is not None and (current is None or revision(current) != expected):
            raise StaleTopic("This topic changed. Reload it before editing again.")
        return current or ""

    def change_fact(self, topic: str, line: int, expected: str, text: str | None) -> None:
        """Change one displayed bullet, preserving surrounding Markdown."""
        with folder_lock(self.root):
            content = self._check_revision(topic, expected)
            lines = content.splitlines(keepends=True)
            if not 0 <= line < len(lines) or not fact_texts(lines[line]):
                raise ValueError("Select a memory to edit.")
            if text is None:
                del lines[line]
            else:
                text = single_line(text)
                if not text:
                    raise ValueError("Write a memory before saving.")
                others = fact_texts("".join(lines[:line] + lines[line + 1 :]))
                if text.casefold() in {value.casefold() for value in others}:
                    raise ValueError("That memory already exists in this topic.")
                lines[line] = append_fact("", text)
            self._overwrite(topic, "".join(lines))

    def _overwrite(self, topic: str, content: str) -> None:
        slug = slugify(topic)
        path = self._topic_path(slug)
        if not content.endswith("\n"):
            content += "\n"
        index = self._read_index()
        replace_text(path, content)
        topics = index.setdefault("topics", {})
        existing_name = topics.get(slug, {}).get("topic", topic)
        topics[slug] = {
            "file": path.name,
            "topic": existing_name,
            "updated": now(),
            "count": len(fact_texts(content)),
        }
        self._write_index(index)

    def delete_topic(self, topic: str, *, expected: str | None = None) -> bool:
        """Remove a topic entirely: its markdown file and its index entry.
        Returns False if the topic didn't exist."""
        with folder_lock(self.root):
            self._check_revision(topic, expected)
            return self._delete_topic(topic)

    def _delete_topic(self, topic: str) -> bool:
        slug = slugify(topic)
        path = self._topic_path(slug)
        index = self._read_index()
        topics = index.get("topics", {})

        if not path.exists() and slug not in topics:
            return False

        path.unlink(missing_ok=True)
        topics.pop(slug, None)
        self._write_index(index)
        return True

    def rename_topic(self, topic: str, new_name: str) -> bool:
        """Rename a topic — e.g. to fix a typo like "wrok" without losing
        its facts to a delete-and-recreate. Returns False (no-op) if the
        source topic doesn't exist, the new name is the same topic, or a
        *different* topic already owns the destination name — renaming
        never silently merges two topics together."""
        with folder_lock(self.root):
            return self._rename_topic(topic, single_line(new_name))

    def _rename_topic(self, topic: str, new_name: str) -> bool:
        old_slug = slugify(topic)
        new_slug = slugify(new_name)

        index = self._read_index()
        topics = index.get("topics", {})
        if old_slug not in topics or (new_slug != old_slug and new_slug in topics):
            return False

        old_path = self._topic_path(old_slug)
        new_path = self._topic_path(new_slug)
        old_name = topics[old_slug].get("topic", old_slug)
        if not old_path.exists() or old_name == new_name or not new_name:
            return False
        if new_path != old_path:
            if new_path.exists():
                return False
            old_path.rename(new_path)
        content = new_path.read_text(encoding="utf-8")
        if content.startswith(f"# {old_name}\n"):
            replace_text(new_path, f"# {new_name}\n" + content.partition("\n")[2])

        entry = topics.pop(old_slug)
        entry["file"] = new_path.name
        entry["topic"] = new_name
        topics[new_slug] = entry
        self._write_index(index)
        return True
