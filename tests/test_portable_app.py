import dataclasses
import threading
import urllib.error
import urllib.parse
import urllib.request

import pytest

from jottermem.portable.app import serve


@dataclasses.dataclass
class _Server:
    url: str
    csrf: str


@pytest.fixture
def server(tmp_path):
    srv = serve(str(tmp_path / "mem"), port=0, open_browser=False)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    base_url = f"http://127.0.0.1:{srv.server_address[1]}"
    try:
        yield _Server(url=base_url, csrf=srv.csrf_token)
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


def _get(url: str) -> tuple[int, str]:
    with urllib.request.urlopen(url) as resp:
        return resp.status, resp.read().decode()


def _post(url: str, fields: dict[str, str]) -> tuple[int, str]:
    data = urllib.parse.urlencode(fields).encode()
    with urllib.request.urlopen(urllib.request.Request(url, data=data, method="POST")) as resp:
        return resp.status, resp.read().decode()


def test_index_with_no_memories(server):
    status, body = _get(server.url + "/")
    assert status == 200
    assert "No memories yet" in body


def test_add_fact_creates_topic_and_redirects_to_index(server):
    status, body = _post(
        server.url + "/add", {"topic": "work", "text": "Works at Acme Corp.", "csrf_token": server.csrf}
    )
    assert status == 200
    assert "work" in body
    assert "1" in body  # fact count


def test_topic_page_shows_saved_content(server):
    _post(server.url + "/add", {"topic": "work", "text": "Works at Acme Corp.", "csrf_token": server.csrf})
    status, body = _get(server.url + "/topic/work")
    assert status == 200
    assert "Works at Acme Corp." in body


def test_editing_topic_content_updates_file_and_reindexes(server, tmp_path):
    _post(server.url + "/add", {"topic": "work", "text": "Original fact.", "csrf_token": server.csrf})
    new_content = "# work\n\n- [2026-01-01T00:00:00Z] Edited fact one.\n- [2026-01-01T00:00:00Z] Edited fact two.\n"

    status, body = _post(server.url + "/topic/work/save", {"content": new_content, "csrf_token": server.csrf})
    assert status == 200
    assert "Edited fact one." in body

    index_status, index_body = _get(server.url + "/")
    assert "2" in index_body  # reindexed fact count


def test_unknown_path_returns_404(server):
    with pytest.raises(urllib.error.HTTPError) as exc_info:
        _get(server.url + "/nonexistent")
    assert exc_info.value.code == 404


def test_html_in_memory_content_is_escaped(server):
    _post(
        server.url + "/add",
        {"topic": "work", "text": "<script>alert(1)</script>", "csrf_token": server.csrf},
    )
    status, body = _get(server.url + "/topic/work")
    assert "<script>alert(1)</script>" not in body
    assert "&lt;script&gt;" in body


def test_post_without_csrf_token_is_rejected(server, tmp_path):
    with pytest.raises(urllib.error.HTTPError) as exc_info:
        _post(server.url + "/add", {"topic": "work", "text": "Injected via CSRF."})
    assert exc_info.value.code == 403

    # nothing should have been written
    status, body = _get(server.url + "/")
    assert "No memories yet" in body


def test_post_with_wrong_csrf_token_is_rejected(server):
    with pytest.raises(urllib.error.HTTPError) as exc_info:
        _post(server.url + "/add", {"topic": "work", "text": "Injected.", "csrf_token": "wrong-token"})
    assert exc_info.value.code == 403


def test_index_page_embeds_csrf_token_in_add_form(server):
    _, body = _get(server.url + "/")
    assert f"value='{server.csrf}'" in body


def test_delete_topic_removes_it(server):
    _post(server.url + "/add", {"topic": "work", "text": "A fact.", "csrf_token": server.csrf})

    status, body = _post(server.url + "/topic/work/delete", {"csrf_token": server.csrf})
    assert status == 200
    assert "No memories yet" in body

    # topic page still renders (no crash) but is empty now
    status, body = _get(server.url + "/topic/work")
    assert status == 200
    assert "A fact." not in body


def test_delete_topic_without_csrf_token_is_rejected(server):
    _post(server.url + "/add", {"topic": "work", "text": "A fact.", "csrf_token": server.csrf})

    with pytest.raises(urllib.error.HTTPError) as exc_info:
        _post(server.url + "/topic/work/delete", {})
    assert exc_info.value.code == 403

    # topic should still exist
    status, body = _get(server.url + "/topic/work")
    assert "A fact." in body


def test_search_finds_matching_fact(server):
    _post(server.url + "/add", {"topic": "work", "text": "Works at Acme Corp.", "csrf_token": server.csrf})

    status, body = _get(server.url + "/search?" + urllib.parse.urlencode({"q": "Acme"}))
    assert status == 200
    assert "<mark>Acme</mark> Corp" in body
    assert "in work" in body


def test_search_with_no_matches(server):
    _post(server.url + "/add", {"topic": "work", "text": "Works at Acme Corp.", "csrf_token": server.csrf})

    status, body = _get(server.url + "/search?" + urllib.parse.urlencode({"q": "nonexistent"}))
    assert status == 200
    assert "No matches." in body


def test_search_with_empty_query(server):
    status, body = _get(server.url + "/search")
    assert status == 200
    assert "Enter a search term." in body


