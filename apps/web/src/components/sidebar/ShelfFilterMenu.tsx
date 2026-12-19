import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";

const ALL = "";

export interface ShelfFilterOption {
  readonly value: string;
  readonly label: ReactNode;
}

/**
 * A shelf header's icon stack and count as a menu trigger that picks one entry (`null` lists
 * them all), the way the Settled shelf's count picks a project.
 */
export function ShelfFilterMenu(props: {
  ariaLabel: string;
  testId: string;
  allLabel: string;
  options: readonly ShelfFilterOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  children: ReactNode;
}) {
  return (
    <Menu>
      <MenuTrigger
        aria-label={props.ariaLabel}
        data-testid={props.testId}
        render={<Button variant="ghost-muted" size="xs" className="-ms-1 min-w-0" />}
      >
        {props.children}
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup
          value={props.value ?? ALL}
          onValueChange={(value: string) => props.onChange(value === ALL ? null : value)}
        >
          <MenuRadioItem value={ALL} closeOnClick>
            {props.allLabel}
          </MenuRadioItem>
          {props.options.map((option) => (
            <MenuRadioItem key={option.value} value={option.value} closeOnClick>
              {option.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
