/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import type { TranslationSettings } from "@t3tools/contracts/translation";
import { create } from "zustand";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { useServerConfigs } from "../state/entities";
import { environmentServerConfigsAtom, serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";

/** t4code: chats whose composer switch differs from the "Auto translate input" setting. */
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

const isOn = (environmentId: EnvironmentId, threadId: ThreadId) =>
  resolve(
    appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId)?.settings.translation,
    useOverrides.getState().byThreadKey[threadKey(environmentId, threadId)],
  ) === true;

/** Whether sending must wait for a translation; plain ASCII is sent as written. */
export const needsTranslation = (
  environmentId: EnvironmentId,
  threadId: ThreadId,
  texts: ReadonlyArray<string>,
) => isOn(environmentId, threadId) && texts.some((text) => /[^\p{ASCII}]/u.test(text));

/** Translates what is about to be sent; resolves to why it must not be sent, or null. */
export function usePrepareTranslation() {
  const prepare = useAtomCommand(serverEnvironment.prepareMessageTranslation, {
    reportFailure: false,
  });
  return async (
    environmentId: EnvironmentId,
    threadId: ThreadId,
    texts: ReadonlyArray<string>,
  ): Promise<string | null> => {
    if (!needsTranslation(environmentId, threadId, texts)) return null;
    const results = await Promise.all(
      [...new Set(texts)].map((text) => prepare({ environmentId, input: { text } })),
    );
    for (const result of results) {
      const failure = result._tag === "Failure" ? squashAtomCommandFailure(result) : null;
      const error =
        result._tag === "Success"
          ? result.value.error
          : failure instanceof Error
            ? failure.message
            : String(failure);
      if (error !== null) {
        return `Translation failed, so your message was not sent. ${error}\nTry again, or turn off auto-translate to send it as written.`;
      }
    }
    return null;
  };
}

/** Marks an outgoing message for translation when its composer's switch is on. */
export function withAutoTranslate<C extends OrchestrationMessageContext | undefined>(
  context: C,
  environmentId: EnvironmentId,
  threadId: ThreadId,
): C | OrchestrationMessageContext {
  return isOn(environmentId, threadId)
    ? { ...(context ?? { version: 1, records: [] }), translate: true }
    : context;
}
