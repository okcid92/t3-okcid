import type { TimelineEntry } from "../../session-logic";

export interface RoadmapStep {
  readonly id: string;
  readonly text: string;
  readonly done: boolean;
}

export interface RoadmapSection {
  readonly id: string;
  /** Empty for the steps written before the first heading. */
  readonly title: string;
  readonly steps: readonly RoadmapStep[];
  readonly done: number;
}

export interface Roadmap {
  readonly sections: readonly RoadmapSection[];
  readonly done: number;
  readonly total: number;
  /** The section being worked on, or null once every step is done. */
  readonly currentId: string | null;
}

const STEP = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.+)$/;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
const FENCE = /^\s*(?:```|~~~)/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;

const plainText = (markdown: string) =>
  markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`)/g, "")
    .trim();

/** The checkboxes of a Markdown file, grouped by the heading above them. */
export function parseRoadmap(markdown: string): Roadmap {
  const sections: Array<{ title: string; steps: Array<{ text: string; done: boolean }> }> = [
    { title: "", steps: [] },
  ];
  let fenced = false;
  let open: { text: string; done: boolean } | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      open = null;
      continue;
    }
    if (fenced) continue;
    const heading = HEADING.exec(line);
    if (heading) {
      sections.push({ title: plainText(heading[1]!), steps: [] });
      open = null;
      continue;
    }
    const step = STEP.exec(line);
    if (step) {
      open = { text: step[2]!, done: step[1] !== " " };
      sections.at(-1)!.steps.push(open);
      continue;
    }
    // A wrapped step continues on indented lines.
    if (open && /^\s+\S/.test(line) && !LIST_ITEM.test(line)) open.text += ` ${line.trim()}`;
    else open = null;
  }
  const filled = sections.flatMap(({ title, steps }, index): RoadmapSection[] =>
    steps.length === 0
      ? []
      : [
          {
            id: `${index}`,
            title,
            steps: steps.map((step, position) => ({
              id: `${index}:${position}`,
              text: plainText(step.text),
              done: step.done,
            })),
            done: steps.filter((step) => step.done).length,
          },
        ],
  );
  const unfinished = filled.filter((section) => section.done < section.steps.length);
  // Early sections often keep a leftover step, so the last one started is where the work is.
  const current = unfinished.findLast((section) => section.done > 0) ?? unfinished[0];
  return {
    sections: filled,
    done: filled.reduce((sum, section) => sum + section.done, 0),
    total: filled.reduce((sum, section) => sum + section.steps.length, 0),
    currentId: current?.id ?? null,
  };
}

const ROADMAP_NAME = /(?:road-?_?map|feuille-de-route|checklist|todo|plan)/i;
const ROADMAP_PATH =
  /[^\s'"`()[\]<>=:,;]*(?:road-?_?map|feuille-de-route|checklist|todo|plan)[^\s'"`()[\]<>/\\]*\.mdx?\b/gi;
const MAX_SCANNED_ENTRIES = 300;

const fileName = (path: string) => path.split(/[\\/]/).at(-1)!;

export const isRoadmapFile = (path: string) =>
  /\.mdx?$/i.test(path) && ROADMAP_NAME.test(fileName(path));

function mentionedPath(entry: TimelineEntry): string | null {
  if (entry.kind === "message")
    return entry.message.role === "user"
      ? (entry.message.text.match(ROADMAP_PATH)?.at(-1) ?? null)
      : null;
  if (entry.kind !== "work") return null;
  const item = entry.entry.projectedItem?.item;
  switch (item?.type) {
    case "file_change":
      return isRoadmapFile(item.fileName) ? item.fileName : null;
    case "command_execution":
      return item.input.match(ROADMAP_PATH)?.at(-1) ?? null;
    case "dynamic_tool": {
      const input = item.input;
      const path =
        typeof input === "object" && input !== null ? Reflect.get(input, "file_path") : null;
      return typeof path === "string" && isRoadmapFile(path) ? path : null;
    }
    default:
      return null;
  }
}

/** The roadmap file this thread last wrote, read or was pointed at. */
export function latestRoadmapPath(entries: ReadonlyArray<TimelineEntry>): string | null {
  const end = Math.max(0, entries.length - MAX_SCANNED_ENTRIES);
  for (let index = entries.length - 1; index >= end; index -= 1) {
    const path = mentionedPath(entries[index]!);
    if (path !== null) return path;
  }
  return null;
}

/** The user's choice, then the file the thread works with, then the project's most obvious one. */
export function pickRoadmap(
  files: readonly string[],
  chosen: string | null,
  mentioned: string | null,
): string | null {
  if (chosen !== null && (files.length === 0 || files.includes(chosen))) return chosen;
  if (mentioned !== null) {
    const match = files.find((file) => mentioned === file || mentioned.endsWith(`/${file}`));
    if (match) return match;
    const sameName = files.filter((file) => fileName(file) === fileName(mentioned));
    if (sameName.length === 1) return sameName[0]!;
  }
  return (
    files.toSorted(
      (a, b) =>
        Number(!/^road-?_?map\.mdx?$/i.test(fileName(a))) -
          Number(!/^road-?_?map\.mdx?$/i.test(fileName(b))) ||
        a.split("/").length - b.split("/").length ||
        a.localeCompare(b),
    )[0] ?? null
  );
}
