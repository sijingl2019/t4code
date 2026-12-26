/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { Bot, BotGroup, BotGroupPost, BotGroupReplyMode } from "@t3tools/contracts/bots";
import { useRouter, useSearch } from "@tanstack/react-router";
import { ArrowLeftIcon, PlusIcon, SendIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { SidebarInset } from "../components/ui/sidebar";
import { Textarea } from "../components/ui/textarea";
import { cn } from "../lib/utils";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useQuietThreadShells, useServerConfigs } from "../state/entities";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";

/** While a room is open its new posts are read this often; bots answer in tens of seconds. */
const ROOM_POLL_MS = 2500;

/** The /bot-groups page: rooms where the owner and several bots talk. */
export function BotGroupsPage() {
  const environmentId = usePrimaryEnvironmentId();
  const router = useRouter();
  const settings = useServerConfigs().get(environmentId ?? ("" as EnvironmentId))?.settings;
  const groups = settings?.botGroups ?? [];
  const bots = settings?.bots ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const startCreating = useSearch({ from: "/_chat/bot-groups" }).new === true;
  const [creating, setCreating] = useState(startCreating);
  const group = groups.find((entry) => entry.id === selected) ?? groups[0];

  return (
    <SidebarInset className="flex h-dvh min-h-0 flex-row">
      <aside className="flex w-56 shrink-0 flex-col gap-1 border-r p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label="Back"
              onClick={() => router.history.back()}
            >
              <ArrowLeftIcon aria-hidden />
            </Button>
            <h1 className="text-sm font-semibold">Bot groups</h1>
          </span>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label="New group"
            onClick={() => setCreating(true)}
          >
            <PlusIcon aria-hidden />
          </Button>
        </div>
        {groups.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => {
              setSelected(entry.id);
              setCreating(false);
            }}
            className={cn(
              "truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/50",
              entry.id === group?.id && !creating && "bg-accent",
            )}
          >
            {entry.name}
          </button>
        ))}
        {groups.length === 0 && !creating ? (
          <p className="text-xs text-muted-foreground">No groups yet.</p>
        ) : null}
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        {environmentId === null ? (
          <p className="p-4 text-sm text-muted-foreground">Connecting…</p>
        ) : creating || group === undefined ? (
          <BotGroupForm
            environmentId={environmentId}
            bots={bots}
            onDone={(created) => {
              setCreating(false);
              if (created) setSelected(created.id);
            }}
          />
        ) : (
          <BotGroupRoomView
            key={group.id}
            environmentId={environmentId}
            group={group}
            bots={bots}
          />
        )}
      </main>
    </SidebarInset>
  );
}

