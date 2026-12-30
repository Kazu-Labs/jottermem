import { modeNames, reviewHint } from "./modes.mjs";
import { openReview } from "./sidebar.mjs";
import { privacy, destinations } from "./workspace.mjs";
import { source, project } from "./insights.mjs";
import { loadPreview } from "./draft.js";
import { localOrigin, permission } from "./editor.mjs";
import { sites } from "./memory.mjs";
import { request, $, status, syncLabel } from "./ui.mjs";

async function start() {
  await privacy($("pause"));
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const origin = tab?.url ? new URL(tab.url).origin : "";
  const onChat = Object.hasOwn(sites, origin);
  const call = (type, fields) => request({ type, tabId: tab?.id, origin, ...fields });
  const field = $("context");
  const name = $("name");
  const menu = $("snapshots");
  let notes, pending, editing;
  function show(id, candidate) {
    $("review-update").hidden = true;
    $("save").hidden = false;
    editing = candidate ? undefined : notes.find((n) => n.id === id);
    const note = candidate || editing;
    menu.value = editing?.id || "";
    name.value = note?.name || "";
    field.value = note?.text || "";
    field.classList.toggle("summary", field.value.startsWith("Conversation summary · "));
    field.rows = field.classList.contains("summary") ? 10 : 4;
    $("review").querySelector("strong").textContent = candidate?.binding
      ? "Review summary"
      : candidate?.selection
        ? "Save this highlight?"
        : "Remember this?";
    $("review").querySelector("p").textContent = candidate?.binding
      ? "Edit to keep a fixed copy, or save as shown for ongoing updates."
      : "Edit below before saving, or ignore this suggestion.";
    $("remove").disabled = !editing;
    $("remove").textContent = "Remove";
    $("save").textContent = editing ? "Update" : candidate ? "Save memory" : "Save";
    if (candidate?.binding) $("save").textContent = candidate.target ? "Update summary" : "Save summary";
    $("both").hidden = !candidate?.conflict;
    if (candidate?.conflict) {
      $("review").querySelector("strong").textContent = "Replace a memory?";
      $("review").querySelector("p").textContent = "Currently saved · " + candidate.conflict.text;
      $("save").textContent = "Replace";
    } else if (candidate?.inferred) {
      $("review").querySelector("strong").textContent = "Save this highlight?";
      $("review").querySelector("p").textContent = "Selected from your message. Check it before saving.";
    }
    if (candidate?.sensitive && !candidate.conflict) $("review").querySelector("p").textContent = reviewHint;
    destinations($("continue"), editing, modes, sites[origin] || (editing && source(editing)));
    $("continue").hidden = !$("continue").childElementCount;
    field.oninput = name.oninput = () => {
      $("continue").hidden = true;
    };
    $("library").hidden = !!candidate;
    $("review").hidden = !candidate;
    $("ignore").hidden = !candidate;
    $("remaining").textContent = pending.length > 1 ? " · " + pending.length + " to review" : "";
    $("remove").hidden = $("copy").hidden = !!candidate;
    $("insert").hidden = !onChat || !!candidate;
    $("insert").textContent = editing && source(editing) ? "Continue here" : "Insert";
    if (candidate) status("Unsaved suggestions expire in 15 minutes.");
    else if (paused) status("Capture paused on all sites. Saved notes still sync.");
    else if (!$("continue").hidden) status("Continue shares this note in a new draft. You send it.");
    else if (onChat) status("Insert adds this to your draft. You decide when to send.");
    else if (!editor) status("Open Jottermem above for projects and setup.");
  }
  async function refresh(data) {
    data ??= await call("list");
    notes = data.notes;
    pending = data.pending;
    $("export").hidden = !notes.length;
    menu.replaceChildren(new Option("New memory", ""));
    const preview = (n) => n.text.replace(/^Conversation summary · (.+)\n[^—]+ — /, "$1 · ");
    for (const n of notes) {
      const title = preview(n);
      menu.add(new Option((title === n.text ? n.name + " · " : "") + title.slice(0, 52), n.id));
    }
    const matches = data.ids.map((id) => notes.find((n) => n.id === id)).filter(Boolean);
    $("related").hidden = !matches.length || !!pending.length;
    $("matches").hidden = matches.length < 2;
    const projectTitle = matches.length === 1 && project(matches[0]);
    $("related").querySelector("strong").textContent = projectTitle
      ? "Continue " + projectTitle + "?"
      : "Related to your draft";
    $("matches").replaceChildren(
      ...matches.map((n) => {
        const button = document.createElement("button");
        button.textContent = preview(n);
        button.title = n.name;
        button.onclick = () => show(n.id);
        return button;
      }),
    );
    show(matches[0]?.id || data.current, pending[0]);
  }
  const openSettings = () => chrome.runtime.openOptionsPage();
  $("settings").onclick = $("configure").onclick = $("sync").onclick = openSettings;
  const {
    modes = {},
    paused,
    syncStatus,
    editor,
    editorStatus,
  } = await chrome.storage.local.get(["paused", "modes", "syncStatus", "editor", "editorStatus"]);
  function displayEditor(value) {
    $("editor-state").hidden = !value;
    $("editor-state").textContent = value?.error || "✓ Library connected";
    $("editor-state").classList.toggle("error", !!value?.error);
    if (value && !onChat)
      status(
        value.error ||
          (Object.keys(modes).length
            ? "Your saved notes sync with the local editor."
            : "Open Settings to enable capture for your chat sites."),
      );
  }
  displayEditor(editorStatus);
  $("editor-state").onclick = openSettings;
  if (!editor && localOrigin(origin)) {
    const marker = await run(() => !!document.querySelector('meta[name="jottermem"]'));
    if (marker) {
      $("link").hidden = false;
      status("Choose Connect library once on this computer.");
    }
  }
  $("later").onclick = () => {
    $("link").hidden = true;
    status("You can connect later by reopening the extension here.");
  };
  $("pair").onclick = async () => {
    $("pair").disabled = true;
    try {
      if (!(await chrome.permissions.request({ origins: [permission] })))
        throw Error("Allow local editor access to connect.");
      await call("linkEditor");
      $("link").hidden = true;
      await refresh();
    } catch (e) {
      status(e.message);
    } finally {
      $("pair").disabled = false;
    }
  };
  if (onChat) {
    $("panel").hidden = false;
    $("panel").onclick = () =>
      openReview(tab.id)
        .then(() => window.close())
        .catch(() => status("Open Jottermem from the browser side panel."));
    const mode = modes[origin];
    $("site").hidden = false;
    $("site").firstElementChild.textContent =
      sites[origin] +
      " · " +
      (paused
        ? "Capture paused"
        : modeNames[mode] || "Capture off");
    $("configure").textContent = mode ? "Change" : "Set up";
  }
  function displaySync(value) {
    $("sync").textContent = syncLabel(value);
    $("sync").classList.toggle("error", !!value?.error);
    if (value?.at && !onChat && !editor && $("link").hidden) {
      status("Changes sync through your connected folder.");
    }
  }
  displaySync(syncStatus);
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.editorStatus) displayEditor(changes.editorStatus.newValue);
    if (changes.syncStatus) displaySync(changes.syncStatus.newValue);
  });
  await refresh();
  menu.onchange = () => show(menu.value);
  async function change(type, keepBoth = false) {
    try {
      const version = editing ? { id: editing.id, version: editing.version, writer: editing.writer } : {};
      await call(type, {
        ...version,
        keepBoth,
        pending: pending[0]?.id,
        name: name.value,
        text: field.value,
      });
      $("previous").hidden = true;
      $("previous-topic").textContent = $("previous").querySelector("textarea").value = "";
      await refresh();
      status(
        type === "ignore" ? "Suggestion dismissed." : type === "remove" ? "Memory removed." : "Memory saved.",
      );
    } catch (e) {
      if (e.code === "STALE_SUGGESTION") {
        $("save").hidden = $("ignore").hidden = $("both").hidden = true;
        $("review-update").hidden = false;
      }
      status(e.message);
    }
  }
  $("review-update").onclick = async () => {
    $("review-update").disabled = true;
    try {
      const data = await call("list");
      if (!data.pending.length) {
        $("review-update").hidden = true;
        $("copy").hidden = false;
        status("This suggestion expired. Copy the text before closing if you want to keep it.");
        field.focus();
        field.select();
        return;
      }
      // Never apply an old edit to a new candidate. Keep it available only in
      // this popup while the user reviews the current suggestion from scratch.
      if (name.value !== pending[0].name || field.value !== pending[0].text) {
        $("previous-topic").textContent = name.value;
        $("previous").querySelector("textarea").value = field.value;
        $("previous").open = false;
        $("previous").hidden = false;
      }
      await refresh(data);
      status("Review the current suggestion before saving.");
      field.focus();
    } catch (e) {
      status(e.message);
    } finally {
      $("review-update").disabled = false;
    }
  };
  $("save").onclick = () => change("save");
  $("both").onclick = () => change("save", true);
  $("ignore").onclick = () => change("ignore");
  $("remove").onclick = () => {
    if ($("remove").textContent === "Confirm") return change("remove");
    $("remove").textContent = "Confirm";
    status("Remove this memory from this browser and any synced devices?");
  };
  $("copy").onclick = async () => {
    if (!field.value.trim()) return status("Choose some context first.");
    try {
      await navigator.clipboard.writeText(field.value);
      status("Copied to clipboard.");
    } catch {
      field.select();
      status("Copy the selected text manually.");
    }
  };
  $("export").onclick = () => {
    const text = notes.map((n) => "- " + n.text.trim().replace(/\s*\n\s*/g, " ")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text + "\n"], { type: "text/markdown" }));
    link.download = "Chat memories.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    status("Plain-text file. Choose Import memories in the local editor.");
  };
  async function run(func, ...args) {
    try {
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
      return result.result;
    } catch {
      return null;
    }
  }
  if (origin.startsWith("http://127.0.0.1:")) {
    $("load").hidden = !(await run(() => !!document.querySelector("#context[open] textarea")));
    $("load").onclick = async () => {
      const preview = await run(loadPreview);
      if (!preview) return status("Open Copy context in Jottermem first.");
      show("");
      name.value = preview.name.slice(0, 60);
      field.value = preview.text;
      status("Review the text, then save it to use in another tab.");
    };
  }
  $("insert").onclick = async () => {
    if (!field.value.trim()) return status("Choose some context first.");
    try {
      await call("insert", { url: tab.url, text: field.value, ids: editing ? [editing.id] : [] });
      status("Added to the draft. Review before sending.");
    } catch (e) {
      status(e.message);
    }
  };
}
start().catch((e) => status("Couldn’t open memories. " + e.message));
