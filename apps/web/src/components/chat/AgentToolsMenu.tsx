import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { ToolCallVisibility } from "@t3tools/contracts/settings";
import type { ServerProvider, ServerProviderSkill } from "@t3tools/contracts/server";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import {
  getProviderSkillsForSlashMenu,
  getProviderSlashCommandsForSlashMenu,
  resolveProviderSkillsForCwd,
  resolveProviderSlashCommandsForCwd,
} from "@t3tools/client-runtime/providerSkills";
import {
  atomCommandFailureMessage,
  isAtomCommandInterrupted,
} from "@t3tools/client-runtime/state/runtime";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";
import { T, useGT, useMessages, Var } from "gt-react";
import { useEffect, useState, type ReactNode } from "react";

import {
  syncAgentSessions,
  useAgentSessionSyncEnabled,
  useAgentSessionSyncStatus,
} from "../../agentSessionSync";
import {
  useEnvironmentSettings,
  useClientSettings,
  usePersistEnvironmentProviderInstanceMutation,
  useUpdatePrimarySettings,
} from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { useEnvironmentScope } from "../../state/session";
import { isToolCallVisibility, TOOL_CALL_VISIBILITY_LABELS } from "../../toolCallVisibility";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { PanelIcon } from "../ui/PanelIcon";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { Toggle } from "../ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import { compactionOptions, compactionWindowFor } from "./AgentToolsMenu.logic";

export interface AgentToolsMenuProps {
  readonly environmentId: EnvironmentId;
  readonly cwd: string | null;
  readonly provider: ServerProvider | null;
  readonly working: boolean;
  readonly canMoveToBackground: boolean;
  readonly canCompact: boolean;
  readonly onMoveToBackground: () => void;
  readonly onCompact: () => void;
  readonly onInsert: (text: string) => void;
  readonly onToggleTerminal: () => void;
}

const DEFAULT_COMPACTION = "default";
const NO_CWD = "";

/** The agent's skills, commands, compaction and outside sessions, behind one header button. */
export function AgentToolsMenu(props: AgentToolsMenuProps) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { onToggleTerminal } = props;
  const ownerWindow = useOwnerWindow();
  // Claude Desktop's terminal key. Handled here because the installed server only accepts
  // upstream's default keybindings. The code is the key left of 1, "²" on French keyboards.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the window keydown listener for Ctrl+` while the chat is mounted
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Backquote" || !event.ctrlKey || event.repeat) return;
      if (event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      onToggleTerminal();
    };
    ownerWindow.addEventListener("keydown", onKeyDown, true);
    return () => ownerWindow.removeEventListener("keydown", onKeyDown, true);
  }, [onToggleTerminal, ownerWindow]);
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        render={<span className="flex shrink-0" />}
        label={gt`Skills, commands and context`}
        side="bottom"
      >
        <PopoverTrigger
          render={
            <Toggle
              className="shrink-0 [-webkit-app-region:no-drag]"
              pressed={open}
              aria-label={gt`Skills, commands and context`}
              variant="ghost"
              size="sm"
            >
              <PanelIcon panel="agent" />
            </Toggle>
          }
        />
      </SharedTooltipTrigger>
      <PopoverPopup align="end" width="lg" padding="compact">
        <div className="flex flex-col gap-3 py-1">
          {props.provider?.driver === "claudeAgent" ? (
            <ClaudeSection
              {...props}
              instanceId={props.provider.instanceId}
              onMoveToBackground={run(props.onMoveToBackground)}
              onCompact={run(props.onCompact)}
            />
          ) : null}
          <SkillsAndCommands
            provider={props.provider}
            cwd={props.cwd}
            onInsert={(text) => run(() => props.onInsert(text))()}
          />
          <div className="border-t border-border/60 pt-2">
            <ToolDetailRow />
            <SessionSyncRow />
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function Row(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-3 text-xs">
      <span className="min-w-0 text-muted-foreground">{props.label}</span>
      <div className="flex shrink-0 items-center gap-1.5">{props.children}</div>
    </div>
  );
}

