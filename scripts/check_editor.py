from shutil import which
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright

from jottermem.portable.app import serve


def run(page, url):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(8000)
    page.goto(url)
    click = page.click
    fill = page.fill
    loc = page.locator

    def shot(name):
        print(name)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not errors, errors

    shot("empty")
    click(".start-links a")
    assert loc("#starter .primary").is_disabled()
    fill("#starter input[name=note]", "My first detail")
    assert not loc("#example").is_visible()
    assert loc("#starter .primary").is_enabled()
    page.goto(url)
    click(".profile-start")
    click("#example")
    page.set_viewport_size({"width": 340, "height": 720})
    shot("starter-mobile")
    click("#starter .primary")
    assert loc("article").count() == 3
    click("[data-open=context]")
    context = loc("#context textarea").input_value()
    assert (
        context.index("Python")
        < context.index("spreadsheets")
        < context.index("practice")
    )
    click("#context .primary")
    page.wait_for_selector("#context", state="hidden")
    assert page.evaluate("navigator.clipboard.readText()") == context
    page.set_viewport_size({"width": 1100, "height": 830})
    click('nav a[href="/topic/about-me"]')
    click("[data-open=delete]")
    click("#delete .danger")
    click('nav a[href="/"]')
    click('.sample[data-topic="Preferences"]')
    click("#composer .primary")
    assert loc("article").count() == 1
    click("[data-open=import]")
    loc("[type=file]").set_input_files(
        {
            "name": "Python.md",
            "mimeType": "text/markdown",
            "buffer": b"# Python\n- I am new to Python.\n- Start with an example.\n- Skip this.\n- Start with an example.",
        }
    )
    page.wait_for_function(
        'document.querySelector("#import-form input[name=topic]").value==="Python"'
    )
    shot("import")
    click("#import .primary")
    assert loc(".choice").count() == 3
    loc(".choice input").last.uncheck()
    click(".check-form .primary")
    assert loc("article").count() == 2
    click('nav a[href="/"]')
    loc("[data-pin]").last.click()
    page.wait_for_selector("[data-pin][aria-pressed=true]")
    shot("main")
    click("[data-open=context]")
    loc(".choice input").nth(1).uncheck()
    note = loc("#context textarea").input_value()
    assert len(note.splitlines()) == 2
    shot("share")
    click("[data-open=save-profile]")
    fill("#save-profile input[name=name]", "Coding")
    click("#save-profile .primary")
    assert loc("article").count() == 2
    shot("profile")
    click("[data-open=context]")
    click("#context .primary")
    page.wait_for_selector("#context", state="hidden")
    assert page.evaluate("navigator.clipboard.readText()") == note
    click(".actions a")
    fill(".check-form input[name=name]", "Python tutor")
    loc(".choice input:not(:checked)").first.check()
    click(".check-form .primary")
    assert loc("article").count() == 3
    click("[data-mode=dark]")
    click('nav a[href="/"]')
    click("[data-open=context]")
    shot("share-dark")
    page.set_viewport_size({"width": 360, "height": 770})
    shot("share-mobile")
    page.keyboard.press("Escape")
    shot("main-mobile")
    click("[data-open=remove]")
    click("#remove .danger")
    assert loc("article").count() == 2
    shot("undo")
    click("#toast button")
    click("#toggle")
    click('nav a[href="/"]')
    assert loc("article").count() == 3
    page.set_viewport_size({"width": 1080, "height": 820})
    click('nav a[href="/topic/python"]')
    click("[data-open=delete]")
    click("#delete .danger")
    click('footer a[href="/trash"]')
    shot("trash")
    click(".discard button")
    assert loc("article").count() == 2
    click("[data-open=connect]")
    assert '"JOTTERMEM_MEMORY_MODE": "smart"' in loc("#connect pre").inner_text()
    loc("#memory-mode").select_option("manual")
    assert '"JOTTERMEM_MEMORY_MODE": "manual"' in loc("#connect pre").inner_text()
    loc("#memory-mode").select_option("automatic")
    click("#readonly")
    click("#restrict")
    assert loc("#connect [data-copy]").is_disabled()
    click("#scope input[value=python]")
    assert '"JOTTERMEM_TOPICS": "python"' in loc("#connect pre").inner_text()
    loc("#mcp-client").select_option("codex")
    config = loc("#connect pre").text_content()
    assert "[mcp_servers.jottermem.env]" in config
    assert 'JOTTERMEM_TOPICS = "python"' in config
    assert 'JOTTERMEM_MEMORY_MODE = "automatic"' in config
    assert 'JOTTERMEM_READ_ONLY = "1"' in config
    loc("#mcp-client").select_option("cursor")
    assert "~/.cursor/mcp.json" in loc("#config-guide").inner_text()
    assert '"JOTTERMEM_TOPICS": "python"' in loc("#connect pre").inner_text()
    shot("connect")
    print("Complete", errors)
    assert not errors, errors


with (
    sync_playwright() as pw,
    TemporaryDirectory() as tmp,
    serve(tmp, port=0, open_browser=False) as server,
):
    Thread(target=server.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=which("chromium"))
    pg = b.new_page(
        viewport={"width": 1100, "height": 830},
        permissions=["clipboard-read", "clipboard-write"],
    )
    try:
        run(pg, f"http://127.0.0.1:{server.server_port}/")
    finally:
        b.close()
        server.shutdown()
