import { valid, connection, pairingCode, keyFromCode } from "./sync.mjs";

// Restore points never join the shared folder. The backup key is separate from
// the device sync key. Export only the encrypted envelope, never the key.
export async function seal(records, code) {
  const bytes = new TextEncoder().encode(JSON.stringify({ format: "jottermem-backup-1", records }));
  if (bytes.length > 8 * 1024 * 1024) throw Error("This backup exceeds 8 MB.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFromCode(code), bytes);
  return new Blob([iv, body], { type: "application/octet-stream" });
}

export async function unseal(blob, code) {
  if (!blob || blob.size > 8 * 1024 * 1024 + 28) throw Error("Choose a backup up to 8 MB.");
  const data = new Uint8Array(await blob.arrayBuffer());
  try {
    const raw = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(0, 12) },
      await keyFromCode(code),
      data.slice(12),
    );
    const value = JSON.parse(new TextDecoder().decode(raw));
    if (
      value.format !== "jottermem-backup-1" ||
      !Array.isArray(value.records) ||
      value.records.some((n) => !valid(n) || n.deleted)
    )
      throw Error();
    return value.records;
  } catch {
    throw Error("Couldn’t open the backup. Check your recovery code and file.");
  }
}
export const recovery = () => connection(undefined, "recovery");
export async function checkpoint(records, mode = "auto") {
  if (mode === "clear") return connection(null, "recovery");
  const config = (await recovery()) || { enabled: false, history: [] };
  if (mode === "off") return connection({ ...config, enabled: false }, "recovery");
  if (mode === "auto" && !config.enabled) return;
  if (mode === "on") config.enabled = true;
  config.code ||= pairingCode();
  const live = records
    .filter((n) => !n.deleted)
    .map(({ id, version, writer, text, name }) => ({ id, version, writer, text, name }));
  const stamp = live
    .map((r) => [r.id, r.version, r.writer].join("/"))
    .sort()
    .join("|");
  if (mode === "auto" && (!live.length || config.history[0]?.stamp === stamp)) return;
  if (live.length && config.history[0]?.stamp !== stamp) {
    const file = await seal(live, config.code);
    config.history.unshift({ file, stamp, at: Date.now(), count: live.length });
    config.history = config.history.slice(0, 12);
  }
  await connection(config, "recovery");
  return true;
}
