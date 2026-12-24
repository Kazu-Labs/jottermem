# Jottermem

[![PyPI](https://img.shields.io/pypi/v/jottermem.svg)](https://pypi.org/project/jottermem/)
[![CI](https://github.com/Kazu-Labs/jottermem/actions/workflows/ci.yml/badge.svg)](https://github.com/Kazu-Labs/jottermem/actions/workflows/ci.yml)
[Public beta](https://github.com/Kazu-Labs/jottermem/releases/latest) · [Apache 2.0](https://github.com/Kazu-Labs/jottermem/blob/main/LICENSE)

**Save the details you keep retyping into AI chats.** Jottermem keeps preferences and project notes in Markdown files on your computer. Choose what to copy into ChatGPT, Claude or any other chat. The editor runs locally without an account, API key or third-party Python packages.

[Open the editor](#open-the-editor) · [Connect an assistant](#connect-an-assistant) · [Use Python](#add-memory-to-a-python-app) · [Get help](#get-help)

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Kazu-Labs/jottermem/main/docs/editor-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/Kazu-Labs/jottermem/main/docs/editor-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Kazu-Labs/jottermem/main/docs/demo-dark.gif">
  <img alt="Jottermem demo showing how to save a Python learning preference, preview the Learning topic and copy it to the clipboard." src="https://raw.githubusercontent.com/Kazu-Labs/jottermem/main/docs/demo-light.gif">
</picture>

In the [18-second demo (MP4)](https://github.com/Kazu-Labs/jottermem/raw/refs/heads/main/docs/jottermem-demo.mp4), **Copy context** puts only the open **Learning** topic on the clipboard. The travel note stays private.

## Open the editor

Install [Python](https://www.python.org/downloads/) if needed. The editor supports Python 3.9+. We recommend 3.11 or newer, especially for assistant integrations.

In a terminal with Python available, run these two commands. No Git clone is needed.

```sh
python -m pip install --upgrade jottermem
python -m jottermem
```

On macOS or Linux, try `python3` in both commands. On Windows, try `py`. If your system manages Python or blocks the install, follow the [isolated installation guide](https://github.com/Kazu-Labs/jottermem/blob/main/docs/getting-started.md#install-in-a-private-environment).

Your browser opens the editor. Leave the terminal running. Press **Ctrl+C** in the terminal to stop it. Next time, run just `python -m jottermem` with the same Python environment.

### Try it in a chat

1. Type **I’m learning Python. Show a small example before explaining the theory.** Choose **General** or create a topic called **Learning**, then click **Save memory**.
2. Open the topic or press **/** and search for **learning**. Click **Copy context** to preview the matching memories. Remove anything you want to keep private, then click **Copy to clipboard**.
3. Paste the text into a new chat and add **How does a Python dictionary work?** You’ve given the assistant your preferences without retyping them. Editing the preview leaves the original memories intact.

### Where your memories live

Click **Local folder** to see the path. By default, Jottermem uses `~/jottermem` in your home directory. Back up the whole folder, including `index.json`. Use a dedicated folder outside any Git checkout.

The files are plain text. Anyone with file access can read them. The editor makes no requests to AI providers. Pasting into a chat, enabling folder sync or connecting an assistant can share data with other services.

[Choose a folder, edit memories or restore a backup →](https://github.com/Kazu-Labs/jottermem/blob/main/docs/getting-started.md#manage-your-memories)

## Connect an assistant

**Copy context** works with any chat. To let a trusted assistant read and write your Markdown folder directly, use a client that supports local [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) servers.

```sh
python -m pip install --upgrade "jottermem[mcp]"
jottermem-setup
```

Choose the same folder shown in the editor. The wizard writes client configuration files in `connect/`. Follow the [client setup and connection check](https://github.com/Kazu-Labs/jottermem/blob/main/docs/assistants.md) to finish. Installing the package alone doesn’t connect a chat.

## Add memory to a Python app

The same package includes a separate SQLite library. Use a stable key for a fact that changes over time.

```python
from jottermem import Memory

with Memory("agent.db") as memory:
    memory.remember("I live in Lisbon.", key="city")
    memory.remember("I live in Oslo.", key="city")
    print(memory.recall("Where do I live?", k=1)[0].memory.text)
    # I live in Oslo.
```

| If you want to… | Use | Data location |
| --- | --- | --- |
| Browse, edit and copy memories | `python -m jottermem` | Markdown folder |
| Let an assistant use those same topics | `jottermem-portable-mcp` | Same Markdown folder |
| Rank facts and keep a history of changes | `Memory` or `jottermem-mcp` | Separate SQLite file |

The two stores do not sync. See the [Python guide](https://github.com/Kazu-Labs/jottermem/blob/main/docs/python.md), [runnable example](https://github.com/Kazu-Labs/jottermem/blob/main/examples/quickstart.py) and [benchmarks](https://github.com/Kazu-Labs/jottermem/blob/main/BENCHMARKS.md).

## Get help

- **Browser didn’t open?** Copy the local address printed in the terminal into a browser on the same computer. See [troubleshooting](https://github.com/Kazu-Labs/jottermem/blob/main/docs/getting-started.md#troubleshooting) for other common issues.
- **Found a bug?** [Open an issue](https://github.com/Kazu-Labs/jottermem/issues/new) with your OS, Python version and steps using fictional data. Remove private memories, credentials and personal paths.
- **Want to contribute?** See the [development guide](https://github.com/Kazu-Labs/jottermem/blob/main/CONTRIBUTING.md).
