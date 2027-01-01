if (location.protocol === "t3code:" && location.hostname === "app" && process.isMainFrame) {
  const { contextBridge, ipcRenderer } = require("electron");
  contextBridge.exposeInMainWorld("backgroundOutput", {
    read: (taskId) => ipcRenderer.invoke("local-background-output", taskId),
  });
}
