import type { OlderSettled, OlderSettledScope } from "@t3tools/client-runtime/state/threads";
import {
  isOlderSettledThreadShell,
  type EnvironmentId,
  type OrchestrationV2ThreadShell,
  type ProjectId,
} from "@t3tools/contracts";

export const SETTLED_FOLDER_PAGE_COUNT = 25;

interface ProjectRef {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}

/** Older settled threads this client does not hold yet, per `environmentId:projectId`. */
export function unloadedSettledByProject(
  environments: ReadonlyMap<EnvironmentId, { readonly older: OlderSettled | null }>,
  /** Every row the client holds, in any section: the server counts snoozed ones too. */
  threads: ReadonlyArray<
    ProjectRef & {
      readonly source: Pick<
        OrchestrationV2ThreadShell,
        "lineage" | "delegatedFrom" | "settledOverride" | "settledAt"
      >;
    }
  >,
): ReadonlyMap<string, number> {
  const unloaded = new Map<string, number>();
  for (const [environmentId, { older }] of environments) {
    for (const [projectId, count] of older?.counts ?? []) {
      unloaded.set(`${environmentId}:${projectId}`, count);
    }
  }
  for (const thread of threads) {
    const key = `${thread.environmentId}:${thread.projectId}`;
    const count = unloaded.get(key);
    const older = environments.get(thread.environmentId)?.older;
    if (count && older && isOlderSettledThreadShell(thread.source, older.beforeMs)) {
      unloaded.set(key, count - 1);
    }
  }
  return unloaded;
}

/** Page scopes for a folder, without projects that have nothing older to read. */
export function settledFolderScopes(
  environments: ReadonlyMap<EnvironmentId, { readonly older: OlderSettled | null }>,
  refs: ReadonlyArray<ProjectRef>,
): ReadonlyArray<OlderSettledScope> {
  const byEnvironment = new Map<EnvironmentId, ProjectId[]>();
  for (const { environmentId, projectId } of refs) {
    // Counts include loaded threads, so a folder keeps its scope once everything is loaded.
    if (!environments.get(environmentId)?.older?.counts.get(projectId)) continue;
    const projectIds = byEnvironment.get(environmentId);
    if (projectIds) projectIds.push(projectId);
    else byEnvironment.set(environmentId, [projectId]);
  }
  return [...byEnvironment].map(([environmentId, projectIds]) => ({ environmentId, projectIds }));
}
