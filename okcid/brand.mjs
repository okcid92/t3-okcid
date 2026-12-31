// Name and logo of T3 Okcid, applied to a built interface and to the unpacked desktop app.
// Usage: okcid/brand.mjs <web dist dir> <apps/desktop dir of the unpacked app>
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeZlib from "node:zlib";

const [client, desktop] = process.argv.slice(2);
if (!client || !desktop) throw new Error("usage: brand.mjs <web dist dir> <apps/desktop dir>");
const logo = NodePath.join(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "logo");

// Kept on purpose: "T3 Code home" is a selector of the theme, "Written by T3 Code" marks the t3
// command, and setName() is the key of the saved credentials, which would become unreadable.
const NAME = /(?<!Written by )(?<!setName\(")T3 Code(?! home)/g;
const rename = (path) => {
  const before = NodeFS.readFileSync(path, "utf8");
  const after = before.replace(NAME, "T3 Okcid");
  if (after === before) return false;
  NodeFS.writeFileSync(path, after);
  // The server sends this copy when there is one.
  if (NodeFS.existsSync(`${path}.zst`))
    NodeFS.writeFileSync(`${path}.zst`, NodeZlib.zstdCompressSync(Buffer.from(after)));
  return true;
};

let changed = 0;
for (const name of NodeFS.readdirSync(client, { recursive: true })) {
  if (/\.(js|html|webmanifest)$/.test(name) && rename(NodePath.join(client, name))) changed += 1;
}
if (changed === 0) throw new Error("the name was not found in the interface");
if (!rename(NodePath.join(desktop, "dist-electron/main.cjs")))
  throw new Error("the name was not found in main.cjs");

const resources = NodePath.join(desktop, "prod-resources");
NodeFS.copyFileSync(NodePath.join(logo, "512.png"), NodePath.join(resources, "icon.png"));
for (const name of NodeFS.readdirSync(NodePath.join(resources, "icons"))) {
  const size = name.split("x")[0];
  NodeFS.copyFileSync(NodePath.join(logo, `${size}.png`), NodePath.join(resources, "icons", name));
}
console.log(`renamed ${changed} files of the interface, and the desktop app`);
