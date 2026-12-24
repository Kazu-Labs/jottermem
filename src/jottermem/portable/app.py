"""Loopback-only editor for a portable Markdown memory folder."""

from __future__ import annotations

import argparse
import json
import re
import secrets
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

from .format import single_line, slugify
from .mcp_server import DEFAULT_PATH, PATH_ENV
from .store import PortableStore, StaleTopic
from .views import error_page, render

DEFAULT_PORT = 8765

ASSETS = {
    "/app.css": "text/css",
    "/app.js": "text/javascript",
    "/favicon.svg": "image/svg+xml",
    "/icons.svg": "image/svg+xml",
    "/hills.svg": "image/svg+xml",
}


def topic_name(value: str) -> str:
    name = single_line(value)
    if not re.search("[a-zA-Z0-9]", name) or len(slugify(name)) > 150:
        raise ValueError("Use a short topic name with at least one English letter or number.")
    return name


def make_handler(store: PortableStore, csrf_token: str) -> type[BaseHTTPRequestHandler]:
    assets = {url: (Path(__file__).parent / "web" / url[1:]).read_bytes() for url in ASSETS}

    class Handler(BaseHTTPRequestHandler):
        server: ThreadingHTTPServer

        def log_message(self, format: str, *args: object) -> None:
            pass  # Keep private queries out of server logs.

        def _send(self, body: str | bytes, status: int = 200, mime: str = "text/html") -> None:
            data = body.encode() if isinstance(body, str) else body
            self.send_response(status)
            self.send_header("Content-Type", mime + "; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store" if mime == "text/html" else "no-cache")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; object-src 'none'; "
                "base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
            )
            self.end_headers()
            self.wfile.write(data)

        def _redirect(self, location: str, notice: str) -> None:
            self.send_response(303)
            self.send_header("Location", location + "?" + urlencode({"notice": notice}))
            self.end_headers()

        def _dispatch(self, post: bool) -> None:
            port = self.server.socket.getsockname()[1]
            if self.headers.get("Host") not in {f"127.0.0.1:{port}", f"localhost:{port}"}:
                self._send(error_page("Open the local address printed by jottermem-app."), 403)
                return
            try:
                parsed = urlparse(self.path)
                if post:
                    self._post(parsed.path)
                elif parsed.path in assets:
                    self._send(assets[parsed.path], mime=ASSETS[parsed.path])
                elif parsed.path in {"/", "/search"} or re.fullmatch(
                    r"/topic/[a-z0-9]+(?:-[a-z0-9]+)*", parsed.path
                ):
                    params = parse_qs(parsed.query)
                    self._send(render(store, csrf_token, parsed.path, params))
                else:
                    self._send(error_page("Page not found."), 404)
            except StaleTopic as exc:
                self._send(error_page(str(exc)), 409)
            except (OSError, UnicodeError, json.JSONDecodeError):
                self._send(
                    error_page("Cannot access this folder. Check permissions and index.json."), 500
                )
            except ValueError as exc:
                self._send(error_page(str(exc)), 400)

        def do_GET(self) -> None:
            self._dispatch(False)

        def do_POST(self) -> None:
            self._dispatch(True)

        def _post(self, path: str) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 <= length <= 8 * 1024 * 1024:
                self._send(error_page("Submit a form smaller than 8 MB."), 413)
                return
            raw = self.rfile.read(length).decode("utf-8")
            fields = {
                k: v[0] for k, v in parse_qs(raw, keep_blank_values=True, max_num_fields=16).items()
            }
            if not secrets.compare_digest(fields.get("csrf_token", "").encode(), csrf_token.encode()):
                self._send(error_page("This session expired. Reload the page and try again."), 403)
                return

            text = single_line(fields.get("text", ""))
            if path == "/add":
                topic = topic_name(fields.get("topic", "General"))
                if not text:
                    raise ValueError("Write a memory before saving.")
                added = store.write(topic, text)
                target = f"/topic/{slugify(topic)}" if fields.get("scoped") else "/"
                self._redirect(target, "added" if added else "duplicate")
                return

            match = re.fullmatch(
                r"/topic/([a-z0-9]+(?:-[a-z0-9]+)*)/(save|delete|rename|edit|remove)", path
            )
            if not match:
                self._send(error_page("Page not found."), 404)
                return
            slug, action = match.groups()
            target = f"/topic/{slug}"
            expected = fields.get("revision")
            if action == "save":
                if "content" not in fields:
                    raise ValueError("Missing Markdown content.")
                content = fields["content"].replace("\r\n", "\n")
                store.overwrite(slug, content, expected=expected)
                self._redirect(target, "saved")
            elif action == "delete":
                store.delete_topic(slug, expected=expected)
                self._redirect("/", "deleted")
            elif action == "rename":
                name = topic_name(fields.get("new_name", ""))
                if store.rename_topic(slug, name):
                    self._redirect(f"/topic/{slugify(name)}", "renamed")
                else:
                    self._redirect(target, "taken")
            else:
                store.change_fact(
                    slug,
                    int(fields.get("line", "-1")),
                    expected or "",
                    text if action == "edit" else None,
                )
                self._redirect(
                    target if fields.get("scoped") else "/", "saved" if action == "edit" else "removed"
                )

    return Handler


class Server(ThreadingHTTPServer):
    """`ThreadingHTTPServer` with the per-run CSRF token attached, mainly
    so callers (tests included) can read it without scraping rendered
    HTML."""

    csrf_token: str


def serve(path: str, port: int = DEFAULT_PORT, *, open_browser: bool = True) -> Server:
    store = PortableStore(path)
    csrf_token = secrets.token_urlsafe(16)
    server = Server(("127.0.0.1", port), make_handler(store, csrf_token))
    server.csrf_token = csrf_token
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"jottermem-app: browsing {store.root}")
    print(f"  -> {url}  (Ctrl+C to stop)")

    if open_browser:
        threading.Timer(0.3, lambda: webbrowser.open(url)).start()

    return server


def main() -> None:
    import os

    parser = argparse.ArgumentParser(description="Browse and edit a jottermem memory folder.")
    parser.add_argument(
        "--path",
        default=os.environ.get(PATH_ENV, DEFAULT_PATH),
        help="Memory folder (default: %(default)s)",
    )
    parser.add_argument(
        "--port", type=int, default=DEFAULT_PORT, help="Local port (default: %(default)s)"
    )
    parser.add_argument(
        "--no-browser", action="store_true", help="Print the address without opening a tab"
    )
    args = parser.parse_args()

    try:
        server = serve(args.path, port=args.port, open_browser=not args.no_browser)
    except (OSError, OverflowError) as exc:
        parser.error(f"{exc}. Check the folder and try another port with --port 8766.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
