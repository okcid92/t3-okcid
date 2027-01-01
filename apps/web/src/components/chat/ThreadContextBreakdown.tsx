import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { msg, T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { claudeContextAtom, type ClaudeContextCategory } from "../../state/claudeContext";
import { Button } from "../ui/button";

const CATEGORIES: Record<string, { readonly label: string; readonly color: string }> = {
  system_prompt: { label: msg("System prompt"), color: "bg-context-system" },
  system_tools: { label: msg("System tools"), color: "bg-context-tools" },
  mcp_tools: { label: msg("MCP tools"), color: "bg-context-mcp" },
  mcp_instructions: { label: msg("MCP instructions"), color: "bg-context-mcp-instructions" },
  memory_files: { label: msg("Memory files"), color: "bg-context-memory" },
  skills: { label: msg("Skills"), color: "bg-context-skills" },
  messages: { label: msg("Messages"), color: "bg-context-messages" },
  mcp_tools_deferred: { label: msg("MCP tools"), color: "bg-context-mcp" },
  system_tools_deferred: { label: msg("System tools"), color: "bg-context-tools" },
};

const MESSAGE_PARTS: Record<string, string> = {
  user: msg("Your messages"),
  assistant: msg("Agent replies"),
  tool_calls: msg("Tool calls"),
  tool_results: msg("Tool results"),
  attachments: msg("Attached context"),
};

const ROW_CLASS = "flex min-h-6 w-full min-w-0 items-center gap-2 rounded-lg px-2.5 text-xs";

function colorOf(id: string) {
  return CATEGORIES[id]?.color ?? "bg-muted-foreground";
}

function Amount({ tokens, max }: { readonly tokens: number; readonly max: number | null }) {
  const locale = useFormattingLocale();
  const percent =
    max === null
      ? null
      : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
          tokens / max,
        );
  return (
    <span className="ms-auto flex shrink-0 gap-2 tabular-nums">
      <span className="text-foreground/80">{formatContextWindowTokens(tokens, locale)}</span>
      {percent !== null ? (
        <span className="min-w-10 text-end text-muted-foreground">{percent}</span>
      ) : null}
    </span>
  );
}

