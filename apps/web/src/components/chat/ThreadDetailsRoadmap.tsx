import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import {
  ChevronRightIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleIcon,
  MapIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { type ComposerThreadTarget, useComposerDraftStore } from "../../composerDraftStore";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { projectEnvironment } from "../../state/projects";
import { useEnvironmentQuery } from "../../state/query";
import { textDirection } from "../../textDirection";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import {
  isRoadmapFile,
  parseRoadmap,
  pickRoadmap,
  type RoadmapSection,
  type RoadmapStep,
} from "./roadmap.logic";
import { ThreadDetailsSection } from "./ThreadDetailsSection";

const CHOICES_STORAGE_KEY = "t3code:roadmap-files:v1";
const Choices = Schema.Record(Schema.String, Schema.String);
const NO_CHOICES: typeof Choices.Type = {};
const WORKING_REFRESH_MS = 2_000;
const IDLE_REFRESH_MS = 15_000;
const SEARCH_LIMIT = 100;

function ProgressBar({ done, total }: { readonly done: number; readonly total: number }) {
  return (
    <span aria-hidden className="block h-1 w-full overflow-hidden rounded-full bg-muted">
      <span
        className={cn(
          "block h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
          done === total ? "bg-success" : "bg-primary",
        )}
        style={{ width: `${(done / total) * 100}%` }}
      />
    </span>
  );
}

/** Keeps the step in progress in view; it runs when a step becomes the next one. */
function scrollToStep(row: HTMLLIElement | null) {
  const list = row?.closest("[data-roadmap-list]");
  if (row && list) list.scrollTop = row.offsetTop - list.clientHeight / 3;
}

function StepRow({ step, next }: { readonly step: RoadmapStep; readonly next: boolean }) {
  const gt = useGT();
  const Icon = step.done ? CircleCheckIcon : next ? CircleDotIcon : CircleIcon;
  return (
    <li
      ref={next ? scrollToStep : undefined}
      className="flex min-w-0 items-start gap-2 py-1 ps-7 pe-2.5"
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-px size-3.5 shrink-0",
          step.done ? "text-success" : next ? "text-primary" : "text-muted-foreground/40",
        )}
      />
      <span
        dir={textDirection(step.text)}
        className={cn(
          "min-w-0 flex-1 text-start wrap-anywhere",
          step.done
            ? "line-clamp-1 text-muted-foreground/60 line-through"
            : next
              ? "line-clamp-4 text-foreground/90"
              : "line-clamp-2 text-muted-foreground",
        )}
      >
        <span className="sr-only">
          {step.done ? gt`Completed` : next ? gt`Next step` : gt`To do`}:{" "}
        </span>
        {step.text}
      </span>
    </li>
  );
}

