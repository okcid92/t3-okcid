import { executeAtomQuery, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { AgentSessionProjectCandidate } from "@t3tools/contracts/agentSessions";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import {
  readLocalStorageValue,
  subscribeLocalStorageKey,
  useLocalStorage,
  writeLocalStorageValue,
} from "./hooks/useLocalStorage";
import { getClientSettings } from "./hooks/useSettings";
import { newProjectId } from "./lib/utils";
import { resolveOnboardingProjectId } from "./onboarding/projectImport.logic";
import { appAtomRegistry } from "./rpc/atomRegistry";
import { agentSessionImport, agentSessionScan } from "./state/agentSessions";
import { readProjects } from "./state/entities";
import { primaryEnvironmentIdAtom } from "./state/primaryEnvironment";
import { projectEnvironment } from "./state/projects";
import { readEnvironmentScope } from "./state/session";

const ENABLED_KEY = "t3.agentSessionSync.enabled";
const ADDED_FOLDERS_KEY = "t3.agentSessionSync.addedFolders";
const AddedFolders = Schema.Array(Schema.String);
const SYNC_INTERVAL_MS = 2 * 60_000;
const MIN_GAP_MS = 30_000;

export const useAgentSessionSyncStatus = create<{
  readonly running: boolean;
  readonly lastSyncedAt: number | null;
  readonly failed: boolean;
}>(() => ({ running: false, lastSyncedAt: null, failed: false }));

export function useAgentSessionSyncEnabled() {
  return useLocalStorage(ENABLED_KEY, true, Schema.Boolean);
}

const versionOf = (candidate: AgentSessionProjectCandidate) =>
  `${candidate.threadCount}:${candidate.lastActiveAt}`;

/** Folders with Claude sessions that changed since they were last imported. */
function sessionFoldersToSync(
  candidates: ReadonlyArray<AgentSessionProjectCandidate>,
  imported: ReadonlyMap<string, string>,
) {
  return candidates.filter(
    (candidate) =>
      candidate.sources.includes("claudeAgent") &&
      candidate.threadCount > 0 &&
      imported.get(candidate.path) !== versionOf(candidate),
  );
}

const importedVersions = new Map<string, string>();
let importedEnvironmentId: EnvironmentId | null = null;
let lastStartedAt = 0;

async function importChangedSessions(environmentId: EnvironmentId): Promise<boolean> {
  if (importedEnvironmentId !== environmentId) {
    importedEnvironmentId = environmentId;
    importedVersions.clear();
  }
  const scan = await executeAtomQuery(
    appAtomRegistry,
    agentSessionScan({ environmentId, input: {} }),
    { refresh: true, reportFailure: false },
  );
  if (scan._tag !== "Success") return false;
  let succeeded = true;
  for (const candidate of sessionFoldersToSync(scan.value.candidates, importedVersions)) {
    let projectId = resolveOnboardingProjectId(readProjects(), environmentId, candidate);
    if (projectId === null) {
      // Added once only, so a project the user removes stays removed.
      const added = readLocalStorageValue(ADDED_FOLDERS_KEY, [], AddedFolders);
      if (added.includes(candidate.path)) continue;
      projectId = newProjectId();
      const created = await runAtomCommand(
        appAtomRegistry,
        projectEnvironment.create,
        {
          environmentId,
          input: {
            projectId,
            title: candidate.title,
            workspaceRoot: candidate.path,
            createWorkspaceRootIfMissing: false,
            defaultModelSelection: null,
          },
        },
        { reportFailure: false },
      );
      if (created._tag !== "Success") {
        succeeded = false;
        continue;
      }
      writeLocalStorageValue(ADDED_FOLDERS_KEY, [...added, candidate.path], [], AddedFolders);
    }
    const result = await runAtomCommand(
      appAtomRegistry,
      agentSessionImport,
      { environmentId, input: { projectId, expectedWorkspaceRoot: candidate.path } },
      { reportFailure: false },
    );
    if (result._tag === "Success") importedVersions.set(candidate.path, versionOf(candidate));
    else succeeded = false;
  }
  return succeeded;
}

export async function syncAgentSessions(): Promise<void> {
  const environmentId = appAtomRegistry.get(primaryEnvironmentIdAtom);
  if (environmentId === null || useAgentSessionSyncStatus.getState().running) return;
  if (!readEnvironmentScope(environmentId, AuthOrchestrationOperateScope)) return;
  lastStartedAt = Date.now();
  useAgentSessionSyncStatus.setState({ running: true });
  const succeeded = await importChangedSessions(environmentId).catch(() => false);
  useAgentSessionSyncStatus.setState({
    running: false,
    failed: !succeeded,
    ...(succeeded ? { lastSyncedAt: Date.now() } : {}),
  });
}

/** Keeps Claude sessions started outside T3 Code listed here while the app is on screen. */
export function startAgentSessionSync(): void {
  const syncIfDue = () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastStartedAt < MIN_GAP_MS) return;
    if (!readLocalStorageValue(ENABLED_KEY, true, Schema.Boolean)) return;
    // The welcome page asks before it reads session history, so nothing is read ahead of it.
    if (!getClientSettings().onboardingCompletedAt) return;
    void syncAgentSessions();
  };
  window.setInterval(syncIfDue, SYNC_INTERVAL_MS);
  window.addEventListener("focus", syncIfDue);
  subscribeLocalStorageKey(ENABLED_KEY, syncIfDue);
  appAtomRegistry.subscribe(primaryEnvironmentIdAtom, syncIfDue);
  window.setTimeout(syncIfDue, 5_000);
}
