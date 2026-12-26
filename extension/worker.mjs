import { sites, canonical, extract, relevant } from "./memory.mjs";
import { connection, exchange } from "./sync.mjs";
import { editorSync, linkEditor, unlinkEditor, localOrigin, permission } from "./editor.mjs";

const local = chrome.storage.local;
const session = chrome.storage.session;
const alarm = "sync";
const perTab = (id) => "tab-" + id;
const expires = 15 * 60 * 1000;
const allowed = (origin) => chrome.permissions.contains({ origins: [origin + "/*"] });
local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

// Serialize read/modify/write operations, including delivery from different tabs
// and sync alarms. UI edits also check the version originally displayed.
let chain = Promise.resolve();
function enqueue(op) {
  const result = chain.then(op);
  chain = result.catch(() => {});
  return result;
}

async function library() {
  const data = await local.get({ snapshots: [], writer: "", current: "" });
  if (!data.writer) {
    data.writer = crypto.randomUUID();
    data.snapshots = data.snapshots.map((n) => ({ ...n, version: 1, writer: data.writer }));
    await local.set(data);
  }
  return data;
}

async function sync(mode = "sync") {
  await library();
  await editorSync();
  const config = mode === "sync" ? await connection() : await connection(undefined, "pending");
  if (!config) {
    if (mode !== "sync") throw Error("Choose your sync folder again.");
    return;
  }
  try {
    const { writer, snapshots } = await library();
    const records = await exchange(config, writer, snapshots, mode);
    if (mode !== "sync") await connection(config);
    await local.set({ snapshots: records, syncStatus: { at: Date.now() } });
    if (JSON.stringify(records) !== JSON.stringify(snapshots)) await editorSync();
  } catch (error) {
    const message =
      error instanceof DOMException ? "Folder unavailable. Check access in sync settings." : error.message;
    await local.set({ syncStatus: { error: message } });
    if (mode !== "sync") throw Error(message);
  }
}

async function save(data, id, item) {
  const old = data.snapshots.find((n) => n.id === id);
  const record = { id, writer: data.writer, version: (old?.version || 0) + 1, ...item };
  data.snapshots = [record, ...data.snapshots.filter((n) => n.id !== id)];
  await local.set({ snapshots: data.snapshots, current: item.deleted ? "" : id });
}

async function tabData(tabId, origin) {
  const key = perTab(tabId);
  const entry = (await session.get(key))[key];
  if (entry?.origin === origin && entry.until > Date.now()) return entry;
  return { origin, pending: [], ids: [], until: Date.now() + expires };
}

async function update(tabId, state) {
  const count = state.pending.length || state.ids.length;
  const key = perTab(tabId);
  if (count) await session.set({ [key]: state });
  else await session.remove(key);
  await chrome.action.setBadgeText({ tabId, text: count ? String(count) : "" }).catch(() => {});
}

async function chat(request, sender) {
  const origin = sender.origin;
  if (
    sender.frameId !== 0 ||
    sender.tab.incognito ||
    !Object.hasOwn(sites, origin) ||
    !(await allowed(origin))
  )
    return;
  const { modes = {} } = await local.get("modes");
  if (!modes[origin]) return;
  const tabId = sender.tab.id;
  const state = await tabData(tabId, origin);
  const data = await library();
  if (request.type === "draft") {
    state.ids = relevant(request.text, data.snapshots);
    await update(tabId, state);
    return { matches: state.ids.length };
  }
  if (request.type !== "sent") return;
  state.ids = [];
  let saved = 0;
  for (const item of extract(request.text)) {
    if (
      [...data.snapshots, ...state.pending].some(
        (n) => !n.deleted && canonical(n.text) === canonical(item.text),
      )
    )
      continue;
    if (modes[origin] === "auto") {
      await save(data, crypto.randomUUID(), item);
      saved++;
    } else if (state.pending.length < 6) {
      state.pending.push({ ...item, id: crypto.randomUUID() });
    }
  }
  await update(tabId, state);
  if (saved) enqueue(() => sync());
  return { pending: state.pending.length, saved };
}

async function configure(origin, mode) {
  if (!Object.hasOwn(sites, origin) || !["off", "review", "auto"].includes(mode))
    throw Error("Unknown site or mode.");
  const { modes = {} } = await local.get("modes");
  const matches = [origin + "/*"];
  const id = "memory-" + sites[origin];
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  if (mode === "off") {
    delete modes[origin];
    await local.set({ modes });
    if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [id] });
    for (const [key, item] of Object.entries(await session.get(null))) {
      if (item.origin === origin) await update(Number(key.slice(4)), { ...item, pending: [], ids: [] });
    }
    for (const tab of await chrome.tabs.query({ url: matches })) {
      await chrome.tabs.sendMessage(tab.id, { type: "disable" }).catch(() => {});
    }
    if (await allowed(origin)) await chrome.permissions.remove({ origins: matches });
    return;
  }
  if (!(await allowed(origin))) throw Error("Site access was not granted.");
  if (!registered.length) {
    await chrome.scripting.registerContentScripts([
      { id, matches, js: ["content.js"], runAt: "document_idle" },
    ]);
  }
  modes[origin] = mode;
  await local.set({ modes });
  for (const tab of await chrome.tabs.query({ url: matches })) {
    if (!tab.incognito)
      await chrome.scripting
        .executeScript({ target: { tabId: tab.id }, files: ["content.js"] })
        .catch(() => {});
  }
}

