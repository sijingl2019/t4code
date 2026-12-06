export type SubagentRowStatus = "running" | "failed" | "ended";

const COLLAPSED_ENDED_COUNT = 3;

/**
 * A provider-native subagent has no run of its own, so `taskStatus` (the parent's record, known
 * while the parent is open) decides first, then the parent's pending work, then the child's run.
 */
export function resolveSubagentRowStatus(input: {
  readonly taskStatus: string | undefined;
  readonly pendingInParent: boolean;
  readonly runActive: boolean;
  readonly runStatus: string | undefined;
}): SubagentRowStatus {
  if (input.runActive || input.pendingInParent) return "running";
  switch (input.taskStatus ?? input.runStatus) {
    case "pending":
    case "running":
    case "waiting":
      return "running";
    case "failed":
      return "failed";
    default:
      return "ended";
  }
}

/**
 * Running first, then newest. Collapsed keeps every running row, the open one and the newest ended.
 * `runningOnly` keeps just the running rows and the open one, with nothing to expand.
 */
export function selectSubagentRows<
  Row extends {
    readonly status: SubagentRowStatus;
    readonly createdAt: string;
    readonly isOpen: boolean;
  },
>(rows: ReadonlyArray<Row>, expanded: boolean, runningOnly: boolean = false) {
  const listed = runningOnly ? rows.filter((row) => row.status === "running" || row.isOpen) : rows;
  const ordered = listed.toSorted(
    (left, right) =>
      Number(right.status === "running") - Number(left.status === "running") ||
      Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );
  let ended = 0;
  const collapsed = ordered.filter(
    (row) => row.status === "running" || ended++ < COLLAPSED_ENDED_COUNT || row.isOpen,
  );
  return {
    visible: expanded ? ordered : collapsed,
    foldedCount: ordered.length - collapsed.length,
  };
}
