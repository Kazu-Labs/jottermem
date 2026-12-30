import { flagged, modeNames, captures, tracksProjects, canSave, canSaveSummary } from "./modes.mjs";
import { openReview } from "./sidebar.mjs";
import {
  activeScope,
  track,
  linkedNotes,
  mute,
  forget,
  ref,
  sameVersion,
  rememberShare,
  purge,
  scopeKey,
} from "./privacy.mjs";
import { approved, canTrust, freshPaths } from "./trusted.mjs";
import { appendRecords } from "./imports.mjs";
import { checkpoint } from "./backups.mjs";
import { rank } from "./recall.mjs";
import { recapPrefix } from "./recap.mjs";
import { centralSentence, conflicts, mentionedProject, project, source } from "./insights.mjs";
import { insertDraft } from "./draft.js";
import { handoff, selectedText } from "./handoff.mjs";
import { sites, canonical, equivalent, extract } from "./memory.mjs";
import { safeTurn, summarize } from "./summary.mjs";
import { connection, exchange } from "./sync.mjs";
import { editorSync, linkEditor, unlinkEditor, localOrigin, permission } from "./editor.mjs";

const local = chrome.storage.local;
const session = chrome.storage.session;
const alarm = "sync";
const perTab = (id) => "tab-" + id;
const expires = 15 * 60 * 1000;
const allowed = (origin) => chrome.permissions.contains({ origins: [origin + "/*"] });
local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });

// Serialize read/modify/write operations, including delivery from different tabs
// and sync alarms. UI edits also check the version originally displayed.
let chain = Promise.resolve();
function enqueue(op) {
  const result = chain.then(op);
  chain = result.catch(() => {});
  return result;
}

