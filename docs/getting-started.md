# Getting started with the local editor

The [quickstart](../README.md#open-the-editor) works if you already manage your Python packages. The steps below keep Jottermem in its own environment and work without administrator access.

Want to pick up a conversation in another assistant? [Install the Chrome or Edge extension preview](assistants.md#install-and-try-it). It runs independently of the editor and keeps notes in your browser until you connect a library.

## Desktop downloads

Choose a [v0.5.0 release download](https://github.com/Kazu-Labs/jottermem/releases/tag/v0.5.0). Extract the entire archive to a new folder and keep its contents together.

| System | Archive | Open |
| --- | --- | --- |
| macOS on Apple silicon or Intel | `Jottermem-macos-universal2.zip` | Jottermem.app |
| Windows x64 | `Jottermem-windows-x86_64.zip` | Jottermem.exe |
| Linux x64, built on Ubuntu 24.04 | `Jottermem-linux-x86_64.tar.gz` | Jottermem inside the extracted directory |

The launcher opens your default browser. Reopen it from **Open editor**. **Quit** stops the local server. Keep notes outside the application directory so you can replace the application safely. These beta builds have no publisher signature or Apple notarization. If your operating system blocks them, use the Python installation below. Optional MCP and semantic search integrations need a separate Python installation.

## Install in a private environment

Install a current [Python 3](https://www.python.org/downloads/) first. Choose the instructions for your system. You can run them from any folder.

### macOS and Linux

```sh
python3 -m venv "$HOME/.jottermem-venv"
"$HOME/.jottermem-venv/bin/python" -m pip install --upgrade jottermem
"$HOME/.jottermem-venv/bin/python" -m jottermem
```

### Windows PowerShell

```powershell
py -m venv "$HOME\.jottermem-venv"
& "$HOME\.jottermem-venv\Scripts\python.exe" -m pip install --upgrade jottermem
& "$HOME\.jottermem-venv\Scripts\python.exe" -m jottermem
```

If Windows can find `python` but not `py`, use `python` on the first line. These commands call the environment’s interpreter directly, so you don’t need to change PowerShell execution policies.

**To reopen**, run the last line for your system. **To upgrade**, stop the editor with Ctrl+C, then repeat the last two lines. If you use the private environment, substitute the same Python command for `python` in the examples below.

## Make a first profile

A **memory** is one note. A **topic** groups notes in a Markdown file. A **profile** selects notes to reuse together, even from different topics.

In an empty editor choose **Build a starter profile**. Answer one or more prompts or choose **Use example**, then edit the answers before saving. Pick a new name and select **Save profile**. This creates a topic for the answers and a profile linked to them. Review the selection with **Copy context**, copy it and paste it before your next question. You can also save a single note on the home screen and create profiles later.

If you used **My own** in the interactive demo, choose **Save .md** before closing the tab. In the editor, choose **Import memories**, select `About me.md`, review the notes and confirm. Open **Copy context → Save as profile** to reuse them as a group. The demo uses simulated answers and never sends your notes to a model.

## Manage your memories

- **Save** one detail at a time. Click the folder button to choose a topic or enter a new one. The new topic appears after you save the first memory. Use **Ctrl+Enter** or **⌘+Enter** to save.
- **Find** a memory with **/**. Search matches words or parts of words in memories and topic names. A matching topic name can bring up the entire topic. Review the preview before sharing.
- **Edit** with the pencil beside an individual memory. To rename the topic, open it and use the pencil by **Edit Markdown**. Pin a memory to find it again in **Pinned**.
- **Edit a file** with **Edit Markdown**. Use one line per memory starting with `- `. Keep existing timestamps if you want to preserve dates. Refresh the page after changes from a text editor or assistant.
- **Change appearance** with the monitor, sun or moon at the top. The monitor follows your system. On a narrow screen, the top-left button opens the sidebar.

### Reuse a selection

In **Copy context**, check the memories to include. The token estimate uses roughly four characters per token and can vary by model and language. **Save as profile** remembers the selection. You can also click **+** beside **Profiles** to select across topics. Deleting a profile leaves the original notes in place.

Editing one memory in the editor updates its profiles. If you edit the clipboard preview, only the copy changes. **Reset preview** discards those edits and re-enables selection and saving. After changing bullets in raw Markdown, review pins and profiles. The editor recognizes notes by topic and text, so changed text may need to be selected again.

### Import and recover

Choose **Import memories**. Paste one note per line or select a UTF-8 text or Markdown file up to 256 KB. Review the destination and check the lines you want. The importer skips Markdown headings, removes bullet markers and Jottermem timestamps, and skips duplicates within the topic. Import up to 500 notes at once, each up to 10,000 characters.

Use **Undo** after deleting a memory or topic, or restore it later in **Trash**. Restoring a single memory appends it to its original topic. If a deleted topic’s name has been reused, rename the new topic before restoring. Trash is plain text in `index.json`. **Delete forever** removes the recovery copy. Direct Markdown edits and external file deletions bypass Trash. Keep backups.

### Search by meaning

Keyword search works out of the box. For local semantic search, install the optional model tools in a Python environment with Python 3.11 or 3.12.

```sh
python -m pip install --upgrade "jottermem[sentence-transformers]"
python -m jottermem --semantic
```

The first run downloads a model from Hugging Face and can take several minutes. To supply a local model, run `python -m jottermem --semantic "/path/to/model"`. Check **Search by meaning** under the search box and try “commute” to find “I ride my bike to work”. The model processes your query and notes on this computer and ranks up to 20 matches. Embeddings are recomputed on each search. Large folders may be slow.

### Pick a folder

The default is a folder named `jottermem` in your home directory. If you already have a project there, choose another location before your first save. For example, run this from a folder where you want to create a new collection.

```sh
python -m jottermem --path "My AI notes"
```

Relative paths start in the terminal’s current directory. For a permanent shortcut, use the full path displayed under **Local folder**. Pass that path each time or set `JOTTERMEM_PORTABLE_PATH`. An explicit `--path` takes precedence. The setup wizard generates assistant settings for the selected folder. It does not change the editor’s default.

### Back up or move the folder

1. Stop the editor and pause connected clients. Copy the entire folder to a safe location, including `index.json` and the topic files.
2. To restore, open the copied folder with `--path`. Check a few topics before changing the original. Keep the original until you have verified the copy.
3. If the location changed, [regenerate the assistant configuration](assistants.md) and update the client. Generated files contain absolute paths.

A synced folder can send your files to a cloud provider. Avoid editing the same topic on two devices at once. The SQLite library stores its own database separately.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| `python` is missing | Check `python3 --version` on macOS/Linux or `py --version` on Windows. Use that command consistently. |
| `externally-managed-environment` | Follow the private environment steps above. On Debian or Ubuntu, install the distribution’s `python3-venv` package if prompted. |
| `No module named jottermem` or missing launcher | Run `python -m pip show jottermem` with the interpreter you use to launch. Upgrade to 0.3.1 or later in that environment. |
| Browser stays closed | Run `python -m jottermem --no-browser`, leave the terminal open and visit the printed address on the same computer. Enable JavaScript for editing controls. |
| Port in use | Check whether the editor is already running. Otherwise try `python -m jottermem --port 8766`. |
| Memories seem to be missing | Compare **Local folder** with your original path. Check that you opened the Markdown folder and that it still contains `index.json`. A SQLite database won’t appear in this editor. |
| Topic changed while editing | Keep a copy of your draft, reload the topic, then apply your edits to the current version. |
| Assistant sees different data | Compare its configured path and command with the [connection checklist](assistants.md#check-the-connection). |
