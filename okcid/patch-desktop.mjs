// Apply the desktop patches (from Melvynx/t3code-custom) to an unpacked official dist-electron folder.
// Every patch checks its anchor first, so an upstream change fails the build instead of shipping silently.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const dir = process.argv[2];
if (!dir) throw new Error("usage: patch-desktop.mjs <dist-electron dir>");
const here = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));

function patch(file, edit) {
  const path = NodePath.join(dir, file);
  const before = NodeFS.readFileSync(path, "utf8");
  const after = edit(before);
  if (after === before) throw new Error(`${file}: patch changed nothing`);
  NodeFS.writeFileSync(path, after);
  console.log(`patched ${file}`);
}

function replaceOnce(text, from, to, file) {
  const count = text.split(from).length - 1;
  if (count !== 1)
    throw new Error(`${file}: expected 1 match for ${JSON.stringify(from)}, found ${count}`);
  return text.replace(from, to);
}

// Own userdata folder and no auto-update, set before anything else loads.
patch("boot.cjs", (text) =>
  [
    "process.env.T3CODE_HOME = require('node:path').join(require('node:os').homedir(), '.t3-personal');",
    "process.env.T3CODE_DISABLE_AUTO_UPDATE = 'true';",
    'require("./relations.cjs");',
    text,
  ].join("\n"),
);

// Sub-chat tree read by the sidebar.
NodeFS.copyFileSync(
  NodePath.join(here, "desktop/relations.cjs"),
  NodePath.join(dir, "relations.cjs"),
);
patch(
  "preload.cjs",
  (text) => NodeFS.readFileSync(NodePath.join(here, "desktop/preload-subchat.cjs"), "utf8") + text,
);

patch("main.cjs", (text) => {
  let next = replaceOnce(text, 'current: "t3code-v2"', 'current: "t3code-personal"', "main.cjs");
  next = replaceOnce(
    next,
    "yield* electronApp.setName(`${environment.branding.baseName} ${environment.branding.stageLabel}`);",
    'yield* electronApp.setName("T3 Code");',
    "main.cjs",
  );
  // About panel and dialogs.
  next = replaceOnce(
    next,
    "displayName: `${APP_BASE_NAME} (${stageLabel})`",
    "displayName: APP_BASE_NAME",
    "main.cjs",
  );
  return next;
});
