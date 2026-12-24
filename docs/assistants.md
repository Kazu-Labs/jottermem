# Use Jottermem with an assistant

## Share only what you choose

Open a topic or search in the [editor](../README.md#open-the-editor). Click **Copy context**, review every line and choose **Copy to clipboard**. Paste into your chat and add your question. The assistant receives what you paste. You can also copy just one memory with its copy icon.

This works with ChatGPT, Claude and other chats. You can stop here if you don’t want an assistant to access the folder directly.

## Connect a local MCP client

Use this option if the client can launch a local command over standard input and output (stdio). The client starts the server. The editor can be closed.

**Access covers the whole folder**, including other topics. A client may send retrieved information to its AI provider. If you only want to share some memories, create a dedicated folder or use copy and paste.

### 1. Install the tools

Use Python 3.11 or later for the current MCP SDK. Run these commands in a terminal with the environment you use for Jottermem active.

```sh
python -m pip install --upgrade "jottermem[mcp]"
jottermem-setup
```

If you followed the [private environment guide](getting-started.md#install-in-a-private-environment), use the following commands instead. They make the installed server visible to the wizard for this terminal session.

**macOS and Linux**

```sh
source "$HOME/.jottermem-venv/bin/activate"
python -m pip install --upgrade "jottermem[mcp]"
jottermem-setup
```

**Windows PowerShell**

```powershell
$env:Path = "$HOME\.jottermem-venv\Scripts;$env:Path"
python -m pip install --upgrade "jottermem[mcp]"
jottermem-setup
```

### 2. Pick the same folder

In the editor, click **Local folder** and copy the full path. In the wizard, choose a local folder and enter that path. The wizard writes instructions and JSON files under `connect/` inside the folder. Rerunning setup replaces these generated files.

If you already know your folder, you can skip the prompts. Replace the example path with your own.

```sh
jottermem-setup --backend local --path "/absolute/path/to/my memories"
```

### 3. Add the server to your client

| Client | Configuration |
| --- | --- |
| Claude Desktop | Open **Settings → Developer → Edit Config**. Use the generated `connect/claude_desktop_config.json`. |
| Claude Code | Use `connect/mcp.json` as the project’s `.mcp.json`. Keep personal paths and server settings out of shared commits. |
| Other local MCP clients | Use the command and environment variable in `connect/mcp.json` with the client’s stdio settings. |

Back up existing settings first. If the client already has an `mcpServers` object, copy only the **jottermem** entry into that object. Preserve other servers. The editor’s **Connect AI → Copy config** button also provides the JSON for the current folder. Restart the client and approve the server only if you trust it.

## Check the connection

Try these two requests with fictional information.

> Use Jottermem to save “Show a short example first.” under Learning.

> Use Jottermem to list my topics and search for “example”.

Refresh the editor. You should see **Learning** and the new memory. You can delete the test memory from the editor.

If that doesn’t work, check the generated settings.

- **No tools appear.** The `command` should point to the installed `jottermem-portable-mcp` executable. Run `python -c "import shutil; print(shutil.which('jottermem-portable-mcp'))"` in the activated environment. If it prints `None`, revisit installation. If you moved the environment, regenerate the config and update the client.
- **Different memories appear.** Compare `JOTTERMEM_PORTABLE_PATH` with **Local folder**. A relative path can resolve differently in a client.
- **Tools are named `remember` and `recall`.** You connected the [SQLite server](python.md#sqlite-mcp-server). The editor’s server exposes `list_memory`, `read_memory`, `write_memory` and `search_memory`.
- **The client asks for a public URL.** Choose copy and paste. The editor is a local web page, not an MCP endpoint. The experimental [Drive relay](../src/jottermem/relay/README.md) requires self-hosting and a compatible bearer-token client. Selecting a synced Drive folder alone doesn’t enable remote access.

To disconnect, remove the Jottermem entry from the client configuration and restart the client. The Markdown files stay on your computer.
