import { type ClientSettings, DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Electron from "electron";

import { makeComponentLogger } from "../app/DesktopObservability.ts";
import { getDesktopScheme } from "../electron/ElectronProtocol.ts";
import * as ElectronWindow from "../electron/ElectronWindow.ts";
import * as DesktopClientSettings from "../settings/DesktopClientSettings.ts";
import { toElectronAccelerator } from "../snapShot/snapShot.ts";
import * as DesktopWindow from "./DesktopWindow.ts";
import { toggleQuickChat } from "./QuickChatWindow.ts";

type QuickChatSettings = Pick<ClientSettings, "quickChatEnabled" | "quickChatShortcut">;

/** t4code: the system-wide shortcut of the floating quick chat. */
export class DesktopQuickChat extends Context.Service<
  DesktopQuickChat,
  {
    readonly initialize: Effect.Effect<void>;
    readonly configure: (settings: QuickChatSettings) => Effect.Effect<void>;
    readonly toggle: Effect.Effect<void>;
    /** Opens the box with the prompt of a `t4code://quick-chat?prompt=…` link, never sending it. */
    readonly openLink: (url: string) => Effect.Effect<void>;
    /** The search part of the link to open, "" to only show the box, null for no request. */
    readonly takeRequest: Effect.Effect<string | null>;
    /** Whether the system accepted the shortcut; another app can already own it. */
    readonly shortcutRegistered: Effect.Effect<boolean>;
  }
>()("@t3tools/desktop/window/DesktopQuickChat") {}

export function isQuickChatLink(value: string, isDevelopment: boolean): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === `${getDesktopScheme(isDevelopment)}:` && url.host === "quick-chat";
}

const { logWarning } = makeComponentLogger("desktop-quick-chat");

export const make = Effect.gen(function* () {
  const desktopWindow = yield* DesktopWindow.DesktopWindow;
  const electronWindow = yield* ElectronWindow.ElectronWindow;
  const clientSettings = yield* DesktopClientSettings.DesktopClientSettings;
  const runPromise = Effect.runPromiseWith(yield* Effect.context<never>());
  let registered: string | null = null;
  // Kept until the page asks for it: one that is still loading would miss the action.
  let request: string | null = null;

  const open = Effect.fn("desktop.quickChat.open")(
    function* (link: string | null) {
      request = link === null ? "" : new URL(link).search;
      // The page draws the window, so without one the app itself has to open first.
      if (Option.isNone(yield* electronWindow.main)) {
        yield* desktopWindow.activate;
        return;
      }
      yield* desktopWindow.dispatchMenuAction("quick-chat.open", { reveal: false });
    },
    Effect.catchCause((cause) => logWarning("failed to open the quick chat", { cause })),
  );
  const toggle = Effect.suspend(() => (toggleQuickChat() ? Effect.void : open(null)));

  const unregister = Effect.sync(() => {
    if (registered !== null) Electron.globalShortcut.unregister(registered);
    registered = null;
  });
  yield* Effect.addFinalizer(() => unregister);

  const configure = Effect.fn("desktop.quickChat.configure")(function* (
    settings: QuickChatSettings,
  ) {
    const accelerator = settings.quickChatEnabled
      ? toElectronAccelerator(settings.quickChatShortcut)
      : null;
    if (accelerator === registered) return;
    yield* unregister;
    if (accelerator === null) return;
    yield* Effect.sync(() => {
      if (Electron.globalShortcut.register(accelerator, () => void runPromise(toggle))) {
        registered = accelerator;
      }
    }).pipe(
      Effect.catchCause((cause) =>
        logWarning("could not register the quick chat shortcut", { accelerator, cause }),
      ),
    );
  });

  return DesktopQuickChat.of({
    initialize: clientSettings.get.pipe(
      Effect.flatMap((stored) =>
        configure(Option.getOrElse(stored, () => DEFAULT_CLIENT_SETTINGS)),
      ),
      Effect.catch((error) =>
        logWarning("could not read client settings for the quick chat", {
          message: error.message,
        }),
      ),
    ),
    configure,
    toggle,
    openLink: open,
    takeRequest: Effect.sync(() => {
      const taken = request;
      request = null;
      return taken;
    }),
    shortcutRegistered: Effect.sync(() => registered !== null),
  });
});

export const layer = Layer.effect(DesktopQuickChat, make);
