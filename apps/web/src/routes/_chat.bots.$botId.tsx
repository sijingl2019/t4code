import { createFileRoute } from "@tanstack/react-router";

import { BotPage } from "../bots/BotPage";

export const Route = createFileRoute("/_chat/bots/$botId")({
  component: function BotRoute() {
    const { botId } = Route.useParams();
    return <BotPage botId={botId} />;
  },
});
