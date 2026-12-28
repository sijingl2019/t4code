/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { PaperclipIcon, XIcon } from "lucide-react";

import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import type { QuickChatFile } from "./quickChatFiles";

/** The files the next message takes along. */
export function QuickChatFileList(props: {
  readonly files: ReadonlyArray<QuickChatFile>;
  readonly preparing: boolean;
  readonly onRemove: (file: QuickChatFile) => void;
}) {
  return (
    <ul className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto" aria-label="Attached files">
      {props.files.map((file) => (
        <li
          key={file.id}
          className="flex h-9 min-w-0 items-center gap-2 overflow-hidden rounded-lg border border-border/70 bg-background/60 pe-1 text-xs"
        >
          {file.type === "image" ? (
            <img src={file.previewUrl} alt="" className="size-9 shrink-0 object-cover" />
          ) : (
            <PaperclipIcon className="ms-2 size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="max-w-40 truncate" dir="auto">
            {file.name}
          </span>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={`Remove ${file.name}`}
            onClick={() => props.onRemove(file)}
          >
            <XIcon />
          </Button>
        </li>
      ))}
      {props.preparing ? (
        <li className="flex h-9 items-center px-2" aria-label="Preparing files">
          <Spinner size="sm" />
        </li>
      ) : null}
    </ul>
  );
}
