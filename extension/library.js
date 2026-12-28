import { navigation, button, el } from "./workspace.mjs";
import { request, $, status } from "./ui.mjs";
import { recovery, unseal } from "./backups.mjs";
import { category } from "./recall.mjs";
import { fingerprint } from "./imports.mjs";
import { conflicts } from "./insights.mjs";
async function readFiles(files, notes) {
  const worker = new Worker("./import-worker.mjs", { type: "module" });
  $("choose").disabled = true;
  $("cancel-read").hidden = false;
  try {
    return await new Promise((resolve, reject) => {
      $("cancel-read").onclick = () => reject(Error("Reading cancelled. Nothing was added."));
      worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.result));
      worker.onerror = () => reject(Error("Couldn’t read these files. Try one smaller file at a time."));
      worker.postMessage({ files, notes });
    });
  } finally {
    worker.terminate();
    $("choose").disabled = false;
    $("cancel-read").hidden = true;
    $("cancel-read").onclick = null;
  }
}

navigation();
let busy = false;
const run = (fn) => async () => {
  if (busy) return;
  busy = true;
  status("");
  try {
    await fn();
  } catch (e) {
    status(e.message);
  } finally {
    busy = false;
  }
};
const library = async () => (await request({ type: "list" })).notes;
function clear() {
  $("candidates").replaceChildren();
  $("save").onclick = $("select").onclick = null;
  $("import-review").hidden = true;
  $("picker").hidden = $("backups").hidden = false;
  $("choose").focus();
}
$("cancel").onclick = () => {
  clear();
  status("Selection discarded.");
};
function preview(
  { items, duplicates = 0, skipped = 0, unrecognized = [], limited = false },
  restore = false,
) {
  const summary = [
    duplicates && duplicates + (duplicates === 1 ? " duplicate skipped" : " duplicates skipped"),
    skipped &&
      skipped +
        (skipped === 1
          ? " unsupported or sensitive passage skipped"
          : " unsupported or sensitive passages skipped"),
    unrecognized.length &&
      unrecognized.length + (unrecognized.length === 1 ? " unrecognized file" : " unrecognized files"),
    limited && "Showing the first 500 results. Try fewer files for the rest.",
  ]
    .filter(Boolean)
    .join(" · ");
  if (!items.length)
    return status("No new memories found. " + (summary || "Try a Markdown or plain text file."));
  $("import-review").hidden = false;
  $("picker").hidden = $("backups").hidden = true;
  $("count").textContent = "Review " + items.length + (items.length === 1 ? " memory" : " memories");
  $("report").textContent = summary || "Nothing is selected yet.";
  const selected = new Set();
  function draw() {
    $("picked").textContent = selected.size + " selected";
    $("save").disabled = !selected.size || selected.size > 500;
    $("save").textContent = (restore ? "Restore" : "Save") + " selected";
    $("select").textContent = selected.size ? "Clear selection" : "Select all";
    $("select").disabled = items.length > 500 && !selected.size;
    if (selected.size > 500) $("picked").textContent = "Select up to 500 at once.";
  }
  const rows = items.map((item) => {
    const label = el("label", null, "check-row");
    const box = el("input");
    box.type = "checkbox";
    const text = el("span");
    text.append(
      el(
        "span",
        [item.kind, item.from, item.conflict && "Check for a conflict"].filter(Boolean).join(" · "),
        "meta",
      ),
      document.createTextNode(item.text),
    );
    label.append(box, text);
    box.onchange = () => {
      if (box.checked) selected.add(item);
      else selected.delete(item);
      draw();
    };
    return label;
  });
  $("candidates").replaceChildren(...rows);
  $("select").onclick = () => {
    const all = selected.size === 0;
    selected.clear();
    rows.forEach((row, i) => {
      row.firstChild.checked = all;
      if (all) selected.add(items[i]);
    });
    draw();
  };
  $("save").onclick = run(async () => {
    const n = await request({
      type: "import",
      items: [...selected].map(({ name, text, site }) => ({ name, text, site })),
    });
    clear();
    status(n + (n === 1 ? " memory added." : " memories added."));
    const link = el("a", " View memories →");
    link.href = "home.html#memories";
    document.querySelector("[role=status]").append(link);
    await refresh();
  });
  draw();
  $("count").focus();
}
$("choose").onclick = () => $("files").click();
$("files").onchange = run(async () => {
  const files = Array.from($("files").files);
  $("files").value = "";
  if (!files.length) return;
  status("Reading files locally…");
  const result = await readFiles(files, await library());
  status("");
  preview(result);
});
async function reviewBackup(file, code) {
  const records = await unseal(file, code);
  const notes = await library();
  const existing = new Set(notes.map((n) => fingerprint(n.text)));
  const items = records
    .filter((n) => !existing.has(fingerprint(n.text)))
    .map((n) => ({ ...n, kind: category(n), from: n.name, conflict: !!conflicts(n, notes).length }));
  preview({ items, duplicates: records.length - items.length }, true);
}
async function refresh() {
  const config = await recovery();
  $("auto-backup").checked = !!config?.enabled;
  $("copy-key").disabled = !config?.code;
  $("previous").hidden = !config?.code;
  $("versions").replaceChildren();
  for (const v of config?.history || []) {
    $("versions").append(
      button(
        new Date(v.at).toLocaleString() + " · " + v.count + " saved · Review →",
        run(() => reviewBackup(v.file, config.code)),
        "note",
      ),
    );
  }
  const { backupError } = await chrome.storage.local.get("backupError");
  $("backup-info").textContent =
    backupError ||
    (config?.history.length
      ? "Latest copy · " + new Date(config.history[0].at).toLocaleString()
      : "No backups on this device.");
}
async function change(mode) {
  try {
    await request({ type: "backup", mode });
  } finally {
    await refresh();
  }
}
$("auto-backup").onchange = run(() => change($("auto-backup").checked ? "on" : "off"));
$("erase").onclick = run(async () => {
  if (
    confirm(
      "Remove local versions and the recovery code? Keep a copy of your code first. Downloaded files stay on disk.",
    )
  )
    await change("clear");
});
$("download").onclick = run(async () => {
  await change("now");
  const config = await recovery(),
    v = config.history[0];
  const a = el("a");
  a.href = URL.createObjectURL(v.file);
  a.download = "Jottermem-" + new Date(v.at).toISOString().slice(0, 10) + ".jmb";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  $("backup-info").textContent = "Copy your recovery code now and save it separately.";
});
$("copy-key").onclick = run(async () => {
  const config = await recovery();
  await navigator.clipboard.writeText(config.code);
  $("backup-info").textContent = "Recovery code copied. Save it in a password manager.";
});
$("restore").onclick = () => $("file-backup").click();
$("file-backup").onchange = run(async () => {
  const file = $("file-backup").files[0],
    code = $("recovery-code").value.trim();
  $("file-backup").value = $("recovery-code").value = "";
  if (file) await reviewBackup(file, code);
});
refresh()
  .then(() => {
    if (location.hash === "#backups") $("backups").scrollIntoView();
  })
  .catch((e) => status(e.message));
chrome.storage.onChanged.addListener((changes) => {
  if (changes.backupAt || changes.backupError) refresh().catch((e) => status(e.message));
});
