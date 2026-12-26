import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { Bot } from "@t3tools/contracts/bots";
import { HouseIcon, MessageCircleIcon, RadarIcon, UsersIcon } from "lucide-react";

import { useServerConfigs } from "~/state/entities";

type BotChatSource = "home" | "feishu" | "group" | "upkeep";

/**
 * Where a bot's chat came from, like Orca's sidebar marks: its Home Chat by id, the rest by the title the
 * server gives the chats it starts (a renamed chat loses its mark).
 */
function botChatSource(
  bot: Pick<Bot, "name" | "homeThreadId">,
  thread: { readonly id: string; readonly title: string },
): BotChatSource | null {
  if (thread.id === bot.homeThreadId) return "home";
  if (thread.title.startsWith("Feishu · ")) return "feishu";
  if (thread.title.startsWith("Group · ")) return "group";
  if (thread.title === `${bot.name} · Upkeep`) return "upkeep";
  if (bot.homeThreadId === undefined && thread.title === bot.name) return "home";
  return null;
}

const ICONS = {
  home: [HouseIcon, "Home Chat"],
  feishu: [MessageCircleIcon, "From Feishu"],
  group: [UsersIcon, "Bot group"],
  upkeep: [RadarIcon, "Look around and tidy-up"],
} as const;

/** A small mark before a bot chat's title saying where it came from; nothing for other threads. */
export function BotChatSourceIcon(props: {
  thread: { readonly id: string; readonly title: string; readonly projectId: string };
  environmentId: EnvironmentId;
}) {
  const bot = useServerConfigs()
    .get(props.environmentId)
    ?.settings?.bots.find((entry) => entry.projectId === props.thread.projectId);
  const source = bot ? botChatSource(bot, props.thread) : null;
  if (source === null) return null;
  const [Icon, label] = ICONS[source];
  return (
    <Icon
      aria-label={label}
      className="me-1 inline size-3.5 -translate-y-px align-middle text-muted-foreground"
    />
  );
}
