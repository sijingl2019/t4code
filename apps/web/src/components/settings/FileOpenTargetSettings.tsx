import { EDITORS } from "@t3tools/contracts/editor";
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";

import { editorLabelForPlatform } from "../../editorLabels";
import { isMacPlatform } from "../../lib/utils";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingResetButton, SettingsRow, SettingsSection } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

const BUILT_IN = "app";

export function FileOpenTargetSettings() {
  const gt = useGT();
  const setting = useSearchableSetting();
  const { environment } = useSettingsScope();
  const target = useScopedSettings().fileOpenTarget;
  const updateSettings = useUpdateScopedSettings();
  const installed = environment?.serverConfig?.availableEditors ?? [];
  // The saved editor stays listed when this machine lacks it, so the select never shows a blank value.
  const editors = EDITORS.filter(
    ({ id }) => id !== "file-manager" && (installed.includes(id) || id === target),
  );
  const builtInLabel = gt`Built-in viewer`;
  const modifier = isMacPlatform(navigator.platform) ? "⌘" : "Ctrl";

  return (
    <SettingsSection id="files" title={gt`Files`}>
      <SettingsRow
        {...setting("file-open-target")}
        description={
          target === BUILT_IN
            ? gt`Where clicking a file in a chat or diff opens it. ${{ modifier }}-click a file link in a chat to open it in an external editor instead.`
            : gt`Where clicking a file in a chat or diff opens it. ${{ modifier }}-click a file link in a chat to open it in the built-in viewer instead. Images, PDFs, and Office files always use the built-in viewer.`
        }
        resetAction={
          target !== DEFAULT_UNIFIED_SETTINGS.fileOpenTarget ? (
            <SettingResetButton
              ariaLabel={gt`Reset how files open to default`}
              onClick={() =>
                updateSettings({ fileOpenTarget: DEFAULT_UNIFIED_SETTINGS.fileOpenTarget })
              }
            />
          ) : null
        }
        control={
          <Select
            value={target}
            onValueChange={(value) => {
              if (value) updateSettings({ fileOpenTarget: value });
            }}
          >
            <SelectTrigger size="sm" className="w-full sm:w-40" aria-label={gt`Open files with`}>
              <SelectValue>
                {target === BUILT_IN
                  ? builtInLabel
                  : editorLabelForPlatform(target, navigator.platform)}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem hideIndicator value={BUILT_IN}>
                {builtInLabel}
              </SelectItem>
              {editors.map(({ id, label }) => (
                <SelectItem hideIndicator key={id} value={id}>
                  {label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
    </SettingsSection>
  );
}
