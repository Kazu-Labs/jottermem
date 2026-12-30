"""Exercise chat handoff in Chromium using simulated site and extension APIs."""


def check_summary(browser, route, base):
    p = browser.new_page(viewport={"width": 630, "height": 900})
    p.set_default_timeout(4500)
    p.route(base + "**", route)
    errors = []
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.goto(base + "settings.html")
    p.wait_for_selector("#sites select")
    box = p.get_by_label("ChatGPT summaries")
    assert box.is_disabled()
    mode = p.locator("#sites select").first
    mode.select_option("review")
    p.wait_for_function("localStorage.disk?.includes('review')")

    def turn(text, thread="a", reply=None, stable=""):
        return p.evaluate(
            "msg=>chat(msg)",
            {
                "type": "reply" if reply else "sent",
                "turn": reply,
                "text": text,
                "thread": thread * 64,
                "stable": stable * 64,
            },
        )

    def saved():
        return p.evaluate(
            "JSON.parse(localStorage.disk).snapshots.filter(s=>!s.deleted)"
        )

    assert not turn("We picked Rust.").get("turn")
    box.check()
    p.locator("#sites select").nth(1).select_option("review")
    p.wait_for_function("localStorage.disk.includes('claude.ai')")
    p.goto(base + "popup.html")
    p.wait_for_selector("#snapshots option", state="attached")
    assert not turn("We chose PHP. My password is abc.").get("turn")
    token = turn("We decided to drop the prototype.")["turn"]
    p.reload()
    p.click("#ignore")
    p.wait_for_selector("#review", state="hidden")
    turn("I suggest using Rust.", reply=token)
    assert not p.evaluate("localStorage.session?.includes('Rust')")
    token = turn(
        "I'm building a travel app called Wander. We decided to use Next.js.",
        thread="d",
    )["turn"]
    turn("I recommend the wrong app.", thread="b", reply=token)
    turn(
        "We decided to use Java. I suggest testing on mobile.",
        thread="d",
        reply=token,
        stable="a",
    )
    turn("I suggest a duplicate.", reply=token)
    turn("We finished the map. Should we support offline maps?")
    assert "Wander" not in p.evaluate("localStorage.disk")
    p.set_viewport_size({"width": 386, "height": 599})
    p.reload()
    p.wait_for_selector("text=Review summary")
    summary = p.input_value("#context")
    assert all(
        s in summary
        for s in (
            "Wander",
            "Next.js",
            "Progress",
            "Open question",
            "ChatGPT suggested",
            "mobile",
        )
    )
    assert all(
        s not in summary
        for s in ("prototype", "wrong app", "duplicate", "Java", "Rust")
    )
    p.click("#save")
    p.wait_for_selector("#review", state="hidden")
    (note,) = saved()
    assert note["text"] == summary
    turn("Next, test offline mode.")
    p.reload()
    p.click("text=Update summary")
    p.wait_for_selector("#review", state="hidden")
    (updated,) = saved()
    assert updated["id"] == note["id"] and "offline mode" in updated["text"]

    # Search from a Claude draft. Supply a synthetic Claude document to
    # the same isolated insert function Chrome would run in the active tab.
    p.evaluate("chat({type:'draft',text:'Continue Wander'},'https://claude.ai')")
    p.add_init_script("window.editorURL='https://claude.ai/chat/wander'")
    p.emulate_media(color_scheme="dark")
    p.reload()
    p.wait_for_selector("#related")
    p.evaluate("""() => {
      document.body.insertAdjacentHTML('beforeend','<div contenteditable="true" class="ProseMirror">Continue Wander</div>');
      window.sent = false;
      for (const event of ["submit", "keydown"]) document.addEventListener(event, () => sent=true);
      chrome.scripting.executeScript = async ({func, args}) => {
        const run = new Function("location", "return (" + func.toString() + ")")(new URL(window.editorURL));
        return [{result: run(...args)}];
      };
    }""")
    assert p.inner_text(".ProseMirror") == "Continue Wander"
    p.click("#insert")
    p.wait_for_selector("text=Added to the draft", state="attached")
    draft = p.inner_text(".ProseMirror")
    assert draft.startswith("Continue Wander") and "Next.js" in draft
    assert "offline mode" in draft and not p.evaluate("sent")
    p.goto(base + "settings.html")
    p.wait_for_selector("#sites select")
    turn("We finished an unapproved feature.")
    mode.select_option("automatic")
    p.wait_for_function("localStorage.disk.includes('auto')")
    turn("We finished the itinerary.")
    token = turn("We chose Rust.", thread="e")["turn"]
    turn("Sounds good.", thread="e", reply=token, stable="b")
    p.reload()
    p.wait_for_selector("#sites select")
    turn("We finished the compiler.", thread="b")
    other, wander = saved()
    assert (
        "Wander" not in other["text"]
        and "Rust" in other["text"]
        and "compiler" in other["text"]
    )
    assert "itinerary" in wander["text"] and "unapproved" not in wander["text"]
    assert "error" not in p.evaluate(
        "n=>chrome.runtime.sendMessage({...n,type:'save',text:'Edited by hand'})",
        wander,
    )
    turn("We finished onboarding.")
    assert len(saved()) == 2 and saved()[0]["text"] == "Edited by hand"
    p.evaluate("n=>chrome.runtime.sendMessage({...n,type:'remove'})", other)
    turn("We finished testing.", thread="b")
    assert len(saved()) == 1
    token = turn("We chose Astro.", thread="c")["turn"]
    box.uncheck()
    p.wait_for_function(
        "!JSON.parse(localStorage.disk).summaries['https://chatgpt.com']"
    )
    turn("I recommend changing this.", thread="c", reply=token)
    assert "recommend" not in saved()[0]["text"]
    assert not errors, errors
    p.close()
    print(
        "Summary review, handoff into Claude draft, isolation, auto-save, manual overrides and revocation passed"
    )
