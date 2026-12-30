"""Single-owner, single-process remote MCP for a topic-limited Markdown folder."""

from __future__ import annotations

import argparse
import os
import re
import secrets
import sys
import time
from html import escape
from typing import Any
from urllib.parse import urlsplit

from .access import MODES, Access
from .mcp_server import create_server
from .store import PortableStore


def _https(url: str) -> str:
    parts = urlsplit(url)
    if (
        parts.scheme != "https"
        or not parts.hostname
        or parts.username is not None
        or parts.fragment
        or not re.fullmatch(r"[a-z0-9.-]+(:[0-9]+)?", parts.netloc)
        or any(c in url for c in "\r\n\\*")
    ):
        raise ValueError("Use an exact HTTPS URL without credentials or fragments.")
    return url


class PersonalAuth:
    """The SDK handles discovery, client authentication, redirects and S256 PKCE.

    Admit just the configured callback. Grants are ephemeral and bounded. Stopping
    the process revokes access, including all outstanding refresh tokens.
    """

    def __init__(self, origin: str, callback: str, secret: str, access: Access):
        self.origin = origin
        self.callback = callback
        self.secret = secret
        self.access = access
        self.clients: dict[str, Any] = {}
        self.pending: dict[str, tuple[float, str, Any]] = {}
        self.codes: dict[str, Any] = {}
        self.tokens: dict[str, Any] = {}
        self.partners: dict[str, str] = {}

    async def register_client(self, client_info: Any) -> None:
        from mcp.server.auth.provider import RegistrationError

        if [str(uri) for uri in client_info.redirect_uris or []] != [self.callback]:
            raise RegistrationError("invalid_redirect_uri")
        if len(self.clients) >= 256:
            raise RegistrationError(
                "invalid_client_metadata", "Restart to reset registrations."
            )
        self.clients[client_info.client_id] = client_info

    async def get_client(self, client_id: str) -> Any:
        return self.clients.get(client_id)

    async def authorize(self, client: Any, params: Any) -> str:
        from mcp.server.auth.provider import AuthorizeError

        if str(params.redirect_uri) != self.callback:
            raise AuthorizeError("access_denied")
        if params.resource not in (None, self.origin + "/mcp"):
            raise AuthorizeError("invalid_target")
        if (params.scopes or (client.scope or "").split()) != [
            "memory"
        ] or not re.fullmatch(r"[\w-]{43}", params.code_challenge, re.ASCII):
            raise AuthorizeError("invalid_request")
        ticket = secrets.token_urlsafe(32)
        if len(self.pending) >= 128:
            del self.pending[next(iter(self.pending))]
        self.pending[ticket] = (time.time() + 300, client.client_id, params)
        return f"{self.origin}/approve/{ticket}"

    async def approve(self, request: Any) -> Any:
        from mcp.server.auth.provider import AuthorizationCode, construct_redirect_uri
        from starlette.responses import HTMLResponse, RedirectResponse

        headers = {
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'unsafe-inline'",
        }
        ticket = request.path_params["ticket"]
        pending = self.pending.get(ticket)
        if not pending or pending[0] <= time.time():
            return HTMLResponse("Expired. Reconnect from your assistant.", 400, headers)
        _, client_id, params = pending
        if request.method == "GET":
            permission = "Read" if self.access.read_only else "Read and add to"
            topics = escape(", ".join(self.access.topics or ()))
            return HTMLResponse(
                f"""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
                <title>Connect Jottermem</title>
                <style>body{{color-scheme: light dark;background:Canvas;color:CanvasText;
                font:17px/1.5 system-ui;max-width:28rem;margin:10vh auto;padding:1rem;
                overflow-wrap:anywhere}}input,button{{box-sizing:border-box;width:100%;
                padding:.8rem;font:inherit;margin:.5rem 0;border-radius:.7rem}}</style>
                <h1>Connect Jottermem?</h1><p>{permission} these topics for up to 7 days
                <strong>{topics}</strong>.</p>
                <p>Memory mode is {escape(self.access.memory_mode.title() or "Legacy")}.
                The client decides when to use tools.</p><p>Return to {escape(self.callback)}</p>
                <p>Approve only if you started this connection. The assistant can access
                all text in the topics above. Close this page to cancel.</p>
                <form method="post"><label>Owner key<input type="password" name="key"
                autocomplete="off" required></label><button>Allow access</button></form>""",
                headers=headers,
            )
        if request.headers.get("origin") != self.origin:
            return HTMLResponse("Untrusted request.", 403, headers)
        form = await request.form()
        key = form.get("key")
        if (
            not self.pending.pop(ticket, None)
            or pending[0] <= time.time()
            or not isinstance(key, str)
            or not secrets.compare_digest(key.encode(), self.secret.encode())
        ):
            return HTMLResponse("Access denied. Restart the connection.", 403, headers)
        code = secrets.token_urlsafe(32)
        self.codes = {k: c for k, c in self.codes.items() if c.expires_at > time.time()}
        self.codes[code] = AuthorizationCode(
            code=code,
            scopes=["memory"],
            expires_at=time.time() + 60,
            client_id=client_id,
            code_challenge=params.code_challenge,
            redirect_uri=params.redirect_uri,
            redirect_uri_provided_explicitly=params.redirect_uri_provided_explicitly,
            resource=self.origin + "/mcp",
            subject="owner",
        )
        target = construct_redirect_uri(self.callback, code=code, state=params.state)
        return RedirectResponse(target, 303, headers)

    async def load_authorization_code(
        self, client: Any, authorization_code: str
    ) -> Any:
        code = self.codes.get(authorization_code)
        return code if code and code.client_id == client.client_id else None

    def _issue(self, client: Any, end: int) -> Any:
        from mcp.server.auth.provider import AccessToken, RefreshToken
        from mcp.shared.auth import OAuthToken

        for key, old in list(self.tokens.items()):
            if old.expires_at <= time.time() and not isinstance(old, AccessToken):
                self.tokens.pop(key, None)
                partner = self.partners.pop(key, "")
                self.tokens.pop(partner, None)
                self.partners.pop(partner, None)
        lifetime = min(3600, end - int(time.time()))
        fields: dict[str, Any] = {
            "client_id": client.client_id,
            "scopes": ["memory"],
            "subject": "owner",
            "resource": self.origin + "/mcp",
        }
        token, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        self.tokens[token] = AccessToken(
            token=token, expires_at=int(time.time()) + lifetime, **fields
        )
        self.tokens[refresh] = RefreshToken(token=refresh, expires_at=end, **fields)
        self.partners[token] = refresh
        self.partners[refresh] = token
        return OAuthToken(
            access_token=token,
            expires_in=lifetime,
            refresh_token=refresh,
            scope="memory",
        )

    async def exchange_authorization_code(
        self, client: Any, authorization_code: Any
    ) -> Any:
        from mcp.server.auth.provider import TokenError

        if self.codes.pop(authorization_code.code, None) is not authorization_code:
            raise TokenError("invalid_grant")
        return self._issue(client, int(time.time()) + 7 * 86400)

    async def load_access_token(self, token: str) -> Any:
        from mcp.server.auth.provider import AccessToken

        item = self.tokens.get(token)
        return (
            item
            if isinstance(item, AccessToken) and (item.expires_at or 0) > time.time()
            else None
        )

    async def load_refresh_token(self, client: Any, refresh_token: str) -> Any:
        from mcp.server.auth.provider import RefreshToken

        item = self.tokens.get(refresh_token)
        if isinstance(item, RefreshToken) and item.client_id == client.client_id:
            return item
        return None

    async def exchange_refresh_token(
        self, client: Any, refresh_token: Any, scopes: list[str]
    ) -> Any:
        from mcp.server.auth.provider import TokenError

        end = refresh_token.expires_at
        if (
            self.tokens.get(refresh_token.token) is not refresh_token
            or end <= time.time()
        ):
            raise TokenError("invalid_grant")
        await self.revoke_token(refresh_token)
        return self._issue(client, end)

    async def revoke_token(self, token: Any) -> None:
        other = self.partners.pop(token.token, "")
        self.tokens.pop(token.token, None)
        self.tokens.pop(other, None)
        self.partners.pop(other, None)


