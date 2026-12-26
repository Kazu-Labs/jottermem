const evt = () => ({
  listeners: [],
  addListener(fn) {
    this.listeners.push(fn);
  },
  emit(...args) {
    this.listeners.forEach((f) => f(...args));
  },
});
const changed = evt();
function area(key) {
  const read = () => JSON.parse(localStorage.getItem(key) || "{}");
  return {
    setAccessLevel() {},
    async get(k) {
      let a = read();
      if (!k) return a;
      if (typeof k === "string") k = [k];
      if (!Array.isArray(k)) return { ...k, ...a };
      return Object.fromEntries(k.map((n) => [n, a[n]]));
    },
    async set(k) {
      localStorage.setItem(key, JSON.stringify({ ...read(), ...k }));
      changed.emit(Object.fromEntries(Object.entries(k).map(([key, newValue]) => [key, { newValue }])));
    },
    async remove(k) {
      const a = read();
      delete a[k];
      localStorage.setItem(key, JSON.stringify(a));
      changed.emit({ [k]: {} });
    },
  };
}
const listener = evt(),
  site = "https://chatgpt.com";
const send = (data, url, origin) =>
  new Promise((res) => listener.emit(data, { url, id: "test", frameId: 0, tab: { id: 2 }, origin }, res));
window.chat = (data, origin = site) => send(data, window.editorURL?.startsWith(origin) ? window.editorURL : origin + "/chat", origin);
window.showDirectoryPicker = () => navigator.storage.getDirectory();
window.chrome = {
  storage: { local: area("disk"), session: area("session"), onChanged: changed },
  runtime: {
    id: "test",
    onMessage: listener,
    onStartup: evt(),
    getURL: (p) => location.origin + "/" + p,
    sendMessage: (data) => send(data, location.href, location.origin),
    openOptionsPage: () => {},
  },
  contextMenus:{onClicked:evt(),create:()=>{}},
  sidePanel:{open:async()=>{window.panelOpened=true}},
  alarms: { clear:async()=>true, create:async(name,options)=>{window.alarm={name,...options}}, get: async () => true, onAlarm: evt() },
  tabs: {
    query: async (args) => (args.active ? [{ id: 2, url: window.editorURL || site }] : []),
    get: async (id)=>({id,url:window.editorURL || site,active:true}),
    sendMessage:async()=>{},
    onActivated:evt(),
    onRemoved: evt(),
    onUpdated: evt(),
  },
  permissions: {
    request: async () => true,
    contains: async () => true,
    remove: async () => true,
    onRemoved: evt(),
  },
  scripting: {
    executeScript: async ({ func, args }) => [{ result: await func(...args) }],
    getRegisteredContentScripts: async () => [],
    registerContentScripts: async () => {},
  },
  action: { setBadgeText: async () => {} },
};
await import("./worker.mjs");
