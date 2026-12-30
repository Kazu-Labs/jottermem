import asyncio
import sys

import pytest

if sys.version_info < (3, 10):
    pytest.skip("mcp requires Python >=3.10", allow_module_level=True)

mcp = pytest.importorskip("mcp", reason="requires the optional 'mcp' extra")

from jottermem.portable import PortableStore  # noqa: E402
from jottermem.portable.mcp_server import create_server  # noqa: E402


def _call(server, name, arguments):
    return asyncio.run(server.call_tool(name, arguments)).structured_content


@pytest.fixture
def store(tmp_path):
    return PortableStore(tmp_path / "mem")


def test_lists_all_four_tools(store):
    server = create_server(store)
    tools = asyncio.run(server.list_tools())
    assert {t.name for t in tools} == {"read_memory", "write_memory", "search_memory", "list_memory"}


def test_write_and_read_roundtrip(store):
    server = create_server(store)
    result = _call(server, "write_memory", {"topic": "work", "text": "Works at Acme Corp."})
    assert result == {"topic": "work", "added": True}

    content = _call(server, "read_memory", {"topic": "work"})["result"]
    assert "Works at Acme Corp." in content


def test_write_dedupes_through_mcp(store):
    server = create_server(store)
    _call(server, "write_memory", {"topic": "work", "text": "Likes tea."})
    result = _call(server, "write_memory", {"topic": "work", "text": "Likes tea."})
    assert result == {"topic": "work", "added": False}


def test_search_memory_via_mcp(store):
    server = create_server(store)
    _call(server, "write_memory", {"topic": "work", "text": "Works at Acme Corp."})

    hits = _call(server, "search_memory", {"query": "Acme"})["result"]
    assert len(hits) == 1
    assert hits[0]["topic"] == "work"


def test_list_memory_via_mcp(store):
    server = create_server(store)
    _call(server, "write_memory", {"topic": "work", "text": "Fact one."})
    _call(server, "write_memory", {"topic": "preferences", "text": "Fact two."})

    topics = {t["topic"] for t in _call(server, "list_memory", {})["result"]}
    assert topics == {"work", "preferences"}


def test_uses_default_path_env_var(tmp_path, monkeypatch):
    folder = tmp_path / "env-mem"
    monkeypatch.setenv("JOTTERMEM_PORTABLE_PATH", str(folder))
    server = create_server()
    _call(server, "write_memory", {"topic": "work", "text": "Persisted via env var config."})
    assert folder.exists()


def test_scoped_server_limits_all_tools(store, monkeypatch):
    from mcp.server.mcpserver.exceptions import ToolError

    monkeypatch.setenv("JOTTERMEM_TOPICS", "open-topic")
    store.write("Open Topic", "Example public")
    store.write("Private", "Example private")
    server = create_server(store)
    topics = _call(server, "list_memory", {})["result"]
    assert [t["topic"] for t in topics] == ["Open Topic"]
    assert "public" in _call(server, "read_memory", {"topic": "Open Topic"})["result"]
    hits = _call(server, "search_memory", {"query": "Example"})["result"]
    assert [h["topic"] for h in hits] == ["open-topic"]
    for tool, args in [
        ("read_memory", {}),
        ("search_memory", {"query": "Example"}),
        ("write_memory", {"text": "Forbidden"}),
    ]:
        with pytest.raises(ToolError, match="outside this connection"):
            _call(server, tool, {"topic": "Private", **args})
    assert "Forbidden" not in store.read("Private")


def test_readonly_does_not_register_write(store, monkeypatch):
    monkeypatch.setenv("JOTTERMEM_READ_ONLY", "1")
    server = create_server(store)
    assert {t.name for t in asyncio.run(server.list_tools())} == {
        "list_memory", "search_memory", "read_memory"
    }


@pytest.mark.parametrize("mode", ["manual", "smart", "automatic"])
def test_memory_modes_enforce_write_review(store, monkeypatch, mode):
    monkeypatch.setenv("JOTTERMEM_MEMORY_MODE", mode)
    server = create_server(store)
    assert mode.title() + " memory" in server.instructions
    tools = {t.name for t in asyncio.run(server.list_tools())}
    assert ("suggest_context" in tools) == (mode != "manual")

    def save(text, confirmed=False):
        return _call(server, "write_memory", {
            "text": text, "topic": "work", "user_confirmed": confirmed,
        })

    assert save("We chose Python.")["added"] == (mode != "manual")
    if mode == "manual":
        assert not store.read("work")
        assert save("We chose Python.", True)["added"]
    result = save("Book a meeting room.")
    if mode == "automatic":
        assert result["added"]
    else:
        assert result["status"] == "review_required"
        assert "meeting" not in store.read("work")
        assert save("Book a meeting room.", True)["added"]
    assert save("My name is Sage.", True)["status"] == "editor_only"
    assert save("My password is not-for-storage.", True)["status"] == "excluded"
    assert save("Please do not remember this", True)["status"] == "excluded"
    assert "Sage" not in store.read("work") and "password" not in store.read("work")


def test_context_suggestions_are_scoped_filtered_and_read_only(store, monkeypatch):
    monkeypatch.setenv("JOTTERMEM_MEMORY_MODE", "smart")
    monkeypatch.setenv("JOTTERMEM_READ_ONLY", "1")
    monkeypatch.setenv("JOTTERMEM_TOPICS", "work,preferences")
    store.write("Notes", "Wander budget.")
    store.write("Work", "Wander password is never included.")
    store.write("Work", "We chose Python for Wander.")
    store.write("Preferences", "I prefer short answers.")
    server = create_server(store)
    assert "write_memory" not in {t.name for t in asyncio.run(server.list_tools())}
    result = _call(server, "suggest_context", {"query": "Continue Wander"})["result"]
    assert result == [{"topic": "work", "text": "We chose Python for Wander."}]
    monkeypatch.setenv("JOTTERMEM_MEMORY_MODE", "automatic")
    auto = create_server(store)
    suggestions = _call(auto, "suggest_context", {"query": "Continue Wander"})["result"]
    assert suggestions[0] == result[0] and suggestions[1]["topic"] == "preferences"
    assert not _call(auto, "suggest_context", {"query": "Wander passport"})["result"]
    assert "Continue" not in store.read("work")


def test_mode_rejects_unknown_setting(store, monkeypatch):
    monkeypatch.setenv("JOTTERMEM_MEMORY_MODE", "anything")
    with pytest.raises(ValueError, match="JOTTERMEM_MEMORY_MODE"):
        create_server(store)
