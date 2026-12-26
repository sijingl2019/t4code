import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { isOlderSettledThreadShell } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { olderSettledThreads } from "./threads";

/**
 * The threads that order projects by activity. Older settled threads are local only while the
 * Settled shelf, a search or an open thread reads them, so counting them would reorder projects
 * whenever the shelf opens.
 */
export function withoutOlderSettledThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  readCut: (environmentId: EnvironmentId) => { readonly beforeMs: number } | null = () => null,
): ReadonlyArray<EnvironmentThreadShell> {
  const cuts = new Map<EnvironmentId, { readonly beforeMs: number } | null>();
  return threads.filter((thread) => {
    if (!cuts.has(thread.environmentId))
      cuts.set(thread.environmentId, readCut(thread.environmentId));
    const older = cuts.get(thread.environmentId);
    return !older || !isOlderSettledThreadShell(thread.source, older.beforeMs);
  });
}

export const olderSettledCutAtom = olderSettledThreads.olderSettledAtom;
