"""Merge browser records with indexed Markdown bullets under the editor's folder lock."""

from __future__ import annotations

import json
import re
import secrets
from uuid import uuid4

from .files import folder_lock, replace_text
from .format import append_fact, iter_facts, new_file, now, single_line, slugify
from .library import archive, reference
from .store import PortableStore, revision

MAX_BYTES = 8 * 1024 * 1024
UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")


def link(store: PortableStore) -> dict:
    """Issue a capability once, from a CSRF-checked editor tab."""
    key = secrets.token_hex(32)
    with folder_lock(store.root):
        index = store._read_index()
        bridge = index.setdefault("browser", {})
        identity = bridge.setdefault("identity", secrets.token_hex(32))
        bridge.setdefault("grants", []).append(revision(key))
        store._write_index(index)
        return {"identity": identity, "key": key}


def unlink(store: PortableStore, key: str | None = None) -> None:
    with folder_lock(store.root):
        index = store._read_index()
        bridge = index.get("browser", {})
        if key is None:
            bridge["grants"] = []
        elif revision(key) in bridge.get("grants", []):
            bridge["grants"].remove(revision(key))
        if not bridge.get("grants"):
            bridge.pop("identity", None)
        store._write_index(index)


def _read_records(payload: object) -> dict[str, dict]:
    if not isinstance(payload, list):
        raise ValueError("Expected a list of memories.")  # noqa: TRY004 - invalid JSON value
    records: dict[str, dict] = {}
    for item in payload:
        if not isinstance(item, dict) or not all(
            isinstance(item.get(k), str) and UUID.fullmatch(item[k])
            for k in ("id", "writer")
        ):
            raise ValueError("Invalid memory identifier.")
        uid, version = item["id"], item.get("version")
        if uid in records or type(version) is not int or not 1 <= version < 2**53 - 1:
            raise ValueError("Invalid memory revision.")
        record = {"id": uid, "version": version, "writer": item["writer"]}
        if item.get("deleted") is True:
            record["deleted"] = True
        else:
            for field, limit in (("name", 150), ("text", 10000)):
                value = item.get(field)
                if (
                    not isinstance(value, str)
                    or not value.strip()
                    or len(value) > limit
                    or "\0" in value
                ):
                    raise ValueError(
                        "Use a topic of up to 150 characters and a memory of up to 10,000 characters."
                    )
                record[field] = value
        records[uid] = record
    return records


def _ref(note: dict) -> str:
    return reference(slugify(single_line(note["name"])), single_line(note["text"]))


def _rank(note: dict) -> tuple:
    # Match extension/sync.mjs. Removed IDs are never reused, even after an undo.
    return (note.get("deleted", False), note["version"], note["writer"])


def _removed(note: dict, writer: str) -> dict:
    return {
        "id": note["id"],
        "deleted": True,
        "writer": writer,
        "version": note["version"] + 1,
    }


def _catalog(
    index: dict, contents: dict[str, str], incoming: dict[str, dict]
) -> dict[str, dict]:
    """Resolve IDs against the live files. The index holds no second copy of active notes."""
    bridge = index["browser"]
    writer = bridge.setdefault("writer", str(uuid4()))
    metadata = bridge.get("records", {})
    by_ref = {n["ref"]: uid for uid, n in metadata.items() if "ref" in n}
    for uid, n in incoming.items():
        if uid not in metadata and not n.get("deleted"):
            by_ref.setdefault(_ref(n), uid)
    notes: dict[str, dict] = {}
    for slug, content in contents.items():
        name = index["topics"][slug]["topic"]
        for fact in iter_facts(content):
            ref = reference(slug, fact.text)
            uid = by_ref.setdefault(ref, str(uuid4()))
            if uid in notes:
                raise ValueError(
                    "Remove repeated Markdown bullets before linking this topic."
                )
            old = metadata.get(uid)
            if old is None and uid in incoming:
                notes[uid] = incoming[uid]
            else:
                notes[uid] = {
                    "id": uid,
                    "writer": old["writer"] if old else writer,
                    "version": old["version"] if old else 1,
                    "name": name,
                    "text": fact.text,
                }
    for uid, old in metadata.items():
        if uid not in notes:
            notes[uid] = old if old.get("deleted") else _removed(old, writer)
    return notes