async function ui(r) {
  if (r.type === "linkEditor") {
    if ((await local.get("editor")).editor) throw Error("Disconnect the current library first.");
    await library();
    await linkEditor(r.tabId, r.origin);
    return sync();
  }
  if (r.type === "unlinkEditor") return unlinkEditor();
  if (r.type === "configure") return configure(r.origin, r.mode);
  if (r.type === "sync") return sync();
  if (r.type === "connect" && ["join", "create"].includes(r.mode)) {
    try {
      if (await connection()) throw Error("Disconnect the current folder first.");
      return await sync(r.mode);
    } finally {
      await connection(null, "pending");
    }
  }
  if (r.type === "disconnect") {
    await connection(null);
    await connection(null, "pending");
    return local.remove("syncStatus");
  }
  if (r.type === "list") await editorSync();
  const data = await library();
  const state = await tabData(r.tabId, r.origin);
  if (r.type === "list") {
    const notes = data.snapshots.filter((n) => !n.deleted);
    return { notes, current: data.current, pending: state.pending, ids: state.ids };
  }
  if (r.type === "ignore") {
    state.pending = state.pending.filter((n) => n.id !== r.pending);
    return update(r.tabId, state);
  }
  if (!["save", "remove"].includes(r.type)) throw Error("Unknown action.");
  const old = data.snapshots.find((n) => n.id === r.id);
  if (r.type === "remove" && !old) throw Error("Choose a saved memory first.");
  if (r.id && (!old || old.deleted || old.version !== r.version || old.writer !== r.writer)) {
    throw Error("This memory changed. Reopen Jottermem to review it.");
  }
  const item = r.type === "remove" ? { deleted: true } : { name: r.name.trim(), text: r.text.trim() };
  if (!item.deleted && (!item.name || !item.text)) throw Error("Add a topic and some context first.");
  if (
    !item.deleted &&
    data.snapshots.some((n) => n.id !== r.id && !n.deleted && canonical(n.text) === canonical(item.text))
  ) {
    throw Error("This memory is already saved.");
  }
  const id = r.id || crypto.randomUUID();
  await save(data, id, item);
  if (r.pending) {
    state.pending = state.pending.filter((n) => n.id !== r.pending);
    await update(r.tabId, state);
  }
  enqueue(() => sync());
  return id;
}

chrome.runtime.onMessage.addListener((r, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  const trusted = sender.url?.startsWith(chrome.runtime.getURL(""));
  if (!trusted && r.type === "open") {
    if (sender.frameId === 0 && Object.hasOwn(sites, sender.origin)) {
      chrome.action.openPopup().then(
        () => reply(true),
        () => reply(false),
      );
      return true;
    }
    return;
  }
  enqueue(() => (trusted ? ui(r) : chat(r, sender))).then(
    (value) => reply(trusted ? { value } : value),
    (err) => reply(trusted ? { error: err.message } : null),
  );
  return true;
});

chrome.tabs.onRemoved.addListener((id) => enqueue(() => session.remove(perTab(id))));
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.status === "complete" && localOrigin(tab.url) && tab.title?.endsWith(" · Jottermem")) {
    enqueue(() => editorSync(localOrigin(tab.url)));
  }
  if (change.status === "loading") enqueue(() => update(id, { pending: [], ids: [] }));
});
chrome.permissions.onRemoved.addListener(() =>
  enqueue(async () => {
    if (!(await chrome.permissions.contains({ origins: [permission] }))) {
      await local.remove(["editor", "editorStatus"]);
    }
    const { modes = {} } = await local.get("modes");
    for (const origin of Object.keys(modes)) if (!(await allowed(origin))) await configure(origin, "off");
  }),
);
chrome.alarms.onAlarm.addListener(() =>
  enqueue(async () => {
    for (const [key, s] of Object.entries(await session.get(null))) {
      if (s.until <= Date.now()) await update(Number(key.slice(4)), { pending: [], ids: [] });
    }
    await sync();
  }),
);
chrome.alarms.get(alarm).then((current) => {
  if (!current) chrome.alarms.create(alarm, { periodInMinutes: 1 });
});
chrome.runtime.onStartup.addListener(() => enqueue(() => sync()));
