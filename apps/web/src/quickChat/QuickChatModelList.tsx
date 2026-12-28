/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { threadSupportsProviderHandoff } from "@t3tools/client-runtime/state/thread-workflows";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerConfig } from "@t3tools/contracts/server";
import {
  createModelSelection,
  normalizeSelectionOptions,
  withImplicitFastModeDefault,
} from "@t3tools/shared/model";
import * as Option from "effect/Option";
import { useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { deriveLockedProvider, makeModelDisabledReason } from "../components/ChatView.logic";
import {
  ComposerEffortColumn,
  describeComposerEffort,
} from "../components/chat/ComposerModelEffort";
import {
  ModelPickerContent,
  resolveModelPickerSelectedModel,
} from "../components/chat/ModelPickerContent";
import { DockedPickerContext } from "../components/chat/ProviderModelPicker";
import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { getTriggerDisplayModelName } from "../components/chat/providerIconUtils";
import { rememberedModelOptions } from "../components/chat/useComposerSelection";
import { Button } from "../components/ui/button";
import { useEnvironmentSettings } from "../hooks/useSettings";
import { getCustomModelOptionsByInstance } from "../modelSelection";
import { providerInstanceEntriesFor } from "../providerInstances";
import { getProviderModelCapabilities } from "../providerModels";
import { useEnvironmentThread } from "../state/threads";

interface QuickChatModelProps {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly config: ServerConfig;
  readonly selection: ModelSelection;
}

/** The selected model as the app's picker lists it, and the options that go with it. */
function useQuickChatModelView(props: QuickChatModelProps) {
  const { config, selection } = props;
  const settings = useEnvironmentSettings(props.environmentId);
  const entries = providerInstanceEntriesFor(config.providers, config.settings, props.projectId);
  const modelOptions = getCustomModelOptionsByInstance(
    settings,
    config.providers,
    selection.instanceId,
    selection.model,
    { keepHiddenSelection: true },
  );
  const entry = entries.find((candidate) => candidate.instanceId === selection.instanceId);
  const model = resolveModelPickerSelectedModel({
    driverKind: entry?.driverKind,
    model: selection.model,
    options: modelOptions.get(selection.instanceId) ?? [],
  });
  const label = model ? getTriggerDisplayModelName(model, entry?.driverKind) : selection.model;
  const traitsFor = (onModelOptionsChange: (options: ModelSelection["options"]) => void) =>
    entry === undefined
      ? null
      : {
          provider: entry.driverKind,
          instanceId: entry.instanceId,
          models: entry.models,
          model: selection.model,
          modelOptions: withImplicitFastModeDefault(
            getProviderModelCapabilities(entry.models, selection.model, entry.driverKind),
            selection.options,
          ),
          allowPromptInjectedEffort: false,
          promptUltrathink: "none" as const,
          onModelOptionsChange,
        };
  return { settings, entries, modelOptions, entry, label, traitsFor };
}

export function QuickChatModelButton(
  props: QuickChatModelProps & {
    readonly expanded: boolean;
    readonly disabled: boolean;
    readonly onClick: () => void;
  },
) {
  const m = useMessages();
  const { settings, entry, label, traitsFor } = useQuickChatModelView(props);
  const effort = describeComposerEffort(
    traitsFor(() => {}),
    settings.effortDisplay,
    "sm",
    m,
  );
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={`Model: ${[label, effort.detail].filter(Boolean).join(", ")}`}
      aria-expanded={props.expanded}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {entry ? (
        <ProviderInstanceIcon
          driverKind={entry.driverKind}
          displayName={entry.displayName}
          accentColor={entry.accentColor}
          acpRegistryAgentId={entry.acpRegistryAgentId}
          acpRegistryIconUrl={entry.acpRegistryIconUrl}
          className="h-4"
          size="compact"
          iconClassName="size-4"
        />
      ) : null}
      <span className="max-w-32 truncate" dir="auto">
        {label}
      </span>
      {effort.suffix}
      <ChevronDownIcon />
    </Button>
  );
}

/**
 * The composer's model list and effort column, drawn in the page: the window is only as tall as its
 * content, so a popup would be cut off.
 */
export function QuickChatModelList(
  props: QuickChatModelProps & {
    readonly threadRef: ScopedThreadRef | null;
    readonly shell: EnvironmentThreadShell | null;
    readonly cwd: string | null;
    readonly onPick: (selection: ModelSelection) => void;
    readonly onClose: () => void;
  },
) {
  const { config, selection, shell, threadRef, onPick } = props;
  const m = useMessages();
  const { entries, modelOptions, label, traitsFor } = useQuickChatModelView(props);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const effortRef = useRef<HTMLDivElement>(null);
  const thread = useEnvironmentThread(
    threadRef?.environmentId ?? null,
    threadRef?.threadId ?? null,
  );
  const canHandOff = threadSupportsProviderHandoff(Option.getOrNull(thread.data));
  const disabledReason = makeModelDisabledReason(
    shell && {
      hasStartedSession: shell.runtime !== null,
      supportsProviderSwitchingViaHandoff: canHandOff,
      currentModelSelection: shell.modelSelection,
      currentProviderInstanceId: shell.runtime?.providerInstanceId ?? null,
    },
    m,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves the caret to the search box as the list opens
  useEffect(() => searchInputRef.current?.focus(), []);

  const focusEffort = () => {
    const column = effortRef.current;
    const row =
      column?.querySelector<HTMLElement>('[data-effort-row][aria-checked="true"]:not(:disabled)') ??
      column?.querySelector<HTMLElement>("[data-effort-row]:not(:disabled)");
    row?.focus({ preventScroll: true });
  };
  const pickModel = (instanceId: ProviderInstanceId, model: string) => {
    if (instanceId === selection.instanceId && model === selection.model) return;
    const entry = entries.find((candidate) => candidate.instanceId === instanceId);
    onPick(
      normalizeSelectionOptions(
        createModelSelection(instanceId, model, rememberedModelOptions(instanceId, model)),
        entry?.driverKind,
        entry?.models.find((candidate) => candidate.slug === model)?.capabilities,
      ),
    );
  };
  return (
    <DockedPickerContext value={{ modelLabel: label }}>
      <div className="flex h-86.5" role="group" aria-label="Model">
        <ModelPickerContent
          docked
          searchInputRef={searchInputRef}
          environmentId={props.environmentId}
          workspaceCwd={props.cwd}
          activeInstanceId={selection.instanceId}
          model={selection.model}
          lockedProvider={
            canHandOff
              ? null
              : deriveLockedProvider({
                  thread: shell,
                  selectedProvider: null,
                  threadProvider: shell?.modelSelection.instanceId ?? null,
                  providers: config.providers,
                })
          }
          instanceEntries={entries}
          modelOptionsByInstance={modelOptions}
          terminalOpen={false}
          getModelDisabledReason={disabledReason}
          onRequestClose={props.onClose}
          onFocusEffort={focusEffort}
          onInstanceModelChange={pickModel}
        />
        <div
          ref={effortRef}
          className="flex min-h-0 min-w-48 flex-1 flex-col border-s border-border/70 bg-muted/40"
        >
          <ComposerEffortColumn
            traits={traitsFor((options) =>
              onPick(createModelSelection(selection.instanceId, selection.model, options)),
            )}
          />
        </div>
      </div>
    </DockedPickerContext>
  );
}
