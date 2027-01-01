const { ipcMain } = require("electron");
const { open, readdir } = require("node:fs/promises");
const NodeOS = require("node:os");
const NodePath = require("node:path");

const TAIL_BYTES = 64 * 1024;
const root = NodePath.join(
  process.env.CLAUDE_CODE_TMPDIR?.trim() || NodeOS.tmpdir(),
  `claude-${process.getuid?.()}`,
);
const paths = new Map();

const list = (folder) => readdir(folder).catch(() => []);

// Claude Code keeps each background command's output in <root>/<project>/<session>/tasks/<task>.output.
async function openOutput(taskId) {
  const known = paths.get(taskId);
  if (known) return open(known, "r").catch(() => null);
  for (const project of await list(root)) {
    for (const session of await list(NodePath.join(root, project))) {
      const path = NodePath.join(root, project, session, "tasks", `${taskId}.output`);
      const file = await open(path, "r").catch(() => null);
      if (!file) continue;
      paths.set(taskId, path);
      return file;
    }
  }
  return null;
}

// The end of what a background Claude command printed, which the server never forwards.
ipcMain.handle("local-background-output", async (event, taskId) => {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame || !frame.url.startsWith("t3code://app/"))
    return null;
  if (typeof taskId !== "string" || !/^[a-z\d]{6,40}$/i.test(taskId)) return null;
  const file = await openOutput(taskId);
  if (!file) return null;
  try {
    const { size } = await file.stat();
    const start = Math.max(0, size - TAIL_BYTES);
    const { buffer, bytesRead } = await file.read(
      Buffer.alloc(Math.min(size, TAIL_BYTES)),
      0,
      Math.min(size, TAIL_BYTES),
      start,
    );
    const text = buffer.toString("utf8", 0, bytesRead);
    // Drop the line the cut landed in.
    return { text: start > 0 ? text.slice(text.indexOf("\n") + 1) : text, truncated: start > 0 };
  } finally {
    await file.close();
  }
});
