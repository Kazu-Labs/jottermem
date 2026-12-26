"""Exercise the v0.5 workspace, with no accounts or network access."""


def check_workspace(browser, route, base, shots=None):
    p = browser.new_page(viewport={"width": 1080, "height": 880})
    p.set_default_timeout(5000)
    p.route(base + "**", route)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))

    def capture(name):
        if shots:
            p.screenshot(path=str(shots / (name + ".png")), full_page=True)

    def say(text, site="chatgpt.com", thread="a"):
        return p.evaluate(
            "([text,site,thread])=>chat({type:'sent',thread,text},'https://'+site)",
            [text, site, thread * 64],
        )

    def library():
        return p.evaluate(
            "JSON.parse(localStorage.disk).snapshots.filter(n=>!n.deleted)"
        )

    p.goto(base + "home.html")
    p.wait_for_selector("#welcome")
    assert p.is_disabled("#enable")
    assert not p.is_checked("#auto") and not p.is_checked("#summarize")
    p.get_by_label("ChatGPT", exact=True).check()
    p.get_by_label("Claude", exact=True).check()
    p.check("#summarize")
    p.check("#auto")
    capture("welcome")
    p.evaluate("chrome.permissions.request=async()=>false")
    p.click("#enable")
    p.wait_for_selector("text=Site access was declined", state="attached")
    assert not p.evaluate("JSON.parse(localStorage.disk).modes")
    p.evaluate(
        "() => { chrome.permissions.request=async({origins})=>{window.grants=origins;return true} }"
    )
    p.click("#enable")
    p.wait_for_selector("#resume")
    assert p.evaluate("grants") == ["https://chatgpt.com/*", "https://claude.ai/*"]
    say("I prefer short answers.")
    say("My time zone is Pacific.")
    say(
        "I'm building a travel app called Wander. We chose Next.js. We finished the map. Should we support offline maps?"
    )
    p.wait_for_selector("text=Continue in Claude")
    p.evaluate("""() => {
      window.sent=false;
      document.body.insertAdjacentHTML("beforeend",'<div class="ProseMirror" contenteditable="true"></div>');
      for (const event of ["submit", "keydown"]) document.addEventListener(event,()=>sent=true);
      chrome.tabs.create = async ({url})=>{window.opened=url;return {id:5}};
      chrome.tabs.get = async () => ({active:true,status:"complete",url:window.opened});
      chrome.scripting.executeScript = async ({func,args}) => {
        const run=new Function("location","return ("+func.toString()+")")(new URL(opened));
        return [{result:run(...args)}];
      };
    }""")
    p.click("text=Continue in Claude")
    p.wait_for_selector("text=Added to a new Claude draft", state="attached")
    assert p.evaluate("opened") == "https://claude.ai/new"
    assert not p.evaluate("sent")
    draft = p.inner_text(".ProseMirror").strip()
    assert "Wander" in draft and "Pacific" not in draft
    p.click("text=Continue in Claude")
    p.wait_for_selector("text=Draft left untouched", state="attached")
    assert p.inner_text(".ProseMirror").strip() == draft
    p.evaluate("document.querySelector('.ProseMirror').remove()")
    say(draft.replace("\n", "\n\n"), "claude.ai", "b")
    say("We finished offline maps. Next, test on a train.", "claude.ai", "b")
    p.wait_for_selector("#feature select")
    assert p.locator("#feature option").count() == 2
    assert len(library()) == 4
    p.reload()
    p.wait_for_selector("#feature select")
    p.select_option("#feature select", index=1)
    capture("home")
    p.click("text=Build recap")
    p.wait_for_selector("#recap[open]")
    assert "Next.js" in p.inner_text("#draft-preview")
    assert "test on a train" in p.inner_text("#draft-preview")
    assert "Should we" not in p.inner_text("#draft-preview")
    p.get_by_label("Progress — We finished the map.", exact=False).uncheck()
    preview = p.inner_text("#draft-preview")
    assert "finished the map" not in preview and "Pacific" not in preview
    capture("recap")
    p.evaluate("""() => {
      document.body.insertAdjacentHTML("beforeend",'<textarea id="prompt-textarea"></textarea>');
      chrome.tabs.create=async ({url})=>{window.opened=url;return {id:5}};
      chrome.tabs.get=async()=>({active:true,status:"complete",url:window.opened});
      chrome.scripting.executeScript=async ({func,args})=>{
        const run=new Function("location","return ("+func.toString()+")")(new URL(opened));
        return [{result:run(...args)}];
      };
    }""")
    p.locator("#recap-actions").get_by_text("Continue in ChatGPT").click()
    p.wait_for_selector("text=Added to a new ChatGPT draft", state="attached")
    assert p.input_value("#prompt-textarea").strip() == preview
    p.evaluate("document.querySelector('#prompt-textarea').remove()")
    say(preview, thread="e")
    assert len(library()) == 4
    p.emulate_media(color_scheme="dark")
    capture("recap-dark")
    p.set_viewport_size({"width": 360, "height": 720})
    assert p.evaluate(
        "document.querySelector('#recap').scrollWidth<=document.querySelector('#recap').clientWidth"
    )
    p.click("#close-recap")
    p.set_viewport_size({"width": 1080, "height": 880})
    p.emulate_media(color_scheme="dark")
    capture("dark")
    p.set_viewport_size({"width": 360, "height": 780})
    assert p.evaluate("document.body.scrollWidth<=innerWidth")
    capture("narrow")
    p.set_viewport_size({"width": 1080, "height": 880})
    p.click("nav a[href$='#memories']")
    p.fill("#search", "wander map")
    assert p.locator("#results button").count() == 2
    p.select_option("#filter", "Claude")
    assert p.locator("#results button").count() == 1
    p.fill("#search", "")
    p.select_option("#filter", "ChatGPT")
    assert p.locator("#results button").count() == 3
    p.select_option("#filter", "")
    p.click("#new")
    p.fill("#topic", "Learning")
    p.fill("#text", "I am learning French.")
    p.click("#commit")
    p.click("text=I am learning French.")
    p.fill("#text", "I am learning Italian.")
    p.click("#commit")
    p.wait_for_selector("text=I am learning Italian.")
    capture("memories")
    p.click("#pause")
    p.wait_for_selector("text=Resume capture")
    assert not say("We finished a hidden feature.")
    assert not p.evaluate("chat({type:'draft',text:'Wander'})")
    assert not p.evaluate("localStorage.disk.includes('hidden feature')")
    p.reload()
    p.wait_for_selector("text=Resume capture")
    p.click("#pause")
    p.wait_for_selector("text=Pause capture")
    say("My timezone is now Eastern.")
    assert "Eastern" not in str(library())
    p.goto(base + "popup.html")
    p.set_viewport_size({"width": 386, "height": 599})
    p.wait_for_selector("text=Replace a memory?")
    capture("correction")
    p.click("#save")
    p.wait_for_selector("text=Memory saved.")
    assert "Eastern" in str(library()) and "Pacific" not in str(library())
    say("I prefer detailed answers.")
    p.reload()
    p.click("#both")
    p.wait_for_selector("text=Memory saved.")
    p.goto(base + "home.html#memories")
    p.set_viewport_size({"width": 1080, "height": 880})
    p.wait_for_selector("text=Check these memories")
    p.locator("#conflicts button").last.click()
    p.click("#delete")
    p.click("#delete")
    p.wait_for_selector("#conflicts button", state="detached")
    p.goto(base + "settings.html")
    p.wait_for_selector("#sites select")
    capture("settings")
    assert not errors, errors
    p.close()
    print(
        "First run, permission denial, project handoff, draft safety, search, pause, corrections and deletion passed"
    )
