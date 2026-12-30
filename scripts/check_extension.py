"""Run the popup and worker with a test Chrome API and real Chromium file handles."""

import json
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from zipfile import ZipFile

from build_extension import build_extension, package_files
from playwright.sync_api import sync_playwright

scripts = Path(__file__).resolve().parent
assets = scripts.parent / "extension"
base = "http://127.0.0.1:3200/"


def route(r):
    name = Path(urlparse(r.request.url).path).name
    if name == "api.mjs":
        return r.fulfill(
            path=scripts / "fixtures/extension.mjs",
            content_type="application/javascript",
        )
    f = assets / name
    if not f.is_file():
        return r.fulfill(status=404)
    if name.endswith(".html"):
        html = re.sub(
            r'<script type="module" src="(\w+.js)"></script>',
            r'<script type="module">import "./api.mjs"; await import("./\1");</script>',
            f.read_text(),
        )
        return r.fulfill(body=html, content_type="text/html")
    r.fulfill(
        path=f, content_type="application/javascript" if name.endswith("js") else None
    )


def transfer(source, destination):
    """Simulate the file provider copying only the sender's encrypted snapshot."""
    name, content = source.evaluate("""async () => {
      const root = await navigator.storage.getDirectory();
      const name = "jottermem-" + JSON.parse(localStorage.disk).writer + ".jms";
      const file = await (await root.getFileHandle(name)).getFile();
      return [name, Array.from(new Uint8Array(await file.arrayBuffer()))];
    }""")
    assert b"TypeScript" not in bytes(content) and b"Rust" not in bytes(content)
    destination.evaluate(
        """async ([name, data]) => {
      const root = await navigator.storage.getDirectory();
      const target = await root.getFileHandle(name, {create:true});
      const stream = await target.createWritable();
      await stream.write(Uint8Array.from(data));
      await stream.close();
    }""",
        [name, content],
    )


with TemporaryDirectory() as tmp, sync_playwright() as pw:
    with ZipFile(package_files(Path(tmp), firefox=True)) as firefox:
        manifest = json.loads(firefox.read("manifest.json"))
        assert "sidePanel" not in manifest["permissions"]
        assert manifest["sidebar_action"]["default_panel"] in firefox.namelist()
        assert manifest["background"]["scripts"] == ["worker.mjs"]
        assert b"browser.sidebarAction.open()" in firefox.read("sidebar.mjs")
    assets = Path(tmp) / "unpacked"
    with ZipFile(build_extension(Path(tmp))) as archive:
        archive.extractall(assets)
    b = pw.chromium.launch(executable_path=shutil.which("chromium"))
    p = b.new_page(
        viewport={"width": 810, "height": 1080},
        permissions=["clipboard-write", "clipboard-read"],
    )
    p.set_default_timeout(3800)
    p.route(base + "**", route)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda e: print(e.type, e.text) if e.type == "error" else None)
    p.goto(base + "settings.html")
    p.wait_for_selector("#sites select")
    sel = p.locator("#sites select").first
    sel.select_option("review")
    p.wait_for_function("localStorage.disk?.includes('review')")
    p.evaluate("chat({type:'sent',text:'I prefer TypeScript. I use Python.'})")
    assert "TypeScript" not in p.evaluate("localStorage.disk")
    p.goto(base + "popup.html")
    p.set_viewport_size({"width": 386, "height": 599})
    p.wait_for_selector("#review")
    p.fill("#context", "I prefer TypeScript for web apps.")
    p.click("#save")
    p.wait_for_function("document.querySelector('#context').value.includes('Python')")
    p.click("#ignore")
    p.wait_for_selector("#review", state="hidden")
    assert not p.evaluate("localStorage.disk.includes('Python')")
    p.evaluate("chat({type:'draft',text:'Help me write an app in TypeScript'})")
    assert "Help me" not in p.evaluate("localStorage.session")
    p.emulate_media(color_scheme="dark")
    p.reload()
    p.wait_for_selector("#related")
    p.set_viewport_size({"width": 810, "height": 1100})
    p.goto(base + "settings.html")
    p.wait_for_selector("#sites select")
    p.click("#create")
    p.wait_for_selector("#copyCode")
    p.click("#copyCode")
    p.wait_for_selector("text=Code copied", timeout=3000)
    code = p.evaluate("navigator.clipboard.readText()")
    assert len(code) == 43
    sel.select_option("automatic")
    p.wait_for_function("localStorage.disk.includes('auto')")
    p.evaluate("chat({type:'sent',text:'I use Rust.'})")
    p.evaluate("chat({type:'sent',text:'I use Rust.'})")
    p.evaluate("chat({type:'sent',text:'I like coffee.'},'https://other.example')")
    # Ensure the worker can finish a local sync on its real scheduled path.
    p.evaluate("chrome.alarms.onAlarm.emit({name:'sync'})")
    p.click("#now")
    p.wait_for_selector("#now:enabled")
    assert p.evaluate("JSON.parse(localStorage.disk).snapshots.length") == 2
    assert not p.evaluate("localStorage.disk.includes('coffee')")
    second = b.new_page()
    second.on("pageerror", lambda e: errors.append(str(e)))
    second.set_default_timeout(5000)
    second.route(base + "**", route)
    second.goto(base + "settings.html")
    second.wait_for_selector("#sites select")
    transfer(p, second)
    second.click("#join")
    second.fill("#code", code)
    second.click("#connect")
    second.wait_for_selector("#copyCode")
    second.goto(base + "popup.html")
    second.wait_for_selector("option:nth-child(3)", state="attached")
    assert "TypeScript" in second.inner_text(
        "#snapshots"
    ) and "Rust" in second.inner_text("#snapshots")
    second.fill("#name", "Food")
    second.fill("#context", "I'm vegetarian.")
    second.click("#save")
    second.wait_for_selector("text=Memory saved.")
    # A list request is queued after the save-triggered exchange.
    second.evaluate("chrome.runtime.sendMessage({type:'list'})")
    transfer(second, p)
    p.evaluate("chrome.alarms.onAlarm.emit({name:'sync'})")
    p.wait_for_function("localStorage.disk.includes('vegetarian')")
    second.click("#remove")
    second.click("#remove")
    second.wait_for_selector("text=Memory removed.")
    second.evaluate("chrome.runtime.sendMessage({type:'list'})")
    transfer(second, p)
    p.evaluate("chrome.alarms.onAlarm.emit({name:'sync'})")
    p.wait_for_function("!localStorage.disk.includes('vegetarian')")
    p.on("dialog", lambda d: d.accept())
    p.click("#off")
    p.wait_for_selector("#join")
    assert (
        p.evaluate(
            "JSON.parse(localStorage.disk).snapshots.filter(n=>!n.deleted).length"
        )
        == 2
    )
    assert not errors, errors
    print(
        "Review, edit, ignore, recall, automatic save, deduplication, origin checks, bidirectional encrypted sync and deletion passed"
    )
    from check_modes import check_modes

    check_modes(b, route, base)

    from check_link import check_link

    check_link(b, route)
    from check_summary import check_summary

    check_summary(b, route, base)
    from check_workspace import check_workspace

    check_workspace(b, route, base)
    from check_onboarding import check_onboarding

    check_onboarding(b, route, base)
    from check_panel import check_panel

    check_panel(b, route, base)
    from check_continuity import check_continuity

    check_continuity(b, route, base)
    b.close()
