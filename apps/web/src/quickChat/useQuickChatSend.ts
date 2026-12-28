/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  ATTACHMENT_ONLY_BOOTSTRAP_PROMPT,
  threadContextsOutsideEnvironment,
} from "@t3tools/shared/composerContextReferences";
import { useMessages } from "gt-react";
import { useRef, useState } from "react";

import { prepareTurnAttachments } from "../components/chat/chatViewSend";
import { useComposerDraftStore } from "../composerDraftStore";
import { useScratchProject } from "../hooks/useScratchProject";
import { usePrepareTranslation, withAutoTranslate } from "../lib/autoTranslate";
import {
  readAttachmentUpload,
  retryAttachmentUpload,
  startAttachmentUpload,
} from "../lib/attachmentUploadQueue";
import { newMessageId, newThreadId } from "../lib/utils";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readProject, readThreadShell } from "../state/entities";
import { environmentServerConfigsAtom } from "../state/server";
import { useLinkedEnvironments } from "../state/peerLinks";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { type QuickChatFile, quickChatFilesProblem, releaseQuickChatFiles } from "./quickChatFiles";
import {
  type QuickChatContexts,
  quickChatDisplayText,
  quickChatMessageContext,
} from "./quickChatContexts";
import type { PendingQuickChatMessage } from "./quickChatMessages";
import { threadQuickChatModel } from "./quickChatModel";
import { setQuickChatThread, useQuickChatStore } from "./quickChatStore";
import { newQuickChatDefaults, readStickySelection } from "./quickChatTarget";

const MAX_TITLE_LENGTH = 80;

/** `targetEnvironmentId` is where the next message goes. */
export function useQuickChatSend(targetEnvironmentId: EnvironmentId | null) {
  const linkedEnvironments = useLinkedEnvironments(targetEnvironmentId);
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
    const { threadRef, threadPick, modelPick } = useQuickChatStore.getState();
    if (threadRef !== null) {
      const shell = readThreadShell(threadRef);
      if (shell === null) throw new Error("This chat is not available. Start a new one.");
      return {
        threadRef,
        project: null,
        modelSelection: threadQuickChatModel(shell, threadPick),
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
      };
    }
    const project = await openProject();
    const config = appAtomRegistry.get(environmentServerConfigsAtom).get(project.environmentId);
    if (config === undefined) throw new Error("T4 Code is still connecting. Try again.");
    const { modelSelection, runtimeMode } = newQuickChatDefaults(
      config,
      project,
      readStickySelection(useComposerDraftStore.getState()),
      modelPick,
    );
    if (modelSelection === null) throw new Error("Set up an agent in T4 Code first.");
    return {
      threadRef: scopeThreadRef(project.environmentId, newThreadId()),
      project,
      modelSelection,
      runtimeMode,
      interactionMode: "default" as const,
    };
  };

  const upload = async (files: ReadonlyArray<QuickChatFile>, threadRef: ScopedThreadRef) => {
    if (files.length === 0) return [];
    const { environmentId } = threadRef;
    const config = appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId) ?? null;
    const problem = quickChatFilesProblem(files, environmentId, config, m);
    if (problem !== null) throw new Error(problem);
    for (const image of files) {
      const failed = readAttachmentUpload(image.id)?.status === "failed";
      (failed ? retryAttachmentUpload : startAttachmentUpload)({ environmentId, image });
    }
    return prepareTurnAttachments({
      environmentId,
      attachments: files,
      usesAttachmentUploads: true,
      draftTarget: threadRef,
    });
  };

  const deliver = async (
    typed: string,
    files: ReadonlyArray<QuickChatFile>,
    contexts: QuickChatContexts,
    messageId: ReturnType<typeof newMessageId>,
  ) => {
    const text = typed || ATTACHMENT_ONLY_BOOTSTRAP_PROMPT;
    const { threadRef, project, ...modes } = await resolveTarget();
    const { environmentId, threadId } = threadRef;
    const stranded = threadContextsOutsideEnvironment({
      text,
      records: contexts.threads,
      environmentId,
      linkedEnvironments,
    })[0];
    if (stranded) {
      throw new Error(
        `"${stranded.title}" is on another machine, which this agent can't read. Remove it to send.`,
      );
    }
    const attachments = await upload(files, threadRef);
    const translationError = await prepareTranslation(environmentId, threadId, [typed]);
    if (translationError !== null) throw new Error(translationError);
    const context = withAutoTranslate(
      quickChatMessageContext(text, contexts),
      environmentId,
      threadId,
    );
    const createdAt = new Date().toISOString();
    const title = (quickChatDisplayText(typed) || files[0]!.name)
      .split("\n", 1)[0]!
      .slice(0, MAX_TITLE_LENGTH);
    const result = await startTurn({
      environmentId,
      input: {
        threadId,
        message: {
          messageId,
          role: "user",
          text,
          attachments,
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
  const send = async (
    text: string,
    files: ReadonlyArray<QuickChatFile>,
    contexts: QuickChatContexts,
  ): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setSending(true);
    setError(null);
    const messageId = newMessageId();
    const { chat } = useQuickChatStore.getState();
    const names = files.map((file) => file.name);
    setPending((current) => [...current, { id: messageId, text, files: names }]);
    try {
      const threadRef = await deliver(text, files, contexts, messageId);
      releaseQuickChatFiles(files);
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
