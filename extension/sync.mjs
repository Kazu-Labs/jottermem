// One encrypted snapshot per browser. Devices never race to replace the same file.
// Only the user's file provider transports these files. Keys stay outside the folder.
const prefix = "jottermem-";
const maxBytes = 8 * 1024 * 1024;
const encoder = new TextEncoder();
const uuid = /^[a-f0-9-]{36}$/;

export function pairingCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/=$/, "")
    .replaceAll("/", "_")
    .replaceAll("+", "-");
}

export function keyFromCode(code) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(code)) throw Error("Paste the complete sync code from your first device.");
  const bytes = Uint8Array.from(atob(code.replaceAll("_", "/").replaceAll("-", "+") + "="), (c) =>
    c.charCodeAt(0),
  );
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

// IndexedDB stores the structured-cloneable directory handle, never a filesystem path.
export async function connection(value, slot = "connection") {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("jottermem-sync", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("settings");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("settings", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("settings");
      const req =
        value === undefined ? store.get(slot) : value === null ? store.delete(slot) : store.put(value, slot);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function valid(item) {
  return (
    !!item &&
    uuid.test(item.id) &&
    uuid.test(item.writer) &&
    Number.isSafeInteger(item.version) &&
    item.version > 0 &&
    (item.deleted === true ||
      (!item.deleted &&
        typeof item.name === "string" &&
        typeof item.text === "string" &&
        !!item.text.trim() &&
        !!item.name.trim()))
  );
}

export function merge(...lists) {
  const result = new Map();
  for (const list of lists) {
    for (const note of list) {
      if (!valid(note)) throw Error("A sync record is invalid. Check the folder before retrying.");
      const old = result.get(note.id);
      // A removed ID is never reused, even if a device made several offline edits.
      // For edits prefer the larger logical counter, then the stable device ID.
      const newer =
        !old || old.version < note.version || (old.version === note.version && old.writer < note.writer);
      if (!old || (!!old.deleted !== !!note.deleted ? note.deleted : newer)) {
        result.set(note.id, note);
      }
    }
  }
  return [...result.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

async function read(handle, key) {
  const file = await handle.getFile();
  if (file.size > maxBytes) throw Error("A sync file exceeds 8 MB. Sync paused.");
  if (file.size === 0) throw Error("A sync file is empty. Wait for the download to finish.");
  const data = new Uint8Array(await file.arrayBuffer());
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(0, 12) },
      key,
      data.slice(12),
    );
    const state = JSON.parse(new TextDecoder().decode(plain));
    if (state.format !== 1 || !Array.isArray(state.records)) throw Error();
    return state.records;
  } catch {
    throw Error("Cannot unlock the folder. Check the sync code and wait for all files to download.");
  }
}

export async function exchange({ folder, code }, writer, local, mode = "sync") {
  if ((await folder.queryPermission({ mode: "readwrite" })) !== "granted") {
    throw Error("Allow folder access again in sync settings.");
  }
  const key = await keyFromCode(code);
  const mine = prefix + writer + ".jms";
  const lists = [local];
  let previous;
  for await (const [name, handle] of folder.entries()) {
    if (handle.kind !== "file" || !name.startsWith(prefix) || !name.endsWith(".jms")) continue;
    if (mode === "create") throw Error("This folder already has memories. Join with its sync code.");
    // A first write interrupted before close can leave an empty local placeholder.
    if (name === mine && !(await handle.getFile()).size) continue;
    const records = await read(handle, key);
    if (name === mine) previous = records;
    lists.push(records);
  }
  if (mode === "join" && lists.length === 1)
    throw Error("No sync files yet. Check the folder and wait for your provider.");
  const records = merge(...lists);
  if (JSON.stringify(previous) !== JSON.stringify(records)) {
    const bytes = encoder.encode(JSON.stringify({ format: 1, records }));
    if (bytes.length + 28 > maxBytes) throw Error("Library exceeds 8 MB. Changes are only on this device.");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
    const target = await folder.getFileHandle(mine, { create: true });
    const stream = await target.createWritable();
    try {
      await stream.write(new Blob([iv, encrypted]));
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  }
  return records;
}
