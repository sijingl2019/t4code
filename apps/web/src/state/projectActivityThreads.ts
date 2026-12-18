import { useAtomValue } from "@effect/atom-react";
import { isOlderSettledThreadShell } from "@t3tools/contracts";

import { useQuietThreadShells } from "./entities";
import { olderSettledThreads } from "./threads";

/**
 * The threads that order projects by activity. Older settled threads are local only while the
 * Settled shelf, a search or an open thread reads them, so counting them would reorder projects
 * whenever the shelf opens.
 */
export function useProjectActivityThreads() {
  const threads = useQuietThreadShells();
  const environmentIds = [...new Set(threads.map((thread) => thread.environmentId))].sort();
  const shelf = useAtomValue(
    olderSettledThreads.shelfAtom(
      environmentIds.map((environmentId) => ({
        scope: { environmentId, projectIds: null },
        pages: 0,
      })),
    ),
  );
  return threads.filter((thread) => {
    const older = shelf.get(thread.environmentId)?.older;
    return !older || !isOlderSettledThreadShell(thread.source, older.beforeMs);
  });
}
