/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { BotCreateResult, BotImportSource, BotTemplate } from "@t3tools/contracts/bots";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { BotAgentPicker } from "./BotAgentPicker";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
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
import { cn } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams } from "~/threadRoutes";

/** Opens a new bot's first chat. */
function useOpenBotChat(environmentId: EnvironmentId) {
  const navigate = useNavigate();
  return (result: BotCreateResult) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, result.threadId)),
    });
}

/** Orca's built-in templates: pick one, keep the skills you want, name it. */
export function BotTemplatesDialog(props: { environmentId: EnvironmentId; onClose: () => void }) {
  const listTemplates = useAtomCommand(serverEnvironment.listBotTemplates, {
    reportFailure: true,
  });
  const createFromTemplate = useAtomCommand(serverEnvironment.createBotFromTemplate, {
    reportFailure: true,
  });
  const openChat = useOpenBotChat(props.environmentId);
  const [templates, setTemplates] = useState<ReadonlyArray<BotTemplate> | null>(null);
  const [picked, setPicked] = useState<BotTemplate | null>(null);
  const [name, setName] = useState("");
  const [skills, setSkills] = useState<ReadonlyArray<string>>([]);
  const [agent, setAgent] = useState<ModelSelection | null>(null);
  const [busy, setBusy] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the catalog ships with the server; read it when the dialog opens
  useEffect(() => {
    let cancelled = false;
    void listTemplates({ environmentId: props.environmentId, input: {} }).then((result) => {
      if (!cancelled && result._tag === "Success") setTemplates(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [listTemplates, props.environmentId]);

  const pick = (template: BotTemplate) => {
    setPicked(template);
    setName(template.name);
    setSkills(template.skills);
  };

  const create = async () => {
    if (!picked) return;
    setBusy(true);
    const result = await createFromTemplate({
      environmentId: props.environmentId,
      input: { templateId: picked.id, name, skills, ...(agent ? { modelSelection: agent } : {}) },
    });
    setBusy(false);
    if (result._tag !== "Success") return;
    props.onClose();
    openChat(result.value);
  };

  const categories = [...new Set((templates ?? []).map((template) => template.category))];
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>New bot from a template</DialogTitle>
          <DialogDescription>
            A template gives the bot its purpose, a few skills and what to set up in its first chat.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="grid max-h-96 content-start gap-3 overflow-y-auto">
              {templates === null ? (
                <p className="text-xs text-muted-foreground">Loading…</p>
              ) : (
                categories.map((category) => (
                  <div key={category} className="grid gap-1">
                    <span className="text-xs font-medium text-muted-foreground capitalize">
                      {category}
                    </span>
                    {templates
                      .filter((template) => template.category === category)
                      .map((template) => (
                        <button
                          key={template.id}
                          type="button"
                          onClick={() => pick(template)}
                          className={cn(
                            "rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/50",
                            picked?.id === template.id && "bg-accent",
                          )}
                        >
                          {template.name}
                        </button>
                      ))}
                  </div>
                ))
              )}
            </div>
            {picked ? (
              <div className="grid content-start gap-3 text-sm">
                <p>{picked.line}</p>
                <p className="text-xs text-muted-foreground">{picked.firstChat}</p>
                <div className="rounded-md bg-muted p-2 text-xs">
                  {picked.example.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
                <Input value={name} onChange={(event) => setName(event.target.value)} />
                <BotAgentPicker
                  environmentId={props.environmentId}
                  value={agent}
                  onChange={setAgent}
                />
                {picked.skills.length > 0 ? (
                  <div className="grid gap-1">
                    <span className="text-xs text-muted-foreground">Skills</span>
                    {picked.skills.map((skill) => (
                      <label key={skill} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={skills.includes(skill)}
                          onCheckedChange={(checked) =>
                            setSkills(
                              checked ? [...skills, skill] : skills.filter((s) => s !== skill),
                            )
                          }
                        />
                        {skill}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Pick a template.</p>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void create()} disabled={busy || !picked}>
            Create bot
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** Bots OpenClaw or Hermes keep here; the new bot brings the picked one over in its first chat. */
export function BotImportAppDialog(props: { environmentId: EnvironmentId; onClose: () => void }) {
  const listSources = useAtomCommand(serverEnvironment.listBotImportSources, {
    reportFailure: true,
  });
  const importFromApp = useAtomCommand(serverEnvironment.importBotFromApp, { reportFailure: true });
  const openChat = useOpenBotChat(props.environmentId);
  const [sources, setSources] = useState<ReadonlyArray<BotImportSource> | null>(null);
  const [busy, setBusy] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scans this machine's other apps on the server when the dialog opens
  useEffect(() => {
    let cancelled = false;
    void listSources({ environmentId: props.environmentId, input: {} }).then((result) => {
      if (!cancelled && result._tag === "Success") setSources(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [listSources, props.environmentId]);

  const bring = async (source: BotImportSource) => {
    setBusy(true);
    const result = await importFromApp({ environmentId: props.environmentId, input: source });
    setBusy(false);
    if (result._tag !== "Success") return;
    props.onClose();
    openChat(result.value);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup className="w-full sm:w-[32rem]">
        <DialogHeader>
          <DialogTitle>Bring over a bot from another app</DialogTitle>
          <DialogDescription>
            The new bot reads the old one's files without changing them or reading secrets, shows
            you a plan, and moves its soul, memory and skills only after you agree.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {sources === null ? (
            <p className="text-xs text-muted-foreground">Looking…</p>
          ) : sources.length === 0 ? (
            <p className="text-sm text-muted-foreground">No OpenClaw or Hermes bots found here.</p>
          ) : (
            <ul className="grid gap-1">
              {sources.map((source) => (
                <li key={source.folder}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void bring(source)}
                    className="grid w-full rounded-md px-2 py-1.5 text-left hover:bg-accent/50"
                  >
                    <span className="text-sm">
                      {source.name} <span className="text-muted-foreground">· {source.app}</span>
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{source.folder}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
