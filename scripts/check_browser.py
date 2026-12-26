from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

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
    p.goto((root / "docs/index.html").as_uri())
    for theme, w in [("light", 1120), ("dark", 345)]:
        p.emulate_media(color_scheme=theme)
        p.set_viewport_size({"width": w, "height": 800})
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert "Travel" not in p.input_value("textarea")
        p.locator("label").last.click()
        assert "Travel" in p.input_value("textarea")
        p.fill("#note", "<b>Check</b>")
        p.click("form button")
        assert "<b>Check</b>" in p.input_value("textarea")
        assert p.locator("b").count() == 0
        p.click("#copy")
        print(p.inner_text("small[role=status]"))
        p.click("#reset")
    print("website", errors)
    # Chromium derives the unpacked extension ID from its absolute path on Linux.
    identifier = "".join(
        chr(97 + int(n, 16)) for n in sha256(ext.encode()).hexdigest()[:32]
    )
    p.set_viewport_size({"width": 400, "height": 580})
    p.goto("chrome-extension://" + identifier + "/popup.html")
    p.fill("#name", "Test")
    p.fill("#context", "Private\nExample")
    p.click("#save")
    p.wait_for_selector("text=Snapshot saved in this browser.")
    p.reload()
    p.wait_for_selector("#remove:enabled")
    assert p.input_value("#context") == "Private\nExample"
    p.click("#remove")
    p.wait_for_selector("text=Snapshot removed from this browser.")
    p.reload()
    assert p.input_value("#context") == ""
    print("extension persistence", errors)
    assert not errors
    code = (root / "extension/popup.js").read_text().split("async function start")[0]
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
