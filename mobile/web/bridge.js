// Only the packaged page has a native bridge. No external pages or network resources.
const pending = new Map();
let requestID = 0;
window.receive = (id, result, error) => {
  const request = pending.get(id);
  pending.delete(id);
  if (error) request?.reject(Error(error));
  else request?.resolve(result);
};
const ios = window.webkit?.messageHandlers?.jotter;
const native = ios || window.Jotter;

async function call(action, value = {}) {
  if (ios) return ios.postMessage({ action, value });
  if (window.Jotter) {
    return new Promise((resolve, reject) => {
      const id = ++requestID;
      pending.set(id, { resolve, reject });
      window.Jotter.send(JSON.stringify({ id, action, value }));
    });
  }
  // Standalone browser preview. No pairing, share target or persistent storage.
  if (action === "copy") return navigator.clipboard.writeText(value.text);
  if (action === "pick") throw Error("Pairing requires the installed app.");
}

// Adapt the system folder picker to the desktop extension's snapshot protocol.
function deviceFolder(folder) {
  return {
    queryPermission: async () => "granted",
    async *entries() {
      for (const name of await call("list", { folder })) {
        if (!/^jottermem-[0-9a-f-]{36}\.jms$/.test(name)) continue;
        let file;
        yield [
          name,
          {
            kind: "file",
            async getFile() {
              if (!file) {
                const data = await call("read", { folder, name });
                file = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
              }
              return file;
            },
          },
        ];
      }
    },
    async getFileHandle(name) {
      let data;
      return {
        createWritable: async () => ({
          async write(blob) {
            data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = () => reject(Error("Cannot prepare the sync file."));
              reader.onload = () => resolve(reader.result.split(",")[1]);
              reader.readAsDataURL(blob);
            });
          },
          close: () => call("write", { folder, name, data }),
          abort: async () => {},
        }),
      };
    },
  };
}
