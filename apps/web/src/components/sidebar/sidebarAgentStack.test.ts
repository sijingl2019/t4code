import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import { resolveSidebarAgentStack } from "./sidebarAgentStack";

it("shows each agent once, with the current one last", () => {
  const entry = (instanceId: string, driver: string, acpRegistryAgentId?: string) => ({
    instanceId,
    driverKind: ProviderDriverKind.make(driver),
    acpRegistryAgentId,
  });
  const entries = new Map(
    [
      entry("claude", "claudeAgent"),
      entry("claude-work", "claudeAgent"),
      entry("codex", "codex"),
      entry("kimi", "acpRegistry", "kimi"),
      entry("qwen", "acpRegistry", "qwen"),
    ].map((value) => [value.instanceId, value] as const),
  );
  const stack = (...ids: string[]) =>
    resolveSidebarAgentStack(ids, entries).map(({ instanceId }) => instanceId);

  expect(stack("claude", "claude-work")).toEqual(["claude-work"]);
  expect(stack("claude", "codex", "claude-work")).toEqual(["codex", "claude-work"]);
  expect(stack("kimi", "qwen", "removed")).toEqual(["kimi", "qwen"]);
  expect(stack("claude", "codex", "kimi", "qwen")).toEqual(["codex", "kimi", "qwen"]);
});
