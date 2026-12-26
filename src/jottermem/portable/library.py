"""Editor metadata stored alongside the topic list in index.json."""

from __future__ import annotations

import json
import re
from hashlib import sha256
from uuid import uuid4

from .format import fact_texts, now, single_line


def reference(slug: str, text: str) -> str:
    # Never identify an item by its row number. Markdown may change outside the app.
    return slug + ":" + sha256(text.encode("utf-8")).hexdigest()


def profile_revision(profile: dict) -> str:
    return sha256(json.dumps(profile, sort_keys=True).encode()).hexdigest()


def validate_library(index: dict) -> None:
    def strings(values: object) -> bool:
        return isinstance(values, list) and all(isinstance(x, str) for x in values)

    def profile(value: dict) -> bool:
        return isinstance(value.get("name"), str) and strings(value.get("members"))

    def trash(value: dict) -> bool:
        return (
            value.get("kind") in {"memory", "topic"}
            and all(isinstance(value.get(k), str) for k in ("topic", "content", "date"))
            and (value["kind"] != "memory" or len(fact_texts(value["content"])) == 1)
            and strings(value.get("pins"))
            and isinstance(value.get("profiles"), dict)
            and all(strings(items) for items in value["profiles"].values())
        )

    message = "Cannot read saved selections or trash. Check index.json before saving."
    if "browser" in index:
        browser = index["browser"]
        invalid = "Cannot read browser connections. Check index.json before saving."
        if not isinstance(browser, dict) or not strings(browser.get("grants", [])):
            raise ValueError(invalid)
        records = browser.get("records", {})
        if not isinstance(records, dict) or (
            records and not isinstance(browser.get("writer"), str)
        ):
            raise ValueError(invalid)
        for uid, record in records.items():
            if (
                not isinstance(record, dict)
                or record.get("id") != uid
                or not isinstance(record.get("writer"), str)
                or type(record.get("version")) is not int
                or not (
                    record.get("deleted") is True or isinstance(record.get("ref"), str)
                )
            ):
                raise ValueError(invalid)
    if not strings(index.get("pins", [])):
        raise ValueError(message)
    for key, valid in (("profiles", profile), ("trash", trash)):
        group = index.get(key, {})
        if not isinstance(group, dict):
            raise ValueError(message)
        for uid, item in group.items():
            if (
                not re.fullmatch("[0-9a-f]{32}", uid)
                or not isinstance(item, dict)
                or not valid(item)
            ):
                raise ValueError(message)


def update_references(
    index: dict,
    slug: str,
    content: str,
    *,
    new_slug: str = "",
    edited: tuple[str, str] | None = None,
) -> None:
    """Keep pins and profile membership on rename/edit, drop removed facts."""
    mapping = {
        reference(slug, text): reference(new_slug or slug, text)
        for text in fact_texts(content)
    }
    if edited:
        old, new = edited
        mapping[reference(slug, old)] = reference(slug, new)

    def refresh(keys: list[str]) -> list[str]:
        return list(
            dict.fromkeys(
                mapping.get(key, key)
                for key in keys
                if not key.startswith(slug + ":") or key in mapping
            )
        )

    # Follow editor edits and topic renames without changing the browser record ID.
    browser = index.get("browser", {})
    for item in browser.get("records", {}).values():
        ref = item.get("ref")
        if not ref or not ref.startswith(slug + ":"):
            continue
        if ref not in mapping or mapping[ref] != ref or new_slug:
            item["version"] += 1
            item["writer"] = browser["writer"]
            if ref not in mapping:
                item.pop("ref")
                item["deleted"] = True
            else:
                item["ref"] = mapping[ref]

    if "pins" in index:
        index["pins"] = refresh(index["pins"])
    for profile in index.get("profiles", {}).values():
        profile["members"] = refresh(profile["members"])


def archive(index: dict, slug: str, content: str, kind: str) -> str:
    uid = uuid4().hex
    keys = {reference(slug, text) for text in fact_texts(content)}
    index.setdefault("trash", {})[uid] = {
        "kind": kind,
        "topic": index["topics"][slug].get("topic", slug),
        "content": content,
        "date": now(),
        "pins": sorted(keys.intersection(index.get("pins", []))),
        "profiles": {
            pid: sorted(keys.intersection(profile["members"]))
            for pid, profile in index.get("profiles", {}).items()
            if keys.intersection(profile["members"])
        },
    }
    return uid


def parse_import(raw: str) -> list[str]:
    """Accept one line per memory, including Jottermem's timestamped bullets."""
    if len(raw.encode("utf-8")) > 256 * 1024 or "\x00" in raw:
        raise ValueError("Choose a plain text or Markdown file up to 256 KB.")
    notes: list[str] = []
    seen: set[str] = set()
    for line in raw.lstrip("\ufeff").splitlines():
        text = line.strip()
        if (
            not text
            or re.match(r"^#{1,6}(?:\s|$)", text)
            or text in {"---", "***", "___"}
        ):
            continue
        text = re.sub(r"^(?:[-*+]|\d+[.)])\s+", "", text)
        text = re.sub(r"^\[\d{4}-\d{2}-\d{2}[^\]]*\]\s+", "", text)
        text = single_line(text)
        if text and text.casefold() not in seen:
            if len(text) > 10000 or len(notes) >= 500:
                raise ValueError(
                    "Import up to 500 memories of 10,000 characters each at a time."
                )
            seen.add(text.casefold())
            notes.append(text)
    if not notes:
        raise ValueError("Add at least one memory, one per line.")
    return notes
