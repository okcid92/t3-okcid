if (location.protocol === "t3code:" && location.hostname === "app" && process.isMainFrame) {
  const { contextBridge, ipcRenderer } = require("electron");
  contextBridge.exposeInMainWorld("claudeContext", {
    read: (sessionId) => ipcRenderer.invoke("local-claude-context", sessionId),
  });
}
