import { useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { modelSelectionsEqual } from "@t3tools/shared/model";

import { useComposerDraftStore } from "../composerDraftStore";
import { environmentServerConfigsAtom } from "../state/server";
import { setQuickChatModel, useQuickChatStore } from "./quickChatStore";
import { newQuickChatDefaults, readStickySelection } from "./quickChatTarget";

/** A pick made in this chat holds until its thread's own model changes, by a send or elsewhere. */
export function threadQuickChatModel(
  shell: EnvironmentThreadShell,
  pick: ReturnType<typeof useQuickChatStore.getState>["threadPick"],
): ModelSelection {
  return pick !== null && modelSelectionsEqual(pick.replaces, shell.modelSelection)
    ? pick.selection
    : shell.modelSelection;
}

/** The model the next message runs on, and how to change it. */
export function useQuickChatModel(input: {
  readonly environmentId: EnvironmentId | null;
  readonly project: EnvironmentProject | null;
  readonly shell: EnvironmentThreadShell | null;
}) {
  const { environmentId, project, shell } = input;
  const configs = useAtomValue(environmentServerConfigsAtom);
  const config = environmentId === null ? undefined : configs.get(environmentId);
  const sticky = useComposerDraftStore(readStickySelection);
  const newChatPick = useQuickChatStore((state) => state.modelPick);
  const threadPick = useQuickChatStore((state) => state.threadPick);
  const selection =
    shell !== null
      ? threadQuickChatModel(shell, threadPick)
      : config
        ? newQuickChatDefaults(config, project, sticky, newChatPick).modelSelection
        : null;
  return {
    config,
    selection,
    pick: (next: ModelSelection) => setQuickChatModel(next, shell?.modelSelection ?? null),
  };
}
