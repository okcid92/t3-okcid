import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { formatCount, formatTokens } from "@t3tools/shared/usageFormat";
import { Link } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { part, plural, T, useGT, useLocale } from "gt-react";
import {
  CalendarDaysIcon,
  ChevronDownIcon,
  CircleCheckIcon,
  CircleIcon,
  FlameIcon,
} from "lucide-react";
import { useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { githubProfileAtom } from "../../state/githubProfile";
import { useEnvironmentQuery } from "../../state/query";
import { sourceControlEnvironment } from "../../state/sourceControl";
import { Collapsible, CollapsiblePanel } from "../ui/collapsible";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle } from "../ui/toggle";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { GitHubContributions } from "./GitHubContributions";
import {
  dailyQuests,
  isActiveDay,
  levelOf,
  type ProgressDays,
  type Quest,
  sortQuests,
  streakOf,
  weeklyQuests,
  weekOf,
} from "./threadDetailsProgress.logic";
import { useQuestLabel, useQuestProgress } from "./useQuestProgress";
import { ThreadDetailsSection } from "./ThreadDetailsSection";

const COLLAPSED_QUESTS = 3;

const ROW_CLASS = "flex min-w-0 items-center gap-2 px-2.5";

function GitHubProfileLink({ login }: { readonly login: string }) {
  const gt = useGT();
  const locale = useLocale();
  const profile = AsyncResult.getOrElse(useAtomValue(githubProfileAtom(login)), () => null);
  return (
    <a
      href={`https://github.com/${encodeURIComponent(login)}`}
      target="_blank"
      rel="noreferrer"
      aria-label={gt`Open the GitHub profile of ${{ login }}`}
      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-1.5 outline-none hover:bg-black/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-white/[0.08]"
    >
      <img
        src={profile?.avatar_url ?? `https://github.com/${encodeURIComponent(login)}.png?size=80`}
        alt=""
        referrerPolicy="no-referrer"
        className="size-8 shrink-0 rounded-full bg-muted outline -outline-offset-1 outline-black/10 dark:outline-white/10"
      />
      <span className="flex min-w-0 flex-col">
        <span dir="auto" className="truncate text-xs font-medium text-foreground/90">
          {profile?.name ?? login}
        </span>
        <span className="truncate text-2xs text-muted-foreground tabular-nums">
          {profile === null
            ? `@${login}`
            : `${gt`${plural(
                { count: profile.public_repos },
                {
                  one: part`${{ amount: formatCount(profile.public_repos, locale) }} repo`,
                  other: part`${{ amount: formatCount(profile.public_repos, locale) }} repos`,
                },
              )}`} · ${gt`${plural(
                { count: profile.followers },
                {
                  one: part`${{ amount: formatCount(profile.followers, locale) }} follower`,
                  other: part`${{ amount: formatCount(profile.followers, locale) }} followers`,
                },
              )}`}`}
        </span>
      </span>
    </a>
  );
}

function StreakBadge({ streak }: { readonly streak: ReturnType<typeof streakOf> }) {
  const gt = useGT();
  const count = gt`${plural(
    { count: streak.current },
    {
      one: part`${{ count: streak.current }} day streak`,
      other: part`${{ count: streak.current }} day streak`,
    },
  )}`;
  const hint = streak.activeToday
    ? gt`Today counts. Come back tomorrow to keep the flame going.`
    : streak.current > 0
      ? gt`Work with an agent today to keep the flame going.`
      : gt`Work with an agent today to light the flame.`;
  const best = gt`Best streak: ${{ count: streak.best }}`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            role="img"
            tabIndex={0}
            aria-label={[count, hint, best].join(". ")}
            className="flex h-8 shrink-0 cursor-default items-center gap-1 rounded-lg px-2 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
      >
        <FlameIcon
          aria-hidden
          className={cn(
            "size-5",
            streak.activeToday ? "fill-flame/25 text-flame" : "text-muted-foreground",
          )}
        />
        <span
          className={cn(
            "text-base font-semibold tabular-nums",
            streak.activeToday ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {streak.current}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="top">
        <div className="flex flex-col gap-0.5">
          <span className="text-foreground">{count}</span>
          <span className="text-muted-foreground">{hint}</span>
          <span className="text-muted-foreground">{best}</span>
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}

function WeekDots({ days, today }: { readonly days: ProgressDays; readonly today: string }) {
  const gt = useGT();
  const locale = useLocale();
  const week = weekOf(today);
  const count = week.filter((day) => isActiveDay(days, day)).length;
  const initial = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  return (
    <div
      role="img"
      aria-label={gt`${{ count }} of 7 days active this week`}
      className="grid grid-cols-7 px-2.5 py-1"
    >
      {week.map((day) => {
        const active = isActiveDay(days, day);
        return (
          <span key={day} className="flex flex-col items-center gap-1">
            <span
              className={cn(
                "text-3xs",
                day === today ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {initial.format(Date.parse(`${day}T00:00:00Z`))}
            </span>
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full",
                active ? "bg-flame/15 text-flame" : "bg-muted-foreground/10 text-transparent",
                day === today && !active && "ring-1 ring-flame/50 ring-inset",
              )}
            >
              <FlameIcon className="size-3" />
            </span>
          </span>
        );
      })}
    </div>
  );
}

function Bar({ share, done = false }: { readonly share: number; readonly done?: boolean }) {
  return (
    <span className="relative h-[3px] w-full rounded-full bg-muted-foreground/30 dark:bg-muted-foreground/20 forced-colors:outline">
      {share > 0 ? (
        <span
          className={cn(
            "absolute inset-y-0 start-0 rounded-full forced-colors:bg-[Highlight]",
            done ? "bg-success" : "bg-flame",
          )}
          style={{ width: `max(${Math.min(share, 1) * 100}%, 6px)` }}
        />
      ) : null}
    </span>
  );
}

function QuestRow({ quest }: { readonly quest: Quest }) {
  const gt = useGT();
  const locale = useLocale();
  const label = useQuestLabel()(quest);
  const Icon = quest.done ? CircleCheckIcon : CircleIcon;
  const format = quest.metric === "outputTokens" ? formatTokens : formatCount;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-2.5 py-1 text-xs">
      <Icon
        aria-hidden
        className={cn("size-3.5", quest.done ? "text-success" : "text-muted-foreground/60")}
      />
      <span className={cn("min-w-0", quest.done ? "text-muted-foreground" : "text-foreground/80")}>
        {label}
      </span>
      <span className="text-2xs text-muted-foreground tabular-nums">
        {quest.done
          ? gt`+${{ xp: quest.xp }} XP`
          : `${format(quest.current, locale)} / ${format(quest.target, locale)}`}
      </span>
      <span className="col-span-2 col-start-2 flex">
        <Bar share={quest.current / quest.target} done={quest.done} />
      </span>
    </li>
  );
}

function QuestList({
  title,
  quests,
}: {
  readonly title: string;
  readonly quests: readonly Quest[];
}) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  const sorted = sortQuests(quests);
  const done = quests.filter((quest) => quest.done).length;
  return (
    <section>
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={gt`${{ title }}: ${{ done }} of ${{ total: quests.length }} completed`}
        onClick={() => setExpanded(!expanded)}
        className={cn(
          ROW_CLASS,
          "h-7 w-full cursor-pointer rounded-lg text-2xs font-medium text-muted-foreground outline-none hover:bg-black/[0.035] hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-white/[0.08]",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-start">{title}</span>
        <span className="tabular-nums">{`${done} / ${quests.length}`}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3.5 transition-transform motion-reduce:transition-none",
            expanded && "rotate-180",
          )}
        />
      </button>
      <ul className="flex flex-col">
        {(expanded ? sorted : sorted.slice(0, COLLAPSED_QUESTS)).map((quest) => (
          <QuestRow key={quest.id} quest={quest} />
        ))}
      </ul>
    </section>
  );
}