def create_app(
    store: PortableStore, origin: str, callback: str, secret: str, access: Access
) -> Any:
    from mcp.server.auth.settings import (
        AuthSettings,
        ClientRegistrationOptions,
        RevocationOptions,
    )
    from mcp.server.transport_security import TransportSecuritySettings
    from starlette.middleware.trustedhost import TrustedHostMiddleware

    origin = _https(origin).rstrip("/")
    host = urlsplit(origin)
    if (
        host.path
        or host.query
        or not access.topics
        or not re.fullmatch(r"[\w-]{43,128}", secret, re.ASCII)
    ):
        raise ValueError(
            "Set an HTTPS origin, explicit topics and a random 32-byte owner key."
        )
    provider = PersonalAuth(origin, _https(callback), secret, access)
    auth = AuthSettings.model_validate(
        {
            "issuer_url": origin,
            "resource_server_url": origin + "/mcp",
            "validate_token_resource": True,
            "required_scopes": ["memory"],
            "client_registration_options": ClientRegistrationOptions(
                enabled=True, valid_scopes=["memory"], default_scopes=["memory"]
            ),
            "revocation_options": RevocationOptions(enabled=True),
        }
    )
    server = create_server(
        store, access=access, auth=auth, auth_server_provider=provider
    )
    server.custom_route("/approve/{ticket}", methods=["GET", "POST"])(provider.approve)
    app = server.streamable_http_app(
        stateless_http=True,
        json_response=True,
        transport_security=TransportSecuritySettings(
            allowed_hosts=[host.netloc], allowed_origins=[origin]
        ),
    )
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=[host.hostname or ""])
    return app


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Personal remote MCP behind your HTTPS proxy"
    )
    parser.add_argument(
        "--origin", required=True, help="Public HTTPS origin without a path"
    )
    parser.add_argument(
        "--callback", required=True, help="Assistant’s exact HTTPS OAuth redirect URI"
    )
    parser.add_argument("--topics", required=True, help="Comma-separated topic slugs")
    parser.add_argument("--folder", required=True)
    parser.add_argument(
        "--allow-write", action="store_true", help="Allow appending memories"
    )
    parser.add_argument("--memory-mode", choices=MODES, default="smart")
    parser.add_argument("--port", type=int, default=8766)
    args = parser.parse_args()
    try:
        import uvicorn

        policy = Access.parse("0" if args.allow_write else "1", args.topics, args.memory_mode)
        secret = os.environ.get("JOTTERMEM_OWNER_KEY")
        if not secret:
            if not sys.stdout.isatty():
                parser.error(
                    "Set JOTTERMEM_OWNER_KEY when running without a private terminal."
                )
            secret = secrets.token_urlsafe(32)
            print("Private owner key (enter only on your own approval page)\n" + secret)
        app = create_app(
            PortableStore(args.folder), args.origin, args.callback, secret, policy
        )
    except ImportError:
        parser.error("Install the jottermem[remote] extra.")
    except ValueError as error:
        parser.error(str(error))
    uvicorn.run(
        app, host="127.0.0.1", port=args.port, access_log=False, proxy_headers=False
    )


if __name__ == "__main__":
    main()
