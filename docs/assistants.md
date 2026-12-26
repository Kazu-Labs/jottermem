# Use Jottermem with an assistant

## Share only what you choose

Open a topic or search in the [editor](../README.md#open-the-editor). Click **Copy context**, review every line and choose **Copy to clipboard**. Paste into your chat and add your question. The assistant receives what you paste. You can also copy just one memory with its copy icon.

This works with ChatGPT, Claude and other chats. You can stop here if you don’t want an assistant to access the folder directly.

## Browser extension

The **0.4.0 extension preview** adds optional capture, suggestions and encrypted device sync. It runs on desktop Chrome and Edge 127+ without the local editor or an API key. The published v0.3.1 ZIP supports manual snapshots only.

### Install and try it

1. Use the `extension/` directory from this checkout or extract the preview ZIP into a permanent folder. In `chrome://extensions` or `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the directory containing `manifest.json`. Pin Jottermem in the toolbar. To update an unpacked install, keep the same path and click **Reload** on the extension card.
2. Open Jottermem → **Settings**. Choose **Ask first** for ChatGPT and Claude and allow each requested site. Gemini works the same way. Permissions and capture choices are separate on each device.
3. In a new ChatGPT chat, send a fictional example such as “I’m learning Python. I prefer short examples.” Look for **Remember this?** or a number on the toolbar icon. Open the extension to edit, save or ignore each suggestion.
4. Open Claude and type “Help me with a Python function.” Pause for a moment and open Jottermem. Choose a related memory and click **Insert**. Review the draft before sending. The site can read inserted text immediately.

### What happens automatically

| Site setting | Behavior |
| --- | --- |
| Off (default) | Use manual save, copy and insert. No automatic chat access. |
| Ask first | Get suggestions from newly sent messages. Save only what you approve. |
| Auto-save | Save matching details immediately. Review, edit or remove them from the extension. Connected devices receive saved changes. |

On enabled sites, Jottermem compares draft words and common topics with saved notes locally. It displays up to three matches in the extension. It never automatically inserts a note or sends a message. Disable a site by switching it to **Off**.

Capture checks a send gesture and a matching new user turn. It skips existing history and assistant replies. Short English statements such as “I use TypeScript” are recognized by local rules. Some statements will be missed or misclassified. Filters for likely secrets are imperfect. Keep capture off in sensitive chats. Private browsing is disabled. If a site changes its layout or a send goes undetected, save a note manually in the popup.

Pending suggestions stay in browser session storage for up to about 15 minutes and are cleared on tab close or reload. Drafts are processed in memory. Saved notes are plain text in the local browser profile. The extension sends no text to a model or Jottermem server.

### Sync computers

1. On the first computer, create a dedicated empty directory inside a folder already synced by a desktop client such as Dropbox, Google Drive or OneDrive. Make the directory available offline on both machines. Use a different folder from the editor’s Markdown library.
2. In extension **Settings → Sync devices**, select **Choose a new folder**. Grant read and write access. Use **Copy sync code** and store it in a password manager. Keep the code outside the synced folder. Anyone with both the code and the files can decrypt the library.
3. Wait for a `jottermem-….jms` file to reach the second computer. Install the preview there, choose **Join another device**, paste the code and select the matching directory. Existing saved memories on both devices will merge.
4. Save a test note and reopen the extension on the other computer after your provider finishes. Jottermem checks the folder after changes and about once a minute while the browser runs. **Sync now** checks immediately and can restore folder permissions. A successful check confirms local file access. Delivery depends on the provider.

Sync covers all saved extension memories, including older snapshots. Drafts, pending suggestions, site permissions, editor files and the SQLite library stay separate. Each browser writes its own AES-GCM encrypted snapshot with a random nonce. The sync code represents a randomly generated 256-bit key. Device identifiers, file sizes and modification times are visible to the provider. Keep a backup of the code. There is no server recovery.

Offline changes merge by memory ID. Edits with larger revision counters win. Simultaneous edits at the same revision use a stable device-ID tie break. A removal wins over offline edits to the same ID. Separately created notes can appear twice. Older encrypted copies may remain on disconnected devices or in provider history. **Disconnect** stops syncing on that computer and keeps its local library. To revoke access to future updates, move trusted devices to a fresh folder with a new code.

If the code is wrong or a file is incomplete, sync stops and keeps the local library. Check **Settings**, confirm files are fully downloaded, and retry. Sync snapshots have an 8 MB size limit. Keep backups before changing folders.

### Move notes between the editor and extension

Open **Copy context** in the local editor at `http://127.0.0.1`. While the preview is open, open the extension and choose **Load open preview**. Review, name and save it. Alternatively paste text directly into the extension. Use **Copy** for manual sharing.

For the other direction, choose **Export Markdown** and then **Import memories** in the editor. The download is an unencrypted copy. Each extension memory becomes one bullet with line breaks flattened. Names and profile links are not transferred. Changes to either copy stay independent.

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
