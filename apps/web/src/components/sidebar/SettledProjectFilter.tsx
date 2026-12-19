import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { PlusIcon } from "lucide-react";
import { useGT } from "gt-react";

import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";

const ALL = "";
const STACKED_ICONS = 2;

/**
 * The Settled header's count; clicking it picks a project (`null` lists every project). The icon
 * before the count is the picked project's, or the first two projects stacked with a "+" for more.
 */
export function SettledProjectFilter(props: {
  projects: readonly SidebarProjectSnapshot[];
  value: string | null;
  count: number;
  onChange: (projectKey: string | null) => void;
}) {
  const gt = useGT();
  const selected = props.projects.find((project) => project.projectKey === props.value);
  const stacked = selected ? [selected] : props.projects.slice(0, STACKED_ICONS);
  const hasMore = !selected && props.projects.length > STACKED_ICONS;
  return (
    <Menu>
      <MenuTrigger
        aria-label={gt`Filter settled threads by project`}
        data-testid="sidebar-settled-project-filter"
        render={<Button variant="ghost-muted" size="xs" className="me-1" />}
      >
        <span aria-hidden className="flex items-center -space-x-1">
          {stacked.map((project) => (
            <ProjectFavicon
              key={project.projectKey}
              project={project}
              fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
              className="size-4 shrink-0 rounded-sm ring-2 ring-sidebar"
            />
          ))}
          {hasMore ? (
            <span className="relative flex size-4 shrink-0 items-center justify-center rounded-sm bg-sidebar-row-hover ring-2 ring-sidebar">
              <PlusIcon className="size-3" />
            </span>
          ) : null}
        </span>
        <span className="text-xs font-medium tabular-nums">{props.count}</span>
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          value={selected?.projectKey ?? ALL}
          onValueChange={(value: string) => props.onChange(value === ALL ? null : value)}
        >
          <MenuRadioItem value={ALL} closeOnClick>{gt`All projects`}</MenuRadioItem>
          {props.projects.map((project) => (
            <MenuRadioItem key={project.projectKey} value={project.projectKey} closeOnClick>
              <span className="flex max-w-56 items-center gap-2">
                <ProjectFavicon
                  project={project}
                  fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                  className="size-4 shrink-0"
                />
                <span className="truncate">{project.displayName}</span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
