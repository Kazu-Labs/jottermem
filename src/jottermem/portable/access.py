"""Permissions for one portable MCP server process."""

from __future__ import annotations

import re
from dataclasses import dataclass

from .format import slugify

READ_ONLY = "JOTTERMEM_READ_ONLY"
TOPICS = "JOTTERMEM_TOPICS"


@dataclass(frozen=True)
class Access:
    read_only: bool = False
    topics: tuple[str, ...] | None = None

    @classmethod
    def parse(cls, mode: str, topics: str | None) -> Access:
        if mode not in {"0", "1"}:
            raise ValueError(f"Set {READ_ONLY} to 0 or 1.")
        allowed = None
        if topics is not None:
            allowed = tuple(dict.fromkeys(t.strip() for t in topics.split(",")))
            if not all(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", t) for t in allowed):
                raise ValueError("List one or more topic slugs, e.g. work,learning.")
        return cls(mode == "1", allowed)

    def allows(self, topic: str) -> bool:
        return self.topics is None or slugify(topic) in self.topics

    def require(self, topic: str) -> None:
        if not self.allows(topic):
            raise ValueError("Topic is outside this connection’s allowed topics.")

    def variables(self) -> dict[str, str]:
        env = {}
        if self.read_only:
            env[READ_ONLY] = "1"
        if self.topics is not None:
            env[TOPICS] = ",".join(self.topics)
        return env
