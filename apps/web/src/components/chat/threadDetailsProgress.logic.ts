import type { UsageBucket } from "@t3tools/contracts/usage";
import * as Schema from "effect/Schema";

/** What one local day of agent work adds up to. */
export const ProgressDay = Schema.Struct({
  answers: Schema.Number,
  sessions: Schema.Number,
  models: Schema.Number,
  outputTokens: Schema.Number,
});
export type ProgressDay = typeof ProgressDay.Type;

export const ProgressDays = Schema.Record(Schema.String, ProgressDay);
export type ProgressDays = typeof ProgressDays.Type;

export type QuestMetric = keyof ProgressDay | "activeDays" | "dailyQuests";

export interface Quest {
  /** Names the quest and its day or week, so each one is announced once. */
  readonly id: string;
  readonly metric: QuestMetric;
  readonly target: number;
  readonly current: number;
  readonly done: boolean;
  readonly xp: number;
}

const DAY_MS = 86_400_000;
const ACTIVE_DAY_XP = 10;
const NO_ACTIVITY: ProgressDay = { answers: 0, sessions: 0, models: 0, outputTokens: 0 };

type QuestGoal<Metric> = readonly [metric: Metric, target: number, xp: number];

const DAILY_GOALS: ReadonlyArray<QuestGoal<keyof ProgressDay>> = [
  ["answers", 10, 10],
  ["answers", 50, 20],
  ["answers", 150, 30],
  ["answers", 300, 40],
  ["outputTokens", 25_000, 10],
  ["outputTokens", 100_000, 20],
  ["outputTokens", 250_000, 30],
  ["outputTokens", 500_000, 40],
  ["sessions", 2, 20],
  ["sessions", 3, 30],
  ["sessions", 5, 40],
  ["models", 2, 20],
];

const WEEKLY_GOALS: ReadonlyArray<
  QuestGoal<"activeDays" | "dailyQuests" | "answers" | "outputTokens">
> = [
  ["activeDays", 3, 50],
  ["activeDays", 5, 100],
  ["activeDays", 7, 150],
  ["answers", 300, 50],
  ["answers", 1000, 100],
  ["answers", 2500, 150],
  ["outputTokens", 500_000, 50],
  ["outputTokens", 2_000_000, 100],
  ["outputTokens", 5_000_000, 150],
  ["dailyQuests", 15, 50],
  ["dailyQuests", 35, 100],
  ["dailyQuests", 60, 150],
];

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
export const shiftDay = (day: string, by: number) =>
  new Date((dayNumber(day) + by) * DAY_MS).toISOString().slice(0, 10);

export const isActiveDay = (days: ProgressDays, day: string) => (days[day]?.answers ?? 0) > 0;

/** `sessions` is the exact count when the buckets cover a single day. */
export function daysFromUsage(
  buckets: ReadonlyArray<UsageBucket>,
  sessions?: number,
): ProgressDays {
  const byDay = new Map<
    string,
    { answers: number; outputTokens: number; models: Set<string>; sessions: Map<string, number> }
  >();
  for (const bucket of buckets) {
    const day = byDay.get(bucket.day) ?? {
      answers: 0,
      outputTokens: 0,
      models: new Set<string>(),
      sessions: new Map<string, number>(),
    };
    byDay.set(bucket.day, day);
    day.answers += bucket.records;
    day.outputTokens += bucket.totals.outputTokens;
    day.models.add(bucket.model);
    // A session that switches models is in several buckets, so a sum would count it twice.
    const source = `${bucket.provider}:${bucket.sourcePath ?? ""}`;
    day.sessions.set(source, Math.max(day.sessions.get(source) ?? 0, bucket.sessions));
  }
  return Object.fromEntries(
    [...byDay].map(([day, value]) => [
      day,
      {
        answers: value.answers,
        sessions: sessions ?? [...value.sessions.values()].reduce((sum, count) => sum + count, 0),
        models: value.models.size,
        outputTokens: value.outputTokens,
      },
    ]),
  );
}

/** Agents delete old transcripts, so a remembered day never shrinks. Returns `saved` when nothing changed. */
export function mergeProgressDays(saved: ProgressDays, fresh: ProgressDays): ProgressDays {
  let merged: Record<string, ProgressDay> | null = null;
  for (const [day, next] of Object.entries(fresh)) {
    const known = saved[day] ?? NO_ACTIVITY;
    const best = {
      answers: Math.max(known.answers, next.answers),
      sessions: Math.max(known.sessions, next.sessions),
      models: Math.max(known.models, next.models),
      outputTokens: Math.max(known.outputTokens, next.outputTokens),
    };
    if (
      best.answers !== known.answers ||
      best.sessions !== known.sessions ||
      best.models !== known.models ||
      best.outputTokens !== known.outputTokens
    ) {
      merged ??= { ...saved };
      merged[day] = best;
    }
  }
  return merged ?? saved;
}

