const el = (id) => document.getElementById(id);
const dialogs = [...document.querySelectorAll("dialog")];
let state,
  editing,
  shared,
  selecting = false,
  noticeTimer;
const selected = new Set();
let queue = Promise.resolve();

function run(operation) {
  queue = queue.then(operation).catch((error) => {
    notify(error.message || "Couldn’t complete this step. Please try again.");
  });
  return queue;
}

function notify(message) {
  const notice = el("notice");
  (dialogs.filter((d) => d.open).pop() || document.body).append(notice);
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.hidden = true), 4200);
}

async function commit(next) {
  await call("save", { json: JSON.stringify(next) });
  state = next;
  render();
}

function render() {
  const all = state.records.filter((n) => !n.deleted);
  const q = el("search").value.trim().toLowerCase();
  const visible = all.filter((n) => (n.name + " " + n.text).toLowerCase().includes(q));
  el("intro").hidden = !!all.length;
  el("searchBox").hidden = el("toolbar").hidden = !all.length;
  el("count").textContent = visible.length
    ? visible.length + (visible.length === 1 ? " memory" : " memories")
    : "No matching memories";
  el("select").textContent = selecting ? "Cancel" : "Select";
  el("add").textContent = selecting ? "Review selection (" + selected.size + ")" : "＋ New memory";
  el("add").disabled = selecting && !selected.size;
  el("connect").textContent = !native ? "Preview" : state.folder ? "Sync" : "Sync devices";
  el("notes").replaceChildren();
  for (const note of visible) {
    const card = document.createElement("article");
    card.innerHTML =
      '<span class="topic"></span><p></p><div><button class="edit">Edit</button><button>Copy</button></div>';
    card.querySelector("span").textContent = note.name;
    card.querySelector("p").textContent = note.text;
    const [edit, copy] = card.querySelectorAll("button");
    edit.hidden = selecting;
    edit.onclick = () => openEditor(note);
    if (selecting) {
      copy.textContent = selected.has(note.id) ? "✓ Selected" : "Select memory";
      copy.setAttribute("aria-pressed", String(selected.has(note.id)));
      copy.onclick = () => {
        if (selected.has(note.id)) selected.delete(note.id);
        else selected.add(note.id);
        render();
      };
    } else copy.onclick = () => copyText(note.text);
    el("notes").append(card);
  }
}

async function copyText(text) {
  if (!text.trim()) return notify("Add some text to copy.");
  try {
    await call("copy", { text });
    el("review").close();
    selecting = false;
    selected.clear();
    render();
    notify("Copied. Paste into your chat.");
  } catch {
    el("draft").value = text;
    if (!el("review").open) el("review").showModal();
    el("draft").select();
    notify("Select Copy on your device.");
  }
}

function openEditor(note, content = "", name = "", incoming = null) {
  editing = note;
  shared = incoming;
  el("editTitle").textContent = note ? "Edit memory" : incoming ? "Review shared text" : "New memory";
  el("topic").value = note?.name || name;
  el("text").value = note?.text || content;
  el("remove").hidden = !note;
  el("cancel").textContent = incoming ? "Discard share" : "Cancel";
  el("sharing").textContent = !native
    ? "Preview only. Reloading clears these notes."
    : state.folder
      ? "Saving syncs this memory to your connected devices."
      : "Saved only on this device.";
  el("edit").showModal();
}

async function syncNow(pair) {
  if (!state || !(pair || state.folder)) return;
  const { folder, code } = pair || state;
  el("connect").textContent = "Syncing…";
  el("refresh").disabled = el("join").disabled = true;
  try {
    const records = await exchange(
      { folder: deviceFolder(folder), code },
      state.writer,
      state.records,
      "join",
    );
    const byId = new Map(records.map((n) => [n.id, n]));
    // Keep local ordering while the wire format stays sorted by id.
    const order = new Map(state.records.map((n, index) => [n.id, index]));
    records.sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1));
    for (const id of selected) {
      if (byId.get(id)?.deleted) selected.delete(id);
    }
    if (!selected.size) selecting = false;
    await commit({ ...state, folder, code, records, synced: Date.now() });
    el("warning").textContent = "";
    if (el("sync").open) {
      el("sync").close();
      notify("Memories synced");
    }
  } catch (e) {
    const reason = e.message || "Check folder access and try again.";
    if (pair) await call("release", { folder }).catch(() => {});
    if (!pair) el("warning").textContent = "Sync paused. " + reason;
    if (el("sync").open) notify(reason);
  } finally {
    el("refresh").disabled = el("join").disabled = false;
    render();
  }
}

