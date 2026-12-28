/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { useAtomValue } from "@effect/atom-react";
import { formatComposerModelMention } from "@t3tools/client-runtime/composer-model-mentions";
import { formatInlineContextReference } from "@t3tools/client-runtime/composer-editor/inline-context-references";
import {
  resolveProviderSkillsForCwd,
  resolveProviderSlashCommandsForCwd,
} from "@t3tools/client-runtime/providerSkills";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { ProviderDriverKind, type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  environmentContextRecord,
  threadContextRecord,
} from "@t3tools/shared/composerContextReferences";
import { isTriggerAtPromptStart, serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { type ReactNode, type RefObject, useId, useLayoutEffect, useState } from "react";

import {
  clipboardHtmlImageContent,
  shouldHandleComposerAttachmentPaste,
} from "../components/chat/composerAttachmentFiles";
import {
  type ComposerCommandItem,
  ComposerCommandMenu,
  composerSuggestionOptionId,
} from "../components/chat/ComposerCommandMenu";
import { resolveComposerMenuActiveItemId } from "../components/chat/composerMenuHighlight";
import { ComposerSpeechControls } from "../components/chat/ComposerSpeechButton";
import { useComposerMenuItems } from "../components/chat/useComposerMenuItems";
import { useComposerTriggerState } from "../components/chat/useComposerTriggerState";
import { useProviderWorkspaceSnapshotRefresh } from "../components/chat/useProviderWorkspaceSnapshotRefresh";
import {
  ComposerContextActionsContext,
  composerContextRecordsFromDraft,
} from "../components/composerContextPresentation";
import {
  type ComposerPromptEditorHandle,
  ComposerPromptEditorTiptap,
} from "../components/ComposerPromptEditorTiptap";
import { buildPullRequestReferenceContext } from "../components/pullRequest/pullRequestDetail.logic";
import {
  collapseExpandedComposerCursor,
  detectComposerTrigger,
  expandCollapsedComposerCursor,
  extendReplacementRangeForTrailingSpace,
  isComposerMenuShown,
  isPathSuggestionCurrent,
  replaceTextRange,
} from "../composer-logic";
import { useComposerDraftStore } from "../composerDraftStore";
import { useScratchProject } from "../hooks/useScratchProject";
import { useEnvironmentSettings } from "../hooks/useSettings";
import { useStableCallback } from "../hooks/useStableCallback";
import { useTheme } from "../hooks/useTheme";
import {
  environmentContextReference,
  reviewCommentContextReference,
  threadContextReference,
} from "../lib/composerContextRecords";
import { type AppModelOption, getAppModelOptionsForInstance } from "../modelSelection";
import { providerInstanceEntriesFor } from "../providerInstances";
import { useDictationShortcut } from "../speech/useDictationShortcut";
import { useEnvironmentSpeechInput } from "../speech/useEnvironmentSpeechInput";
import { readThreadShell, useQuietThreadShell } from "../state/entities";
import { useLinkedEnvironments } from "../state/peerLinks";
import { environmentServerConfigsAtom, primaryServerKeybindingsAtom } from "../state/server";
import type { QuickChatContexts } from "./quickChatContexts";
import { setQuickChatDraft, useQuickChatStore } from "./quickChatStore";
import { newQuickChatDefaults, readStickySelection } from "./quickChatTarget";

const NO_ITEMS: ReadonlyArray<never> = [];
const SPEECH_OWNER = "t4code:quick-chat";

export interface QuickChatInputParts {
  readonly editor: ReactNode;
  readonly speechControls: ReactNode;
  /** The `@`, `/`, `$` and `#` list, null while closed. */
  readonly menu: ReactNode;
  /** Dictation holds the text until its transcript is in. */
  readonly blocksSubmission: boolean;
}

/**
 * The composer's own editor, suggestion list and dictation, without its draft store: the box has one
 * draft, and its chat may not exist yet. The caller lays the parts out.
 */
export function QuickChatInput(props: {
  readonly environmentId: EnvironmentId;
  readonly project: EnvironmentProject | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly editorRef: RefObject<ComposerPromptEditorHandle | null>;
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly onSubmit: () => void;
  readonly onFiles: (files: ReadonlyArray<File>) => void;
  readonly onEdit: () => void;
  readonly children: (parts: QuickChatInputParts) => ReactNode;
}) {
  const { environmentId, project, threadRef, editorRef } = props;
  const text = useQuickChatStore((state) => state.draft);
  const contexts = useQuickChatStore((state) => state.contexts);
  const shell = useQuietThreadShell(threadRef);
  const config = useAtomValue(environmentServerConfigsAtom).get(environmentId);
  const settings = useEnvironmentSettings(environmentId);
  const sticky = useComposerDraftStore(readStickySelection);
  const { scratchWorkspaceRootFor } = useScratchProject();
  const { resolvedTheme } = useTheme();
  const cwd =
    shell?.worktreePath ?? project?.workspaceRoot ?? scratchWorkspaceRootFor(environmentId);

  const selection =
    shell?.modelSelection ??
    (config ? newQuickChatDefaults(config, project, sticky).modelSelection : null);
  const provider = config?.providers.find((entry) => entry.instanceId === selection?.instanceId);
  const skills = provider ? resolveProviderSkillsForCwd(provider, cwd) : NO_ITEMS;
  const slashCommands = provider ? resolveProviderSlashCommandsForCwd(provider, cwd) : NO_ITEMS;
  const { refresh, scanning } = useProviderWorkspaceSnapshotRefresh({
    environmentId,
    gitCwd: cwd,
    instanceId: provider?.instanceId,
  });
  const instanceEntries = config
    ? providerInstanceEntriesFor(config.providers, config.settings, project?.id ?? null)
    : NO_ITEMS;
  const modelOptionsByInstance = new Map<ProviderInstanceId, ReadonlyArray<AppModelOption>>(
    instanceEntries.map((entry) => [
      entry.instanceId,
      getAppModelOptionsForInstance(settings, entry, null),
    ]),
  );

  // A cursor belongs to the text it was set for; text set from outside puts it at the end.
  const [caret, setCaret] = useState({ text, cursor: text.length });
  const cursor =
    caret.text === text ? caret.cursor : collapseExpandedComposerCursor(text, text.length);
  const triggerState = useComposerTriggerState(() => null);
  const trigger =
    triggerState.trigger !== null && triggerState.trigger.rangeEnd <= text.length
      ? triggerState.trigger
      : null;
  const [highlight, setHighlight] = useState<{ id: string | null; key: string | null }>({
    id: null,
    key: null,
  });
  const listId = `${useId()}-quick-chat-suggestions`;
  const linkedEnvironments = useLinkedEnvironments(environmentId);
  const menu = useComposerMenuItems({
    composerTrigger: trigger,
    environmentId,
    linkedEnvironments,
    gitCwd: cwd,
    activeThreadId: threadRef?.threadId ?? null,
    pullRequestProjectId: project?.id ?? null,
    pullRequestRepository: null,
    threadPullRequests: shell?.pullRequests,
    sideChatAvailable: false,
    sideChatDisabledReason: null,
    freshSessionAvailable: false,
    forkAvailable: false,
    secretAvailable: false,
    compactSlashCommandAvailable: false,
    slashCommandAtPromptStart:
      trigger?.kind === "slash-command" && isTriggerAtPromptStart(text, trigger),
    selectedProvider: provider?.driver ?? ProviderDriverKind.make("claudeAgent"),
    selectedProviderSkills: skills,
    selectedProviderSlashCommands: slashCommands,
    showSkillsInSlashMenu: settings.showSkillsInSlashMenu,
    workspaceSkillsScanning: scanning,
    questionAttachmentTarget: null,
    modelMentions: { instanceEntries, modelOptionsByInstance },
  });
  // The app's own commands (/model, /wrapped) act on the main window.
  const items = menu.items.filter((item) => item.type !== "slash-command");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- search results from the server decide whether text typed past a space is still a name
  useLayoutEffect(() => {
    if (menu.settledTrigger !== trigger) triggerState.settleTrigger(trigger, menu.settledTrigger);
  });

  const readSnapshot = () => {
    const snapshot = editorRef.current?.readSnapshot();
    return snapshot ?? { value: text, expandedCursor: text.length };
  };
  /** Replaces a range of the live text; the caret ends up after it, or at `selected`. */
  const replaceRange = (
    start: number,
    end: number,
    replacement: string,
    selected?: { start: number; end: number },
  ) => {
    const next = replaceTextRange(readSnapshot().value, start, end, replacement);
    const nextCursor = collapseExpandedComposerCursor(next.text, selected?.start ?? next.cursor);
    if (selected) editorRef.current?.requestSelectionRange(next.text, selected);
    setQuickChatDraft(next.text);
    setCaret({ text: next.text, cursor: nextCursor });
    triggerState.setTrigger(
      detectComposerTrigger(next.text, expandCollapsedComposerCursor(next.text, nextCursor)),
    );
    if (!selected) requestAnimationFrame(() => editorRef.current?.focusAt(nextCursor));
  };

  const speech = useEnvironmentSpeechInput({
    environmentId,
    projectId: project?.id ?? null,
    projectName: project?.title,
    ownerKey: SPEECH_OWNER,
    label: "Quick chat",
    allowDraftEdits: true,
    readsActivity: false,
    offerSetup: false,
    inlineSetup: true,
    waitForDraft: (signal) => editorRef.current?.waitForComposition(signal),
    readDraft: () => {
      const { value, expandedCursor } = readSnapshot();
      return {
        text: value,
        selection: editorRef.current?.readSelectionRange() ?? {
          start: expandedCursor,
          end: expandedCursor,
        },
      };
    },
    commitDraft: (next, selected) => replaceRange(0, readSnapshot().value.length, next, selected),
  });
  const menuOpen = !speech.freezesEditor && isComposerMenuShown(trigger, items.length);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const shortcutLabel = useDictationShortcut({
    keybindings,
    speech,
    menuOpen,
    disabled: false,
    terminalOpen: false,
    modelPickerOpen: false,
    targetRef: props.formRef,
  });

  const searchKey = trigger ? `${trigger.kind}:${trigger.query.trim().toLowerCase()}` : null;
  const activeId = resolveComposerMenuActiveItemId({
    items,
    highlightedItemId: highlight.id,
    currentSearchKey: searchKey,
    highlightedSearchKey: highlight.key,
  });
  const onHighlight = useStableCallback((id: string | null) =>
    setHighlight({ id, key: searchKey }),
  );
  const onDismiss = useStableCallback(() => triggerState.dismissTrigger(trigger));
  const addContext = <K extends keyof QuickChatContexts>(
    kind: K,
    record: QuickChatContexts[K][number],
  ) =>
    useQuickChatStore.setState((state) => ({
      contexts: { ...state.contexts, [kind]: [...state.contexts[kind], record] },
    }));

  const onSelect = useStableCallback((item: ComposerCommandItem) => {
    const { value, expandedCursor } = readSnapshot();
    const active = triggerState.resolveTrigger(value, expandedCursor);
    if (active === null) return;
    let replacement: string;
    switch (item.type) {
      case "path":
        if (!isPathSuggestionCurrent(item.searchTarget, active, environmentId, cwd)) return;
        replacement = serializeComposerFileLink(item.path);
        break;
      case "provider-slash-command":
        replacement = `/${item.command.name}`;
        break;
      case "skill":
        replacement = `$${item.skill.name}`;
        break;
      case "model":
        replacement = formatComposerModelMention(item.instanceId, item.model);
        break;
      case "thread": {
        const mentioned = readThreadShell(item.thread);
        if (mentioned === null) return;
        const record = threadContextRecord(item.thread, mentioned.title);
        addContext("threads", record);
        replacement = formatInlineContextReference(threadContextReference(record));
        break;
      }
      case "environment": {
        const record = environmentContextRecord(item.environmentId, item.label);
        addContext("environments", record);
        replacement = formatInlineContextReference(environmentContextReference(record));
        break;
      }
      case "pull-request": {
        const comment = buildPullRequestReferenceContext(item.pullRequest);
        addContext("pullRequests", comment);
        replacement = formatInlineContextReference(reviewCommentContextReference(comment));
        break;
      }
      case "slash-command":
        return;
    }
    const inserted = `${replacement} `;
    const end = extendReplacementRangeForTrailingSpace(value, active.rangeEnd, inserted);
    replaceRange(active.rangeStart, end, inserted);
    setHighlight({ id: null, key: null });
  });

  const onCommandKeyDown = (key: string, event: KeyboardEvent): boolean => {
    if (event.isComposing) return false;
    if (key === "Escape" && speech.blocksSubmission) {
      speech.cancel();
      return true;
    }
    if (menuOpen) {
      const index = items.findIndex((item) => item.id === activeId);
      if ((key === "ArrowDown" || key === "ArrowUp") && items.length > 0) {
        const step = key === "ArrowDown" ? 1 : -1;
        onHighlight(items[(index + step + items.length) % items.length]!.id);
        return true;
      }
      if ((key === "Enter" || key === "Tab") && !event.shiftKey && items[index]) {
        onSelect(items[index]);
        return true;
      }
      if (key === "Escape") {
        onDismiss();
        return true;
      }
    }
    if (key !== "Enter" || event.shiftKey) return false;
    if (speech.blocksSubmission) void speech.stop();
    else props.onSubmit();
    return true;
  };

  const contextRecords = composerContextRecordsFromDraft({
    terminalContexts: [],
    threadContexts: contexts.threads,
    environmentContexts: contexts.environments,
    reviewComments: contexts.pullRequests,
    environmentId,
  });
  const download = speech.state.phase === "idle" ? speech.download : undefined;
  return props.children({
    blocksSubmission: speech.blocksSubmission,
    editor: (
      <ComposerContextActionsContext
        value={{
          environmentId,
          cwd: cwd ?? undefined,
          projectId: project?.id,
          expandImage: () => {},
          expandVideo: () => {},
          openFile: () => {},
          openMention: () => {},
          openPullRequest: () => {},
        }}
      >
        <ComposerPromptEditorTiptap
          draftKey={SPEECH_OWNER}
          ariaLabel="Ask T4 Code"
          suggestionListId={listId}
          activeSuggestionId={
            menuOpen && activeId !== null ? composerSuggestionOptionId(listId, activeId) : undefined
          }
          editorRef={editorRef}
          value={text}
          cursor={cursor}
          contextRecords={contextRecords}
          skills={skills}
          disabled={speech.freezesEditor}
          className="max-h-40 min-h-0"
          placeholder={threadRef === null ? "Ask anything…" : "Ask a follow-up…"}
          isPathQueryActive={() => menuOpen && trigger?.kind === "path"}
          onChange={(value, nextCursor, expandedCursor, besideMention, _contextIds, changed) => {
            setCaret({ text: value, cursor: nextCursor });
            if (!changed) {
              triggerState.followCaret(value, expandedCursor, besideMention);
              return;
            }
            refresh();
            setQuickChatDraft(value);
            triggerState.editTrigger(value, expandedCursor, besideMention);
            props.onEdit();
          }}
          onCommandKeyDown={onCommandKeyDown}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files);
            const attaches = shouldHandleComposerAttachmentPaste({
              files,
              plainText: event.clipboardData.getData("text/plain"),
              htmlIsOnlyImage:
                clipboardHtmlImageContent(event.clipboardData.getData("text/html")) ===
                "only-image",
            });
            if (!attaches) return;
            event.preventDefault();
            props.onFiles(files);
          }}
        />
      </ComposerContextActionsContext>
    ),
    speechControls:
      speech.available || speech.busyElsewhere || download || speech.state.phase !== "idle" ? (
        <ComposerSpeechControls
          state={speech.state}
          download={download}
          shortcutLabel={shortcutLabel}
          disabled={speech.busyElsewhere}
          onStart={() => void speech.start()}
          onPrewarm={speech.prewarm}
          onStop={() => void speech.stop()}
          onCancel={() => speech.cancel()}
          onSkipPostProcessing={() => speech.skipPostProcessing()}
        />
      ) : null,
    menu: menuOpen ? (
      <ComposerCommandMenu
        listId={listId}
        composerFormRef={props.formRef}
        items={items}
        resolvedTheme={resolvedTheme}
        isLoading={menu.isLoading}
        triggerKind={trigger?.kind ?? null}
        emptyStateText={menu.emptyState}
        activeItemId={activeId}
        onHighlightedItemChange={onHighlight}
        onSelect={onSelect}
        onDismiss={onDismiss}
      />
    ) : null,
  });
}
