import { useAtomValue } from "@effect/atom-react";
import { formatCount } from "@t3tools/shared/usageFormat";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { part, plural, useGT, useLocale } from "gt-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { githubContributionsAtom } from "../../state/githubProfile";
import { CONTRIBUTION_WEEKS, contributionGrid } from "./threadDetailsProgress.logic";

const CELL = 10;
const STEP = 12;
const LEVEL_CLASS = [
  "fill-muted-foreground/12",
  "fill-contribution-1",
  "fill-contribution-2",
  "fill-contribution-3",
  "fill-contribution-4",
];

/** The last weeks of a GitHub contribution graph. Only the desktop app can read it. */
export function GitHubContributions({ login }: { readonly login: string }) {
  const gt = useGT();
  const locale = useLocale();
  const [hovered, setHovered] = useState<string | null>(null);
  const days = AsyncResult.getOrElse(useAtomValue(githubContributionsAtom(login)), () => null);
  if (days === null || days.length === 0) return null;
  const cells = contributionGrid(days);
  const total = cells.reduce((sum, cell) => sum + cell.count, 0);
  const summary = gt`${plural(
    { count: total },
    {
      one: part`${{ amount: formatCount(total, locale) }} contribution in ${{ weeks: CONTRIBUTION_WEEKS }} weeks`,
      other: part`${{ amount: formatCount(total, locale) }} contributions in ${{ weeks: CONTRIBUTION_WEEKS }} weeks`,
    },
  )}`;
  const shown = cells.find((cell) => cell.day === hovered);
  const date =
    shown &&
    new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(
      Date.parse(`${shown.day}T00:00:00Z`),
    );
  const caption = shown
    ? gt`${plural(
        { count: shown.count },
        {
          one: part`${{ amount: formatCount(shown.count, locale) }} contribution on ${{ date }}`,
          other: part`${{ amount: formatCount(shown.count, locale) }} contributions on ${{ date }}`,
        },
      )}`
    : summary;
  return (
    <div className="flex flex-col gap-1 px-2.5 py-1">
      <svg
        role="img"
        aria-label={summary}
        viewBox={`0 0 ${CONTRIBUTION_WEEKS * STEP - 2} ${7 * STEP - 2}`}
        className="w-full rounded-lg"
        onPointerMove={(event) => {
          const day = event.target instanceof SVGElement ? event.target.dataset.day : undefined;
          // The gap between two cells keeps the last one.
          if (day !== undefined) setHovered(day);
        }}
        onPointerLeave={() => setHovered(null)}
      >
        {cells.map((cell) => (
          <rect
            key={cell.day}
            data-day={cell.day}
            x={cell.column * STEP}
            y={cell.row * STEP}
            width={CELL}
            height={CELL}
            rx={2}
            className={cn(
              LEVEL_CLASS[cell.level] ?? LEVEL_CLASS[0],
              cell.day === hovered && "stroke-1 stroke-foreground/60",
            )}
          />
        ))}
      </svg>
      <span className="truncate text-2xs text-muted-foreground tabular-nums">{caption}</span>
    </div>
  );
}
