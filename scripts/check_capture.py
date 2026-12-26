"""Test real DOM events with synthetic user turns. Never access a chat account."""

import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / "extension"
fixtures = [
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
          window.chrome ||= {};
          window.chrome.runtime = {
            onMessage:{addListener:cb=>window.disable=cb,removeListener:()=>{}},
            sendMessage:async msg=>{events.push(msg);return {pending:1}}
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
        page.evaluate("disable({type:'disable'})")
        draft.fill("I use Java.")
        draft.press("Enter")
        page.evaluate("turn('I use Java.')")
        assert page.evaluate("events.filter(e=>e.type==='sent').map(e=>e.text)") == [
            "I prefer tea.",
            "I use Rust.",
        ]
        assert not errors, errors
        print(host, "capture and disable passed")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        check(browser)
        browser.close()
