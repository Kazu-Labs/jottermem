"""First handoff checks with simulated chat sites and a real extension worker module."""


def check_onboarding(browser, route, base, shots=None):
    errors = []

    def start():
        page = browser.new_page(
            viewport={"width": 1100, "height": 820},
            permissions=["clipboard-read", "clipboard-write"],
        )
        page.set_default_timeout(4500)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.route(base + "**", route)
        page.goto(base + "home.html")
        page.wait_for_selector("#welcome")
        page.evaluate("""() => {
          window.grants = [];
          chrome.permissions.request = async ({origins}) => { grants.push(origins); return true; };
        }""")
        return page

    def shot(name):
        if shots:
            p.mouse.move(0, 0)
            p.screenshot(path=shots / (name + ".png"), full_page=True)

    p = start()
    shot("welcome")
    p.click('a[href="#manual"]')
    p.wait_for_selector("#starter-text")
    p.fill("#starter-text", "I like simple examples.")
    p.click("#save-first")
    p.wait_for_selector(".saved-text")
    p.get_by_text("Copy draft", exact=True).click()
    assert p.evaluate("navigator.clipboard.readText()") == "I like simple examples."
    assert p.evaluate("grants") == []
    assert not p.evaluate("JSON.parse(localStorage.disk).modes")
    p.reload()
    p.wait_for_selector(".saved-text")
    assert p.is_hidden("#starter") and "simple examples" in p.inner_text("#feature")
    p.close()

    p = start()
    p.get_by_label("ChatGPT", exact=True).check()
    p.get_by_label("Claude", exact=True).check()
    p.click("#enable")
    p.wait_for_selector("#starter-text")
    assert p.evaluate("grants") == [["https://chatgpt.com/*", "https://claude.ai/*"]]
    shot("starter")
    p.click("#save-first")
    p.wait_for_selector(".saved-text")
    assert p.inner_text(".saved-text") == "I prefer short answers."
    assert p.is_visible("text=Continue in Claude")
    assert p.is_hidden("#starter")
    p.close()

    p = start()
    p.get_by_label("ChatGPT", exact=True).check()
    p.check("#ask-first")
    p.click("#enable")
    p.wait_for_selector("#starter-text")
    p.click("#capture-help summary")
    p.click("#copy-example")
    assert p.evaluate("navigator.clipboard.readText()") == "I prefer short answers."
    p.evaluate("chat({type:'sent', text:'I prefer short answers.'})")
    p.goto(base + "popup.html")
    p.wait_for_selector("#review")
    p.click("#save")
    p.wait_for_selector("text=Memory saved.")
    p.goto(base + "home.html")
    p.wait_for_selector(".saved-text")
    assert p.is_visible("text=New ChatGPT draft") and p.is_hidden("#starter")
    assert p.is_visible("text=Connect Gemini")
    shot("one-site")
    p.evaluate("chrome.permissions.request=async()=>false")
    p.get_by_text("Connect Claude", exact=True).click()
    p.wait_for_selector("text=Site access was declined")
    assert p.evaluate("JSON.parse(localStorage.disk).modes") == {
        "https://chatgpt.com": "review"
    }
    p.evaluate("""() => {
      window.grants=[];
      chrome.permissions.request = async ({origins}) => { grants.push(origins); return true; };
      chrome.tabs.create = async () => { window.opened = true; };
    }""")
    p.get_by_text("Connect Claude", exact=True).click()
    p.wait_for_selector("text=Continue in Claude")
    assert not p.evaluate("!!window.opened")
    assert p.evaluate("grants") == [["https://claude.ai/*"]]
    assert (
        p.evaluate("JSON.parse(localStorage.disk).modes['https://claude.ai']")
        == "review"
    )
    assert not p.evaluate(
        "JSON.parse(localStorage.disk).summaries['https://claude.ai']"
    )
    assert p.is_hidden("text=Continue in ChatGPT")
    shot("ready")
    p.emulate_media(color_scheme="dark")
    p.set_viewport_size({"width": 360, "height": 740})
    assert p.evaluate("document.body.scrollWidth<=innerWidth")
    shot("ready-dark")
    p.close()

    p = start()
    p.get_by_label("ChatGPT", exact=True).check()
    p.check("#ask-first")
    p.check("#summarize")
    p.click("#enable")
    p.wait_for_selector("#starter")
    p.click("#capture-help summary")
    message = p.inner_text("#sample")
    token = p.evaluate("text=>chat({type:'sent',text,thread:'a'.repeat(64)})", message)[
        "turn"
    ]
    p.goto(base + "popup.html")
    p.set_viewport_size({"width": 386, "height": 599})
    p.wait_for_selector("text=Review summary")
    p.fill("#context", "My unsaved edit")
    p.evaluate(
        "turn=>chat({type:'reply',turn,thread:'a'.repeat(64),text:'I suggest testing offline maps.'})",
        token,
    )
    p.click("#save")
    p.wait_for_selector("#review-update")
    assert not p.evaluate("JSON.parse(localStorage.disk).snapshots.length")
    p.click("#review-update")
    p.wait_for_selector("#previous")
    assert "testing offline maps" in p.input_value("#context")
    assert "My unsaved edit" == p.input_value("#previous textarea")
    assert not p.evaluate("JSON.parse(localStorage.disk).snapshots.length")
    p.click("#save")
    p.wait_for_selector("text=Memory saved.")
    p.goto(base + "home.html")
    p.set_viewport_size({"width": 1100, "height": 880})
    p.wait_for_selector("text=Choose details")
    assert p.is_visible("text=Connect Claude") and p.is_visible(
        "text=New ChatGPT draft"
    )
    shot("summary")
    p.click("text=Choose details")
    p.wait_for_selector("#recap[open]")
    p.get_by_label("Progress — We finished the map.", exact=False).uncheck()
    p.locator("#recap-actions").get_by_text("Copy draft").click()
    draft = p.evaluate("navigator.clipboard.readText()")
    assert draft == p.inner_text("#draft-preview") and "Wander" in draft
    assert "finished the map" not in draft
    shot("choose")
    p.click("#close-recap")
    p.evaluate("chat({type:'sent', text:'I prefer short answers.'})")
    p.goto(base + "popup.html")
    p.wait_for_selector("#review")
    p.evaluate("localStorage.removeItem('session')")
    p.click("#save")
    p.click("#review-update")
    p.wait_for_selector("text=This suggestion expired")
    assert p.is_visible("#copy") and p.is_hidden("#save")
    assert len(p.evaluate("JSON.parse(localStorage.disk).snapshots")) == 1
    p.close()
    assert not errors, errors
    print(
        "Manual notes, first save, site grants, suggestion refresh and single-chat recap passed"
    )
