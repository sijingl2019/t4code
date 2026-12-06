import { describe, expect, it } from "vite-plus/test";

import { resolveSubagentRowStatus, selectSubagentRows } from "./SidebarSubagentRows.logic";

const row = (
  day: number,
  status: "running" | "failed" | "ended" = "ended",
  isOpen: boolean = false,
) => ({ day, status, isOpen, createdAt: `2026-01-0${day}T00:00:00.000Z` });

describe("selectSubagentRows", () => {
  it("keeps running, open and the newest ended subagents while collapsed", () => {
    const rows = [
      row(1, "running"),
      row(2, "ended", true),
      row(3),
      row(4),
      row(5, "failed"),
      row(6),
    ];
    const collapsed = selectSubagentRows(rows, false);
    expect(collapsed.visible.map(({ day }) => day)).toEqual([1, 6, 5, 4, 2]);
    expect(collapsed.foldedCount).toBe(1);
    expect(selectSubagentRows(rows, true).visible.map(({ day }) => day)).toEqual([
      1, 6, 5, 4, 3, 2,
    ]);
  });

  it("lists only running and open subagents when asked to", () => {
    const rows = [row(1, "running"), row(2, "ended", true), row(3), row(4, "failed")];
    const selected = selectSubagentRows(rows, false, true);
    expect(selected.visible.map(({ day }) => day)).toEqual([1, 2]);
    expect(selected.foldedCount).toBe(0);
  });
});

describe("resolveSubagentRowStatus", () => {
  const idle = {
    taskStatus: undefined,
    pendingInParent: false,
    runActive: false,
    runStatus: undefined,
  };
  it("reads a native subagent from its parent and an app-owned one from its run", () => {
    expect(resolveSubagentRowStatus(idle)).toBe("ended");
    expect(resolveSubagentRowStatus({ ...idle, taskStatus: "running" })).toBe("running");
    expect(resolveSubagentRowStatus({ ...idle, pendingInParent: true })).toBe("running");
    expect(resolveSubagentRowStatus({ ...idle, taskStatus: "failed" })).toBe("failed");
    expect(resolveSubagentRowStatus({ ...idle, runStatus: "failed" })).toBe("failed");
    // A follow-up runs again after its recorded task ended.
    expect(resolveSubagentRowStatus({ ...idle, taskStatus: "completed", runActive: true })).toBe(
      "running",
    );
  });
});
