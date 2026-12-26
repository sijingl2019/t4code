import { EnvironmentId, IsoDateTime, ProjectId } from "@t3tools/contracts/baseSchemas";
import { type Bot } from "@t3tools/contracts/bots";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import {
  SidebarBotsShelfHeader,
  SidebarProjectsLabel,
  useProjectsShelfExpanded,
} from "./SidebarBotsShelf";

const environmentId = EnvironmentId.make("env-local");

const state = vi.hoisted(() => ({
  bots: [] as Bot[],
}));

vi.mock(import("@tanstack/react-router"), async (original) => ({
  ...(await original()),
  useNavigate: () => vi.fn(),
}));

vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  usePrimaryEnvironmentId: () => environmentId,
}));

vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useServerConfigs: () =>
    new Map([
      [
        environmentId,
        {
          settings: {
            ...DEFAULT_SERVER_SETTINGS,
            bots: state.bots,
          },
          availableEditors: [],
        },
      ],
    ]) as never,
}));

vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: (() => vi.fn()) as never,
}));

function makeBot(index: number, avatar: string): Bot {
  return {
    id: `bot-${index}`,
    name: `Bot ${index}`,
    folder: `bot-${index}`,
    projectId: ProjectId.make(`proj-bot-${index}`),
    avatar,
    createdAt: IsoDateTime.make("2026-12-01T00:00:00.000Z"),
  };
}

function ProjectsShelfHarness() {
  const [expanded, setExpanded] = useProjectsShelfExpanded();
  return (
    <ul>
      <SidebarProjectsLabel
        expanded={expanded}
        onToggle={() => setExpanded((value) => !value)}
        onAddProject={vi.fn()}
        projects={[]}
      />
    </ul>
  );
}

describe("SidebarProjectsLabel", () => {
  it("defaults to expanded, has no rule line, and places the chevron next to Projects", async () => {
    window.localStorage.removeItem("t4code:sidebar:projects-expanded");

    await using screen = await render(<ProjectsShelfHarness />);

    const button = screen.getByRole("button", { name: "Projects" });
    await expect.element(button).toBeVisible();
    await expect.element(button).toHaveAttribute("aria-expanded", "true");

    const buttonEl = button.element();
    expect(buttonEl.querySelector("svg")).not.toBeNull();
    expect(buttonEl.querySelector("svg")?.getAttribute("class")).not.toContain("-rotate-90");
    expect(buttonEl.closest("li")?.querySelector(".h-px")).toBeNull();

    await userEvent.click(button);

    await expect.element(button).toHaveAttribute("aria-expanded", "false");
    expect(buttonEl.querySelector("svg")?.getAttribute("class")).toContain("-rotate-90");
  });
});

describe("SidebarBotsShelfHeader", () => {
  it("hides the avatar stack when there are no bots", async () => {
    state.bots = [];
    await using screen = await render(
      <ul>
        <SidebarBotsShelfHeader expanded onToggle={vi.fn()} />
      </ul>,
    );

    await expect.element(screen.getByTestId("sidebar-bots-avatar-stack")).not.toBeInTheDocument();
  });

  it("renders overlapping bot avatars to the right of the chevron with the total count", async () => {
    state.bots = [
      makeBot(1, "🤖"),
      makeBot(2, "🦊"),
      makeBot(3, "🐙"),
      makeBot(4, "🦉"),
      makeBot(5, "🐝"),
    ];
    await using screen = await render(
      <ul>
        <SidebarBotsShelfHeader expanded={false} onToggle={vi.fn()} />
      </ul>,
    );

    const stack = screen.getByTestId("sidebar-bots-avatar-stack");
    await expect.element(stack).toBeVisible();
    await expect.element(stack).toHaveAttribute("aria-label", "5 bots");

    const stackEl = stack.element();
    expect(stackEl.textContent).toBe("🤖🦊🐙🦉5");
    expect(stackEl.querySelector(".-space-x-1\\.5")?.children).toHaveLength(4);
  });
});
