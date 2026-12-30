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
python -m pip install -e ".[dev,mcp,relay,remote]"
python -m pytest -q
mypy src/jottermem
python -m jottermem --path .venv/demo
```

Tests use temporary stores and simulated services. No Google credentials are needed. The demo folder lives inside the disposable virtual environment. Use fictional data. Press Ctrl+C to stop the server and restart after changing Python, CSS, JavaScript or SVG files.

## Find the right code

- [Browser extension](extension/) contains the chat integration, review panel and local memory controls. [Build the demo and extension](#make-a-local-preview-bundle) with Python.
- [Local editor and Markdown storage](src/jottermem/portable/) include the setup wizard, browser assets and folder MCP server.
- [Python library](src/jottermem/memory.py) and [SQLite storage](src/jottermem/storage/) implement recall and deduplication. Run `python examples/quickstart.py` for a tour.
- [Phone companion](mobile/) includes the offline UI, Android app and iOS share extension. Run `python scripts/check_mobile.py` with Playwright installed. [Mobile and remote MCP setup](docs/mobile.md) covers native builds and permissions.
- [Drive relay](src/jottermem/relay/README.md) is experimental. Keep credentials and local configuration out of Git.
- [Benchmarks](BENCHMARKS.md) describe the published measurements. The [original design notes](docs/design/) are historical plans.

## Submit a change

Use a branch and a pull request against `main`. Include the reason for the change, the checks you ran and a regression test for a bug fix. For UI changes, check light and dark modes and a narrow viewport. Keep screenshots free of private information.

## Make a local preview bundle

For just the browser extension, run `python scripts/build_extension.py`. It writes `dist/Jottermem-extension.zip` with the manifest at the archive root and `dist/Jottermem-demo.html` with that same ZIP embedded. Use the built HTML for standalone distribution. In Chrome or Edge, extract the ZIP and load the extracted directory. Keep the unpacked path stable when upgrading.

After a store listing is approved and public, pass its 32-letter item ID with `--chrome-id` or `--edge-id` to the demo builder. The release workflow reads the corresponding repository variables `JOTTERMEM_CHROME_ID` and `JOTTERMEM_EDGE_ID`. Each unconfigured browser keeps the unpacked installation guide. Verify both choices with `python scripts/check_demo.py` and check the public listings before distribution.

Use `python scripts/build_extension.py --firefox` to also build an unsigned Firefox 140+ developer preview. Load its extracted manifest as a temporary add-on from `about:debugging`. Firefox uses a sidebar and an event page. Folder sync requires Chrome or Edge. Test Firefox against the editor from the same checkout. Verify on a real browser before distribution.

ZIP handling and QR support use local bundles checked into `extension/`. To reproduce them, run `npm ci --ignore-scripts` and `node build.mjs` in `scripts/vendor/`, then check the diff. Bundled notices are generated from pinned dependency licenses. No Node.js runtime is needed for installation.

For the editor and extension together, build the wheel with `python -m build`, then run `python scripts/build_preview.py dist/jottermem-0.6.0-py3-none-any.whl dist/Jottermem-preview.zip` from this checkout. The wheel version follows the Python package. The browser extension has its own version in `extension/manifest.json`. Extract the archive before opening **Start here.html**.

## Maintainer release checklist

Update both `pyproject.toml` and `src/jottermem/__init__.py`. Check installation instructions, screenshots and links in the README, which also becomes the next release’s PyPI description. Build and test a wheel outside the checkout. After CI passes and the PR is merged, publishing a matching GitHub Release triggers [PyPI Trusted Publishing](.github/workflows/publish.yml). Verify the published version in a fresh environment.

The desktop workflow unpacks each archive, starts its native controller and checks the loopback editor before attaching downloads and checksums. It also attaches the standalone demo and extension from `scripts/build_extension.py`. Check the extension version against its preview label and the README download URLs against the release tag.

To run the browser checks on Linux, install Playwright and Chromium in your development environment.

```sh
python -m pip install playwright
python -m playwright install chromium
python scripts/check_editor.py
python scripts/check_demo.py
```

Open `docs/index.html` directly to try the standalone ChatGPT → Claude demo. Keep the demo self-contained. Check the draft and sample reply with the budget excluded and included, then try a personal profile. The source HTML links to the GitHub checkout. The built demo downloads the matching extension directly.

The browser tests use temporary data and local chat fixtures. The separate semantic check downloads the default model and verifies retrieval with fictional notes.

For the browser extension, use Node 22+ and the Playwright environment above.

```sh
node --test scripts/*.test.mjs
python scripts/check_capture.py
python scripts/check_extension.py
python scripts/check_browser.py
```

The first three checks use synthetic chats, simulated Chrome extension APIs, two isolated Chromium file stores and a real loopback editor running in a temporary folder. The final check downloads the extension from the built demo, compares it to the ZIP, then installs it in a clean Playwright Chromium profile. It requires a browser policy that allows unpacked extensions. Keep grants and test memories in disposable profiles.
