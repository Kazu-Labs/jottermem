import { recapPrefix } from "./recap.mjs";
import { centralSentence, conflicts, mentionedProject, project, source } from "./insights.mjs";
import { handoff } from "./handoff.mjs";
import { sites, canonical, extract, relevant } from "./memory.mjs";
import { safeTurn, summarize } from "./summary.mjs";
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
  const data = await local.get({ snapshots: [], writer: "", current: "", touched: {}, capturedBy: {} });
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

async function save(data, id, item, { binding, fixed = false, site } = {}) {
  const old = data.snapshots.find((n) => n.id === id);
  const record = { id, writer: data.writer, version: (old?.version || 0) + 1, ...item };
  data.snapshots = [record, ...data.snapshots.filter((n) => n.id !== id)];
  if (item.deleted) delete data.touched[id];
  else data.touched[id] = Date.now();
  if (item.deleted) delete data.capturedBy[id];
  else if (site) data.capturedBy[id] = site;
  const changes = {
    snapshots: data.snapshots,
    current: item.deleted ? "" : id,
    touched: data.touched,
    capturedBy: data.capturedBy,
  };
  // Thread bindings stay on this browser. A manual edit or deletion changes
  // the record version so a later turn can never overwrite that change.
  if (binding) changes[binding] = { id, fixed, version: record.version, writer: record.writer };
  await local.set(changes);
}

async function tabData(tabId, origin) {
  const key = perTab(tabId);
  const entry = (await session.get(key))[key];
  if (entry && entry.origin === origin && entry.until > Date.now()) return entry;
  return { origin, pending: [], ids: [], until: Date.now() + expires };
}

async function update(tabId, state) {
  const count = state.pending.length || state.ids.length;
  const key = perTab(tabId);
  if (count || state.reply || state.context) await session.set({ [key]: state });
  else await session.remove(key);
  await chrome.action.setBadgeText({ tabId, text: count ? String(count) : "" }).catch(() => {});
}

