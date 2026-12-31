/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import {
  deriveRunlessWorkStartedAt,
  deriveThreadStructureRuntime,
} from "@t3tools/client-runtime/state/thread-execution";
import { derivePendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { PROVIDER_SEND_TURN_MAX_ATTACHMENTS } from "@t3tools/contracts/chatAttachment";
import { useNavigate } from "@tanstack/react-router";
import * as Option from "effect/Option";
import { useMessages } from "gt-react";
import {
  ArrowUpIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FolderIcon,
  PaperclipIcon,
  PlusIcon,
  SquareIcon,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { ComposerAttachInput } from "../components/chat/ComposerAttachmentStrip";
import { ChildThreadApprovals } from "../components/chat/ChildThreadApprovals";
import { ThreadVisitWatermark } from "../components/chat/ThreadVisitWatermark";
import type { ComposerPromptEditorHandle } from "../components/ComposerPromptEditorTiptap";
import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { useScratchProject } from "../hooks/useScratchProject";
import { deriveCanInterruptRunningThread, derivePhase } from "../session-logic";
import { useProject, useProjects, useQuietThreadShell } from "../state/entities";
import { threadEnvironment, useEnvironmentThread } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { buildThreadRouteParams } from "../threadRoutes";
import { cn } from "../lib/utils";
import { QuickChatFileList } from "./QuickChatFileList";
import {
  prepareQuickChatFile,
  QUICK_CHAT_FILES_FULL,
  type QuickChatFile,
  releaseQuickChatFiles,
} from "./quickChatFiles";
import { useQuickChatModel } from "./quickChatModel";
import { QuickChatModelButton, QuickChatModelList } from "./QuickChatModelList";
import { type PendingQuickChatMessage, quickChatMessages } from "./quickChatMessages";
import { NO_QUICK_CHAT_CONTEXTS } from "./quickChatContexts";
import { QuickChatInput, type QuickChatInputParts } from "./QuickChatInput";
import { QuickChatApproval, QuickChatQuestions } from "./QuickChatRequests";
import {
  type QuickChatView,
  setQuickChatDraft,
  setQuickChatProject,
  setQuickChatThread,
  startNewQuickChat,
  useQuickChatStore,
} from "./quickChatStore";
import { useQuickChatSend } from "./useQuickChatSend";

// The window has no frame, so each panel draws its own edge. Resizing it for every streamed line
// would flicker, so its height moves in steps.
const SURFACE = "rounded-2xl border border-border/70 bg-background/85 text-foreground shadow-lg";
const HEIGHT_STEP = 32;

function ProjectList(props: {
  readonly selected: ScopedProjectRef | null;
  readonly onPick: (projectRef: ScopedProjectRef | null) => void;
}) {
  const projects = useProjects();
  const { scratchWorkspaceRootFor } = useScratchProject();
  const options = projects.filter(
    (project) => !isScratchProject(project, scratchWorkspaceRootFor(project.environmentId)),
  );
  const selectedKey = props.selected === null ? null : scopedProjectKey(props.selected);
  const row = (key: string | null, label: string, ref: ScopedProjectRef | null) => (
    <button
      key={key ?? "none"}
      type="button"
      aria-pressed={key === selectedKey}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-start text-sm outline-none hover:bg-accent focus-visible:bg-accent",
        key === selectedKey && "bg-accent/60 font-medium",
      )}
      onClick={() => props.onPick(ref)}
    >
      <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate" dir="auto">
        {label}
      </span>
    </button>
  );
  return (
    <div className="max-h-80 overflow-y-auto p-2" role="group" aria-label="Project">
      {row(null, "No project", null)}
      {options.map((project) => {
        const ref = scopeProjectRef(project.environmentId, project.id);
        return row(scopedProjectKey(ref), project.title, ref);
      })}
    </div>
  );
}

