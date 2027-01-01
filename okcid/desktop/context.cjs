const { ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const NodeFS = require("node:fs");
const NodeOS = require("node:os");
const NodePath = require("node:path");

const home = NodeOS.homedir();
const claudeHome = process.env.CLAUDE_CONFIG_DIR ?? NodePath.join(home, ".claude");

function findTranscript(sessionId) {
  const projects = NodePath.join(claudeHome, "projects");
  for (const folder of NodeFS.readdirSync(projects)) {
    const path = NodePath.join(projects, folder, `${sessionId}.jsonl`);
    if (NodeFS.existsSync(path)) return path;
  }
  return null;
}

function readCwd(path) {
  const head = Buffer.alloc(1 << 20);
  const file = NodeFS.openSync(path, "r");
  try {
    const size = NodeFS.readSync(file, head, 0, head.length, 0);
    const match = /"cwd":("(?:[^"\\]|\\.)*")/.exec(head.toString("utf8", 0, size));
    return match ? JSON.parse(match[1]) : null;
  } finally {
    NodeFS.closeSync(file);
  }
}

// Asks a throwaway, unsaved fork for its usage. Claude Code answers locally, so no tokens are spent.
function askClaude(sessionId, cwd) {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  // An app started from the desktop menu does not get the shell's PATH.
  env.PATH = [NodePath.join(home, ".local/bin"), env.PATH, "/usr/local/bin"]
    .filter(Boolean)
    .join(NodePath.delimiter);
  return new Promise((resolve, reject) => {
    const child = spawn(
      "claude",
      [
        "-p",
        "--verbose",
        "--input-format=stream-json",
        "--output-format=stream-json",
        "--no-session-persistence",
        '--settings={"disableAllHooks":true}',
        "--fork-session",
        `--resume=${sessionId}`,
      ],
      { cwd, env, stdio: ["pipe", "pipe", "ignore"] },
    );
    const timer = setTimeout(() => child.kill(), 45_000);
    let pending = "";
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", () => {
      clearTimeout(timer);
      reject(new Error("Claude Code closed before it reported the context."));
    });
    child.stdin.on("error", () => {});
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      const lines = (pending + chunk).split("\n");
      pending = lines.pop();
      for (const line of lines) {
        if (!line.includes('"control_response"')) continue;
        const message = JSON.parse(line);
        if (message.type !== "control_response") continue;
        if (message.response.subtype === "success") resolve(message.response.response);
        child.kill();
      }
    });
    child.stdin.write(
      `${JSON.stringify({
        type: "control_request",
        request_id: "context",
        request: { subtype: "get_context_usage" },
      })}\n`,
    );
  });
}

const serverLabel = (name) => name.replace(/^claude[._]ai[ _]/, "").replaceAll("_", " ");

function sumBy(entries, name) {
  const totals = new Map();
  for (const entry of entries)
    totals.set(name(entry), (totals.get(name(entry)) ?? 0) + entry.tokens);
  return [...totals].map(([label, tokens]) => ({ name: label, tokens }));
}

function summarize(usage) {
  const tools = usage.mcpTools ?? [];
  const messages = usage.messageBreakdown;
  const items = {
    mcp_tools: sumBy(
      tools.filter((tool) => tool.isLoaded !== false),
      (tool) => serverLabel(tool.serverName),
    ),
    mcp_tools_deferred: sumBy(
      tools.filter((tool) => tool.isLoaded === false),
      (tool) => serverLabel(tool.serverName),
    ),
    mcp_instructions: sumBy(usage.mcpInstructions ?? [], (entry) => serverLabel(entry.serverName)),
    memory_files: sumBy(usage.memoryFiles ?? [], (file) => file.path.replace(home, "~")),
    skills: sumBy(usage.skills?.skillFrontmatter ?? [], (skill) => skill.name),
    messages: messages
      ? [
          { name: "user", tokens: messages.userMessageTokens },
          { name: "assistant", tokens: messages.assistantMessageTokens },
          { name: "tool_calls", tokens: messages.toolCallTokens },
          { name: "tool_results", tokens: messages.toolResultTokens },
          { name: "attachments", tokens: messages.attachmentTokens },
        ]
      : [],
  };
  return usage.categories
    .filter(({ kind, tokens }) => (kind === "used" || kind === "deferred") && tokens > 0)
    .map(({ id, name, tokens, kind }) => {
      const parts = (items[id] ?? [])
        .filter((item) => item.tokens > 0)
        .sort((left, right) => right.tokens - left.tokens);
      // Claude Code counts images in messages as raw text here, which can exceed the whole category.
      const consistent = parts.reduce((sum, item) => sum + item.tokens, 0) <= tokens * 1.25;
      return { id, name, tokens, deferred: kind === "deferred", items: consistent ? parts : [] };
    });
}

const running = new Map();

// What fills a Claude session's context, which the server reports only as a total.
ipcMain.handle("local-claude-context", (event, sessionId) => {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame || !frame.url.startsWith("t3code://app/"))
    return null;
  if (
    typeof sessionId !== "string" ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(sessionId)
  )
    return null;
  let reading = running.get(sessionId);
  if (!reading) {
    reading = (async () => {
      const transcript = findTranscript(sessionId);
      const cwd = transcript && readCwd(transcript);
      if (!cwd || !NodeFS.existsSync(cwd)) return null;
      return summarize(await askClaude(sessionId, cwd));
    })().finally(() => running.delete(sessionId));
    running.set(sessionId, reading);
  }
  return reading;
});