function SectionRow({
  section,
  current,
}: {
  readonly section: RoadmapSection;
  readonly current: boolean;
}) {
  const gt = useGT();
  // Undefined follows the work: the section in progress is the open one.
  const [chosen, setChosen] = useState<boolean>();
  const complete = section.done === section.steps.length;
  const next = current ? section.steps.find((step) => !step.done) : undefined;
  return (
    <Collapsible open={chosen ?? current} onOpenChange={setChosen}>
      <CollapsibleTrigger className="group flex min-h-7 w-full min-w-0 items-center gap-2 rounded-lg px-2.5 text-start text-xs outline-none hover:bg-black/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-white/[0.08]">
        <ChevronRightIcon
          aria-hidden
          className="size-3 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none"
        />
        <span
          dir={textDirection(section.title)}
          className={cn(
            "min-w-0 flex-1 truncate text-start",
            current ? "font-medium text-foreground/90" : "text-muted-foreground",
          )}
        >
          {section.title || gt`Steps`}
        </span>
        <span
          className={cn(
            "shrink-0 text-2xs tabular-nums",
            complete ? "text-success-foreground" : "text-muted-foreground",
          )}
        >
          {section.done}/{section.steps.length}
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <ul className="pb-1 text-xs">
          {section.steps.map((step) => (
            <StepRow key={step.id} step={step} next={step === next} />
          ))}
        </ul>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** The checklist file the agent follows, read again while it works. */
export function ThreadDetailsRoadmap({
  environmentId,
  cwd,
  mentioned,
  working,
  compact,
  composerTarget,
  onComposerFocusRequest,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly mentioned: string | null;
  readonly working: boolean;
  readonly compact: boolean;
  readonly composerTarget: ComposerThreadTarget;
  readonly onComposerFocusRequest: () => void;
}) {
  const gt = useGT();
  const [choices, setChoices] = useLocalStorage(CHOICES_STORAGE_KEY, NO_CHOICES, Choices);
  const search = (query: string) =>
    projectEnvironment.searchEntries({
      environmentId,
      input: { cwd, query, limit: SEARCH_LIMIT, kind: "file" },
    });
  const named = useEnvironmentQuery(search("roadmap"));
  // The thread can follow a checklist under another name.
  const other = useEnvironmentQuery(
    mentioned === null ? null : search(mentioned.split(/[\\/]/).at(-1)!),
  );
  const files = [
    ...new Set(
      [...(named.data?.entries ?? []), ...(other.data?.entries ?? [])]
        .map((entry) => entry.path)
        .filter(isRoadmapFile),
    ),
  ].sort();
  const choiceKey = `${environmentId}:${cwd}`;
  const path = pickRoadmap(files, choices[choiceKey] ?? null, mentioned);
  const { data, refresh } = useEnvironmentQuery(
    path === null
      ? null
      : projectEnvironment.readFile({
          environmentId,
          input: { cwd, relativePath: path, allowMissing: true },
        }),
  );
  const { refresh: refreshFiles } = named;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the agent edits the file on disk and nothing announces it, so a timer reads it again while the card is on screen
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (document.visibilityState !== "visible") return;
        if (path === null) refreshFiles();
        else refresh();
      },
      working && path !== null ? WORKING_REFRESH_MS : IDLE_REFRESH_MS,
    );
    return () => {
      clearInterval(timer);
      // The last edit of a turn can land after its last reading.
      if (working && path !== null) refresh();
    };
  }, [path, refresh, refreshFiles, working]);

  const ask = (request: string) => {
    const drafts = useComposerDraftStore.getState();
    const prompt = drafts.getComposerDraft(composerTarget)?.prompt.trim() ?? "";
    drafts.setPrompt(composerTarget, prompt ? `${prompt}\n\n${request}` : request);
    onComposerFocusRequest();
  };

  if (named.data === null && path === null) return null;
  if (path === null) {
    if (compact) return null;
    return (
      <ThreadDetailsSection headingId="thread-details-roadmap-heading" title={gt`Roadmap`}>
        <div className="flex flex-col items-start gap-2 px-2.5 text-xs text-muted-foreground">
          <T>No roadmap in this project yet.</T>
          <Button
            size="xs"
            variant="outline"
            onClick={() =>
              ask(
                gt`Write the roadmap of this work in ROADMAP.md: one heading per phase, and one "- [ ]" checkbox per step. Then follow it, and tick each box ("- [x]") in the file as soon as its step is done.`,
              )
            }
          >
            <MapIcon aria-hidden />
            <T>Create one with the agent</T>
          </Button>
        </div>
      </ThreadDetailsSection>
    );
  }

  const roadmap = data === null ? null : parseRoadmap(data.contents);
  if (roadmap === null) return null;
  const current = roadmap.sections.find((section) => section.id === roadmap.currentId);
  const nextStep = current?.steps.find((step) => !step.done);
  const count = (
    <span
      className={cn(
        "shrink-0 text-2xs font-medium tabular-nums",
        nextStep ? "text-muted-foreground" : "text-success-foreground",
      )}
    >
      {roadmap.done}/{roadmap.total}
    </span>
  );

  if (compact) {
    if (roadmap.total === 0) return null;
    return (
      <ThreadDetailsSection
        headingId="thread-details-roadmap-heading"
        title={gt`Roadmap`}
        showHeading={false}
        data-thread-details-compact-rows
      >
        <div className="flex h-6 min-w-0 items-center gap-2 px-2.5 text-xs">
          <span className="shrink-0 text-muted-foreground">{gt`Roadmap`}</span>
          <span className="min-w-0 flex-1 truncate text-start text-foreground/80">
            {nextStep?.text ?? gt`All done`}
          </span>
          {count}
        </div>
      </ThreadDetailsSection>
    );
  }

  return (
    <ThreadDetailsSection
      headingId="thread-details-roadmap-heading"
      title={gt`Roadmap`}
      actions={
        <Menu>
          <MenuTrigger
            render={
              <Button size="micro" variant="ghost-muted" aria-label={gt`Choose the roadmap file`} />
            }
          >
            <span className="max-w-32 truncate">{path.split("/").at(-1)}</span>
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuRadioGroup
              value={path}
              onValueChange={(value: string) => setChoices({ ...choices, [choiceKey]: value })}
            >
              {files.map((file) => (
                <MenuRadioItem key={file} value={file} closeOnClick>
                  {file}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>
      }
    >
      <div data-thread-details-roadmap className="flex flex-col gap-1">
        {roadmap.total === 0 ? (
          <p className="px-2.5 text-xs text-muted-foreground">
            <T>This file has no checkboxes to follow.</T>
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2.5 px-2.5 pb-1">
              <ProgressBar done={roadmap.done} total={roadmap.total} />
              {count}
            </div>
            <div data-roadmap-list className="relative max-h-80 overflow-y-auto overscroll-contain">
              {roadmap.sections.map((section) => (
                <SectionRow
                  key={`${path}:${section.id}`}
                  section={section}
                  current={section.id === roadmap.currentId}
                />
              ))}
            </div>
          </>
        )}
        {!working && (nextStep || roadmap.total === 0) ? (
          <div className="px-2.5 pt-1">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                ask(
                  roadmap.total === 0
                    ? gt`Rewrite ${{ path }} as a checklist: one heading per phase, and one "- [ ]" checkbox per step, already ticked when it is done. Then follow it, and tick each box as soon as its step is done.`
                    : gt`Continue the roadmap in ${{ path }}. Tick each box ("- [x]") in the file as soon as its step is done, and add the steps that are missing.`,
                )
              }
            >
              <MapIcon aria-hidden />
              {roadmap.total === 0 ? (
                <T>Turn it into a checklist</T>
              ) : (
                <T>Have the agent follow it</T>
              )}
            </Button>
          </div>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}