/** Consecutive active days. A day that has not started yet does not break the streak. */
export function streakOf(days: ProgressDays, today: string) {
  let current = 0;
  let day = isActiveDay(days, today) ? today : shiftDay(today, -1);
  while (isActiveDay(days, day)) {
    current += 1;
    day = shiftDay(day, -1);
  }
  let best = 0;
  let run = 0;
  let previous: number | null = null;
  for (const active of Object.keys(days)
    .filter((key) => isActiveDay(days, key))
    .sort()) {
    const number = dayNumber(active);
    run = previous !== null && number === previous + 1 ? run + 1 : 1;
    previous = number;
    best = Math.max(best, run);
  }
  return { current, best, activeToday: isActiveDay(days, today) };
}

export function weekOf(today: string): readonly string[] {
  // 1970-01-01 was a Thursday; weeks start on Monday.
  const monday = shiftDay(today, -((((dayNumber(today) + 3) % 7) + 7) % 7));
  return Array.from({ length: 7 }, (_, index) => shiftDay(monday, index));
}

const questsFrom = <Metric extends QuestMetric>(
  period: string,
  goals: ReadonlyArray<QuestGoal<Metric>>,
  progress: Readonly<Record<Metric, number>>,
): readonly Quest[] =>
  goals.map(([metric, target, xp]) => ({
    id: `${period}:${metric}:${target}`,
    metric,
    target,
    xp,
    current: Math.min(progress[metric], target),
    done: progress[metric] >= target,
  }));

export const dailyQuests = (days: ProgressDays, day: string) =>
  questsFrom(day, DAILY_GOALS, days[day] ?? NO_ACTIVITY);

export function weeklyQuests(days: ProgressDays, today: string): readonly Quest[] {
  const week = weekOf(today);
  const progress = { activeDays: 0, dailyQuests: 0, answers: 0, outputTokens: 0 };
  for (const day of week) {
    if (!isActiveDay(days, day)) continue;
    progress.activeDays += 1;
    progress.dailyQuests += dailyQuests(days, day).filter((quest) => quest.done).length;
    progress.answers += days[day]!.answers;
    progress.outputTokens += days[day]!.outputTokens;
  }
  return questsFrom(`week-${week[0]}`, WEEKLY_GOALS, progress);
}

/** Open quests first, the closest to done on top. */
export const sortQuests = (quests: readonly Quest[]) =>
  quests.toSorted(
    (a, b) => Number(a.done) - Number(b.done) || b.current / b.target - a.current / a.target,
  );

/** `known` is null the first time: then only today's quests are news. */
export function questAnnouncements(
  known: readonly string[] | null,
  days: ProgressDays,
  today: string,
) {
  const daily = dailyQuests(days, today);
  const weekly = weeklyQuests(days, today);
  const sets = [
    { id: `${today}:all`, period: "day" as const, quests: daily },
    { id: `week-${weekOf(today)[0]}:all`, period: "week" as const, quests: weekly },
  ].filter((set) => set.quests.every((quest) => quest.done));
  const isFresh = ({ id }: { readonly id: string }) =>
    known === null ? id.startsWith(today) : !known.includes(id);
  const done = [...daily, ...weekly].filter((quest) => quest.done);
  return {
    fresh: done.filter(isFresh),
    /** Periods whose last quest was just finished. */
    completed: sets.filter(isFresh).map((set) => set.period),
    announced: [...done, ...sets].map(({ id }) => id),
  };
}

/** XP is replayed from the remembered days, so it needs no state of its own. */
export function levelOf(days: ProgressDays) {
  const active = Object.keys(days).filter((day) => isActiveDay(days, day));
  let xp = 0;
  for (const day of active) {
    xp += ACTIVE_DAY_XP;
    for (const quest of dailyQuests(days, day)) if (quest.done) xp += quest.xp;
  }
  for (const monday of new Set(active.map((day) => weekOf(day)[0]!))) {
    for (const quest of weeklyQuests(days, monday)) if (quest.done) xp += quest.xp;
  }
  let level = 1;
  let floor = 0;
  while (xp >= floor + level * 100) {
    floor += level * 100;
    level += 1;
  }
  return { level, xp: xp - floor, needed: level * 100 };
}

export interface ContributionDay {
  readonly day: string;
  readonly level: number;
  readonly count: number;
}

export const CONTRIBUTION_WEEKS = 16;

/** The last weeks as columns that start on Sunday, like GitHub's own graph. */
export function contributionGrid(days: readonly ContributionDay[]) {
  const weekday = (day: number) => (((day + 4) % 7) + 7) % 7;
  const last = Math.max(...days.map(({ day }) => dayNumber(day)));
  const first = last - weekday(last) - (CONTRIBUTION_WEEKS - 1) * 7;
  return days.flatMap((entry) => {
    const offset = dayNumber(entry.day) - first;
    return offset < 0 ? [] : [{ ...entry, column: Math.floor(offset / 7), row: offset % 7 }];
  });
}
