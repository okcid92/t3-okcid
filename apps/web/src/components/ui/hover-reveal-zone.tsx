import type { RefObject } from "react";

import { cn } from "~/lib/utils";

/** The strip that reveals a hidden side panel, marked by a small handle. It never takes clicks. */
export function HoverRevealZone({
  className,
  ref,
  side,
  visible,
}: {
  className?: string;
  ref: RefObject<HTMLDivElement | null>;
  side: "left" | "right";
  visible: boolean;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none flex w-2.5 items-center",
        side === "left" ? "left-0 justify-start pl-1" : "right-0 justify-end pr-1",
        className,
      )}
      data-slot="hover-reveal-zone"
      ref={ref}
    >
      <span
        className={cn(
          "h-10 w-1 rounded-full bg-foreground/20 transition-opacity duration-200 motion-reduce:transition-none",
          !visible && "opacity-0",
        )}
      />
    </div>
  );
}
