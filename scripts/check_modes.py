"""End-to-end memory policy checks using packaged code and fictional conversations."""


def check_modes(browser, route, base):
    page = browser.new_page(viewport={"width": 360, "height": 760})
    page.set_default_timeout(5000)
    page.route(base + "**", route)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(base + "home.html")
    page.wait_for_selector("#welcome")
    assert page.is_checked('input[value="smart"]')
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.check('input[value="manual"]')
    assert page.is_hidden("#capture-options")
    page.get_by_label("ChatGPT", exact=True).check()
    page.click("#enable")
    page.wait_for_selector("#starter")
    assert page.is_hidden("#capture-help")
    page.goto(base + "settings.html")
    mode = page.locator("#sites select").first
    assert mode.input_value() == "manual"
    assert page.is_disabled("#sites input")
    evaluate = page.evaluate

    def select(name):
        mode.select_option(name)
        page.wait_for_function(
            "m => JSON.parse(localStorage.disk).modes['https://chatgpt.com'] === m",
            arg=name,
        )

    def send(text, thread="a"):
        return evaluate(
            "([text,id]) => chat({type:'sent',text,thread:id.repeat(64)})",
            [text, thread],
        )

    assert not send("I prefer short answers.")
    assert not evaluate("chat({type:'draft',text:'Continue Wander'})")
    select("smart")
    assert send("I prefer short answers.")["saved"] == 1
    assert send("I prefer short answers.")["saved"] == 0
    assert send("I prefer long answers.")["pending"] == 1
    result = send(
        "I’m building Wander. We chose Python. We finished the map. Should we hire?"
    )
    assert result["saved"] == 1 and not result.get("turn")
    assert "finished the map" in evaluate("localStorage.disk")
    assert "Should we hire" not in evaluate("localStorage.disk")
    assert evaluate("chat({type:'draft',text:'Continue Wander'})")["project"]
    assert send("I live in Paris.")["saved"] == 0
    assert "Paris" in evaluate("localStorage.session")
    assert "Paris" not in evaluate("localStorage.disk")
    assert not send("I prefer short passwords. My password is lemoncake.")["saved"]
    assert not evaluate(
        "[localStorage.disk,localStorage.session].some(x=>x.includes('lemoncake'))"
    )
    assert send("I use Rust.")["saved"] == 0
    select("automatic")
    assert "Paris" not in evaluate("localStorage.session")
    assert "Rust" not in evaluate("localStorage.disk")
    assert send("I use Rust.")["saved"] == 1
    assert send("We chose a mortgage provider.", "b")["pending"] == 1
    assert send("We finished the paperwork.", "b")["saved"] == 0
    assert "mortgage" not in evaluate("localStorage.disk")
    page.check("#sites input")
    page.wait_for_function(
        "JSON.parse(localStorage.disk).summaries['https://chatgpt.com']"
    )
    token = send("We chose Swift.", "c")["turn"]
    evaluate("""async () => {
      const note = JSON.parse(localStorage.disk).snapshots.find(n => n.text.includes('short answers'));
      await chrome.runtime.sendMessage({type:'trust',origin:'https://chatgpt.com',refs:[note]});
    }""")
    assert (
        evaluate("JSON.parse(localStorage.disk).trusted['https://chatgpt.com'].length")
        == 1
    )
    select("manual")
    assert not evaluate("JSON.parse(localStorage.disk).trusted['https://chatgpt.com']")
    assert not evaluate("chat({type:'prepare',text:'Write a story.'})")
    assert not evaluate(
        """turn => chat({type:'reply',turn,thread:'c'.repeat(64),
                         text:'I suggest trying Kotlin.'})""",
        token,
    )
    assert "Kotlin" not in evaluate("localStorage.disk")
    assert "mortgage" not in evaluate("localStorage.session")
    page.reload()
    assert mode.input_value() == "manual"
    assert not errors, errors
    page.close()
    print("Manual, Smart and Automatic capture, conflict review and revocation passed")
