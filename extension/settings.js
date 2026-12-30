import { modeNames, captures } from "./modes.mjs";
import { pairing } from "./pairing.mjs";
import { canTrust, freshPaths } from "./trusted.mjs";
import { conflicts } from "./insights.mjs";
import { el, button, navigation } from "./workspace.mjs";
import { sites, experimental } from "./memory.mjs";
import { connection, pairingCode } from "./sync.mjs";
import { request, $, status, syncLabel } from "./ui.mjs";

async function siteControls() {
  const { modes = {}, summaries = {} } = await chrome.storage.local.get(["modes", "summaries"]);
  for (const [origin, name] of Object.entries(sites)) {
    const row = document.createElement("div");
    row.className = "site-row";
    const label = document.createElement("label");
    const toggle = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.setAttribute("aria-label", name + " summaries");
    box.setAttribute("aria-describedby", "summary-info");
    toggle.append(box, "Summaries");
    const select = document.createElement("select");
    const origins = [origin + "/*"];
    label.textContent = name;
    select.add(new Option("Off", "off"));
    for (const [key, title] of Object.entries(modeNames)) {
      if (key !== "auto" || modes[origin] === key) select.add(new Option(title, key));
    }
    let previous = modes[origin] || "off";
    select.value = previous;
    let enabled = !!summaries[origin];
    box.checked = enabled;
    box.disabled = !captures(previous);
    const error = document.createElement("small");
    error.setAttribute("role", "alert");
    select.onchange = box.onchange = async () => {
      select.disabled = box.disabled = true;
      error.textContent = "";
      try {
        if (
          previous === "off" &&
          select.value !== "off" &&
          !(await chrome.permissions.request({ origins }))
        ) {
          throw Error("Allow site access to enable memory suggestions.");
        }
        await request({ type: "configure", origin, mode: select.value, summaries: box.checked });
        enabled = captures(select.value) && box.checked;
        previous = select.value;
      } catch (e) {
        select.value = previous;
        error.textContent = e.message;
      } finally {
        select.disabled = false;
        box.disabled = !captures(previous);
        box.checked = enabled;
      }
    };
    label.append(select);
    row.append(label, toggle);
    $(experimental[origin] ? "beta-sites" : "sites").append(row, error);
  }
}

async function display() {
  const { editor, editorStatus } = await chrome.storage.local.get(["editor", "editorStatus"]);
  $("unlink").hidden = !editor;
  if (editor)
    $("editor-info").textContent =
      editorStatus?.error ||
      "Connected. Saved notes, edits and deletions sync with your editor. Changes wait here when it’s closed.";
  const config = await connection();
  $("setup").hidden = !!config;
  $("connected").hidden = !config;
  if (!config) return;
  $("folder").textContent = config.folder.name;
  const { syncStatus } = await chrome.storage.local.get("syncStatus");
  $("checked").textContent = syncStatus?.error || syncLabel(syncStatus);
  $("checked").classList.toggle("error", !!syncStatus?.error);
}

async function choose(mode) {
  const code = mode === "create" ? pairingCode() : $("code").value.trim();
  if (!code) throw Error("Paste the code from the connected device first.");
  if (!window.showDirectoryPicker) throw Error("Use a desktop browser that supports folder access.");
  const folder = await window.showDirectoryPicker({ mode: "readwrite", id: "jottermem" });
  await connection({ code, folder }, "pending");
  await request({ type: "connect", mode });
  $("code").value = "";
  $("pair").hidden = true;
  status("Connected. Check for the encrypted file in your sync folder.");
}

function action(id, fn) {
  $(id).onclick = async () => {
    const controls = document.querySelectorAll(".panel button");
    controls.forEach((b) => (b.disabled = true));
    status("");
    try {
      await fn();
    } catch (error) {
      if (error.name !== "AbortError") status(error.message);
    } finally {
      await display();
      controls.forEach((b) => (b.disabled = false));
    }
  };
}
$("join").onclick = () => {
  $("pair").hidden = false;
  $("code").focus();
};
action("create", () => choose("create"));
action("connect", () => choose("join"));
action("now", async () => {
  const { folder } = await connection();
  if ((await folder.requestPermission({ mode: "readwrite" })) !== "granted")
    throw Error("Please allow folder access.");
  await request({ type: "sync" });
});
action("copyCode", async () => {
  const { code } = await connection();
  await navigator.clipboard.writeText(code);
  status("Code copied. Keep it private.");
});
action("unlink", async () => {
  if (!confirm("Stop syncing with the local editor? Existing memories will stay on both sides.")) return;
  await request({ type: "unlinkEditor" });
  location.reload();
});
action("off", async () => {
  if (
    !confirm(
      "Keep memories on this device and disconnect? Save your code first. Encrypted files stay in the folder.",
    )
  )
    return;
  await request({ type: "disconnect" });
  status("Disconnected. Your local memories are still here.");
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes.syncStatus || changes.editorStatus) display();
});
navigation();
if (window.showDirectoryPicker) pairing();
else {
  $("sync-panel").hidden = $("sync-detail").hidden = true;
  $("sync-help").textContent =
    "Folder sync requires desktop Chrome or Edge. To move notes, use Backups and version history above.";
}
siteControls();
display();

async function grants() {
  const {
    modes = {},
    trusted = {},
    snapshots = [],
  } = await chrome.storage.local.get(["modes", "trusted", "snapshots"]);
  const box = $("grants");
  box.replaceChildren();
  const eligible = snapshots.filter((n) => canTrust(n) && !conflicts(n, snapshots).length);
  if (!eligible.length) {
    box.append(el("p", "Save a style preference like “I prefer short answers.” in Memories to get started."));
    return;
  }
  for (const origin of Object.keys(freshPaths)) {
    if (!captures(modes[origin])) continue;
    const form = el("form");
    form.append(el("h3", sites[origin]));
    const checks = eligible.map((note) => {
      const input = el("input"),
        label = el("label", null, "check-row");
      input.type = "checkbox";
      input.checked = !!trusted[origin]?.some(
        (g) => g.id === note.id && g.writer === note.writer && g.version === note.version,
      );
      label.append(input, el("span", note.text));
      form.append(label);
      return input;
    });
    const submit = button("Save for " + sites[origin], null);
    const message = el("p");
    message.setAttribute("aria-live", "polite");
    form.append(submit, message);
    form.onsubmit = async (event) => {
      event.preventDefault();
      const refs = eligible
        .filter((n, i) => checks[i].checked)
        .map(({ id, writer, version }) => ({ id, writer, version }));
      try {
        await request({ type: "trust", origin, refs });
        message.textContent = refs.length
          ? "Enabled for new " + sites[origin] + " drafts."
          : "Automatic additions are off.";
      } catch (e) {
        message.textContent = e.message;
      }
    };
    submit.type = "submit";
    box.append(form);
  }
  if (!box.childElementCount) box.append(el("p", "Connect ChatGPT, Claude or Gemini above first."));
}
$("automatic").ontoggle = () => {
  if ($("automatic").open) grants();
};
chrome.storage.onChanged.addListener((c) => {
  if ($("automatic").open && (c.modes || c.snapshots)) grants();
});
