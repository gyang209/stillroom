export const breakTimerOptions = [
  { seconds: 30, label: "30 seconds" },
  { seconds: 60, label: "1 minute" },
] as const;

export function formatBreakTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}
