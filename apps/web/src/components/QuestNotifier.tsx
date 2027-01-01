import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { FlameIcon } from "lucide-react";
import { useEffect } from "react";

import { useStableCallback } from "../hooks/useStableCallback";
import { getLocalStorageItem, setLocalStorageItem } from "../hooks/useLocalStorage";
import { usePrimaryEnvironmentId } from "../state/environments";
import {
  dailyQuests,
  type Quest,
  questAnnouncements,
  weeklyQuests,
} from "./chat/threadDetailsProgress.logic";
import { useQuestLabel, useQuestProgress } from "./chat/useQuestProgress";
import { toastManager } from "./ui/toast";

const ANNOUNCED_STORAGE_KEY = "t3code:quests-announced:v1";
const Announced = Schema.Array(Schema.String);
const TOAST_MS = 7000;

/** Celebrates each quest once, wherever the user is in the app. */
export function QuestNotifier() {
  const gt = useGT();
  const label = useQuestLabel();
  const { days, today, loaded } = useQuestProgress(usePrimaryEnvironmentId());

  const announce = useStableCallback((quests: readonly Quest[]) => {
    const xp = quests.reduce((sum, quest) => sum + quest.xp, 0);
    const reward = gt`+${{ xp }} XP`;
    toastManager.add({
      type: "success",
      title:
        quests.length === 1
          ? gt`Quest completed · ${{ reward }}`
          : gt`${{ count: quests.length }} quests completed · ${{ reward }}`,
      description: quests.map(label).join(" · "),
      data: {
        leadingIcon: <FlameIcon aria-hidden className="size-4 fill-flame/25 text-flame" />,
        hideCopyButton: true,
        dismissAfterVisibleMs: TOAST_MS,
      },
    });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- quests complete through usage the server reports, so no handler sees it happen
  useEffect(() => {
    if (!loaded) return;
    try {
      const known = getLocalStorageItem(ANNOUNCED_STORAGE_KEY, Announced);
      const { fresh, announced } = questAnnouncements(known, [
        ...dailyQuests(days, today),
        ...weeklyQuests(days, today),
      ]);
      if (known !== null && fresh.length === 0) return;
      setLocalStorageItem(ANNOUNCED_STORAGE_KEY, announced, Announced);
      if (fresh.length > 0) announce(fresh);
    } catch (error) {
      console.error("Could not remember the announced quests.", error);
    }
  }, [announce, days, loaded, today]);

  return null;
}
