import { RegistryProvider } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import {
  DEFAULT_SERVER_SETTINGS,
  EnvironmentId,
  IsoDateTime,
  ProjectId,
  type ServerSettings,
} from "@t3tools/contracts";
import { GTProvider } from "gt-react";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { initializeI18n } from "~/i18n/initializeI18n";
import { render } from "../../../test/render";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { toastManager } from "../ui/toast";
import { SidebarProjectFolderHeader } from "./SidebarProjectFolderHeader";

const environmentId = EnvironmentId.make("env-local");
const projectId = ProjectId.make("proj-hos");
const workspaceRoot = "/repo/hos-platform";

const state = vi.hoisted(() => ({
  settings: null as ServerSettings | null,
  permitted: true,
  pullCalls: [] as Array<unknown>,
  pullResult: { _tag: "Success", value: 0 } as { _tag: "Success"; value: number },
  pendingPull: null as Promise<{ _tag: "Success"; value: number }> | null,
}));

const permittedAtom = Atom.make(true);
const deniedAtom = Atom.make(false);

vi.mock(import("../../state/server"), async (original) => {
  const actual = await original();
  const { Atom: AtomModule } = await import("effect/reactivity");
  return {
    ...actual,
    environmentServerConfigsAtom: AtomModule.make(() =>
      state.settings
        ? new Map([[environmentId, { settings: state.settings, availableEditors: [] }]])
        : new Map(),
    ) as never,
    serverEnvironment: {
      ...actual.serverEnvironment,
      onesPullIssues: {
        ...actual.serverEnvironment.onesPullIssues,
        permissionAtom: () => (state.permitted ? permittedAtom : deniedAtom),
      },
    },
  };
});

vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useServerConfigs: () =>
    state.settings
      ? (new Map([[environmentId, { settings: state.settings, availableEditors: [] }]]) as never)
      : (new Map() as never),
}));

vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: (() => async (args: unknown) => {
    state.pullCalls.push(args);
    if (state.pendingPull) {
      return await state.pendingPull;
    }
    return state.pullResult;
  }) as never,
}));

const createdAt = IsoDateTime.make("2026-12-01T00:00:00.000Z");

const baseGroup: SidebarProjectSnapshot = {
  id: projectId,
  environmentId,
  title: "hos-platform",
  workspaceRoot,
  defaultModelSelection: null,
  scripts: [],
  createdAt,
  updatedAt: createdAt,
  projectKey: `${environmentId}:${projectId}`,
  displayName: "hos-platform",
  groupedProjectCount: 1,
  environmentPresence: "local-only",
  allRemoteMembersAreDesktopLocal: false,
  allRemoteMembersAreWsl: false,
  memberProjects: [],
  memberProjectRefs: [{ environmentId, projectId }],
  remoteEnvironmentLabels: [],
  pinned: false,
  archived: false,
};

function setup(overrides: Partial<ServerSettings> = {}, options: { permitted?: boolean } = {}) {
  state.settings = {
    ...DEFAULT_SERVER_SETTINGS,
    ...overrides,
  };
  state.permitted = options.permitted ?? true;
  state.pullCalls = [];
  state.pullResult = { _tag: "Success", value: 0 };
  state.pendingPull = null;
}

async function renderHeader(
  group: SidebarProjectSnapshot = baseGroup,
  section: "active" | "settled" = "active",
) {
  initializeI18n();
  return await render(
    // A registry per render: the shared one caches the settings of the previous test.
    <RegistryProvider>
      <GTProvider locale="en" translations={{}}>
        <ul>
          <SidebarProjectFolderHeader
            group={group}
            section={section}
            collapsed={false}
            hiddenThreads={[]}
            onDragProject={undefined}
            draggedProject={undefined}
            onDropProject={vi.fn()}
            onToggle={vi.fn()}
            onNewThread={vi.fn()}
            onContextMenu={vi.fn()}
            onOpenSettings={vi.fn()}
          />
        </ul>
      </GTProvider>
    </RegistryProvider>,
  );
}

describe("SidebarProjectFolderHeader", () => {
  it("shows project actions on the active folder but not on the settled one", async () => {
    setup();
    await using active = await renderHeader();
    await expect
      .element(active.getByRole("button", { name: "More actions for hos-platform" }))
      .toBeVisible();
    await active.unmount();
    await using settled = await renderHeader(baseGroup, "settled");
    await expect.element(settled.getByRole("button")).toHaveAccessibleName("hos-platform");
  });

  it("hides the pull issues button when the project has no ONES binding", async () => {
    setup();
    await using screen = await renderHeader();
    await expect
      .element(screen.getByRole("button", { name: "Pull issues now for hos-platform" }))
      .not.toBeInTheDocument();
  });

  it("hides the pull issues button for bot folders even when bindings exist", async () => {
    setup({
      bots: [
        {
          id: "bot-1",
          name: "Helper",
          folder: "helper",
          projectId,
          avatar: "🤖",
          createdAt,
        },
      ],
      issueProjectBindings: [
        {
          trackerId: "ones",
          onesProjectUuid: "ones-proj-1",
          localPath: workspaceRoot,
        },
      ],
    });
    await using screen = await renderHeader();
    await expect
      .element(screen.getByRole("button", { name: "Pull issues now for hos-platform" }))
      .not.toBeInTheDocument();
  });

  it("pulls issues immediately when clicking the sync button on a bound project", async () => {
    const addToast = vi.spyOn(toastManager, "add").mockReturnValue("toast-id");
    using _toastSpy = { [Symbol.dispose]: () => addToast.mockRestore() };
    let resolvePull!: (value: { _tag: "Success"; value: number }) => void;
    setup({
      issueProjectBindings: [
        {
          trackerId: "ones",
          onesProjectUuid: "ones-proj-1",
          localPath: workspaceRoot,
        },
      ],
    });
    state.pendingPull = new Promise((resolve) => {
      resolvePull = resolve;
    });

    await using screen = await renderHeader();
    const button = screen.getByRole("button", { name: "Pull issues now for hos-platform" });
    await expect.element(button).toBeVisible();
    await expect.element(button).not.toBeDisabled();

    await userEvent.click(button);
    await expect.element(button).toBeDisabled();
    expect(state.pullCalls).toEqual([{ environmentId, input: { projectId } }]);

    resolvePull({ _tag: "Success", value: 2 });
    await expect.element(button).not.toBeDisabled();
    expect(addToast).toHaveBeenCalledWith({
      type: "success",
      title: "Started 2 issue threads",
    });

    state.pendingPull = null;
    state.pullResult = { _tag: "Success", value: 0 };
    await userEvent.click(button);
    await vi.waitFor(() => {
      expect(addToast).toHaveBeenLastCalledWith({
        type: "success",
        title: "No new issues to start",
      });
    });
  });

  it("disables the pull issues button when the user lacks permission", async () => {
    setup(
      {
        issueProjectBindings: [
          {
            trackerId: "ones",
            onesProjectUuid: "ones-proj-1",
            localPath: workspaceRoot,
          },
        ],
      },
      { permitted: false },
    );
    await using screen = await renderHeader();
    const button = screen.getByRole("button", { name: "Pull issues now for hos-platform" });
    await expect.element(button).toBeDisabled();
    expect(state.pullCalls).toEqual([]);
  });
});
