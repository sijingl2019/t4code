import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { settledFolderScopes, unloadedSettledByProject } from "./settledFolders";

const env = EnvironmentId.make("env");
const offline = EnvironmentId.make("offline");
const alpha = ProjectId.make("alpha");
const beta = ProjectId.make("beta");
const environments = new Map([
  [env, { older: { before: "", beforeMs: 1000, counts: new Map([[alpha, 3]]) } }],
  [offline, { older: null }],
]);
const settledThread = (projectId: ProjectId, settledMs: number) => ({
  environmentId: env,
  projectId,
  source: {
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: "t" },
    delegatedFrom: null,
    settledOverride: "settled",
    settledAt: DateTime.makeUnsafe(settledMs),
  } as never,
});

describe("settled folders", () => {
  it("counts a project's older threads that are not loaded", () => {
    const unloaded = unloadedSettledByProject(environments, [
      settledThread(alpha, 500),
      settledThread(alpha, 2000), // newer than the cut: never in the server's count
      settledThread(beta, 500),
    ]);
    expect(Object.fromEntries(unloaded)).toEqual({ "env:alpha": 2 });
  });

  it("pages only projects with older threads", () => {
    expect(
      settledFolderScopes(environments, [
        { environmentId: env, projectId: alpha },
        { environmentId: env, projectId: beta },
        { environmentId: offline, projectId: alpha },
      ]),
    ).toEqual([{ environmentId: env, projectIds: [alpha] }]);
  });
});
