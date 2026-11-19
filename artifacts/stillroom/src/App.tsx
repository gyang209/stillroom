import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Coffee,
  Clock3,
  Database,
  Download,
  FileText,
  Hand,
  Headphones,
  HeartPulse,
  Leaf,
  MessageCircle,
  Minus,
  Move3d,
  Pause,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Volume2,
  Wind,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  createDiaryId,
  diaryExperiences,
  formatDiaryBackup,
  loadDiaryEntries,
  parseDiaryBackup,
  saveDiaryEntries,
  strategyOutcomes,
  type DiaryEntry,
  type DiaryEntryDraft,
  type DiaryStrategy,
  type StrategyOutcome,
} from "./lib/diary-storage";

type Moment = {
  id: string;
  label: string;
  note: string;
  icon: LucideIcon;
};

type MomentGroup = {
  id: string;
  label: string;
  moments: Moment[];
};

type Idea = {
  id: string;
  title: string;
  summary: string;
  detail: string;
  icon: LucideIcon;
  tag: string;
  sources: { label: string; url: string }[];
};

type AiReflection = {
  summary: string;
  ideas: { title: string; suggestion: string; fitNote: string }[];
};

type AiRecord = {
  id: number;
  input: string;
  output: AiReflection | { message: string };
  status: "processing" | "succeeded" | "failed";
  isSample: boolean;
  createdAt: string;
};

type MonthlyUsage = {
  source: "app_estimate";
  model: string;
  capUsd: number;
  estimatedUsedUsd: number;
  remainingUsd: number;
  trackedRequests: number;
};

type IdeaOutcome = "not_tried" | "helped" | "did_not_help" | "unsure";
type SelectedReflectionIdea = { id: string; title: string };
type ReflectionSnapshotIdea = SelectedReflectionIdea & { outcome: IdeaOutcome; reflection: string };

const ideaOutcomeLabels: Record<IdeaOutcome, string> = {
  not_tried: "Not tried yet",
  helped: "Felt useful",
  did_not_help: "Did not feel useful",
  unsure: "Not sure",
};

const momentGroups: MomentGroup[] = [
  {
    id: "sensory-inputs",
    label: "Sensory input",
    moments: [
      { id: "noise", label: "Sound and hearing", note: "Voices, music, traffic, or alerts", icon: Volume2 },
      { id: "bright", label: "Light and visual activity", note: "Bright lights, screens, motion, or visual clutter", icon: Sun },
      { id: "touch", label: "Touch and textures", note: "Clothing, surfaces, contact, or personal space", icon: Hand },
      { id: "smell-taste", label: "Smells and tastes", note: "Strong or unfamiliar scents, flavors, or food smells", icon: Coffee },
      { id: "movement-balance", label: "Movement and balance", note: "Moving, balancing, or changes in orientation", icon: Move3d },
      { id: "body-position", label: "Body position and effort", note: "Posture, pressure, or how much effort a movement takes", icon: Wind },
      { id: "internal-cues", label: "Internal body cues", note: "Noticing signals such as hunger, temperature, or heartbeat", icon: HeartPulse },
    ],
  },
  {
    id: "related-load",
    label: "Other kinds of load",
    moments: [
      { id: "social", label: "Social interaction", note: "Conversation, company, expectations, or social attention", icon: MessageCircle },
      { id: "switching", label: "Tasks and changes", note: "Many tasks, shifting attention, time pressure, or changing plans", icon: ArrowDownRight },
      { id: "overlap", label: "Several things at once", note: "Different sounds, people, tasks, or surroundings overlapping", icon: CircleHelp },
    ],
  },
];
const moments = momentGroups.flatMap((group) => group.moments);

const ideas: Idea[] = [
  {
    id: "input",
    title: "Turn down one thing",
    summary: "Choose a single source of input to soften, if you can.",
    detail: "If it feels useful and practical, you could lower a device's volume, step away from one screen, or choose a quieter spot. Change only what you want; no adjustment is required.",
    icon: Headphones,
    tag: "A small environment shift",
    sources: [{ label: "NHS England sensory-friendly resource pack", url: "https://www.england.nhs.uk/long-read/sensory-friendly-resource-pack" }],
  },
  {
    id: "pause",
    title: "Take a brief pause",
    summary: "Let the next minute be a little less full.",
    detail: "If you want, pause between tasks, sit somewhere comfortable, or take a moment to unwind. There is no required breathing pattern or posture; continue whenever you choose.",
    icon: Pause,
    tag: "Low effort",
    sources: [{ label: "CDC guidance on managing stress", url: "https://www.cdc.gov/mental-health/living-with/index.html" }],
  },
  {
    id: "ground",
    title: "Notice something neutral",
    summary: "Rest your attention on an ordinary detail nearby.",
    detail: "You might notice the shape of a table, a steady color, or the feeling of your feet supported by the floor. This is optional. If it does not feel comfortable, skip it and choose another idea.",
    icon: Leaf,
    tag: "Optional, at your pace",
    sources: [{ label: "WHO: Doing What Matters in Times of Stress", url: "https://cdn.who.int/media/docs/default-source/thailand/doing-what-matters-in-times-of-stress-eng.pdf?sfvrsn=d166ad74_1" }],
  },
  {
    id: "support",
    title: "Reach out to someone you trust",
    summary: "A little company or practical help may be welcome.",
    detail: "If you want, send a simple message such as “Could you sit with me for a bit?” or “Can we make this quieter?” You do not need to explain more than feels right.",
    icon: MessageCircle,
    tag: "Connection",
    sources: [{ label: "CDC guidance on managing stress", url: "https://www.cdc.gov/mental-health/living-with/index.html" }],
  },
];

function CareNotice() {
  return (
    <aside className="selfreg-care-alert" role="note" aria-label="Important care and urgent-help information" data-testid="notice-care-precaution">
      <span className="selfreg-care-alert-icon" aria-hidden="true">
        <AlertTriangle size={17} strokeWidth={2} />
      </span>
      <div>
        <strong>Stillroom does not diagnose or treat and is not a substitute for professional mental-health care.</strong>
        <p>If you may be in immediate danger, contact local emergency services or a crisis support service where you are.</p>
      </div>
    </aside>
  );
}

function useMonthlyUsage() {
  const [usage, setUsage] = useState<MonthlyUsage | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/stillroom/usage", { cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as MonthlyUsage | { error?: string };
      if (!response.ok || !("capUsd" in payload)) {
        throw new Error("The monthly AI estimate could not be loaded.");
      }
      setUsage(payload);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "The monthly AI estimate could not be loaded.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { usage, error, refresh };
}

function formatEstimateUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(amount);
}

function MonthlySpendMeter({ usage, error }: { usage: MonthlyUsage | null; error: string }) {
  if (!usage) {
    return (
      <section className="sr-monthly-budget" aria-label="Monthly OpenAI estimate" data-testid="panel-monthly-budget">
        <strong>Monthly AI estimate</strong>
        <p>{error || "Loading this month’s estimated usage…"}</p>
      </section>
    );
  }

  const percentUsed = Math.min(100, Math.max(0, (usage.estimatedUsedUsd / usage.capUsd) * 100));
  return (
    <section className="sr-monthly-budget" aria-label="Monthly OpenAI estimate" data-testid="panel-monthly-budget">
      <div className="sr-monthly-budget-heading">
        <div>
          <strong>Monthly OpenAI estimate cap: {formatEstimateUsd(usage.capUsd)}</strong>
          <span>{formatEstimateUsd(usage.remainingUsd)} estimated remaining this UTC month</span>
        </div>
        <b>{formatEstimateUsd(usage.estimatedUsedUsd)} used</b>
      </div>
      <div
        className="sr-monthly-budget-track"
        role="progressbar"
        aria-label="Estimated Stillroom OpenAI usage this month"
        aria-valuemin={0}
        aria-valuemax={usage.capUsd}
        aria-valuenow={Math.min(usage.capUsd, usage.estimatedUsedUsd)}
        aria-valuetext={`${formatEstimateUsd(usage.remainingUsd)} estimated remaining of ${formatEstimateUsd(usage.capUsd)}`}
        data-testid="progress-monthly-budget"
      >
        <span style={{ width: `${percentUsed}%` }} />
      </div>
      <p>
        Aggregate app-side estimate across tracked {usage.model} requests this UTC month ({usage.trackedRequests} tracked). It excludes older untracked calls and other OpenAI account use; it is not your OpenAI bill or a provider-enforced spending cap.{" "}
        <a href="https://developers.openai.com/api/docs/models/gpt-5-nano" target="_blank" rel="noreferrer">Rate source</a>
      </p>
    </section>
  );
}

function PrivacyDataDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="sr-privacy-dialog"
      aria-labelledby="privacy-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      data-testid="dialog-privacy-data"
    >
      <div className="sr-privacy-dialog-heading">
        <div>
          <span className="selfreg-overline"><span className="selfreg-overline-line" />Privacy &amp; data</span>
          <h2 id="privacy-dialog-title">Your information, clearly explained</h2>
        </div>
        <button type="button" className="sr-privacy-dialog-close" onClick={onClose} aria-label="Close privacy and data information" data-testid="button-close-privacy">
          <X size={19} />
        </button>
      </div>
      <div className="sr-privacy-dialog-body">
        <section>
          <h3>What Stillroom collects</h3>
          <p><strong>Diary:</strong> Your notes, experiences, strategies, and outcomes are saved in this browser only. They are not sent to Stillroom’s server or OpenAI.</p>
          <p><strong>Optional AI reflection:</strong> If you consent, the note you submit, selected check-in themes, selected Step 2 ideas, and your feedback about them are sent to OpenAI (GPT-5 Nano). Stillroom stores that request, the AI reply, and a timestamp in its database.</p>
        </section>
        <section>
          <h3>Who can see it</h3>
          <p><strong>Diary:</strong> Anyone with access to this browser profile may be able to see its saved diary. Browser storage is not encrypted.</p>
          <p><strong>AI records:</strong> Your real records appear on the AI Records page for this browser session; other ordinary visitors cannot see them there. OpenAI processes the submitted details, and people with access to Stillroom’s app database may be able to view the saved request and reply. Fictional examples are labeled.</p>
        </section>
        <section>
          <h3>Monthly AI estimate</h3>
          <p>Stillroom’s aggregate app-side estimate uses a $5 monthly cap and reported GPT-5 Nano token usage. All visitors can see the aggregate amount remaining, but not other people’s prompts or records. It covers tracked requests this UTC month; older untracked requests and other OpenAI account usage are excluded. This is not a provider-enforced spending limit.</p>
        </section>
        <section>
          <h3>How to delete data</h3>
          <p><strong>Diary:</strong> Open My diary, select the trash icon beside a page, and confirm. To remove all local diary data at once, clear this site’s data in your browser settings. Download a backup first if you may want to keep it.</p>
          <p className="sr-privacy-dialog-warning"><strong>AI records cannot currently be deleted in the app.</strong> Clearing browser cookies may make them disappear from this session’s records page, but it does not erase the saved copy from Stillroom’s database.</p>
        </section>
        <p className="sr-privacy-dialog-reminder">Share only what you choose. Avoid names or details you would not want processed by OpenAI or stored with your AI record.</p>
      </div>
    </dialog>
  );
}

const guidedPauseSteps = [
  {
    title: "Nothing to solve for this moment",
    copy: "You can let this be a pause without needing to figure anything out. There is no need to change what you’re doing or how you’re sitting.",
  },
  {
    title: "Let this minute stay simple",
    copy: "You can leave things as they are. There is no task to finish and no particular feeling you need to reach.",
  },
  {
    title: "Choose what happens next",
    copy: "When you’re ready, continue with what you were doing, take another pause, or choose a different idea. Any choice is okay.",
  },
];

