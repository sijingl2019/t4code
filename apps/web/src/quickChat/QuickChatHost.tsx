import { RouterContextProvider, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { createPopoutRouter } from "../components/ThreadPopoutHost";
import { PortalContainerContext } from "../components/ui/portal-container";
import { SharedTooltipProvider } from "../components/ui/shared-tooltip";
import { OwnerWindowContext } from "../lib/ownerWindow";
import { fillQuickChatFromLink, openQuickChat, useQuickChatStore } from "./quickChatStore";

/** t4code: opens the floating quick chat when the desktop app asks, and draws it. */
export function QuickChatHost() {
  const view = useQuickChatStore((state) => state.view);
  const router = useRouter();
  const chat = useQuickChatStore((state) => state.chat);
  const [windowRouter] = useState(() => createPopoutRouter(router));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for the desktop shortcut and closes the native window with the app shell
  useEffect(() => {
    const openRequested = async () => {
      const search = await window.desktopBridge?.quickChat?.takeRequest();
      if (search === undefined || search === null) return;
      fillQuickChatFromLink(search);
      await openQuickChat(() => import("./QuickChatPanel"));
    };
    const open = () =>
      void openRequested().catch((error: unknown) =>
        console.error("Could not open the quick chat", error),
      );
    const stop = window.desktopBridge?.onMenuAction((action) => {
      if (action === "quick-chat.open") open();
    });
    // One made while the page was loading.
    open();
    return () => {
      stop?.();
      useQuickChatStore.getState().view?.close();
    };
  }, []);
  if (view === null) return null;
  const { Panel } = view;
  return createPortal(
    <RouterContextProvider router={windowRouter}>
      <OwnerWindowContext value={view.window}>
        <PortalContainerContext value={view.popups}>
          <SharedTooltipProvider>
            <Panel key={chat} view={view} />
          </SharedTooltipProvider>
        </PortalContainerContext>
      </OwnerWindowContext>
    </RouterContextProvider>,
    view.content,
  );
}