async function inbox() {
  const item = await call("inbox");
  el("inbox").hidden = !item;
  if (item && !dialogs.some((d) => d.open) && !selecting) openEditor(null, item.text, "", item.id);
}

async function finishEdit() {
  if (shared) await call("dismiss", { id: shared });
  el("edit").close();
  shared = null;
  await inbox();
}

async function update(remove) {
  if (!el("edit").open) return;
  const text = el("text").value.trim();
  const name = el("topic").value.trim() || "General";
  if (!remove && (!text || text.length > 10000 || name.length > 150 || (name + text).includes("\0"))) {
    return notify("Use a topic up to 150 characters and 1–10,000 characters of text.");
  }
  const id = editing?.id || crypto.randomUUID();
  const old = state.records.find((n) => n.id === id);
  if (editing && (old?.version !== editing.version || old.writer !== editing.writer)) {
    return notify("Changed on another device. Copy your edits and reopen this memory.");
  }
  const record = {
    id,
    writer: state.writer,
    version: (old?.version || 0) + 1,
    ...(remove ? { deleted: true } : { name, text }),
  };
  el("search").value = "";
  await commit({ ...state, records: [record, ...state.records.filter((n) => n.id !== id)] });
  await finishEdit();
  notify(remove ? "Memory deleted" : "Memory saved");
  await syncNow();
}

el("add").onclick = () => {
  if (!selecting) return openEditor();
  el("draft").value = state.records
    .filter((n) => selected.has(n.id) && !n.deleted)
    .map((n) => n.name + ": " + n.text)
    .join("\n\n");
  el("review").showModal();
};
el("select").onclick = () => {
  selecting = !selecting;
  selected.clear();
  render();
};
el("search").oninput = render;
el("example").onclick = () =>
  openEditor(null, el("intro").querySelector("article p").textContent, "Travel");
el("save").onclick = () => run(() => update(false));
el("cancel").onclick = () => run(finishEdit);
el("remove").onclick = () => el("confirm").showModal();
el("delete").onclick = () => {
  el("confirm").close();
  run(() => update(true));
};
el("inbox").onclick = () => run(inbox);
el("copyAll").onclick = () => copyText(el("draft").value);
document.querySelectorAll(".back").forEach((b) => (b.onclick = () => b.closest("dialog").close()));
el("sync").onclose = () => (el("code").value = "");
el("connect").onclick = () => {
  if (!native) return notify("Preview only. Your notes clear on reload.");
  el("pair").hidden = !!state.folder;
  el("paired").hidden = !state.folder;
  el("last").textContent = "Last synced " + new Date(state.synced).toLocaleString();
  el("sync").showModal();
};
el("join").onclick = () =>
  run(async () => {
    const code = el("code")
      .value.trim()
      .replace(/^jottermem-pair-1:/, "");
    await keyFromCode(code);
    const folder = await call("pick");
    if (!folder) return;
    if (!el("sync").open) return call("release", { folder });
    await syncNow({ folder, code });
  });
el("refresh").onclick = () => run(() => syncNow());
el("stop").onclick = () =>
  run(async () => {
    const { folder, code, synced, ...local } = state;
    await commit(local);
    el("warning").textContent = "";
    el("sync").close();
    await call("release", { folder });
  });
window.resumeApp = () =>
  run(async () => {
    if (!state) return;
    await inbox();
    if (!dialogs.some((d) => d.open) && !selecting) await syncNow();
  });
document.body.inert = true;
run(async () => {
  try {
    if (!crypto.randomUUID || !crypto.subtle || !el("edit").showModal) {
      throw Error("Update your system browser to use Jottermem.");
    }
    const saved = await call("load");
    state = saved ? JSON.parse(saved) : { writer: crypto.randomUUID(), records: [] };
    if (!saved) await commit(state);
  } catch (error) {
    el("warning").textContent =
      error.message || "Couldn’t open memories. Unlock your device and try again.";
    return;
  }
  render();
  document.body.inert = false;
  if (!native) {
    el("intro").querySelector(".hint").textContent =
      "Preview only. Your notes clear when you reload. Install the app to receive shared text and sync devices.";
  }
  window.resumeApp();
});
