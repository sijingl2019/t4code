import type { ReactNode } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ContextChipLabel } from "../ContextChip";
import { WorkspaceEntryIcon } from "./WorkspaceEntryIcon";
import { BotMentionChipContent, mayBeBotHome } from "../../bots/BotMentionChipContent"; // t4code

export function FileTagChipContent(props: {
  icon?: ReactNode;
  path: string;
  label: string;
  theme: "light" | "dark";
  environmentId?: EnvironmentId | null | undefined;
  cwd?: string | undefined;
}) {
  const content = (
    <>
      {props.icon ?? (
        <WorkspaceEntryIcon
          path={props.path}
          environmentId={props.environmentId}
          cwd={props.cwd}
          theme={props.theme}
        />
      )}
      <ContextChipLabel>{props.label}</ContextChipLabel>
    </>
  );
  // t4code: a mentioned bot shows its name
  return props.environmentId && mayBeBotHome(props.path) ? (
    <BotMentionChipContent
      environmentId={props.environmentId}
      path={props.path}
      fallback={content}
    />
  ) : (
    content
  );
}
