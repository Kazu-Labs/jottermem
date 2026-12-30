"""Integration test for the real local editor and worker with simulated tab permissions."""

from contextlib import contextmanager
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import Error as PlaywrightError

from jottermem.portable.app import serve
from jottermem.portable.store import PortableStore


@contextmanager
def editor(root):
    with serve(root, port=0, open_browser=False) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()


def check_link(browser, route):
    p = browser.new_page(viewport={"width": 386, "height": 595})
    p.set_default_timeout(5500)
    tab = browser.new_page()
    tab.set_default_timeout(5500)
    errors = []
    for page in [p, tab]:
        page.on("pageerror", lambda e: errors.append(str(e)))

    # Chrome host permissions allow cross-origin requests from the service worker.
    # Only the test browser adapter supplies this access. The server has no CORS.
    def worker_fetch(r):
        headers = {
            "Access-Control-Allow-Origin": base.rstrip("/"),
            "Access-Control-Allow-Methods": "POST, GET",
            "Access-Control-Allow-Headers": "X-Jottermem-Key, Content-Type",
        }
        if r.request.method == "OPTIONS":
            return r.fulfill(status=204, headers=headers)
        try:
            response = r.fetch(
                headers={
                    **r.request.headers,
                    "origin": "chrome-extension://" + "a" * 32,
                },
                timeout=1500,
            )
        except PlaywrightError:
            return r.abort()
        r.fulfill(response=response, headers={**response.headers, **headers})

    p.route("http://127.0.0.1:*/extension/*", worker_fetch)
    with TemporaryDirectory() as root, TemporaryDirectory() as unrelated:
        store = PortableStore(root)
        store.write("Work", "I use Python.")
        with editor(root) as address:
            tab.goto(address)
            base = address + "/"
            p.route(base + "*", route)
            csrf = tab.locator('input[name="csrf_token"]').first.input_value()
            # Simulate the isolated script's access to this tab's marker and CSRF field.
            p.add_init_script(
                f"""window.editorURL=location.origin;
              document.addEventListener('DOMContentLoaded',()=>{{
                document.head.insertAdjacentHTML('beforeend','<meta name="jottermem">');
                document.body.insertAdjacentHTML('beforeend','<input type="hidden" name="csrf_token" value="{csrf}">');
              }});
            """
            )
            p.goto(base + "settings.html")
            p.locator("#sites select").first.select_option("automatic")
            p.wait_for_function("localStorage.disk?.includes('auto')")
            p.evaluate("chat({type:'sent',text:'I prefer tea.'})")
            p.goto(base + "popup.html")
            p.click("#pair")
            p.wait_for_selector("text=Library connected")
            p.wait_for_selector("#snapshots option:nth-child(3)", state="attached")
            assert "I use Python." in p.inner_text("#snapshots")
            assert "I prefer tea." in store.read("Preferences")
            tab.reload()
            tab.fill("#composer textarea", "Unsaved draft")
            p.evaluate("chat({type:'sent',text:'I speak Spanish.'})")
            p.evaluate("chrome.runtime.sendMessage({type:'list'})")
            assert "Spanish" in store.read("Personal")
            tab.wait_for_selector("#browser-refresh", timeout=8000)
            assert tab.input_value("#composer textarea") == "Unsaved draft"
            tab.fill("#composer textarea", "I am learning Spanish.")
            tab.click("#composer .primary")
            p.reload()
            p.wait_for_function(
                "document.querySelector('#snapshots').innerText.includes('learning Spanish')"
            )
            p.evaluate("""async () => {
              await chrome.runtime.sendMessage({type:"configure",origin:"https://chatgpt.com",mode:"auto",summaries:true});
              const thread = "a".repeat(64);
              await chat({type:"sent",thread,text:"I'm building Wander. We chose Next.js."});
              await chat({type:"sent",thread,text:"We finished the map."});
              await chrome.runtime.sendMessage({type:"list"});
            }""")
            summary = store.read("Chat summaries")
            assert summary.count("Wander") == 1 and "finished the map" in summary
        # Queue a change while the editor is stopped. Another open library must not receive it.
        p.evaluate("chat({type:'sent',text:'I work with Example.'})")
        p.wait_for_selector(
            "text=Saved locally. Open the editor to sync.", state="attached"
        )

        def open_editor(address):
            p.evaluate(
                """url=>chrome.tabs.onUpdated.emit(2,{status:'complete'},{url,title:'Your memories · Jottermem'})""",
                address,
            )
            p.evaluate("chrome.runtime.sendMessage({type:'list'})")

        with editor(unrelated) as other:
            open_editor(other)
            assert not PortableStore(unrelated).list_topics()
        with editor(root) as reopened:
            open_editor(reopened)
            assert store.read("Work").count("I work with Example.") == 1
            p.evaluate("chrome.runtime.sendMessage({type:'unlinkEditor'})")
            p.evaluate("chat({type:'sent',text:'I work with Another.'})")
            p.evaluate("chrome.runtime.sendMessage({type:'list'})")
            assert "Another" not in store.read("Work")
    assert not errors, errors
    print(
        "Local editor pairing, bidirectional updates, draft safety, offline catch-up and disconnect passed"
    )
    tab.close()
    p.close()
