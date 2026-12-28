import json
from threading import Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

import pytest

from jottermem.portable import bridge
from jottermem.portable.app import serve
from jottermem.portable.format import fact_texts, iter_facts
from jottermem.portable.library import reference
from jottermem.portable.store import PortableStore, revision


def record(text, name="Work"):
    return {
        "id": str(uuid4()),
        "writer": str(uuid4()),
        "version": 1,
        "text": text,
        "name": name,
    }


def test_two_way_link_survives_restart_and_protects_markdown(tmp_path):
    store = PortableStore(tmp_path)
    store.overwrite("Work", "# Work\n\nKeep this comment.\n- I use Python.\n")
    key = bridge.link(store)["key"]
    assert key not in (tmp_path / "index.json").read_text()
    browser = record("I prefer short answers.", "Preferences")
    first = bridge.exchange(store, key, [browser])
    assert first["changed"]
    notes = first["records"]
    assert len(notes) == 2
    assert fact_texts(store.read("Preferences")) == [browser["text"]]
    assert not bridge.exchange(PortableStore(tmp_path), key, notes)["changed"]
    original = reference("work", "I use Python.")
    pid = store.save_profile("Coding", [original])
    store.set_pin(original, True)
    work = next(n for n in notes if n["name"] == "Work")
    edit = dict(work, text="I use Rust.", version=2, writer=browser["writer"])
    bridge.exchange(store, key, [edit])
    assert "Keep this comment." in store.read("Work")
    after = reference("work", "I use Rust.")
    assert (
        store.library()["pins"]
        == store.library()["profiles"][pid]["members"]
        == [after]
    )
    content = store.read("Work")
    store.change_fact(
        "Work", next(iter_facts(content)).line, revision(content), "I use Go."
    )
    store.rename_topic("Work", "Programming")
    response = bridge.exchange(store, key, [edit])
    renamed = next(n for n in response["records"] if n["id"] == edit["id"])
    assert renamed["text"] == "I use Go." and renamed["name"] == "Programming"
    assert renamed["version"] > edit["version"]
    removed = {
        "id": renamed["id"],
        "deleted": True,
        "writer": browser["writer"],
        "version": renamed["version"] + 1,
    }
    bridge.exchange(store, key, [removed])
    assert not fact_texts(store.read("Programming"))
    assert not store.library()["profiles"][pid]["members"]
    store.recover(next(iter(store.library()["trash"])))
    result = bridge.exchange(store, key, [removed])
    restored = next(n for n in result["records"] if n.get("text") == "I use Go.")
    assert restored["id"] != removed["id"]
    assert store.library()["pins"] == store.library()["profiles"][pid]["members"]


def test_first_link_merges_duplicates_and_preserves_browser_line_breaks(tmp_path):
    store = PortableStore(tmp_path)
    key = bridge.link(store)["key"]
    store.write("Travel", "I like trains.")
    note = record("I like trains.", "Travel")
    multi = record("One\nTwo")
    answer = bridge.exchange(store, key, [note, multi])
    assert len(answer["records"]) == 2
    assert fact_texts(store.read("Travel")) == ["I like trains."]
    assert fact_texts(store.read("Work")) == ["One Two"]
    assert multi in bridge.exchange(store, key, answer["records"])["records"]
    assert "I like trains." not in (tmp_path / "index.json").read_text()


def test_offline_editor_removal_beats_stale_extension_and_raw_additions_are_found(
    tmp_path,
):
    store = PortableStore(tmp_path)
    key = bridge.link(store)["key"]
    note = record("Before")
    bridge.exchange(store, key, [note])
    store.delete_topic("Work")
    store.write("New", "Added via MCP")
    result = bridge.exchange(store, key, [dict(note, text="Offline edit", version=5)])
    assert store.read("Work") is None
    assert any(n.get("deleted") for n in result["records"])
    assert any(n.get("text") == "Added via MCP" for n in result["records"])


def test_missing_files_and_invalid_batches_leave_other_topics_alone(tmp_path):
    store = PortableStore(tmp_path)
    key = bridge.link(store)["key"]
    store.write("Work", "Old")
    old = store.read("Work")
    bad = record("Bad")
    bad["version"] = -1
    with pytest.raises(ValueError):
        bridge.exchange(store, key, [record("New"), bad])
    assert store.read("Work") == old
    (tmp_path / "personal.md").write_text("Unindexed")
    with pytest.raises(ValueError):
        bridge.exchange(store, key, [record("New"), record("Other", "Personal")])
    assert store.read("Work") == old and store.read("Personal") == "Unindexed"
    (tmp_path / "work.md").unlink()
    with pytest.raises(ValueError):
        bridge.exchange(store, key, [record("New")])
    assert store.read("Work") is None


def test_browser_endpoints_require_explicit_grant_and_support_revocation(tmp_path):
    with serve(str(tmp_path), port=0, open_browser=False) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/extension/"

        def post(path, body, headers=None):
            with urlopen(
                Request(url + path, data=body, headers=headers or {}), timeout=5
            ) as response:
                assert response.headers["Cache-Control"] == "no-store"
                assert not response.headers.get("Access-Control-Allow-Origin")
                return json.load(response)

        try:
            with pytest.raises(HTTPError) as denied:
                post("link", b"")
            assert denied.value.code == 403
            token = f"csrf_token={server.csrf_token}".encode()
            a = post("link", token)
            b = post("link", token)
            assert a["identity"] == b["identity"] and a["key"] != b["key"]
            headers = {
                "X-Jottermem-Key": a["key"],
                "Origin": "chrome-extension://" + "a" * 32,
            }
            for bad in [
                {},
                {"X-Jottermem-Key": "e" * 64},
                {**headers, "Origin": "https://example.org"},
                {**headers, "Origin": "moz-extension://invalid"},
            ]:
                with pytest.raises(HTTPError) as denied:
                    post("sync", b"[]", bad)
                assert denied.value.code == 403
            result = post("sync", json.dumps([record("Private")]).encode(), headers)
            assert result["changed"]
            firefox = {**headers, "Origin": "moz-extension://e9fa8743-e172-4243-8731-ca5b863414bd"}
            assert post("sync", b"[]", firefox)["records"] == result["records"]
            post("unlink", b"", headers)
            with pytest.raises(HTTPError) as denied:
                post("sync", b"[]", headers)
            assert denied.value.code == 403
            assert (
                post("sync", b"[]", {"X-Jottermem-Key": b["key"]})["records"]
                == result["records"]
            )
            with urlopen(url + "disconnect", token) as response:
                assert "Browser access removed" in response.read().decode()
            with pytest.raises(HTTPError):
                post("sync", b"[]", {"X-Jottermem-Key": b["key"]})
        finally:
            server.shutdown()


def test_independent_first_links_of_identical_notes_converge(tmp_path):
    devices = []
    for i in range(2):
        store = PortableStore(tmp_path / str(i))
        store.write("Work", "One note")
        store.set_pin(reference("work", "One note"), True)
        key = bridge.link(store)["key"]
        first = bridge.exchange(store, key, [])["records"]
        devices.append((store, key, first))
    for i, (store, key, first) in enumerate(devices):
        result = bridge.exchange(store, key, devices[1 - i][2])
        live = [n for n in result["records"] if not n.get("deleted")]
        assert len(live) == 1
        assert live[0]["id"] == min(d[2][0]["id"] for d in devices)
        assert store.library()["pins"] == [reference("work", "One note")]
        assert not store.library()["trash"]
        assert not result["changed"]
