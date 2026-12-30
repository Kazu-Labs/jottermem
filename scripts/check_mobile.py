"""Exercise the actual packaged UI with in-memory stand-ins for both native bridges."""

import subprocess
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]

DEVICE = """
window.files = {};
window.writes = 0;
window.sharedText = null;
window.offline = false;
function nativeCall({action, value}) {
  if (offline && ['list','read','write'].includes(action)) throw Error("Offline");
  switch (action) {
    case 'load': return localStorage.getItem("phone");
    case 'save': return localStorage.setItem("phone", value.json);
    case 'copy': window.copied = value.text; break;
    case 'inbox': return sharedText;
    case 'dismiss': if (sharedText.id === value.id) window.sharedText = null; break;
    case 'pick': return 'mock folder';
    case 'list': return Object.keys(files);
    case 'read': return files[value.name];
    case 'write': files[value.name] = value.data; writes++; break;
    case 'release': window.released = true; break;
    default: throw Error(action);
  }
}
if (window.platform === 'apple') {
  window.webkit = {messageHandlers: {jotter: {postMessage: async m => nativeCall(m)}}};
} else {
  window.Jotter = {send(json) {
    const m = JSON.parse(json);
    try { window.receive(m.id, nativeCall(m)); }
    catch (e) { window.receive(m.id, null, e.message); }
  }};
}
"""

# A second writer, using the desktop extension's FileSystemDirectoryHandle interface.
DESKTOP = """
async () => {
  window.secret = pairingCode();
  const writer = crypto.randomUUID();
  const folder = {
    queryPermission: async () => "granted",
    async *entries() {
      for (const [name, data] of Object.entries(files)) {
        yield [name, {kind:'file', getFile:async () => new Blob([Uint8Array.from(atob(data), c=>c.charCodeAt(0))])}];
      }
    },
    async getFileHandle(name) {
      return { createWritable: async () => ({
        async write(blob) { files[name] = btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))); },
        async close() {}, async abort() {},
      }) };
    }
  };
  window.desktop = (notes=[]) => exchange({folder,code:secret}, writer, notes);
  return desktop([{writer,id:crypto.randomUUID(),name:"Work",text:"Publish on Friday",version:1}]);
}
"""


def check(page, url, platform):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(4000)
    page.add_init_script(f"window.platform='{platform}';" + DEVICE)
    page.goto(url)
    loc = page.locator
    click = page.click
    click("#example")
    click("#save")
    click("#notes button:last-child")
    assert "Kyoto" in page.evaluate("window.copied")
    page.reload()
    expect(loc("#notes article")).to_have_count(1)
    page.evaluate("""async () => {
      window.sharedText = {id:'inbox-id', text:'<b>Shared text</b>'};
      return window.resumeApp();
    }""")
    expect(loc("#editTitle")).to_have_text("Review shared text")
    expect(loc("#notes article")).to_have_count(1)
    page.fill("#topic", "Travel")
    click("#save")
    expect(loc("#notes article")).to_have_count(2)
    assert page.evaluate("window.sharedText") is None
    assert not loc("#notes b").count()
    click("#select")
    for button in loc("#notes button:last-child").all():
        button.click()
    click("#add")
    assert "Kyoto" in loc("#draft").input_value()
    page.fill("#draft", "Only this")
    click("#copyAll")
    assert page.evaluate("window.copied") == "Only this"
    page.evaluate(DESKTOP)
    click("#connect")
    page.fill("#code", "a" * 43)
    click("#join")
    expect(loc("#notice")).to_contain_text("Cannot unlock")
    assert page.evaluate("window.writes") == 0
    page.fill("#code", page.evaluate("window.secret"))
    click("#join")
    expect(loc("#notes article")).to_have_count(3)
    assert page.evaluate("window.writes") == 1
    assert page.evaluate("Object.values(files).every(x => !atob(x).includes('Kyoto'))")
    assert len(page.evaluate("desktop()")) == 3
    page.fill("#search", "publish")
    expect(loc("#notes article")).to_have_count(1)
    page.evaluate("window.offline = true")
    click("#notes .edit")
    page.fill("#text", "Publish on Sunday")
    click("#save")
    expect(loc("#warning")).to_contain_text("Sync paused")
    page.evaluate("window.offline = false")
    page.evaluate("window.resumeApp()")
    expect(loc("#warning")).to_be_empty()
    assert any(n["text"] == "Publish on Sunday" for n in page.evaluate("desktop()"))
    page.fill("#search", "Sunday")
    click("#notes .edit")
    click("#remove")
    click("#delete")
    page.evaluate("queue")
    assert sum(n.get("deleted", False) for n in page.evaluate("desktop()")) == 1
    click("#connect")
    click("#stop")
    page.evaluate("queue")
    assert page.evaluate("window.released && !JSON.parse(localStorage.phone).code")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    print(platform, "passed")


if __name__ == "__main__":
    subprocess.run([sys.executable, ROOT / "mobile/build.py"], check=True)
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT / "mobile/build"))
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), handler) as server,
        sync_playwright() as p,
    ):
        Thread(target=server.serve_forever, daemon=True).start()
        browser = p.chromium.launch(executable_path=which("chromium"))
        for platform, width, theme in [
            ("apple", 390, "light"),
            ("android", 320, "dark"),
        ]:
            tab = browser.new_page(
                viewport={"width": width, "height": 720}, color_scheme=theme
            )
            check(tab, f"http://127.0.0.1:{server.server_port}/index.html", platform)
        browser.close()
        server.shutdown()
