if (location.protocol === "t3code:" && location.hostname === "app" && process.isMainFrame) {
  const { contextBridge, ipcRenderer } = require("electron");
  contextBridge.exposeInMainWorld("githubContributions", {
    read: (login) => ipcRenderer.invoke("local-github-contributions", login),
  });
}
