# Privacy in the Jottermem browser extension

Jottermem helps you save context and choose what to bring into another AI chat. You can start with manual notes without granting access to any website. The extension has no Jottermem account, analytics or advertising, and does not send your chats to a remote model for processing.

## What the extension can read

- **Manual notes.** The extension stores what you save. When you use the popup to insert a note or load a local editor preview, it can interact with the active tab for that action.
- **Selected text.** On supported chat sites, the right-click command sends your selection to the extension for review, even without ongoing access. It saves a note only after you confirm.
- **Connected sites.** You can allow access to ChatGPT, Claude or Gemini individually. The v0.9 preview adds optional experimental access to Perplexity, Microsoft Copilot and Grok. With capture enabled, the extension compares drafts to your saved notes locally and looks for useful details in newly sent messages. Optional conversation summaries also process new replies. It skips existing chat history. Recognition and sensitive text filters can make mistakes.
- **Your choice of capture mode.** All sites start off. In the source preview, Smart is recommended when you connect. Smart saves recognized writing preferences and project updates from your sent messages. Automatic saves additional recognized facts. Flagged personal details and conflicts still require review. Ask first lets you review every suggestion. Manual keeps permission for deliberate handoffs, disables background capture and matching, and clears automatic insertion approvals. Existing connections retain their prior capture scope. Before discussing something sensitive, use **Pause capture** or switch that site off in **Settings**. The side panel can pause just this conversation or pause all sites for one hour. Pausing clears unreviewed suggestions and stops matching in the affected chats. Saved notes can still sync.

## Storage and sharing

The extension keeps saved content as plain text in your browser profile, along with settings, source information and local identifiers for matching and updates. Pending suggestions use temporary browser session storage and expire after about 15 minutes. They clear when the tab closes or reloads. Closing the popup discards unsaved edits.

To associate notes and pauses with a chat, the browser stores a local fingerprint of its conversation path or a temporary identifier for a new chat. Temporary associations may be lost if the chat closes before it has a stable link. These associations stay on this browser.

Session storage also holds the last save and its prior version for undo, plus the last 20 successful draft insertions with destination, time, note identifiers and text. The extension uses this history to recognize inserted excerpts and avoid saving them again. **Draft history → Clear history** removes the list. It contains no clipboard activity or confirmation of sending.

**Continue**, **Add context here** and **Insert** place the selected text in a chat draft. The destination website can read that text as soon as it enters the draft, even if you never send it. Jottermem never clicks Send. Copied text can be visible to other apps through the clipboard. Markdown exports are plain text.

Connecting the optional local editor grants loopback access and syncs saved notes and deletions with your Markdown library. Optional device sync writes encrypted copies of saved records to a folder you select. Your chosen file provider can transfer those files. Keep the sync code separate and private. These connections are off by default.

## Optional features in the v0.9 preview

- **Automatic additions** are off by default. You can authorize specific saved writing preferences for new drafts on a particular site. That website can read inserted text immediately, even without sending. Authorizations stay on this browser and apply only to the approved versions. Pausing capture stops automatic additions. Turning a site off removes its approvals.
- **Import** reads selected files in this browser. Review suggestions before saving. Connected editors and devices receive saved memories. Temporary notes can disappear from suggestions without being deleted.
- **Backups** contain saved note text, topics and revision identifiers. Downloads and optional local version history use AES-GCM encryption. The recovery code is retained in this browser profile, so anyone with access to the profile may be able to restore local versions. Backups can include forgotten or deleted notes. Clear local history separately and manage downloaded copies yourself. Save the code before clearing history or uninstalling.
- **QR pairing** displays the device sync key. Scanning uses a selected image or camera access on request. Images are processed locally. The camera stops when the pairing dialog closes. Keep the code and images private.

## Remove data or access

**Privacy & activity → Forget this conversation** lists linked notes on this browser. Confirming removes them from the library, clears related draft history entries and pauses this conversation. It does not erase the chat on the assistant’s site or remove separate copies you made.

Use **Memories** to edit or remove a saved note. Connected libraries receive deletions during sync. Sync can retain deletion markers to prevent old devices from restoring removed notes. Turn sites off or disconnect the editor and sync folder in **Settings**. Removing the extension clears its local browser storage. Existing chat drafts, exported files, backups, editor files and copies on other devices or with a file provider may remain. Manage those copies separately.

For questions, use [Jottermem support](https://github.com/Kazu-Labs/jottermem/issues). Issues are public. Leave out chat text, sync codes and private details.
