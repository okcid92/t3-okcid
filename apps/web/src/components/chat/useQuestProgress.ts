import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { UsageDay } from "@t3tools/contracts/usage";
import { formatCount, formatTokens, formatUsageDay } from "@t3tools/shared/usageFormat";
import { useGT, useLocale } from "gt-react";
import { use, useEffect } from "react";

import { useLocalStorage, writeLocalStorageValue } from "../../hooks/useLocalStorage";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { HiddenThreadContext } from "./backgroundThread";
import {
  daysFromUsage,
  mergeProgressDays,
  ProgressDays,
  type Quest,
  shiftDay,
} from "./threadDetailsProgress.logic";

const PROGRESS_STORAGE_KEY = "t3code:progress-days:v1";
const NO_DAYS: ProgressDays = {};
const HISTORY_DAYS = 90;
const REFRESH_MS = 5 * 60_000;
const REFRESH_TODAY_MS = 2 * 60_000;

/** The remembered days of agent work, kept fresh from an environment's usage. */
export function useQuestProgress(environmentId: EnvironmentId | null) {
  const hiddenThread = use(HiddenThreadContext);
  const now = Date.parse(useNowMinute());
  const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = formatUsageDay(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }),
    now,
  );
  const [saved] = useLocalStorage(PROGRESS_STORAGE_KEY, NO_DAYS, ProgressDays);
  const usageSince = (sinceDay: string) =>
    hiddenThread || environmentId === null
      ? null
      : serverEnvironment.usageSummary({
          environmentId,
          input: { sinceDay: UsageDay.make(sinceDay), untilDay: UsageDay.make(today), timeZone },
        });
  const { data, refresh } = useEnvironmentQuery(usageSince(shiftDay(today, -HISTORY_DAYS)));
  // Buckets cannot tell sessions that mix models apart; a one-day report counts them exactly.
  const { data: todayData, refresh: refreshToday } = useEnvironmentQuery(usageSince(today));
  const days = mergeProgressDays(
    mergeProgressDays(saved, data === null ? NO_DAYS : daysFromUsage(data.buckets)),
    todayData === null
      ? NO_DAYS
      : daysFromUsage(
          todayData.buckets,
          todayData.sources.reduce((sum, source) => sum + source.distinctSessions, 0),
        ),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Agents purge old transcripts, so what the server just reported is kept in local storage.
  useEffect(() => {
    writeLocalStorageValue(PROGRESS_STORAGE_KEY, days, NO_DAYS, ProgressDays);
  }, [days]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Usage is read on demand, so timers keep the quests moving.
  useEffect(() => {
    if (hiddenThread) return;
    const whenVisible = (run: () => void) => () => {
      if (document.visibilityState === "visible") run();
    };
    const timer = setInterval(whenVisible(refresh), REFRESH_MS);
    // Also while the window is hidden: that is when a finished quest needs a notification.
    const todayTimer = setInterval(refreshToday, REFRESH_TODAY_MS);
    return () => {
      clearInterval(timer);
      clearInterval(todayTimer);
    };
  }, [hiddenThread, refresh, refreshToday]);

  return {
    days,
    today,
    loaded: data !== null && todayData !== null,
    needsAccess: (data?.accessRequests?.length ?? 0) > 0,
  };
}

export function useQuestLabel() {
  const gt = useGT();
  const locale = useLocale();
  return ({ metric, target }: Quest) => {
    switch (metric) {
      case "answers":
        return gt`Get ${{ count: formatCount(target, locale) }} agent replies`;
      case "sessions":
        return gt`Work in ${{ count: target }} conversations`;
      case "models":
        return gt`Use ${{ count: target }} different models`;
      case "outputTokens":
        return gt`Have ${{ count: formatTokens(target, locale) }} tokens written`;
      case "activeDays":
        return gt`Be active ${{ count: target }} days this week`;
      case "dailyQuests":
        return gt`Complete ${{ count: target }} daily quests`;
    }
  };
}
