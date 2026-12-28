import type {
  EnvironmentContextRecord,
  ThreadContextRecord,
} from "@t3tools/contracts/composerContext";
import {
  collectComposerContextReferences,
  replaceComposerContextReferences,
} from "@t3tools/shared/composerContextReferences";

import { buildMessageContext, reviewCommentContextId } from "../lib/composerContextRecords";
import type { ReviewCommentContext } from "../reviewCommentContext";

/** What the chips in the box point at. Removed chips stay, so undo finds them; sending drops them. */
export interface QuickChatContexts {
  readonly threads: ReadonlyArray<ThreadContextRecord>;
  readonly environments: ReadonlyArray<EnvironmentContextRecord>;
  readonly pullRequests: ReadonlyArray<ReviewCommentContext>;
}

export const NO_QUICK_CHAT_CONTEXTS: QuickChatContexts = {
  threads: [],
  environments: [],
  pullRequests: [],
};

/** The records of the chips still in `text`. */
export function quickChatMessageContext(text: string, contexts: QuickChatContexts) {
  const used = new Set<string>(
    collectComposerContextReferences(text).map((reference) => reference.contextId),
  );
  return buildMessageContext({
    terminalContexts: [],
    previewAnnotations: [],
    threadContexts: contexts.threads.filter((record) => used.has(record.contextId)),
    environmentContexts: contexts.environments.filter((record) => used.has(record.contextId)),
    reviewComments: contexts.pullRequests.filter((comment) =>
      used.has(reviewCommentContextId(comment.id)),
    ),
  });
}

/** Sent text with each chip as its name. */
export const quickChatDisplayText = (text: string): string =>
  replaceComposerContextReferences(text, (reference) => `@${reference.label}`);
