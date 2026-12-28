import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerConfig } from "@t3tools/contracts/server";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";

import type { useComposerDraftStore } from "../composerDraftStore";
import { resolveProjectDefaultProviderModelSelection } from "../providerInstances";

type DraftStore = ReturnType<typeof useComposerDraftStore.getState>;

/** The model last picked in a composer. */
export const readStickySelection = (state: DraftStore): ModelSelection | null =>
  state.stickyActiveProvider
    ? (state.stickyModelSelectionByProvider[state.stickyActiveProvider] ?? null)
    : null;

/** What a new thread in this project would use: its default, else the last used, else any. */
export function newQuickChatDefaults(
  config: ServerConfig,
  project: EnvironmentProject | null,
  sticky: ModelSelection | null,
) {
  const projectId = project?.id ?? null;
  const { settings } = resolveProjectSettings(config.settings, projectId, project);
  const usable = config.providers.some(
    (provider) => provider.instanceId === sticky?.instanceId && provider.enabled,
  );
  const { selection } = resolveNewThreadModelSelection({
    defaultSelection:
      settings.defaultModelSelection ??
      (usable ? sticky : null) ??
      resolveProjectDefaultProviderModelSelection(config.providers, config.settings, projectId),
    fallbackSelection: config.settings.fallbackModelSelection ?? null,
    providers: config.providers,
    settings: config.settings,
    projectId,
    now: Date.now(),
  });
  return { modelSelection: selection, runtimeMode: settings.defaultRuntimeMode };
}
