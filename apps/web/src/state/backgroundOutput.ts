import type { CommandOutputView } from "@t3tools/client-runtime/state/command-output";
import { appendTerminalOutput, EMPTY_TERMINAL_OUTPUT } from "@t3tools/shared/terminalOutput";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Atom from "effect/reactivity/Atom";

interface BackgroundOutput {
  readonly text: string;
  readonly truncated: boolean;
}

declare global {
  interface Window {
    backgroundOutput?: { read: (taskId: string) => Promise<BackgroundOutput | null> };
  }
}

class BackgroundOutputError extends Schema.TaggedError<BackgroundOutputError>()(
  "BackgroundOutputError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not read the output of the background command.";
  }
}

const POLL_INTERVAL = "500 millis";

/** Null outside the desktop app and for a command that runs elsewhere or not under Claude. */
export const backgroundOutputAtom = Atom.family((taskId: string) =>
  Atom.make(
    Stream.fromEffect(
      Effect.tryPromise({
        try: () => window.backgroundOutput?.read(taskId) ?? Promise.resolve(null),
        catch: (cause) => new BackgroundOutputError({ cause }),
      }),
    ).pipe(
      Stream.repeat(Schedule.spaced(POLL_INTERVAL)),
      Stream.changesWith((a, b) => a?.text === b?.text),
      Stream.map((output): CommandOutputView | null =>
        output === null
          ? null
          : {
              output: appendTerminalOutput(
                { ...EMPTY_TERMINAL_OUTPUT, truncated: output.truncated },
                output.text,
              ),
              running: true,
            },
      ),
    ),
  ).pipe(Atom.setIdleTTL(0), Atom.withLabel("web:background-output")),
);
