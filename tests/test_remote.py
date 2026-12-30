import base64
import hashlib
import sys
from urllib.parse import parse_qs, urlsplit

import pytest

if sys.version_info < (3, 11):
    pytest.skip("remote MCP needs Python 3.11+", allow_module_level=True)
pytest.importorskip("mcp")
from starlette.testclient import TestClient

from jottermem.portable.remote import Access, PortableStore, create_app

ORIGIN = "https://notes.example.com"
CALLBACK = "https://assistant.example.com/callback"
SECRET = "local-test-" * 4
VERIFIER = "a" * 64
CHALLENGE = (
    base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest())
    .decode()
    .rstrip("=")
)


def register(client):
    response = client.post(
        "/register",
        json={
            "redirect_uris": [CALLBACK],
            "token_endpoint_auth_method": "none",
            "grant_types": ["authorization_code", "refresh_token"],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["client_id"]


def approve(client, cid, **overrides):
    params = {
        "client_id": cid,
        "state": "opaque",
        "response_type": "code",
        "redirect_uri": CALLBACK,
        "resource": ORIGIN + "/mcp",
        "code_challenge": CHALLENGE,
        "code_challenge_method": "S256",
    }
    return client.get("/authorize", params={**params, **overrides}).headers["location"]


def connect(client, cid):
    approval = approve(client, cid)
    page = client.get(approval)
    assert (
        page.status_code == 200 and "travel" in page.text and SECRET not in page.text
    ), (approval, page.text)
    granted = client.post(approval, data={"key": SECRET}, headers={"origin": ORIGIN})
    assert granted.status_code == 303, granted.text
    params = parse_qs(urlsplit(granted.headers["location"]).query)
    assert params["state"] == ["opaque"]
    token = {
        "grant_type": "authorization_code",
        "code": params["code"][0],
        "client_id": cid,
        "code_verifier": VERIFIER,
        "redirect_uri": CALLBACK,
        "resource": ORIGIN + "/mcp",
    }
    assert (
        client.post("/token", data={**token, "code_verifier": "b" * 64}).status_code
        == 400
    )
    response = client.post("/token", data=token)
    assert response.status_code == 200, response.text
    assert client.post("/token", data=token).status_code == 400
    return response.json()


def rpc(client, token, method="tools/list", params=None):
    return client.post(
        "/mcp",
        headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/json, text/event-stream",
            "MCP-Protocol-Version": "2025-11-25",
        },
        json={"jsonrpc": "2.0", "method": method, "params": params or {}, "id": 1},
    )


@pytest.mark.parametrize("write", [False, True])
def test_remote_grants_and_tools(tmp_path, write):
    store = PortableStore(tmp_path)
    store.write("Travel", "Visit Kyoto")
    store.write("Private", "Visit a doctor")
    app = create_app(store, ORIGIN, CALLBACK, SECRET, Access(not write, ("travel",), "automatic"))
    with TestClient(app, base_url=ORIGIN, follow_redirects=False) as client:
        assert rpc(client, "unknown").status_code == 401
        metadata = client.get("/.well-known/oauth-protected-resource/mcp").json()
        assert metadata["resource"] == ORIGIN + "/mcp"
        assert (
            client.get("/.well-known/oauth-authorization-server").json()["issuer"]
            == ORIGIN
        )
        cid = register(client)
        pair = connect(client, cid)
        token = pair["access_token"]
        listing = rpc(client, token)
        assert listing.status_code == 200, listing.text
        tools = {t["name"] for t in listing.json()["result"]["tools"]}
        assert ("write_memory" in tools) == write

        def call(name, **args):
            return rpc(client, token, "tools/call", {"name": name, "arguments": args})

        assert "suggest_context" in tools
        context = call("suggest_context", query="Visit")
        assert "Kyoto" in context.text and "doctor" not in context.text
        result = call("search_memory", query="Visit")
        assert "Kyoto" in result.text and "doctor" not in result.text
        assert "Private" not in call("list_memory").text
        assert call("read_memory", topic="private").json()["result"]["isError"]
        call("write_memory", topic="travel", text="Book hotel")
        assert ("Book hotel" in store.read("travel")) == write
        call("write_memory", topic="private", text="No access")
        assert "No access" not in store.read("private")
        refresh = {
            "client_id": cid,
            "grant_type": "refresh_token",
            "refresh_token": pair["refresh_token"],
        }
        renewed = client.post("/token", data=refresh)
        assert renewed.status_code == 200, renewed.text
        assert rpc(client, token).status_code == 401
        assert client.post("/token", data=refresh).status_code == 400
        new = renewed.json()
        assert rpc(client, new["access_token"]).status_code == 200
        client.post("/revoke", data={"token": new["refresh_token"], "client_id": cid})
        assert rpc(client, new["access_token"]).status_code == 401


def test_approval_is_required(tmp_path):
    store = PortableStore(tmp_path)
    policy = Access(True, ("travel",))
    for config in [
        ("http://notes.example.com", CALLBACK, SECRET, policy),
        (ORIGIN, CALLBACK, SECRET, Access()),
        (ORIGIN, CALLBACK, "weak", policy),
    ]:
        with pytest.raises(ValueError):
            create_app(store, *config)
    app = create_app(store, ORIGIN, CALLBACK, SECRET, policy)
    with TestClient(app, base_url=ORIGIN, follow_redirects=False) as client:
        assert (
            client.post(
                "/register", json={"redirect_uris": ["https://wrong.example.com/"]}
            ).status_code
            == 400
        )
        cid = register(client)
        assert "invalid_target" in approve(
            client, cid, resource="https://wrong.example.com"
        )
        approval = approve(client, cid)
        assert client.post(approval, data={"key": SECRET}).status_code == 403
        assert (
            client.post(
                approval, data={"key": "wrong"}, headers={"origin": ORIGIN}
            ).status_code
            == 403
        )
        assert (
            client.post(
                approval, data={"key": SECRET}, headers={"origin": ORIGIN}
            ).status_code
            == 400
        )
