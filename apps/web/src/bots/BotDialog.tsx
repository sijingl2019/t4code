/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  botLookAround,
  botTidyUp,
  DEFAULT_BOT_AVATAR,
  type Bot,
  type BotFeishu,
  type EnvironmentId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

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
import { buildThreadRouteParams } from "~/threadRoutes";
import { BotFeishuFields } from "./BotFeishuFields";
import { BotToolsFields } from "./BotToolsFields";
import { BotUpkeepFields } from "./BotUpkeepFields";

/**
 * Creates a bot (`bot` omitted) or edits one: its name and avatar, and the SOUL.md and MEMORY.md in
 * its home folder. A new bot opens its first chat, which runs Orca's first-run greeting.
 */
export function BotDialog(props: {
  environmentId: EnvironmentId;
  bot?: Bot | undefined;
  onClose: () => void;
}) {
  const { environmentId, bot } = props;
  const createBot = useAtomCommand(serverEnvironment.createBot, { reportFailure: true });
  const updateBot = useAtomCommand(serverEnvironment.updateBot, { reportFailure: true });
  const deleteBot = useAtomCommand(serverEnvironment.deleteBot, { reportFailure: true });
  const exportBot = useAtomCommand(serverEnvironment.exportBot, { reportFailure: true });
  const getBot = useAtomCommand(serverEnvironment.getBot, { reportFailure: true });
  const navigate = useNavigate();
  const [name, setName] = useState(bot?.name ?? "");
  const [avatar, setAvatar] = useState(bot?.avatar ?? DEFAULT_BOT_AVATAR);
  const [soul, setSoul] = useState<string | null>(bot ? null : "");
  const [memory, setMemory] = useState<string | null>(null);
  const [homePath, setHomePath] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ soul: string; memory: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lookAround, setLookAround] = useState(bot ? botLookAround(bot) : null);
  const [tidyUp, setTidyUp] = useState(bot ? botTidyUp(bot) : null);
  const [feishu, setFeishu] = useState<BotFeishu | null | undefined>(undefined);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads SOUL.md and MEMORY.md from the bot's home on the server when the dialog opens
  useEffect(() => {
    if (!bot) return;
    let cancelled = false;
    void getBot({ environmentId, input: { id: bot.id } }).then((result) => {
      if (cancelled || result._tag !== "Success") return;
      setLoaded({ soul: result.value.soul, memory: result.value.memory });
      setHomePath(result.value.homePath);
    });
    return () => {
      cancelled = true;
    };
  }, [bot, environmentId, getBot]);

  const save = async () => {
    setBusy(true);
    if (!bot) {
      const result = await createBot({
        environmentId,
        input: { name, avatar, ...(soul?.trim() ? { soul } : {}) },
      });
      setBusy(false);
      if (result._tag !== "Success") return;
      props.onClose();
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, result.value.threadId)),
      });
      return;
    }
    const result = await updateBot({
      environmentId,
      input: {
        id: bot.id,
        ...(name.trim() && name.trim() !== bot.name ? { name: name.trim() } : {}),
        ...(avatar !== bot.avatar ? { avatar } : {}),
        ...(soul !== null && soul !== loaded?.soul ? { soul } : {}),
        ...(memory !== null && memory !== loaded?.memory ? { memory } : {}),
        ...(lookAround && lookAround !== botLookAround(bot) ? { lookAround } : {}),
        ...(tidyUp && tidyUp !== botTidyUp(bot) ? { tidyUp } : {}),
        ...(feishu === undefined ? {} : { feishu }),
      },
    });
    setBusy(false);
    if (result._tag === "Success") props.onClose();
  };

  /** Saves a `.t4bot.json` anyone can import: soul, skills, tools and schedules, never memory or secrets. */
  const exportFile = async () => {
    if (!bot) return;
    const result = await exportBot({ environmentId, input: { id: bot.id } });
    if (result._tag !== "Success") return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(result.value, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${bot.name}.t4bot.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const remove = async () => {
    if (!bot) return;
    setBusy(true);
    const result = await deleteBot({ environmentId, input: { id: bot.id } });
    setBusy(false);
    if (result._tag === "Success") props.onClose();
  };

  const soulValue = soul ?? loaded?.soul ?? "";
  const memoryValue = memory ?? loaded?.memory ?? "";
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup className="w-full sm:w-[36rem]">
        <DialogHeader>
          <DialogTitle>{bot ? `Edit ${bot.name}` : "New bot"}</DialogTitle>
          <DialogDescription>
            {bot
              ? homePath
                ? `Home: ${homePath}`
                : "Loading…"
              : "A bot keeps its own home, soul and memory. It works in any project by starting workers there."}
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
            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                SOUL.md: what it is for, how it talks, what it must never do
              </span>
              <Textarea
                rows={bot ? 8 : 5}
                placeholder={bot ? "" : "Leave empty: the bot writes it after its first task."}
                value={soulValue}
                disabled={bot !== undefined && loaded === null}
                onChange={(event) => setSoul(event.target.value)}
              />
            </label>
            {bot ? (
              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  MEMORY.md: one line per fact, newest first
                </span>
                <Textarea
                  rows={8}
                  value={memoryValue}
                  disabled={loaded === null}
                  onChange={(event) => setMemory(event.target.value)}
                />
              </label>
            ) : null}
            {bot && lookAround && tidyUp ? (
              <BotUpkeepFields
                environmentId={environmentId}
                botId={bot.id}
                lookAround={lookAround}
                tidyUp={tidyUp}
                onLookAroundChange={setLookAround}
                onTidyUpChange={setTidyUp}
                onRan={props.onClose}
              />
            ) : null}
            {bot ? <BotToolsFields environmentId={environmentId} botId={bot.id} /> : null}
            {bot ? (
              <BotFeishuFields
                environmentId={environmentId}
                botId={bot.id}
                saved={bot.feishu}
                value={feishu}
                onChange={setFeishu}
              />
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          {bot ? (
            <Button
              variant="destructive-outline"
              className="mr-auto"
              disabled={busy}
              onClick={() => (confirmDelete ? void remove() : setConfirmDelete(true))}
            >
              {confirmDelete ? "Delete bot and its chats?" : "Delete"}
            </Button>
          ) : null}
          {bot ? (
            <Button variant="outline" disabled={busy} onClick={() => void exportFile()}>
              Export
            </Button>
          ) : null}
          <Button variant="ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {bot ? "Save" : "Create bot"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
