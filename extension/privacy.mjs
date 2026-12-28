// This metadata stays on the originating browser. Only note records sync.
import { sites } from "./memory.mjs";

const local = chrome.storage.local;
const session = chrome.storage.session;
export const scopeKey = (tabId) => "scope-" + tabId;
const limit = 20;

async function scopeFor(tab, previous) {
  if (!tab?.url || tab.incognito) return;
  const { origin, pathname } = new URL(tab.url);
  const site = sites[origin];
  if (!site) return;
  const path = pathname
    .match(/\/(?:c|chat|app|search|chats|conversations)\/[a-zA-Z0-9_-]+\/?$/)?.[0]
    .replace(/\/$/, "");
  if (!path) {
    const temporary = previous?.temporary && previous.origin === origin;
    return { origin, temporary: true, key: temporary ? previous.key : site + "-new-" + crypto.randomUUID() };
  }
  const bytes = new TextEncoder().encode(origin + path);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const id = Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, "0")).join("");
  return { origin, key: site + "-" + id };
}

// A new chat acquires its URL after its first message. Transfer a pause
// before processing any further turns, even if the URL change arrived late.
export async function track(tab) {
  const key = scopeKey(tab.id);
  const previous = (await session.get(key))[key];
  const current = await scopeFor(tab, previous);
  if (!current) {
    if (previous) await session.remove(key);
    return;
  }
  if (previous?.key === current.key) return previous;
  const promote = previous?.temporary && previous.origin === current.origin && !current.temporary;
  if (promote) {
    const { origins = {}, muted = {} } = await local.get(["origins", "muted"]);
    for (const [id, scope] of Object.entries(origins)) if (scope === previous.key) origins[id] = current.key;
    if (muted[previous.key]) {
      delete muted[previous.key];
      muted[current.key] = true;
    }
    await local.set({ origins, muted });
    const stateKey = "tab-" + tab.id;
    const pending = (await session.get(stateKey))[stateKey];
    if (pending?.scope === previous.key)
      await session.set({ [stateKey]: { ...pending, scope: current.key } });
  } else if (previous) {
    await session.remove("tab-" + tab.id);
    await chrome.action.setBadgeText({ tabId: tab.id, text: "" }).catch(() => {});
  }
  await session.set({ [key]: current });
  return current;
}

export async function activeScope(request) {
  const tab = await chrome.tabs.get(request.tabId);
  if (!tab?.active || tab.incognito || tab.url !== request.url)
    throw Error("The active chat changed. Open the panel again.");
  const scope = await track(tab);
  if (!scope || scope.origin !== request.origin) throw Error("Open a supported chat.");
  return scope;
}

export async function linkedNotes(data, scope) {
  const binding = (await local.get("summary-" + scope.key))["summary-" + scope.key];
  return data.snapshots.filter(
    (n) => !n.deleted && (data.origins[n.id] === scope.key || (!data.origins[n.id] && binding?.id === n.id)),
  );
}

export async function mute(scope, value) {
  const { muted = {} } = await local.get("muted");
  if (value) muted[scope.key] = true;
  else delete muted[scope.key];
  await local.set({ muted });
  for (const [key, entry] of Object.entries(await session.get(null))) {
    if (!key.startsWith("scope-") || entry.key !== scope.key) continue;
    const tabId = Number(key.slice(6));
    await session.remove("tab-" + tabId);
    await chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
    await chrome.tabs.sendMessage(tabId, { type: "muted", value }).catch(() => {});
  }
}

export const ref = ({ id, version, writer }) => ({ id, version, writer });
export function sameVersion(record, other) {
  return (
    record &&
    other &&
    record.id === other.id &&
    record.writer === other.writer &&
    record.version === other.version
  );
}

export async function rememberShare(destination, text, ids) {
  const { shares = [] } = await session.get("shares");
  shares.unshift({ site: sites[destination], text, at: Date.now(), ids });
  await session.set({ shares: shares.slice(0, limit) });
}

export async function purge(ids) {
  const { shares = [], undo } = await session.get(["shares", "undo"]);
  await session.set({ shares: shares.filter((entry) => !entry.ids.some((id) => ids.includes(id))) });
  if (undo && ids.includes(undo.ref.id)) await session.remove("undo");
}

export async function forget(data, scope, refs) {
  const notes = await linkedNotes(data, scope);
  if (!refs || notes.length !== refs.length || notes.some((n) => !refs.some((r) => sameVersion(n, r))))
    throw Error("The chat changed. Review its memories again.");
  await mute(scope, true);
  const ids = notes.map((n) => n.id);
  const snapshots = data.snapshots.map((n) =>
    ids.includes(n.id) ? { id: n.id, writer: data.writer, version: n.version + 1, deleted: true } : n,
  );
  for (const id of ids) {
    delete data.origins[id];
    delete data.capturedBy[id];
    delete data.touched[id];
  }
  await local.set({
    snapshots,
    origins: data.origins,
    capturedBy: data.capturedBy,
    touched: data.touched,
    current: ids.includes(data.current) ? "" : data.current,
  });
  await local.remove("summary-" + scope.key);
  await purge(ids);
}
