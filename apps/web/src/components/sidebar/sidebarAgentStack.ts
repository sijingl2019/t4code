import type { SidebarProviderEntry } from "./SidebarThreadRow";

const AGENT_STACK_LIMIT = 3;

/** The agents a thread ran on, oldest first, each once however many accounts of it were used. */
export function resolveSidebarAgentStack<
  Entry extends Pick<SidebarProviderEntry, "driverKind" | "acpRegistryAgentId">,
>(instanceIds: ReadonlyArray<string>, entries: ReadonlyMap<string, Entry>): ReadonlyArray<Entry> {
  const byAgent = new Map<string, Entry>();
  for (const instanceId of instanceIds) {
    const entry = entries.get(instanceId);
    if (entry === undefined) continue;
    const agent = `${entry.driverKind}:${entry.acpRegistryAgentId ?? ""}`;
    // Deleted first, so an agent the thread came back to sits at its latest use.
    byAgent.delete(agent);
    byAgent.set(agent, entry);
  }
  return [...byAgent.values()].slice(-AGENT_STACK_LIMIT);
}
