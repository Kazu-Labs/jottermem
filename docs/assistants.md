# Use Jottermem with an assistant

## Share only what you choose

Open a topic or search in the [editor](../README.md#open-the-editor). Click **Copy context**, review every line and choose **Copy to clipboard**. Paste into your chat and add your question. The assistant receives what you paste. You can also copy just one memory with its copy icon.

This works with ChatGPT, Claude and other chats. You can stop here if you don’t want an assistant to access the folder directly.

## Browser extension

The optional beta extension works with desktop Chrome and Edge. It uses the active tab only when you open the extension and choose an action. There is no background sync.

1. Download [Jottermem-extension.zip](https://github.com/Kazu-Labs/jottermem/releases/download/v0.3.1/Jottermem-extension.zip) and extract it. Keep the folder in place.
2. Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. In the local editor at `http://127.0.0.1`, open **Copy context** and make your selection. Leave the preview open. Open the extension and click **Load open preview**. Alternatively paste text into the extension.
4. Review the text, give it a name and click **Save**. In a chat on `chatgpt.com`, `claude.ai` or `gemini.google.com`, open the extension, choose your snapshot and click **Insert**. Review the draft before sending it. If the site changes its editor, use **Copy** and paste manually.

A snapshot is a separate plain-text copy in local browser storage. Edits and deletions in Jottermem won’t update it. Use **Update** or **Remove** in the extension. Inserting text makes it available to the site immediately, even before you send the message.

## Connect a local MCP client

Use this option if the client can launch a local command over standard input and output (stdio). The client starts the server. The editor can be closed.

**Default access is read and write across all topics.** A client may send retrieved information to its AI provider. Profiles control manual copying. MCP permissions apply separately to each configured server connection.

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

### Limit access

In **Connect AI**, check **Read only** to omit the write tool. Check **Limit topics** and select the topics this connection needs before copying the config. You can also generate restricted files in the terminal.

```sh
jottermem-setup --backend local --path "/absolute/path/to/my memories" --read-only --topics learning,preferences
```

The flags set `JOTTERMEM_READ_ONLY=1` and `JOTTERMEM_TOPICS=learning,preferences` in the server configuration. Use comma-separated filenames without the `.md` suffix. An empty or invalid list prevents startup. Limits cover listing, searching, reading and writing through this portable MCP server. They follow filenames, so check permissions after renaming a topic or reusing its name. They don’t restrict other clients, the relay, SQLite or direct filesystem access. Use a separate folder for stronger separation.

### 3. Add the server to your client

| Client | Configuration |
| --- | --- |
| Claude Desktop | Open **Settings → Developer → Edit Config**. Use the generated `connect/claude_desktop_config.json`. |
| Claude Code | Use `connect/mcp.json` as the project’s `.mcp.json`. Keep personal paths and server settings out of shared commits. |
| Other local MCP clients | Use the command and environment variable in `connect/mcp.json` with the client’s stdio settings. |

Back up existing settings first. If the client already has an `mcpServers` object, copy only the **jottermem** entry into that object. Preserve other servers. The editor’s **Connect AI → Copy config** button also provides the JSON for the current folder. Restart the client and approve the server only if you trust it.

## Check the connection

For read-only access, save a fictional example in an allowed topic in the editor first. Ask the assistant to list topics and search for it. Check that restricted topics and the write tool are absent. For a writable connection that includes Learning, try both requests below.

> Use Jottermem to save “Show a short example first.” under Learning.

> Use Jottermem to list my topics and search for “example”.

Refresh the editor. You should see **Learning** and the new memory. You can delete the test memory from the editor.

If that doesn’t work, check the generated settings.

- **No tools appear.** The `command` should point to the installed `jottermem-portable-mcp` executable. Run `python -c "import shutil; print(shutil.which('jottermem-portable-mcp'))"` in the activated environment. If it prints `None`, revisit installation. If you moved the environment, regenerate the config and update the client.
- **Different memories appear.** Compare `JOTTERMEM_PORTABLE_PATH` with **Local folder**. A relative path can resolve differently in a client.
- **Tools are named `remember` and `recall`.** You connected the [SQLite server](python.md#sqlite-mcp-server). The editor’s server exposes `list_memory`, `read_memory`, `write_memory` and `search_memory`.
- **The client asks for a public URL.** Choose copy and paste. The editor is a local web page, not an MCP endpoint. The experimental [Drive relay](../src/jottermem/relay/README.md) requires self-hosting and a compatible bearer-token client. Selecting a synced Drive folder alone doesn’t enable remote access.

To disconnect, remove the Jottermem entry from the client configuration and restart the client. The Markdown files stay on your computer.
