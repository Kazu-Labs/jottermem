"""MCP server exposing a jottermem memory folder (flat markdown files,
local or Google-Drive-synced) as tools: read_memory, write_memory,
search_memory, list_memory.

Install with `python -m pip install "jottermem[mcp]"` (Python 3.11+
recommended for the current SDK). Run with `jottermem-portable-mcp` after
installing, or `python -m jottermem.portable.mcp_server`.

Configure the backing folder with an environment variable:
  JOTTERMEM_PORTABLE_PATH   path to the memory folder (default: ~/jottermem)

`jottermem-setup` generates this config for you — see that command, or
`jottermem.portable.setup`, for the interactive wizard.
"""

from __future__ import annotations

import os
from typing import TYPE_CHECKING, Any

from .access import MEMORY_MODE, READ_ONLY, TOPICS, Access
from .format import slugify
from .modes import instructions, review_reason, suggest
from .store import PortableStore

if TYPE_CHECKING:
    from mcp.server.mcpserver import MCPServer

PATH_ENV = "JOTTERMEM_PORTABLE_PATH"
DEFAULT_PATH = "~/jottermem"

SERVER_INSTRUCTIONS = (
    "Persistent memory for this user, stored as plain markdown files in a "
    "folder they own (local disk, or their own Google Drive) rather than on "
    "any vendor's servers. Use write_memory(topic, text) to save a fact "
    'worth keeping across sessions, grouped under a short topic like "work" '
    'or "preferences". Use search_memory(query) or read_memory(topic) to '
    "check for relevant prior memories before answering questions that "
    "might depend on something remembered in a different session, or by a "
    "different AI assistant sharing this same folder. Use list_memory() to "
    "see what topics already exist before picking one for a new fact."
)


def _default_store() -> PortableStore:
    path = os.environ.get(PATH_ENV, DEFAULT_PATH)
    return PortableStore(path)


def create_server(
    store: PortableStore | None = None, *, access: Access | None = None, **options: Any
) -> MCPServer:
    from mcp.server.mcpserver import MCPServer
    from mcp.server.mcpserver.exceptions import ToolError

    policy = access or Access.parse(
        os.environ.get(READ_ONLY, "0"),
        os.environ.get(TOPICS),
        os.environ.get(MEMORY_MODE),
    )
    mem = store or _default_store()
    server = MCPServer(
        name="jottermem-portable",
        instructions=(
            instructions(policy)
            if policy.memory_mode
            else "Read only. Use list_memory, search_memory and read_memory for permitted topics."
            if policy.read_only
            else SERVER_INSTRUCTIONS
        ),
        **options,
    )

    def require_access(topic: str) -> None:
        if not policy.allows(topic):
            raise ToolError("Topic is outside this connection’s allowed topics.")

    def write_memory(topic: str, text: str) -> dict[str, Any]:
        """Save `text` under `topic` (e.g. "work", "preferences", "health").

        Appends it as a new timestamped line in that topic's markdown file,
        creating the file if it doesn't exist yet. An identical fact already
        stored under this topic is skipped rather than duplicated. Returns
        whether a new line was actually written.
        """
        require_access(topic)
        added = mem.write(topic, text)
        return {"topic": topic, "added": added}

    def guided_write(
        topic: str, text: str, user_confirmed: bool = False
    ) -> dict[str, Any]:
        """Save one short user fact. Set user_confirmed only when the user explicitly
        requested or approved saving the exact text. Never retry a blocked save automatically.
        """
        require_access(topic)
        reason = review_reason(policy.memory_mode, topic, text, user_confirmed)
        if reason:
            return {
                "added": False,
                "status": reason,
                "message": {
                    "review_required": "Ask the user to review this exact note before saving.",
                    "excluded": "Skipped a possible secret or opt-out. Do not retry.",
                    "editor_only": "Review this personal detail in the local editor and save it there if needed.",
                }[reason],
            }
        return write_memory(topic, text)

    if not policy.read_only:
        if policy.memory_mode:
            server.tool(name="write_memory")(guided_write)
        else:
            server.tool()(write_memory)

    if policy.memory_mode in {"smart", "automatic"}:

        @server.tool()
        def suggest_context(query: str) -> list[dict[str, str]]:
            """Find up to three relevant notes before answering. Use a project name
            or brief topic, without pasting the conversation or private details."""
            return suggest(mem, policy, query)

    @server.tool()
    def read_memory(topic: str) -> str:
        """Return the full markdown contents stored under `topic`, or an
        empty string if that topic doesn't exist yet."""
        require_access(topic)
        return mem.read(topic) or ""

    @server.tool()
    def search_memory(query: str, topic: str | None = None) -> list[dict[str, Any]]:
        """Keyword-search stored memories for lines containing `query`.

        Optionally restrict the search to a single `topic`. Returns matching
        lines along with the topic each one came from.
        """
        if topic is not None:
            require_access(topic)
        topics = (
            [topic]
            if topic is not None
            else [t.slug for t in mem.list_topics() if policy.allows(t.slug)]
        )
        return [
            {"topic": hit.topic, "line": hit.line}
            for slug in topics
            for hit in mem.search(query, topic=slugify(slug))
        ]

    @server.tool()
    def list_memory() -> list[dict[str, Any]]:
        """List every topic in this memory folder, with how many facts are
        stored under each and when it was last updated."""
        return [
            {"topic": t.topic, "file": t.file, "updated": t.updated, "count": t.count}
            for t in mem.list_topics()
            if policy.allows(t.slug)
        ]

    return server


def main() -> None:
    create_server().run()


if __name__ == "__main__":
    main()