function GuidedPause() {
  const [isStarted, setIsStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [isComplete, setIsComplete] = useState(false);

  const stopPause = () => {
    setIsStarted(false);
    setStepIndex(0);
    setIsComplete(false);
  };

  const advanceStep = () => {
    if (stepIndex === guidedPauseSteps.length - 1) {
      setIsComplete(true);
      return;
    }
    setStepIndex((current) => current + 1);
  };

  return (
    <section className="selfreg-guided-pause" aria-label="Optional guided pause" data-testid="guided-pause">
      <div className="selfreg-pause-care" role="note" data-testid="notice-guided-pause-care">
        <strong>Stillroom does not diagnose or treat and is not a substitute for professional mental-health care.</strong>
        <span>If you may be in immediate danger, contact local emergency services or a crisis support service where you are.</span>
      </div>
      {!isStarted ? (
        <div className="selfreg-pause-intro">
          <span className="selfreg-pause-label">OPTIONAL · NO EXERCISE REQUIRED</span>
          <h3>A brief guided pause</h3>
          <p>A few gentle prompts, at your pace. You can stop or skip any step at any time. No breathing or sensory exercise is required.</p>
          <button className="selfreg-pause-button is-primary" type="button" onClick={() => setIsStarted(true)} data-testid="button-start-guided-pause">
            Start the pause <ArrowRight size={15} />
          </button>
        </div>
      ) : isComplete ? (
        <div className="selfreg-pause-step" aria-live="polite">
          <span className="selfreg-pause-label">PAUSE COMPLETE</span>
          <h3>That’s enough for now.</h3>
          <p>You can return to your day or choose another idea. Nothing needs to be recorded.</p>
          <div className="selfreg-pause-actions">
            <button className="selfreg-pause-button" type="button" onClick={stopPause} data-testid="button-close-guided-pause">Close pause</button>
            <button className="selfreg-pause-button is-primary" type="button" onClick={() => { setStepIndex(0); setIsComplete(false); }} data-testid="button-restart-guided-pause">
              Start again <RotateCcw size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="selfreg-pause-step" aria-live="polite" data-testid="guided-pause-step">
          <div className="selfreg-pause-step-top">
            <span className="selfreg-pause-label">STEP {stepIndex + 1} OF {guidedPauseSteps.length}</span>
            <button className="selfreg-pause-stop" type="button" onClick={stopPause} data-testid="button-stop-guided-pause">Stop pause</button>
          </div>
          <h3>{guidedPauseSteps[stepIndex].title}</h3>
          <p>{guidedPauseSteps[stepIndex].copy}</p>
          <div className="selfreg-pause-actions">
            <button className="selfreg-pause-button" type="button" onClick={advanceStep} data-testid="button-skip-pause-step">Skip this step</button>
            <button className="selfreg-pause-button is-primary" type="button" onClick={advanceStep} data-testid="button-continue-pause-step">
              {stepIndex === guidedPauseSteps.length - 1 ? "Finish pause" : "Continue"} <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function CategorySources() {
  return (
    <details className="selfreg-category-sources" data-testid="details-category-sources">
      <summary>How these prompts were chosen</summary>
      <p>
        The sensory examples draw on NHS guidance and peer-reviewed descriptions. No universal or ranked
        list was found; these optional prompts are for reflection, not diagnosis. Social and task demands
        are shown separately from sensory input.
      </p>
      <ul>
        <li><a href="https://www.nelft.nhs.uk/sensory-processing" target="_blank" rel="noreferrer">Sensory processing — NELFT NHS Foundation Trust</a></li>
        <li><a href="https://www.england.nhs.uk/long-read/sensory-friendly-resource-pack" target="_blank" rel="noreferrer">Sensory-friendly resource pack — NHS England</a></li>
        <li><a href="https://www.autismcentral.nhs.uk/guidance/sensory-differences" target="_blank" rel="noreferrer">Sensory differences — NHS Autism Central</a></li>
        <li><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10091684/" target="_blank" rel="noreferrer">A working taxonomy for describing sensory differences — Molecular Autism</a></li>
        <li><a href="https://pubmed.ncbi.nlm.nih.gov/28185369/" target="_blank" rel="noreferrer">Sensory overload: A concept analysis — PubMed</a></li>
      </ul>
    </details>
  );
}

function AiReflectionPanel({
  selectedContexts,
  selectedIdeas,
  onOpenRecords,
}: {
  selectedContexts: string[];
  selectedIdeas: SelectedReflectionIdea[];
  onOpenRecords: () => void;
}) {
  const [narrative, setNarrative] = useState("");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reflection, setReflection] = useState<AiReflection | null>(null);
  const [remainingRequests, setRemainingRequests] = useState<number | null>(null);
  const [ideaFeedback, setIdeaFeedback] = useState<Record<string, { outcome: IdeaOutcome; reflection: string }>>({});
  const [submittedRequest, setSubmittedRequest] = useState<{
    narrative: string;
    contexts: string[];
    selectedStrategies: ReflectionSnapshotIdea[];
  } | null>(null);
  const { usage: monthlyUsage, error: monthlyUsageError, refresh: refreshMonthlyUsage } = useMonthlyUsage();
  const selectedIdeaTitles = submittedRequest?.selectedStrategies.map((idea) => idea.title) ?? [];
  const formatList = (items: string[]) => {
    if (items.length < 2) return items[0] ?? "none";
    return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
  };

  useEffect(() => {
    setIdeaFeedback((current) => {
      const next: Record<string, { outcome: IdeaOutcome; reflection: string }> = {};
      for (const idea of selectedIdeas) {
        next[idea.id] = current[idea.id] ?? { outcome: "not_tried", reflection: "" };
      }
      const currentIds = Object.keys(current);
      const nextIds = Object.keys(next);
      if (
        currentIds.length === nextIds.length &&
        nextIds.every((id) => current[id]?.outcome === next[id]?.outcome && current[id]?.reflection === next[id]?.reflection)
      ) {
        return current;
      }
      return next;
    });
  }, [selectedIdeas]);

  const createReflection = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setReflection(null);
    setSubmittedRequest(null);
    setLoading(true);
    const requestSnapshot = {
      narrative: narrative.trim(),
      contexts: [...selectedContexts],
      selectedStrategies: selectedIdeas.map((idea) => ({
        ...idea,
        outcome: ideaFeedback[idea.id]?.outcome ?? "not_tried" as IdeaOutcome,
        reflection: ideaFeedback[idea.id]?.reflection.trim() ?? "",
      })),
    };
    try {
      const response = await fetch("/api/stillroom/reflect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          narrative: requestSnapshot.narrative,
          contexts: requestSnapshot.contexts,
          consent,
          selectedStrategies: requestSnapshot.selectedStrategies.map(({ id, outcome, reflection: ideaReflection }) => ({
            ideaId: id,
            outcome,
            reflection: ideaReflection,
          })),
        }),
      });
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        reflection?: AiReflection;
        remainingRequests?: number;
      };
      if (!response.ok) throw new Error(payload.error || "Stillroom couldn't create a reflection right now. Please try again later.");
      if (!payload.reflection) throw new Error("The reflection was incomplete. Please try again later.");
      setReflection(payload.reflection);
      setSubmittedRequest(requestSnapshot);
      setRemainingRequests(payload.remainingRequests ?? null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Stillroom couldn't create a reflection right now. Please try again later.");
    } finally {
      setLoading(false);
      void refreshMonthlyUsage();
    }
  };

  return (
    <section className="sr-ai-panel" aria-labelledby="ai-reflection-title" data-testid="section-ai-reflection">
      <div className="sr-ai-heading">
        <span className="selfreg-step">OPTIONAL · AI REFLECTION</span>
        <h2 id="ai-reflection-title">A reflection shaped around your check-in</h2>
        <p>The model can consider your Step 1 themes, Step 2 ideas, and what you share about them, then offer optional general alternatives.</p>
      </div>
      <div className="sr-ai-data-notice" role="note" data-testid="notice-ai-data">
        <strong>Your AI note is separate from your diary.</strong>
        <p>Your note, selected check-in themes, selected ideas and feedback are sent to OpenAI (GPT-5 Nano). Stillroom saves the request and AI reply in the app database. They are separate from your local diary. Don’t include names or identifying details.</p>
      </div>
      <MonthlySpendMeter usage={monthlyUsage} error={monthlyUsageError} />
      <form className="sr-ai-form" onSubmit={createReflection}>
        <p className="sr-ai-context" data-testid="text-ai-selected-context">
          Step 1 themes included: {selectedContexts.length ? selectedContexts.join(", ") : "none selected"}
        </p>
        {selectedIdeas.length > 0 ? (
          <fieldset className="sr-ai-selected-ideas" data-testid="fieldset-ai-selected-ideas">
            <legend>Step 2 ideas included in this reflection</legend>
            {selectedIdeas.map((idea) => {
              const feedback = ideaFeedback[idea.id] ?? { outcome: "not_tried" as const, reflection: "" };
              const outcomeId = `ai-idea-outcome-${idea.id}`;
              const reflectionId = `ai-idea-reflection-${idea.id}`;
              return (
                <article className="sr-ai-selected-idea" key={idea.id} data-testid={`card-ai-selected-idea-${idea.id}`}>
                  <strong>{idea.title}</strong>
                  <label htmlFor={outcomeId}>How did this idea go?</label>
                  <select
                    id={outcomeId}
                    className="sr-ai-outcome-select"
                    value={feedback.outcome}
                    onChange={(event) => setIdeaFeedback((current) => ({
                      ...current,
                      [idea.id]: { ...feedback, outcome: event.target.value as IdeaOutcome },
                    }))}
                    data-testid={`select-ai-idea-outcome-${idea.id}`}
                  >
                    {Object.entries(ideaOutcomeLabels).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                  <label htmlFor={reflectionId}>What would you like the AI to know? <span>optional</span></label>
                  <textarea
                    id={reflectionId}
                    className="diary-note-input sr-ai-idea-reflection"
                    value={feedback.reflection}
                    maxLength={500}
                    onChange={(event) => setIdeaFeedback((current) => ({
                      ...current,
                      [idea.id]: { ...feedback, reflection: event.target.value },
                    }))}
                    placeholder={`Add a short note about “${idea.title}”…`}
                    rows={2}
                    data-testid={`input-ai-idea-reflection-${idea.id}`}
                  />
                </article>
              );
            })}
          </fieldset>
        ) : (
          <p className="sr-ai-context" data-testid="text-ai-no-selected-ideas">
            No Step 2 ideas are included. You can add them above or continue without them.
          </p>
        )}
        <label className="diary-field-label" htmlFor="ai-narrative">What feels like a lot right now?</label>
        <textarea
          id="ai-narrative"
          className="diary-note-input sr-ai-narrative"
          value={narrative}
          onChange={(event) => setNarrative(event.target.value)}
          maxLength={1600}
          minLength={1}
          required
          placeholder="Share only what you want the AI to consider. You can leave out personal details."
          data-testid="input-ai-narrative"
        />
        <label className="sr-ai-consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            required
            data-testid="checkbox-ai-consent"
          />
          <span>I understand my note, selected themes, chosen ideas, and feedback will be sent to OpenAI, and Stillroom will save the request and AI reply in the app database, separate from my diary.</span>
        </label>
        {error && <div className="sr-ai-error" role="alert" data-testid="status-ai-error">{error}</div>}
        <div className="sr-ai-actions">
          <button className="selfreg-primary-button" type="submit" disabled={loading || !consent} data-testid="button-create-ai-reflection">
            <Sparkles size={15} />{loading ? "Preparing a reflection…" : "Create an optional reflection"}
          </button>
          <button className="diary-text-button" type="button" onClick={onOpenRecords} data-testid="button-open-ai-records">
            <Database size={14} /> View AI records
          </button>
          {remainingRequests !== null && <span className="sr-ai-remaining" aria-live="polite">{remainingRequests} of 5 requests left this hour</span>}
        </div>
      </form>
      {reflection && (
        <section className="sr-ai-result" aria-live="polite" aria-labelledby="ai-result-title" data-testid="section-ai-result">
          <span className="sr-ai-draft-label"><Sparkles size={14} /> AI-GENERATED DRAFT · REVIEW AND CHOOSE FOR YOURSELF</span>
          <h3 id="ai-result-title">A possible reflection</h3>
          {submittedRequest && (
            <div className="sr-ai-submission-review" data-testid="section-ai-submission-review">
              <p>
                <strong>You selected:</strong>{" "}
                {selectedIdeaTitles.length
                  ? formatList(selectedIdeaTitles)
                  : "no Step 2 ideas"}
                {submittedRequest.contexts.length > 0 && (
                  <>. Your Step 1 themes were {formatList(submittedRequest.contexts)}</>
                )}
                .
              </p>
              {submittedRequest.selectedStrategies.length > 0 ? (
                <ul>
                  {submittedRequest.selectedStrategies.map((idea) => (
                    <li key={idea.id}>
                      <strong>{idea.title}</strong> — {ideaOutcomeLabels[idea.outcome]}.{" "}
                      {idea.reflection
                        ? <>You mentioned: “{idea.reflection}”</>
                        : "No extra reflection was added for this idea."}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No Step 2 idea feedback was included.</p>
              )}
              <p><strong>Your note:</strong> {submittedRequest.narrative}</p>
              <p>Let’s consider some optional next steps.</p>
            </div>
          )}
          <p className="sr-ai-summary">{reflection.summary}</p>
          {reflection.ideas.length > 0 ? (
            <div className="sr-ai-ideas">
              {reflection.ideas.map((idea, index) => (
                <article className="sr-ai-idea" key={`${idea.title}-${index}`}>
                  <strong>{idea.title}</strong>
                  <p>{idea.suggestion}</p>
                  <small>{idea.fitNote}</small>
                </article>
              ))}
            </div>
          ) : (
            <p className="sr-ai-context">The AI did not return a specific idea this time. You can skip this or use the general ideas above.</p>
          )}
          <p className="sr-ai-review-note">These are possibilities, not instructions or medical advice. Skip anything that doesn’t feel safe or useful; this is not a diagnosis or treatment.</p>
        </section>
      )}
    </section>
  );
}

function StillroomCheckin({ onOpenDiary, onOpenRecords, onOpenPrivacy }: { onOpenDiary: () => void; onOpenRecords: () => void; onOpenPrivacy: () => void }) {
  const [selectedMoments, setSelectedMoments] = useState<string[]>([]);
  const [selectedIdeaIds, setSelectedIdeaIds] = useState<string[]>([]);
  const [hasExplored, setHasExplored] = useState(false);
  const [chosenIdea, setChosenIdea] = useState<string | null>(null);
  const [ideaDone, setIdeaDone] = useState(false);
  const activeIdea = ideas.find((idea) => idea.id === chosenIdea);

  const toggleMoment = (id: string) => {
    setSelectedMoments((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    setChosenIdea(null);
    setIdeaDone(false);
  };

  const exploreIdeas = () => {
    setHasExplored(true);
    setChosenIdea(null);
    setIdeaDone(false);
  };

  const startAgain = () => {
    setSelectedMoments([]);
    setSelectedIdeaIds([]);
    setHasExplored(false);
    setChosenIdea(null);
    setIdeaDone(false);
  };

  return (
    <main className="selfreg-page" data-testid="page-stillroom-checkin">
      <div className="selfreg-shell">
        <header className="selfreg-header">
          <a className="selfreg-brand" href="#check-in" aria-label="Stillroom home" data-testid="link-stillroom-home">
            <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
            <span>stillroom</span>
          </a>
          <div className="selfreg-header-note"><span className="selfreg-dot" />A quiet moment, just for you</div>
          <nav className="selfreg-header-actions" aria-label="Main navigation">
            <button className="selfreg-nav-button is-current" type="button" aria-current="page" data-testid="nav-checkin">
              <span>Check-in</span>
            </button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenDiary} data-testid="nav-diary">
              <BookOpen size={15} /><span>My diary</span>
            </button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenRecords} data-testid="nav-ai-records">
              <Database size={14} /><span>AI records</span>
            </button>
            <button className="selfreg-help-link" type="button" onClick={onOpenPrivacy} aria-haspopup="dialog" aria-label="Privacy and data information" title="Privacy & data" data-testid="nav-privacy">
              <ShieldCheck size={16} strokeWidth={1.7} />
              <span>Privacy</span>
            </button>
          </nav>
        </header>

        <CareNotice />

        <section className="sr-quick-guide" aria-labelledby="sr-quick-guide-title" data-testid="intro-how-to">
          <div className="sr-quick-guide-heading">
            <span>FIRST TIME HERE?</span>
            <h2 id="sr-quick-guide-title">How to use this prototype</h2>
            <p>Everything is optional. Move at your own pace.</p>
          </div>
          <ol>
            <li>
              <span className="sr-quick-guide-number" aria-hidden="true">01</span>
              <div><strong>Check in</strong><p>Choose any Step 1 themes, or continue without selecting.</p></div>
            </li>
            <li>
              <span className="sr-quick-guide-number" aria-hidden="true">02</span>
              <div><strong>Explore ideas</strong><p>Open Step 2 suggestions; try, include, or skip any idea.</p></div>
            </li>
            <li>
              <span className="sr-quick-guide-number" aria-hidden="true">03</span>
              <div><strong>Reflect if you want</strong><p>Write in My diary (saved in this browser), or request an optional AI draft. AI notes and selected details go to OpenAI; prompts and replies appear in AI records.</p></div>
            </li>
          </ol>
        </section>

        <section className="selfreg-intro" id="check-in" aria-labelledby="page-title">
          <div className="selfreg-overline"><span className="selfreg-overline-line" />A gentle check-in</div>
          <div className="selfreg-intro-row">
            <div>
              <h1 id="page-title">What feels like<br />a lot <em>right now?</em></h1>
              <p className="selfreg-intro-copy">
                There’s no right answer to find. Just notice what, if anything,
                you’d like a little more space from.
              </p>
              <p className="selfreg-intro-note">
                Experiences like these are sometimes called overstimulation.
                They can have many causes, and this check-in can’t identify one.
              </p>
            </div>
            <div className="selfreg-orbit" aria-hidden="true">
              <div className="selfreg-orbit-ring ring-one" />
              <div className="selfreg-orbit-ring ring-two" />
              <div className="selfreg-orbit-center"><span /></div>
              <span className="selfreg-orbit-caption">take<br />your time</span>
            </div>
          </div>
        </section>

        <div className="selfreg-content">
          <section className="selfreg-checkin-panel" aria-labelledby="moments-heading">
            <div className="selfreg-panel-heading">
              <div>
                <span className="selfreg-step">01 <span>·</span> CHECK IN</span>
                <h2 id="moments-heading">Anything you’ve noticed?</h2>
                <p>Choose any that feel familiar. Or leave them all unselected.</p>
              </div>
              <span className="selfreg-optional">All optional</span>
            </div>
            <div className="selfreg-moment-list" role="group" aria-label="Examples of sensory input and related kinds of load">
              {momentGroups.map((group) => (
                <div className="selfreg-moment-group" key={group.id} data-testid={`group-moment-${group.id}`}>
                  <h3 className="selfreg-moment-group-title">{group.label}</h3>
                  {group.moments.map((moment) => {
                    const Icon = moment.icon;
                    const selected = selectedMoments.includes(moment.id);
                    return (
                      <button
                        className={`selfreg-moment${selected ? " is-selected" : ""}`}
                        key={moment.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleMoment(moment.id)}
                        data-testid={`button-moment-${moment.id}`}
                      >
                        <span className="selfreg-moment-icon"><Icon size={19} strokeWidth={1.7} /></span>
                        <span className="selfreg-moment-copy">
                          <strong>{moment.label}</strong>
                          <small>{moment.note}</small>
                        </span>
                        <span className="selfreg-checkbox" aria-hidden="true">{selected && <Check size={14} strokeWidth={2.4} />}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="selfreg-category-caveat" data-testid="text-category-caveat">
              These are optional examples, not a complete or ranked list. Experiences differ by person and context.
            </p>
            <CategorySources />
            <div className="selfreg-checkin-bottom">
              <span className="selfreg-selection-count" aria-live="polite" data-testid="status-selection-count">
                {selectedMoments.length
                  ? `${selectedMoments.length} ${selectedMoments.length === 1 ? "thing" : "things"} noticed`
                  : "You can also simply continue"}
              </span>
              <button className="selfreg-primary-button" type="button" onClick={exploreIdeas} data-testid="button-show-ideas">
                {hasExplored ? "See ideas again" : "Show me a few ideas"}
                <ArrowRight size={16} />
              </button>
            </div>
          </section>

          <section
            className={`selfreg-ideas-panel${hasExplored ? " is-open" : ""}`}
            aria-labelledby="ideas-heading"
            aria-live="polite"
            data-testid="section-coping-ideas"
          >
            {!hasExplored ? (
              <div className="selfreg-ideas-rest">
                <div className="selfreg-rest-symbol" aria-hidden="true">
                  <div className="selfreg-rest-sun" />
                  <div className="selfreg-rest-horizon" />
                  <div className="selfreg-rest-wave wave-a" />
                  <div className="selfreg-rest-wave wave-b" />
                </div>
                <span className="selfreg-step">02 <span>·</span> A NEXT STEP</span>
                <h2 id="ideas-heading">Small is<br />enough.</h2>
                <p>When you’re ready, we’ll offer a few gentle possibilities. You can choose one, change your mind, or skip them all.</p>
                <div className="selfreg-rest-foot"><span /> No scores. No pressure.</div>
              </div>
            ) : (
              <div className="selfreg-ideas-open">
                <div className="selfreg-panel-heading ideas-heading">
                  <div>
                    <span className="selfreg-step">02 <span>·</span> A NEXT STEP</span>
                    <h2 id="ideas-heading">A few things you could try</h2>
                    <p>These are optional, general ideas—not treatment. Open an idea to include it in your AI reflection; adjust, skip, or stop any one if it doesn’t feel right.</p>
                  </div>
                  <button className="selfreg-icon-button" type="button" onClick={startAgain} aria-label="Start a fresh check-in" data-testid="button-start-again">
                    <RotateCcw size={17} />
                  </button>
                </div>
                <div className="selfreg-idea-list" role="group" aria-label="Optional general coping ideas">
                  {ideas.map((idea, index) => {
                    const Icon = idea.icon;
                    const selected = chosenIdea === idea.id;
                    return (
                      <button
                        key={idea.id}
                        type="button"
                        className={`selfreg-idea${selected ? " is-chosen" : ""}`}
                        onClick={() => {
                          setChosenIdea(selected ? null : idea.id);
                          setIdeaDone(false);
                        }}
                        aria-expanded={selected}
                        data-testid={`button-idea-${idea.id}`}
                      >
                        <span className="selfreg-idea-number">0{index + 1}</span>
                        <span className="selfreg-idea-icon"><Icon size={18} strokeWidth={1.7} /></span>
                        <span className="selfreg-idea-copy">
                          <strong>{idea.title}</strong>
                          <small>{idea.summary}</small>
                        </span>
                        <ChevronRight className="selfreg-idea-chevron" size={17} />
                      </button>
                    );
                  })}
                </div>
                {activeIdea && (
                  <div className="selfreg-idea-detail" data-testid={`detail-idea-${activeIdea.id}`}>
                    <div className="selfreg-detail-top">
                      <span>{activeIdea.tag}</span>
                      <button type="button" onClick={() => { setChosenIdea(null); setIdeaDone(false); }} aria-label="Close idea details" data-testid="button-close-idea-details">
                        <X size={16} />
                      </button>
                    </div>
                    <p>{activeIdea.detail}</p>
                    <div className="selfreg-idea-sources" aria-label={`Sources for ${activeIdea.title}`}>
                      <span>Source{activeIdea.sources.length === 1 ? "" : "s"}:</span>
                      {activeIdea.sources.map((source) => (
                        <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">
                          {source.label}
                        </a>
                      ))}
                    </div>
                    {activeIdea.id === "pause" && <GuidedPause />}
                    {activeIdea.id === "ground" && (
                      <div className="selfreg-skip-note"><Minus size={14} />Not for you? Skip it or choose another idea.</div>
                    )}
                    {activeIdea.id !== "pause" && (
                      <button
                        className={`selfreg-try-button${ideaDone ? " is-done" : ""}`}
                        type="button"
                        onClick={() => setIdeaDone((done) => !done)}
                        aria-pressed={ideaDone}
                        data-testid="button-mark-idea-doable"
                      >
                        {ideaDone
                          ? <><CheckCircle2 size={17} /> I’ve chosen this for now</>
                          : <>This feels doable <ArrowRight size={16} /></>}
                      </button>
                    )}
                    <button
                      className={`selfreg-try-button${selectedIdeaIds.includes(activeIdea.id) ? " is-done" : ""}`}
                      type="button"
                      aria-pressed={selectedIdeaIds.includes(activeIdea.id)}
                      onClick={() => setSelectedIdeaIds((current) => current.includes(activeIdea.id)
                        ? current.filter((id) => id !== activeIdea.id)
                        : [...current, activeIdea.id])}
                      data-testid={`button-toggle-ai-idea-${activeIdea.id}`}
                    >
                      {selectedIdeaIds.includes(activeIdea.id)
                        ? "Remove from AI reflection"
                        : "Include in AI reflection"}
                    </button>
                  </div>
                )}
                {!activeIdea && (
                  <p className="selfreg-ideas-footnote" data-testid="text-ideas-footnote">
                    You can change your selections any time. Nothing is being measured.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
        <AiReflectionPanel
          selectedContexts={selectedMoments.map((id) => moments.find((moment) => moment.id === id)?.label ?? id)}
          selectedIdeas={ideas
            .filter((idea) => selectedIdeaIds.includes(idea.id))
            .map(({ id, title }) => ({ id, title }))}
          onOpenRecords={onOpenRecords}
        />

        <footer className="selfreg-footer" id="care-note" data-testid="text-care-note">
          <div className="selfreg-footer-mark" aria-hidden="true"><span /></div>
          <div className="selfreg-footer-copy">
            <strong>A note on care</strong>
            <p>
              Stillroom is for general learning and reflection. It does not diagnose or treat and is not a substitute for professional mental-health care.
              This check-in does not identify why something feels difficult, and its general ideas are optional—not treatment or personalized care.
              If you may be in immediate danger, contact local emergency services or a crisis support service where you are.
            </p>
          </div>
          <span className="selfreg-footer-signoff">Go gently.</span>
        </footer>
      </div>
    </main>
  );
}

function localDateString() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function displayDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function DiaryView({ onOpenCheckin, onOpenRecords, onOpenPrivacy }: { onOpenCheckin: () => void; onOpenRecords: () => void; onOpenPrivacy: () => void }) {
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(localDateString);
  const [note, setNote] = useState("");
  const [experiences, setExperiences] = useState<DiaryEntryDraft["experiences"]>([]);
  const [otherExperience, setOtherExperience] = useState("");
  const [strategies, setStrategies] = useState<DiaryStrategy[]>([]);
  const [validationError, setValidationError] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState("");
  const [restoreError, setRestoreError] = useState("");
  const [restoreMessage, setRestoreMessage] = useState("");
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [pendingRestore, setPendingRestore] = useState<{ fileName: string; entries: DiaryEntry[] } | null>(null);

  const readEntries = () => {
    setLoading(true);
    setReadError("");
    try {
      setEntries(loadDiaryEntries());
    } catch (error) {
      setReadError(error instanceof Error ? error.message : "Your saved diary could not be read. Your data has not been changed.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    readEntries();
  }, []);

  const clearForm = () => {
    setEditingId(null);
    setDate(localDateString());
    setNote("");
    setExperiences([]);
    setOtherExperience("");
    setStrategies([]);
    setValidationError("");
  };

  const beginEdit = (entry: DiaryEntry) => {
    setEditingId(entry.id);
    setDate(entry.date);
    setNote(entry.note);
    setExperiences([...entry.experiences]);
    setOtherExperience(entry.otherExperience);
    setStrategies(entry.strategies.map((strategy) => ({ ...strategy })));
    setValidationError("");
    document.getElementById("diary-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const toggleExperience = (id: DiaryEntryDraft["experiences"][number]) => {
    setExperiences((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const addStrategy = () => {
    try {
      setStrategies((current) => [...current, { id: createDiaryId(), text: "", outcome: "not-tested" }]);
      setSaveError("");
    } catch {
      setSaveError("A new strategy could not be prepared in this browser. Your existing diary is unchanged.");
    }
  };

  const updateStrategy = (id: string, updates: Partial<DiaryStrategy>) => {
    setStrategies((current) => current.map((strategy) => strategy.id === id ? { ...strategy, ...updates } : strategy));
  };

  const saveEntry = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError("");
    setSaveError("");
    const savedStrategies = strategies
      .map((strategy) => ({ ...strategy, text: strategy.text.trim() }))
      .filter((strategy) => strategy.text.length > 0);
    const cleanNote = note.trim();
    const cleanOther = otherExperience.trim();
    if (!cleanNote && experiences.length === 0 && !cleanOther && savedStrategies.length === 0) {
      setValidationError("Add a note, choose an experience, or write a strategy before saving.");
      return;
    }
    try {
      const timestamp = new Date().toISOString();
      let nextEntries: DiaryEntry[];
      if (editingId) {
        const existing = entries.find((entry) => entry.id === editingId);
        if (!existing) {
          setSaveError("This entry is no longer available in the loaded diary. Reload the diary before saving.");
          return;
        }
        nextEntries = entries.map((entry) => entry.id === editingId ? {
          ...entry,
          date,
          note: cleanNote,
          experiences,
          otherExperience: cleanOther,
          strategies: savedStrategies,
          updatedAt: timestamp,
        } : entry);
      } else {
        const draft: DiaryEntryDraft = {
          date,
          note: cleanNote,
          experiences,
          otherExperience: cleanOther,
          strategies: savedStrategies,
        };
        nextEntries = [{
          ...draft,
          id: createDiaryId(),
          createdAt: timestamp,
          updatedAt: timestamp,
        }, ...entries];
      }
      nextEntries.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
      saveDiaryEntries(nextEntries);
      setEntries(nextEntries);
      clearForm();
    } catch (error) {
      setSaveError(error instanceof Error && error.message
        ? `Your entry was not saved. ${error.message}`
        : "Your entry was not saved. Browser storage may be unavailable or full; your current changes are still here.");
    }
  };

  const confirmDelete = (entryId: string) => {
    setSaveError("");
    try {
      const nextEntries = entries.filter((entry) => entry.id !== entryId);
      saveDiaryEntries(nextEntries);
      setEntries(nextEntries);
      setDeleteId(null);
      if (editingId === entryId) clearForm();
    } catch (error) {
      setSaveError(error instanceof Error && error.message
        ? `The entry was not deleted. ${error.message}`
        : "The entry was not deleted. Browser storage may be unavailable; your diary is unchanged.");
    }
  };

  const downloadBackup = () => {
    setExportMessage("");
    try {
      const backup = new Blob([formatDiaryBackup(entries)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(backup);
      const link = document.createElement("a");
      link.href = url;
      link.download = `stillroom-diary-backup-${localDateString()}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportMessage("Your diary backup download has started.");
    } catch {
      setExportMessage("The backup could not be downloaded. Your diary has not been changed.");
    }
  };

  const selectBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setRestoreError("");
    setRestoreMessage("");
    setPendingRestore(null);
    try {
      const restoredEntries = parseDiaryBackup(await file.text());
      setPendingRestore({ fileName: file.name, entries: restoredEntries });
      setRestoreMode("merge");
    } catch (error) {
      setRestoreError(error instanceof Error
        ? error.message
        : "This file could not be read as a Stillroom backup. Your diary has not been changed.");
    }
  };

  const confirmRestore = () => {
    if (!pendingRestore) return;
    if (readError && restoreMode === "merge") {
      setRestoreError("Your current diary could not be read, so it cannot be merged. Choose replace to restore this backup.");
      return;
    }
    const nextEntries = restoreMode === "replace"
      ? [...pendingRestore.entries]
      : [
        ...entries,
        ...pendingRestore.entries.filter((backupEntry) => !entries.some((entry) => entry.id === backupEntry.id)),
      ];
    nextEntries.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));

    setRestoreError("");
    try {
      saveDiaryEntries(nextEntries);
      setEntries(nextEntries);
      setReadError("");
      setSaveError("");
      clearForm();
      setDeleteId(null);
      setRestoreMessage(restoreMode === "replace"
        ? `Restored ${pendingRestore.entries.length} ${pendingRestore.entries.length === 1 ? "entry" : "entries"} from ${pendingRestore.fileName}.`
        : `Added ${nextEntries.length - entries.length} new ${nextEntries.length - entries.length === 1 ? "entry" : "entries"} from ${pendingRestore.fileName}. Existing entries with matching IDs were kept.`);
      setPendingRestore(null);
    } catch (error) {
      setRestoreError(error instanceof Error && error.message
        ? `The backup could not be restored. Your existing diary has not been changed. ${error.message}`
        : "The backup could not be restored. Your existing diary has not been changed.");
    }
  };

  const describeExperience = (id: string) => diaryExperiences.find((item) => item.id === id)?.label ?? id;
  const matchingBackupCount = pendingRestore
    ? pendingRestore.entries.filter((backupEntry) => entries.some((entry) => entry.id === backupEntry.id)).length
    : 0;

  return (
    <main className="selfreg-page" data-testid="page-stillroom-diary">
      <div className="selfreg-shell">
        <header className="selfreg-header">
          <a className="selfreg-brand" href="#diary-top" aria-label="Stillroom diary" data-testid="link-stillroom-home">
            <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
            <span>stillroom</span>
          </a>
          <div className="selfreg-header-note"><span className="selfreg-dot" />A quiet moment, just for you</div>
          <nav className="selfreg-header-actions" aria-label="Main navigation">
            <button className="selfreg-nav-button" type="button" onClick={onOpenCheckin} data-testid="nav-checkin">
              <span>Check-in</span>
            </button>
            <button className="selfreg-nav-button is-current" type="button" aria-current="page" data-testid="nav-diary">
              <BookOpen size={15} /><span>My diary</span>
            </button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenRecords} data-testid="nav-ai-records">
              <Database size={14} /><span>AI records</span>
            </button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenPrivacy} aria-haspopup="dialog" aria-label="Privacy and data information" title="Privacy & data" data-testid="nav-privacy">
              <ShieldCheck size={14} /><span>Privacy</span>
            </button>
          </nav>
        </header>
        <CareNotice />

        <section className="selfreg-intro diary-intro" id="diary-top" aria-labelledby="diary-title">
          <div className="selfreg-overline"><span className="selfreg-overline-line" />A private space to reflect</div>
          <div className="diary-intro-row">
            <div>
              <h1 id="diary-title">Make room<br />for <em>what happened.</em></h1>
              <p className="selfreg-intro-copy">Keep a small record of what felt like a lot, what you tried, and what you might want to remember.</p>
            </div>
            <div className="diary-date-stamp" aria-hidden="true">
              <span>YOUR PAGES</span>
              <BookOpen size={26} strokeWidth={1.35} />
              <i />
            </div>
          </div>
        </section>

        <section className="diary-privacy" aria-label="Diary storage and privacy information" data-testid="notice-diary-privacy">
          <ShieldCheck size={19} aria-hidden="true" />
          <p><strong>Saved only in this browser.</strong> Your diary is not synced and may be visible to anyone with access to this browser profile. It may be lost if browser data is cleared. It is not encrypted.</p>
        </section>

        {(readError || saveError) && (
          <div className="diary-error" role="alert" data-testid="status-diary-error">
            <AlertTriangle size={17} />
            <p>{readError || saveError}</p>
            {readError && <button type="button" onClick={readEntries} data-testid="button-retry-diary-load">Try loading again</button>}
          </div>
        )}

        <div className="diary-layout">
          <section className="diary-editor-card" id="diary-editor" aria-labelledby="diary-editor-title">
            <div className="diary-section-heading">
              <div>
                <span className="selfreg-step">{editingId ? "EDIT ENTRY" : "A NEW PAGE"}</span>
                <h2 id="diary-editor-title">{editingId ? "Change this entry" : "What would you like to remember?"}</h2>
                <p>Share only what feels useful. Add a note, an experience, or a strategy—or any combination.</p>
              </div>
              {editingId && <button type="button" className="diary-text-button" onClick={clearForm} data-testid="button-cancel-edit">Cancel edit</button>}
            </div>
            <form onSubmit={saveEntry} data-testid="form-diary-entry">
              <label className="diary-field-label" htmlFor="diary-date">Date</label>
              <div className="diary-date-field">
                <CalendarDays size={16} aria-hidden="true" />
                <input id="diary-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required data-testid="input-diary-date" />
              </div>

              <label className="diary-field-label" htmlFor="diary-note">A note <span>optional</span></label>
              <textarea id="diary-note" className="diary-note-input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="A few words, or a longer reflection…" rows={4} data-testid="input-diary-note" />

              <fieldset className="diary-experiences">
                <legend className="diary-field-label">What did you notice? <span>optional</span></legend>
                <div className="diary-experience-list">
                  {diaryExperiences.map((experience) => {
                    const selected = experiences.includes(experience.id);
                    return (
                      <button
                        key={experience.id}
                        type="button"
                        className={`diary-experience-chip${selected ? " is-selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() => toggleExperience(experience.id)}
                        data-testid={`button-diary-experience-${experience.id}`}
                      >
                        {selected && <Check size={13} aria-hidden="true" />}
                        {experience.label}
                      </button>
                    );
                  })}
                </div>
                <label className="diary-field-label diary-detail-label" htmlFor="diary-other-experience">A little more detail <span>optional</span></label>
                <input id="diary-other-experience" className="diary-text-input" value={otherExperience} onChange={(event) => setOtherExperience(event.target.value)} placeholder="Anything else you’d like to add" data-testid="input-diary-experience-detail" />
              </fieldset>
              <CategorySources />

              <div className="diary-strategies-heading">
                <div>
                  <span className="diary-field-label">Things you tried <span>optional</span></span>
                  <p>Note what you tried, then update its outcome whenever you like.</p>
                </div>
                <button type="button" className="diary-add-strategy" onClick={addStrategy} data-testid="button-add-strategy"><Plus size={15} /> Add one</button>
              </div>
              {strategies.length > 0 && (
                <div className="diary-strategy-list">
                  {strategies.map((strategy, index) => (
                    <div className="diary-strategy-row" key={strategy.id} data-testid={`row-diary-strategy-${strategy.id}`}>
                      <label className="sr-only" htmlFor={`strategy-text-${strategy.id}`}>Strategy {index + 1}</label>
                      <input id={`strategy-text-${strategy.id}`} className="diary-text-input" value={strategy.text} onChange={(event) => updateStrategy(strategy.id, { text: event.target.value })} placeholder="What did you try?" data-testid={`input-strategy-text-${strategy.id}`} />
                      <label className="sr-only" htmlFor={`strategy-outcome-${strategy.id}`}>Outcome for strategy {index + 1}</label>
                      <select id={`strategy-outcome-${strategy.id}`} value={strategy.outcome} onChange={(event) => updateStrategy(strategy.id, { outcome: event.target.value as StrategyOutcome })} data-testid={`select-strategy-outcome-${strategy.id}`}>
                        {strategyOutcomes.map((outcome) => <option key={outcome.id} value={outcome.id}>{outcome.label}</option>)}
                      </select>
                      <button type="button" className="diary-remove-strategy" aria-label={`Remove strategy ${index + 1}`} onClick={() => setStrategies((current) => current.filter((item) => item.id !== strategy.id))} data-testid={`button-remove-strategy-${strategy.id}`}><X size={16} /></button>
                    </div>
                  ))}
                </div>
              )}
              {validationError && <p className="diary-validation" role="alert" data-testid="status-diary-validation">{validationError}</p>}
              <div className="diary-form-footer">
                <span><Clock3 size={14} /> You can edit this later</span>
                <button type="submit" className="selfreg-primary-button diary-save-button" disabled={Boolean(readError || loading)} data-testid="button-save-diary-entry">
                  <Save size={15} /> {editingId ? "Save changes" : "Save entry"}
                </button>
              </div>
            </form>
          </section>

          <section className="diary-entries-section" aria-labelledby="entries-heading">
            <div className="diary-entries-heading">
              <div>
                <span className="selfreg-step">YOUR JOURNAL</span>
                <h2 id="entries-heading">Past pages</h2>
              </div>
              {!loading && !readError && <span className="diary-entry-count" data-testid="text-diary-entry-count">{entries.length} {entries.length === 1 ? "entry" : "entries"}</span>}
            </div>
            {!loading && !readError && (
              <div className="diary-export-tools">
                <button
                  className="diary-export-button"
                  type="button"
                  onClick={downloadBackup}
                  disabled={entries.length === 0}
                  data-testid="button-export-diary"
                >
                  <Download size={14} aria-hidden="true" />
                  Download diary backup
                </button>
                <p>This backup is created in your browser. The downloaded file may be visible to anyone with access to this device.</p>
                <span className="sr-only" role="status" aria-live="polite" data-testid="status-diary-export">{exportMessage}</span>
              </div>
            )}
            {!loading && (
              <div className="diary-restore-tools" data-testid="panel-diary-restore">
                <div className="diary-restore-heading">
                  <div>
                    <strong>Restore from a backup</strong>
                    <p>Choose a Stillroom backup from this device. The file is read and restored only in this browser.</p>
                  </div>
                  <Upload size={16} aria-hidden="true" />
                </div>
                <label className="diary-restore-file-label" htmlFor="diary-backup-file">
                  Choose backup file
                  <input
                    id="diary-backup-file"
                    type="file"
                    accept=".json,.txt,application/json,text/plain"
                    onChange={selectBackup}
                    data-testid="input-diary-backup"
                  />
                </label>
                {readError && <p className="diary-restore-warning">Your current diary could not be read. You can replace it with a valid backup, but merging is unavailable.</p>}
                {restoreError && <p className="diary-restore-error" role="alert" data-testid="status-diary-restore-error">{restoreError}</p>}
                {pendingRestore && (
                  <div className="diary-restore-review" data-testid="panel-diary-restore-review">
                    <p><strong>{pendingRestore.fileName}</strong> contains {pendingRestore.entries.length} {pendingRestore.entries.length === 1 ? "entry" : "entries"}.</p>
                    <p>
                      {readError
                        ? "The current diary could not be read."
                        : restoreMode === "replace"
                          ? `This will replace all ${entries.length} current ${entries.length === 1 ? "entry" : "entries"}.`
                          : `Your current diary has ${entries.length} ${entries.length === 1 ? "entry" : "entries"}. ${matchingBackupCount} matching ${matchingBackupCount === 1 ? "backup entry will be kept as-is" : "backup entries will be kept as-is"} if you merge.`}
                    </p>
                    <fieldset>
                      <legend>How should these entries be restored?</legend>
                      <label>
                        <input
                          type="radio"
                          name="diary-restore-mode"
                          value="merge"
                          checked={restoreMode === "merge"}
                          disabled={Boolean(readError)}
                          onChange={() => setRestoreMode("merge")}
                          data-testid="radio-diary-restore-merge"
                        />
                        Merge: keep existing entries; add backup entries that are not already present.
                      </label>
                      <label>
                        <input
                          type="radio"
                          name="diary-restore-mode"
                          value="replace"
                          checked={restoreMode === "replace"}
                          onChange={() => setRestoreMode("replace")}
                          data-testid="radio-diary-restore-replace"
                        />
                        Replace: remove the current diary and use only these backup entries.
                      </label>
                    </fieldset>
                    <button
                      type="button"
                      className="diary-restore-confirm"
                      onClick={confirmRestore}
                      data-testid="button-confirm-diary-restore"
                    >
                      {restoreMode === "replace" ? "Replace diary" : "Merge entries"}
                    </button>
                  </div>
                )}
                <span className="sr-only" role="status" aria-live="polite" data-testid="status-diary-restore">{restoreMessage}</span>
              </div>
            )}
            {loading ? (
              <div className="diary-loading" aria-label="Loading diary entries" data-testid="status-diary-loading">
                <span /><span /><span />
              </div>
            ) : readError ? (
              <div className="diary-load-blocked" data-testid="status-diary-load-blocked">
                <FileText size={24} />
                <strong>Pages are kept safe</strong>
                <p>Because the saved diary could not be read, existing data has not been overwritten. Resolve the issue or try again before making changes.</p>
              </div>
            ) : entries.length === 0 ? (
              <div className="diary-empty-state" data-testid="state-diary-empty">
                <div className="diary-empty-illustration" aria-hidden="true"><span /><span /><span /></div>
                <span className="selfreg-step">NO PAGES YET</span>
                <h3>A little space<br />to begin.</h3>
                <p>Your diary is yours to shape. Start with a note, something you noticed, or a strategy you want to remember.</p>
                <span className="diary-empty-rule" />
              </div>
            ) : (
              <div className="diary-entry-list" data-testid="list-diary-entries">
                {entries.map((entry) => (
                  <article className="diary-entry-card" key={entry.id} data-testid={`card-diary-entry-${entry.id}`}>
                    <div className="diary-entry-topline">
                      <time dateTime={entry.date}>{displayDate(entry.date)}</time>
                      <div className="diary-entry-actions">
                        <button type="button" aria-label={`Edit entry from ${displayDate(entry.date)}`} onClick={() => beginEdit(entry)} data-testid={`button-edit-entry-${entry.id}`}>Edit</button>
                        <button type="button" className="diary-delete-toggle" aria-label={`Delete entry from ${displayDate(entry.date)}`} onClick={() => setDeleteId(deleteId === entry.id ? null : entry.id)} data-testid={`button-delete-entry-${entry.id}`}><Trash2 size={14} /></button>
                      </div>
                    </div>
                    {deleteId === entry.id && (
                      <div className="diary-delete-confirm" role="group" aria-label="Confirm entry deletion" data-testid={`confirm-delete-entry-${entry.id}`}>
                        <span>Delete this page? This cannot be undone.</span>
                        <button type="button" onClick={() => confirmDelete(entry.id)} data-testid={`button-confirm-delete-${entry.id}`}>Delete</button>
                        <button type="button" onClick={() => setDeleteId(null)} data-testid={`button-cancel-delete-${entry.id}`}>Keep it</button>
                      </div>
                    )}
                    {entry.note && <p className="diary-entry-note" data-testid={`text-entry-note-${entry.id}`}>{entry.note}</p>}
                    {(entry.experiences.length > 0 || entry.otherExperience) && (
                      <div className="diary-entry-experiences" data-testid={`list-entry-experiences-${entry.id}`}>
                        {entry.experiences.map((id) => <span key={id}>{describeExperience(id)}</span>)}
                        {entry.otherExperience && <p>{entry.otherExperience}</p>}
                      </div>
                    )}
                    {entry.strategies.length > 0 && (
                      <div className="diary-entry-strategies" data-testid={`list-entry-strategies-${entry.id}`}>
                        {entry.strategies.map((strategy) => {
                          const label = strategyOutcomes.find((outcome) => outcome.id === strategy.outcome)?.label;
                          return <div key={strategy.id}><span>{strategy.text}</span><small>{label}</small></div>;
                        })}
                      </div>
                    )}
                    <span className="diary-updated">Updated {new Date(entry.updatedAt).toLocaleDateString()}</span>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <footer className="selfreg-footer" data-testid="text-care-note">
          <div className="selfreg-footer-mark" aria-hidden="true"><span /></div>
          <div className="selfreg-footer-copy">
            <strong>A note on care</strong>
            <p>Stillroom is for general learning and reflection. It does not diagnose or treat and is not a substitute for professional mental-health care. This diary is for personal reflection, not treatment or personalized care. If you may be in immediate danger, contact local emergency services or a crisis support service where you are.</p>
          </div>
          <span className="selfreg-footer-signoff">Go gently.</span>
        </footer>
      </div>
    </main>
  );
}

function RecordsView({ onOpenCheckin, onOpenDiary, onOpenPrivacy }: { onOpenCheckin: () => void; onOpenDiary: () => void; onOpenPrivacy: () => void }) {
  const [records, setRecords] = useState<AiRecord[]>([]);
  const [remainingRequests, setRemainingRequests] = useState(5);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { usage: monthlyUsage, error: monthlyUsageError } = useMonthlyUsage();

  useEffect(() => {
    let active = true;
    fetch("/api/stillroom/records", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("AI records could not be loaded. Please try again.");
        return response.json() as Promise<{ records: AiRecord[]; remainingRequests: number }>;
      })
      .then((data) => {
        if (!active) return;
        setRecords(data.records);
        setRemainingRequests(data.remainingRequests);
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "AI records could not be loaded. Please try again.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const readableInput = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as {
        narrative?: string;
        contexts?: string[];
        selectedStrategies?: Array<{ ideaId?: string; outcome?: string; reflection?: string }>;
      };
      const selectedStrategyLines = (parsed.selectedStrategies ?? []).map((strategy) => {
        const title = ideas.find((idea) => idea.id === strategy.ideaId)?.title ?? strategy.ideaId ?? "Selected idea";
        const outcome = strategy.outcome && strategy.outcome in ideaOutcomeLabels
          ? ideaOutcomeLabels[strategy.outcome as IdeaOutcome]
          : strategy.outcome;
        return `${title}${outcome ? ` — ${outcome}` : ""}${strategy.reflection ? `: ${strategy.reflection}` : ""}`;
      });
      return [
        parsed.narrative,
        parsed.contexts?.length ? `Check-in themes: ${parsed.contexts.join(", ")}` : "",
        selectedStrategyLines.length ? `Step 2 ideas:\n${selectedStrategyLines.join("\n")}` : "",
      ].filter(Boolean).join("\n\n");
    } catch {
      return raw;
    }
  };

  return (
    <main className="selfreg-page" data-testid="page-ai-records">
      <div className="selfreg-shell">
        <header className="selfreg-header">
          <a className="selfreg-brand" href="#records-top" aria-label="Stillroom AI records">
            <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
            <span>stillroom</span>
          </a>
          <div className="selfreg-header-note"><span className="selfreg-dot" />AI records · {remainingRequests} of 5 left this hour</div>
          <nav className="selfreg-header-actions" aria-label="Main navigation">
            <button className="selfreg-nav-button" type="button" onClick={onOpenCheckin} data-testid="nav-checkin"><span>Check-in</span></button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenDiary} data-testid="nav-diary"><BookOpen size={15} /><span>My diary</span></button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenPrivacy} aria-haspopup="dialog" aria-label="Privacy and data information" title="Privacy & data" data-testid="nav-privacy">
              <ShieldCheck size={14} /><span>Privacy</span>
            </button>
          </nav>
        </header>
        <CareNotice />
        <section className="selfreg-intro diary-intro" id="records-top">
          <div className="selfreg-overline"><span className="selfreg-overline-line" />Your AI activity</div>
          <h1 id="records-title">A record of<br /><em>what was shared.</em></h1>
          <p className="selfreg-intro-copy">This page shows AI requests made in this browser session, along with clearly labeled fictional examples.</p>
        </section>
        <MonthlySpendMeter usage={monthlyUsage} error={monthlyUsageError} />
        <section className="sr-records-privacy" role="note" data-testid="notice-records-privacy">
          <ShieldCheck size={18} />
          <p><strong>Session-scoped records.</strong> The database stores each AI prompt, reply, and timestamp. This page shows only this browser session’s real records plus fictional examples. Clearing this browser’s cookies may make earlier session records inaccessible here; it does not erase them from the database. These records are separate from your local diary.</p>
        </section>
        {error && <div className="diary-error" role="alert" data-testid="status-records-error"><AlertTriangle size={17} /><p>{error}</p></div>}
        {loading ? (
          <div className="diary-loading" aria-label="Loading AI records"><span /><span /><span /></div>
        ) : records.length === 0 ? (
          <div className="sr-records-empty">No records are available yet. When you use the optional AI reflection, your session’s prompt and reply will appear here.</div>
        ) : (
          <section className="sr-records-list" aria-labelledby="records-title" data-testid="list-ai-records">
            {records.map((record) => {
              const output = record.output;
              const reflection = "summary" in output ? output : null;
              const failure = "message" in output ? output.message : null;
              return (
                <article className="sr-record-card" key={record.id} data-testid={`card-ai-record-${record.id}`}>
                  <div className="sr-record-topline">
                    <span className={record.isSample ? "sr-record-sample" : "sr-record-session"}>
                      {record.isSample ? "FICTIONAL SAMPLE" : `YOUR SESSION · ${record.status.toUpperCase()}`}
                    </span>
                    <time dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString()}</time>
                  </div>
                  <div className="sr-record-section"><strong>Input</strong><p>{readableInput(record.input)}</p></div>
                  <div className="sr-record-section">
                    <strong>AI output</strong>
                    {reflection ? (
                      <>
                        <p>{reflection.summary}</p>
                        {reflection.ideas.map((idea, index) => (
                          <div className="sr-record-idea" key={`${idea.title}-${index}`}>
                            <b>{idea.title}</b><p>{idea.suggestion}</p><small>{idea.fitNote}</small>
                          </div>
                        ))}
                      </>
                    ) : <p>{failure || "This request is still processing."}</p>}
                  </div>
                </article>
              );
            })}
          </section>
        )}
        <footer className="selfreg-footer">
          <div className="selfreg-footer-mark" aria-hidden="true"><span /></div>
          <div className="selfreg-footer-copy"><strong>A note on care</strong><p>AI reflections are general, optional drafts. Stillroom does not diagnose or treat and is not a substitute for professional mental-health care.</p></div>
          <span className="selfreg-footer-signoff">Go gently.</span>
        </footer>
      </div>
    </main>
  );
}

function App() {
  const [view, setView] = useState<"checkin" | "diary" | "records">("checkin");
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const openCheckin = () => setView("checkin");
  const openDiary = () => setView("diary");
  const openRecords = () => setView("records");
  const openPrivacy = () => setPrivacyOpen(true);
  return (
    <>
      {view === "records"
        ? <RecordsView onOpenCheckin={openCheckin} onOpenDiary={openDiary} onOpenPrivacy={openPrivacy} />
        : view === "checkin"
          ? <StillroomCheckin onOpenDiary={openDiary} onOpenRecords={openRecords} onOpenPrivacy={openPrivacy} />
          : <DiaryView onOpenCheckin={openCheckin} onOpenRecords={openRecords} onOpenPrivacy={openPrivacy} />}
      {privacyOpen && <PrivacyDataDialog onClose={() => setPrivacyOpen(false)} />}
    </>
  );
}

export default App;
