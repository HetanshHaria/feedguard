/* Runs in the shell (local pages) and in the dashboard webview (the website).
   window.fgDesktop tells the web app it runs inside the desktop app.
   window.fgDev (local pages only) gives the developer tools the API, file saving and the menu. */
const { contextBridge, ipcRenderer } = require("electron");
const info = ipcRenderer.sendSync("fg:info");
contextBridge.exposeInMainWorld("fgDesktop", {
  version: info.version, platform: "desktop", os: info.platform, apiBase: "",
  installUpdate: () => ipcRenderer.invoke("fg:installUpdate"),      // the app looks up the version, address and checksum itself
  checkUpdate: () => ipcRenderer.invoke("fg:checkUpdate"),
  setTheme: mode => ipcRenderer.send("fg:theme", mode)
});
if (location.protocol === "file:") contextBridge.exposeInMainWorld("fgDev", {
  info,
  request: opts => ipcRenderer.invoke("fg:request", opts),
  saveFile: (name, data) => ipcRenderer.invoke("fg:saveFile", name, data),
  openExternal: url => ipcRenderer.invoke("fg:openExternal", url),
  setWords: words => ipcRenderer.send("fg:words", words),
  onNav: cb => ipcRenderer.on("fg:nav", (_e, what, arg) => cb(what, arg))
});