def test_rename_topic_moves_content_to_new_slug(server):
    _post(server.url + "/add", {"topic": "wrok", "text": "A fact.", "csrf_token": server.csrf})

    status, body = _post(
        server.url + "/topic/wrok/rename", {"new_name": "work", "csrf_token": server.csrf}
    )
    assert status == 200
    assert "A fact." in body  # landed on /topic/work, which shows it

    status, index_body = _get(server.url + "/")
    assert "wrok" not in index_body
    assert "work" in index_body


def test_rename_topic_without_csrf_token_is_rejected(server):
    _post(server.url + "/add", {"topic": "wrok", "text": "A fact.", "csrf_token": server.csrf})

    with pytest.raises(urllib.error.HTTPError) as exc_info:
        _post(server.url + "/topic/wrok/rename", {"new_name": "work"})
    assert exc_info.value.code == 403

    status, body = _get(server.url + "/topic/wrok")
    assert "A fact." in body


def test_rename_topic_onto_existing_topic_is_a_no_op(server):
    _post(server.url + "/add", {"topic": "work", "text": "Work fact.", "csrf_token": server.csrf})
    _post(server.url + "/add", {"topic": "preferences", "text": "Prefs fact.", "csrf_token": server.csrf})

    _post(server.url + "/topic/work/rename", {"new_name": "preferences", "csrf_token": server.csrf})

    status, body = _get(server.url + "/topic/work")
    assert "Work fact." in body
    status, body = _get(server.url + "/topic/preferences")
    assert "Prefs fact." in body


def test_app_serves_offline_assets_and_protects_private_pages(server):
    with urllib.request.urlopen(server.url) as page:
        assert page.headers["Cache-Control"] == "no-store"
        assert "frame-ancestors 'none'" in page.headers["Content-Security-Policy"]
        body = page.read().decode()
        for mode in ("system", "light", "dark"):
            assert f'data-mode="{mode}"' in body
    for asset in ("app.js", "app.css", "icons.svg", "favicon.svg"):
        assert _get(f"{server.url}/{asset}")[0] == 200
    request = urllib.request.Request(server.url, headers={"Host": "other.example"})
    with pytest.raises(urllib.error.HTTPError) as err:
        urllib.request.urlopen(request)
    assert err.value.code == 403


def test_add_default_topic_duplicate_and_highlight(server):
    fields = {"text": "Read <books>\nwith friends", "csrf_token": server.csrf}
    _, body = _post(server.url + "/add", fields)
    assert "Read &lt;books&gt; with friends" in body
    assert "General" in body
    _, body = _post(server.url + "/add", fields)
    assert "Already saved" in body
    assert body.count("<article ") == 1
    _, body = _get(server.url + "/search?q=%3Cbooks%3E")
    assert "<mark>&lt;books&gt;</mark>" in body


def test_edit_and_delete_one_memory_reject_stale_revision(server, tmp_path):
    import re

    fields = {"text": "One", "csrf_token": server.csrf}
    _, body = _post(server.url + "/add", fields)
    line, version = re.search(r'data-line="(\d+)" data-revision="(\w+)"', body).groups()
    edit = dict(fields, line=line, revision=version, text="Edited")
    _, body = _post(server.url + "/topic/general/edit", edit)
    assert "Edited" in body
    current = re.search(r'data-revision="(\w+)"', body)[1]
    for action in ("edit", "remove", "save", "delete"):
        with pytest.raises(urllib.error.HTTPError) as err:
            _post(server.url + "/topic/general/" + action, dict(edit, content="stale"))
        assert err.value.code == 409
    assert "Edited" in (tmp_path / "mem" / "general.md").read_text()
    _, body = _post(server.url + "/topic/general/remove", dict(edit, revision=current))
    assert "<article " not in body


def test_invalid_topic_path_does_not_write(server, tmp_path):
    with pytest.raises(urllib.error.HTTPError) as err:
        _post(server.url + "/topic/a/b/save", {"csrf_token": server.csrf, "content": "bad"})
    assert err.value.code == 404
    assert not list((tmp_path / "mem").glob("*.md"))


def test_review_import_and_share_exact_selection(server):
    from jottermem.portable.library import reference

    token = {"csrf_token": server.csrf}
    _, page = _post(server.url + "/import/preview", {
        **token, "raw": "# Topic\n- <sample>\n- Private", "topic": "Learning"
    })
    assert "&lt;sample&gt;" in page and "Private" in page
    assert "Private" not in _get(server.url + "/")[1]
    _post(server.url + "/import", {**token, "topic": "Learning", "note": "<sample>"})
    key = reference("learning", "<sample>")
    _, page = _post(server.url + "/profile/save", {**token, "name":"Tutor", "member":key})
    assert "Tutor" in page and "&lt;sample&gt;" in page and "Private" not in page
    _post(server.url + "/pin", {**token, "ref":key, "state":"1"})
    assert "&lt;sample&gt;" in _get(server.url + "/pinned")[1]
    for path in ["/pin", "/profile/start", "/import", "/profile/save", "/profile/delete", "/purge", "/restore"]:
        with pytest.raises(urllib.error.HTTPError) as exc:
            _post(server.url + path, {})
        assert exc.value.code == 403


def test_guided_first_profile(server):
    assert 'id="starter"' in _get(server.url + "/profiles/new")[1]
    fields = {"csrf_token": server.csrf, "name": "Writing", "note": "Use <examples>."}
    status, page = _post(server.url + "/profile/start", fields)
    assert status == 200 and "Use &lt;examples&gt;." in page
    assert "Copy context" in page
    page = _get(server.url + "/profiles/new")[1]
    assert 'action="/profile/save"' in page and 'href="/profiles/start"' in page
