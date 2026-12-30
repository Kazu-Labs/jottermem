"""Permissions for one portable MCP server process."""

from __future__ import annotations

import re
from dataclasses import dataclass

from .format import slugify

READ_ONLY = "JOTTERMEM_READ_ONLY"
TOPICS = "JOTTERMEM_TOPICS"
MEMORY_MODE = "JOTTERMEM_MEMORY_MODE"
MODES = ("manual", "smart", "automatic")


@dataclass(frozen=True)
class Access:
    read_only: bool = False
    topics: tuple[str, ...] | None = None

    # Empty only for older client configurations with the original four tools.
    memory_mode: str = ""

    @classmethod
    def parse(
        cls, mode: str, topics: str | None, memory_mode: str | None = None
    ) -> Access:
        if mode not in {"0", "1"}:
            raise ValueError(f"Set {READ_ONLY} to 0 or 1.")
        allowed = None
        if topics is not None:
            allowed = tuple(dict.fromkeys(t.strip() for t in topics.split(",")))
            if not all(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", t) for t in allowed):
                raise ValueError("List one or more topic slugs, e.g. work,learning.")
        if memory_mode is not None and memory_mode not in MODES:
            raise ValueError(f"Set {MEMORY_MODE} to manual, smart or automatic.")
        return cls(mode == "1", allowed, memory_mode or "")

    def allows(self, topic: str) -> bool:
        return self.topics is None or slugify(topic) in self.topics

    def variables(self) -> dict[str, str]:
        env = {}
        if self.read_only:
            env[READ_ONLY] = "1"
        if self.topics is not None:
            env[TOPICS] = ",".join(self.topics)
        if self.memory_mode:
            env[MEMORY_MODE] = self.memory_mode
        return env
