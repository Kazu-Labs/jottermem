"use strict";

// These two functions run in the isolated world of the active tab, on click only.
function loadPreview() {
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1") return;
  const text = document.querySelector("#context[open] textarea")?.value;
  if (text?.trim()) return { text, name: document.querySelector("main h1")?.textContent || "" };
}

function insertDraft(origin, text) {
  if (location.origin !== origin) return false;
  const selector = {
    "https://chatgpt.com": "#prompt-textarea",
    "https://claude.ai": '[contenteditable="true"].ProseMirror, [data-testid="chat-input"][contenteditable="true"]',
    "https://gemini.google.com": 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"]'
  }[origin];
  if (!selector || !text.trim()) return false;
  const field = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
  if (!field) return false;
  if (field instanceof HTMLTextAreaElement) {
    if (field.disabled || field.readOnly) return false;
    const value = field.value + (field.value ? "\n\n" : "") + text + "\n\n";
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, value);
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    return true;
  }
  if (!field.isContentEditable) return false;
  field.focus();
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  return document.execCommand("insertText", false, (field.textContent ? "\n\n" : "") + text + "\n\n");
}

async function start() {
  const $ = id => document.getElementById(id);
  const status = message => { document.querySelector('[role="status"]').textContent = message; };
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const origin = tab?.url ? new URL(tab.url).origin : "";
  const field = $("context");
  const name = $("name");
  const menu = $("snapshots");
  let { snapshots = [], current = "" } = await chrome.storage.local.get(["snapshots", "current"]);
  function show(id) {
    menu.replaceChildren(new Option("New snapshot", ""));
    for (const item of snapshots) menu.add(new Option(item.name, item.id));
    const item = snapshots.find(s => s.id === id);
    menu.value = item?.id || "";
    name.value = item?.name || "";
    field.value = item?.text || "";
    $("remove").disabled = !item;
    $("save").textContent = item ? "Update" : "Save";
  }
  show(current);
  menu.onchange = () => show(menu.value);
  $("save").onclick = async () => {
    if (!name.value.trim() || !field.value.trim()) return status("Add a name and some context first.");
    const id = menu.value || crypto.randomUUID();
    const next = [{ id, name: name.value.trim(), text: field.value }, ...snapshots.filter(s => s.id !== id)];
    try {
      await chrome.storage.local.set({ snapshots: next, current: id });
      snapshots = next;
      show(id);
      status("Snapshot saved in this browser.");
    } catch { status("Couldn’t save. Try a shorter preview."); }
  };
  $("remove").onclick = async () => {
    const next = snapshots.filter(s => s.id !== menu.value);
    await chrome.storage.local.set({ snapshots: next, current: "" });
    snapshots = next;
    show("");
    status("Snapshot removed from this browser.");
  };
  $("copy").onclick = async () => {
    if (!field.value.trim()) return status("Choose some context first.");
    try {
      await navigator.clipboard.writeText(field.value);
      status("Copied to clipboard.");
    } catch { field.select(); status("Copy the selected text manually."); }
  };
  async function run(func, ...args) {
    try {
      const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
      return result.result;
    } catch { return null; }
  }
  if (origin.startsWith("http://127.0.0.1:")) {
    $("load").hidden = false;
    $("load").onclick = async () => {
      const preview = await run(loadPreview);
      if (!preview) return status("Open Copy context in Jottermem first.");
      show("");
      name.value = preview.name.slice(0, 60);
      field.value = preview.text;
      status("Review the text, then save it to use in another tab.");
    };
  }
  if (["https://chatgpt.com", "https://claude.ai", "https://gemini.google.com"].includes(origin)) {
    $("insert").hidden = false;
    status("Insert shares the text with this site. Review the draft before sending.");
    $("insert").onclick = async () => {
      if (!field.value.trim()) return status("Choose some context first.");
      status(await run(insertDraft, origin, field.value)
        ? "Added to the draft. Review before sending."
        : "Couldn’t find an editable chat box. Use Copy and paste manually.");
    };
  }
}
start().catch(() => {
  document.querySelector('[role="status"]').textContent = "Couldn’t open local snapshots. Reopen the extension.";
});