function CategoryRow({
  category,
  max,
}: {
  readonly category: ClaudeContextCategory;
  readonly max: number | null;
}) {
  const m = useMessages();
  const [expanded, setExpanded] = useState(false);
  const known = CATEGORIES[category.id];
  const content = (
    <>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", colorOf(category.id))} />
      <span className="min-w-0 truncate">{known ? m(known.label) : category.name}</span>
      {category.items.length > 0 ? (
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3 shrink-0 transition-transform motion-reduce:transition-none",
            expanded && "rotate-180",
          )}
        />
      ) : null}
      <Amount tokens={category.tokens} max={max} />
    </>
  );
  if (category.items.length === 0)
    return <li className={cn(ROW_CLASS, "text-muted-foreground")}>{content}</li>;
  return (
    <li>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className={cn(
          ROW_CLASS,
          "cursor-pointer text-muted-foreground outline-none hover:bg-black/[0.035] hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-white/[0.08]",
        )}
      >
        {content}
      </button>
      {expanded ? (
        <ul className="ms-4.5 border-s border-border/65 text-2xs text-muted-foreground">
          {category.items.map((item) => {
            const part = category.id === "messages" ? MESSAGE_PARTS[item.name] : undefined;
            return (
              <li key={item.name} className="flex min-h-5 min-w-0 items-center gap-2 px-2.5">
                <span className="min-w-0 truncate">{part ? m(part) : item.name}</span>
                <Amount tokens={item.tokens} max={max} />
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

function PlainRow({
  label,
  tokens,
  max,
  marker,
}: {
  readonly label: string;
  readonly tokens: number;
  readonly max: number | null;
  readonly marker: string;
}) {
  return (
    <li className={cn(ROW_CLASS, "text-muted-foreground")}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", marker)} />
      <span className="min-w-0 truncate">{label}</span>
      <Amount tokens={tokens} max={max} />
    </li>
  );
}

/** The last request's totals, all that providers other than a local Claude session report. */
function ContextTotals({ usage }: { readonly usage: ContextWindowSnapshot }) {
  const gt = useGT();
  const max = usage.maxTokens ?? null;
  const input = usage.inputTokens ?? null;
  const cached = usage.cachedInputTokens ?? 0;
  const output = usage.outputTokens ?? null;
  return (
    <>
      <ul className="flex flex-col">
        {input !== null ? (
          <PlainRow
            label={gt`New input`}
            tokens={Math.max(0, input - cached)}
            max={max}
            marker="bg-context-messages"
          />
        ) : null}
        {cached > 0 ? (
          <PlainRow label={gt`Cached input`} tokens={cached} max={max} marker="bg-context-system" />
        ) : null}
        {output !== null ? (
          <PlainRow label={gt`Output`} tokens={output} max={max} marker="bg-context-tools" />
        ) : null}
        {max !== null ? (
          <PlainRow
            label={gt`Free space`}
            tokens={Math.max(0, max - usage.usedTokens)}
            max={max}
            marker="bg-muted-foreground/25"
          />
        ) : null}
      </ul>
      <p className="px-2.5 pt-1 text-2xs text-muted-foreground">
        <T>The full breakdown is available for Claude threads of this computer, in the app.</T>
      </p>
    </>
  );
}

function ContextCategories({
  categories,
  usage,
}: {
  readonly categories: readonly ClaudeContextCategory[];
  readonly usage: ContextWindowSnapshot;
}) {
  const gt = useGT();
  const used = categories
    .filter((category) => !category.deferred)
    .sort((left, right) => right.tokens - left.tokens);
  const deferred = categories.filter((category) => category.deferred);
  const total = used.reduce((sum, category) => sum + category.tokens, 0);
  const max = usage.maxTokens ?? null;
  const threshold = usage.autoCompactThreshold ?? null;
  const untilCompaction =
    threshold !== null && threshold > 0 && (max === null || threshold < max)
      ? Math.max(0, threshold - total)
      : null;
  const scale = Math.max(total, max ?? 0);
  return (
    <>
      <div
        aria-hidden
        className="mx-2.5 mt-1 mb-1.5 flex h-2 gap-px overflow-hidden rounded-full bg-muted-foreground/15"
      >
        {used.map((category) => (
          <span
            key={category.id}
            className={cn("h-full shrink-0", colorOf(category.id))}
            style={{ width: `${(category.tokens / scale) * 100}%` }}
          />
        ))}
      </div>
      <ul className="flex flex-col">
        {used.map((category) => (
          <CategoryRow key={category.id} category={category} max={max} />
        ))}
        {max !== null ? (
          <PlainRow
            label={gt`Free space`}
            tokens={Math.max(0, max - total)}
            max={max}
            marker="bg-muted-foreground/25"
          />
        ) : null}
        {untilCompaction !== null ? (
          <PlainRow
            label={gt`Until compaction`}
            tokens={untilCompaction}
            max={max}
            marker="bg-muted-foreground/50"
          />
        ) : null}
      </ul>
      {deferred.length > 0 ? (
        <>
          <p className="px-2.5 pt-2 pb-0.5 text-2xs text-muted-foreground">
            <T>Loaded on demand, not counted</T>
          </p>
          <ul className="flex flex-col">
            {deferred.map((category) => (
              <CategoryRow key={category.id} category={category} max={null} />
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

function ClaudeContextBreakdown({
  sessionId,
  usage,
}: {
  readonly sessionId: string;
  readonly usage: ContextWindowSnapshot;
}) {
  const atom = claudeContextAtom(sessionId);
  const result = useAtomValue(atom);
  const refresh = useAtomRefresh(atom);
  const categories = AsyncResult.getOrElse(result, () => null);
  if (categories === null) {
    if (result.waiting || AsyncResult.isInitial(result))
      return (
        <p role="status" className="px-2.5 py-1 text-2xs text-muted-foreground">
          <T>Measuring the context…</T>
        </p>
      );
    return <ContextTotals usage={usage} />;
  }
  return (
    <>
      <ContextCategories categories={categories} usage={usage} />
      <div className="flex items-center justify-between gap-2 ps-2.5 pt-1 text-2xs text-muted-foreground">
        <T>Estimated by Claude Code</T>
        <Button size="xs" variant="ghost" disabled={result.waiting} onClick={refresh}>
          <T>Refresh</T>
        </Button>
      </div>
    </>
  );
}

/** What fills the context window and how much room each part takes. */
export function ThreadContextBreakdown({
  id,
  claudeSessionId,
  usage,
}: {
  readonly id: string;
  readonly claudeSessionId: string | null;
  readonly usage: ContextWindowSnapshot;
}) {
  return (
    <div id={id} className="pt-1" data-thread-details-context>
      {claudeSessionId !== null && window.claudeContext ? (
        <ClaudeContextBreakdown sessionId={claudeSessionId} usage={usage} />
      ) : (
        <ContextTotals usage={usage} />
      )}
    </div>
  );
}
