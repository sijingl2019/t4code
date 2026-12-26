/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  BOT_ITEM_STATUSES,
  type BotItem,
  type BotItemDetails,
  type BotItemStatus,
  type BotSuggestion,
} from "@t3tools/contracts/bots";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeftIcon, LightbulbIcon, MessageSquareIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../components/ui/button";
import { SidebarInset } from "../components/ui/sidebar";
import { Switch } from "../components/ui/switch";
import { Textarea } from "../components/ui/textarea";
import { WorkspacePageContainer } from "../components/WorkspacePageContainer";
import { cn } from "../lib/utils";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useServerConfigs } from "../state/entities";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import { buildThreadRouteParams } from "../threadRoutes";

const STATUS_LABEL: Record<BotItemStatus, string> = {
  planned: "Planned",
  working: "In progress",
  waiting: "Waiting",
  needs_you: "Needs you",
  done: "Done",
  canceled: "Canceled",
};

const STATUS_CLASS: Record<BotItemStatus, string> = {
  planned: "bg-muted-foreground/60",
  working: "bg-info",
  waiting: "bg-muted-foreground",
  needs_you: "bg-warning",
  done: "bg-success",
  canceled: "bg-muted-foreground/40",
};

// Needs you first: those are the owner's to act on.
const STATUS_ORDER: Record<BotItemStatus, number> = {
  needs_you: 0,
  working: 1,
  waiting: 2,
  planned: 3,
  done: 4,
  canceled: 5,
};

/** The /bot-items page: every bot's items on the primary environment. */
export function BotItemsPage() {
  const environmentId = usePrimaryEnvironmentId();
  const router = useRouter();
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-y-auto overscroll-y-none">
      <WorkspacePageContainer width="expanded">
        <div className="flex items-center gap-2">
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label="Back"
            onClick={() => router.history.back()}
          >
            <ArrowLeftIcon aria-hidden />
          </Button>
          <h1 className="text-lg font-semibold">Bot items</h1>
        </div>
        {environmentId ? (
          <BotItemsList environmentId={environmentId} />
        ) : (
          <p className="text-sm text-muted-foreground">Connecting…</p>
        )}
      </WorkspacePageContainer>
    </SidebarInset>
  );
}

