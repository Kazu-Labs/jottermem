# Privacy in the Jottermem browser extension

Jottermem helps you save context and choose what to bring into another AI chat. You can start with manual notes without granting access to any website. The extension has no Jottermem account, analytics or advertising, and does not send your chats to a remote model for processing.

## What the extension can read

- **Manual notes.** The extension stores what you save. When you use the popup to insert a note or load a local editor preview, it can interact with the active tab for that action.
- **Connected sites.** You can allow access to ChatGPT, Claude or Gemini individually. The extension compares drafts to your saved notes locally and looks for useful details in newly sent messages. Optional conversation summaries also process new replies. It skips existing chat history. Recognition and sensitive text filters can make mistakes.
- **Your choice of capture mode.** Review is the default for connected sites. You can turn on automatic saving. Before discussing something sensitive, use **Pause capture** or switch that site off in **Settings**. Pause clears unreviewed suggestions and stops matching on all sites. Saved notes can still sync.

## Storage and sharing

The extension keeps saved content as plain text in your browser profile, along with settings, source information and local identifiers for matching and updates. Pending suggestions use temporary browser session storage and expire after about 15 minutes. They clear when the tab closes or reloads. Closing the popup discards unsaved edits.

**Continue** and **Insert** place the selected text in a chat draft. The destination website can read that text as soon as it enters the draft, even if you never send it. Jottermem never clicks Send. Copied text can be visible to other apps through the clipboard. Markdown exports are plain text.

Connecting the optional local editor grants loopback access and syncs saved notes and deletions with your Markdown library. Optional device sync writes encrypted copies of saved records to a folder you select. Your chosen file provider can transfer those files. Keep the sync code separate and private. These connections are off by default.

## Remove data or access

Use **Memories** to edit or remove a saved note. Connected libraries receive deletions during sync. Sync can retain deletion markers to prevent old devices from restoring removed notes. Turn sites off or disconnect the editor and sync folder in **Settings**. Removing the extension clears its local browser storage. Existing chat drafts, exported files, backups, editor files and copies on other devices or with a file provider may remain. Manage those copies separately.

For questions, use [Jottermem support](https://github.com/Kazu-Labs/jottermem/issues). Issues are public. Leave out chat text, sync codes and private details.
