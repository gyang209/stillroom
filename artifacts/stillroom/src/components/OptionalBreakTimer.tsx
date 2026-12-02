import { useEffect, useState } from "react";
import { breakTimerOptions, formatBreakTime } from "../lib/break-timer";

export function OptionalBreakTimer() {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (endsAt === null) return;

    const update = () => {
      const nextSeconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(nextSeconds);
      if (nextSeconds === 0) {
        setEndsAt(null);
        setFinished(true);
      }
    };

    update();
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [endsAt]);

  const startTimer = (seconds: number) => {
    setFinished(false);
    setSecondsLeft(seconds);
    setEndsAt(Date.now() + seconds * 1000);
  };

  const stopTimer = () => {
    setEndsAt(null);
    setSecondsLeft(null);
    setFinished(false);
  };

  return (
    <section className="sr-break-timer" aria-label="Optional break timer" data-testid="optional-break-timer">
      <h4>Optional timer</h4>
      <p>Choose 30 seconds or 1 minute. You can stop early or skip the timer.</p>
      <div className="sr-break-timer-options">
        {breakTimerOptions.map((option) => (
          <button
            key={option.seconds}
            type="button"
            onClick={() => startTimer(option.seconds)}
            disabled={endsAt !== null}
            data-testid={`button-start-break-timer-${option.seconds}`}
          >
            Start {option.label}
          </button>
        ))}
      </div>
      {secondsLeft !== null && endsAt !== null && (
        <div className="sr-break-timer-running">
          <span>Time left</span>
          <output
            role="timer"
            aria-live="off"
            aria-label={`${secondsLeft} seconds left`}
            data-testid="text-break-timer-countdown"
          >
            {formatBreakTime(secondsLeft)}
          </output>
          <button type="button" onClick={stopTimer} data-testid="button-stop-break-timer">
            Stop timer
          </button>
        </div>
      )}
      {finished && (
        <p className="sr-break-timer-finished" role="status" data-testid="text-break-timer-finished">
          Time is up. You can stop or keep pausing.
        </p>
      )}
    </section>
  );
}
