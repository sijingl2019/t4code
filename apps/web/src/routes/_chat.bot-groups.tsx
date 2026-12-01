import { createFileRoute } from "@tanstack/react-router";

import { BotGroupsPage } from "../bots/BotGroupsPage";

export const Route = createFileRoute("/_chat/bot-groups")({
  component: BotGroupsPage,
});
