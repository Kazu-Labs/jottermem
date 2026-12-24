# Getting started with the local editor

The [quickstart](../README.md#open-the-editor) works if you already manage your Python packages. The steps below keep Jottermem in its own environment and work without administrator access.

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

## Manage your memories

- **Save** one detail at a time. Click the folder button to choose a topic or enter a new one. The new topic appears after you save the first memory. Use **Ctrl+Enter** or **⌘+Enter** to save.
- **Find** a memory with **/**. Search matches words or parts of words in memories and topic names. A matching topic name can bring up the entire topic. Review the preview before sharing.
- **Edit** with the pencil beside an individual memory. To rename the topic, open it and use the pencil by **Edit Markdown**. Deletion is permanent.
- **Edit a file** with **Edit Markdown**. Use one line per memory starting with `- `. Keep existing timestamps if you want to preserve dates. Refresh the page after changes from a text editor or assistant.
- **Change appearance** with the monitor, sun or moon at the top. The monitor follows your system. On a narrow screen, the top-left button opens the sidebar.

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
| `No module named jottermem` or missing launcher | Run `python -m pip show jottermem` with the interpreter you use to launch. Upgrade to 0.2.0 or later in that environment. |
| Browser stays closed | Run `python -m jottermem --no-browser`, leave the terminal open and visit the printed address on the same computer. Enable JavaScript for editing controls. |
| Port in use | Check whether the editor is already running. Otherwise try `python -m jottermem --port 8766`. |
| Memories seem to be missing | Compare **Local folder** with your original path. Check that you opened the Markdown folder and that it still contains `index.json`. A SQLite database won’t appear in this editor. |
| Topic changed while editing | Keep a copy of your draft, reload the topic, then apply your edits to the current version. |
| Assistant sees different data | Compare its configured path and command with the [connection checklist](assistants.md#check-the-connection). |
