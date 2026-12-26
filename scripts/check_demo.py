"""Exercise the standalone demo in Chromium, with no external requests."""

from pathlib import Path
from tempfile import TemporaryDirectory

from build_extension import build_extension
from playwright.sync_api import Page

demo = Path(__file__).resolve().parents[1] / "docs/index.html"


def check_demo(page: Page):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(4500)
    loc = page.locator
    click = page.click
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    # Serve the exact standalone file under a secure local origin for clipboard APIs.
    url = "http://127.0.0.1:3210/"
    external = []

    def block_external(route):
        external.append(route.request.url)
        route.abort()

    page.route("**/*", block_external)
    page.route(url, lambda route: route.fulfill(path=demo))
    page.goto(url)
    tabs = loc("#profiles button")
    boxes = loc("#memories input")
    reply = loc("#reply")
    edit = loc("#preview textarea")

    details = loc("#details input")
    result = loc("#result")
    widths = (320, 345, 375, 390, 600, 601, 768, 870, 871, 960, 1024, 1280, 1600)
    for width in widths:
        page.set_viewport_size({"width": width, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            width
        )
        assert loc("#simulate").evaluate(
            "e => e.getBoundingClientRect().bottom <= innerHeight"
        ), width
        click(".get")
        assert loc("#install .setup").get_attribute("href").endswith(".zip")
        assert loc("#install").evaluate("e => e.scrollWidth <= e.clientWidth"), width
        page.keyboard.press("Escape")

    click(".get")
    for browser in ("edge", "chrome"):
        click(f"#{browser}-guide")
        click("#copy-address")
        assert (
            page.evaluate("navigator.clipboard.readText()") == f"{browser}://extensions"
        )
    page.keyboard.press("Escape")
    click("#open-profiles")
    tabs.first.click()
    for width in widths:
        page.set_viewport_size({"width": width, "height": 720})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            width
        )
        assert page.evaluate(
            "document.querySelector('#profiles').scrollWidth <= document.querySelector('#profiles').clientWidth"
        ), width
        assert page.evaluate(
            "document.querySelector('#copy').getBoundingClientRect().bottom <= innerHeight"
        ), width
    # A wider system font can wrap the last line just above the two-column breakpoint.
    page.set_viewport_size({"width": 871, "height": 720})
    page.add_style_tag(content='body { font-family: "DejaVu Sans", sans-serif }')
    assert loc("#copy").evaluate("e => e.getBoundingClientRect().bottom <= innerHeight")
    for theme, width in (("light", 1120), ("dark", 345)):
        page.emulate_media(color_scheme=theme, reduced_motion="reduce")
        page.set_viewport_size({"width": width, "height": 800})
        page.reload()
        assert loc("html").get_attribute("data-theme") == theme
        click("#theme")
        assert loc("html").get_attribute("data-theme") != theme
        assert "$60" not in result.text_content()
        assert loc("#details :checked").count() == 3
        click("#view-chat")
        assert "$60" in loc("#source-chat").inner_text()
        page.keyboard.press("Escape")
        details.last.focus()
        page.keyboard.press("Space")
        assert "$60" in result.inner_text()
        click("#simulate")
        assert "$60" in result.inner_text()
        details.last.uncheck()
        assert "$60" not in result.inner_text()
        click("#simulate")

        # Check the exact clipboard and the simulated reply for every subset.
        replies = set()
        for mask in range(16):
            for i in range(4):
                details.nth(i).set_checked(bool(mask & (1 << i)))
            assert loc("#copy-draft").is_disabled() == (mask == 0)
            assert loc("#simulate").is_disabled() == (mask == 0)
            if not mask:
                assert result.text_content() == ""
                continue
            expected = ["Project recap · Kyoto trip"]
            for row in loc("#details label:has(:checked) span:nth-child(2)").all():
                expected.append(row.inner_text().replace("\n", " — "))
            assert result.text_content() == "\n".join(expected)
            click("#copy-draft")
            assert (
                page.evaluate("navigator.clipboard.readText()") == result.text_content()
            )
            click("#simulate")
            answer = result.inner_text()
            replies.add(answer)
            for i, marker in enumerate(("quieter", "Kyoto Station", "9 am", "$60")):
                assert (marker in answer) == bool(mask & (1 << i))
            click("#simulate")
        assert len(replies) == 15
        click("#open-profiles")
        assert (
            loc("#mine").is_visible() and not loc("#profiles-demo .chat").is_visible()
        )
        tabs.first.click()
        for index in range(3):
            tabs.nth(index).click()
            click("#without")
            original = reply.inner_text()
            click("#with")
            assert reply.inner_text() != original
            # Every selection must produce an appropriate response and an exact copy.
            results = set()
            for n in range(16):
                # Successive Gray codes change just one checkbox.
                mask = n ^ (n >> 1)
                for i in range(4):
                    boxes.nth(i).set_checked(bool(mask & (1 << i)))
                results.add(reply.inner_text())
                assert loc("#copy").is_disabled() == (mask == 0)
                if mask == 0:
                    assert reply.inner_text() == original
                    continue
                click("#copy")
                expected = "\n".join(
                    "- " + value
                    for value in loc(
                        "#memories label:has(:checked)"
                    ).all_text_contents()
                )
                assert page.evaluate("navigator.clipboard.readText()") == expected
            assert len(results) == 16

        tabs.first.click()
        click("#find")
        page.fill("#filter input", "photo")
        assert loc(".memory:visible").count() == 1
        page.keyboard.press("Escape")
        assert loc(".memory:visible").count() == 4
        click("#add")
        page.fill("#note", "<b>Custom</b>")
        page.keyboard.press("Enter")
        assert loc(".memory b").count() == 0
        click("#review")
        assert "<b>Custom</b>" in edit.input_value()
        edit.fill("Only this")
        page.keyboard.press("Escape")
        boxes.first.focus()
        page.keyboard.press("Space")
        assert loc("#confirm").is_visible()
        page.keyboard.press("Escape")
        tabs.nth(1).click()
        tabs.first.click()
        click("#copy")
        assert page.evaluate("navigator.clipboard.readText()") == "Only this"
        boxes.first.click()
        click("#continue")
        click("#review")
        assert "Only this" not in edit.input_value()
        page.keyboard.press("Escape")

        tabs.last.click()
        assert loc("#copy").is_disabled()
        assert loc("#export").is_disabled()
        click("#fill")
        assert "5K" in loc(".paper").inner_text()
        loc("#mine input").first.fill("My own goal")
        tabs.first.click()
        tabs.last.click()
        click("#copy")
        copied = page.evaluate("navigator.clipboard.readText()")
        assert "My own goal" in copied and "Kyoto" not in copied
        assert copied == loc(".paper").inner_text()
        with page.expect_download() as download:
            click("#export")
        assert download.value.suggested_filename == "About me.md"
        assert download.value.path().read_text() == copied.split("\n\n", 1)[1] + "\n"
        click("#back-handoff")
        assert result.is_visible() and "$60" in result.inner_text()
        click("#open-profiles")
        assert copied == loc(".paper").inner_text()
        click(".get")
        click("#install summary")
        assert loc("#install .downloads a").count() == 3
        assert page.evaluate(
            "document.querySelector('#install').scrollWidth <= document.querySelector('#install').clientWidth"
        )
        page.keyboard.press("Escape")
        click("#reset")
        click("#continue")
        assert boxes.count() == 4
        assert loc("#memories input:checked").count() == 3
        tabs.last.click()
        assert loc("#copy").is_disabled()

    page.reload()
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined})")
    click("#copy-draft")
    assert page.evaluate("getSelection().toString()") == result.text_content()
    click("#open-profiles")
    tabs.first.click()
    click("#copy")
    assert loc("#fallback").is_visible()
    assert edit.evaluate(
        "el => el.selectionEnd - el.selectionStart === el.value.length"
    )
    # Test the distribution links without visiting either store.
    with TemporaryDirectory() as tmp:
        output = Path(tmp)
        chrome_id, edge_id = "a" * 32, "b" * 32
        for chrome, edge in ((chrome_id, ""), ("", edge_id), (chrome_id, edge_id)):
            build_extension(output, chrome, edge)
            page.unroute(url)
            page.route(
                url, lambda route: route.fulfill(path=output / "Jottermem-demo.html")
            )
            page.goto(url)
            click(".get")
            for site, identifier, base in (
                ("edge", edge, "https://microsoftedge.microsoft.com/addons/detail/"),
                ("chrome", chrome, "https://chromewebstore.google.com/detail/"),
            ):
                click(f"#{site}-guide")
                assert loc("#store").is_visible() == bool(identifier)
                assert loc("#unpacked").is_hidden() == bool(identifier)
                assert loc("#install .setup").is_hidden() == bool(identifier)
                if identifier:
                    assert loc("#store").get_attribute("href") == base + identifier
                else:
                    assert loc("#store").get_attribute("href") is None
        try:
            build_extension(output, "../invalid")
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid store ID accepted")
    assert not external, external
    assert not errors, errors
    print("Demo checks passed in both themes")


if __name__ == "__main__":
    import shutil

    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        check_demo(browser.new_page())
        browser.close()
