# Jottermem

[![CI](https://github.com/Kazu-Labs/jottermem/actions/workflows/ci.yml/badge.svg)](https://github.com/Kazu-Labs/jottermem/actions/workflows/ci.yml)
[![PyPI](https://img.shields.io/pypi/v/jottermem.svg)](https://pypi.org/project/jottermem/)

Keep details you would otherwise retype in every AI chat. Save preferences, project decisions and personal context in a local Markdown folder. Review what you share before pasting it into a conversation.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Kazu-Labs/jottermem/main/docs/editor-dark.png">
  <img alt="Jottermem’s local editor with a memory composer, topic sidebar and editable examples" src="https://raw.githubusercontent.com/Kazu-Labs/jottermem/main/docs/editor-light.png">
</picture>

## Open the editor

Run these commands in a terminal with Python 3.9 or later. The editor uses only the Python standard library.

```sh
python -m pip install --upgrade jottermem
python -m jottermem
```

The browser opens automatically. Leave the terminal running and press **Ctrl+C** to stop. You can also start the editor with `jottermem-app`. To install from a source checkout, use `python -m pip install .` in the repository folder.

1. **Save a memory.** Choose an example to edit or write your own, such as “When explaining code, show a short Python example first.” Choose a topic and press **Save memory**.
2. **Find it again.** Press **/** to search or open a topic. Use the pencil to edit one memory, or **Edit Markdown** to change the whole file.
3. **Use it in a chat.** Choose **Copy context** to preview just the visible list. Edit the preview, copy it and paste it into ChatGPT, Claude or another assistant. Try asking “Using these preferences, explain how a cache works.”

The editor follows your system appearance. Use the sun or moon to override it. **Ctrl+Enter** or **⌘+Enter** saves a draft.

### Where your memories live

The default folder is `~/jottermem`. Select **Local folder** to see its exact location. To use a different folder or port, run the following command.

```sh
python -m jottermem --path "my memories" --port 8766
```

Use a dedicated folder. Each topic has a Markdown file with one bullet per memory. The editor also maintains `index.json`. Back up the entire folder before bulk edits. The files are plain text. Anyone with file access can read them, and sync services may upload them. The local editor listens only on this computer. It makes no requests to AI providers.

## Connect an assistant

Copying context works without an account or integration. For automatic access, use a trusted client that runs local [MCP](https://modelcontextprotocol.io/) servers. Python 3.11+ is recommended.

```sh
python -m pip install --upgrade "jottermem[mcp]"
jottermem-setup
```

Select the same folder as the editor. The wizard creates a `connect` directory with client configuration and instructions. You can also choose **Connect AI** in the editor and merge the displayed configuration into your client’s settings. Restart the client and ask it to list your memory topics. Connected clients can read and write this folder.

For remote clients, see the experimental [Drive relay](https://github.com/Kazu-Labs/jottermem/blob/main/src/jottermem/relay/README.md). It needs a host, a Google OAuth app and a client that accepts a manually supplied bearer token.

## Add memory to a Python app

The Python library stores data in a separate SQLite file. It supports similarity search, deduplication and a history of changing facts.

```python
from jottermem import Memory

with Memory("agent.db") as memory:
    memory.remember("I live in Lisbon.", key="city")
    memory.remember("I live in Oslo.", key="city")
    print(memory.recall("Where do I live?", k=1)[0].memory.text)
    # I live in Oslo.
```

| Goal | Entry point | Storage |
| --- | --- | --- |
| Edit memories or copy them to any chat | `jottermem-app` | Markdown folder |
| Share the editor’s topics with a local MCP client | `jottermem-portable-mcp` | Same Markdown folder |
| Search facts from Python or an agent | `Memory` or `jottermem-mcp` | SQLite database |

The folder and database are independent. See the [Python guide](https://github.com/Kazu-Labs/jottermem/blob/main/docs/python.md), [runnable example](https://github.com/Kazu-Labs/jottermem/blob/main/examples/quickstart.py) and [benchmarks](https://github.com/Kazu-Labs/jottermem/blob/main/BENCHMARKS.md).

## Development

Use a virtual environment with Python 3.12 to run the full suite. The tests use temporary stores and simulated services. No Google credentials are needed.

```sh
python -m venv .venv
source .venv/bin/activate  # Windows PowerShell uses .venv\Scripts\Activate.ps1
python -m pip install -e ".[dev,mcp,relay]"
python -m pytest -q
mypy src/jottermem
python -m jottermem --path .venv/demo
```

The editor lives in [portable](https://github.com/Kazu-Labs/jottermem/tree/main/src/jottermem/portable). Restart the server after changing its Python, CSS, JavaScript or SVG files. The [SQLite](https://github.com/Kazu-Labs/jottermem/blob/main/docs/design/sqlite.md) and [portable memory](https://github.com/Kazu-Labs/jottermem/blob/main/docs/design/portable.md) plans record the original product ideas. See the [license](https://github.com/Kazu-Labs/jottermem/blob/main/LICENSE) for Apache 2.0 terms.

Maintainers publish through the [release workflow](https://github.com/Kazu-Labs/jottermem/blob/main/.github/workflows/publish.yml) by updating the version in `pyproject.toml` and `src/jottermem/__init__.py` and creating a matching GitHub Release.
