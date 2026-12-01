/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { useRef, useState } from "react";

import { toastManager } from "~/components/ui/toast";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

/** Pulls marked auto-dev issues for one bound project and reports how many threads started. */
export function usePullProjectIssues(environmentId: EnvironmentId, projectId: ProjectId) {
  const canPull = useAtomValue(serverEnvironment.onesPullIssues.permissionAtom(environmentId));
  const pullIssues = useAtomCommand(serverEnvironment.onesPullIssues, { reportFailure: true });
  const pullingRef = useRef(false);
  const [pulling, setPulling] = useState(false);

  const pull = async () => {
    if (pullingRef.current || !canPull) return;
    pullingRef.current = true;
    setPulling(true);
    try {
      const result = await pullIssues({
        environmentId,
        input: { projectId },
      });
      if (result._tag !== "Success") return;
      toastManager.add({
        type: "success",
        title:
          result.value === 0
            ? "No new issues to start"
            : `Started ${result.value} issue thread${result.value === 1 ? "" : "s"}`,
      });
    } finally {
      pullingRef.current = false;
      setPulling(false);
    }
  };

  return { canPull, pulling, pull };
}
