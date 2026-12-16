import { ChevronDownIcon } from "lucide-react";
import { useGT } from "gt-react";

import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";

const ALL = "";

/** The Settled header's project picker; `null` lists every project. */
export function SettledProjectFilter(props: {
  projects: readonly SidebarProjectSnapshot[];
  value: string | null;
  onChange: (projectKey: string | null) => void;
}) {
  const gt = useGT();
  const selected = props.projects.find((project) => project.projectKey === props.value);
  return (
    <Menu>
      <MenuTrigger
        aria-label={gt`Filter settled threads by project`}
        data-testid="sidebar-settled-project-filter"
        render={<Button variant="ghost-muted" size="xs" />}
      >
        <span className="max-w-28 truncate">{selected?.displayName ?? gt`All projects`}</span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          value={selected?.projectKey ?? ALL}
          onValueChange={(value: string) => props.onChange(value === ALL ? null : value)}
        >
          <MenuRadioItem value={ALL} closeOnClick>{gt`All projects`}</MenuRadioItem>
          {props.projects.map((project) => (
            <MenuRadioItem key={project.projectKey} value={project.projectKey} closeOnClick>
              <span className="block max-w-56 truncate">{project.displayName}</span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
