# Jottermem on your phone

This is a **source preview**. It ships separately from the desktop browser extension.
There is no App Store or Play Store listing. Use fictional notes for the first run.

## Move one detail into Claude

1. Open Jottermem. Tap **Try this example** and edit the Kyoto travel note, or tap **New memory**.
2. Tap **Save memory**, then **Copy**. Open Claude, ChatGPT or Gemini and paste into a draft.
3. Ask “What would you suggest for tomorrow morning?” Review the draft and send it yourself.

For a longer handoff, tap **Select**, choose the memories you want, then **Review selection**.
Edit the combined text before tapping **Copy context**. Editing the draft leaves the originals alone.

## Save something from a chat

Select plain text, choose **Share**, then choose **Jottermem**.
On Android the review opens in the app. On iPhone confirm the excerpt in the share sheet,
then open Jottermem to review it. Give the memory a topic and tap **Save memory** or **Discard share**.
Pending shares stay on the phone until reviewed. The limit is 10,000 characters per excerpt.

Some apps share a conversation link or an image instead of selected text.
Use **Copy** in that app and paste into **New memory** when needed.
Jottermem has no background access to native chats. Anything copied can be read by
apps with clipboard access. A chat service can see text as soon as you paste it.

## Pair with a computer

1. In the Chrome or Edge extension, [enable device sync](assistants.md#sync-computers).
   Choose a **dedicated synced folder** and wait for the first encrypted `.jms` file to appear.
   Keep your code private. Anyone with both the code and files can read the library.
2. Make the same folder available on your phone through Files on iOS or a document
   provider on Android. The provider must support selecting a writable directory,
   keeping permission across launches, and downloading the files locally.
   Some providers only allow selecting individual files. In that case use a mirrored
   local folder on Android or a different provider.
3. On your phone tap **Sync devices**, paste the sync code, then **Choose folder and join**.
   Pick the encrypted folder. Keep it separate from the editor’s plaintext Markdown.
4. Confirm that a test note appears on the phone. Edit it, open the extension and sync
   again after your provider has uploaded the change. To include the Markdown editor,
   [link it to the desktop extension](assistants.md#one-library) and leave it running.

Joining merges **all** saved memories. This uses the extension’s AES-GCM snapshots,
one file per writer, with an 8 MiB limit per file. Deletions take precedence over edits.
Simultaneous edits to a single note resolve by version and then device ID.
Use the extension’s encrypted backup before pairing. The phone keeps a private local
copy and pairing code using Android Keystore or iOS file protection. Uninstalling the
app can erase unsynced notes.

The app syncs on open, after a change, and when you tap **Sync → Sync now**.
If access fails, notes stay local. Reopen the app with the folder downloaded, then retry.
Use **Sync → Disconnect** to stop syncing and remove the pairing information.
Existing copies remain on the devices and in the folder. To remove a lost device's
future access, use a new folder and code on the remaining devices.

## Build the apps

From the root of this checkout with Python 3.11 or later, run `python3 mobile/build.py`.
Open `mobile/build/index.html` in a current desktop browser to preview the UI.
The browser preview keeps notes only until reload. Native builds include that same
page and the extension's sync implementation, with no hosted web assets.

### Android 10 and later

Use a current Android System WebView, a JDK (17 recommended), the Android SDK
with platform 35 and build tools 35.0.0, Bash and zip. Set `ANDROID_HOME` to the SDK.
From the project root run the following.

```sh
mobile/android/build.sh
adb install -r mobile/build/Jottermem-preview.apk
```

The script signs the test APK with a generated local preview key in the ignored build
folder. Keep it for preview updates. Do not use that key for production distribution.
The app requests no Internet permission. The folder provider handles file transport.

### iPhone and iPad with iOS 16 or later

On a Mac with Xcode and XcodeGen installed, run the following from the project root.

```sh
python3 mobile/build.py
cd mobile/ios
xcodegen generate
open Jottermem.xcodeproj
```

Set the project’s **JOTTER_ID** to a unique reverse-domain app ID in `project.yml` and regenerate
if you use another identifier. Choose your development team for both targets and
enable the same **App Group** (`group.<JOTTER_ID>`) for both. Build **Jottermem** on your device.
The group carries pending excerpts between the share extension and the app.
Use a development profile with App Groups enabled.

### Check before distribution

Run `python scripts/check_mobile.py` with Playwright and Chromium installed. This tests
the packaged UI against simulated native storage and sharing. On each physical device,
test sharing text from Notes, discarding a share, persistence after closing the app,
copying into an unsent chat, revoking folder permissions, and syncing in both directions.
Verify with your file provider before relying on sync for real notes.

## Optional remote MCP

Use this if your assistant supports remote Streamable HTTP MCP with OAuth discovery,
dynamic client registration, and S256 PKCE. Availability depends on the client, plan and
workspace. Configuring a connector in a web account may be required before using it
on mobile. No hosted server is provided.

The server reads the same Markdown topics as your local editor. It cannot read the
encrypted phone sync folder directly. To keep them connected, pair the phone and
link the desktop extension to the editor as above. The computer and HTTPS proxy
need to stay online for remote tool calls. Remote MCP does not capture conversations.

### Set up a private server

1. Choose a dedicated HTTPS origin under your control. Forward its root, including
   `/.well-known/`, to `127.0.0.1:8766` on the machine with your editor folder. Preserve
   the public Host and Origin headers. Limit request size and rate at the proxy.
   Disable request logging, including URL queries, approval paths, bodies and tokens.
   Never expose the editor itself. Run a single server process for one owner.
2. Get the assistant’s exact HTTPS OAuth callback URL from its connector settings or
   documentation. Replace both example URLs and choose only the topic filenames
   you want to share, omitting `.md`. Run this in a private terminal in the source checkout.

```sh
python -m pip install ".[remote]"
jottermem-remote --folder ~/jottermem --topics travel,preferences \
  --origin https://notes.example.com --callback https://assistant.example.com/callback \
  --memory-mode smart
```

Choose [Manual, Smart or Automatic](assistants.md#memory-modes-for-mcp) with `--memory-mode manual`, `--memory-mode smart` (default) or `--memory-mode automatic`. All three remain read-only until you explicitly enable writes. Automatic can request proactive context checks, subject to the assistant calling tools.

3. Add `https://notes.example.com/mcp` with your actual hostname to the assistant.
   Check the approval page’s domain, callback, topic list and permissions.
   Enter the terminal's private owner key **only on your own approval page**.
   Close the page to decline. This key is separate from your phone sync code.
4. Ask the assistant to list topics. Confirm that only the allowed topics appear.
   This grants the assistant access to **all current and future text** in those files.
   Keep sensitive details in separate topics. Use `--allow-write` only if you also
   want to allow the assistant to append memories to those topics.

Access tokens last up to one hour. Rotating refresh tokens expire seven days after
approval. Disconnect through a client supporting OAuth revocation or stop the server
with Ctrl+C to revoke every grant. Restarting clears registrations and grants, so
reconnect the client. For an unattended process, supply a random 32-byte URL-safe
`JOTTERMEM_OWNER_KEY` through a secret manager. Keep it out of logs and shell history.
