import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_BOT_AVATAR } from "@t3tools/contracts/bots";
import type { ReactNode } from "react";

import { ContextChipLabel } from "../components/ContextChip";
import { useProjects, useServerConfigs } from "../state/entities";

const comparable = (path: string) => path.replaceAll("\\", "/").replace(/[/]+$/, "").toLowerCase();

/** Whether a path has a bot home's shape, so other file chips never subscribe to the bots. */
export const mayBeBotHome = (path: string) => comparable(path).split("/").at(-2) === "bots";

/** A mentioned bot reads as its avatar and name, not its home folder's. */
export function BotMentionChipContent(props: {
  environmentId: EnvironmentId;
  path: string;
  fallback: ReactNode;
}) {
  const bots = useServerConfigs().get(props.environmentId)?.settings.bots ?? [];
  const project = useProjects().find(
    (candidate) =>
      candidate.environmentId === props.environmentId &&
      comparable(candidate.workspaceRoot) === comparable(props.path),
  );
  const bot = project && bots.find((candidate) => candidate.projectId === project.id);
  if (!bot) return props.fallback;
  return (
    <>
      <span aria-hidden="true">{bot.avatar.trim() || DEFAULT_BOT_AVATAR}</span>
      <ContextChipLabel>{bot.name}</ContextChipLabel>
    </>
  );
}
