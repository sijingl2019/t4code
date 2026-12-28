import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerConfig } from "@t3tools/contracts/server";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";

import type { useComposerDraftStore } from "../composerDraftStore";
import {
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
} from "../providerInstances";

type DraftStore = ReturnType<typeof useComposerDraftStore.getState>;

/** The model last picked in a composer. */
export const readStickySelection = (state: DraftStore): ModelSelection | null =>
  state.stickyActiveProvider
    ? (state.stickyModelSelectionByProvider[state.stickyActiveProvider] ?? null)
    : null;

/** A saved pick lasts only as long as its agent is on and still offers the model. */
function usablePick(
  config: ServerConfig,
  projectId: EnvironmentProject["id"] | null,
  pick: ModelSelection | null,
): ModelSelection | null {
  const entry = providerInstanceEntriesFor(config.providers, config.settings, projectId).find(
    (candidate) => candidate.instanceId === pick?.instanceId,
  );
  const offered =
    entry?.enabled === true &&
    entry.isAvailable &&
    (entry.models.length === 0 || entry.models.some((model) => model.slug === pick?.model));
  return offered ? pick : null;
}

/** What a new chat here would use: the model picked here, the project's default, the last used, any. */
export function newQuickChatDefaults(
  config: ServerConfig,
  project: EnvironmentProject | null,
  sticky: ModelSelection | null,
  pick: ModelSelection | null,
) {
  const projectId = project?.id ?? null;
  const { settings } = resolveProjectSettings(config.settings, projectId, project);
  const usable = config.providers.some(
    (provider) => provider.instanceId === sticky?.instanceId && provider.enabled,
  );
  const { selection } = resolveNewThreadModelSelection({
    explicitSelection: usablePick(config, projectId, pick),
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
