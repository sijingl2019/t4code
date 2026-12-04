import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { OlderSettledScope } from "@t3tools/client-runtime/state/threads";
import { ChevronDownIcon } from "lucide-react";
import { part, plural, useGT } from "gt-react";

import { cn } from "~/lib/utils";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../../state/olderSettledShelf";
import { SETTLED_FOLDER_PAGE_COUNT } from "./settledFolders";

/**
 * One settled project folder's "Show more" row. It also holds the folder's older pages, so it
 * stays mounted while the shelf is open, with or without a row to show.
 */
export function SettledFolderMore(props: {
  folderRow: string;
  className: string;
  /** The folder's projects that have threads older than the shell's cut. */
  scopes: ReadonlyArray<OlderSettledScope>;
  /** Every settled thread of the folder this client holds. */
  threads: readonly EnvironmentThreadShell[];
  collapsed: boolean;
  visibleCount: number;
  hiddenCount: number;
  canShowLess: boolean;
  onShowMore: () => void;
  onShowLess: () => void;
}) {
  const gt = useGT();
  const { hiddenCount } = props;
  const older = useOlderSettledShelf({
    scopes: props.scopes,
    expanded: !props.collapsed,
    visibleCount: props.visibleCount,
  });
  useOlderSettledShelfGrowth(older, props.threads.filter(older.isListed));
  if (props.collapsed || (hiddenCount === 0 && !props.canShowLess)) return null;
  const next = Math.min(hiddenCount, SETTLED_FOLDER_PAGE_COUNT);
  return (
    <li className="list-none ps-6.5">
      <button
        type="button"
        data-sidebar-row={`${props.folderRow}:more`}
        data-sidebar-parent={props.folderRow}
        aria-disabled={hiddenCount > 0 && older.loading}
        onClick={() => {
          if (hiddenCount === 0) {
            props.onShowLess();
            return;
          }
          if (older.loading) return;
          older.retry();
          props.onShowMore();
        }}
        className={props.className}
      >
        <ChevronDownIcon
          aria-hidden
          className={cn("size-4 shrink-0", hiddenCount === 0 && "rotate-180")}
        />
        {hiddenCount === 0
          ? gt`Show less`
          : older.loading
            ? gt`Loading`
            : older.failed
              ? gt`Could not load older threads. Retry`
              : gt`${plural(
                  { count: next },
                  {
                    one: part`Show ${{ count: next }} more`,
                    other: part`Show ${{ count: next }} more`,
                  },
                )}`}
      </button>
    </li>
  );
}
