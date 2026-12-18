import type { ThreadListStatus as SidebarThreadStatus } from "@t3tools/client-runtime/state/thread-status";

/** The agent states Orca draws. */
export type SidebarGlyphState =
  | "working"
  | "monitoring"
  | "attention"
  | "failed"
  | "interrupted"
  | "done"
  | "idle";

export function resolveThreadGlyphState(
  status: SidebarThreadStatus,
  latestRunStatus: string | undefined,
): SidebarGlyphState {
  switch (status) {
    case "preparing":
    case "working":
      return "working";
    case "waiting":
      return "monitoring";
    case "approval":
    case "input":
    case "action":
    case "request":
      return "attention";
    case "failed":
    case "limited":
      return "failed";
    case "connecting":
    case "reconnecting":
    case "offline":
      return "idle";
    case "ready":
      if (latestRunStatus === "completed") return "done";
      return latestRunStatus === "interrupted" || latestRunStatus === "cancelled"
        ? "interrupted"
        : "idle";
  }
}
