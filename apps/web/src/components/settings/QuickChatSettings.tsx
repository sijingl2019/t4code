/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { parseKeybindingShortcut } from "@t3tools/shared/keybindings";
import { useEffect, useState } from "react";

import { updateClientSettings } from "~/hooks/useSettings";
import { formatSnapShotShortcutLabel } from "~/lib/snapShotShortcut";
import { SnapShotShortcutKeys } from "../desktop/SnapShotShortcutKeys";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { keybindingFromKeyboardEvent } from "./KeybindingsSettings.logic";
import { SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings } from "./useScopedSettings";

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "AltGraph", "Meta", "OS"]);

/** t4code: the floating quick chat's switch and system-wide shortcut. */
export function QuickChatRow() {
  const searchableSetting = useSearchableSetting();
  const { quickChatEnabled: enabled, quickChatShortcut: shortcut } = useScopedSettings();
  const [recording, setRecording] = useState(false);
  const [registered, setRegistered] = useState(true);
  const label = formatSnapShotShortcutLabel(shortcut);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the desktop app whether the system accepted the saved shortcut; `save` asks again after a change
  useEffect(() => {
    let current = true;
    void window.desktopBridge?.quickChat?.isShortcutRegistered().then((accepted) => {
      if (current) setRegistered(accepted);
    });
    return () => {
      current = false;
    };
  }, []);

  const save = async (patch: Parameters<typeof updateClientSettings>[0]) => {
    await updateClientSettings(patch);
    const accepted = await window.desktopBridge?.quickChat?.isShortcutRegistered();
    setRegistered(accepted ?? true);
  };
  return (
    <SettingsRow
      {...searchableSetting("quick-chat")}
      devicePreference
      description="Ask from any app: a floating box opens over it, with the reply below. Esc hides it. Launchers such as PowerToys can open it with t4code://quick-chat?prompt={query}."
      status={
        enabled && !registered
          ? "The system or another app already uses this shortcut. Choose another one."
          : null
      }
      control={
        <>
          <Button
            size="xs"
            variant={recording ? "secondary" : "outline"}
            disabled={!enabled}
            aria-label={`Change quick chat shortcut, currently ${label}`}
            aria-pressed={recording}
            data-keybinding-capture={recording ? "" : undefined}
            onClick={() => setRecording(!recording)}
            onBlur={() => setRecording(false)}
            onKeyDown={(event) => {
              if (!recording || event.key === "Tab") return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === "Escape") {
                setRecording(false);
                return;
              }
              // Shift alone still types, so it would take that character from every app.
              if (MODIFIER_KEYS.has(event.key)) return;
              if (!event.ctrlKey && !event.altKey && !event.metaKey) return;
              const input = keybindingFromKeyboardEvent(event, navigator.platform);
              const next = input ? parseKeybindingShortcut(input) : null;
              if (next === null) return;
              setRecording(false);
              void save({ quickChatShortcut: next });
            }}
          >
            {recording ? "Press shortcut…" : <SnapShotShortcutKeys shortcut={shortcut} />}
          </Button>
          <Switch
            checked={enabled}
            onCheckedChange={(checked) => void save({ quickChatEnabled: Boolean(checked) })}
            aria-label="Quick chat"
          />
        </>
      }
    />
  );
}
