const { contextBridge, ipcRenderer } = require("electron");
const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);
contextBridge.exposeInMainWorld("ag", {
  games: call("games:list"),
  account: call("acc:state"),
  register: call("acc:register"),
  login: call("acc:login"),
  logout: call("acc:logout"),
  accounts: call("acc:list"),
  exportAccounts: call("acc:export"),
  importAccounts: call("acc:import"),
  library: call("lib:get"),
  addToLibrary: call("lib:add"),
  removeFromLibrary: call("lib:remove"),
  play: call("game:play"),
  open: call("open:external"),
  version: call("app:version"),
  onProgress: (fn) => ipcRenderer.on("game:progress", (_e, data) => fn(data)),
  checkUpdate: call("upd:check"),
  installUpdate: call("upd:install"),
  onUpdate: (fn) => ipcRenderer.on("upd:state", (_e, data) => fn(data)),
  onLibrary: (fn) => ipcRenderer.on("lib:changed", () => fn()),
});
