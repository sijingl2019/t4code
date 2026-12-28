import * as Electron from "electron";

import { QUICK_CHAT_WINDOW_NAME_PREFIX } from "@t3tools/contracts/ipc";

/** t4code: the floating quick chat, a window the main page draws into like a thread pop-out. */
const WIDTH = 720;
const INITIAL_HEIGHT = 96;
const EDGE_GAP = 16;

let quickChat: Electron.BrowserWindow | null = null;

export const isQuickChatWindowName = (name: string): boolean =>
  name.startsWith(QUICK_CHAT_WINDOW_NAME_PREFIX);

/** Upper middle of the display, leaving room for the reply below the box. */
export function quickChatPlacement(workArea: Electron.Rectangle): { x: number; y: number } {
  return {
    x: Math.round(workArea.x + Math.max(0, workArea.width - WIDTH) / 2),
    y: Math.round(workArea.y + workArea.height * 0.16),
  };
}

/** Keeps the bottom edge on the display; the page scrolls what does not fit. */
export function quickChatHeight(requested: number, y: number, workArea: Electron.Rectangle) {
  const available = workArea.y + workArea.height - EDGE_GAP - y;
  return Math.round(Math.max(INITIAL_HEIGHT, Math.min(requested, available)));
}

const cursorDisplay = () =>
  Electron.screen.getDisplayNearestPoint(Electron.screen.getCursorScreenPoint());

export function quickChatWindowOptions(): Electron.BrowserWindowConstructorOptions {
  return {
    ...quickChatPlacement(cursorDisplay().workArea),
    width: WIDTH,
    height: INITIAL_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
  };
}

export function attachQuickChatWindow(
  window: Electron.BrowserWindow,
  platform: NodeJS.Platform,
  onVisibleChange: (visible: boolean) => void,
): void {
  quickChat = window;
  window.setAlwaysOnTop(true, "floating");
  if (platform === "darwin") {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  window.on("show", () => onVisibleChange(true));
  window.on("hide", () => onVisibleChange(false));
  window.once("closed", () => {
    if (quickChat === window) quickChat = null;
  });
}

export const isQuickChatWindow = (window: Electron.BrowserWindow): boolean => window === quickChat;

const openQuickChat = () => (quickChat === null || quickChat.isDestroyed() ? null : quickChat);

/** Shows the window where the user is working; on that display already, it stays where it was put. */
export function showQuickChat(): boolean {
  const window = openQuickChat();
  if (window === null) return false;
  const display = cursorDisplay();
  const bounds = window.getBounds();
  if (Electron.screen.getDisplayMatching(bounds).id !== display.id) {
    const { x, y } = quickChatPlacement(display.workArea);
    window.setBounds({
      x,
      y,
      width: WIDTH,
      height: quickChatHeight(bounds.height, y, display.workArea),
    });
  }
  window.show();
  window.focus();
  return true;
}

export function hideQuickChat(): void {
  openQuickChat()?.hide();
}

/** False when the page has not opened the window yet. */
export function toggleQuickChat(): boolean {
  const window = openQuickChat();
  if (window === null) return false;
  // One left behind another app comes forward instead of disappearing.
  if (window.isVisible() && window.isFocused()) window.hide();
  else showQuickChat();
  return true;
}

export function setQuickChatHeight(requested: number): void {
  const window = openQuickChat();
  if (window === null) return;
  const bounds = window.getBounds();
  const { workArea } = Electron.screen.getDisplayMatching(bounds);
  const height = quickChatHeight(requested, bounds.y, workArea);
  if (height !== bounds.height) {
    window.setBounds({ x: bounds.x, y: bounds.y, width: WIDTH, height });
  }
}
