import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopQuickChat from "../../window/DesktopQuickChat.ts";
import { hideQuickChat, setQuickChatHeight, showQuickChat } from "../../window/QuickChatWindow.ts";
import * as IpcChannels from "../channels.ts";
import * as DesktopIpc from "../DesktopIpc.ts";

export const showQuickChatWindow = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.QUICK_CHAT_SHOW_CHANNEL,
  payload: Schema.Void,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.quickChat.show")(function* () {
    yield* Effect.sync(showQuickChat);
  }),
});

export const takeQuickChatRequest = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.QUICK_CHAT_TAKE_REQUEST_CHANNEL,
  payload: Schema.Void,
  result: Schema.NullOr(Schema.String),
  handler: Effect.fn("desktop.ipc.quickChat.takeRequest")(function* () {
    return yield* (yield* DesktopQuickChat.DesktopQuickChat).takeRequest;
  }),
});

export const hideQuickChatWindow = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.QUICK_CHAT_HIDE_CHANNEL,
  payload: Schema.Void,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.quickChat.hide")(function* () {
    yield* Effect.sync(hideQuickChat);
  }),
});

export const resizeQuickChatWindow = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.QUICK_CHAT_HEIGHT_CHANNEL,
  payload: Schema.Finite,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.quickChat.setHeight")(function* (height) {
    yield* Effect.sync(() => setQuickChatHeight(height));
  }),
});

export const isQuickChatShortcutRegistered = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.QUICK_CHAT_SHORTCUT_REGISTERED_CHANNEL,
  payload: Schema.Void,
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.quickChat.shortcutRegistered")(function* () {
    return yield* (yield* DesktopQuickChat.DesktopQuickChat).shortcutRegistered;
  }),
});
