import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { TRANSLATION_LANGUAGES, type TranslateResult } from "@t3tools/contracts/translation";
import { useGT } from "gt-react";
import { CopyIcon, LanguagesIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { useStableCallback } from "~/hooks/useStableCallback";
import type { assistantTranslation } from "~/lib/assistantTextSelection";
import ChatMarkdown from "../ChatMarkdown";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";

const failureMessage = (cause: unknown) =>
  cause !== null && typeof cause === "object" && "detail" in cause
    ? String(cause.detail)
    : cause instanceof Error
      ? cause.message
      : String(cause);

/** Translates `text` with every enabled service of the environment and shows the results. */
type SelectionActionPoint = { readonly x: number; readonly y: number };

export function TranslationPopover(props: {
  readonly environmentId: EnvironmentId;
  readonly selection: ReturnType<typeof assistantTranslation>;
  readonly position: SelectionActionPoint;
  readonly onClose: () => void;
}) {
  const { environmentId, selection, onClose } = props;
  const gt = useGT();
  const translate = useStableCallback(
    useAtomCommand(serverEnvironment.translateText, { reportFailure: false }),
  );
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "error"; message: string }
    | { kind: "done"; value: TranslateResult }
  >({ kind: "loading" });
  const panelRef = useRef<HTMLDivElement>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- runs the translation request on the environment's server once per opened popover
  useEffect(() => {
    let cancelled = false;
    void translate({
      environmentId,
      input: { text: selection.text, segmented: !!selection.restore },
    }).then((result) => {
      if (cancelled) return;
      setState(
        result._tag === "Success"
          ? {
              kind: "done",
              value: {
                ...result.value,
                results: result.value.results.map((item) =>
                  item.text && selection.restore
                    ? { ...item, text: selection.restore(item.text) }
                    : item,
                ),
              },
            }
          : { kind: "error", message: failureMessage(squashAtomCommandFailure(result)) },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [environmentId, selection, translate]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes on Escape or a pointer press outside the portal panel
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={gt`Translation`}
      className="dropdown-glass fixed z-50 flex w-[min(40rem,calc(100vw-16px))] flex-col overflow-hidden rounded-lg text-popover-foreground shadow-lg"
      style={{
        // Stays inside the window without measuring: the width is fixed, the height capped.
        left: `max(8px, min(${props.position.x}px, calc(100vw - 40rem - 8px)))`,
        top: Math.max(8, Math.min(props.position.y, window.innerHeight - 160)),
        maxHeight: `calc(100vh - ${Math.max(8, Math.min(props.position.y, window.innerHeight - 160))}px - 8px)`,
      }}
    >
      <div className="flex items-center gap-2 border-b px-3 py-1.5 text-xs text-muted-foreground">
        <LanguagesIcon aria-hidden="true" className="size-3.5" />
        <span className="flex-1">
          {state.kind === "done"
            ? `→ ${TRANSLATION_LANGUAGES[state.value.targetLanguage].label}`
            : gt`Translate`}
        </span>
        <Button size="icon-xs" variant="ghost" aria-label={gt`Close translation`} onClick={onClose}>
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-3 overflow-x-hidden overflow-y-auto px-3 py-2 text-sm wrap-anywhere">
        {state.kind === "loading" ? (
          <p className="text-muted-foreground">{gt`Translating…`}</p>
        ) : state.kind === "error" ? (
          <p className="text-destructive-foreground">{state.message}</p>
        ) : (
          state.value.results.map((result) => (
            <div key={result.serviceId} className="grid grid-cols-1 gap-1">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="flex-1 truncate">{result.name || result.serviceId}</span>
                {result.text !== undefined ? (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={gt`Copy ${{ name: result.name }} translation`}
                    onClick={() => void writeTextToClipboard(result.text ?? "")}
                  >
                    <CopyIcon aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
              {result.text !== undefined ? (
                <ChatMarkdown
                  text={result.text}
                  cwd={undefined}
                  environmentId={environmentId}
                  className="select-text"
                  parseRawHtml={false}
                />
              ) : (
                <p className="text-destructive-foreground text-xs">{result.error}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>,
    document.body,
  );
}
