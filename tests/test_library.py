import json

import pytest

from jottermem.portable.access import Access
from jottermem.portable.format import fact_texts, iter_facts
from jottermem.portable.library import parse_import, profile_revision, reference
from jottermem.portable.semantic import SemanticSearch
from jottermem.portable.setup import _mcp_config_snippet
from jottermem.portable.store import PortableStore, StaleTopic, revision
from jottermem.portable.views import render


@pytest.fixture
def store(tmp_path):
    mem = PortableStore(tmp_path)
    mem.write("Learning", "Python")
    mem.write("Travel", "By train")
    return mem


def test_profile_tracks_only_selected_memory_across_changes(store):
    key = reference("learning", "Python")
    uid = store.save_profile("Tutor", [key])
    store.set_pin(key, True)
    old = profile_revision(store.library()["profiles"][uid])
    store.write("Learning", "Private")
    content = store.read("Learning")
    store.change_fact(
        "learning", next(iter_facts(content)).line, revision(content), "Rust"
    )
    assert store.rename_topic("Learning", "Coding")
    new = reference("coding", "Rust")
    info = PortableStore(store.root).library()
    assert info["pins"] == info["profiles"][uid]["members"] == [new]
    assert "Private" not in render(store, "token", "/profiles/" + uid, {})
    with pytest.raises(StaleTopic):
        store.delete_profile(uid, old)
    store.overwrite("coding", "# Coding\n- Something else\n")
    assert not store.library()["profiles"][uid]["members"]
    assert not store.library()["pins"]
    with pytest.raises(StaleTopic):
        store.save_profile("Old", [new])


def test_profile_names_and_deletion(store):
    key = reference("learning", "Python")
    uid = store.save_profile("<Test>", [key, key])
    profile = store.library()["profiles"][uid]
    assert profile["members"] == [key]
    with pytest.raises(ValueError):
        store.save_profile(" <test> ", [key])
    assert "&lt;Test&gt;" in render(store, "token", "/", {})
    store.delete_profile(uid, profile_revision(profile))
    assert not store.library()["profiles"]
    assert store.read("learning")


@pytest.mark.parametrize("whole", [True, False])
def test_restore_relinks_members_and_preserves_newer_content(store, whole):
    key = reference("travel", "By train")
    pid = store.save_profile("Trip", [key])
    store.set_pin(key, True)
    content = store.read("Travel")
    if whole:
        trash = store.trash_topic("travel", revision(content))
    else:
        trash = store.change_fact(
            "travel", next(iter_facts(content)).line, revision(content), None
        )
    assert not store.library()["pins"]
    assert not store.library()["profiles"][pid]["members"]
    store.write("Travel", "New note")
    if whole:
        with pytest.raises(StaleTopic):
            store.recover(trash)
        store.rename_topic("Travel", "Other")
    assert store.recover(trash) == "travel"
    assert "New note" in store.read("Other" if whole else "Travel")
    assert "By train" in store.read("travel")
    assert (
        store.library()["pins"] == store.library()["profiles"][pid]["members"] == [key]
    )
    with pytest.raises(StaleTopic):
        store.recover(trash)


def test_purge_drops_recovery_copy(store):
    uid = store.trash_topic("travel", revision(store.read("travel")))
    store.recover(uid, purge=True)
    assert not store.library()["trash"]
    assert "By train" not in (store.root / "index.json").read_text()
    with pytest.raises(StaleTopic):
        store.recover(uid)


def test_import_review_preserves_markdown_and_deduplicates(store):
    content = store.read("Learning") + "\n\n"
    store.overwrite("Learning", content)
    notes = parse_import(
        "\ufeff# Heading\n1. python\n- [2026-11-04] Rust\n* rust\n Plain text"
    )
    assert notes == ["python", "Rust", "Plain text"]
    assert store.import_notes("Learning", notes) == 2
    assert store.read("Learning").startswith(content)
    assert fact_texts(store.read("Learning")) == ["Python", "Rust", "Plain text"]
    assert store.import_notes("Learning", notes) == 0


@pytest.mark.parametrize(
    "raw", ["# Heading", "\x00", "a" * 10001, "\n".join(map(str, range(501)))]
)
def test_reject_invalid_imports(raw):
    with pytest.raises(ValueError):
        parse_import(raw)


def test_malformed_metadata_does_not_get_overwritten(store):
    path = store.root / "index.json"
    data = json.loads(path.read_text())
    data["profiles"] = {"bad": []}
    path.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        store.write("Learning", "New")
    assert "New" not in store.read("Learning")


def test_rank_by_meaning_and_keyword_fallback(store):
    def embed(texts):
        return [[1, 0] if t in {"commute", "By train"} else [0, 1] for t in texts]

    params = {"q": ["commute"], "related": ["1"]}
    assert "By train" not in render(store, "token", "/search", params)
    page = render(store, "token", "/search", params, SemanticSearch(embed))
    assert "<p>By train</p>" in page and "<p>Python</p>" not in page


def test_scoped_setup(tmp_path):
    config = _mcp_config_snippet(tmp_path, Access.parse("1", "travel, learning,travel"))
    env = config["mcpServers"]["jottermem"]["env"]
    assert env["JOTTERMEM_TOPICS"] == "travel,learning"
    assert env["JOTTERMEM_READ_ONLY"] == "1"
    for mode, topics in [("yes", None), ("0", ""), ("1", "learning,"), ("0", "*")]:
        with pytest.raises(ValueError):
            Access.parse(mode, topics)


def test_start_profile_preserves_order_and_deduplicates(tmp_path):
    store = PortableStore(tmp_path)
    uid = store.start_profile("About me", ["First\nanswer", "Second", "first answer"])
    assert fact_texts(store.read("about-me")) == ["First answer", "Second"]
    reopened = PortableStore(tmp_path)
    page = render(reopened, "token", "/profiles/" + uid, {})
    assert page.index(">First answer</p>") < page.index(">Second</p>")
    assert 'value="About me 2"' in render(reopened, "token", "/profiles/start", {})


@pytest.mark.parametrize("notes", [[], [" ", ""], ["A"] * 4, ["X" * 401]])
def test_invalid_profile_does_not_create_notes(store, notes):
    with pytest.raises(ValueError):
        store.start_profile("Example", notes)
    assert store.read("Example") is None
    assert not store.library()["profiles"]


def test_start_profile_protects_existing_files_and_profiles(store):
    store.save_profile("Tutor", [reference("learning", "Python")])
    (store.root / "draft.md").write_text("Unindexed")
    for name in ["LEARNING!", "Draft", "tutor"]:
        with pytest.raises(ValueError, match="in use"):
            store.start_profile(name, ["Other"])
    assert store.read("Draft") == "Unindexed"
    assert fact_texts(store.read("Learning")) == ["Python"]
    assert store.read("Tutor") is None
    assert len(store.library()["profiles"]) == 1
