# Contributing to Jottermem

For the published package, see the [quickstart](README.md#open-the-editor). For a source checkout, use Python 3.12 to run the full suite.

## Set up a checkout

Keep the source directory separate from the editor’s default memory folder, `~/jottermem`.

```sh
git clone https://github.com/Kazu-Labs/jottermem.git jottermem-src
cd jottermem-src
python -m venv .venv
```

Activate with `source .venv/bin/activate` on macOS/Linux or `.\.venv\Scripts\Activate.ps1` in Windows PowerShell.

```sh
python -m pip install -e ".[dev,mcp,relay]"
python -m pytest -q
mypy src/jottermem
python -m jottermem --path .venv/demo
```

Tests use temporary stores and simulated services. No Google credentials are needed. The demo folder lives inside the disposable virtual environment. Use fictional data. Press Ctrl+C to stop the server and restart after changing Python, CSS, JavaScript or SVG files.

## Find the right code

- [Local editor and Markdown storage](src/jottermem/portable/) include the setup wizard, browser assets and folder MCP server.
- [Python library](src/jottermem/memory.py) and [SQLite storage](src/jottermem/storage/) implement recall and deduplication. Run `python examples/quickstart.py` for a tour.
- [Drive relay](src/jottermem/relay/README.md) is experimental. Keep credentials and local configuration out of Git.
- [Benchmarks](BENCHMARKS.md) describe the published measurements. The [original design notes](docs/design/) are historical plans.

## Submit a change

Use a branch and a pull request against `main`. Include the reason for the change, the checks you ran and a regression test for a bug fix. For UI changes, check light and dark modes and a narrow viewport. Keep screenshots free of private information.

## Make a local preview bundle

Build the wheel with `python -m build`, then run `python scripts/build_preview.py dist/jottermem-0.5.0a1-py3-none-any.whl dist/Jottermem-0.5-Preview.zip` from this checkout. Use the matching wheel version. Extract the archive before opening **Start here.html**.

## Maintainer release checklist

Update both `pyproject.toml` and `src/jottermem/__init__.py`. Check installation instructions, screenshots and links in the README, which also becomes the next release’s PyPI description. Build and test a wheel outside the checkout. After CI passes and the PR is merged, publishing a matching GitHub Release triggers [PyPI Trusted Publishing](.github/workflows/publish.yml). Verify the published version in a fresh environment.

The desktop workflow unpacks each archive, starts its native controller and checks the loopback editor before attaching downloads and checksums. It also attaches the standalone `docs/index.html` as `Jottermem-demo.html` and a ZIP of the contents of `extension/` as `Jottermem-extension.zip`. Keep the extension manifest version and README asset URLs in sync with the release tag.

To run the browser checks on Linux, install Playwright and Chromium in your development environment.

```sh
python -m pip install playwright
python -m playwright install chromium
python scripts/check_editor.py
python scripts/check_demo.py
```

Open `docs/index.html` directly to try the standalone ChatGPT → Claude demo. Keep the demo self-contained. Check the draft and sample reply with the budget excluded and included, then try a personal profile. When refreshing the preview, update the pinned GitHub source ZIP in the demo, README and assistant guide together.

The browser tests use temporary data and local chat fixtures. The separate semantic check downloads the default model and verifies retrieval with fictional notes.

For the browser extension, use Node 22+ and the Playwright environment above.

```sh
node --test scripts/memory.test.mjs
python scripts/check_capture.py
python scripts/check_extension.py
python scripts/check_browser.py
```

The first three checks use synthetic chats, simulated Chrome extension APIs, two isolated Chromium file stores and a real loopback editor running in a temporary folder. The final check loads the unpacked extension in Chromium. Keep grants and test memories in disposable profiles.
