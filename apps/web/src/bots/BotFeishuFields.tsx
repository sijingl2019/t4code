/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { BotFeishu, BotFeishuConnectResult } from "@t3tools/contracts/bots";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { QRCodeSvg } from "~/components/ui/qr-code";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

/**
 * The bot's Feishu app. Connect asks Feishu to create one: the owner scans the code (or opens the
 * link) with their Feishu account and confirms; the app then shows up here, with them allowed to ask.
 */
export function BotFeishuFields(props: {
  environmentId: EnvironmentId;
  botId: string;
  /** The saved app, as settings carry it (secret redacted). */
  saved: BotFeishu | undefined;
  /** The edited app; undefined: unchanged. */
  value: BotFeishu | undefined;
  onChange: (next: BotFeishu) => void;
  /** Saves the unlink at once; resolves whether it saved. A new code follows. */
  onUnlink: () => Promise<boolean>;
}) {
  const connectFeishu = useAtomCommand(serverEnvironment.connectBotFeishu, { reportFailure: true });
  const [pending, setPending] = useState<BotFeishuConnectResult | null>(null);
  const [busy, setBusy] = useState(false);
  const feishu = props.value === undefined ? props.saved : props.value;

  const connect = async () => {
    setBusy(true);
    const result = await connectFeishu({
      environmentId: props.environmentId,
      input: { id: props.botId },
    });
    setBusy(false);
    if (result._tag === "Success") setPending(result.value);
  };

  const unlink = async () => {
    setBusy(true);
    const saved = await props.onUnlink();
    setBusy(false);
    if (saved) await connect();
  };

  if (feishu === undefined || feishu === null) {
    return (
      <div className="grid gap-2 rounded-md border p-3">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm font-medium">Feishu</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void connect()}>
            {pending ? "New code" : "Connect Feishu"}
          </Button>
        </div>
        {pending && !props.saved ? (
          <div className="flex items-start gap-3">
            <div className="rounded-md bg-white p-2">
              <QRCodeSvg value={pending.url} size={128} level="M" />
            </div>
            <p className="text-xs text-muted-foreground">
              Scan with Feishu, or{" "}
              <a href={pending.url} target="_blank" rel="noreferrer" className="underline">
                open the link
              </a>
              , and confirm creating the app. It links here by itself and you can then message the
              bot in Feishu. The code expires in {Math.round(pending.expireIn / 60)} minutes.
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Message the bot from Feishu: direct messages, or @mention it in a group.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <Switch
          checked={feishu.enabled}
          onCheckedChange={(enabled) => props.onChange({ ...feishu, enabled })}
          aria-label="Feishu"
        />
        <span className="flex-1 text-sm font-medium">
          Feishu <span className="font-normal text-muted-foreground">{feishu.appId}</span>
        </span>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void unlink()}>
          Unlink
        </Button>
      </div>
      <label className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">
          Who can ask (Feishu open ids, one per line). Anyone else is told their id.
        </span>
        <Textarea
          rows={3}
          value={feishu.allowedOpenIds.join("\n")}
          onChange={(event) =>
            props.onChange({
              ...feishu,
              allowedOpenIds: event.target.value
                .split(/\s+/)
                .map((id) => id.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
      <p className="text-xs text-muted-foreground">
        If messages never arrive, open the app in the Feishu developer console and set event
        subscriptions to the long connection.
      </p>
    </div>
  );
}
