import { createFileRoute } from "@tanstack/react-router";

import { BotGroupsPage } from "../bots/BotGroupsPage";

export const Route = createFileRoute("/_chat/bot-groups")({
  validateSearch: (raw: Record<string, unknown>): { new?: true } =>
    raw.new === true || raw.new === "true" ? { new: true } : {},
  component: BotGroupsPage,
});
