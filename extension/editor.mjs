// Only a user click on an actual editor tab may establish a new connection.
// Never put credentials in URLs, content scripts on chat sites or folder sync.
export const permission = "http://127.0.0.1/*";

export function localOrigin(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && u.port ? u.origin : "";
  } catch {
    return "";
  }
}

// Runs in the isolated world of the local tab. CSRF never leaves the editor origin.
export async function pairEditor(expected) {
  if (location.origin !== expected || !document.querySelector('meta[name="jottermem"]')) return;
  const csrf = document.querySelector('input[name="csrf_token"]')?.value;
  if (!csrf) return;
  const response = await fetch("/extension/link", {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams({ csrf_token: csrf }),
  });
  if (response.ok) return response.json();
}

async function probe(origin) {
  if (localOrigin(origin) !== origin || !origin) throw Error("Invalid editor address.");
  const response = await fetch(origin + "/extension/status", {
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(1800),
  });
  if (!response.ok) throw Error("Open your updated Jottermem editor.");
  return (await response.json()).identity;
}

async function send(editor, path, body) {
  if ((await probe(editor.origin)) !== editor.identity) throw Error("Open your linked library to resume.");
  const response = await fetch(editor.origin + "/extension/" + path, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json", "X-Jottermem-Key": editor.key },
    body,
  });
  if (response.status === 403) throw Error("Access removed. Reconnect from your editor.");
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Error(data.error || "Check your local editor and try again.");
  }
  return response.json();
}

export async function linkEditor(tabId, origin) {
  if (!origin || localOrigin(origin) !== origin) throw Error("Open Jottermem on this computer first.");
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: pairEditor,
    args: [origin],
  });
  if (!/^[a-f0-9]{64}$/.test(result?.identity) || !/^[a-f0-9]{64}$/.test(result?.key)) {
    throw Error("Open the latest editor and try again.");
  }
  await chrome.storage.local.set({ editor: { origin, identity: result.identity, key: result.key } });
}

export async function unlinkEditor() {
  const { editor } = await chrome.storage.local.get("editor");
  if (editor) await send(editor, "unlink", "").catch(() => {});
  await chrome.storage.local.remove(["editor", "editorStatus"]);
  await chrome.permissions.remove({ origins: [permission] });
}

export async function editorSync(candidate) {
  const local = chrome.storage.local;
  const { editor } = await local.get("editor");
  if (!editor) return;
  try {
    if (candidate && candidate !== editor.origin) {
      // The desktop launcher uses a fresh port at startup. Never switch libraries.
      if ((await probe(candidate)) !== editor.identity) return;
      editor.origin = candidate;
      await local.set({ editor });
    }
    const { snapshots } = await local.get("snapshots");
    const body = JSON.stringify(snapshots);
    if (new TextEncoder().encode(body).length > 8 * 1024 * 1024) throw Error("Library exceeds 8 MB.");
    const { records } = await send(editor, "sync", body);
    if (!Array.isArray(records)) throw Error("Unexpected editor response.");
    await local.set({ snapshots: records, editorStatus: { at: Date.now() } });
  } catch (error) {
    const offline = error instanceof TypeError || error.name === "TimeoutError";
    await local.set({
      editorStatus: { error: offline ? "Saved locally. Open the editor to sync." : error.message },
    });
  }
}
