import { composeRecap } from "./recap.mjs";
import { sites } from "./memory.mjs";
import { insertDraft } from "./draft.js";

const paths = {
  "https://chatgpt.com": "/",
  "https://claude.ai": "/new",
  "https://gemini.google.com": "/app",
  "https://www.perplexity.ai": "/",
  "https://copilot.microsoft.com": "/",
  "https://grok.com": "/",
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Rebuild the outgoing draft only from a verified version of the saved text.
export function selectedText(note, indices) {
  if (indices === undefined) return note.text;
  const lines = note.text.split("\n");
  if (
    !Array.isArray(indices) ||
    !indices.length ||
    indices.some(
      (i, position) => !Number.isInteger(i) || !lines[i]?.trim() || (position && i <= indices[position - 1]),
    )
  )
    throw Error("Choose details to include.");
  return indices.map((i) => lines[i]).join("\n");
}

// Run outside the storage queue. Loading a destination must never block Pause.
// Only a saved version explicitly selected in an extension page can be shared.
export async function handoff(request, onInserted) {
  const { destination, id, version, writer } = request;
  if (!Object.hasOwn(sites, destination)) throw Error("Choose a supported assistant.");
  async function checkedNote() {
    const { modes = {}, snapshots = [] } = await chrome.storage.local.get(["modes", "snapshots"]);
    if (!modes[destination] || !(await chrome.permissions.contains({ origins: [destination + "/*"] })))
      throw Error("Connect " + sites[destination] + " in Settings first.");
    if (request.recap) return { text: composeRecap(request.recap, snapshots) };
    const note = snapshots.find(
      (n) => n.id === id && !n.deleted && n.version === version && n.writer === writer,
    );
    if (!note) throw Error("This memory changed. Review the latest version first.");
    return { text: selectedText(note, request.lines) };
  }
  await checkedNote();
  const url = destination + paths[destination];
  const tab = await chrome.tabs.create({ url });
  for (let i = 0; i < 40; i++) {
    const current = await chrome.tabs.get(tab.id);
    if (current.status === "complete") {
      if (current.url !== url || !current.active || current.incognito) break;
      const note = await checkedNote();
      const [execution] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: insertDraft,
        args: [destination, note.text, url],
      });
      if (execution?.result === true) {
        await onInserted?.(note.text);
        return true;
      }
      if (execution?.result !== null) break;
    }
    await delay(400);
  }
  throw Error("Draft left untouched. Open Jottermem on the chat tab and choose Insert.");
}
