import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { FlameIcon } from "lucide-react";
import { useEffect } from "react";

import { useStableCallback } from "../hooks/useStableCallback";
import { getLocalStorageItem, setLocalStorageItem } from "../hooks/useLocalStorage";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useClientSettings } from "../hooks/useSettings";
import { hasDesktopNotifications } from "../threadNotifications";
import { type Quest, questAnnouncements } from "./chat/threadDetailsProgress.logic";
import { useQuestLabel, useQuestProgress } from "./chat/useQuestProgress";
import { toastManager } from "./ui/toast";

const ANNOUNCED_STORAGE_KEY = "t3code:quests-announced:v2";
const Announced = Schema.Array(Schema.String);
const TOAST_MS = 12_000;

/** Celebrates each quest once, wherever the user is in the app. */
export function QuestNotifier() {
  const gt = useGT();
  const label = useQuestLabel();
  const { days, today, loaded } = useQuestProgress(usePrimaryEnvironmentId());

  const mode = useClientSettings((settings) => settings.notificationMode);

  const notify = (title: string, description: string) => {
    // The toast waits for the window to be looked at; the system notification does not.
    toastManager.add({
      type: "success",
      title,
      description,
      data: {
        leadingIcon: <FlameIcon aria-hidden className="size-4 fill-flame/25 text-flame" />,
        hideCopyButton: true,
        dismissAfterVisibleMs: TOAST_MS,
      },
    });
    if (
      !hasDesktopNotifications(mode) ||
      (document.visibilityState === "visible" && document.hasFocus()) ||
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    )
      return;
    try {
      const notification = new Notification(title, { body: description, silent: true });
      notification.addEventListener("click", () => {
        notification.close();
        window.focus();
        void window.desktopBridge?.revealWindow().catch(() => undefined);
      });
    } catch {
      // Some browsers expose Notification but reject desktop presentation.
    }
  };

  const announce = useStableCallback(
    (quests: readonly Quest[], completed: ReadonlyArray<"day" | "week">) => {
      if (quests.length > 0) {
        const xp = quests.reduce((sum, quest) => sum + quest.xp, 0);
        const reward = gt`+${{ xp }} XP`;
        notify(
          quests.length === 1
            ? gt`Quest completed · ${{ reward }}`
            : gt`${{ count: quests.length }} quests completed · ${{ reward }}`,
          quests.map(label).join(" · "),
        );
      }
      for (const period of completed) {
        if (period === "day")
          notify(gt`All of today's quests are done!`, gt`Well played. New quests arrive tomorrow.`);
        else
          notify(
            gt`All of this week's quests are done!`,
            gt`Well played. New quests arrive Monday.`,
          );
      }
    },
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- quests complete through usage the server reports, so no handler sees it happen
  useEffect(() => {
    if (!loaded) return;
    try {
      const known = getLocalStorageItem(ANNOUNCED_STORAGE_KEY, Announced);
      const { fresh, completed, announced } = questAnnouncements(known, days, today);
      if (known !== null && fresh.length === 0 && completed.length === 0) return;
      setLocalStorageItem(ANNOUNCED_STORAGE_KEY, announced, Announced);
      announce(fresh, completed);
    } catch (error) {
      console.error("Could not remember the announced quests.", error);
    }
  }, [announce, days, loaded, today]);

  return null;
}
