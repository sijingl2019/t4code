/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { MessageTranslation } from "@t3tools/contracts/translation";
import { LanguagesIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { setAutoTranslate, useAutoTranslate } from "~/lib/autoTranslate";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Switch } from "../ui/switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, ComposerControlIcon, type ComposerControlSize } from "./ComposerControl";
import { MessageCopyButton } from "./MessageCopyButton";

/** The composer's switch; hidden until the environment has an enabled translation service. */
export function ComposerTranslateToggle(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly size: ComposerControlSize;
}) {
  const { environmentId, threadId, size } = props;
  const on = useAutoTranslate(environmentId, threadId);
  if (on === null || threadId === null) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ComposerControl size={size} render={<label />}>
            <ComposerControlIcon icon={LanguagesIcon} size={size} />
            <Switch
              size="sm"
              aria-label="Translate to English before sending to the agent"
              checked={on}
              onCheckedChange={(next) => setAutoTranslate(environmentId, threadId, next)}
            />
          </ComposerControl>
        }
      />
      <TooltipPopup side="top">
        {on
          ? "Auto-translate is on: the agent gets your message in English"
          : "Auto-translate is off: the agent gets your message as written"}
      </TooltipPopup>
    </Tooltip>
  );
}

/** Shows what the agent got for a message that was sent with auto-translate on. */
export function MessageTranslationButton(props: {
  readonly environmentId: EnvironmentId;
  readonly messageId: MessageId;
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            aria-label="View translation"
            title="View translation"
          />
        }
      >
        <LanguagesIcon className="size-3" />
      </PopoverTrigger>
      <PopoverPopup aria-label="Translation" align="end" padding="compact" width="lg">
        <MessageTranslationDetails {...props} />
      </PopoverPopup>
    </Popover>
  );
}

function MessageTranslationDetails(props: {
  readonly environmentId: EnvironmentId;
  readonly messageId: MessageId;
}) {
  const { environmentId, messageId } = props;
  const read = useStableCallback(
    useAtomCommand(serverEnvironment.readMessageTranslation, { reportFailure: false }),
  );
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "error"; message: string }
    | { kind: "done"; value: MessageTranslation | null }
  >({ kind: "loading" });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the stored translation from the server each time the popover opens
  useEffect(() => {
    let cancelled = false;
    void read({ environmentId, input: { messageId } }).then((result) => {
      if (cancelled) return;
      if (result._tag === "Success") {
        setState({ kind: "done", value: result.value });
        return;
      }
      const cause = squashAtomCommandFailure(result);
      setState({
        kind: "error",
        message: cause instanceof Error ? cause.message : String(cause),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [environmentId, messageId, read]);

  if (state.kind === "loading") return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (state.kind === "error") {
    return <p className="text-sm text-destructive-foreground">{state.message}</p>;
  }
  const { value } = state;
  if (value === null) {
    return (
      <p className="text-sm text-muted-foreground">
        Not translated yet. This happens when the agent gets the message.
      </p>
    );
  }
  if (value.error !== null) {
    return (
      <div className="grid gap-1 text-sm">
        <p>Translation failed, so the agent got your original message.</p>
        <p className="whitespace-pre-wrap wrap-anywhere text-xs text-muted-foreground">
          {value.error}
        </p>
      </div>
    );
  }
  if (value.text === null) {
    return (
      <p className="text-sm text-muted-foreground">Already in English; sent to the agent as is.</p>
    );
  }
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="flex-1 truncate">Sent to the agent · {value.service}</span>
        <MessageCopyButton text={value.text} label="Copy translation" variant="ghost" />
      </div>
      <p className="max-h-80 overflow-y-auto whitespace-pre-wrap wrap-anywhere text-sm select-text">
        {value.text}
      </p>
    </div>
  );
}
