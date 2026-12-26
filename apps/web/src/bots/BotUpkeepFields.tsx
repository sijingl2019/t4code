/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  LOOK_AROUND_EVERY_LABELS,
  type BotLookAround,
  type BotTidyUp,
} from "@t3tools/contracts/bots";
import { useNavigate } from "@tanstack/react-router";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams } from "~/threadRoutes";

const TIDY_UP_LABELS: Record<BotTidyUp["every"], string> = {
  night: "Each night after 3 AM",
  week: "Once a week, Sunday after 3 AM",
};

/** Look around and Tidy-up for one bot, with buttons that run either now in its Upkeep chat. */
export function BotUpkeepFields(props: {
  environmentId: EnvironmentId;
  botId: string;
  lookAround: BotLookAround;
  tidyUp: BotTidyUp;
  onLookAroundChange: (next: BotLookAround) => void;
  onTidyUpChange: (next: BotTidyUp) => void;
  onRan: () => void;
}) {
  const { lookAround, tidyUp } = props;
  const runUpkeep = useAtomCommand(serverEnvironment.runBotUpkeep, { reportFailure: true });
  const navigate = useNavigate();
  const runNow = async (kind: "look" | "tidy") => {
    const result = await runUpkeep({
      environmentId: props.environmentId,
      input: { id: props.botId, kind },
    });
    if (result._tag !== "Success") return;
    props.onRan();
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(props.environmentId, result.value)),
    });
  };
  const look = (patch: Partial<BotLookAround>) =>
    props.onLookAroundChange({ ...lookAround, ...patch });

  return (
    <div className="grid gap-3 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <Switch
          checked={lookAround.on}
          onCheckedChange={(on) => look({ on })}
          aria-label="Look around"
        />
        <span className="flex-1 text-sm font-medium">Look around</span>
        <Button size="sm" variant="ghost" onClick={() => void runNow("look")}>
          Look now
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        A read-only run of the bot checks what waits on you and lists next steps under Suggestions
        on the Bot items page.
      </p>
      {lookAround.on ? (
        <div className="grid gap-2">
          <div className="flex items-center gap-3">
            <div className="w-64">
              <Select value={lookAround.every} onValueChange={(every) => every && look({ every })}>
                <SelectTrigger size="sm" aria-label="How often">
                  <SelectValue>
                    {(value: BotLookAround["every"]) => LOOK_AROUND_EVERY_LABELS[value]}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {Object.entries(LOOK_AROUND_EVERY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Switch
                checked={lookAround.weekdaysOnly}
                onCheckedChange={(weekdaysOnly) => look({ weekdaysOnly })}
              />
              Weekdays only
            </label>
          </div>
          <Input
            size="sm"
            placeholder="What to look for (empty: anything waiting on you)"
            maxLength={500}
            value={lookAround.focus}
            onChange={(event) => look({ focus: event.target.value })}
          />
        </div>
      ) : null}
      <div className="flex items-center gap-2 border-t pt-3">
        <Switch
          checked={tidyUp.on}
          onCheckedChange={(on) => props.onTidyUpChange({ ...tidyUp, on })}
          aria-label="Tidy-up"
        />
        <span className="flex-1 text-sm font-medium">Tidy-up memory</span>
        <Button size="sm" variant="ghost" onClick={() => void runNow("tidy")}>
          Tidy up now
        </Button>
      </div>
      {tidyUp.on ? (
        <div className="w-64">
          <Select
            value={tidyUp.every}
            onValueChange={(every) => every && props.onTidyUpChange({ ...tidyUp, every })}
          >
            <SelectTrigger size="sm" aria-label="Tidy-up schedule">
              <SelectValue>{(value: BotTidyUp["every"]) => TIDY_UP_LABELS[value]}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {Object.entries(TIDY_UP_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      ) : null}
    </div>
  );
}
