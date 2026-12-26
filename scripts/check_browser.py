from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from zipfile import ZipFile

from build_extension import build_extension
from check_demo import check_demo
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw, TemporaryDirectory() as tmp:
    # The welcome tab opens automatically on installation. Keep the demo's
    # clipboard and download checks in a separate, focused browser.
    browser = pw.chromium.launch(channel="chromium")
    try:
        page = browser.new_page()
        check_demo(page)
        output = Path(tmp)
        package = build_extension(output)
        ext = str(output / "extension")
        url = "http://127.0.0.1:3210/distribution"
        page.route(
            url, lambda route: route.fulfill(path=output / "Jottermem-demo.html")
        )
        page.goto(url)
        page.click(".get")
        assert "manifest.json" in page.inner_text("#folder-name")
        with page.expect_download() as download:
            page.click("#install .setup")
        assert download.value.path().read_bytes() == package.read_bytes()
        with ZipFile(download.value.path()) as archive:
            archive.extractall(ext)
    finally:
        browser.close()
    c = pw.chromium.launch_persistent_context(
        str(Path(tmp) / "profile"),
        channel="chromium",
        args=[
            "--no-sandbox",
            "--disable-extensions-except=" + ext,
            "--load-extension=" + ext,
        ],
        ignore_default_args=["--disable-extensions"],
    )
    c.set_default_timeout(8000)
    worker = (
        c.service_workers[0] if c.service_workers else c.wait_for_event("serviceworker")
    )
    assert worker.url.endswith("/worker.mjs"), worker.url
    base = worker.url.removesuffix("worker.mjs")
    welcome = next((page for page in c.pages if page.url == base + "home.html"), None)
    if welcome is None:
        # A newly opened page can still be at about:blank during worker startup.

        deadline = monotonic() + 8
        while welcome is None and monotonic() < deadline:
            c.pages[0].wait_for_timeout(100)
            welcome = next(
                (page for page in c.pages if page.url == base + "home.html"), None
            )
    assert welcome, "First installation did not open Home"
    welcome.wait_for_selector("#welcome")
    options = welcome.evaluate("chrome.sidePanel.getOptions({})")
    assert options["enabled"] and options["path"] == "panel.html"
    assert welcome.evaluate("typeof chrome.contextMenus.create === 'function'")
    assert welcome.is_disabled("#enable")
    welcome.click('a[href="#manual"]')
    welcome.click("#save-first")
    welcome.wait_for_selector(".saved-text")
    assert welcome.inner_text(".saved-text") == "I prefer short answers."
    assert not welcome.evaluate(
        "(async () => ((await chrome.permissions.getAll()).origins ?? []).length)()"
    )
    welcome.click("#feature .quiet")
    welcome.click("#delete")
    welcome.click("#delete")
    welcome.wait_for_selector("#starter")
    print("Downloaded extension installed, manual onboarding passed", flush=True)
    p = c.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_viewport_size({"width": 400, "height": 580})
    p.goto(base + "popup.html")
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
    p.goto(base + "home.html")
    p.wait_for_selector("#welcome")
    assert p.is_disabled("#enable")
    p.click("nav a[href$='#memories']")
    p.wait_for_selector("#search")
    p.click("nav a[href='settings.html']")
    p.wait_for_selector("#sites select")
    assert p.locator("#sites select").count() == 3
    assert p.locator("#sites select").first.input_value() == "off"
    # Supply a temporary origin-private directory instead of a native folder prompt.
    p.evaluate(
        "() => { window.showDirectoryPicker = () => navigator.storage.getDirectory(); }"
    )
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
