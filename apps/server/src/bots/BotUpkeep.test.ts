import { describe, expect, it } from "@effect/vitest";

import { lookAroundPrompt, lookAroundSlot, tidyUpSlot } from "./BotUpkeep.ts";

// 2026-12-01 is a Tuesday.
const at = (hour: number, weekDay = 2, day = 1) => ({ year: 2026, month: 12, day, hour, weekDay });
const look = {
  on: true,
  every: "every-4h",
  weekdaysOnly: true,
  focus: "",
} as const;

describe("bot upkeep slots", () => {
  it("looks around only in the preset's hours, one slot per hour", () => {
    expect(lookAroundSlot(look, at(8))).toBe("2026-12-01T8");
    expect(lookAroundSlot(look, at(9))).toBeNull();
    expect(lookAroundSlot(look, at(20))).toBe("2026-12-01T20");
    expect(lookAroundSlot({ ...look, every: "mornings" }, at(12))).toBeNull();
  });

  it("skips weekends when weekdays only, and everything when off", () => {
    expect(lookAroundSlot(look, at(8, 6))).toBeNull();
    expect(lookAroundSlot({ ...look, weekdaysOnly: false }, at(8, 6))).toBe("2026-12-01T8");
    expect(lookAroundSlot({ ...look, on: false }, at(8))).toBeNull();
  });

  it("tidies up once a night between 3 and 8 AM, or on Sunday nights weekly", () => {
    const tidy = { on: true, every: "night" } as const;
    expect(tidyUpSlot(tidy, at(2))).toBeNull();
    expect(tidyUpSlot(tidy, at(3))).toBe("2026-12-01");
    expect(tidyUpSlot(tidy, at(7))).toBe("2026-12-01");
    expect(tidyUpSlot(tidy, at(8))).toBeNull();
    expect(tidyUpSlot({ ...tidy, every: "week" }, at(4))).toBeNull();
    expect(tidyUpSlot({ ...tidy, every: "week" }, at(4, 0, 6))).toBe("2026-12-06");
  });
});

describe("look-around prompt", () => {
  it("carries the owner's focus and what they started and dismissed", () => {
    const prompt = lookAroundPrompt({
      focus: "Failing CI on main",
      open: ["Fix flaky test"],
      started: [],
      dismissed: ["Rename the repo"],
      idleItems: [],
    });
    expect(prompt).toContain("Look for: Failing CI on main");
    expect(prompt).toContain('- "Fix flaky test"');
    expect(prompt).toContain('never suggest them again, in any wording:\n- "Rename the repo"');
    expect(prompt).not.toContain("They started these");
    expect(prompt).not.toContain("\n\n\n");
  });
});
