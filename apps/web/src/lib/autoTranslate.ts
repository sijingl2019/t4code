import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentId,
  OrchestrationMessageContext,
  ThreadId,
  TranslationSettings,
} from "@t3tools/contracts";
import { create } from "zustand";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { useServerConfigs } from "../state/entities";
import { environmentServerConfigsAtom } from "../state/server";

/** t4code: chats whose composer switch differs from the "Translate input" setting. */
const STORAGE_KEY = "t4code:auto-translate:v1";

function readStored(): Record<string, boolean> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return value !== null && typeof value === "object" ? (value as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

const useOverrides = create<{ byThreadKey: Record<string, boolean> }>(() => ({
  byThreadKey: readStored(),
}));

const threadKey = (environmentId: EnvironmentId, threadId: ThreadId) =>
  scopedThreadKey(scopeThreadRef(environmentId, threadId));

/** Null while no service could translate, so there is nothing to switch. */
const resolve = (settings: TranslationSettings | undefined, override: boolean | undefined) =>
  settings?.services.some((service) => service.enabled)
    ? (override ?? settings.autoTranslateInput)
    : null;

export function useAutoTranslate(environmentId: EnvironmentId, threadId: ThreadId | null) {
  const settings = useServerConfigs().get(environmentId)?.settings.translation;
  const override = useOverrides((state) =>
    threadId === null ? undefined : state.byThreadKey[threadKey(environmentId, threadId)],
  );
  return resolve(settings, override);
}

export function setAutoTranslate(environmentId: EnvironmentId, threadId: ThreadId, on: boolean) {
  const settings = appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId)?.settings;
  const key = threadKey(environmentId, threadId);
  const { [key]: _previous, ...others } = useOverrides.getState().byThreadKey;
  // Back at the default, the chat follows the setting again.
  const byThreadKey =
    on === (settings?.translation.autoTranslateInput ?? false) ? others : { ...others, [key]: on };
  useOverrides.setState({ byThreadKey });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(byThreadKey));
  } catch {
    // Unavailable storage only costs the switch after a reload.
  }
}

/** Marks an outgoing message for translation when its composer's switch is on. */
export function withAutoTranslate<C extends OrchestrationMessageContext | undefined>(
  context: C,
  environmentId: EnvironmentId,
  threadId: ThreadId,
): C | OrchestrationMessageContext {
  const on = resolve(
    appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId)?.settings.translation,
    useOverrides.getState().byThreadKey[threadKey(environmentId, threadId)],
  );
  return on ? { ...(context ?? { version: 1, records: [] }), translate: true } : context;
}
