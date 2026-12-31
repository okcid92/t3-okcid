// Linux only: keep this copy apart from the official T3 Code (launcher, icon, t3code:// links).
import * as NodeFS from "node:fs";
const file = `${process.argv[2]}/main.cjs`;
let text = NodeFS.readFileSync(file, "utf8");
const once = (from, to) => {
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`expected 1 match for ${from}, found ${n}`);
  text = text.replace(from, () => to);
};
once('"com.t3tools.T3Code.desktop"', '"dev.okcid.T3Okcid.desktop"');
once("electron.app.setAsDefaultProtocolClient(options.renderer.scheme);", "");
once(
  "const setDefaultHandler = scoped(gen(function* () {",
  "const setDefaultHandler = scoped(gen(function* () {\n\t\t\treturn;",
);
text = text.replaceAll("`MimeType=x-scheme-handler/${input.scheme};`,", "");
// Name shown in the dock.
once("`Name=${escapeDesktopEntryString(input.displayName)}`", '"Name=T3 Okcid"');
NodeFS.writeFileSync(file, text);
console.log("patched main.cjs for Linux");