function Conversation(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly pending: ReadonlyArray<PendingQuickChatMessage>;
  readonly sending: boolean;
  readonly error: string | null;
  readonly maxHeight: number;
  readonly onOpenInApp: (threadRef: ScopedThreadRef) => void;
  readonly onStartOver: () => void;
}) {
  const { threadRef, sending } = props;
  const viewportRef = useRef<HTMLDivElement>(null);
  const latestSendId = props.pending.at(-1)?.id;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- return to the bottom on send, but allow scrolling back during streaming
  useLayoutEffect(() => {
    if (latestSendId !== undefined && viewportRef.current) viewportRef.current.scrollTop = 0;
  }, [latestSendId]);
  const thread = useEnvironmentThread(
    threadRef?.environmentId ?? null,
    threadRef?.threadId ?? null,
  );
  const shell = useQuietThreadShell(threadRef);
  const interrupt = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  const projection = Option.getOrNull(thread.data);
  const messages = quickChatMessages(projection?.visibleTurnItems ?? [], props.pending);
  const runtime = projection === null ? null : deriveThreadStructureRuntime(projection);
  const requests = projection === null ? null : derivePendingThreadRequests(projection);
  const approval = requests?.approvals[0];
  const questions = requests?.userInputs[0];
  const phase = derivePhase(runtime);
  const working =
    approval === undefined &&
    questions === undefined &&
    (sending ||
      phase === "running" ||
      phase === "connecting" ||
      (projection !== null && deriveRunlessWorkStartedAt(projection) !== null));
  const deleted = thread.status === "deleted";
  const error = props.error ?? (working ? null : (runtime?.lastError ?? null));
  return (
    <section aria-label="Reply" className={cn(SURFACE, "mt-2 flex flex-col overflow-hidden")}>
      {threadRef === null ? null : <ThreadVisitWatermark threadRef={threadRef} />}
      <header className="drag-region flex shrink-0 items-center gap-1 border-b border-border/60 py-1.5 ps-4 pe-2">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" dir="auto">
          {shell?.title ?? "Quick chat"}
        </span>
        {threadRef !== null && deriveCanInterruptRunningThread(true, runtime) ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() =>
              void interrupt({
                environmentId: threadRef.environmentId,
                input: { threadId: threadRef.threadId },
              })
            }
          >
            <SquareIcon />
            Stop
          </Button>
        ) : null}
        <Button size="xs" variant="ghost" disabled={sending} onClick={props.onStartOver}>
          <PlusIcon />
          New
        </Button>
        {threadRef === null || deleted ? null : (
          <Button size="xs" variant="outline" onClick={() => props.onOpenInApp(threadRef)}>
            <ExternalLinkIcon />
            Open in T4 Code
          </Button>
        )}
      </header>
      {/* Reversed, so it stays at the newest line while a reply streams. */}
      <div
        ref={viewportRef}
        className="flex min-h-0 flex-col-reverse overflow-y-auto"
        style={{ maxHeight: props.maxHeight }}
      >
        <div className="flex flex-col gap-3 px-4 py-3">
          {messages.map((message) =>
            message.role === "user" ? (
              <p
                key={message.id}
                dir="auto"
                className="max-w-[85%] self-end rounded-xl bg-secondary px-3 py-1.5 text-sm whitespace-pre-wrap wrap-anywhere"
              >
                {message.text}
                {message.files.map((name, index) => (
                  // oxlint-disable-next-line react/no-array-index-key -- names can repeat and never reorder
                  <span key={index} className="flex items-center gap-1.5 text-muted-foreground">
                    <PaperclipIcon className="size-3.5 shrink-0" />
                    {name}
                  </span>
                ))}
              </p>
            ) : (
              <ChatMarkdown
                key={message.id}
                text={message.text}
                cwd={undefined}
                threadRef={threadRef ?? undefined}
                isStreaming={message.streaming}
                streamingId={message.id}
              />
            ),
          )}
          {threadRef !== null ? (
            <ChildThreadApprovals
              threadRef={threadRef}
              onOpenThread={() => props.onOpenInApp(threadRef)}
            />
          ) : null}
          {threadRef !== null && approval !== undefined ? (
            <QuickChatApproval key={approval.requestId} threadRef={threadRef} approval={approval} />
          ) : null}
          {threadRef !== null && questions !== undefined ? (
            <QuickChatQuestions
              key={questions.requestId}
              threadRef={threadRef}
              request={questions}
            />
          ) : null}
          {working ? (
            <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner size="sm" />
              Working…
            </p>
          ) : null}
          {deleted ? <p className="text-xs text-muted-foreground">This chat was deleted.</p> : null}
          {error === null ? null : (
            <p role="alert" className="text-xs text-destructive whitespace-pre-wrap wrap-anywhere">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** t4code: a box to ask from any app, with the reply below it. */
export function QuickChatPanel({ view }: { readonly view: QuickChatView }) {
  const { threadRef, projectRef, draft: text, files, contexts, linkNotice } = useQuickChatStore();
  const project = useProject(projectRef);
  const shell = useQuietThreadShell(threadRef);
  const threadProject = useProject(
    threadRef === null || shell === null
      ? null
      : scopeProjectRef(threadRef.environmentId, shell.projectId),
  );
  const navigate = useNavigate();
  const { scratchEnvironmentId, scratchWorkspaceRootFor } = useScratchProject();
  const chosen = threadRef === null ? project : threadProject;
  const environmentId = (threadRef ?? chosen)?.environmentId ?? scratchEnvironmentId(null);
  const { config, selection, pick } = useQuickChatModel({ environmentId, project: chosen, shell });
  const { send, sending, error: sendError, setError, pending } = useQuickChatSend(environmentId);
  const error = sendError ?? linkNotice;
  const [picking, setPicking] = useState<"project" | "model" | null>(null);
  const [preparing, setPreparing] = useState(0);
  const m = useMessages();
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<ComposerPromptEditorHandle>(null);
  const stopPicking = () => {
    setPicking(null);
    inputRef.current?.focus();
  };
  const hide = () => void window.desktopBridge?.quickChat?.hide();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fits the native window to its content and puts the caret in the box when it comes up
  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    const { ResizeObserver: OwnResizeObserver } = view.window as Window & typeof globalThis;
    // The main page's observers, which `observeResize` uses, stop while its window is minimized.
    const observer = new OwnResizeObserver(() => {
      const height = Math.ceil(root.offsetHeight / HEIGHT_STEP) * HEIGHT_STEP;
      void window.desktopBridge?.quickChat?.setHeight(height);
    });
    observer.observe(root);
    const focusInput = () => inputRef.current?.focus();
    focusInput();
    view.window.addEventListener("focus", focusInput);
    return () => {
      observer.disconnect();
      view.window.removeEventListener("focus", focusInput);
    };
  }, [view.window]);

  const addFiles = async (picked: ReadonlyArray<File>) => {
    if (picked.length === 0) return;
    setError(null);
    setPreparing((count) => count + 1);
    for (const source of picked) {
      try {
        if (useQuickChatStore.getState().files.length >= PROVIDER_SEND_TURN_MAX_ATTACHMENTS) {
          setError(QUICK_CHAT_FILES_FULL);
          break;
        }
        const file = await prepareQuickChatFile(source, m);
        useQuickChatStore.setState((state) => ({ files: [...state.files, file] }));
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not attach the file.");
      }
    }
    setPreparing((count) => count - 1);
    inputRef.current?.focus();
  };
  const removeFile = (file: QuickChatFile) => {
    useQuickChatStore.setState((state) => ({
      files: state.files.filter((candidate) => candidate !== file),
    }));
    releaseQuickChatFiles([file]);
  };
  const hasContent = (text.trim() !== "" || files.length > 0) && !sending && preparing === 0;

  const submit = async () => {
    const message = text.trim();
    if (!hasContent) return;
    setQuickChatDraft("");
    useQuickChatStore.setState({ files: [] });
    setPicking(null);
    if (await send(message, files, contexts)) {
      if (useQuickChatStore.getState().draft === "") {
        useQuickChatStore.setState({ contexts: NO_QUICK_CHAT_CONTEXTS });
      }
      return;
    }
    useQuickChatStore.setState((state) => ({ files: [...files, ...state.files] }));
    if (useQuickChatStore.getState().draft === "") setQuickChatDraft(message);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    if (picking) stopPicking();
    else hide();
  };
  const openInApp = (ref: ScopedThreadRef) => {
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
    setQuickChatThread(null);
    view.close();
  };
  const restart = () => {
    if (!sending) startNewQuickChat();
  };
  const conversing = threadRef !== null || pending.length > 0 || error !== null;
  const projectLabel = chosen === null || chosen.isScratch === true ? "No project" : chosen.title;
  const model =
    environmentId === null || config === undefined || selection === null
      ? null
      : { environmentId, projectId: chosen?.id ?? null, config, selection };
  const bar = (input: QuickChatInputParts | null) => (
    <>
      <form
        ref={formRef}
        className={cn(SURFACE, "drag-region flex items-end gap-2 p-2")}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Attach files"
          disabled={sending}
          onClick={() => fileInputRef.current?.click()}
        >
          <PaperclipIcon className="translate-y-px" />
        </Button>
        <div className="min-w-0 flex-1 self-center text-sm [-webkit-app-region:no-drag]">
          {input?.editor ?? (
            <span className="text-muted-foreground">T4 Code is still connecting…</span>
          )}
        </div>
        {model === null ? null : (
          <QuickChatModelButton
            {...model}
            expanded={picking === "model"}
            disabled={sending || (threadRef !== null && shell === null)}
            onClick={() => (picking === "model" ? stopPicking() : setPicking("model"))}
          />
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Project: ${projectLabel}`}
          aria-expanded={picking === "project"}
          disabled={threadRef !== null || sending}
          onClick={() => setPicking(picking === "project" ? null : "project")}
        >
          <span className="max-w-40 truncate" dir="auto">
            {projectLabel}
          </span>
          {threadRef === null ? <ChevronDownIcon /> : null}
        </Button>
        {input?.speechControls}
        <Button
          type="submit"
          size="icon-sm"
          aria-label="Send"
          disabled={!hasContent || input === null || input.blocksSubmission}
        >
          <ArrowUpIcon />
        </Button>
      </form>
      {input?.menu ? (
        <div className="mt-2 overflow-hidden rounded-2xl bg-background/85 [--chat-composer-attachment-overlap:0px]">
          {input.menu}
        </div>
      ) : null}
    </>
  );
  return (
    <div
      ref={rootRef}
      className="flex flex-col p-3"
      onKeyDown={onKeyDown}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        if (event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        void addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <ComposerAttachInput ref={fileInputRef} onPickFiles={(picked) => void addFiles(picked)} />
      {environmentId === null ? (
        bar(null)
      ) : (
        <QuickChatInput
          environmentId={environmentId}
          project={chosen}
          threadRef={threadRef}
          selection={selection}
          editorRef={inputRef}
          formRef={formRef}
          onSubmit={() => void submit()}
          onFiles={(picked) => void addFiles(picked)}
          onEdit={() => {
            if (error !== null) setError(null);
            setPicking(null);
          }}
        >
          {bar}
        </QuickChatInput>
      )}
      {files.length > 0 || preparing > 0 ? (
        <div className={cn(SURFACE, "mt-2 p-2")}>
          <QuickChatFileList files={files} preparing={preparing > 0} onRemove={removeFile} />
        </div>
      ) : null}
      {picking === "model" && model !== null ? (
        <div className={cn(SURFACE, "mt-2 overflow-hidden bg-background/95")}>
          <QuickChatModelList
            {...model}
            threadRef={threadRef}
            shell={shell}
            cwd={
              shell?.worktreePath ??
              chosen?.workspaceRoot ??
              scratchWorkspaceRootFor(model.environmentId)
            }
            onPick={pick}
            onClose={stopPicking}
          />
        </div>
      ) : picking === "project" ? (
        <div className={cn(SURFACE, "mt-2 overflow-hidden bg-background/95")}>
          <ProjectList
            selected={projectRef}
            onPick={(ref) => {
              setQuickChatProject(ref);
              stopPicking();
            }}
          />
        </div>
      ) : conversing ? (
        <Conversation
          threadRef={threadRef}
          pending={pending}
          sending={sending}
          error={error}
          maxHeight={Math.min(520, view.window.screen.availHeight * 0.55)}
          onOpenInApp={openInApp}
          onStartOver={restart}
        />
      ) : null}
    </div>
  );
}
