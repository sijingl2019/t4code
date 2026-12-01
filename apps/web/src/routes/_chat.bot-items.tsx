import { createFileRoute } from "@tanstack/react-router";

import { BotItemsPage } from "../bots/BotItemsPage";

export const Route = createFileRoute("/_chat/bot-items")({
  component: BotItemsPage,
});
