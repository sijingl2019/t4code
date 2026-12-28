/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import {
  deriveRunlessWorkStartedAt,
  deriveThreadStructureRuntime,
} from "@t3tools/client-runtime/state/thread-execution";
import { derivePendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import * as Option from "effect/Option";
import {
  ArrowUpIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FolderIcon,
  PlusIcon,
  SquareIcon,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { ChildThreadApprovals } from "../components/chat/ChildThreadApprovals";
import { ThreadVisitWatermark } from "../components/chat/ThreadVisitWatermark";
import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { Textarea } from "../components/ui/textarea";
import { useScratchProject } from "../hooks/useScratchProject";
import { deriveCanInterruptRunningThread, derivePhase } from "../session-logic";
import { useProject, useProjects, useQuietThreadShell } from "../state/entities";
import { threadEnvironment, useEnvironmentThread } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { buildThreadRouteParams } from "../threadRoutes";
import { cn } from "../lib/utils";
import { type PendingQuickChatMessage, quickChatMessages } from "./quickChatMessages";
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
  const { threadRef, projectRef, draft: text, linkNotice } = useQuickChatStore();
  const project = useProject(projectRef);
  const shell = useQuietThreadShell(threadRef);
  const threadProject = useProject(
    threadRef === null || shell === null
      ? null
      : scopeProjectRef(threadRef.environmentId, shell.projectId),
  );
  const navigate = useNavigate();
  const { send, sending, error: sendError, setError, pending } = useQuickChatSend();
  const error = sendError ?? linkNotice;
  const [picking, setPicking] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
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

  const submit = async () => {
    const message = text.trim();
    if (message === "" || sending) return;
    setQuickChatDraft("");
    setPicking(false);
    if (await send(message)) return;
    if (useQuickChatStore.getState().draft === "") setQuickChatDraft(message);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    if (picking) setPicking(false);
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
  const chosen = threadRef === null ? project : threadProject;
  const projectLabel = chosen === null || chosen.isScratch === true ? "No project" : chosen.title;
  return (
    <div ref={rootRef} className="flex flex-col p-3" onKeyDown={onKeyDown}>
      <div
        className={cn(SURFACE, "drag-region flex items-end gap-2 p-2 **:[textarea]:resize-none")}
      >
        <Textarea
          unstyled
          ref={inputRef}
          rows={1}
          className="min-w-0 flex-1"
          aria-label="Ask T4 Code"
          placeholder={threadRef === null ? "Ask anything…" : "Ask a follow-up…"}
          value={text}
          onChange={(event) => {
            setQuickChatDraft(event.target.value);
            if (error !== null) setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void submit();
          }}
        />
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Project: ${projectLabel}`}
          aria-expanded={picking}
          disabled={threadRef !== null || sending}
          onClick={() => setPicking(!picking)}
        >
          <span className="max-w-40 truncate" dir="auto">
            {projectLabel}
          </span>
          {threadRef === null ? <ChevronDownIcon /> : null}
        </Button>
        <Button
          size="icon-sm"
          aria-label="Send"
          disabled={text.trim() === "" || sending}
          onClick={() => void submit()}
        >
          <ArrowUpIcon />
        </Button>
      </div>
      {picking ? (
        <div className={cn(SURFACE, "mt-2 overflow-hidden")}>
          <ProjectList
            selected={projectRef}
            onPick={(ref) => {
              setQuickChatProject(ref);
              setPicking(false);
              inputRef.current?.focus();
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
