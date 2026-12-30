"""Exercise the built extension with fictional data and simulated chat permissions."""

from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile


def check_continuity(browser, route, base, shots=None):
    page = browser.new_page(
        viewport={"width": 1100, "height": 850},
        permissions=["clipboard-read", "clipboard-write"],
    )
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route(base + "**", route)
    page.set_default_timeout(5000)
    page.add_init_script("window.editorURL='https://chatgpt.com/'")
    click = page.click
    ev = page.evaluate
    wait = page.wait_for_selector

    def shot(name):
        if shots:
            page.mouse.move(1, 1)
            page.screenshot(path=shots / (name + ".png"), full_page=True)

    page.goto(base + "home.html")
    wait("#welcome")
    shot("welcome")
    click("#try")
    assert "$200" not in page.inner_text("#example-preview")
    page.locator("#trial input").last.check()
    click("#example-next")
    assert "$200" in page.inner_text("#example-reply")
    assert not ev("JSON.parse(localStorage.disk).snapshots.length")
    click("#end-trial")
    page.get_by_label("ChatGPT", exact=True).check()
    click("#enable")
    wait("#starter")
    page.goto(base + "library.html")
    wait("#choose")
    page.check("#auto-backup")
    page.wait_for_function("!document.querySelector('#copy-key').disabled")
    buf = BytesIO()
    with ZipFile(buf, "w", ZIP_DEFLATED) as z:
        z.writestr(
            "notes/Writing.md",
            "# Style\nI prefer short answers.\nI like black coffee.\nMy password is confidential.",
        )
        z.writestr(
            "conversations.json",
            '[{"chat_messages":[{"sender":"human","text":"I’m building Wander. We chose SQLite. We finished the map."},{"sender":"assistant","text":"I prefer coffee."}]}]',
        )
    page.set_input_files(
        "#files",
        {"name": "notes.zip", "mimeType": "application/zip", "buffer": buf.getvalue()},
    )
    wait("#import-review")
    assert "confidential" not in page.inner_text("#import-review") and page.is_disabled(
        "#save"
    )
    assert page.locator("#candidates input").count() == 3
    click("#select")
    page.get_by_label("I like black coffee.", exact=False).uncheck()
    shot("import")
    click("#save")
    wait("text=2 memories added")
    assert "black coffee" not in ev("localStorage.disk")
    click("#previous summary")
    wait("#versions button")
    with page.expect_download() as downloaded:
        click("#download")
    click("#copy-key")
    wait("text=Recovery code copied")
    code = ev("navigator.clipboard.readText()")
    data = downloaded.value.path().read_bytes()
    assert b"SQLite" not in data and len(code) == 43
    page.goto(base + "settings.html")
    wait("#sites select")
    click("#automatic summary")
    page.check("#grants input")
    click("#grants button")
    wait("text=Enabled for new")
    ev("""() => {
       document.body.insertAdjacentHTML('beforeend','<textarea id="prompt-textarea"></textarea>');
       window.sends=0;
       document.addEventListener("submit",()=>sends++);
       chrome.scripting.executeScript=async({func,args})=>{
        const run=new Function("location","return ("+func.toString()+")")(new URL(editorURL));
        return [{result:run(...args)}];
       };
    }""")
    prompt = "Explain photosynthesis."
    page.fill("#prompt-textarea", prompt)
    page.locator("#prompt-textarea").press("End")
    send = """text=>new Promise(resolve=>chrome.runtime.onMessage.listeners[0]({type:"prepare",text},{id:"test",origin:"https://chatgpt.com",url:editorURL,tab:{id:2,url:editorURL,active:true},frameId:0},resolve))"""
    assert not ev(send, "Other text that changed.")
    assert ev(send, prompt)["prepared"]
    assert (
        page.input_value("#prompt-textarea").strip()
        == prompt + "\n\nI prefer short answers."
    )
    assert not ev(send, prompt) and not ev("sends")
    click("#create")
    click("#show-qr")
    wait("#qr-code")
    qr = page.locator("#qr-code").screenshot()
    click("#end-qr")
    click("#copyCode")
    wait("text=Code copied. Keep it private.")
    key = ev("navigator.clipboard.readText()")
    page.on("dialog", lambda dialog: dialog.accept())
    click("#off")
    click("#join")
    page.set_input_files(
        "#qr-file", {"name": "qr.png", "mimeType": "image/png", "buffer": qr}
    )
    page.wait_for_function("document.querySelector('#code').value.length===43")
    assert page.input_value("#code") == key
    page.goto(base + "home.html")
    wait("#feature h2")
    page.emulate_media(color_scheme="dark")
    shot("workspace")
    page.keyboard.press("/")
    wait("#search")
    page.select_option("#kind", "Preferences")
    assert page.locator("#results button").count() == 1
    click("#results button")
    click("#delete")
    click("#delete")
    wait("text=Memory removed.")
    page.goto(base + "library.html")
    click("#from-disk summary")
    page.fill("#recovery-code", code)
    page.set_input_files(
        "#file-backup",
        {"name": "notes.jmb", "mimeType": "application/octet-stream", "buffer": data},
    )
    wait("#import-review")
    assert page.locator("#candidates input").count() == 1
    assert page.is_disabled("#save")
    click("#select")
    click("#save")
    wait("text=1 memory added")
    assert (
        ev("JSON.parse(localStorage.disk).snapshots.filter(n=>!n.deleted).length") == 2
    )
    page.goto(base + "settings.html")
    wait("#sites select")
    click("#automatic summary")
    wait("#grants input")
    assert not page.is_checked("#grants input"), "Restore must not reactivate a grant"
    page.goto(base + "library.html")
    click("#previous summary")
    click("#erase")
    page.wait_for_function("document.querySelector('#copy-key').disabled")
    assert not page.is_checked("#auto-backup")
    page.set_viewport_size({"width": 340, "height": 760})
    for path in ["settings.html", "home.html", "home.html#memories", "library.html"]:
        page.goto(base + path)
        wait(".bar")
        assert ev("document.documentElement.scrollWidth<=innerWidth"), path
    assert not errors, errors
    page.close()
    print(
        "Guided handoff, selective ZIP import, approved insertion, QR pairing, encrypted backup and restore passed"
    )
