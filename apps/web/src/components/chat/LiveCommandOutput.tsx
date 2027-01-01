import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isOrchestrationV2WorkActive } from "@t3tools/contracts/orchestrationV2";
import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import { use, useEffect, useState } from "react";

import { CommandOutputPanel, useCommandOutputStreaming } from "./CommandOutputPanel";
import { ShellCommandBlock } from "./ShellCommandBlock";
import { TimelineRowCtx, type TimelineWorkEntry } from "./timelineRowContext";
import { WorkLogDetails } from "./WorkLog";

/** Most commands end sooner; opening a terminal for each would make the chat jump. */
const OPEN_DELAY_MS = 1_000;

type ProjectedItem = NonNullable<TimelineWorkEntry["projectedItem"]>;

/** The terminal of a command that is still running, open without a click. Nothing once it ends. */
export function LiveCommandOutput({ entry }: { readonly entry: TimelineWorkEntry }) {
  const { activeThreadEnvironmentId } = use(TimelineRowCtx);
  const projected = entry.projectedItem;
  if (
    !projected ||
    projected.item.type !== "command_execution" ||
    !isOrchestrationV2WorkActive(projected.item.status)
  ) {
    return null;
  }
  return (
    <RunningCommand
      key={projected.sourceItemId}
      environmentId={activeThreadEnvironmentId}
      projected={projected}
      command={projected.item.input}
    />
  );
}

function RunningCommand({
  environmentId,
  projected,
  command,
}: {
  readonly environmentId: EnvironmentId;
  readonly projected: ProjectedItem;
  readonly command: string;
}) {
  const { turnItemSource } = use(TimelineRowCtx);
  const environmentStreams = useCommandOutputStreaming(environmentId);
  const [open, setOpen] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer, so a command that ends within a second never opens a terminal
  useEffect(() => {
    const timer = setTimeout(() => setOpen(true), OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  const streams = turnItemSource ? turnItemSource.commandOutput !== undefined : environmentStreams;
  if (!open || !streams) return null;
  return (
    <WorkLogDetails kind="panel">
      <ShellCommandBlock command={commandDisplayText(command)}>
        <CommandOutputPanel
          environmentId={environmentId}
          threadId={projected.sourceThreadId}
          itemId={projected.sourceItemId}
          source={turnItemSource?.commandOutput}
        />
      </ShellCommandBlock>
    </WorkLogDetails>
  );
}
