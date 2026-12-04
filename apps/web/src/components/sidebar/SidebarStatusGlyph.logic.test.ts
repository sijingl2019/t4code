import { describe, expect, it } from "vite-plus/test";

import { resolveThreadGlyphState } from "./SidebarStatusGlyph.logic";

describe("resolveThreadGlyphState", () => {
  it("shows live and needs-you states whatever the last run did", () => {
    expect(resolveThreadGlyphState("preparing", undefined)).toBe("working");
    expect(resolveThreadGlyphState("working", "completed")).toBe("working");
    expect(resolveThreadGlyphState("waiting", "completed")).toBe("monitoring");
    for (const status of ["approval", "input", "request"] as const) {
      expect(resolveThreadGlyphState(status, "completed")).toBe("attention");
    }
    expect(resolveThreadGlyphState("failed", "failed")).toBe("failed");
    expect(resolveThreadGlyphState("limited", "failed")).toBe("failed");
  });

  it("keeps the done check on a finished thread after it is read", () => {
    expect(resolveThreadGlyphState("ready", "completed")).toBe("done");
  });

  it("stays quiet for stopped, never run, seen-failure and disconnected threads", () => {
    expect(resolveThreadGlyphState("ready", "interrupted")).toBe("interrupted");
    expect(resolveThreadGlyphState("ready", "cancelled")).toBe("interrupted");
    expect(resolveThreadGlyphState("ready", undefined)).toBe("idle");
    expect(resolveThreadGlyphState("ready", "failed")).toBe("idle");
    expect(resolveThreadGlyphState("offline", "completed")).toBe("idle");
  });
});
