import type { StillroomIdea } from "@workspace/api-client-react";
import { OptionalBreakTimer } from "./OptionalBreakTimer";

// Optional metadata keeps earlier saved AI replies readable.
export function CopingMethodDetails({
  idea,
  showPauseTimer = false,
}: {
  idea: StillroomIdea;
  showPauseTimer?: boolean;
}) {
  return (
    <div className="sr-method-details">
      {idea.steps?.length ? (
        <ol className="sr-method-steps">
          {idea.steps.map((step, index) => <li key={index}>{step}</li>)}
        </ol>
      ) : <p>{idea.suggestion}</p>}
      {showPauseTimer && <OptionalBreakTimer />}
      {idea.safetyNote && (
        <p className="sr-method-safety" role="note"><strong>Stop or skip:</strong> {idea.safetyNote}</p>
      )}
      {idea.evidenceLabel && (
        <details className="sr-method-evidence">
          <summary>{idea.evidenceLabel} <span>· Evidence and limits</span></summary>
          <p>{idea.evidenceNote}</p>
          {idea.reviewedOn && <p>Sources reviewed: <time dateTime={idea.reviewedOn}>{idea.reviewedOn}</time></p>}
          <p>These app steps are adaptations, not a tested treatment or a promise of benefit.</p>
        </details>
      )}
      {idea.sources?.length ? (
        <div className="sr-method-sources" aria-label={`Sources for ${idea.title}`}>
          <strong>Read the source{idea.sources.length > 1 ? "s" : ""}:</strong>
          <ul>
            {idea.sources.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}<span className="sr-only"> (opens in a new tab)</span></a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!idea.evidenceLabel && <p>{idea.fitNote}</p>}
    </div>
  );
}