async function library() {
  const data = await local.get({
    snapshots: [],
    writer: "",
    current: "",
    touched: {},
    capturedBy: {},
    origins: {},
  });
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

async function save(data, id, item, { binding, fixed = false, site, scope, restoring = false } = {}) {
  const old = data.snapshots.find((n) => n.id === id);
  const record = { id, writer: data.writer, version: (old?.version || 0) + 1, ...item };
  const prior = { old, site: data.capturedBy[id], scope: data.origins[id], binding };
  if (binding) prior.link = (await local.get(binding))[binding];
  if (item.deleted || restoring) {
    delete data.origins[id];
    delete data.capturedBy[id];
  }
  if (scope) data.origins[id] = scope;
  data.snapshots = [record, ...data.snapshots.filter((n) => n.id !== id)];
  if (item.deleted) delete data.touched[id];
  else data.touched[id] = Date.now();
  if (item.deleted) delete data.capturedBy[id];
  else if (site) data.capturedBy[id] = site;
  const changes = {
    origins: data.origins,
    snapshots: data.snapshots,
    current: item.deleted ? "" : id,
    touched: data.touched,
    capturedBy: data.capturedBy,
  };
  // Thread bindings stay on this browser. A manual edit or deletion changes
  // the record version so a later turn can never overwrite that change.
  if (binding) changes[binding] = { id, fixed, version: record.version, writer: record.writer };
  await local.set(changes);
  if (item.deleted) await purge([id]);
  else if (!restoring) await session.set({ undo: { ref: ref(record), ...prior } });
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
  if (
    count ||
    state.prepared ||
    state.dismissed ||
    state.warning ||
    state.reply ||
    state.context ||
    state.latest
  )
    await session.set({ [key]: state });
  else await session.remove(key);
  await chrome.action.setBadgeText({ tabId, text: count ? String(count) : "" }).catch(() => {});
}

async function rollSummary(data, state, request, mode, includeReplies) {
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
  let text = summarize(previous, sites[state.origin], request.text, reply, !includeReplies);
  if (!reply && text && !text.includes("\nProject — ")) {
    const linked =
      state.context?.thread === request.thread &&
      data.snapshots.find((n) => !n.deleted && n.id === state.context.id);
    const title = linked && project(linked);
    if (title) text = text.replace("\n", "\nProject — " + title + "\n");
  }
  if (!text) return;
  if (!reply && includeReplies) state.reply = { binding, turn: crypto.randomUUID() };
  if (text === previous) return { saved: 0, text, unchanged: true };
  const item = { name: "Chat summaries", text };
  if (!candidate && canSaveSummary(mode, text, request.text, reply)) {
    state.latest = old?.id || crypto.randomUUID();
    await save(data, state.latest, item, { binding, scope: state.scope });
    return { saved: 1, text };
  }
  if (candidate) state.pending.splice(state.pending.indexOf(candidate), 1);
  if (state.pending.length >= 6) return;
  const sensitive = flagged(request.text) || flagged(text) || candidate?.sensitive;
  state.pending.unshift({ ...item, binding, target, sensitive, id: crypto.randomUUID() });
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
  const tabId = sender.tab.id;
  const { modes = {}, summaries = {}, paused } = await local.get(["modes", "summaries", "paused"]);
  if (paused || !captures(modes[origin])) return;
  const includeReplies = !!summaries[origin];
  const projects = includeReplies || tracksProjects(modes[origin]);
  if (request.type === "reply" && !includeReplies) return;
  const scope = await track({ ...sender.tab, url: sender.tab.url || sender.url });
  const muted = !!(await local.get("muted")).muted?.[scope?.key];
  if (request.type === "scope") {
    const { trusted = {} } = await local.get("trusted");
    return { muted, automatic: !!trusted[origin]?.length };
  }
  if (muted || !scope || scope.origin !== origin) return;
  const state = await tabData(tabId, origin);
  state.scope = scope.key;
  const data = await library();
  if (request.type === "prepare") {
    const url = sender.tab.url,
      target = origin + freshPaths[origin];
    if (!sender.tab.active || url !== target || state.prepared || state.dismissed || !request.text) return;
    const { trusted = {} } = await local.get("trusted");
    const notes = approved(origin, trusted, data.snapshots, data.touched, request.text);
    if (!notes.length) return;
    const text = notes.map((n) => n.text).join("\n");
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: insertDraft,
      args: [origin, text, null, url, request.text],
    });
    if (result?.result !== true) return;
    state.prepared = true;
    state.ids = [];
    await update(tabId, state);
    await rememberShare(
      origin,
      text,
      notes.map((n) => n.id),
    );
    return { prepared: true };
  }
  if (request.type === "draft") {
    const ordered = data.snapshots.sort((a, b) => (data.touched[b.id] || 0) - (data.touched[a.id] || 0));
    if (!request.text.trim()) delete state.dismissed;
    const matches = rank(request.text, ordered, data.touched).filter((m) => !state.dismissed?.includes(m.id));
    state.ids = matches.map((m) => m.id);
    state.reasons = Object.fromEntries(matches.map((m) => [m.id, m.confidence + " · " + m.reason]));
    await update(tabId, state);
    return { matches: matches.length, project: !!matches[0]?.project };
  }
  if (!["sent", "reply"].includes(request.type)) return;
  const sent = request.type === "sent";
  if (sent) {
    delete state.dismissed;
    state.ids = [];
    delete state.reply;
    if (state.context?.thread !== request.thread) delete state.context;
    if (projects && typeof request.text === "string" && request.text.includes(recapPrefix)) {
      const header = request.text.split(recapPrefix)[1].split("\n")[0].trim();
      const match = data.snapshots.find((n) => !n.deleted && header && project(n) === header);
      if (match && request.thread) state.context = { id: match.id, thread: request.thread };
      await update(tabId, state);
      return;
    }
    // A handoff can omit both the project and the summary header. Recognize
    // the actual lines inserted on this site, without recapturing the excerpt.
    if (typeof request.text === "string" && request.text.includes(" — ")) {
      const { shares = [] } = await session.get("shares");
      const inserted = canonical(request.text);
      const share = shares.find(
        (s) =>
          s.site === sites[origin] &&
          s.ids.length === 1 &&
          s.text.includes(" — ") &&
          inserted.includes(canonical(s.text)),
      );
      const note = share && data.snapshots.find((n) => !n.deleted && n.id === share.ids[0] && source(n));
      if (note) {
        if (projects && request.thread) state.context = { id: note.id, thread: request.thread };
        await update(tabId, state);
        return;
      }
    }
    if (projects && request.thread && safeTurn(request.text)) {
      const name = mentionedProject(request.text, data.snapshots);
      const match = name && data.snapshots.find((n) => !n.deleted && project(n) === name);
      if (match) state.context = { id: match.id, thread: request.thread };
    }
    // An inserted summary is already stored. Remember only its ID for the
    // next turn in this tab, so the destination can join the project.
    if (
      projects &&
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
  const summary = projects ? await rollSummary(data, state, request, modes[origin], includeReplies) : null;
  let saved = summary?.saved || 0;
  const items = sent && safeTurn(request.text) ? extract(request.text) : [];
  if (sent && summaries[origin] && !summary && !items.length && safeTurn(request.text)) {
    const text = centralSentence(request.text);
    if (text) items.push({ name: "Chat highlights", text, inferred: true });
  }
  for (const item of items) {
    if (summary?.text.includes(" — " + item.text)) continue;
    if ([...data.snapshots, ...state.pending].some((n) => !n.deleted && equivalent(n.text, item.text)))
      continue;
    const conflict = conflicts(item, data.snapshots)[0];
    if (canSave(modes[origin], { ...item, conflict }, request.text)) {
      state.latest = crypto.randomUUID();
      await save(data, state.latest, item, { site: sites[origin], scope: scope.key });
      saved++;
    } else if (state.pending.length < 6) {
      state.pending.push({ ...item, conflict, sensitive: flagged(request.text), id: crypto.randomUUID() });
    }
  }
  await update(tabId, state);
  if (saved) enqueue(() => sync());
  return {
    destination: Object.keys(modes)
      .filter((o) => o !== origin)
      .map((o) => sites[o])[0],
    pending: state.pending.length,
    saved,
    summary: !!summary && !summary.unchanged,
    turn: sent ? state.reply?.turn : undefined,
  };
}

async function configure(origin, mode, summarizeSite) {
  if (!Object.hasOwn(sites, origin) || (mode !== "off" && !Object.hasOwn(modeNames, mode)))
    throw Error("Unknown site or mode.");
  const { modes = {}, summaries = {}, paused } = await local.get(["modes", "summaries", "paused"]);
  const matches = [origin + "/*"];
  const id = "memory-" + sites[origin];
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  // Revoke outstanding reply authorizations and discard unapproved suggestions
  // before switching modes. Ask-first text must never flow into auto-save.
  if (mode !== "off" && !(await allowed(origin))) throw Error("Site access was not granted.");
  if (summarizeSite === true && captures(mode)) summaries[origin] = true;
  else delete summaries[origin];
  for (const [key, item] of Object.entries(await session.get(null))) {
    if (key.startsWith("tab-") && item.origin === origin)
      await update(Number(key.slice(4)), { pending: [], ids: [] });
  }
  if (!captures(mode) || paused) {
    if (!captures(mode)) {
      if (mode === "off") delete modes[origin];
      else modes[origin] = mode;
      const { trusted = {} } = await local.get("trusted");
      delete trusted[origin];
      await local.set({ trusted });
    } else modes[origin] = mode;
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

async function setPaused(paused, hour = false) {
  const { modes = {}, summaries = {} } = await local.get(["modes", "summaries"]);
  const resumeAt = paused && hour ? Date.now() + 3600000 : 0;
  await local.set({ paused, resumeAt });
  if (paused) {
    // A right-click selection can be pending even on a site without a grant.
    for (const [key, state] of Object.entries(await session.get(null))) {
      if (key.startsWith("tab-") && !modes[state.origin])
        await update(Number(key.slice(4)), { pending: [], ids: [] });
    }
  }
  if (resumeAt) await chrome.alarms.create("resume", { when: resumeAt });
  else await chrome.alarms.clear("resume");
  for (const [origin, mode] of Object.entries(modes)) {
    await configure(origin, (await allowed(origin)) ? mode : "off", summaries[origin]);
  }
}

async function ui(r) {
  if (r.type === "import") {
    const { changes, count } = appendRecords(await library(), r.items);
    await local.set(changes);
    enqueue(() => sync());
    return count;
  }
  if (r.type === "backup" && ["on", "off", "now", "clear"].includes(r.mode)) {
    const { snapshots } = await library();
    if (r.mode === "now" && !snapshots.some((n) => !n.deleted))
      throw Error("Save a memory before downloading a backup.");
    await checkpoint(snapshots, r.mode);
    await local.remove("backupError");
    await local.set({ backupAt: Date.now() });
    return;
  }
  if (r.type === "trust") {
    const { modes = {}, trusted = {} } = await local.get(["modes", "trusted"]);
    const data = await library();
    if (!Object.hasOwn(freshPaths, r.origin) || !captures(modes[r.origin])) throw Error("Enable capture for this assistant first.");
    const selected = data.snapshots.filter((n) => r.refs.some((g) => sameVersion(n, g)));
    if (
      selected.length !== r.refs.length ||
      selected.length > 3 ||
      selected.some((n) => !canTrust(n) || conflicts(n, data.snapshots).length)
    )
      throw Error("Choose up to three current, non-conflicting style preferences.");
    trusted[r.origin] = selected.map(ref);
    await local.set({ trusted });
    for (const tab of await chrome.tabs.query({ url: [r.origin + "/*"] })) {
      if (!tab.incognito)
        await chrome.tabs
          .sendMessage(tab.id, { type: "grants", automatic: !!selected.length })
          .catch(() => {});
    }
    return;
  }
  if (r.type === "pause") return setPaused(r.paused === true, r.hour === true);
  if (r.type === "clearShares") return session.remove("shares");
  if (r.type === "panelSave") {
    await activeScope(r);
    return ui({ ...r, type: r.ignore ? "ignore" : "save" });
  }
  if (r.type === "insert") {
    const scope = await activeScope(r);
    const data = await library();
    const note = data.snapshots.find((n) => !n.deleted && sameVersion(n, r.ref));
    if (r.ref && !note) throw Error("Memory changed. Review it again.");
    const text = note ? selectedText(note, r.lines) : r.text;
    if (!text?.trim()) throw Error("Choose a memory first.");
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: r.tabId },
      func: insertDraft,
      args: [scope.origin, text, null, r.url],
    });
    if (!result?.result) throw Error("Couldn’t find an editable chat box. Use Copy and paste manually.");
    await rememberShare(scope.origin, text, note ? [note.id] : r.ids || []);
    return;
  }
  if (r.type === "undo") {
    const { undo } = await session.get("undo");
    const data = await library();
    const current = data.snapshots.find((n) => !n.deleted && sameVersion(n, undo?.ref));
    if (!current || !sameVersion(current, r.ref))
      throw Error("This memory changed. Check Memories before editing.");
    const { old, site, scope, binding, link } = undo;
    const item = old ? { name: old.name, text: old.text } : { deleted: true };
    await save(data, current.id, item, {
      site,
      scope,
      binding: old ? binding : undefined,
      fixed: link?.fixed,
      restoring: true,
    });
    if (binding && !old) await local.remove(binding);
    await session.remove("undo");
    enqueue(() => sync());
    return;
  }
  if (["panel", "mute", "forget", "dismiss"].includes(r.type)) {
    const scope = await activeScope(r);
    const data = await library();
    if (r.type === "mute") return mute(scope, r.value === true);
    if (r.type === "forget") {
      await forget(data, scope, r.refs);
      enqueue(() => sync());
      return;
    }
    const state = await tabData(r.tabId, r.origin);
    if (r.type === "dismiss") {
      state.dismissed = state.ids;
      state.ids = [];
      return update(r.tabId, state);
    }
    const {
      modes = {},
      muted = {},
      paused,
      resumeAt,
    } = await local.get(["modes", "muted", "paused", "resumeAt"]);
    const linked = await linkedNotes(data, scope);
    const { undo } = await session.get("undo");
    const undoNote = data.snapshots.find((n) => !n.deleted && sameVersion(n, undo?.ref));
    const candidates = [...state.ids, state.latest, ...linked.map((n) => n.id)].filter(
      (id) => !state.dismissed?.includes(id),
    );
    const notes = [...new Set(candidates)]
      .map((id) => data.snapshots.find((n) => !n.deleted && n.id === id))
      .filter(Boolean);
    return {
      warning: state.warning,
      modes,
      muted: !!muted[scope.key],
      paused,
      resumeAt,
      linked,
      notes,
      touched: data.touched,
      undo: undoNote,
      pending: state.pending,
      match: state.ids.includes(notes[0]?.id),
      reasons: state.reasons || {},
    };
  }
  if (r.type === "setup") {
    if (!Array.isArray(r.origins) || !r.origins.length || !r.origins.every((o) => Object.hasOwn(sites, o)))
      throw Error("Select an assistant.");
    const { modes = {} } = await local.get("modes");
    const mode = r.mode ?? (r.auto === true ? "auto" : "review");
    if (!Object.hasOwn(modeNames, mode)) throw Error("Choose a memory mode.");
    for (const origin of r.origins) {
      if (!modes[origin]) await configure(origin, mode, r.summaries === true);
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
  if (r.pending) delete state.warning;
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
    data.snapshots.some((n) => n.id !== r.id && !n.deleted && equivalent(n.text, item.text))
  ) {
    throw Error("This memory is already saved.");
  }
  const id = r.id || crypto.randomUUID();
  const unchanged = candidate?.name === item.name && candidate?.text === item.text;
  await save(data, id, item, {
    binding: candidate?.binding,
    fixed: !unchanged,
    site: candidate && !candidate.binding ? sites[state.origin] : undefined,
    scope: candidate ? state.scope : undefined,
  });
  if (candidate?.binding && !unchanged) delete state.reply;
  if (r.pending) {
    state.latest = id;
    state.pending = state.pending.filter((n) => n.id !== r.pending);
    await update(r.tabId, state);
  }
  enqueue(() => sync());
  return id;
}

chrome.runtime.onMessage.addListener((r, sender, reply) => {
  if (!sender.origin && sender.url) sender = { ...sender, origin: new URL(sender.url).origin };
  if (sender.id !== chrome.runtime.id) return;
  const trusted = sender.url?.startsWith(chrome.runtime.getURL(""));
  if (!trusted && r.type === "open") {
    if (sender.frameId === 0 && !sender.tab.incognito && Object.hasOwn(sites, sender.origin)) {
      openReview(sender.tab.id).then(
        () => reply(true),
        () => reply(false),
      );
      return true;
    }
    return;
  }
  const job =
    trusted && r.type === "handoff"
      ? handoff(r, (text) =>
          enqueue(() => rememberShare(r.destination, text, r.recap?.map((n) => n.id) || [r.id])),
        )
      : enqueue(() => (trusted ? ui(r) : chat(r, sender)));
  job.then(
    (value) => reply(trusted ? { value } : value),
    (err) => reply(trusted ? { error: err.message, code: err.code } : null),
  );
  return true;
});

chrome.tabs.onRemoved.addListener((id) =>
  enqueue(async () => {
    await session.remove(perTab(id));
    await session.remove(scopeKey(id));
  }),
);
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.url && tab.url)
    enqueue(async () => {
      const { modes = {} } = await local.get("modes");
      if (captures(modes[new URL(tab.url).origin])) await track(tab);
    });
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
    await resumeDue();
    for (const [key, s] of Object.entries(await session.get(null))) {
      if (key.startsWith("tab-") && s.until <= Date.now())
        await update(Number(key.slice(4)), { pending: [], ids: [] });
    }
    await sync();
  }),
);
chrome.alarms.get(alarm).then((current) => {
  if (!current) chrome.alarms.create(alarm, { periodInMinutes: 1 });
});
async function resumeDue() {
  const { paused, resumeAt } = await local.get(["paused", "resumeAt"]);
  if (paused && resumeAt && Date.now() >= resumeAt) await setPaused(false);
}
chrome.runtime.onStartup.addListener(() =>
  enqueue(async () => {
    await resumeDue();
    await sync();
  }),
);

