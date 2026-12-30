# Jottermem

[![PyPI](https://img.shields.io/pypi/v/jottermem.svg)](https://pypi.org/project/jottermem/)
[![CI](https://github.com/Kazu-Labs/jottermem/actions/workflows/ci.yml/badge.svg)](https://github.com/Kazu-Labs/jottermem/actions/workflows/ci.yml)
[Public beta](https://github.com/Kazu-Labs/jottermem/releases/latest) · [Apache 2.0](https://github.com/Kazu-Labs/jottermem/blob/main/LICENSE)

**Switch AI. Keep your context.** Save preferences and project notes locally. Review what to bring into your next chat and choose when to send it. No Jottermem account or API key required.

[Try a handoff](#try-a-handoff) · [Open the editor](#open-the-editor) · [Connect an assistant](#connect-an-assistant) · [Use Python](#add-memory-to-a-python-app) · [Get help](#get-help)

## Try a handoff

**Start in ChatGPT. Pick up in Claude.** [Download the interactive demo](https://github.com/Kazu-Labs/jottermem/releases/download/v0.6.0/Jottermem-demo.html) and open it in your browser. Choose which details from a sample Kyoto trip to carry over. Toggle **Budget** to see exactly what changes in the draft, then choose **See sample reply**. The conversation is simulated in your tab. No account, installation or chat access is needed.

**Try your own notes** opens a blank profile. Copy the result into a chat or save a Markdown file before reloading. To work with real conversations, [set up the v0.9 extension preview](#connect-an-assistant). Install the extension separately from the Python package or desktop app.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Kazu-Labs/jottermem/v0.6.0/docs/handoff-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/Kazu-Labs/jottermem/v0.6.0/docs/handoff-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Kazu-Labs/jottermem/v0.6.0/docs/demo-dark.gif">
  <img alt="A Kyoto trip handoff from ChatGPT to Claude. Selecting Budget adds $60 to the draft. Clearing it removes the amount from the sample reply." src="https://raw.githubusercontent.com/Kazu-Labs/jottermem/v0.6.0/docs/demo-light.gif">
</picture>

[Watch the handoff video](https://github.com/Kazu-Labs/jottermem/raw/refs/tags/v0.6.0/docs/handoff.mp4) · [Download the Chrome or Edge extension](https://github.com/Kazu-Labs/jottermem/releases/download/v0.6.0/Jottermem-extension.zip)

## On your phone

The [mobile source preview](https://github.com/Kazu-Labs/jottermem/blob/main/docs/mobile.md) lets you review shared text on iPhone or Android, copy selected memories into a chat, and sync with the desktop extension through an encrypted folder. Native chat apps stay private until you share text. This preview requires a separate build and is outside the v0.6.0 downloads.

For compatible assistants, the [optional self-hosted remote MCP server](https://github.com/Kazu-Labs/jottermem/blob/main/docs/mobile.md#optional-remote-mcp) lets you approve access to selected Markdown topics. Access starts read-only.

## Open the editor

**Desktop beta** · [Download for macOS, Windows or Linux](https://github.com/Kazu-Labs/jottermem/releases/tag/v0.6.0). Extract the archive and open Jottermem. The launcher opens your browser and runs the editor locally. Close the launcher to stop it. These builds include Python and are unsigned. If your system blocks them, use the Python instructions below.

**Python** · The editor requires Python 3.9+ and has no package dependencies. We recommend [Python 3.11 or newer](https://www.python.org/downloads/) for assistant integrations.

In a terminal with Python available, run these two commands. No Git clone is needed.

```sh
python -m pip install --upgrade jottermem
python -m jottermem
```

On macOS or Linux, try `python3` in both commands. On Windows, try `py`. If your system manages Python or blocks the install, follow the [isolated installation guide](https://github.com/Kazu-Labs/jottermem/blob/main/docs/getting-started.md#install-in-a-private-environment).

Your browser opens the editor. Leave the terminal running. Press **Ctrl+C** in the terminal to stop it. Next time, run just `python -m jottermem` with the same Python environment.

### Try it in a chat

1. Choose **Build a starter profile** in the empty editor. Give it a name like **Python tutor**.
2. Answer any of the three questions or choose **Use example** to try the Python prompts. Edit the answers and select **Save profile**.
3. Choose **Copy context → Copy to clipboard** after reviewing the notes. Paste into a chat and ask **How does a Python dictionary work?** Open the same profile in the sidebar next time.

Watch the [22-second editor walkthrough](https://github.com/Kazu-Labs/jottermem/raw/refs/tags/v0.6.0/docs/jottermem-demo.mp4) to see how to save a **Python tutor** profile while keeping a travel note private.

Already have notes? Use **+** beside **Profiles** to combine memories across topics or start with guided questions.

Pin frequently used notes, press **/** to search or open **Trash** to restore a deletion. [See editing, import and optional local semantic search](https://github.com/Kazu-Labs/jottermem/blob/main/docs/getting-started.md#manage-your-memories).

### Where your memories live

Click **Local folder** to see the path. By default, Jottermem uses `~/jottermem` in your home directory. Back up the whole folder, including `index.json`, which holds profiles, pins and deleted items until you permanently remove them from Trash. Use a dedicated folder outside any Git checkout.

The files are plain text. Anyone with file access can read them. The editor makes no requests to AI providers. Pasting into a chat, enabling folder sync or connecting an assistant can share data with other services.

[Choose a folder, edit memories or restore a backup →](https://github.com/Kazu-Labs/jottermem/blob/main/docs/getting-started.md#manage-your-memories)

## Connect an assistant

### Choose a memory mode · Source preview

The [new preview](https://github.com/Kazu-Labs/jottermem/blob/main/docs/assistants.md#what-happens-automatically) adds three choices in extension setup and **Connect AI** for Markdown MCP clients. Build from this checkout to try them. The v0.6.0 downloads use the previous controls.

| Mode | When to use it |
| --- | --- |
| **Manual** | Save and bring back details only when you ask. |
| **Smart** (recommended) | Keep clear preferences, decisions and progress. Review uncertain suggestions. |
| **Automatic** | Save more recognized facts and proactively look for useful context. |

Choose separately for each site or MCP connection. The extension works locally on connected desktop sites. MCP clients decide when to call tools. Remote access starts read-only. Native phone apps still require sharing text or using a compatible connector.

**Copy context** works with any chat. The [desktop browser extension](https://github.com/Kazu-Labs/jottermem/blob/main/docs/assistants.md#browser-extension) can insert a saved memory into a ChatGPT, Claude or Gemini draft when you choose.

### Browser extension · v0.9 preview

**Start in ChatGPT and pick up in Claude.** The preview works entirely in desktop Chrome or Edge. No Python, terminal or API key is needed for the extension. You can also [connect the extension to the v0.6.0 editor](https://github.com/Kazu-Labs/jottermem/blob/v0.6.0/docs/assistants.md#one-library) to sync saved notes with your Markdown folder.

1. [Download the extension ZIP](https://github.com/Kazu-Labs/jottermem/releases/download/v0.6.0/Jottermem-extension.zip) and extract it. In Chrome or Edge 127+, turn on **Developer mode** and use **Load unpacked** to select the extracted folder containing `manifest.json`. [Step-by-step setup](https://github.com/Kazu-Labs/jottermem/blob/v0.6.0/docs/assistants.md#install-and-try-it)
2. On **Home**, choose **Try a sample handoff** to see the flow without granting access. Then connect ChatGPT and Claude, or choose **Start without site access**. Keep the example or write your own preference and choose **Save memory**.
3. Review the saved text. Choose **Continue in Claude** to open it in a new draft, or **Copy draft** to paste it yourself. Jottermem never presses Send.

**Want to continue a real project?** For a review before each update, select **Ask first** and enable **Summaries** for ChatGPT in Settings. Try “I’m building Wander. We chose Next.js. We finished the map. Should we add offline mode?” Open the extension and choose **Save summary**. On Home, use **Choose details** to leave anything private out of the next draft.

**Already in Claude?** Type “Continue Wander” in a connected chat. Open the Jottermem button to review the match. Use **Choose details** to leave out lines, then **Add context here** or **Dismiss**. The website can read text as soon as it enters the draft.

<p align="center">
  <img src="https://raw.githubusercontent.com/Kazu-Labs/jottermem/v0.6.0/docs/chatgpt-handoff.png" width="36%" alt="ChatGPT side panel showing the saved Wander project and Continue in Claude button.">
  <img src="https://raw.githubusercontent.com/Kazu-Labs/jottermem/v0.6.0/docs/claude-suggestion.png" width="36%" alt="Claude side panel showing the selected Wander details with a progress update excluded from the draft.">
</p>

**Just one detail?** Highlight text in ChatGPT, Claude or Gemini, right-click and choose **Remember with Jottermem**. Edit the selection before saving. The side panel also lets you [pause a conversation, undo a save or forget linked notes](https://github.com/Kazu-Labs/jottermem/blob/v0.6.0/docs/assistants.md#in-the-chat).

**Switching back?** Once a project has two saved conversations, choose **Build recap** on Home. Pick decisions and progress from both assistants. Check the draft preview before choosing where to continue.

**Home** groups named projects across chats. **Memories** searches saved excerpts, topics and sources, and lets you correct old details. **Pause capture** stops automatic capture and draft matching across enabled sites. **Settings** controls permissions, optional [Markdown editor access and encrypted device sync](https://github.com/Kazu-Labs/jottermem/blob/v0.6.0/docs/assistants.md#one-library).

Matching runs locally. It can miss details and private information. Review what you share. [How summaries work](https://github.com/Kazu-Labs/jottermem/blob/v0.6.0/docs/assistants.md#conversation-summaries)

### Bring your existing notes

- **Memories → Import** reads ChatGPT and Claude exports, supported Gemini activity JSON, Markdown and text files locally. Check only the details you want to keep. Connected libraries receive the selected memories.
- **Settings → Backups and version history** downloads an encrypted copy. Store the recovery code separately. Local history can include notes you delete.
- **Settings → Sync devices** connects two computers through a folder your file provider syncs. Pair with a code or QR scan.
- **Settings → Automatically add trusted preferences** lets you approve specific writing preferences for new drafts on ChatGPT, Claude or Gemini. This is off by default. The site can read added text immediately. Editing a preference ends its approval.

Press **/** on Home to search. Type a project name in a connected chat to see why a memory matches. Temporary notes leave suggestions after seven days and stay available for review. Find experimental Perplexity, Copilot and Grok support under **Settings → More assistants**.

[Import, recovery and pairing guide](https://github.com/Kazu-Labs/jottermem/blob/v0.6.0/docs/assistants.md#try-the-v09-preview) · [Extension privacy](https://github.com/Kazu-Labs/jottermem/blob/v0.6.0/docs/extension-privacy.md)

### Connect an MCP client

For direct folder access, use a trusted client that supports local [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) servers.

```sh
python -m pip install --upgrade "jottermem[mcp]"
jottermem-setup
```

Choose the same folder shown in the editor. By default, the server can read and write all topics. Use `jottermem-setup --read-only --topics learning,preferences` to limit access, or select **Connect AI → Read only → Limit topics** in the editor. The wizard writes `connect/codex.toml` for Codex and JSON files for Claude Desktop, Claude Code and Cursor. In the editor, choose your assistant under **Connect AI** to copy the configuration with the same permission options. Follow the [client setup and connection check](https://github.com/Kazu-Labs/jottermem/blob/main/docs/assistants.md) to finish. Installing the package alone doesn’t connect a chat.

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
