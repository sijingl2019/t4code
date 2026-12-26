/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { BotTool, BotToolChange } from "@t3tools/contracts/bots";
import { XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

/** A URL becomes an HTTP server; anything else is the command line that starts a local one. */
function botToolChangeOf(target: string): BotToolChange {
  const trimmed = target.trim();
  if (/^https?:\/\//i.test(trimmed)) return { kind: "http", url: trimmed };
  const [command = "", ...args] = trimmed.split(/\s+/);
  return { kind: "stdio", command, args };
}

/**
 * The MCP servers the bot's chats get: its own, kept on its home project, and this machine's, which
 * it inherits and may switch off. A server that needs a sign-in asks for it in the chat that uses it.
 */
export function BotToolsFields(props: { environmentId: EnvironmentId; botId: string }) {
  const listTools = useAtomCommand(serverEnvironment.listBotTools);
  const setTool = useAtomCommand(serverEnvironment.setBotTool, { reportFailure: true });
  const [tools, setTools] = useState<ReadonlyArray<BotTool> | null>(null);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the servers live in the server's settings; read them when the dialog opens
  useEffect(() => {
    let cancelled = false;
    void listTools({ environmentId: props.environmentId, input: { id: props.botId } }).then(
      (result) => {
        if (!cancelled && result._tag === "Success") setTools(result.value);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [listTools, props.botId, props.environmentId]);

  const change = async (toolName: string, next: BotToolChange) => {
    setBusy(true);
    const result = await setTool({
      environmentId: props.environmentId,
      input: { id: props.botId, name: toolName, change: next },
    });
    setBusy(false);
    if (result._tag !== "Success") return false;
    setTools(result.value);
    return true;
  };

  const add = async () => {
    if (await change(name.trim(), botToolChangeOf(target))) {
      setName("");
      setTarget("");
    }
  };

  return (
    <div className="grid gap-2 rounded-md border p-3">
      <span className="text-sm font-medium">Tools (MCP servers)</span>
      {tools === null ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : (
        <ul className="grid gap-1">
          {tools.map((tool) => (
            <li key={tool.name} className="flex items-center gap-2 text-sm">
              <Switch
                checked={tool.enabled}
                disabled={busy}
                onCheckedChange={(enabled) => void change(tool.name, { kind: "enabled", enabled })}
                aria-label={tool.name}
              />
              <span className="font-medium">{tool.name}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                {tool.source === "machine" ? "from this machine · " : ""}
                {tool.target}
              </span>
              {tool.source === "bot" ? (
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={`Remove ${tool.name}`}
                  disabled={busy}
                  onClick={() => void change(tool.name, { kind: "remove" })}
                >
                  <XIcon aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
          {tools.length === 0 ? (
            <li className="text-xs text-muted-foreground">No MCP servers yet.</li>
          ) : null}
        </ul>
      )}
      <div className="flex gap-2">
        <div className="w-32">
          <Input
            size="sm"
            placeholder="name (a-z, 0-9, -)"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <Input
          size="sm"
          placeholder="https://… or the command that starts it"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !/^[a-z][a-z0-9_-]{0,47}$/.test(name.trim()) || !target.trim()}
          onClick={() => void add()}
        >
          Add
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Only this bot gets these. A server that needs a sign-in shows a Sign in button in the chat
        that uses it.
      </p>
    </div>
  );
}
