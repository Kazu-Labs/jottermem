from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from check_demo import check_demo
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
ext = str(root / "extension")
with sync_playwright() as pw, TemporaryDirectory() as tmp:
    c = pw.chromium.launch_persistent_context(
        tmp,
        channel="chromium",
        args=[
            "--no-sandbox",
            "--disable-extensions-except=" + ext,
            "--load-extension=" + ext,
        ],
        ignore_default_args=["--disable-extensions"],
    )
    c.set_default_timeout(8000)
    p = c.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    check_demo(p)
    p.context.clear_permissions()
    # Chromium derives the unpacked extension ID from its absolute path on Linux.
    identifier = "".join(
        chr(97 + int(n, 16)) for n in sha256(ext.encode()).hexdigest()[:32]
    )
    p.set_viewport_size({"width": 400, "height": 580})
    p.goto("chrome-extension://" + identifier + "/popup.html")
    p.wait_for_selector("#snapshots option", state="attached")
    p.fill("#name", "Test")
    p.fill("#context", "Private\nExample")
    p.click("#save")
    p.wait_for_selector("text=Memory saved.")
    p.reload()
    p.wait_for_selector("#remove:enabled")
    assert p.input_value("#context") == "Private\nExample"
    p.click("#remove")
    p.click("#remove")
    p.wait_for_selector("text=Memory removed.")
    p.reload()
    p.wait_for_selector("#snapshots option", state="attached")
    assert p.input_value("#context") == ""
    p.goto("chrome-extension://" + identifier + "/home.html")
    p.wait_for_selector("#welcome")
    assert p.is_disabled("#enable")
    p.click("nav a[href$='#memories']")
    p.wait_for_selector("#search")
    p.click("nav a[href='settings.html']")
    p.wait_for_selector("#sites select")
    assert p.locator("#sites select").count() == 3
    assert p.locator("#sites select").first.input_value() == "off"
    # Supply a temporary origin-private directory instead of a native folder prompt.
    p.evaluate("window.showDirectoryPicker = () => navigator.storage.getDirectory()")
    p.click("#create")
    p.wait_for_selector("#copyCode")
    p.reload()
    p.wait_for_selector("#copyCode")
    p.click("#now")
    p.wait_for_selector("#now:enabled")
    assert "Folder checked" in p.inner_text("#checked")
    print("extension persistence", errors)
    assert not errors
    code = (
        (root / "extension/draft.js").read_text().replace("export function", "function")
    )
    # Simulate chat editors entirely in memory. No network requests or accounts.
    p.route(
        "**/*",
        lambda route: route.fulfill(
            body="<html><body></body></html>", content_type="text/html"
        ),
    )
    for host, html in [
        ("chatgpt.com", '<textarea id="prompt-textarea">Draft</textarea>'),
        ("chatgpt.com", '<div id="prompt-textarea" contenteditable="true">Draft</div>'),
        ("claude.ai", '<div class="ProseMirror" contenteditable="true">Draft</div>'),
        (
            "gemini.google.com",
            '<rich-textarea><div contenteditable="true">Draft</div></rich-textarea>',
        ),
    ]:
        p.goto("https://" + host + "/")
        p.set_content(html)
        p.add_script_tag(content=code)
        assert p.evaluate("insertDraft(location.origin,'New note')")
        assert not p.evaluate("insertDraft('https://example.org','Secret')")
        text = p.evaluate(
            "document.querySelector('textarea')?.value || document.body.innerText"
        )
        print(host, repr(text))
        assert "Draft" in text and "New note" in text and "Secret" not in text
    p.goto("http://127.0.0.1:9876/")
    p.set_content(
        '<main><h1>Tutor</h1><dialog open id="context"><textarea>Reviewed</textarea></dialog></main>'
    )
    p.add_script_tag(content=code)
    assert p.evaluate("loadPreview()") == {"name": "Tutor", "text": "Reviewed"}
    assert not errors, errors
    c.close()