function BotItemsList({ environmentId }: { environmentId: EnvironmentId }) {
  const listItems = useAtomCommand(serverEnvironment.listBotItems, { reportFailure: true });
  const bots = useServerConfigs().get(environmentId)?.settings.bots ?? [];
  const [items, setItems] = useState<ReadonlyArray<BotItem> | null>(null);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const suggestions = useBotSuggestions(environmentId);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- items live in the server's store; read them when the page opens or the filter changes
  useEffect(() => {
    let cancelled = false;
    void listItems({ environmentId, input: { includeClosed } }).then((result) => {
      if (!cancelled && result._tag === "Success") setItems(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [environmentId, includeClosed, listItems]);

  const refresh = () =>
    void Promise.all([
      listItems({ environmentId, input: { includeClosed } }).then((result) => {
        if (result._tag === "Success") setItems(result.value);
      }),
      suggestions.reload(),
    ]);

  const replace = (next: BotItem) =>
    setItems(
      (current) =>
        current?.map((item) =>
          item.botId === next.botId && item.number === next.number ? next : item,
        ) ?? null,
    );

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={includeClosed} onCheckedChange={setIncludeClosed} />
          Show done and canceled
        </label>
        <Button size="sm" variant="ghost" onClick={refresh}>
          <RefreshCwIcon />
          Refresh
        </Button>
      </div>
      {items === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : bots.length === 0 ? (
        <p className="text-sm text-muted-foreground">No bots yet. Create one from the sidebar.</p>
      ) : (
        bots.map((bot) => {
          const own = items
            .filter((item) => item.botId === bot.id)
            .toSorted(
              (a, b) =>
                STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
                b.updatedAt.localeCompare(a.updatedAt),
            );
          return (
            <section key={bot.id} className="grid gap-1">
              <h2 className="text-sm font-medium">
                {bot.avatar} {bot.name}
              </h2>
              {suggestions.list
                .filter((suggestion) => suggestion.botId === bot.id)
                .map((suggestion) => (
                  <BotSuggestionRow
                    key={suggestion.id}
                    suggestion={suggestion}
                    onAct={(action) => void suggestions.act(suggestion.id, action)}
                  />
                ))}
              {own.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nothing in progress.</p>
              ) : (
                own.map((item) => {
                  const key = `${item.botId}:${item.number}`;
                  return (
                    <BotItemRow
                      key={key}
                      environmentId={environmentId}
                      item={item}
                      open={openKey === key}
                      onToggle={() => setOpenKey(openKey === key ? null : key)}
                      onChanged={replace}
                    />
                  );
                })
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

/** Open suggestions from look-around runs; Start sends one's ask to a new chat of its bot. */
function useBotSuggestions(environmentId: EnvironmentId) {
  const listSuggestions = useAtomCommand(serverEnvironment.listBotSuggestions);
  const actOn = useAtomCommand(serverEnvironment.actOnBotSuggestion, { reportFailure: true });
  const navigate = useNavigate();
  const [list, setList] = useState<ReadonlyArray<BotSuggestion>>([]);
  const reload = () =>
    listSuggestions({ environmentId, input: {} }).then((result) => {
      if (result._tag === "Success") setList(result.value);
    });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- suggestions live in the server's store; read them when the page opens
  useEffect(() => {
    let cancelled = false;
    void listSuggestions({ environmentId, input: {} }).then((result) => {
      if (!cancelled && result._tag === "Success") setList(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [environmentId, listSuggestions]);
  const act = async (id: number, action: "start" | "dismiss") => {
    const result = await actOn({ environmentId, input: { id, action } });
    if (result._tag !== "Success") return;
    setList((current) => current.filter((suggestion) => suggestion.id !== id));
    if (result.value !== null) {
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, result.value)),
      });
    }
  };
  return { list, reload, act };
}

function BotSuggestionRow(props: {
  suggestion: BotSuggestion;
  onAct: (action: "start" | "dismiss") => void;
}) {
  const { suggestion } = props;
  return (
    <div className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-sm">
      <LightbulbIcon className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{suggestion.title}</p>
        <p className="text-xs text-muted-foreground">{suggestion.why}</p>
        {suggestion.link ? (
          <a
            href={suggestion.link}
            target="_blank"
            rel="noreferrer"
            className="block truncate text-xs underline"
          >
            {suggestion.link}
          </a>
        ) : null}
      </div>
      <Button size="sm" onClick={() => props.onAct("start")}>
        Start
      </Button>
      <Button size="sm" variant="ghost" onClick={() => props.onAct("dismiss")}>
        Dismiss
      </Button>
    </div>
  );
}

function BotItemRow(props: {
  environmentId: EnvironmentId;
  item: BotItem;
  open: boolean;
  onToggle: () => void;
  onChanged: (item: BotItem) => void;
}) {
  const { item } = props;
  return (
    <div className="rounded-md border">
      <button
        type="button"
        onClick={props.onToggle}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent/50"
      >
        <span className={cn("size-2 shrink-0 rounded-full", STATUS_CLASS[item.status])} />
        <span className="w-20 shrink-0 text-xs text-muted-foreground">
          {STATUS_LABEL[item.status]}
        </span>
        <span className="min-w-0 flex-1 truncate">
          <span className="text-muted-foreground tabular-nums">#{item.number}</span> {item.title}
        </span>
        {item.status === "waiting" && item.waitingOn ? (
          <span className="max-w-64 truncate text-xs text-muted-foreground">{item.waitingOn}</span>
        ) : null}
      </button>
      {props.open ? (
        <BotItemDetailsPanel
          key={item.version}
          environmentId={props.environmentId}
          item={item}
          onChanged={props.onChanged}
        />
      ) : null}
    </div>
  );
}

function BotItemDetailsPanel(props: {
  environmentId: EnvironmentId;
  item: BotItem;
  onChanged: (item: BotItem) => void;
}) {
  const { environmentId, item } = props;
  const getItem = useAtomCommand(serverEnvironment.getBotItem, { reportFailure: true });
  const commentItem = useAtomCommand(serverEnvironment.commentBotItem, { reportFailure: true });
  const setStatus = useAtomCommand(serverEnvironment.setBotItemStatus, { reportFailure: true });
  const navigate = useNavigate();
  const [details, setDetails] = useState<BotItemDetails | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = { botId: item.botId, number: item.number };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the item's history from the server; the panel is keyed by the item's version, so a write remounts it
  useEffect(() => {
    let cancelled = false;
    void getItem({ environmentId, input: { botId: item.botId, number: item.number } }).then(
      (result) => {
        if (!cancelled && result._tag === "Success") setDetails(result.value);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [environmentId, getItem, item.botId, item.number]);

  const comment = async (text: string) => {
    if (!text.trim()) return;
    setBusy(true);
    const result = await commentItem({ environmentId, input: { ...ref, text } });
    setBusy(false);
    if (result._tag !== "Success") return;
    setDraft("");
    props.onChanged(result.value);
  };

  const changeStatus = async (status: BotItemStatus) => {
    setBusy(true);
    const result = await setStatus({ environmentId, input: { ...ref, status } });
    setBusy(false);
    if (result._tag === "Success") props.onChanged(result.value);
  };

  return (
    <div className="grid gap-3 border-t px-3 py-3 text-sm">
      {item.description ? <p className="whitespace-pre-wrap">{item.description}</p> : null}
      {item.doneMeans ? (
        <p className="text-xs text-muted-foreground">Done means: {item.doneMeans}</p>
      ) : null}
      {item.asks.map((ask) => (
        <div key={ask.question} className="grid gap-2 rounded-md bg-warning/8 p-2">
          <p className="font-medium">{ask.question}</p>
          {ask.options.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {ask.options.map((option, index) => (
                <Button
                  key={option}
                  size="sm"
                  variant={index === ask.recommended ? "default" : "outline"}
                  disabled={busy}
                  onClick={() => void comment(`${ask.question}\n${option}`)}
                >
                  {option}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ))}
      {item.links.length > 0 ? (
        <ul className="grid gap-0.5 text-xs">
          {item.links.map((link) => (
            <li key={`${link.kind}:${link.ref}`} className="truncate">
              {link.kind === "url" ? (
                <a href={link.ref} target="_blank" rel="noreferrer" className="underline">
                  {link.ref}
                </a>
              ) : link.kind === "thread" ? (
                <button
                  type="button"
                  className="underline"
                  onClick={() =>
                    void navigate({
                      to: "/$environmentId/$threadId",
                      params: buildThreadRouteParams(
                        scopeThreadRef(environmentId, ThreadId.make(link.ref)),
                      ),
                    })
                  }
                >
                  Thread {link.ref}
                </button>
              ) : (
                <code>{link.ref}</code>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <ol className="grid gap-2">
        {details?.events.map((event) => (
          <li key={event.id} className="grid gap-0.5">
            <span className="text-xs text-muted-foreground">
              {event.actor === "owner" ? "You" : "Bot"} ·{" "}
              {event.kind === "status" && event.status
                ? `moved to ${STATUS_LABEL[event.status]}`
                : event.kind}{" "}
              · {new Date(event.createdAt).toLocaleString()}
            </span>
            {event.text ? <p className="whitespace-pre-wrap">{event.text}</p> : null}
          </li>
        ))}
      </ol>
      <Textarea
        rows={3}
        placeholder="Comment or answer; the bot's chat is told."
        value={draft}
        disabled={busy}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || !draft.trim()} onClick={() => void comment(draft)}>
          Comment
        </Button>
        {BOT_ITEM_STATUSES.filter((status) => status !== item.status).map((status) => (
          <Button
            key={status}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void changeStatus(status)}
          >
            {STATUS_LABEL[status]}
          </Button>
        ))}
        {item.threadId ? (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() =>
              item.threadId &&
              void navigate({
                to: "/$environmentId/$threadId",
                params: buildThreadRouteParams(scopeThreadRef(environmentId, item.threadId)),
              })
            }
          >
            <MessageSquareIcon />
            Open chat
          </Button>
        ) : null}
      </div>
    </div>
  );
}
