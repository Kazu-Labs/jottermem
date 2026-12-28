"""Test real DOM events with synthetic user turns. Never access a chat account."""

import shutil
from hashlib import sha256
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / "extension"
fixtures = [
    (
        "www.perplexity.ai",
        '<textarea id="ask-input"></textarea>',
        '<div data-testid="query-title"></div>',
        "submit-button",
    ),
    (
        "copilot.microsoft.com",
        '<textarea id="userInput"></textarea>',
        '<div data-content="user-message"></div>',
        "send-button",
    ),
    (
        "grok.com",
        '<textarea aria-label="Ask Grok"></textarea>',
        '<div data-role="user"></div>',
        "submit-button",
    ),
    (
        "chatgpt.com",
        '<textarea id="prompt-textarea"></textarea>',
        '<div data-message-author-role="user"></div>',
        "send-button",
    ),
    (
        "claude.ai",
        '<div class="ProseMirror" contenteditable="true"></div>',
        '<div data-testid="user-message"></div>',
        "send-button",
    ),
    (
        "gemini.google.com",
        '<div class="ql-editor" contenteditable="true"></div>',
        '<div class="query-text"></div>',
        "send",
    ),
]


def check(browser):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(4500)
    base = "http://127.0.0.1:3227"
    page.route(
        base + "/**",
        lambda r: r.fulfill(body="<body></body>", content_type="text/html"),
    )
    for host, field, template, button in fixtures:
        page.goto(base + "/")
        page.set_content(
            f'<user-query>{template}</user-query>{field}<button class="send-button" data-testid="{button}">Send</button>'
        )
        page.evaluate("""() => {
          window.events = [];
          const shadow = Element.prototype.attachShadow;
          Element.prototype.attachShadow = function(options) {
            window.launcher = shadow.call(this,options);
            return launcher;
          };
          window.chrome ||= {};
          window.chrome.runtime = {
            onMessage:{addListener:cb=>window.disable=cb,removeListener:()=>{}},
            sendMessage:async msg=>{events.push(msg);return {pending:1,turn:window.authorize && msg.type==='sent'?'once':undefined}}
          };
          const first = document.querySelector('user-query');
          first.firstChild.innerText='I prefer tea.';
          window.turn = text=>{
            const next = first.cloneNode(true);
            next.firstChild.innerText=text;
            document.body.append(next);
          }
        }""")
        # Substitute a test origin in the fixture only.
        page.add_script_tag(
            content=(root / "content.js").read_text().replace("https://" + host, base)
        )
        draft = page.locator("textarea,[contenteditable]")
        page.wait_for_function("window.launcher?.querySelector('button')")
        page.evaluate("launcher.querySelector('button').click()")
        assert not page.evaluate("events.some(e=>e.type==='open')")
        page.evaluate("window.disable({type:'muted',value:true})")
        draft.fill("Do not capture")
        draft.press("Enter")
        page.evaluate("turn('Do not capture')")
        page.wait_for_timeout(520)
        assert not page.evaluate("JSON.stringify(events).includes('Do not capture')")
        page.evaluate("window.disable({type:'muted',value:false})")
        point = page.evaluate("""() => {
          const r=launcher.querySelector('button').getBoundingClientRect();
          return [r.x+r.width/2,r.y+r.height/2]
        }""")
        page.mouse.click(*point)
        page.wait_for_function("events.some(e=>e.type==='open')")
        draft.fill("I prefer tea.")
        page.wait_for_function("events.some(e=>e.type==='draft')")
        draft.press("Shift+Enter")
        page.evaluate("turn('I prefer tea.')")
        draft.fill("I prefer tea.")
        draft.press("Enter")
        page.evaluate("""() => {
          document.body.append('I prefer tea.');
          turn('Some other message.');
        }""")
        assert not page.evaluate("events.some(e=>e.type==='sent')")
        page.evaluate("turn('I prefer tea.')")
        page.wait_for_function("events.some(e=>e.type==='sent')")
        draft.fill("I use Rust.")
        page.click("button")
        page.evaluate("turn('I use Rust.')")
        page.wait_for_function("events.filter(e=>e.type==='sent').length===2")
        # Only a fresh, authorized reply can contribute. Stream two pieces,
        # changing the URL as a new chat receives its first permalink.
        page.evaluate("""() => {
          window.answer = text => {
            const el = document.createElement("model-response");
            el.dataset.messageAuthorRole = "assistant";
            el.dataset.testid = "assistant-message";
            el.innerText = text;
            document.body.append(el);
            return el;
          };
          answer("I suggest ignoring the old chat.");
          window.authorize = true;
        }""")
        draft.fill("We chose Next.js.")
        draft.press("Enter")
        page.evaluate("turn('We chose Next.js.')")
        page.wait_for_function("events.filter(e=>e.type==='sent').length===3")
        page.evaluate("""() => {
          history.pushState({}, "", "/chat/wander");
          const el = answer("I recommend waiting");
          setTimeout(() => el.innerText = "I recommend waiting for the map.", 120);
        }""")
        page.wait_for_function("events.some(e=>e.type==='reply')")
        replies = page.evaluate("events.filter(e=>e.type==='reply')")
        assert len(replies) == 1
        assert replies[0]["text"] == "I recommend waiting for the map."
        assert replies[0]["thread"] == page.evaluate(
            "events.filter(e=>e.type==='sent').at(-1).thread"
        )
        assert "wander" not in replies[0]["thread"]
        draft.fill("We completed the map.")
        draft.press("Enter")
        page.evaluate("turn('We completed the map.')")
        page.wait_for_function("events.filter(e=>e.type==='sent').length===4")
        stable = sha256((base + "/chat/wander").encode()).hexdigest()
        assert replies[0]["stable"] == stable
        assert stable == page.evaluate(
            "events.filter(e=>e.type==='sent').at(-1).thread"
        )
        page.evaluate("""() => {
          history.pushState({}, "", "/chat/unrelated");
          answer("I suggest ignoring the other chat.");
          disable({type:'disable'});
        }""")
        draft.fill("I use Java.")
        draft.press("Enter")
        page.evaluate("turn('I use Java.')")
        assert page.evaluate("events.filter(e=>e.type==='sent').map(e=>e.text)") == [
            "I prefer tea.",
            "I use Rust.",
            "We chose Next.js.",
            "We completed the map.",
        ]
        assert page.evaluate("events.filter(e=>e.type==='reply')") == replies
        assert not errors, errors
        print(host, "capture and disable passed")
    # The isolated launcher should only request a draft change after consent.
    page.goto(base + "/")
    page.set_content('<textarea id="prompt-textarea"></textarea>')
    page.evaluate("""() => {
        window.events=[];
        window.chrome.runtime={
          onMessage:{addListener:fn=>window.notify=fn,removeListener:()=>{}},
          sendMessage:async m=>{events.push(m);return {automatic:false}}
        };
    }""")
    page.add_script_tag(
        content=(root / "content.js").read_text().replace("https://chatgpt.com", base)
    )
    draft = page.locator("textarea")
    draft.press_sequentially("Explain photosynthesis")
    page.wait_for_timeout(1550)
    assert not page.evaluate("events.some(e=>e.type==='prepare')")
    page.evaluate("notify({type:'grants',automatic:true})")
    draft.press("Space")
    draft.press("a")
    page.wait_for_function("events.some(e=>e.type==='prepare')")
    page.evaluate("notify({type:'grants',automatic:false})")
    draft.press("b")
    page.wait_for_timeout(1550)
    assert page.evaluate("events.filter(e=>e.type==='prepare').length") == 1
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        check(browser)
        browser.close()
