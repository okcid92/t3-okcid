import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";

export interface ClaudeContextItem {
  readonly name: string;
  readonly tokens: number;
}

export interface ClaudeContextCategory extends ClaudeContextItem {
  readonly id: string;
  /** Loaded only when the agent needs it, so it takes no room yet. */
  readonly deferred: boolean;
  readonly items: readonly ClaudeContextItem[];
}

declare global {
  interface Window {
    claudeContext?: {
      read: (sessionId: string) => Promise<readonly ClaudeContextCategory[] | null>;
    };
  }
}

class ClaudeContextError extends Schema.TaggedError<ClaudeContextError>()("ClaudeContextError", {
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return "Could not read what fills the context.";
  }
}

/** Null outside the desktop app and for a session saved on another machine. */
export const claudeContextAtom = Atom.family((sessionId: string) =>
  Atom.make(
    Effect.tryPromise({
      try: () => window.claudeContext?.read(sessionId) ?? Promise.resolve(null),
      catch: (cause) => new ClaudeContextError({ cause }),
    }),
  ).pipe(Atom.setIdleTTL(0), Atom.withLabel("web:claude-context")),
);
