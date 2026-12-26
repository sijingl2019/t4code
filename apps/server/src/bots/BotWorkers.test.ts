import { describe, expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts/baseSchemas";

import { withWorker } from "./BotWorkers.ts";

const link = (thread: string, parent: string) => ({
  threadId: ThreadId.make(thread),
  parentThreadId: ThreadId.make(parent),
});

describe("bot workers", () => {
  it("adds a worker once, and moves it when another chat of the bot takes it over", () => {
    const first = withWorker(undefined, link("w1", "home"));
    expect(first).toEqual([link("w1", "home")]);
    expect(withWorker(first ?? [], link("w1", "home"))).toBeNull();
    expect(withWorker(first ?? [], link("w1", "other"))).toEqual([link("w1", "other")]);
  });

  it("keeps the newest forty", () => {
    let workers = withWorker(undefined, link("w0", "home")) ?? [];
    for (let n = 1; n < 45; n++) workers = withWorker(workers, link(`w${n}`, "home")) ?? workers;
    expect(workers).toHaveLength(40);
    expect(workers[0]?.threadId).toBe("w5");
    expect(workers.at(-1)?.threadId).toBe("w44");
  });
});