async function rollSummary(data, state, request, mode) {
  const reply = request.type === "reply";
  const prefix = "summary-" + sites[state.origin] + "-";
  const fingerprint = /^[a-f0-9]{64}$/;
  if (!fingerprint.test(request.thread)) return;
  let binding = prefix + request.thread;
  if (reply) {
    if (!state.reply || state.reply.turn !== request.turn || state.reply.binding !== binding) return;
    delete state.reply;
    // First turns often render before the chat has a permalink. Move the
    // association only for this authorized reply, never onto another note.
    if (fingerprint.test(request.stable)) {
      const stable = prefix + request.stable;
      const links = await local.get([binding, stable]);
      if (links[stable] || state.pending.some((n) => n.binding === stable)) return;
      if (links[binding]) {
        await local.set({ [stable]: links[binding] });
        await local.remove(binding);
      }
      const pending = state.pending.find((n) => n.binding === binding);
      if (pending) pending.binding = stable;
      if (state.context?.thread === request.thread) state.context.thread = request.stable;
      binding = stable;
    }
  }
  if (!safeTurn(request.text, reply)) return;
  const target = (await local.get(binding))[binding];
  const old = target && data.snapshots.find((n) => n.id === target.id);
  if (
    target &&
    (target.fixed || !old || old.deleted || old.version !== target.version || old.writer !== target.writer)
  )
    return;
  const candidate = state.pending.find((n) => n.binding === binding);
  if (candidate && (candidate.target?.id !== target?.id || candidate.target?.version !== target?.version))
    return;
  const previous = candidate?.text || old?.text || "";
  let text = summarize(previous, sites[state.origin], request.text, reply);
  if (!reply && text && !text.includes("\nProject — ")) {
    const linked =
      state.context?.thread === request.thread &&
      data.snapshots.find((n) => !n.deleted && n.id === state.context.id);
    const title = linked && project(linked);
    if (title) text = text.replace("\n", "\nProject — " + title + "\n");
  }
  if (!text) return;
  if (!reply) state.reply = { binding, turn: crypto.randomUUID() };
  if (text === previous) return { saved: 0, text, unchanged: true };
  const item = { name: "Chat summaries", text };
  if (mode === "auto") {
    await save(data, old?.id || crypto.randomUUID(), item, { binding });
    return { saved: 1, text };
  }
  if (candidate) state.pending.splice(state.pending.indexOf(candidate), 1);
  if (state.pending.length >= 6) return;
  state.pending.unshift({ ...item, binding, target, id: crypto.randomUUID() });
  return { saved: 0, text };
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
  const { modes = {}, summaries = {}, paused } = await local.get(["modes", "summaries", "paused"]);
  if (paused || !modes[origin]) return;
  const tabId = sender.tab.id;
  const state = await tabData(tabId, origin);
  const data = await library();
  if (request.type === "draft") {
    const ordered = data.snapshots.sort((a, b) => (data.touched[b.id] || 0) - (data.touched[a.id] || 0));
    state.ids = relevant(request.text, ordered);
    await update(tabId, state);
    return { matches: state.ids.length };
  }
  if (!["sent", "reply"].includes(request.type)) return;
  const sent = request.type === "sent";
  if (sent) {
    state.ids = [];
    delete state.reply;
    if (state.context?.thread !== request.thread) delete state.context;
    if (summaries[origin] && typeof request.text === "string" && request.text.includes(recapPrefix)) {
      const header = request.text.split(recapPrefix)[1].split("\n")[0].trim();
      const match = data.snapshots.find((n) => !n.deleted && header && project(n) === header);
      if (match && request.thread) state.context = { id: match.id, thread: request.thread };
      await update(tabId, state);
      return;
    }
    if (summaries[origin] && request.thread && safeTurn(request.text)) {
      const name = mentionedProject(request.text, data.snapshots);
      const match = name && data.snapshots.find((n) => !n.deleted && project(n) === name);
      if (match) state.context = { id: match.id, thread: request.thread };
    }
    // An inserted summary is already stored. Remember only its ID for the
    // next turn in this tab, so the destination can join the project.
    if (
      summaries[origin] &&
      typeof request.text === "string" &&
      request.text.includes("Conversation summary ·")
    ) {
      const inserted = canonical(request.text);
      const match = data.snapshots.find(
        (n) => !n.deleted && source(n) && inserted.includes(canonical(n.text)),
      );
      if (match && request.thread) state.context = { id: match.id, thread: request.thread };
      await update(tabId, state);
      return;
    }
  }
  const summary = summaries[origin] && (await rollSummary(data, state, request, modes[origin]));
  let saved = summary?.saved || 0;
  const items = sent && safeTurn(request.text) ? extract(request.text) : [];
  if (sent && summaries[origin] && !summary && !items.length && safeTurn(request.text)) {
    const text = centralSentence(request.text);
    if (text) items.push({ name: "Chat highlights", text, inferred: true });
  }
  for (const item of items) {
    if (summary?.text.includes(" — " + item.text)) continue;
    if (
      [...data.snapshots, ...state.pending].some(
        (n) => !n.deleted && canonical(n.text) === canonical(item.text),
      )
    )
      continue;
    const conflict = conflicts(item, data.snapshots)[0];
    if (modes[origin] === "auto" && !conflict && !item.inferred) {
      await save(data, crypto.randomUUID(), item, { site: sites[origin] });
      saved++;
    } else if (state.pending.length < 6) {
      state.pending.push({ ...item, conflict, id: crypto.randomUUID() });
    }
  }
  await update(tabId, state);
  if (saved) enqueue(() => sync());
  return {
    pending: state.pending.length,
    saved,
    summary: !!summary && !summary.unchanged,
    turn: sent ? state.reply?.turn : undefined,
  };
}

