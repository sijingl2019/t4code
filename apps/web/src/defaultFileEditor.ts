import { useAtomValue } from "@effect/atom-react";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type EditorId } from "@t3tools/contracts/editor";
import { mediaKindFromPath } from "@t3tools/shared/mediaPreview";

import { documentChipKindForFileName } from "./pierre-icons";
import { useClientSettings } from "./hooks/useSettings";
import { useRemoteOpenResolution } from "./remoteOpen";
import { serverEnvironment } from "./state/server";
import { useEnvironmentScope } from "./state/session";

/** The external editor a plain file click opens, or null when it opens in the app. */
export function useDefaultFileEditor(environmentId: EnvironmentId | null): EditorId | null {
  const target = useClientSettings((settings) => settings.fileOpenTarget);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const remoteOpen = useRemoteOpenResolution(environmentId);
  const available = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => target !== "app" && config?.availableEditors.includes(target) === true,
  );
  return target !== "app" &&
    available &&
    canOperate &&
    remoteOpen.isResolved &&
    remoteOpen.state.mode === "local-exec"
    ? target
    : null;
}

/** Images, audio, video, PDFs and Office files keep the in-app viewer: a code editor cannot show them. */
export function opensInCodeEditor(path: string): boolean {
  return documentChipKindForFileName(path) === undefined && mediaKindFromPath(path) === null;
}
