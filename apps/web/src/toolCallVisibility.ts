import { ToolCallVisibility } from "@t3tools/contracts/settings";
import * as Schema from "effect/Schema";
import { msg, type Msg } from "gt-react";

export const TOOL_CALL_VISIBILITY_LABELS: Record<ToolCallVisibility, string | Msg> = {
  showAll: msg("Show all"),
  hideSuccessful: msg("Hide successful"),
  hideAll: msg("Hide all"),
  zen: msg({ context: "tool call visibility" })`Zen`,
};

export const isToolCallVisibility = Schema.is(ToolCallVisibility);