async function configure(origin, mode, summarizeSite) {
  if (!Object.hasOwn(sites, origin) || !["off", "review", "auto"].includes(mode))
    throw Error("Unknown site or mode.");
  const { modes = {}, summaries = {}, paused } = await local.get(["modes", "summaries", "paused"]);
  const matches = [origin + "/*"];
  const id = "memory-" + sites[origin];
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  // Revoke outstanding reply authorizations and discard unapproved suggestions
  // before switching modes. Ask-first text must never flow into auto-save.
  if (mode !== "off" && !(await allowed(origin))) throw Error("Site access was not granted.");
  if (summarizeSite === true && mode !== "off") summaries[origin] = true;
  else delete summaries[origin];
  for (const [key, item] of Object.entries(await session.get(null))) {
    if (item.origin === origin) await update(Number(key.slice(4)), { pending: [], ids: [] });
  }
  if (mode === "off" || paused) {
    if (mode === "off") delete modes[origin];
    else modes[origin] = mode;
    await local.set({ modes, summaries });
    if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [id] });
    for (const tab of await chrome.tabs.query({ url: matches })) {
      await chrome.tabs.sendMessage(tab.id, { type: "disable" }).catch(() => {});
    }
    if (mode === "off" && (await allowed(origin))) await chrome.permissions.remove({ origins: matches });
    return;
  }
  if (!registered.length) {
    await chrome.scripting.registerContentScripts([
      { id, matches, js: ["content.js"], runAt: "document_idle" },
    ]);
  }
  modes[origin] = mode;
  await local.set({ modes, summaries });
  for (const tab of await chrome.tabs.query({ url: matches })) {
    await chrome.tabs.sendMessage(tab.id, { type: "cancel" }).catch(() => {});
    if (!tab.incognito)
      await chrome.scripting
        .executeScript({ target: { tabId: tab.id }, files: ["content.js"] })
        .catch(() => {});
  }
}

async function setPaused(paused) {
  const { modes = {}, summaries = {} } = await local.get(["modes", "summaries"]);
  await local.set({ paused });
  for (const [origin, mode] of Object.entries(modes)) {
    await configure(origin, (await allowed(origin)) ? mode : "off", summaries[origin]);
  }
}

async function ui(r) {
  if (r.type === "pause") return setPaused(r.paused === true);
  if (r.type === "setup") {
    if (!Array.isArray(r.origins) || !r.origins.length || !r.origins.every((o) => Object.hasOwn(sites, o)))
      throw Error("Select an assistant.");
    const { modes = {} } = await local.get("modes");
    for (const origin of r.origins) {
      if (!modes[origin]) await configure(origin, r.auto === true ? "auto" : "review", r.summaries === true);
    }
    return;
  }
  if (r.type === "linkEditor") {
    if ((await local.get("editor")).editor) throw Error("Disconnect the current library first.");
    await library();
    await linkEditor(r.tabId, r.origin);
    return sync();
  }
  if (r.type === "unlinkEditor") return unlinkEditor();
  if (r.type === "configure") return configure(r.origin, r.mode, r.summaries);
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
    const notes = data.snapshots
      .filter((n) => !n.deleted)
      .map((n) => ({ ...n, capturedBy: data.capturedBy[n.id] }));
    notes.sort((a, b) => (data.touched[b.id] || 0) - (data.touched[a.id] || 0));
    return { notes, touched: data.touched, current: data.current, pending: state.pending, ids: state.ids };
  }
  const candidate = state.pending.find((n) => n.id === r.pending);
  if (r.pending && !candidate)
    throw Object.assign(Error("Suggestion updated or expired. Nothing changed in your library."), {
      code: "STALE_SUGGESTION",
    });
  if (r.type === "ignore") {
    if (candidate?.binding && state.reply?.binding === candidate.binding) delete state.reply;
    state.pending = state.pending.filter((n) => n.id !== r.pending);
    return update(r.tabId, state);
  }
  if (!["save", "remove"].includes(r.type)) throw Error("Unknown action.");
  if (candidate?.conflict && !r.keepBoth) {
    const { id, writer, version } = candidate.conflict;
    r = { ...r, id, writer, version };
  }
  if (candidate?.binding) {
    const current = (await local.get(candidate.binding))[candidate.binding];
    if (current?.id !== candidate.target?.id || current?.version !== candidate.target?.version)
      throw Error("Summary changed in another tab. Ignore this suggestion.");
    r = { ...r, id: undefined, ...candidate.target };
  }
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
  const unchanged = candidate?.name === item.name && candidate?.text === item.text;
  await save(data, id, item, {
    binding: candidate?.binding,
    fixed: !unchanged,
    site: candidate && !candidate.binding ? sites[state.origin] : undefined,
  });
  if (candidate?.binding && !unchanged) delete state.reply;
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
  const job =
    trusted && r.type === "handoff" ? handoff(r) : enqueue(() => (trusted ? ui(r) : chat(r, sender)));
  job.then(
    (value) => reply(trusted ? { value } : value),
    (err) => reply(trusted ? { error: err.message, code: err.code } : null),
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

chrome.runtime.onInstalled?.addListener(({ reason }) => {
  if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("home.html") });
});
