import * as Schema from "effect/Schema";
import { T } from "gt-react";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";

export function useArchivedShelfExpanded() {
  return useLocalStorage("t4code:sidebar:archived-expanded", false, Schema.Boolean);
}

/** Header of the shelf that holds archived project folders, just above Settled. */
export function SidebarArchivedShelfHeader(props: {
  className?: string | undefined;
  count: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <li className={cn("relative mx-0.5 mt-2 h-8 list-none", props.className)}>
      <CollapsibleSectionHeader
        onClick={props.onToggle}
        expanded={props.expanded}
        data-testid="sidebar-archived-shelf-toggle"
        chevronFirst
        accessory={<span className="font-normal tabular-nums">{props.count}</span>}
      >
        <span className="text-2xs font-semibold uppercase tracking-wider">
          <T>Archived</T>
        </span>
      </CollapsibleSectionHeader>
    </li>
  );
}