/** The GitHub account of the thread's machine, with a daily streak and quests fed by agent usage. */
export function ThreadDetailsProfile({
  environmentId,
  compact,
}: {
  readonly environmentId: EnvironmentId;
  readonly compact: boolean;
}) {
  const gt = useGT();
  const { days, today, needsAccess } = useQuestProgress(environmentId);
  const discovery = useEnvironmentQuery(
    sourceControlEnvironment.discovery({ environmentId, input: {} }),
  );
  const github = discovery.data?.sourceControlProviders.find(({ kind }) => kind === "github");
  const login =
    github && Option.getOrElse(github.auth.host, () => "github.com") === "github.com"
      ? Option.getOrNull(github.auth.account)
      : null;
  const level = levelOf(days);
  const [activityOpen, setActivityOpen] = useLocalStorage(
    "okcid_github_activity_open",
    false,
    Schema.Boolean,
  );
  const canShowActivity = login !== null && !compact && window.githubContributions !== undefined;

  return (
    <ThreadDetailsSection
      headingId="thread-details-profile-heading"
      title={gt`Profile`}
      showHeading={false}
      separated={false}
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex min-w-0 items-center justify-between gap-0.5">
          {login !== null ? (
            <GitHubProfileLink login={login} />
          ) : (
            <span className="px-2.5 text-xs font-medium text-foreground/80">
              <T>Daily streak</T>
            </span>
          )}
          {canShowActivity ? (
            <SharedTooltipTrigger
              label={gt`GitHub activity`}
              side="top"
              render={
                <Toggle
                  pressed={activityOpen}
                  onPressedChange={setActivityOpen}
                  aria-label={gt`GitHub activity`}
                  variant="ghost"
                  size="sm"
                >
                  <CalendarDaysIcon className="size-4" />
                </Toggle>
              }
            />
          ) : null}
          <StreakBadge streak={streakOf(days, today)} />
        </div>
        {needsAccess && !isActiveDay(days, today) ? (
          <Link
            to="/usage"
            className="mx-2.5 rounded-sm text-2xs text-muted-foreground underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <T>Allow usage access to count your days</T>
          </Link>
        ) : null}
        {compact ? null : (
          <div className="flex flex-col gap-1.5" data-thread-details-progress>
            {canShowActivity ? (
              <Collapsible open={activityOpen}>
                <CollapsiblePanel>
                  <GitHubContributions login={login} />
                </CollapsiblePanel>
              </Collapsible>
            ) : null}
            <WeekDots days={days} today={today} />
            <div className={cn(ROW_CLASS, "pt-1 text-2xs text-muted-foreground tabular-nums")}>
              <span className="shrink-0 font-medium text-foreground/80">
                {gt`Level ${{ level: level.level }}`}
              </span>
              <Bar share={level.xp / level.needed} />
              <span className="shrink-0">{gt`${{ xp: level.xp }} / ${{ needed: level.needed }} XP`}</span>
            </div>
            <QuestList title={gt`Quests of the day`} quests={dailyQuests(days, today)} />
            <QuestList title={gt`Quests of the week`} quests={weeklyQuests(days, today)} />
          </div>
        )}
      </div>
    </ThreadDetailsSection>
  );
}
