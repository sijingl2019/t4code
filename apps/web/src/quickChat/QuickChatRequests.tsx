/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import {
  buildPendingUserInputAnswers,
  isPendingUserInputOptionSelected,
  type PendingUserInputDraftAnswer,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
} from "@t3tools/client-runtime/state/pending-user-input";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  PUSH_HOOKS_APPROVAL_QUESTION,
  type ThreadPendingApproval,
  type ThreadPendingUserInput,
} from "@t3tools/client-runtime/state/thread-requests";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useMessages } from "gt-react";
import { useState } from "react";

import { ApprovalText } from "../components/chat/ApprovalText";
import { ComposerPendingApprovalActions } from "../components/chat/ComposerPendingApprovalActions";
import { PushHooksApprovalDetails } from "../components/chat/PushHooksApprovalDetails";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";

/** Runs one answer at a time; the request leaves the thread once the server took it. */
function useAnswer() {
  const m = useMessages();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answer = async <R extends { readonly _tag: string }>(run: () => Promise<R>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await run();
    setBusy(false);
    return result;
  };
  const report = (failure: unknown) =>
    setError(thrownErrorMessage(failure, m) ?? "Could not send your answer.");
  return { busy, error, answer, report };
}

export function QuickChatApproval(props: {
  readonly threadRef: ScopedThreadRef;
  readonly approval: ThreadPendingApproval;
}) {
  const { threadRef, approval } = props;
  const m = useMessages();
  const respond = useOrchestrationCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const { busy, error, answer, report } = useAnswer();
  return (
    <section aria-label="Approval needed" className="rounded-lg border border-border p-3 text-xs">
      <p className="mb-2 font-medium">Approval needed</p>
      {approval.pushHooks ? (
        <>
          <p className="mb-1">{m(PUSH_HOOKS_APPROVAL_QUESTION)}</p>
          <PushHooksApprovalDetails pushHooks={approval.pushHooks} />
        </>
      ) : (
        <ApprovalText text={approval.detail || approval.requestKind} />
      )}
      {approval.reason ? <p className="mt-2 text-muted-foreground">{approval.reason}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <ComposerPendingApprovalActions
          environmentId={threadRef.environmentId}
          requestId={approval.requestId}
          isResponding={busy}
          canRespond={approval.responseCapability === "live"}
          options={approval.options}
          onRespondToApproval={async (requestId, decision) => {
            const result = await answer(() =>
              respond({
                environmentId: threadRef.environmentId,
                input: { threadId: threadRef.threadId, requestId, decision },
              }),
            );
            if (result?._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              report(squashAtomCommandFailure(result));
            }
          }}
        />
      </div>
      {error === null ? null : (
        <p role="alert" className="mt-2 text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

/** Mount it keyed by the request, so a new question starts without the last one's answers. */
export function QuickChatQuestions(props: {
  readonly threadRef: ScopedThreadRef;
  readonly request: ThreadPendingUserInput;
}) {
  const { threadRef, request } = props;
  const respond = useOrchestrationCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const { busy, error, answer, report } = useAnswer();
  const [drafts, setDrafts] = useState<Record<string, PendingUserInputDraftAnswer>>({});
  const answers = buildPendingUserInputAnswers(request.questions, drafts);
  const canRespond = request.responseCapability !== "not_resumable";
  const submit = async () => {
    if (answers === null) return;
    const result = await answer(() =>
      respond({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, requestId: request.requestId, answers },
      }),
    );
    if (result?._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      report(squashAtomCommandFailure(result));
    }
  };
  return (
    <section
      aria-label="The agent has a question"
      className="flex flex-col gap-3 rounded-lg border border-border p-3 text-sm"
    >
      {request.questions.map((question) => {
        const draft = drafts[question.id];
        return (
          <div key={question.id} className="flex flex-col gap-2">
            <p className="font-medium wrap-anywhere">{question.question}</p>
            <div className="flex flex-wrap gap-2">
              {question.options.map((option) => {
                const value = option.value ?? option.label;
                const selected = isPendingUserInputOptionSelected(question, draft, value);
                return (
                  <Button
                    key={value}
                    size="sm-multiline"
                    variant={selected ? "default" : "outline"}
                    aria-pressed={selected}
                    title={option.description}
                    disabled={busy || !canRespond}
                    onClick={() =>
                      setDrafts({
                        ...drafts,
                        [question.id]: togglePendingUserInputOptionSelection(
                          question,
                          draft,
                          value,
                        ),
                      })
                    }
                  >
                    {option.label}
                  </Button>
                );
              })}
            </div>
            {question.allowCustomAnswer === false ? null : (
              <Input
                aria-label={`Your answer to: ${question.question}`}
                placeholder="Or type your answer"
                value={draft?.customAnswer ?? ""}
                disabled={busy || !canRespond}
                onChange={(event) =>
                  setDrafts({
                    ...drafts,
                    [question.id]: setPendingUserInputCustomAnswer(
                      question,
                      draft,
                      event.target.value,
                    ),
                  })
                }
              />
            )}
          </div>
        );
      })}
      <div>
        <Button size="sm" disabled={answers === null || busy || !canRespond} onClick={submit}>
          Answer
        </Button>
      </div>
      {error === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