chrome.runtime.onInstalled?.addListener(({ reason }) => {
  chrome.contextMenus.create({
    id: "remember",
    title: "Remember with Jottermem",
    contexts: ["selection"],
    documentUrlPatterns: Object.keys(sites).map((o) => o + "/*"),
  });
  if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("home.html") });
});

// Opening a browser panel requires the original user gesture. The panel's
// read is queued behind this write, including when it was already open.
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (
    info.menuItemId !== "remember" ||
    !info.selectionText?.trim() ||
    !tab?.url ||
    tab.incognito ||
    (info.frameId && info.frameId !== 0) ||
    info.pageUrl !== tab.url
  )
    return;
  const origin = new URL(tab.url).origin;
  if (!Object.hasOwn(sites, origin)) return;
  enqueue(async () => {
    const scope = await track(tab);
    const { paused, muted = {} } = await local.get(["paused", "muted"]);
    if (paused || muted[scope.key]) return;
    const state = await tabData(tab.id, origin);
    const text = info.selectionText.trim();
    state.scope = scope.key;
    if (text.length > 5000 || state.pending.length >= 6) {
      state.warning =
        text.length > 5000
          ? "Select up to 5,000 characters."
          : "Review your suggestions before adding another highlight.";
      return update(tab.id, state);
    }
    delete state.warning;
    const candidate = { name: "Highlights", text, selection: true, id: crypto.randomUUID() };
    state.pending.unshift(candidate);
    await update(tab.id, state);
  });
  openReview(tab.id).catch(() => chrome.action.openPopup());
});

// Snapshot only saved records. Drafts, suggested notes, permissions and keys
// stay outside history. A backup failure must never block a local save.
chrome.storage.onChanged.addListener((changes, area) => {
  if ((area && area !== "local") || !changes.snapshots?.newValue) return;
  enqueue(async () => {
    try {
      if (await checkpoint(changes.snapshots.newValue)) await local.set({ backupAt: Date.now() });
      if ((await local.get("backupError")).backupError) await local.remove("backupError");
    } catch (e) {
      await local.set({ backupError: "Backup failed. " + e.message });
    }
  });
});
