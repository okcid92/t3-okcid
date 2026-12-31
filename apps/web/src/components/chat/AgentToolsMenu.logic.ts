/** Claude compacts this far below the window it is given. ClaudeAdapter holds the same number. */
const RESERVE_TOKENS = 33_000;
const MAX_WINDOW_TOKENS = 1_000_000;
const THRESHOLDS = [100_000, 200_000, 300_000, 400_000, 500_000, 700_000];

/** The `autoCompactWindow` that makes Claude compact at `threshold` tokens. */
export const compactionWindowFor = (threshold: number) =>
  String(Math.min(threshold + RESERVE_TOKENS, MAX_WINDOW_TOKENS));

/** The thresholds to offer, with the saved one when it was typed in Settings. */
export function compactionOptions(window: string) {
  const selected = window === "" ? null : Number(window) - RESERVE_TOKENS;
  const thresholds =
    selected === null || THRESHOLDS.includes(selected)
      ? THRESHOLDS
      : [...THRESHOLDS, selected].sort((left, right) => left - right);
  return { selected, thresholds };
}
