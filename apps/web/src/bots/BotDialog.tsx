/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_BOT_AVATAR } from "@t3tools/contracts/bots";
import { type ModelSelection } from "@t3tools/contracts/modelSelection";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { BotAgentPicker } from "./BotAgentPicker";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { useUiStateStore } from "~/uiStateStore";
import { buildThreadRouteParams } from "~/threadRoutes";

/**
 * Creates a blank bot and opens its first chat, which runs Orca's first-run greeting. Everything else
 * about a bot is edited on its page (`BotPage`).
 */
export function BotDialog(props: { environmentId: EnvironmentId; onClose: () => void }) {
  const { environmentId } = props;
  const createBot = useAtomCommand(serverEnvironment.createBot, { reportFailure: true });
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(DEFAULT_BOT_AVATAR);
  const [soul, setSoul] = useState("");
  const [agent, setAgent] = useState<ModelSelection | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    const result = await createBot({
      environmentId,
      input: {
        name,
        avatar,
        ...(soul.trim() ? { soul } : {}),
        ...(agent ? { modelSelection: agent } : {}),
      },
    });
    setBusy(false);
    if (result._tag !== "Success") return;
    // t4code: open the new bot's folder so its first chat shows (folder state may be saved as collapsed).
    useUiStateStore
      .getState()
      .setProjectExpanded(`${environmentId}:${result.value.bot.projectId}`, true);
    props.onClose();
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, result.value.threadId)),
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup className="w-full sm:w-[36rem]">
        <DialogHeader>
          <DialogTitle>New bot</DialogTitle>
          <DialogDescription>
            A bot keeps its own home, soul and memory. It works in any project by starting workers
            there. Set it up further on its page (the gear on its folder).
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-3">
            <div className="flex gap-2">
              <Input
                aria-label="Avatar"
                className="w-14 text-center"
                value={avatar}
                maxLength={8}
                onChange={(event) => setAvatar(event.target.value)}
              />
              <Input
                aria-label="Name"
                placeholder="Name (e.g. Reviewer)"
                value={name}
                maxLength={64}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <BotAgentPicker environmentId={environmentId} value={agent} onChange={setAgent} />
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                SOUL.md: what it is for, how it talks, what it must never do
              </span>
              <Textarea
                rows={5}
                placeholder="Leave empty: the bot writes it after its first task."
                value={soul}
                onChange={(event) => setSoul(event.target.value)}
              />
            </label>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void create()} disabled={busy}>
            Create bot
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
