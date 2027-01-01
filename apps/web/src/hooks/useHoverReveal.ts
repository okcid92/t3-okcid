import { useEffect, useRef, useState, type RefObject } from "react";

import { isElementOfAnyWindow, useOwnerWindow } from "../lib/ownerWindow";

/** "closing" lasts for the exit transition, so the panel keeps its layer while it slides out. */
export type HoverRevealPhase = "closed" | "open" | "closing";

const OPEN_DELAY_MS = 70;
// Longer than the edge's, so crossing the button on the way to another one reveals nothing.
const TRIGGER_OPEN_DELAY_MS = 160;
/** Covers the exit transition of the `hover-reveal` utility. */
const EXIT_MS = 260;
const CLOSE_DELAY_MS = 220;
// The pointer may graze the gap around a floating panel without closing it.
const PANEL_MARGIN_PX = 16;

const isOver = (element: Element | null, x: number, y: number, margin = 0) => {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  return (
    x >= rect.left - margin &&
    x <= rect.right + margin &&
    y >= rect.top - margin &&
    y <= rect.bottom + margin
  );
};

/** Marks the button that reveals a side's panel on hover and keeps it open on click. */
export const hoverRevealTriggerProps = (side: "left" | "right") => ({
  "data-hover-reveal-trigger": side,
});

/**
 * Opens a panel while the mouse rests on its edge zone or its button, and closes it once the
 * mouse is gone. A panel that stops being pinned slides out instead of vanishing.
 */
export function useHoverReveal({
  side,
  enabled,
  pinned,
}: {
  side: "left" | "right";
  enabled: boolean;
  pinned: boolean;
}): {
  phase: HoverRevealPhase;
  zoneRef: RefObject<HTMLDivElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
} {
  const view = useOwnerWindow();
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<HoverRevealPhase>("closed");
  const [previous, setPrevious] = useState({ enabled, pinned });
  if (previous.enabled !== enabled || previous.pinned !== pinned) {
    setPrevious({ enabled, pinned });
    setPhase(enabled && previous.pinned && !pinned ? "closing" : "closed");
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the window's pointer, because the edge zone must not take clicks from the scrollbar under it
  useEffect(() => {
    if (!enabled) return;
    const root = view.document.documentElement;
    let open = false;
    let opening = false;
    // The click that unpins leaves the mouse on the button, which must not reveal the panel again.
    let triggerArmed = false;
    let dragging = false;
    let contextMenu = false;
    let timer: number | null = null;
    const cancel = () => {
      if (timer !== null) view.clearTimeout(timer);
      timer = null;
    };
    const schedule = (run: () => void, delay: number) => {
      timer = view.setTimeout(() => {
        timer = null;
        run();
      }, delay);
    };
    const show = () => {
      opening = false;
      open = true;
      setPhase("open");
    };
    const hide = () => {
      // A menu, a field being typed in or a dragged row still needs the panel.
      if (
        dragging ||
        contextMenu ||
        view.document.querySelector("[data-context-menu]") ||
        panelRef.current?.querySelector(
          "[data-popup-open], :is(input, textarea, [contenteditable]):focus",
        )
      ) {
        schedule(hide, CLOSE_DELAY_MS);
        return;
      }
      open = false;
      setPhase("closing");
      schedule(() => setPhase("closed"), EXIT_MS);
    };
    schedule(() => setPhase("closed"), EXIT_MS);
    const leave = () => {
      if (open) {
        if (timer === null) schedule(hide, CLOSE_DELAY_MS);
      } else if (opening) {
        opening = false;
        cancel();
        setPhase("closed");
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const { clientX: x, clientY: y } = event;
      const overEdge = isOver(zoneRef.current, x, y);
      const overTrigger =
        isElementOfAnyWindow(event.target) &&
        event.target.closest(`[data-hover-reveal-trigger="${side}"]`) !== null;
      if (!overTrigger) triggerArmed = true;
      const overZone = overEdge || (overTrigger && triggerArmed);
      if (open) {
        if (overZone || isOver(panelRef.current, x, y, PANEL_MARGIN_PX)) cancel();
        else {
          contextMenu = false;
          leave();
        }
        return;
      }
      if (!overZone || event.buttons !== 0) leave();
      else if (!opening) {
        cancel();
        opening = true;
        schedule(show, overEdge ? OPEN_DELAY_MS : TRIGGER_OPEN_DELAY_MS);
      }
    };
    const isInPanel = (event: Event) =>
      isElementOfAnyWindow(event.target) && panelRef.current?.contains(event.target) === true;
    // The desktop menu is native: it sends no moves while open, and its actions can edit a row.
    const onContextMenu = (event: MouseEvent) => {
      contextMenu = isInPanel(event);
    };
    const onDragStart = (event: DragEvent) => {
      dragging = isInPanel(event);
    };
    const onDragEnd = () => {
      dragging = false;
    };
    view.addEventListener("pointermove", onPointerMove, { passive: true });
    // Frames and web views swallow the moves, and the window's edge ends them.
    root.addEventListener("pointerleave", leave);
    view.addEventListener("contextmenu", onContextMenu, true);
    view.addEventListener("dragstart", onDragStart);
    view.addEventListener("dragend", onDragEnd);
    return () => {
      cancel();
      view.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerleave", leave);
      view.removeEventListener("contextmenu", onContextMenu, true);
      view.removeEventListener("dragstart", onDragStart);
      view.removeEventListener("dragend", onDragEnd);
    };
  }, [enabled, side, view]);

  return { phase: enabled ? phase : "closed", zoneRef, panelRef };
}