function ClaudeSection(props: AgentToolsMenuProps & { readonly instanceId: ProviderInstanceId }) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const instance = useEnvironmentSettings(
    props.environmentId,
    (settings) => settings.providerInstances[props.instanceId],
  );
  const canManage = useEnvironmentScope(props.environmentId, AuthProvidersManageScope);
  const persistInstance = usePersistEnvironmentProviderInstanceMutation(props.environmentId);
  const [saving, setSaving] = useState(false);
  const config = (instance?.config ?? {}) as Readonly<Record<string, unknown>>;
  const window = typeof config.autoCompactWindow === "string" ? config.autoCompactWindow : "";
  const options = compactionOptions(window);
  const labelFor = (threshold: number) =>
    gt`At ${{ tokens: formatContextWindowTokens(threshold, locale) }}`;

  const changeCompaction = async (value: string | null) => {
    if (value === null || saving) return;
    const { autoCompactWindow: _previous, ...rest } = config;
    setSaving(true);
    const result = await persistInstance({
      operation: "upsert",
      instanceId: props.instanceId,
      instance: {
        ...(instance ?? { driver: props.provider!.driver }),
        config:
          value === DEFAULT_COMPACTION
            ? rest
            : { ...rest, autoCompactWindow: compactionWindowFor(Number(value)) },
      },
    });
    setSaving(false);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add({
        type: "error",
        title: gt`Setting not saved`,
        description: atomCommandFailureMessage(result, m),
      });
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <Row label={gt`Context`}>
        <Select
          value={options.selected === null ? DEFAULT_COMPACTION : String(options.selected)}
          onValueChange={(value) => void changeCompaction(value)}
          disabled={!canManage || saving || props.working}
        >
          <SelectTrigger
            size="xs"
            variant="ghost"
            aria-label={gt`Compact the context automatically`}
          >
            <SelectValue>
              {options.selected === null ? gt`Claude's default` : labelFor(options.selected)}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            <SelectItem value={DEFAULT_COMPACTION}>{gt`Claude's default`}</SelectItem>
            {options.thresholds.map((threshold) => (
              <SelectItem key={threshold} value={String(threshold)}>
                {labelFor(threshold)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <Button size="xs" variant="outline" disabled={!props.canCompact} onClick={props.onCompact}>
          <T>Compact now</T>
        </Button>
      </Row>
      <Row label={gt`Command in progress`}>
        <Button
          size="xs"
          variant="outline"
          disabled={!props.canMoveToBackground}
          onClick={props.onMoveToBackground}
        >
          <T>Move to background</T>
        </Button>
      </Row>
    </div>
  );
}

function SkillsAndCommands(props: {
  readonly provider: ServerProvider | null;
  readonly cwd: string | null;
  readonly onInsert: (text: string) => void;
}) {
  const gt = useGT();
  const [tab, setTab] = useState<"skills" | "commands">("skills");
  const [query, setQuery] = useState("");
  const { provider } = props;
  const cwd = props.cwd ?? NO_CWD;
  const allSkills = provider ? resolveProviderSkillsForCwd(provider, cwd) : [];
  const skills = getProviderSkillsForSlashMenu(allSkills, true).filter((skill) => skill.enabled);
  // Skills have their own tab, so the commands that only repeat them stay out.
  const commands = provider
    ? getProviderSlashCommandsForSlashMenu(
        resolveProviderSlashCommandsForCwd(provider, cwd),
        allSkills,
        provider.driver,
        false,
      )
    : [];
  const skillItem = (skill: ServerProviderSkill) => ({
    key: skill.path,
    title: formatProviderSkillDisplayName(skill),
    description: skill.shortDescription ?? skill.description ?? null,
    text: `${skill.userInvocationOnly ? "/" : "$"}${skill.name} `,
  });
  const needle = query.trim().toLowerCase();
  const items = (
    tab === "skills"
      ? skills.map(skillItem)
      : commands.map((command) => ({
          key: command.name,
          title: `/${command.name}`,
          description: command.description ?? null,
          text: `/${command.name} `,
        }))
  ).filter(
    (item) =>
      item.title.toLowerCase().includes(needle) ||
      item.text.toLowerCase().includes(needle) ||
      (item.description?.toLowerCase().includes(needle) ?? false),
  );

  return (
    <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
      <div className="flex items-center gap-2">
        <ToggleGroup
          value={[tab]}
          onValueChange={(value) => {
            const next = value[0];
            if (next === "skills" || next === "commands") setTab(next);
          }}
          aria-label={gt`Skills or commands`}
        >
          <ToggleGroupItem value="skills">
            <T>
              Skills <Var>{skills.length}</Var>
            </T>
          </ToggleGroupItem>
          <ToggleGroupItem value="commands">
            <T>
              Commands <Var>{commands.length}</Var>
            </T>
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="min-w-0 flex-1">
          <Input
            size="compact"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={gt`Search`}
            aria-label={gt`Search skills and commands`}
          />
        </div>
      </div>
      <div className="h-64">
        <ScrollArea scrollFade>
          {items.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              <T>Nothing found</T>
            </p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    className="flex w-full min-w-0 cursor-pointer flex-col rounded-md px-2 py-1 text-left outline-none hover:bg-accent focus-visible:bg-accent"
                    onClick={() => props.onInsert(item.text)}
                  >
                    <span className="truncate text-xs text-foreground">{item.title}</span>
                    {item.description ? (
                      <span className="line-clamp-2 text-xs text-muted-foreground" dir="auto">
                        {item.description}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}

function SessionSyncRow() {
  const gt = useGT();
  const [enabled, setEnabled] = useAgentSessionSyncEnabled();
  const { running, failed } = useAgentSessionSyncStatus();
  return (
    <Row label={gt`Outside sessions`}>
      <Button size="xs" variant="ghost" disabled={running} onClick={() => void syncAgentSessions()}>
        {running ? gt`Syncing…` : failed ? gt`Retry` : gt`Sync now`}
      </Button>
      <Switch
        size="sm"
        checked={enabled}
        onCheckedChange={setEnabled}
        aria-label={gt`Show my Claude sessions from outside`}
      />
    </Row>
  );
}

function ToolDetailRow() {
  const gt = useGT();
  const m = useMessages();
  const visibility = useClientSettings((settings) => settings.toolCallVisibility);
  const updateSettings = useUpdatePrimarySettings();
  return (
    <Row label={gt`Tool calls in chat`}>
      <Select
        value={visibility}
        onValueChange={(value) => {
          if (isToolCallVisibility(value)) updateSettings({ toolCallVisibility: value });
        }}
      >
        <SelectTrigger size="xs" variant="ghost" aria-label={gt`Tool calls in chat`}>
          <SelectValue>{m(TOOL_CALL_VISIBILITY_LABELS[visibility])}</SelectValue>
        </SelectTrigger>
        <SelectPopup align="end" alignItemWithTrigger={false}>
          {ToolCallVisibility.literals.map((value) => (
            <SelectItem key={value} value={value}>
              {m(TOOL_CALL_VISIBILITY_LABELS[value])}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </Row>
  );
}
