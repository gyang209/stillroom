export function remainingTurnSeconds(resetAt: string | null, nowMs = Date.now()): number | null {
  if (!resetAt) return null;
  const resetAtMs = Date.parse(resetAt);
  if (!Number.isFinite(resetAtMs)) return null;
  return Math.max(0, Math.ceil((resetAtMs - nowMs) / 1000));
}

export function formatTurnCountdown(seconds: number | null): string {
  if (seconds === null) return "—";
  const safeSeconds = Math.max(0, Math.ceil(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  const formattedMinutes = String(minutes).padStart(2, "0");
  const formattedSeconds = String(remainingSeconds).padStart(2, "0");
  return hours > 0
    ? `${hours}:${formattedMinutes}:${formattedSeconds}`
    : `${formattedMinutes}:${formattedSeconds}`;
}
