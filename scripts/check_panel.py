"""Exercise the packaged side panel with synthetic sites and trusted extension APIs."""


def check_panel(browser, route, base, shots=None):
    page = browser.new_page(viewport={"width": 390, "height": 840})
    page.set_default_timeout(4300)
    page.route(base + "**", route)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    chatgpt = "https://chatgpt.com"
    claude = "https://claude.ai"
    page.add_init_script("window.editorURL='https://chatgpt.com/c/alpha'")
    page.goto(base + "panel.html")
    page.wait_for_selector("#privacy summary")
    page.wait_for_selector("text=Ready when you are")
    ev = page.evaluate

    def shot(name):
        if shots:
            page.mouse.move(0, 0)
            page.screenshot(path=shots / (name + ".png"), full_page=True)

    def call(msg):
        return ev("m=>chrome.runtime.sendMessage(m)", msg)

    def speak(text, origin=chatgpt):
        return ev(
            """([text,origin])=>chat({type:'sent',text,thread:'a'.repeat(64)},origin)""",
            [text, origin],
        )

    def activity(chat):
        ev(
            "url=>{window.editorURL=url;chrome.tabs.onUpdated.emit(2,{url},{url,id:2})}",
            chat,
        )

    def current():
        return call({"type": "list"})["value"]["notes"]

    def highlight(text):
        ev(
            """selectionText=>chrome.contextMenus.onClicked.emit({menuItemId:'remember',selectionText,pageUrl:editorURL},{id:2,url:editorURL,active:true})""",
            text,
        )

    def click(label):
        page.get_by_role("button", name=label, exact=True).click()

    # A global pause discards pending selections even before connecting a site.
    highlight("Discard this highlight.")
    page.wait_for_selector("text=Save this highlight?")
    call({"type": "pause", "paused": True})
    page.wait_for_selector("h1:text-is('Capture paused')")
    call({"type": "pause", "paused": False})
    page.wait_for_selector("text=Ready when you are")
    if page.locator("#privacy").evaluate("e=>e.open"):
        page.click("#privacy summary")
    # Explicit highlight works without enabling background capture.
    highlight("My preferred writing style.")
    page.wait_for_selector("text=Save this highlight?")
    assert ev("panelOpened") and not current()
    click("Save memory")
    page.wait_for_selector("#preview")
    assert len(current()) == 1
    page.click("#privacy summary")
    click("Undo last save")
    page.wait_for_selector("text=Last save undone.")
    assert not current()
    page.click("#privacy summary")
    call(
        {"type": "setup", "origins": [chatgpt, claude], "summaries": True, "auto": True}
    )
    msg = "For Wander, let’s go with Next.js. The map works now. Offline maps can wait."
    assert speak(msg)["saved"] == 1
    page.wait_for_selector("#preview")
    assert "Wander" in page.inner_text("#preview")
    shot("handoff")
    # Always review conversational preferences, even in auto mode.
    assert speak("Keep it brief, please.")["pending"] == 1
    page.wait_for_selector("text=Remember this?")
    click("Save memory")
    page.wait_for_selector("#preview")
    assert speak("Could you be more concise going forward?")["pending"] == 0
    assert len(current()) == 2
    activity(claude + "/chat/beta")
    page.wait_for_selector("text=Claude · Auto-save")
    assert ev(
        "chat({type:'draft',text:'Let’s continue working on Wander.'},'https://claude.ai')"
    )["project"]
    page.wait_for_selector("text=Continue Wander?")
    click("Dismiss")
    assert not ev(
        "chat({type:'draft',text:'Continue Wander again'},'https://claude.ai')"
    )["matches"]
    ev("chat({type:'draft',text:''},'https://claude.ai')")
    ev("chat({type:'draft',text:'Continue Wander'},'https://claude.ai')")
    page.wait_for_selector("text=Continue Wander?")
    page.click("#content summary")
    page.get_by_label("Progress — The map works now.").uncheck()
    draft = page.inner_text("#preview")
    assert "Next.js" in draft and "map works" not in draft
    page.emulate_media(color_scheme="dark")
    shot("suggestion")
    page.locator("#choices input").nth(0).uncheck()
    page.locator("#choices input").nth(1).uncheck()
    draft = page.inner_text("#preview")
    assert "Wander" not in draft and "Next.js" in draft
    # Only selected text reaches the mock destination. The existing draft survives.
    ev("""() => {
      document.body.insertAdjacentHTML("beforeend",'<div class="ProseMirror" contenteditable="true">Let’s continue working on Wander.</div>');
      window.sent = false;
      for (const event of ["submit", "keydown"]) document.addEventListener(event, () => window.sent=true);
      chrome.scripting.executeScript=async({func,args})=>{
        const run=new Function("location","return ("+func.toString()+")")(new URL(editorURL));
        return [{result:run(...args)}];
      };
    }""")
    click("Add context here")
    page.wait_for_selector("text=Added to your draft.")
    assert page.inner_text(".ProseMirror").startswith("Let’s continue")
    assert draft in page.inner_text(".ProseMirror") and not ev("sent")
    assert ev("JSON.parse(localStorage.session).shares[0].text") == draft
    # Partial handoffs keep the source project even without an identifying line.
    assert not speak(draft, claude)
    assert len(current()) == 2
    assert ev("JSON.parse(localStorage.session)['tab-2'].context.id") == ev(
        "JSON.parse(localStorage.session).shares[0].ids[0]"
    )
    ev("document.querySelector('.ProseMirror').remove()")
    page.click("#privacy summary")
    click("Pause this conversation")
    page.wait_for_selector("text=Paused for this conversation.")
    assert not speak("I prefer coffee.", claude)
    assert not ev("chat({type:'draft',text:'Wander'},'https://claude.ai')")
    activity(claude + "/chat/other")
    page.wait_for_selector("text=Claude · Auto-save")
    assert speak("I like swimming.", claude)["saved"] == 1
    activity(claude + "/chat/beta")
    page.wait_for_selector("text=Paused for this conversation.")
    click("Resume this conversation")
    assert speak("I like tea.", claude)["saved"] == 1
    page.wait_for_selector("#preview")
    if not page.locator("#privacy").evaluate("e=>e.open"):
        page.click("#privacy summary")
    page.click("text=Forget this conversation")
    click("Confirm and forget")
    page.wait_for_selector("text=Forgot linked memories")
    assert not speak("I like biscuits.", claude)
    texts = [n["text"] for n in current()]
    assert "I like swimming." in texts and "I like tea." not in texts
    activity(chatgpt + "/c/alpha")
    page.wait_for_selector("text=ChatGPT · Auto-save")
    page.click("#privacy summary")
    click("Pause all sites for one hour")
    page.wait_for_selector("text=Capture paused for one hour.")
    assert not speak("I prefer coffee.")
    assert ev("alarm.when>Date.now()+3500000")
    ev("chrome.storage.local.set({resumeAt:Date.now()-1000})")
    ev("chrome.alarms.onAlarm.emit({name:'resume'})")
    page.wait_for_function("!JSON.parse(localStorage.disk).paused")
    assert speak("I prefer coffee.")["saved"] == 1
    # Keep in-progress edits available when a new turn updates the same summary.
    call({"type": "configure", "origin": chatgpt, "mode": "review", "summaries": True})
    assert speak("We finished the prototype.")["pending"] == 1
    page.locator("#content textarea").fill("My edits before the update")
    assert speak("We chose Rust.")["pending"] == 1
    click("Review changes")
    page.click("text=Your previous edits")
    assert page.inner_text("#content .quote") == "My edits before the update"
    assert "Rust" in page.locator("#content textarea").input_value()
    click("Update summary")
    page.wait_for_selector("#preview")
    ev("""() => {
        const id = JSON.parse(localStorage.disk).current;
        return chrome.storage.local.set({touched:{[id]: Date.now()-91*86400000}});
    }""")
    page.reload()
    page.wait_for_selector("text=Last changed over 90 days ago")
    page.goto(base + "home.html#history")
    page.click("#entries summary")
    assert page.inner_text("#entries .saved-text") == draft
    page.click("#erase-history")
    page.wait_for_selector("text=No drafts recorded")
    assert not errors, errors
    page.close()
    print(
        "Panel selection, review, undo, deduplication, active draft, privacy and history passed"
    )
