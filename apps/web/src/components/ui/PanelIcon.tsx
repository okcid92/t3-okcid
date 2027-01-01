export function PanelIcon({ panel }: { panel: "agent" | "split" | "terminal" | "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5 opacity-100"
    >
      {panel === "agent" ? (
        <>
          <rect x="2.75" y="2.75" width="14.5" height="14.5" rx="3.5" />
          <path d="m11.75 6.5-3.5 7" />
        </>
      ) : (
        <>
          <rect x="1.75" y="3" width="16.5" height="14" rx="2.25" />
          <path
            d={
              panel === "terminal"
                ? "m5.5 7 3 3-3 3m5.5 0h3.5"
                : panel === "split"
                  ? "M11.5 3v14"
                  : panel === "left"
                    ? "M5.75 7.5v5"
                    : "M14.25 7.5v5"
            }
          />
        </>
      )}
    </svg>
  );
}
