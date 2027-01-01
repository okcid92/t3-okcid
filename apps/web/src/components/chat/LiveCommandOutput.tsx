import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import { T } from "gt-react";

import { CommandOutputPanel, useCommandOutputStreaming } from "./CommandOutputPanel";
import type { LiveCommand } from "./MessagesTimeline.logic";
import { ShellCommandBlock } from "./ShellCommandBlock";
import type { TurnItemSource } from "./timelineRowContext";
import { WorkLogDetails } from "./WorkLog";

/** Terminals under a working turn, open without a click. */
export function LiveCommandOutput({
  environmentId,
  commands,
  source,
}: {
  readonly environmentId: EnvironmentId;
  readonly commands: ReadonlyArray<LiveCommand>;
  readonly source: TurnItemSource | undefined;
}) {
  const environmentStreams = useCommandOutputStreaming(environmentId);
  const streams = source ? source.commandOutput !== undefined : environmentStreams;
  if (!streams) return null;
  return commands.map(({ itemId, threadId, command }) => (
    <WorkLogDetails key={itemId} kind="panel">
      <ShellCommandBlock command={commandDisplayText(command)}>
        <CommandOutputPanel
          environmentId={environmentId}
          threadId={threadId}
          itemId={itemId}
          source={source?.commandOutput}
          silentLabel={<T>No output yet…</T>}
        />
      </ShellCommandBlock>
    </WorkLogDetails>
  ));
}
