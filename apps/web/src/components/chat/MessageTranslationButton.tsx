import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  comparisonAtom,
  toggleComparison,
  type MessageComparison,
  translatedTree,
} from "@t3tools/client-runtime/translation-comparison";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { TRANSLATION_LANGUAGES } from "@t3tools/contracts/translation";
import { serializeRenderedMarkdownFragment } from "@t3tools/shared/markdownClipboard";
import { useGT } from "gt-react";
import { ChevronUpIcon, ChevronDownIcon, LanguagesIcon, Undo2Icon, CopyIcon } from "lucide-react";
import { use, useRef, useState } from "react";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { serverEnvironment } from "../../state/server";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";

import { SharedTooltipTrigger } from "../ui/shared-tooltip";

type Props = { text: string; environmentId: EnvironmentId };

export function MessageTranslationButton({
  text,
  environmentId,
  messageKey,
}: Props & { messageKey: string }) {
  const registry = use(RegistryContext);
  const open = useAtomValue(comparisonAtom(messageKey)) !== null;
  const gt = useGT();
  const label = open ? gt`Restore original` : gt`Translate`;
  const Icon = open ? Undo2Icon : LanguagesIcon;
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          size="xs"
          variant="ghost-muted"
          aria-label={label}
          aria-pressed={open}
          onClick={() =>
            toggleComparison(
              registry,
              serverEnvironment.translateText,
              environmentId,
              messageKey,
              text,
            )
          }
        />
      }
    >
      <Icon className="size-3" />
    </SharedTooltipTrigger>
  );
}

export function ComparisonPanel({
  text,
  environmentId,
  comparison,
}: Props & { comparison: MessageComparison }) {
  const gt = useGT();
  const { source, result, error } = comparison;
  const groups = [...new Set(source.rows.map((row) => row.group))];
  const [serviceIndex, setServiceIndex] = useState(0);
  const [active, setActive] = useState(-1);
  const panes = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const service = result?.services[serviceIndex];
  const translated = service && !service.error ? translatedTree(source, service.lines) : undefined;
  function select(index: number, clicked?: Element) {
    const root = panes.current;
    if (!root || !groups.length) return;
    const next = (index + groups.length) % groups.length;
    setActive(next);
    for (const node of root.querySelectorAll("[data-selected-pair]"))
      node.removeAttribute("data-selected-pair");
    for (const pane of root.children) {
      const nodes = pane.querySelectorAll('[data-pair="' + groups[next] + '"]');
      for (const node of nodes) node.setAttribute("data-selected-pair", "");
      if (!clicked || !pane.contains(clicked))
        nodes[0]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  return (
    <>
      <div className="flex items-center gap-2 border-b py-1.5 text-xs text-muted-foreground">
        <LanguagesIcon className="size-4 text-muted-foreground" />
        {gt`Translation`}
        <div className="ms-auto flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
          {active + 1} / {groups.length}
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Previous`}
            disabled={!translated || !groups.length}
            onClick={() => select(active < 0 ? groups.length - 1 : active - 1)}
          >
            <ChevronUpIcon />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Next`}
            disabled={!translated || !groups.length}
            onClick={() => select(active + 1)}
          >
            <ChevronDownIcon />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 divide-x border-b bg-muted/30 text-xs font-medium">
        <div className="flex items-center px-4 py-2">{gt`Source`}</div>
        <div className="flex min-w-0 items-center gap-2 overflow-x-auto px-3 py-1">
          <span className="truncate">
            {result?.target ? TRANSLATION_LANGUAGES[result.target].label : gt`Translation`}
          </span>
          {result?.services.map((item, i) => (
            <Button
              key={item.serviceId}
              size="xs"
              variant={i === serviceIndex ? "secondary" : "ghost"}
              onClick={() => {
                setServiceIndex(i);
                setActive(-1);
                for (const node of panes.current?.querySelectorAll("[data-selected-pair]") ?? [])
                  node.removeAttribute("data-selected-pair");
              }}
            >
              {item.name || item.serviceId}
            </Button>
          ))}
          {translated && (
            <div className="ms-auto">
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Copy message`}
                onClick={() => {
                  if (right.current)
                    void writeTextToClipboard(serializeRenderedMarkdownFragment(right.current));
                }}
              >
                <CopyIcon />
              </Button>
            </div>
          )}
        </div>
      </div>
      <div
        ref={panes}
        className="grid max-h-[65dvh] grid-cols-2 grid-rows-1 divide-x overflow-hidden text-sm [&_[data-pair]]:cursor-pointer [&_[data-pair]]:rounded-sm [&_[data-pair]:hover]:bg-accent [&_[data-selected-pair]]:bg-primary/20 [&_[data-selected-pair]]:ring-inset [&_[data-selected-pair]]:ring-1 [&_[data-selected-pair]]:ring-primary/30"
        onClick={(event) => {
          if (!translated || event.currentTarget.ownerDocument.getSelection()?.toString()) return;
          const node = (event.target as Element).closest<HTMLElement>("[data-pair]");
          if (node) select(groups.indexOf(Number(node.dataset.pair)), node);
        }}
      >
        <div className="min-h-0 overflow-auto px-3 py-2">
          <ChatMarkdown
            text={text}
            tree={source.tree}
            cwd={undefined}
            environmentId={environmentId}
          />
        </div>
        <div ref={right} className="min-h-0 overflow-auto px-3 py-2">
          {translated ? (
            <ChatMarkdown
              text={text}
              tree={translated}
              cwd={undefined}
              environmentId={environmentId}
            />
          ) : (
            <p className="text-muted-foreground">{error || service?.error || gt`Translating…`}</p>
          )}
        </div>
      </div>
    </>
  );
}
