import { ActivityIcon, CheckIcon, CircleCheckIcon, MessageCircleQuestionIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";

import type { SidebarGlyphState } from "./SidebarStatusGlyph.logic";

// Orca turns its ring in 12 steps a second, so the compositor draws no frame per vsync.
const SPINNER_STEPS = { animationTimingFunction: "steps(12)" } as const;

/** Orca's agent state glyph (its AgentStateDot): same shapes, in the theme's nearest colors. */
export function SidebarStatusGlyph(props: {
  state: SidebarGlyphState;
  /** Spoken name; leave out where the row's own label already says the status. */
  label?: string | undefined;
  className?: string | undefined;
}) {
  const { state } = props;
  return (
    <span
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : true}
      data-status-glyph={state}
      className={cn("inline-flex size-3 shrink-0 items-center justify-center", props.className)}
    >
      {state === "working" ? (
        <span
          ref={observeVisibleAnimation}
          style={SPINNER_STEPS}
          // Reduced motion fills the gap so the still ring looks whole.
          className="block size-2 rounded-full border-2 border-warning border-t-transparent motion-safe:visible-animate-spin motion-reduce:border-t-warning"
        />
      ) : state === "done" ? (
        <CircleCheckIcon className="size-3 text-success" />
      ) : state === "attention" ? (
        <MessageCircleQuestionIcon className="size-3 text-warning-foreground" />
      ) : state === "monitoring" ? (
        <ActivityIcon className="size-3 text-warning-foreground" strokeWidth={2.4} />
      ) : (
        <span
          className={cn(
            "block size-1.5 rounded-full",
            state === "failed"
              ? "bg-error"
              : state === "interrupted"
                ? "bg-muted-foreground"
                : "bg-muted-foreground/40",
          )}
        />
      )}
    </span>
  );
}

const BADGE_CLASS_NAMES: Record<SidebarGlyphState, string> = {
  // The ring is its own spinner; reduced motion fills the gap so the still ring looks whole.
  working:
    "border border-warning border-t-transparent bg-sidebar bg-[linear-gradient(var(--status-row-bg,var(--sidebar-row-hover)),var(--status-row-bg,var(--sidebar-row-hover)))] motion-safe:visible-animate-spin motion-reduce:border-t-warning",
  monitoring:
    "border border-warning bg-sidebar bg-[linear-gradient(var(--status-row-bg,var(--sidebar-row-hover)),var(--status-row-bg,var(--sidebar-row-hover)))]",
  attention: "bg-warning",
  failed: "bg-error",
  interrupted: "bg-muted-foreground",
  done: "bg-success text-sidebar",
  idle: "border border-muted-foreground bg-sidebar bg-[linear-gradient(var(--status-row-bg,var(--sidebar-row-hover)),var(--status-row-bg,var(--sidebar-row-hover)))]",
};

/**
 * An agent icon with its state on the bottom-right corner, half the icon's height. Without an icon
 * the state stands alone.
 */
export function SidebarAgentStatus(props: {
  state: SidebarGlyphState;
  label?: string | undefined;
  children: ReactNode;
}) {
  const { state } = props;
  if (!props.children) return <SidebarStatusGlyph state={state} label={props.label} />;
  return (
    <span className="relative inline-flex shrink-0 items-center">
      {props.children}
      <span
        ref={state === "working" ? observeVisibleAnimation : undefined}
        style={state === "working" ? SPINNER_STEPS : undefined}
        role={props.label ? "img" : undefined}
        aria-label={props.label}
        aria-hidden={props.label ? undefined : true}
        data-status-badge={state}
        className={cn(
          // Above the agent icon, which stacks at z-30.
          "absolute -right-0.5 -bottom-px z-40 flex aspect-square h-1/2 items-center justify-center rounded-full",
          BADGE_CLASS_NAMES[state],
        )}
      >
        {state === "done" ? <CheckIcon className="size-full" strokeWidth={5} /> : null}
      </span>
    </span>
  );
}