function BotGroupForm(props: {
  environmentId: EnvironmentId;
  bots: ReadonlyArray<Bot>;
  onDone: (created: BotGroup | null) => void;
}) {
  const createGroup = useAtomCommand(serverEnvironment.createBotGroup, { reportFailure: true });
  const [name, setName] = useState("");
  const [botIds, setBotIds] = useState<ReadonlyArray<string>>([]);
  const create = async () => {
    const result = await createGroup({
      environmentId: props.environmentId,
      input: { name: name.trim() || "Group", botIds },
    });
    if (result._tag === "Success") props.onDone(result.value);
  };
  return (
    <div className="grid max-w-md gap-3 p-4">
      <h2 className="text-sm font-semibold">New group</h2>
      <Input placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
      {props.bots.length === 0 ? (
        <p className="text-xs text-muted-foreground">Create a bot first.</p>
      ) : (
        <div className="grid gap-1.5">
          {props.bots.map((bot) => (
            <label key={bot.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={botIds.includes(bot.id)}
                onCheckedChange={(checked) =>
                  setBotIds(checked ? [...botIds, bot.id] : botIds.filter((id) => id !== bot.id))
                }
              />
              {bot.avatar} {bot.name}
            </label>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Button disabled={botIds.length === 0} onClick={() => void create()}>
          Create group
        </Button>
        <Button variant="ghost" onClick={() => props.onDone(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

const REPLY_MODE_LABEL = {
  all: "Every member answers",
  mentions: "Only @-mentioned members answer",
} as const;

function BotGroupRoomView(props: {
  environmentId: EnvironmentId;
  group: BotGroup;
  bots: ReadonlyArray<Bot>;
}) {
  const { environmentId, group } = props;
  const getRoom = useAtomCommand(serverEnvironment.getBotGroupRoom);
  const postToGroup = useAtomCommand(serverEnvironment.postToBotGroup, { reportFailure: true });
  const updateGroup = useAtomCommand(serverEnvironment.updateBotGroup, { reportFailure: true });
  const deleteGroup = useAtomCommand(serverEnvironment.deleteBotGroup, { reportFailure: true });
  const shells = useQuietThreadShells();
  const [posts, setPosts] = useState<ReadonlyArray<BotGroupPost>>([]);
  const [memberThreads, setMemberThreads] = useState<ReadonlyArray<string>>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const botById = new Map(props.bots.map((bot) => [bot.id, bot]));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the room lives in the server's store; read new posts while it is open
  useEffect(() => {
    let cancelled = false;
    let last: number | undefined;
    const read = () =>
      void getRoom({
        environmentId,
        input: last === undefined ? { id: group.id } : { id: group.id, after: last },
      }).then((result) => {
        if (cancelled || result._tag !== "Success") return;
        const fresh = result.value.posts;
        if (fresh.length > 0) {
          last = fresh.at(-1)?.id;
          setPosts((current) => [...current, ...fresh]);
        }
        setMemberThreads(
          result.value.members.flatMap((member) => (member.threadId ? [member.threadId] : [])),
        );
      });
    read();
    const timer = setInterval(read, ROOM_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [environmentId, getRoom, group.id]);

  const answering = shells
    .filter((shell) => memberThreads.includes(shell.id) && threadRuntimeIsActive(shell.runtime))
    .map((shell) => props.bots.find((bot) => bot.projectId === shell.projectId)?.name)
    .filter((name): name is string => name !== undefined);

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    const result = await postToGroup({ environmentId, input: { id: group.id, text } });
    setBusy(false);
    if (result._tag === "Success") setDraft("");
  };

  const setReplyMode = (value: string) => {
    const replyMode: BotGroupReplyMode =
      value === "all" || value === "mentions" ? { kind: value } : { kind: "bot", botId: value };
    void updateGroup({ environmentId, input: { id: group.id, replyMode } });
  };

  const modeValue = group.replyMode.kind === "bot" ? group.replyMode.botId : group.replyMode.kind;
  const modeLabel = (value: string) =>
    value === "all" || value === "mentions"
      ? REPLY_MODE_LABEL[value]
      : `Only ${botById.get(value)?.name ?? "?"} answers`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <h2 className="text-sm font-semibold">{group.name}</h2>
        <span className="text-xs text-muted-foreground">
          {group.botIds
            .map((id) => `${botById.get(id)?.avatar ?? ""} ${botById.get(id)?.name ?? "?"}`)
            .join(" · ")}
        </span>
        <div className="ml-auto w-64">
          <Select value={modeValue} onValueChange={(value) => value && setReplyMode(value)}>
            <SelectTrigger size="sm" aria-label="Who answers">
              <SelectValue>{(value: string) => modeLabel(value)}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="all">{REPLY_MODE_LABEL.all}</SelectItem>
              <SelectItem value="mentions">{REPLY_MODE_LABEL.mentions}</SelectItem>
              {group.botIds.map((id) => (
                <SelectItem key={id} value={id}>
                  {modeLabel(id)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label="Delete group"
          onClick={() => void deleteGroup({ environmentId, input: { id: group.id } })}
        >
          <Trash2Icon aria-hidden />
        </Button>
      </header>
      <ol className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {posts.map((post) => {
          const bot = post.author === "owner" ? undefined : botById.get(post.author);
          return (
            <li
              key={post.id}
              className={cn("grid gap-0.5", post.author === "owner" && "justify-items-end")}
            >
              <span className="text-xs text-muted-foreground">
                {post.author === "owner"
                  ? "You"
                  : `${bot?.avatar ?? ""} ${bot?.name ?? "Former member"}`}
              </span>
              <p
                className={cn(
                  "max-w-[80%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm",
                  post.author === "owner" ? "bg-primary/10" : "bg-muted",
                )}
              >
                {post.text}
              </p>
            </li>
          );
        })}
        {answering.length > 0 ? (
          <li className="text-xs text-muted-foreground">{answering.join(", ")} answering…</li>
        ) : null}
      </ol>
      <div className="flex items-end gap-2 border-t p-3">
        <Textarea
          rows={2}
          placeholder="Message the group; @Name asks one bot"
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
        />
        <Button aria-label="Send" disabled={busy || !draft.trim()} onClick={() => void send()}>
          <SendIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
}