def _merge(
    current: dict[str, dict], incoming: dict[str, dict], writer: str
) -> dict[str, dict]:
    merged = current.copy()
    for uid, note in incoming.items():
        if uid not in current or _rank(note) >= _rank(current[uid]):
            merged[uid] = note
    # Pick the same survivor on every device. Keeping the locally created ID on
    # each computer would generate two conflicting tombstones for identical notes.
    seen: set[tuple[str, str]] = set()
    for uid, note in sorted(merged.items()):
        if note.get("deleted"):
            continue
        key = slugify(single_line(note["name"])), single_line(note["text"]).casefold()
        if key in seen:
            merged[uid] = _removed(note, writer)
        seen.add(key)
    return merged


def _apply(
    store: PortableStore,
    index: dict,
    contents: dict[str, str],
    current: dict[str, dict],
    merged: dict[str, dict],
) -> bool:
    """Plan changes before writing, preserving comments, headings and unrelated bullets."""
    names = {s: t["topic"] for s, t in index["topics"].items()}
    old_refs = {_ref(n): uid for uid, n in current.items() if not n.get("deleted")}
    moved: dict[str, str | None] = {}
    additions = {uid: n for uid, n in merged.items() if not n.get("deleted")}
    desired = {_ref(n): uid for uid, n in additions.items()}
    planned = contents.copy()
    for slug, content in contents.items():
        lines = content.splitlines(keepends=True)
        for fact in iter_facts(content):
            ref = reference(slug, fact.text)
            uid = old_refs[ref]
            note = merged[uid]
            if note.get("deleted"):
                if ref in desired and desired[ref] not in old_refs.values():
                    # Identical bullet under the surviving ID. Preserve its pins and profiles.
                    additions.pop(desired[ref])
                    continue
                archive(index, slug, lines[fact.line], "memory")
                moved[ref] = None
                lines[fact.line] = ""
            elif _ref(note) == ref:
                additions.pop(uid)
            else:
                moved[ref] = _ref(note)
                lines[fact.line] = ""
                if slugify(single_line(note["name"])) == slug:
                    lines[fact.line] = append_fact("", single_line(note["text"]))
                    additions.pop(uid)
        planned[slug] = "".join(lines)
    for note in additions.values():
        name = single_line(note["name"])
        slug = slugify(name)
        if slug not in planned:
            if store._topic_path(slug).exists():
                raise ValueError("An unindexed file already uses this topic name.")
            names[slug] = name
            planned[slug] = new_file(name)
        planned[slug] = append_fact(planned[slug], single_line(note["text"]))

    changed = [s for s in planned if contents.get(s) != planned[s]]
    if moved:
        # Make removals recoverable before replacing Markdown, just like a manual deletion.
        store._write_index(index)

        def refresh(keys: list[str]) -> list[str]:
            return [new for k in keys if (new := moved.get(k, k)) is not None]

        index["pins"] = refresh(index.get("pins", []))
        for profile in index.get("profiles", {}).values():
            profile["members"] = refresh(profile["members"])
    # Add destinations before removing sources when moving a note across files.
    changed.sort(
        key=lambda slug: slug in contents and len(planned[slug]) < len(contents[slug])
    )
    for slug in changed:
        path = store._topic_path(slug)
        replace_text(path, planned[slug])
        index["topics"][slug] = {
            "topic": names[slug],
            "file": path.name,
            "updated": now(),
            "count": sum(1 for _ in iter_facts(planned[slug])),
        }
    return bool(changed)


def exchange(store: PortableStore, key: str, payload: object) -> dict:
    with folder_lock(store.root):
        index = store._read_index()
        bridge = index.get("browser", {})
        if not key or revision(key) not in bridge.get("grants", []):
            raise PermissionError("Connect the extension again.")
        incoming = _read_records(payload)
        contents = {}
        for slug in index["topics"]:
            content = store.read(slug)
            if content is None:
                raise ValueError("A topic file is missing. Restore it before syncing.")
            contents[slug] = content
        current = _catalog(index, contents, incoming)
        merged = _merge(current, incoming, bridge["writer"])
        records = list(merged.values())
        if len(json.dumps(records, ensure_ascii=False).encode()) > MAX_BYTES:
            raise ValueError("The combined library exceeds the 8 MB sync limit.")
        changed = _apply(store, index, contents, current, merged)
        metadata = {
            uid: n
            if n.get("deleted")
            else {
                "id": uid,
                "ref": _ref(n),
                "version": n["version"],
                "writer": n["writer"],
            }
            for uid, n in merged.items()
        }
        if changed or bridge.get("records") != metadata:
            bridge["records"] = metadata
            store._write_index(index)
        return {"records": records, "changed": changed}
