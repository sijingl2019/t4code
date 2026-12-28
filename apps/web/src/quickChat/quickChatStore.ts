import { ScopedProjectRef, type ScopedThreadRef } from "@t3tools/contracts/environment";
import { QUICK_CHAT_WINDOW_NAME_PREFIX } from "@t3tools/contracts/ipc";
import { ModelSelection } from "@t3tools/contracts/modelSelection";
import { parseThreadLinkPrompt } from "@t3tools/shared/promptLinks";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import { getLocalStorageItem, setLocalStorageItem } from "../hooks/useLocalStorage";
import {
  createPopoutContainer,
  makeNodesWithThisDocument,
  mirrorDocumentStyles,
  stylesLoaded,
} from "../threadPopoutStore";
import { NO_QUICK_CHAT_CONTEXTS, type QuickChatContexts } from "./quickChatContexts";
import type { QuickChatFile } from "./quickChatFiles";
import { quickChatWindowRef } from "./quickChatWindowRef";

export interface QuickChatView {
  readonly window: Window;
  /** Where React draws the box and the reply. */
  readonly content: HTMLElement;
  /** Where menus and tooltips mount. */
  readonly popups: HTMLElement;
  readonly Panel: typeof import("./QuickChatPanel").QuickChatPanel;
  readonly close: () => void;
}

const PROJECT_STORAGE_KEY = "t4code:quick-chat-project:v1";
const MODEL_STORAGE_KEY = "t4code:quick-chat-model:v1";
const StoredProject = Schema.NullOr(ScopedProjectRef);
const StoredModel = Schema.NullOr(ModelSelection);

function readStoredProject(): ScopedProjectRef | null {
  try {
    return getLocalStorageItem(PROJECT_STORAGE_KEY, StoredProject);
  } catch {
    return null;
  }
}

function readStoredModel(): ModelSelection | null {
  try {
    return getLocalStorageItem(MODEL_STORAGE_KEY, StoredModel);
  } catch {
    return null;
  }
}

/** t4code: the floating quick chat. Its chat outlives the window, so reopening shows it again. */
export const useQuickChatStore = create<{
  readonly view: QuickChatView | null;
  readonly threadRef: ScopedThreadRef | null;
  /** Where a new chat starts; null is "No project". */
  readonly projectRef: ScopedProjectRef | null;
  /** The model last picked here, for new chats; null follows the project's default. */
  readonly modelPick: ModelSelection | null;
  /** A model picked for the open chat, and the thread's own that it replaces. */
  readonly threadPick: {
    readonly replaces: ModelSelection;
    readonly selection: ModelSelection;
  } | null;
  /** Counts the chats started here, so a send that ends late cannot replace a newer chat. */
  readonly chat: number;
  /** What the box holds; a link fills it before the window is drawn. */
  readonly draft: string;
  /** The draft as a link left it. Unedited, the next link replaces it. */
  readonly linkedDraft: string;
  /** Files the next message takes along. They upload when it is sent, once its project is known. */
  readonly files: ReadonlyArray<QuickChatFile>;
  readonly contexts: QuickChatContexts;
  /** What was wrong with the last link. */
  readonly linkNotice: string | null;
}>(() => ({
  view: null,
  threadRef: null,
  projectRef: readStoredProject(),
  modelPick: readStoredModel(),
  threadPick: null,
  chat: 0,
  draft: "",
  linkedDraft: "",
  files: [],
  contexts: NO_QUICK_CHAT_CONTEXTS,
  linkNotice: null,
}));

export function startNewQuickChat(): void {
  setQuickChatThread(null);
  useQuickChatStore.setState(({ chat }) => ({ chat: chat + 1, linkNotice: null }));
}

export function setQuickChatDraft(draft: string): void {
  useQuickChatStore.setState({ draft, linkNotice: null });
}

/** Any web page can open such a link, so it only fills the box of a new chat. */
export function fillQuickChatFromLink(search: string): void {
  const prompt = parseThreadLinkPrompt(search);
  if (prompt.ok && prompt.value === null) return;
  startNewQuickChat();
  if (!prompt.ok) {
    useQuickChatStore.setState({ linkNotice: prompt.error });
    return;
  }
  const { text = "", hiddenCharacters = 0 } = prompt.value ?? {};
  const { draft, linkedDraft } = useQuickChatStore.getState();
  const next = draft.trim() === "" || draft === linkedDraft ? text : `${draft}\n${text}`;
  useQuickChatStore.setState({
    draft: next,
    linkedDraft: next,
    linkNotice:
      hiddenCharacters === 0
        ? null
        : "This prompt had hidden characters, which were removed. Check it before you send it.",
  });
}

export function setQuickChatThread(threadRef: ScopedThreadRef | null): void {
  quickChatWindowRef.threadRef = threadRef;
  useQuickChatStore.setState(threadRef === null ? { threadRef, threadPick: null } : { threadRef });
}

export function setQuickChatProject(projectRef: ScopedProjectRef | null): void {
  useQuickChatStore.setState({ projectRef });
  try {
    setLocalStorageItem(PROJECT_STORAGE_KEY, projectRef, StoredProject);
  } catch {
    // Unavailable storage only costs the choice after a restart.
  }
}

/** `replaces` is the open chat's own model, null for a chat not started yet. */
export function setQuickChatModel(
  selection: ModelSelection,
  replaces: ModelSelection | null,
): void {
  useQuickChatStore.setState({
    modelPick: selection,
    threadPick: replaces === null ? null : { replaces, selection },
  });
  try {
    setLocalStorageItem(MODEL_STORAGE_KEY, selection, StoredModel);
  } catch {
    // Unavailable storage only costs the choice after a restart.
  }
}

let opening = false;
let openedWindows = 0;

/** Opens the window, or shows the one there is. */
export async function openQuickChat(
  loadPanel: () => Promise<typeof import("./QuickChatPanel")>,
): Promise<void> {
  const bridge = window.desktopBridge;
  if (!bridge?.quickChat || opening) return;
  if (useQuickChatStore.getState().view !== null) {
    await bridge.quickChat.show();
    return;
  }
  opening = true;
  let child: Window | null = null;
  try {
    openedWindows += 1;
    const name = `${QUICK_CHAT_WINDOW_NAME_PREFIX}${openedWindows}`;
    await bridge.allowThreadPopout(name);
    child = window.open("about:blank", name, "popup");
    if (child === null) return;
    const view = child;
    makeNodesWithThisDocument(view.document);
    const stopMirroringStyles = mirrorDocumentStyles(view.document);
    // The app paints its page color on both; the desktop has to show through here. A sheet, since
    // mirroring replaces the root's inline style whenever the app applies its theme again.
    const seeThrough = view.document.createElement("style");
    seeThrough.textContent =
      "html, body { background: transparent !important; overflow: hidden !important; }";
    view.document.head.append(seeThrough);
    const [{ QuickChatPanel }] = await Promise.all([loadPanel(), stylesLoaded(view.document)]);
    if (view.closed) {
      stopMirroringStyles();
      return;
    }
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      stopMirroringStyles();
      quickChatWindowRef.window = null;
      useQuickChatStore.setState({ view: null });
      view.close();
    };
    view.addEventListener("pagehide", close);
    quickChatWindowRef.window = view;
    useQuickChatStore.setState({
      view: {
        window: view,
        content: createPopoutContainer(view.document),
        popups: createPopoutContainer(view.document),
        Panel: QuickChatPanel,
        close,
      },
    });
    child = null;
    await bridge.quickChat.show();
  } finally {
    child?.close();
    opening = false;
  }
}
