/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { useEffect } from "react";
import { createModelSelection } from "@t3tools/shared/model";
import { ProviderModelPicker } from "../components/chat/ProviderModelPicker";
import { resolveDefaultModelSettingsPresentation } from "../components/settings/ProjectDefaultsSettings.logic";
import { SettingsScopeProvider } from "../components/settings/SettingsScopeContext";
import { useScopedSettings } from "../components/settings/useScopedSettings";
import { getCustomModelOptionsByInstance } from "../modelSelection";
import { providerInstanceEntriesFor } from "../providerInstances";
import { useEnvironmentProviders } from "../state/environments";
import { EMPTY_SERVER_PROVIDERS } from "../state/server";

function Picker(props: {
  environmentId: EnvironmentId;
  value: ModelSelection | null;
  onChange: (value: ModelSelection) => void;
}) {
  const settings = useScopedSettings();
  const providers = useEnvironmentProviders().get(props.environmentId) ?? EMPTY_SERVER_PROVIDERS;
  const entries = providerInstanceEntriesFor(providers, settings, null);
  const selection =
    props.value ??
    resolveDefaultModelSettingsPresentation({ entries, providers, settings, projectId: null })
      .selection;
  const { value, onChange } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the shown default must also be what gets sent: the server has no default model of its own to fall back on
  useEffect(() => {
    if (!value && selection) onChange(selection);
  }, [value, selection, onChange]);
  if (!selection) return <span className="text-xs text-muted-foreground">No model available</span>;
  return (
    <ProviderModelPicker
      environmentId={props.environmentId}
      activeInstanceId={selection.instanceId}
      model={selection.model}
      lockedProvider={null}
      instanceEntries={entries}
      modelOptionsByInstance={getCustomModelOptionsByInstance(
        settings,
        providers,
        selection.instanceId,
        selection.model,
      )}
      onInstanceModelChange={(instanceId, model) =>
        props.onChange(createModelSelection(instanceId, model))
      }
    />
  );
}

/** The agent a new bot runs on. Null (untouched) means the default model. */
export function BotAgentPicker(props: {
  environmentId: EnvironmentId;
  value: ModelSelection | null;
  onChange: (value: ModelSelection) => void;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">Agent</span>
      <SettingsScopeProvider search={{}} onChange={() => {}} singleEnvironment>
        <Picker {...props} />
      </SettingsScopeProvider>
    </label>
  );
}
