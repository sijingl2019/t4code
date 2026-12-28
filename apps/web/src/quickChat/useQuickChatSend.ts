/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ServerConfig } from "@t3tools/contracts/server";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";
import { useMessages } from "gt-react";
import { useRef, useState } from "react";

import { useComposerDraftStore } from "../composerDraftStore";
import { useScratchProject } from "../hooks/useScratchProject";
import { usePrepareTranslation, withAutoTranslate } from "../lib/autoTranslate";
import { newMessageId, newThreadId } from "../lib/utils";
import { resolveProjectDefaultProviderModelSelection } from "../providerInstances";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readProject, readThreadShell } from "../state/entities";
import { environmentServerConfigsAtom } from "../state/server";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import type { PendingQuickChatMessage } from "./quickChatMessages";
import { setQuickChatThread, useQuickChatStore } from "./quickChatStore";

const MAX_TITLE_LENGTH = 80;

/** What a new thread in this project would use: its default, else the last used, else any. */
function newChatDefaults(config: ServerConfig, project: EnvironmentProject) {
  const { settings } = resolveProjectSettings(config.settings, project.id, project);
  const { stickyActiveProvider, stickyModelSelectionByProvider } = useComposerDraftStore.getState();
  const sticky = stickyActiveProvider ? stickyModelSelectionByProvider[stickyActiveProvider] : null;
  const usable = config.providers.some(
    (provider) => provider.instanceId === sticky?.instanceId && provider.enabled,
  );
  const { selection } = resolveNewThreadModelSelection({
    defaultSelection:
      settings.defaultModelSelection ??
      (usable ? sticky : null) ??
      resolveProjectDefaultProviderModelSelection(config.providers, config.settings, project.id),
    fallbackSelection: config.settings.fallbackModelSelection ?? null,
    providers: config.providers,
    settings: config.settings,
    projectId: project.id,
    now: Date.now(),
  });
  return { modelSelection: selection, runtimeMode: settings.defaultRuntimeMode };
}

export function useQuickChatSend() {
  const m = useMessages();
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const prepareTranslation = usePrepareTranslation();
  const { scratchEnvironmentId, openScratchProject } = useScratchProject();
  const inFlight = useRef(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlyArray<PendingQuickChatMessage>>([]);

  const openProject = async (): Promise<EnvironmentProject> => {
    const { projectRef } = useQuickChatStore.getState();
    const picked = projectRef === null ? null : readProject(projectRef);
    if (picked !== null) return picked;
    const environmentId = scratchEnvironmentId(null);
    const scratch = environmentId === null ? null : await openScratchProject(environmentId);
    if (scratch === null) throw new Error("Could not start a chat without a project.");
    return scratch;
  };

  const resolveTarget = async () => {
    const { threadRef } = useQuickChatStore.getState();
    if (threadRef !== null) {
      const shell = readThreadShell(threadRef);
      if (shell === null) throw new Error("This chat is not available. Start a new one.");
      return {
        threadRef,
        project: null,
        modelSelection: shell.modelSelection,
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
      };
    }
    const project = await openProject();
    const config = appAtomRegistry.get(environmentServerConfigsAtom).get(project.environmentId);
    if (config === undefined) throw new Error("T4 Code is still connecting. Try again.");
    const { modelSelection, runtimeMode } = newChatDefaults(config, project);
    if (modelSelection === null) throw new Error("Set up an agent in T4 Code first.");
    return {
      threadRef: scopeThreadRef(project.environmentId, newThreadId()),
      project,
      modelSelection,
      runtimeMode,
      interactionMode: "default" as const,
    };
  };

  const deliver = async (text: string, messageId: ReturnType<typeof newMessageId>) => {
    const { threadRef, project, ...modes } = await resolveTarget();
    const { environmentId, threadId } = threadRef;
    const translationError = await prepareTranslation(environmentId, threadId, [text]);
    if (translationError !== null) throw new Error(translationError);
    const context = withAutoTranslate(undefined, environmentId, threadId);
    const createdAt = new Date().toISOString();
    const title = text.split("\n", 1)[0]!.slice(0, MAX_TITLE_LENGTH);
    const result = await startTurn({
      environmentId,
      input: {
        threadId,
        message: {
          messageId,
          role: "user",
          text,
          attachments: [],
          ...(context ? { context } : {}),
        },
        ...modes,
        waitForSession: true,
        ...(project === null
          ? {}
          : {
              titleSeed: title,
              bootstrap: {
                createThread: {
                  projectId: project.id,
                  title,
                  ...modes,
                  branch: null,
                  worktreePath: null,
                  createdAt,
                },
              },
            }),
        createdAt,
      },
    });
    if (result._tag === "Failure") {
      throw isAtomCommandInterrupted(result)
        ? new Error("Sending was interrupted. Try again.")
        : squashAtomCommandFailure(result);
    }
    return threadRef;
  };

  /** False when the message was not sent; the box then keeps its text. */
  const send = async (text: string): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setSending(true);
    setError(null);
    const messageId = newMessageId();
    const { chat } = useQuickChatStore.getState();
    setPending((current) => [...current, { id: messageId, text }]);
    try {
      const threadRef = await deliver(text, messageId);
      if (useQuickChatStore.getState().chat === chat) setQuickChatThread(threadRef);
      return true;
    } catch (failure) {
      setPending((current) => current.filter((message) => message.id !== messageId));
      setError(thrownErrorMessage(failure, m) ?? "Could not send the message.");
      return false;
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return { send, sending, error, setError, pending };
}
