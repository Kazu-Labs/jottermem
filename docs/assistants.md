# Use Jottermem with an assistant

## Share only what you choose

Open a topic or search in the [editor](../README.md#open-the-editor). Click **Copy context**, review every line and choose **Copy to clipboard**. Paste into your chat and add your question. The assistant receives what you paste. You can also copy just one memory with its copy icon.

This works with ChatGPT, Claude and other chats. You can stop here if you don’t want an assistant to access the folder directly.

## Browser extension

The **v0.9 preview** runs in desktop Chrome or Edge 127+ without Python or an account with Jottermem. The extension is a separate download. Connecting it to the local Markdown editor requires Jottermem 0.5.0 or later. [How the extension handles your data](extension-privacy.md)

### Install and try it

1. [Download the extension ZIP](https://github.com/Kazu-Labs/jottermem/releases/download/v0.6.0/Jottermem-extension.zip) or choose **Get Jottermem → Download extension ZIP** in the packaged demo. Extract `Jottermem-extension.zip` into a folder you’ll keep. If you have a [GitHub source ZIP](https://github.com/Kazu-Labs/jottermem/archive/refs/heads/main.zip) or the full preview bundle, use the **extension** folder inside it.
2. Paste `chrome://extensions` or `edge://extensions` into a new tab. Turn on **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`. Pin Jottermem from the browser’s Extensions menu. If your organization blocks unpacked extensions, use the [manual editor](../README.md#open-the-editor).
3. **Home** opens automatically. Select your assistants and approve access only for the sites you choose, or select **Start without site access**. All sites start off. In the source preview, choose a [memory mode](#what-happens-automatically) before connecting. Reading assistant replies is a separate opt-in.
4. Edit the example or keep “I prefer short answers.” Choose **Save memory**. Review the saved text, then **Copy draft** or **Continue in Claude**. Connecting a second assistant from Home asks for that site alone and turns on review before saving. You still choose when to put the memory into a draft.

**Already installed?** Back up your notes. Replace the files in the original extension folder, click **Reload** on the extensions page and refresh open chats. Changing the folder path can create a separate browser library.

**Try capturing from a chat.** Before saving your first memory, expand **Try saving from ChatGPT instead** on Home. Copy the example, open ChatGPT and send it. In **Ask first** mode, open Jottermem in that tab and review the suggestion. If a reply changes the suggestion while you’re editing, choose **Review update**. Check **Your previous edits** before saving. Those edits last only in the open popup. For project handoffs, see [Conversation summaries](#conversation-summaries).

### Try the v0.9 preview

The v0.6.0 release includes the v0.9 extension preview. Choose **Try a sample handoff** on Home for a fictional conversation. Change what’s checked and compare the sample reply. The example needs no site permissions and saves nothing.

**Bring your notes.** Choose **Memories → Import**. Select ChatGPT or Claude `conversations.json`, Gemini Takeout `MyActivity.json` with English “Prompted” or “Asked” entries, or Markdown and plain text files. You can select a ZIP containing these files, including an Obsidian vault. Extract larger archives first. Imports accept up to 40 MB of files and 2,000 supported entries, and show up to 500 candidates at a time. Try smaller batches for the rest.

Jottermem reads user messages on the active ChatGPT branch and human turns in Claude exports. It looks for useful details locally and skips assistant replies. Markdown and text files become individual lines. Inspect each candidate for sensitive or outdated content. No boxes start checked. Selected notes join your library and sync to connected editors and devices.

**Find a memory.** Press `/` on Home to search, filter by type or source, or open **Needs review**. Temporary notes leave draft suggestions after seven days on this device, or if the local date is unknown. They remain available for manual review. Type a project name or “pick up where we left off” in a connected chat. The panel explains the match. Related words and some multilingual preferences are recognized locally. Results are suggestions. **Build recap** leaves explicitly replaced choices unchecked when it recognizes a switch.

**Add a writing preference.** Save “I prefer short answers.” Open **Settings → Automatically add trusted preferences**, select the exact text and choose **Save for Claude**. Try typing a question in a new Claude chat. After a pause, Jottermem can append approved text to the focused draft. The site sees the text immediately. You can edit or remove it before sending. This is separate from Auto-save. You can authorize up to three preferences per connected ChatGPT, Claude or Gemini site. Editing a note or disconnecting the site invalidates approval. Uncheck the preference and save to turn it off. Pause capture to suspend additions.

**Back up and recover.** In **Settings → Backups and version history**, choose **Download backup**. Save the `.jmb` file and use **Copy recovery code** to put the code in a password manager. Your device sync code is separate. To recover, expand **Restore a downloaded backup**, paste the recovery code and choose your file. Select the notes to add. Identical notes are skipped and existing versions are preserved. Restored memories get new IDs without automatic sharing permissions.

Enable **Keep the last 12 versions** for local history. Downloads also create a local copy. History can contain deleted notes. Use **Clear history and reset code** to remove local versions and the recovery code. Save the code first if you still need your downloaded files. Uninstalling clears local history.

**Pair a computer.** In **Settings → Sync devices**, expand **Where should I put the folder?** for provider instructions. After setting up sync, choose **Show QR code**. On the other computer select **Join another device** and scan with your camera, select a QR image or paste the code. Choose the same synced folder on both devices. Treat images of the code like the key itself. See [device sync](#sync-computers) for details.

**Experimental assistants.** Perplexity, Copilot and Grok are under **Settings → More assistants**. Enable each separately. Layout changes can break detection. Use manual copy if a draft cannot be filled.

### In the chat

Open the Jottermem button on a connected chat to review suggestions in the browser side panel. To save a specific excerpt, highlight up to 5,000 characters and right-click **Remember with Jottermem**. This also works as a manual action on supported sites without ongoing site access. Check the text, edit it and choose **Save memory**. If a chat summary changes while you edit it, choose **Review changes** to compare the new text with **Your previous edits**.

Try “Keep it brief, please.” Indirect requests still need review with Auto-save on. Jottermem can recognize equivalent preferences and ask you to resolve contradictory ones. Local matching is approximate.

Type a saved project name in a connected chat to look for a match. Use **Choose details** to select lines and check the exact preview. The panel flags notes last changed on this browser more than 90 days ago. **Add context here** appends to your current draft. **Continue in** opens a new draft in another connected assistant. **Dismiss** hides matches for the current draft. The site can read inserted text before you send it.

Open **Privacy & activity** in the panel.

- **Pause this conversation** leaves other chats active. **Pause all sites for one hour** resumes when the browser handles the timer or restarts after the hour. You can resume earlier.
- **Undo last save** is available while the last saved version is unchanged in this browser session. It removes a new note or restores the previous version.
- **Forget this conversation** shows the linked memories first. **Confirm and forget** removes those notes, clears pending suggestions and pauses this chat. Deletions propagate to connected libraries. It cannot retract drafts, delete the chat on the assistant’s site or identify every manually copied note. Check **Memories** for older or unlinked copies.
- **View draft history** shows the last 20 successful insertions in this browser session, including destination, time and exact text. It excludes clipboard copies and cannot tell whether you sent a message. Use **Clear history** to erase the list.

### Find, correct or pause

- **Home** groups summaries with matching project names and keeps their source conversations separate. Choose the conversation you want to share. A vague name or a chat without a clear project can result in separate entries or an incorrect grouping.
- **Memories** searches saved text, topics and sources. Source filters include summaries and facts captured on this browser. Older or synced notes without a source appear under **Notes**. Open a result to edit or remove it. Search covers saved excerpts, not a chat transcript.
- Conflicting time zones, locations, names, preferred languages and answer lengths can trigger **Replace**, **Keep both** or **Ignore**, even in Auto-save mode. Memories also flags likely conflicts among existing notes. You decide which details to keep.
- **Pause capture** stops automatic capture and draft matching everywhere in this browser and clears pending suggestions. It stays paused until you resume. Existing notes remain available for manual sharing. Sync continues if connected.

### One library

Open the [desktop editor](getting-started.md#desktop-downloads) or run these commands with Python 3.9+.

```sh
python -m pip install --upgrade jottermem
python -m jottermem
```

Back up the entire Markdown folder, including `index.json`, before connecting. In the editor tab, open the Jottermem extension and choose **Connect library**. This merges **all saved notes in both directions**. Connected devices also receive those notes.

The extension works while the editor is closed. Run the editor again and open its tab to catch up automatically. The extension checks on saves, when opened and roughly every minute while your browser runs. Reload the editor if the **Library updated** prompt appears. A non-empty draft is never refreshed automatically.

The extension’s topic field maps to a Markdown topic. Saved bullets, edits and deletions travel both ways. Multi-line snapshots appear as a single bullet in Markdown. Unrelated prose stays in the file. Pins, profiles and Trash stay in your editor. A browser deletion of an existing Markdown memory goes to Trash. Restoring it creates a new synced memory. Raw Markdown replacements can appear as a removal and a new memory. The Python SQLite library remains independent.

**Disconnect** in extension settings stops syncing the local library. To revoke all browser links at the editor, choose **Local folder → Disconnect all browsers**. Existing copies remain on each side, including any devices already syncing. If you want to switch libraries, disconnect first. Connecting another folder will merge your existing browser notes into it.

### What happens automatically

**Source preview.** Run `python scripts/build_extension.py` from this checkout and use `dist/Jottermem-extension.zip` for preview 2. The published v0.6.0 ZIP uses the original Ask first and Auto-save controls. Existing site settings keep their original scope when upgraded. Smart is preselected for new connections during onboarding. Adding another site later from Home starts it in Ask first.

Try connecting ChatGPT and Claude in **Smart**. Send “I’m building Wander. We chose Python. We finished the map.” in ChatGPT. Type “Continue Wander” in Claude and open Jottermem to review the match. To save only when asked, change the site to **Manual** in Settings.

| Site setting | Behavior |
| --- | --- |
| Off (default) | Use manual save, copy and insert. No automatic chat access. |
| Manual | Keep site permission for deliberate handoffs. Stop background capture and draft matching, and remove trusted insertion approvals. |
| Smart | Save recognized writing preferences and project updates from your sent messages. Review other facts, conflicts and flagged personal details. |
| Automatic | Also save other recognized facts such as “I use Rust.” Inferred preferences, conflicts and flagged details still need review. |
| Ask first | Review every suggestion. Select **Review every save** in setup or **Ask first** in Settings. |
| Auto-save (existing installs) | Keep previous automatic capture settings until you choose a new mode. |

On sites with capture enabled, Jottermem compares draft words and common topics with saved notes locally. It displays up to three matches in the extension. Insertion requires a user action by default. The v0.9 preview has a separate opt-in for writing preferences. Jottermem never sends a message. Disable a site by switching it to **Off**.

Capture checks a send gesture and a matching new user turn. It skips existing history. Reading new replies requires enabling summaries for the selected sites. Short English statements such as “I use TypeScript” are recognized by local rules. Some statements will be missed or misclassified. Filters for likely secrets are imperfect. Keep capture off in sensitive chats. Private browsing is disabled. If a site changes its layout or a send goes undetected, save a note manually in the popup.

Pending suggestions stay in browser session storage for up to about 15 minutes and are cleared on tab close or reload. Drafts are processed in memory. Saved notes are plain text in the local browser profile. The extension runs its matching rules locally. Only saved notes go to your connected editor or encrypted folder.

### Conversation summaries

1. In extension **Settings**, choose **Ask first** for ChatGPT and Claude. Check **Summaries** beside ChatGPT. To summarize new Claude conversations too, check its box separately. Gemini works the same way.
2. In ChatGPT, send “I’m building a travel app called Wander. We chose Next.js.” Then try “We finished the map. Should we support offline maps?” Wait for the reply. Click **Review summary** or open the pinned extension. Choose **Save summary**.
3. Review the summary on **Home** and select **Continue in Claude**. The extension opens a fresh chat and waits for an empty draft. The site receives the text on insertion. Jottermem never clicks Send. If the site asks you to sign in, redirects, or already has a draft, choose the note manually in the extension after you are ready.
4. For an existing chat, type “Continue Wander” and open Jottermem. **Continue here** or **Insert** appends the selected memory to the current draft. You can edit it before sending.

### Continue a project across several chats

On **Home**, select **Choose details** for a named project with one summary or **Build recap** for several conversations. Each line shows which assistant the conversation came from. Review the selected decisions, progress and next step. Older questions and assistant suggestions start unchecked. Uncheck anything private or obsolete. The preview shows the exact text that will be placed in the new draft, including the project name.

Choose **Copy draft** or **Continue in** for the assistant you want. The extension rechecks each selected memory before insertion and stops if a source changed. The recap is limited to 1,200 characters and stays separate from the original summaries. Sending the recap does not create another saved copy. To share the entire conversation summary, use its regular **Continue** button.

### What goes into a summary

**One evolving note.** New turns can update the same note under **Chat summaries**. **Ask first** lets you save or ignore each proposed update. **Smart** and **Automatic** can update a project note from your sent messages. **Summaries** adds open questions and assistant suggestions. Smart holds these for review. In Ask first and the original Auto-save mode, project notes require **Summaries**. Editing a summary yourself stops automatic updates to that copy. Switching a site’s capture settings clears its unapproved suggestions. Turning summaries off leaves saved notes in your library.

**What it captures.** Local rules and a small statistical classifier pick short sentences from new messages. Matching works best in English. Some Spanish and French expressions are recognized. Longer paragraphs with repeated terms may produce a suggested highlight that always requires review. They keep a project description, up to three decisions, two progress updates, two questions, one next step and one clearly attributed assistant suggestion. A new reply can contribute a suggestion after a matching user turn. Only your own messages supply decisions. No remote model is called. Jottermem stores excerpts, which may include sensitive text. Review them before sharing.

**Limits.** Messages over 1,200 characters and replies over 4,000 characters are skipped. Long sentences, code, likely secrets and some streaming replies may be missed. A question can remain after it is answered. Review the summary for accuracy. The browser uses a local fingerprint to recognize a conversation. Saved notes can sync, while conversation tracking stays on the originating browser. Reopening a chat that lacked a stable link at capture time can start a new note.


### Sync computers

1. On the first computer, create a dedicated empty directory inside a folder already synced by a desktop client such as Dropbox, Google Drive or OneDrive. Make the directory available offline on both machines. Use a different folder from the editor’s Markdown library.
2. In extension **Settings → Sync devices**, select **Choose a new folder**. Grant read and write access. Use **Copy sync code** and store it in a password manager. Keep the code outside the synced folder. Anyone with both the code and the files can decrypt the library.
3. Wait for a `jottermem-….jms` file to reach the second computer. Install the preview there, choose **Join another device**, paste the code and select the matching directory. Existing saved memories on both devices will merge.
4. Save a test note and reopen the extension on the other computer after your provider finishes. Jottermem checks the folder after changes and about once a minute while the browser runs. **Sync now** checks immediately and can restore folder permissions. A successful check confirms local file access. Delivery depends on the provider.

Sync includes saved browser memories, older snapshots and notes from connected editors. Connect the editor on each computer where you want local Markdown files. Each device keeps its own drafts, pending suggestions, permissions and profile metadata. Each browser writes its own AES-GCM encrypted snapshot with a random nonce. The sync code represents a randomly generated 256-bit key. Device identifiers, file sizes and modification times are visible to the provider. Keep a backup of the code. There is no server recovery.

Offline changes merge by memory ID. Edits with larger revision counters win. Simultaneous edits at the same revision use a stable device-ID tie break. A removal wins over offline edits to the same ID. Separately created notes can appear twice. Older encrypted copies may remain on disconnected devices or in provider history. **Disconnect** stops syncing on that computer and keeps its local library. To revoke access to future updates, move trusted devices to a fresh folder with a new code.

If the code is wrong or a file is incomplete, sync stops and keeps the local library. Check **Settings**, confirm files are fully downloaded, and retry. Sync snapshots have an 8 MB size limit. Keep backups before changing folders.

### Optional manual sharing

If you prefer separate libraries, skip **Connect library**. Open **Copy context** in the editor and leave the preview open. Choose **Load open preview** in the extension, review the text, choose a topic and save. **Export Markdown** creates an unencrypted file you can review through **Import memories**. No manual transfer is needed when connected.

## Memory modes for MCP

For the source preview, run `python -m pip install ".[mcp]"` from the checkout. In the editor select **Connect AI → Memory mode**, copy the updated configuration into the client and restart it. Or run `jottermem-setup --memory-mode smart`. Set `JOTTERMEM_MEMORY_MODE` in a local client configuration to `manual`, `smart` or `automatic`. Old configurations without this setting keep the original four tools. For a [remote connection](mobile.md#optional-remote-mcp), pass the same mode to `jottermem-remote`. Each connection is independent of the browser’s site settings.

- **Manual** asks the client to recall only on request. Writes require the client to report an explicit user request.
- **Smart** asks for a lookup on related questions and saves clear facts such as “We chose Python.” Uncertain writes return `review_required`.
- **Automatic** asks for a lookup before substantive replies and permits additional short updates. A relevant writing preference may be included even if the query uses different words.

Smart and Automatic expose `suggest_context`. It ranks up to three matching Markdown bullets from permitted topics, using a brief query. It skips possible secrets and personal details. The assistant can still use the standard read tools to see all content within the approved topics. For writes, mode-aware servers reject likely credentials and opt-outs. They direct flagged personal details to the editor for manual review.

**The client controls tool calls.** It may skip a lookup or save. The server does not see the chat or independently verify the client’s `user_confirmed` flag. Use read-only access and topic limits for enforceable restrictions. Modes do not change the separate SQLite developer server or Google Drive relay.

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
| Cursor | Merge the `jottermem` entry from `connect/mcp.json` into `mcpServers` in `~/.cursor/mcp.json`. |
| Codex | Merge both tables in `connect/codex.toml` into `~/.codex/config.toml`. Restart Codex and run `codex mcp list`. |
| Other local MCP clients | Use the command and environment variable in `connect/mcp.json` with the client’s stdio settings. |

Back up existing settings first. If the client already has an `mcpServers` object, copy only the **jottermem** entry into that object. Preserve other servers. The editor’s **Connect AI → Copy config** button provides the JSON for the current folder. Select **Codex** for TOML. The format changes preserve the chosen access limits. Restart the client and approve the server only if you trust it.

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
