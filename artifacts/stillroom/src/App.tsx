import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { ClerkProvider, SignIn, SignUp, useAuth, useClerk, useUser } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { Route, Switch, Router as WouterRouter, Redirect, useLocation } from "wouter";
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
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
  Square,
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
import {
  createAccountDiaryEntry,
  deleteAccountDiaryEntry,
  listAccountDiaryEntries,
  syncAccountDiaryEntries,
  updateAccountDiaryEntry,
} from "./lib/diary-api";
import { formatTurnCountdown, remainingTurnSeconds } from "./lib/ai-quota";
import { rankStepThreeIdeas } from "./lib/rankStepThreeIdeas";
import { formatCheckinSummary, formatSavedIdeas } from "./lib/checkin-diary";
import { parseDiaryCheckinSummary } from "./lib/diary-checkin-view";
import { copingIdeas, copingSafety, toReflectionIdea, type CopingIdea, type CopingIdeaId } from "@workspace/stillroom-content";
import type {
  StillroomReflection,
  StillroomRequestLimitsResponse,
} from "@workspace/api-client-react";
import { CopingMethodDetails } from "./components/CopingMethodDetails";
import { DiarySavedDialog } from "./components/DiarySavedDialog";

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

type Idea = CopingIdea & { icon: LucideIcon };
type AiReflection = StillroomReflection;

type AiRecord = {
  id: number;
  input: string;
  output: AiReflection | { message: string };
  status: "processing" | "succeeded" | "failed";
  isSample: boolean;
  createdAt: string;
};

type DisplayPreferences = {
  largerText: boolean;
  fewerVisuals: boolean;
};

type RequestLimitCounts = Pick<
  StillroomRequestLimitsResponse,
  "stepThreeRemainingRequests" | "reflectionRemainingRequests" | "hourlyLimitPerTool"
>;

type IdeaOutcome = "not_tried" | "helped" | "did_not_help" | "unsure";
type SelectedReflectionIdea = { id: string; title: string };
type ReflectionSnapshotIdea = SelectedReflectionIdea & { outcome: IdeaOutcome; reflection: string };

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY for Stillroom account sign-in.");
}

const ideaOutcomeLabels: Record<IdeaOutcome, string> = {
  not_tried: "Not tried yet",
  helped: "It helped",
  did_not_help: "It did not help",
  unsure: "Not sure",
};

const DISPLAY_PREFERENCES_KEY = "stillroom-display-preferences";
const DIARY_SYNC_DECISIONS_KEY = "stillroom.diary.sync-decisions.v1";
const defaultDisplayPreferences: DisplayPreferences = { largerText: false, fewerVisuals: false };

function readDisplayPreferences(): DisplayPreferences {
  try {
    const saved = localStorage.getItem(DISPLAY_PREFERENCES_KEY);
    if (!saved) return defaultDisplayPreferences;
    const parsed = JSON.parse(saved) as Partial<DisplayPreferences>;
    return {
      largerText: parsed.largerText === true,
      fewerVisuals: parsed.fewerVisuals === true,
    };
  } catch {
    return defaultDisplayPreferences;
  }
}

function displayPageClass(preferences: DisplayPreferences) {
  return [
    "selfreg-page",
    preferences.largerText && "is-large-text",
    preferences.fewerVisuals && "is-simple-visuals",
  ].filter(Boolean).join(" ");
}

function AccountControl() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();

  if (!isLoaded) return <span className="sr-account-control" aria-label="Loading account">Account…</span>;

  if (isSignedIn) {
    return (
      <div className="sr-account-control" data-testid="account-signed-in">
        <span className="sr-account-label">Signed in</span>
        <button
          className="selfreg-nav-button"
          type="button"
          onClick={() => { void signOut({ redirectUrl: basePath || "/" }); }}
          data-testid="button-sign-out"
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <a className="selfreg-nav-button" href={`${basePath}/sign-in`} data-testid="link-sign-in">
      Sign in
    </a>
  );
}

const momentGroups: MomentGroup[] = [
  {
    id: "sensory-inputs",
    label: "Things you sense",
    moments: [
      { id: "noise", label: "Sounds", note: "Voices, music, traffic, or alerts", icon: Volume2 },
      { id: "bright", label: "Lights and screens", note: "Bright lights, screens, or things moving", icon: Sun },
      { id: "touch", label: "Touch", note: "Clothes, surfaces, contact, or personal space", icon: Hand },
      { id: "smell-taste", label: "Smells and tastes", note: "Strong or unfamiliar scents, flavors, or food smells", icon: Coffee },
      { id: "movement-balance", label: "Movement and balance", note: "Moving, balancing, or changes in orientation", icon: Move3d },
      { id: "body-position", label: "Body position or effort", note: "Posture, pressure, or how hard movement feels", icon: Wind },
      { id: "internal-cues", label: "Body signals", note: "Hunger, temperature, or heartbeat", icon: HeartPulse },
    ],
  },
  {
    id: "related-load",
    label: "Other things",
    moments: [
      { id: "social", label: "People and conversations", note: "Talking, being around people, or what others expect", icon: MessageCircle },
      { id: "switching", label: "Tasks and changes", note: "Many tasks, changing plans, or not enough time", icon: ArrowDownRight },
      { id: "overlap", label: "Several things at once", note: "Sounds, people, or tasks happening at the same time", icon: CircleHelp },
    ],
  },
];
const moments = momentGroups.flatMap((group) => group.moments);
const diaryExperienceForMoment: Record<string, DiaryEntryDraft["experiences"][number]> = {
  noise: "sound",
  bright: "light",
  touch: "touch",
  "smell-taste": "smell-taste",
  "movement-balance": "movement-balance",
  "body-position": "body-position",
  "internal-cues": "internal-cues",
  social: "social",
  switching: "changes",
  overlap: "overlap",
};

const ideaIcons: Record<CopingIdeaId, LucideIcon> = {
  input: Headphones, sound: Volume2, conversation: MessageCircle,
  light: Sun, touch: Hand, smell: Coffee, ground: Leaf,
  breath: Wind, one_task: Check, pause: Pause, support: MessageCircle, journal: BookOpen,
};
const ideas: Idea[] = copingIdeas.map((idea) => ({ ...idea, icon: ideaIcons[idea.id] }));
const toTextFragmentUrl = (url: string, text: string) => `${url}#:~:text=${encodeURIComponent(text)}`;

function CareNotice() {
  return (
    <aside className="selfreg-care-alert" role="note" aria-label="Important care and urgent-help information" data-testid="notice-care-precaution">
      <span className="selfreg-care-alert-icon" aria-hidden="true">
        <AlertTriangle size={17} strokeWidth={2} />
      </span>
      <div>
        <strong>This app cannot tell you if you have a health condition or provide treatment. It cannot replace care from a mental-health professional.</strong>
        <p>If you may be in danger now, contact emergency services or a crisis service in your area.</p>
      </div>
    </aside>
  );
}

function DisplayPreferencesControl({
  preferences,
  onChange,
}: {
  preferences: DisplayPreferences;
  onChange: (preference: keyof DisplayPreferences, enabled: boolean) => void;
}) {
  return (
    <fieldset className="sr-display-settings" data-testid="panel-display-settings">
      <legend>Display settings</legend>
      <label className="sr-display-toggle" data-testid="label-larger-text">
        <input
          type="checkbox"
          checked={preferences.largerText}
          onChange={(event) => onChange("largerText", event.target.checked)}
          data-testid="toggle-larger-text"
        />
        <span>Larger text</span>
      </label>
      <label className="sr-display-toggle" data-testid="label-fewer-visuals">
        <input
          type="checkbox"
          checked={preferences.fewerVisuals}
          onChange={(event) => onChange("fewerVisuals", event.target.checked)}
          data-testid="toggle-fewer-visuals"
        />
        <span>Fewer visuals</span>
      </label>
    </fieldset>
  );
}

function useRequestLimits() {
  const [limits, setLimits] = useState<StillroomRequestLimitsResponse | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/stillroom/request-limits", { cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as Partial<StillroomRequestLimitsResponse>;
      if (
        !response.ok ||
        typeof payload.stepThreeRemainingRequests !== "number" ||
        typeof payload.reflectionRemainingRequests !== "number" ||
        typeof payload.hourlyLimitPerTool !== "number" ||
        (payload.stepThreeNextResetAt !== null &&
          (typeof payload.stepThreeNextResetAt !== "string" || !Number.isFinite(Date.parse(payload.stepThreeNextResetAt)))) ||
        (payload.reflectionNextResetAt !== null &&
          (typeof payload.reflectionNextResetAt !== "string" || !Number.isFinite(Date.parse(payload.reflectionNextResetAt))))
      ) {
        throw new Error("AI request limits could not be loaded.");
      }
      setLimits(payload as StillroomRequestLimitsResponse);
      setError("");
    } catch (loadError) {
      setLimits(null);
      setError(loadError instanceof Error ? loadError.message : "AI request limits could not be loaded.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { limits, error, refresh };
}

function useQuotaResetCountdown(resetAt: string | null, refresh: () => Promise<void>) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const resetTime = resetAt ? Date.parse(resetAt) : Number.NaN;
  const secondsRemaining = remainingTurnSeconds(resetAt, nowMs);

  useEffect(() => {
    setNowMs(Date.now());
    if (!Number.isFinite(resetTime)) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [resetTime]);

  useEffect(() => {
    if (!resetAt || secondsRemaining !== 0) return;
    void refresh();
    const retry = window.setInterval(() => void refresh(), 10_000);
    return () => window.clearInterval(retry);
  }, [refresh, resetAt, secondsRemaining]);

  return secondsRemaining;
}

function AiQuotaStatus({
  remaining,
  limit,
  secondsRemaining,
  error,
  testId,
}: {
  remaining: number | null;
  limit: number;
  secondsRemaining: number | null;
  error: string;
  testId: string;
}) {
  const statusText = remaining === null
    ? error || "Checking turns…"
    : secondsRemaining === null
      ? "Ready"
      : `${remaining === 0 ? "Full reset" : "Next turn"} in ${formatTurnCountdown(secondsRemaining)}`;
  return (
    <div
      className="sr-ai-quota-status"
      role="group"
      aria-label={remaining === null ? "AI turn count unavailable" : `${remaining} of ${limit} AI turns left. ${statusText}.`}
      data-testid={testId}
    >
      <strong>{remaining === null ? `—/${limit} turns left` : `${remaining}/${limit} turns left`}</strong>
      <span>{statusText}</span>
    </div>
  );
}

function AiQuotaLimitDialog({
  open,
  secondsRemaining,
  titleId,
  onClose,
}: {
  open: boolean;
  secondsRemaining: number | null;
  titleId: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="sr-turn-limit-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      data-testid={`dialog-${titleId}`}
    >
      <span className="selfreg-overline"><span className="selfreg-overline-line" />Take a pause</span>
      <h2 id={titleId}>You’ve used your turns</h2>
      {secondsRemaining === null ? (
        <p>Sorry! You've used all the turns. Take a small break. The timer could not be loaded, so please try again shortly.</p>
      ) : (
        <>
          <p>
            Sorry! You've used all the turns. Take a small break and come back in{" "}
            <strong>{formatTurnCountdown(secondsRemaining)}</strong>.
          </p>
          <p className="sr-turn-limit-note">All five turns will be available when the timer ends.</p>
        </>
      )}
      <button className="selfreg-primary-button" type="button" onClick={onClose} data-testid="button-close-turn-limit">
        Okay
      </button>
    </dialog>
  );
}

function PrivacyDataDialog({ onClose, largerText }: { onClose: () => void; largerText: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { isSignedIn } = useUser();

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
      className={`sr-privacy-dialog${largerText ? " is-large-text" : ""}`}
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
          <h2 id="privacy-dialog-title">Your data</h2>
        </div>
        <button type="button" className="sr-privacy-dialog-close" onClick={onClose} aria-label="Close privacy and data information" data-testid="button-close-privacy">
          <X size={19} />
        </button>
      </div>
      <div className="sr-privacy-dialog-body">
        <section>
          <h3>What is saved?</h3>
          <p><strong>Diary:</strong> {isSignedIn
            ? "Your diary entries are saved to your signed-in account so you can see them on other devices. Diary entries are not sent to OpenAI."
            : "Your diary entries stay in this browser and are not sent to Stillroom’s server or OpenAI. Sign in to save them to your account."}</p>
          <p><strong>AI:</strong> If you agree to a separate AI reply, OpenAI gets the check-in details and themes used for that request. The reply can also include your note and idea feedback. Stillroom saves each AI request, its reply, and the date.</p>
        </section>
        <section>
          <h3>Who can see it</h3>
          <p><strong>Diary:</strong> {isSignedIn
            ? "Only your signed-in account can load its diary in the app. People with access to Stillroom’s database may be able to see saved entries. The entries are not encrypted by this app."
            : "Anyone who can use this browser profile may be able to read your diary. It is not encrypted."}</p>
          <p><strong>AI records:</strong> {isSignedIn
            ? "Your records are linked to your signed-in account and can appear on other devices when you sign in there. People with access to Stillroom’s database may see saved requests and replies."
            : "Your records are linked to this browser until you sign in. When you open AI records or send an AI request while signed in, this browser’s unclaimed records are linked to your account. Other visitors cannot see your account’s records. People with access to Stillroom’s database may see saved requests and replies."} OpenAI processes what you send. Made-up examples are marked.</p>
        </section>
        <section>
          <h3>AI turns</h3>
          <p>Each AI tool allows up to five requests per hour in this browser. If you use all five, the full limit resets when the timer ends. Each tool has its own timer and count.</p>
        </section>
        <section>
          <h3>How to delete data</h3>
          <p><strong>Diary:</strong> Open My diary. Select the trash icon by an entry, then confirm. {isSignedIn
            ? "This deletes that entry from your account diary."
            : "To erase all diary entries, clear this site’s data in your browser settings."} Download a backup first if you want to keep them.</p>
          <p className="sr-privacy-dialog-warning"><strong>AI records:</strong> While signed in, open AI records to delete one record or clear all records linked to your account. This removes saved requests, replies, dates, and attached usage estimates from Stillroom’s database. It does not remove information OpenAI may retain under its own policies. Clearing browser cookies alone does not delete these records. Deleting AI records does not affect your diary.</p>
        </section>
        <p className="sr-privacy-dialog-reminder">Only share what you want OpenAI to see. Do not include names or private details.</p>
      </div>
    </dialog>
  );
}

const guidedPauseSteps = [
  {
    title: "You do not need to solve anything",
    copy: "You can pause here. Keep sitting or standing as you are. You do not need to change anything.",
  },
  {
    title: "Take this moment as it is",
    copy: "You do not need to finish a task or feel a certain way. You can leave things as they are.",
  },
  {
    title: "Choose what to do next",
    copy: "When you are ready, go back to what you were doing, pause longer, or choose another idea.",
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
        <strong>This app cannot tell you if you have a health condition or provide treatment. It cannot replace care from a mental-health professional.</strong>
        <span>If you may be in danger now, contact emergency services or a crisis service in your area.</span>
      </div>
      {!isStarted ? (
        <div className="selfreg-pause-intro">
          <span className="selfreg-pause-label">OPTIONAL</span>
          <h3>A short pause</h3>
          <p>Read a few short prompts. Stop or skip any time. No exercise is needed.</p>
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
      <summary>Where these examples came from</summary>
      <p>These examples come from health and research sources. There is no single list that fits everyone. These prompts are for reflection, not diagnosis.</p>
      <ul>
        <li><a href={toTextFragmentUrl("https://www.nelft.nhs.uk/sensory-processing", "no universal")} target="_blank" rel="noreferrer">NELFT NHS: sensory experiences vary from person to person</a></li>
        <li><a href={toTextFragmentUrl("https://www.england.nhs.uk/long-read/sensory-friendly-resource-pack", "noisy or incessant alerts, strong smells")} target="_blank" rel="noreferrer">NHS England: examples of sensory inputs in care settings</a></li>
        <li><a href={toTextFragmentUrl("https://www.autismcentral.nhs.uk/guidance/sensory-differences", "Bright lights may appear to flicker")} target="_blank" rel="noreferrer">NHS Autism Central: sensory environment examples</a></li>
        <li><a href={toTextFragmentUrl("https://pmc.ncbi.nlm.nih.gov/articles/PMC10091684/", "The solution: a taxonomy for the sensory differences of autism")} target="_blank" rel="noreferrer">Molecular Autism: proposed sensory-difference terms</a></li>
        <li><a href={toTextFragmentUrl("https://pubmed.ncbi.nlm.nih.gov/28185369/", "the theoretical foundation of sensory overload")} target="_blank" rel="noreferrer">PubMed: sensory overload concept analysis abstract</a></li>
      </ul>
    </details>
  );
}

function AiReflectionPanel({
  selectedContexts,
  selectedIdeas,
  otherDetails,
  feelings,
  trigger,
  onOpenRecords,
  onDiarySnapshotChange,
  diarySaveControls,
  requestLimits,
  requestLimitsError,
  refreshRequestLimits,
}: {
  selectedContexts: string[];
  selectedIdeas: SelectedReflectionIdea[];
  otherDetails: string;
  feelings: string;
  trigger: string;
  onOpenRecords: () => void;
  onDiarySnapshotChange: (snapshot: string | null) => void;
  diarySaveControls: ReactNode;
  requestLimits: StillroomRequestLimitsResponse | null;
  requestLimitsError: string;
  refreshRequestLimits: () => Promise<void>;
}) {
  const [narrative, setNarrative] = useState("");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reflection, setReflection] = useState<AiReflection | null>(null);
  const [limitDialogOpen, setLimitDialogOpen] = useState(false);
  const [ideaFeedback, setIdeaFeedback] = useState<Record<string, { outcome: IdeaOutcome; reflection: string }>>({});
  const [submittedRequest, setSubmittedRequest] = useState<{
    narrative: string;
    otherDetails: string;
    feelings: string;
    trigger: string;
    contexts: string[];
    selectedStrategies: ReflectionSnapshotIdea[];
  } | null>(null);
  const reflectionSecondsRemaining = useQuotaResetCountdown(
    requestLimits?.reflectionNextResetAt ?? null,
    refreshRequestLimits,
  );
  useEffect(() => {
    if (requestLimits?.reflectionRemainingRequests !== undefined && requestLimits.reflectionRemainingRequests > 0) {
      setLimitDialogOpen(false);
    }
  }, [requestLimits?.reflectionRemainingRequests]);
  const selectedIdeaTitles = submittedRequest?.selectedStrategies.map((idea) => idea.title) ?? [];
  const hasCheckinDetails = Boolean(otherDetails.trim() || feelings.trim() || trigger.trim());
  const diaryInputKey = JSON.stringify([narrative, otherDetails, feelings, trigger, selectedContexts, selectedIdeas, ideaFeedback]);
  const latestDiaryInputKey = useRef(diaryInputKey);
  const isMounted = useRef(true);
  latestDiaryInputKey.current = diaryInputKey;
  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);
  useEffect(() => {
    onDiarySnapshotChange(null);
    setReflection(null);
    setSubmittedRequest(null);
  }, [diaryInputKey, onDiarySnapshotChange]);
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
    if (requestLimits?.reflectionRemainingRequests === 0) {
      setLimitDialogOpen(true);
      return;
    }
    const submittedInputKey = diaryInputKey;
    setError("");
    setReflection(null);
    onDiarySnapshotChange(null);
    setSubmittedRequest(null);
    setLoading(true);
    const requestSnapshot = {
      narrative: narrative.trim(),
      otherDetails: otherDetails.trim(),
      feelings: feelings.trim(),
      trigger: trigger.trim(),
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
          otherDetails: requestSnapshot.otherDetails,
          feelings: requestSnapshot.feelings,
          trigger: requestSnapshot.trigger,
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
      };
      if (response.status === 429) {
        setLimitDialogOpen(true);
        return;
      }
      if (!response.ok) throw new Error(payload.error || "Stillroom couldn't create a reflection right now. Please try again later.");
      if (!payload.reflection) throw new Error("The reflection was incomplete. Please try again later.");
      if (!isMounted.current) return;
      if (latestDiaryInputKey.current !== submittedInputKey) {
        setError("Your answers changed while AI was responding. Request a new reply to include the updated answers.");
        return;
      }
      setReflection(payload.reflection);
      onDiarySnapshotChange([
        `Note sent to AI: ${requestSnapshot.narrative || "Not provided."}`,
        ...requestSnapshot.selectedStrategies.map((idea) =>
          `${idea.title} — ${ideaOutcomeLabels[idea.outcome]}\n${idea.reflection || "No feedback added."}`),
        `AI response: ${payload.reflection.summary}`,
        formatSavedIdeas(payload.reflection.ideas),
      ].join("\n\n"));
      setSubmittedRequest(requestSnapshot);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Stillroom couldn't create a reflection right now. Please try again later.");
    } finally {
      setLoading(false);
      void refreshRequestLimits();
    }
  };

  return (
    <section className="sr-ai-panel" aria-labelledby="ai-reflection-title" data-testid="section-ai-reflection">
      <div className="sr-ai-panel-head">
        <div className="sr-ai-heading">
          <span className="selfreg-step">Optional · AI reply</span>
          <h2 id="ai-reflection-title">Want an AI reply?</h2>
          <p>AI can use your note, feelings, possible trigger, choices, and idea feedback to write a short reply. You can ignore it.</p>
        </div>
        <AiQuotaStatus
          remaining={requestLimits?.reflectionRemainingRequests ?? null}
          limit={requestLimits?.hourlyLimitPerTool ?? 5}
          secondsRemaining={reflectionSecondsRemaining}
          error={requestLimitsError}
          testId="status-reflection-quota"
        />
      </div>
      <div className="sr-ai-data-notice" role="note" data-testid="notice-ai-data">
        <strong>Your AI request is separate from your diary.</strong>
        <p>Your feelings and what may have started them stay on this page unless you ask for an AI reply and agree below. Then they, your note, and choices go to OpenAI. Stillroom saves them and the reply in AI records. Do not add names or private details.</p>
      </div>
      <form className="sr-ai-form" onSubmit={createReflection}>
        <p className="sr-ai-context" data-testid="text-ai-selected-context">
          Themes sent to AI: {selectedContexts.length ? selectedContexts.join(", ") : "none"}
        </p>
        {otherDetails.trim() && (
          <p className="sr-ai-context" data-testid="text-ai-other-details">
            Other things: {otherDetails}
          </p>
        )}
        {feelings.trim() && <p className="sr-ai-context" data-testid="text-ai-feelings">Feelings: {feelings}</p>}
        {trigger.trim() && <p className="sr-ai-context" data-testid="text-ai-trigger">What may have started it: {trigger}</p>}
        {selectedIdeas.length > 0 ? (
          <fieldset className="sr-ai-selected-ideas" data-testid="fieldset-ai-selected-ideas">
            <legend>Ideas sent to AI</legend>
            {selectedIdeas.map((idea) => {
              const feedback = ideaFeedback[idea.id] ?? { outcome: "not_tried" as const, reflection: "" };
              const outcomeId = `ai-idea-outcome-${idea.id}`;
              const reflectionId = `ai-idea-reflection-${idea.id}`;
              return (
                <article className="sr-ai-selected-idea" key={idea.id} data-testid={`card-ai-selected-idea-${idea.id}`}>
                  <strong>{idea.title}</strong>
                  <label htmlFor={outcomeId}>How did it go?</label>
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
                  <label htmlFor={reflectionId}>What should the AI know? <span>optional</span></label>
                  <textarea
                    id={reflectionId}
                    className="diary-note-input sr-ai-idea-reflection"
                    value={feedback.reflection}
                    maxLength={500}
                    onChange={(event) => setIdeaFeedback((current) => ({
                      ...current,
                      [idea.id]: { ...feedback, reflection: event.target.value },
                    }))}
                    placeholder="Add a short note…"
                    rows={2}
                    data-testid={`input-ai-idea-reflection-${idea.id}`}
                  />
                </article>
              );
            })}
          </fieldset>
        ) : (
          <p className="sr-ai-context" data-testid="text-ai-no-selected-ideas">
            No ideas are selected. You can add one above or continue without one.
          </p>
        )}
        <label className="diary-field-label" htmlFor="ai-narrative">
          What feels hard right now? <span>{hasCheckinDetails ? "optional" : "required"}</span>
        </label>
        <textarea
          id="ai-narrative"
          className="diary-note-input sr-ai-narrative"
          value={narrative}
          onChange={(event) => setNarrative(event.target.value)}
          maxLength={1600}
          minLength={1}
          required={!hasCheckinDetails}
          placeholder="Only share what you want the AI to see. Do not add names or private details."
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
          <span>I agree to send my note, feelings, possible trigger, and choices to OpenAI. Stillroom will save them and the AI reply in AI records. This is separate from my diary.</span>
        </label>
        {error && <div className="sr-ai-error" role="alert" data-testid="status-ai-error">{error}</div>}
        <div className="sr-ai-actions">
          <button
            className="selfreg-primary-button"
            type="submit"
            disabled={loading || !consent}
            data-testid="button-create-ai-reflection"
          >
            <Sparkles size={15} />{loading ? "Getting your reply…" : "Get an AI reply"}
          </button>
          <button className="diary-text-button" type="button" onClick={onOpenRecords} data-testid="button-open-ai-records">
            <Database size={14} /> See AI records
          </button>
        </div>
      </form>
      {reflection && (
        <section className="sr-ai-result" aria-live="polite" aria-labelledby="ai-result-title" data-testid="section-ai-result">
          <span className="sr-ai-draft-label"><Sparkles size={14} /> AI idea · You choose what feels right</span>
          <h3 id="ai-result-title">AI Response:</h3>
          {submittedRequest && (
            <div className="sr-ai-submission-review" data-testid="section-ai-submission-review">
              <p>
                <strong>You selected:</strong>{" "}
                {selectedIdeaTitles.length
                  ? formatList(selectedIdeaTitles)
                  : "no ideas"}
                {submittedRequest.contexts.length > 0 && (
                  <>. You chose {formatList(submittedRequest.contexts)}</>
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
                <p>You did not add feedback about any ideas.</p>
              )}
              {submittedRequest.narrative && <p><strong>Your note:</strong> {submittedRequest.narrative}</p>}
              {submittedRequest.otherDetails && <p><strong>Other things:</strong> {submittedRequest.otherDetails}</p>}
              {submittedRequest.feelings && <p><strong>Feelings:</strong> {submittedRequest.feelings}</p>}
              {submittedRequest.trigger && <p><strong>What may have started it:</strong> {submittedRequest.trigger}</p>}
              <p>Here are a few things you could try next.</p>
            </div>
          )}
          <p className="sr-ai-summary">{reflection.summary}</p>
          {reflection.ideas.length > 0 ? (
            <div className="sr-ai-ideas">
              {reflection.ideas.map((idea, index) => (
                <article className="sr-ai-idea" key={`${idea.title}-${index}`}>
                  <strong>{idea.title}</strong>
              <CopingMethodDetails
                idea={idea}
                showPauseTimer={idea.title === "Take a short break" || idea.title === "Change one source of glare"}
              />
                </article>
              ))}
            </div>
          ) : (
            <p className="sr-ai-context">The AI did not suggest an idea this time. You can skip this or read the ideas above.</p>
          )}
          <p className="sr-ai-review-note">{copingSafety.reviewNote}</p>
        </section>
      )}
      {diarySaveControls}
      <AiQuotaLimitDialog
        open={limitDialogOpen}
        secondsRemaining={reflectionSecondsRemaining}
        titleId="reflection-turn-limit-title"
        onClose={() => setLimitDialogOpen(false)}
      />
    </section>
  );
}

const STEP_THREE_AUTO_CONSENT_KEY = "stillroom-step-three-auto-consent";

function readStepThreeAutoConsent(): boolean {
  try {
    return typeof window !== "undefined" &&
      window.localStorage.getItem(STEP_THREE_AUTO_CONSENT_KEY) === "true";
  } catch {
    return false;
  }
}

function saveStepThreeAutoConsent(enabled: boolean): boolean {
  try {
    if (typeof window === "undefined") return false;
    if (enabled) window.localStorage.setItem(STEP_THREE_AUTO_CONSENT_KEY, "true");
    else window.localStorage.removeItem(STEP_THREE_AUTO_CONSENT_KEY);
    return true;
  } catch {
    return false;
  }
}

function StepThreeAiSummary({
  selectedContexts,
  feelings,
  trigger,
  summary,
  onSummaryChange,
  requestLimits,
  requestLimitsError,
  refreshRequestLimits,
}: {
  selectedContexts: string[];
  feelings: string;
  trigger: string;
  summary: string | null;
  onSummaryChange: (summary: string | null) => void;
  requestLimits: StillroomRequestLimitsResponse | null;
  requestLimitsError: string;
  refreshRequestLimits: () => Promise<void>;
}) {
  const [autoConsent, setAutoConsent] = useState(readStepThreeAutoConsent);
  const [consent, setConsent] = useState(readStepThreeAutoConsent);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [limitDialogOpen, setLimitDialogOpen] = useState(false);
  const requestAbortRef = useRef<AbortController | null>(null);
  const inputKey = JSON.stringify([selectedContexts, feelings, trigger]);
  const latestInputKey = useRef(inputKey);
  latestInputKey.current = inputKey;
  const canSend = selectedContexts.length > 0 || Boolean(feelings.trim() || trigger.trim());
  const stepThreeSecondsRemaining = useQuotaResetCountdown(
    requestLimits?.stepThreeNextResetAt ?? null,
    refreshRequestLimits,
  );
  useEffect(() => {
    if (requestLimits?.stepThreeRemainingRequests !== undefined && requestLimits.stepThreeRemainingRequests > 0) {
      setLimitDialogOpen(false);
    }
  }, [requestLimits?.stepThreeRemainingRequests]);

  useEffect(() => {
    setConsent(readStepThreeAutoConsent());
    setError("");
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setLoading(false);
    return () => requestAbortRef.current?.abort();
  }, [inputKey]);

  const toggleAutoConsent = () => {
    const nextAutoConsent = !autoConsent;
    if (!saveStepThreeAutoConsent(nextAutoConsent)) {
      setError("This browser could not save your choice. You can still give consent for this request.");
      return;
    }
    setError("");
    setAutoConsent(nextAutoConsent);
    setConsent(nextAutoConsent);
  };

  const requestSummary = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!consent || !canSend || loading) return;
    if (requestLimits?.stepThreeRemainingRequests === 0) {
      setLimitDialogOpen(true);
      return;
    }

    const submittedInputKey = inputKey;
    const controller = new AbortController();
    requestAbortRef.current = controller;
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/stillroom/reflect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({
          narrative: "",
          otherDetails: "",
          feelings: feelings.trim(),
          trigger: trigger.trim(),
          contexts: selectedContexts,
          purpose: "step_three_suggestions",
          consent: true,
          selectedStrategies: [],
        }),
      });
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        reflection?: AiReflection;
      };
      if (response.status === 429) {
        setLimitDialogOpen(true);
        return;
      }
      if (!response.ok) throw new Error(payload.error || "The AI summary could not be loaded. Please try again.");
      if (!payload.reflection) throw new Error("The AI summary was incomplete. Please try again.");
      if (latestInputKey.current !== submittedInputKey) return;

      onSummaryChange(payload.reflection.summary);
    } catch (requestError) {
      if (controller.signal.aborted) return;
      setError(requestError instanceof Error ? requestError.message : "The AI summary could not be loaded. Please try again.");
    } finally {
      if (requestAbortRef.current === controller) {
        requestAbortRef.current = null;
        setLoading(false);
      }
      void refreshRequestLimits();
    }
  };

  return (
    <section className="sr-step-three-ai-panel" aria-labelledby="step-three-ai-title" data-testid="section-step-three-ai">
      <div className="sr-step-three-ai-head">
        <div className="sr-step-three-ai-heading">
          <span className="selfreg-step">Optional · AI summary</span>
          <h3 id="step-three-ai-title">Get a short AI summary</h3>
          <p>With your consent, AI reads your Step 1 and Step 2 answers and gives a short summary. It does not choose or reorder the recommendations below.</p>
        </div>
        <AiQuotaStatus
          remaining={requestLimits?.stepThreeRemainingRequests ?? null}
          limit={requestLimits?.hourlyLimitPerTool ?? 5}
          secondsRemaining={stepThreeSecondsRemaining}
          error={requestLimitsError}
          testId="status-step-three-quota"
        />
      </div>
      <form onSubmit={requestSummary}>
        <label className="sr-ai-consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            data-testid="checkbox-step-three-ai-consent"
          />
          <span>I agree to send my Step 1 choices and Step 2 answers to OpenAI for this request. Stillroom saves this request and reply in AI records. This does not send my Step 4 diary note.</span>
        </label>
        <p className="sr-step-three-auto-consent-copy" data-testid="text-step-three-auto-consent">
          {autoConsent
            ? "Automatic consent is on for this browser. AI still runs only when you click Get AI summary. This does not apply to the separate AI reflection."
            : "Choose once to keep this consent box checked for future Step 3 requests on this browser. AI still runs only when you click Get AI summary. This does not apply to the separate AI reflection."}
        </p>
        <button
          className="sr-step-three-auto-consent"
          type="button"
          aria-pressed={autoConsent}
          onClick={toggleAutoConsent}
          data-testid="button-step-three-auto-consent"
        >
          {autoConsent ? "Turn off automatic consent" : "Allow automatic consent"}
        </button>
        {!canSend && <p className="sr-step-three-ai-hint">Choose a Step 1 theme or add a Step 2 answer before asking AI.</p>}
        {error && <p className="sr-ai-error" role="alert" data-testid="status-step-three-ai-error">{error}</p>}
        <div className="sr-step-three-ai-actions">
          <button
            className="selfreg-primary-button"
            type="submit"
            disabled={!consent || !canSend || loading}
            data-testid="button-step-three-ai"
          >
            {loading ? "Writing your summary…" : "Get AI summary"}
          </button>
        </div>
      </form>
      {summary && (
        <div className="sr-step-three-ai-result" aria-live="polite" data-testid="result-step-three-ai">
          <strong>AI summary</strong>
          <p className="sr-step-three-ai-summary" role="status">{summary}</p>
          {summary !== "I couldn't understand one of your answers. Please try writing it another way, or leave it blank if you're not sure." && (
            <p className="sr-step-three-ai-down">
              For more information, see the recommendations below. <ArrowDown size={20} aria-hidden="true" />
            </p>
          )}
          <small>AI may be wrong. These optional ideas are not diagnosis or treatment.</small>
        </div>
      )}
      <AiQuotaLimitDialog
        open={limitDialogOpen}
        secondsRemaining={stepThreeSecondsRemaining}
        titleId="step-three-turn-limit-title"
        onClose={() => setLimitDialogOpen(false)}
      />
    </section>
  );
}

function StillroomCheckin({
  onOpenDiary,
  onOpenRecords,
  onOpenPrivacy,
  preferences,
  onPreferenceChange,
}: {
  onOpenDiary: () => void;
  onOpenRecords: () => void;
  onOpenPrivacy: () => void;
  preferences: DisplayPreferences;
  onPreferenceChange: (preference: keyof DisplayPreferences, enabled: boolean) => void;
}) {
  const { user, isLoaded: authLoaded } = useUser();
  const accountId = user?.id ?? null;
  const {
    limits: requestLimits,
    error: requestLimitsError,
    refresh: refreshRequestLimits,
  } = useRequestLimits();
  const [selectedMoments, setSelectedMoments] = useState<string[]>([]);
  const [feelings, setFeelings] = useState("");
  const [trigger, setTrigger] = useState("");
  const [stepThreeAiSummary, setStepThreeAiSummary] = useState<string | null>(null);
  const [selectedIdeaIds, setSelectedIdeaIds] = useState<string[]>([]);
  const [hasExplored, setHasExplored] = useState(false);
  const [showStepFour, setShowStepFour] = useState(false);
  const [diaryReflection, setDiaryReflection] = useState("");
  const [diarySaveMessage, setDiarySaveMessage] = useState("");
  const [diarySaveError, setDiarySaveError] = useState("");
  const [diarySaving, setDiarySaving] = useState(false);
  const [stepFourIdeaOutcomes, setStepFourIdeaOutcomes] = useState<Record<string, StrategyOutcome>>({});
  const [includeAiReflection, setIncludeAiReflection] = useState(false);
  const [aiDiarySnapshot, setAiDiarySnapshot] = useState<string | null>(null);
  const [entryAdded, setEntryAdded] = useState(false);
  const [checkinVersion, setCheckinVersion] = useState(0);
  const diarySavedRef = useRef(false);
  const aiReflectionRef = useRef<HTMLDivElement | null>(null);
  const quickGuideRef = useRef<HTMLElement | null>(null);
  const quickGuideUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const [isQuickGuideReading, setIsQuickGuideReading] = useState(false);
  const [quickGuideSpeechError, setQuickGuideSpeechError] = useState("");
  const [chosenIdea, setChosenIdea] = useState<string | null>(null);
  const [ideaDone, setIdeaDone] = useState(false);
  const [showAllIdeas, setShowAllIdeas] = useState(false);
  const stepTwoRef = useRef<HTMLElement | null>(null);
  const stepFourRef = useRef<HTMLDivElement | null>(null);
  const stepThreeRanking = rankStepThreeIdeas(selectedMoments, { feelings, trigger });
  const recommendedIdeaIds = new Set<string>(stepThreeRanking.recommendedIds);
  const orderedIdeaIds = stepThreeRanking.orderedIds;
  const orderedIdeas = orderedIdeaIds
    .map((id) => ideas.find((idea) => idea.id === id))
    .filter((idea): idea is Idea => Boolean(idea));
  const matchedRecommendedIdeas = orderedIdeas.filter((idea) => recommendedIdeaIds.has(idea.id));
  const recommendedIdeas = matchedRecommendedIdeas.length > 0 ? matchedRecommendedIdeas : orderedIdeas.slice(0, 3);
  const recommendedIdeasSet = new Set(recommendedIdeas.map((idea) => idea.id));
  const ideaGroups = [
    { id: "recommended", label: "Recommended:", items: recommendedIdeas, offset: 0 },
    {
      id: "alternatives",
      label: "potential alternatives",
      items: orderedIdeas.filter((idea) => !recommendedIdeasSet.has(idea.id)),
      offset: recommendedIdeas.length,
    },
  ];
  const stepFourSelectedIdeas = ideas.filter((idea) =>
    selectedIdeaIds.includes(idea.id) || (ideaDone && idea.id === chosenIdea),
  );
  useEffect(() => {
    if (showStepFour) {
      stepFourRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
      stepFourRef.current?.focus({ preventScroll: true });
    }
  }, [showStepFour]);

  useEffect(() => () => {
    if (quickGuideUtteranceRef.current) {
      quickGuideUtteranceRef.current = null;
      window.speechSynthesis?.cancel();
    }
  }, []);

  const toggleQuickGuideSpeech = () => {
    setQuickGuideSpeechError("");
    if (quickGuideUtteranceRef.current) {
      quickGuideUtteranceRef.current = null;
      window.speechSynthesis.cancel();
      setIsQuickGuideReading(false);
      return;
    }

    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setQuickGuideSpeechError("Read aloud is not available in this browser.");
      return;
    }

    const section = quickGuideRef.current;
    const title = section?.querySelector("#sr-quick-guide-title")?.textContent?.trim();
    const content = section?.querySelector(".sr-quick-guide-speech-content")?.textContent?.replace(/\s+/g, " ").trim();
    const text = [title, content].filter(Boolean).join(". ");
    if (!text) {
      setQuickGuideSpeechError("This guide could not be read aloud. Please try again.");
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = document.documentElement.lang || "en-US";
    utterance.rate = 0.95;
    utterance.onend = () => {
      if (quickGuideUtteranceRef.current !== utterance) return;
      quickGuideUtteranceRef.current = null;
      setIsQuickGuideReading(false);
    };
    utterance.onerror = () => {
      if (quickGuideUtteranceRef.current !== utterance) return;
      quickGuideUtteranceRef.current = null;
      setIsQuickGuideReading(false);
      setQuickGuideSpeechError("Read aloud stopped. You can try again.");
    };
    quickGuideUtteranceRef.current = utterance;
    setIsQuickGuideReading(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const toggleMoment = (id: string) => {
    setSelectedMoments((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    setStepThreeAiSummary(null);
    setChosenIdea(null);
    setIdeaDone(false);
  };

  const exploreIdeas = () => {
    setHasExplored(true);
    setShowStepFour(false);
    setShowAllIdeas(false);
    setChosenIdea(null);
    setIdeaDone(false);
  };

  const goToStepFour = () => {
    setShowStepFour(true);
  };

  const goToStepThree = () => {
    setShowStepFour(false);
    stepTwoRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
    stepTwoRef.current?.focus({ preventScroll: true });
  };

  const goToStepTwo = () => {
    setHasExplored(false);
    setShowStepFour(false);
    stepTwoRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
    stepTwoRef.current?.focus({ preventScroll: true });
  };

  const startAgain = () => {
    setShowAllIdeas(false);
    setSelectedMoments([]);
    setStepThreeAiSummary(null);
    setSelectedIdeaIds([]);
    setFeelings("");
    setTrigger("");
    setHasExplored(false);
    setShowStepFour(false);
    setDiaryReflection("");
    setDiarySaveMessage("");
    setDiarySaveError("");
    setStepFourIdeaOutcomes({});
    setIncludeAiReflection(false);
    setAiDiarySnapshot(null);
    setEntryAdded(false);
    setCheckinVersion((value) => value + 1);
    diarySavedRef.current = false;
    setChosenIdea(null);
    setIdeaDone(false);
  };

  const saveStepFourDiaryEntry = async () => {
    if (diarySavedRef.current) return;
    setDiarySaveMessage("");
    setDiarySaveError("");
    const cleanNote = diaryReflection.trim();
    if (!cleanNote) {
      setDiarySaveError("Write a few words before adding this to your diary.");
      return;
    }
    if (!authLoaded) {
      setDiarySaveError("Stillroom is checking your account. Please wait a moment, then try again.");
      return;
    }
    if (includeAiReflection && !aiDiarySnapshot) {
      setDiarySaveError("Get an AI reply below first, or uncheck “Want to include an AI response first?” to save without it.");
      aiReflectionRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
      return;
    }
    try {
      const now = new Date().toISOString();
      const experiences = [...new Set(selectedMoments
        .map((id) => diaryExperienceForMoment[id])
        .filter((id): id is DiaryEntryDraft["experiences"][number] => Boolean(id)))];
      const entry: DiaryEntry = {
        id: createDiaryId(),
        date: localDateString(),
        note: cleanNote,
        checkinSummary: formatCheckinSummary({
          themes: selectedMoments.map((id) => moments.find((moment) => moment.id === id)?.label ?? id),
          feelings,
          trigger,
          recommendedIdeas,
          alternativeIdeas: orderedIdeas.filter((idea) => !recommendedIdeasSet.has(idea.id)),
          selectedIdeas: ideas.filter((idea) => selectedIdeaIds.includes(idea.id) || (ideaDone && idea.id === chosenIdea)),
          stepThreeAi: stepThreeAiSummary ? { summary: stepThreeAiSummary, ideas: [] } : null,
          aiReflection: includeAiReflection ? aiDiarySnapshot : null,
        }),
        experiences,
        otherExperience: "",
        strategies: stepFourSelectedIdeas
          .map((idea) => ({
            id: idea.id,
            text: idea.title,
            outcome: stepFourIdeaOutcomes[idea.id] ?? "not-tested",
          })),
        createdAt: now,
        updatedAt: now,
      };
      diarySavedRef.current = true;
      setDiarySaving(true);
      if (accountId) {
        const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...draft } = entry;
        await createAccountDiaryEntry(draft);
        setDiarySaveMessage("Entry saved to your account diary.");
      } else {
        const entries = [...loadDiaryEntries(), entry]
          .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
        saveDiaryEntries(entries);
        setDiarySaveMessage("Entry saved in this browser.");
      }
      setEntryAdded(true);
    } catch (error) {
      diarySavedRef.current = false;
      setDiarySaveError(error instanceof Error && error.message
        ? `Your entry was not saved. ${error.message}`
        : "Your entry was not saved. Your text is still here.");
    } finally {
      setDiarySaving(false);
    }
  };

  const cannotSaveDiary = !diaryReflection.trim() || (includeAiReflection && !aiDiarySnapshot) || entryAdded || diarySaving || !authLoaded;
  const diarySaveHint = includeAiReflection
    ? aiDiarySnapshot ? "Your full check-in and AI response will be included." : "Get an AI reply below before saving, or uncheck the option to save without it."
    : "Your full check-in will be saved without the optional AI reflection.";

  return (
    <main className={displayPageClass(preferences)} data-testid="page-stillroom-checkin">
      <div className="selfreg-shell">
        <header className="selfreg-header">
          <a className="selfreg-brand" href="#check-in" aria-label="Stillroom home" data-testid="link-stillroom-home">
            <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
            <span>stillroom</span>
          </a>
          <div className="selfreg-header-note"><span className="selfreg-dot" />Take your time</div>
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
            <AccountControl />
          </nav>
        </header>
        <DisplayPreferencesControl preferences={preferences} onChange={onPreferenceChange} />

        <CareNotice />

        <section ref={quickGuideRef} className="sr-quick-guide" aria-labelledby="sr-quick-guide-title" data-testid="intro-how-to">
          <div className="sr-quick-guide-heading">
            <span>New here?</span>
            <h2 id="sr-quick-guide-title">How to use this app</h2>
            <div className="sr-quick-guide-speech-content">
              <p>You can skip any step or stop at any time.</p>
              <ol>
                <li>
                  <span className="sr-quick-guide-number" aria-hidden="true">01</span>
                  <div><strong>Check in</strong><p>Choose any things that feel hard, or choose none.</p></div>
                </li>
                <li>
                  <span className="sr-quick-guide-number" aria-hidden="true">02</span>
                  <div><strong>Describe the moment</strong><p>If you can, share what you feel and what may have started it. Or select Next to skip.</p></div>
                </li>
                <li>
                  <span className="sr-quick-guide-number" aria-hidden="true">03</span>
                  <div><strong>Explore ideas</strong><p>Review optional, source-backed ideas matched from your answers on this page.</p></div>
                </li>
                <li>
                  <span className="sr-quick-guide-number" aria-hidden="true">04</span>
                  <div><strong>Write a diary note</strong><p>Write how it went. Signed-in entries save to your account; otherwise, they stay in this browser. Choose whether to include the separate AI reply.</p></div>
                </li>
              </ol>
            </div>
            <button className="sr-quick-guide-audio-button" type="button" onClick={toggleQuickGuideSpeech} aria-pressed={isQuickGuideReading} data-testid="button-quick-guide-speech">
              {isQuickGuideReading ? <Square size={15} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
              {isQuickGuideReading ? "Stop reading" : "Read aloud"}
            </button>
            {quickGuideSpeechError && <p className="sr-quick-guide-speech-status" role="status" aria-live="polite" data-testid="status-quick-guide-speech">{quickGuideSpeechError}</p>}
          </div>
        </section>

        <section className="selfreg-intro" id="check-in" aria-labelledby="page-title">
          <div className="selfreg-overline"><span className="selfreg-overline-line" />Check-in</div>
          <div className="selfreg-intro-row">
            <div>
              <h1 id="page-title">What feels hard<br />right now?</h1>
              <p className="selfreg-intro-copy">
                Choose what feels hard right now. There are no right or wrong answers.
              </p>
              <p className="selfreg-intro-note">
                Many things can make a moment feel hard. This check-in cannot tell you why.
              </p>
              <details className="selfreg-overstimulation-info" data-testid="details-overstimulation-info">
                <summary>What is overstimulation?</summary>
                <div>
                  <p>It is when there is more to notice or manage than feels comfortable at that moment.</p>
                  <p>Some people may find it harder to focus, feel tense or irritable, feel tired, or want less noise, light, or activity.</p>
                  <p>It can happen with or without a mental-health condition. Feeling this way does not, by itself, mean someone has a condition. Everyone is different, and this app cannot tell what is causing it.</p>
                </div>
              </details>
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
                <span className="selfreg-step">01 <span>·</span> Check in</span>
                <h2 id="moments-heading">What have you noticed?</h2>
                <p>Choose any that fit. You can choose none.</p>
              </div>
                <span className="selfreg-optional">Optional</span>
            </div>
            <div className="selfreg-moment-list" role="group" aria-label="Check-in choices">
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
              These are examples. You may notice other things too.
            </p>
            <CategorySources />
            <div className="selfreg-checkin-bottom">
              <span className="selfreg-selection-count" aria-live="polite" data-testid="status-selection-count">
                {selectedMoments.length
                  ? `${selectedMoments.length} ${selectedMoments.length === 1 ? "thing" : "things"} noticed`
                  : "You can continue without choosing"}
              </span>
              <button className="selfreg-primary-button" type="button" onClick={goToStepTwo} data-testid="button-next-step-two">
                Go to Step 2
                <ArrowRight size={16} />
              </button>
            </div>
          </section>

          <section
            className={`selfreg-ideas-panel${hasExplored ? " is-open" : ""}`}
            ref={stepTwoRef}
            tabIndex={-1}
            aria-labelledby={!hasExplored ? "feelings-heading" : showStepFour ? "step-four-heading" : "ideas-heading"}
            aria-live="polite"
            data-testid={!hasExplored ? "section-feelings-trigger" : showStepFour ? "section-step-four" : "section-coping-ideas"}
          >
            {!hasExplored ? (
              <div className="selfreg-step-two" data-testid="step-two-feelings">
                <span className="selfreg-step">02 <span>·</span> Feelings and triggers</span>
                <h2 id="feelings-heading">Can you describe what you’re feeling?</h2>
                <p className="selfreg-step-two-intro">If you can, share what you feel and what may have started it. Both are optional.</p>
                <div className="selfreg-step-two-fields">
                  <div>
                    <label className="diary-field-label" htmlFor="checkin-feelings">What are you feeling? <span>optional</span></label>
                    <textarea
                      id="checkin-feelings"
                      className="diary-note-input selfreg-step-two-input"
                      value={feelings}
                      onChange={(event) => {
                        setFeelings(event.target.value);
                        setStepThreeAiSummary(null);
                      }}
                      maxLength={500}
                      placeholder="For example, tense, tired, or unsure."
                      rows={3}
                      data-testid="input-checkin-feelings"
                    />
                  </div>
                  <div>
                    <label className="diary-field-label" htmlFor="checkin-trigger">What may have started it? <span>optional</span></label>
                    <textarea
                      id="checkin-trigger"
                      className="diary-note-input selfreg-step-two-input"
                      value={trigger}
                      onChange={(event) => {
                        setTrigger(event.target.value);
                        setStepThreeAiSummary(null);
                      }}
                      maxLength={500}
                      placeholder="What was happening before?"
                      rows={3}
                      data-testid="input-checkin-trigger"
                    />
                  </div>
                </div>
                <div className="selfreg-step-two-next">
                  <span>Not sure? Select Next:</span>
                  <button className="selfreg-primary-button" type="button" onClick={exploreIdeas} data-testid="button-next-step-three">
                    Next <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            ) : showStepFour ? (
              <div
                className="selfreg-step-four"
                ref={stepFourRef}
                tabIndex={-1}
                data-testid="step-four-diary"
              >
                <div className="selfreg-panel-heading selfreg-step-four-heading">
                  <div>
                    <span className="selfreg-step">04 <span>·</span> Personal reflection</span>
                    <h2 id="step-four-heading">How did it go?</h2>
                    <p>When you add this entry, it saves to your account if you are signed in. Otherwise, it stays in this browser. You can choose to include the separate AI reply.</p>
                  </div>
                  <button className="selfreg-step-back" type="button" onClick={goToStepThree} data-testid="button-back-to-step-three">
                    Back to Step 3
                  </button>
                </div>
                <div className="selfreg-step-four-form">
                  <label className="diary-field-label" htmlFor="step-four-diary-note">
                    How did it go?
                  </label>
                  <textarea
                    id="step-four-diary-note"
                    className="diary-note-input selfreg-step-four-input"
                    value={diaryReflection}
                    onChange={(event) => {
                      setDiaryReflection(event.target.value);
                      setDiarySaveError("");
                      setDiarySaveMessage("");
                    }}
                    maxLength={1600}
                    placeholder="Write a few words about what you noticed or tried. Share only what you want to keep."
                    rows={6}
                    data-testid="input-step-four-diary-note"
                  />
                  {stepFourSelectedIdeas.length > 0 ? (
                    <fieldset className="selfreg-step-four-strategies" data-testid="section-step-four-idea-outcomes">
                      <legend className="diary-field-label">How did each idea go? <span>optional</span></legend>
                      <p>Choose an outcome for each idea you selected. You can change it later in My diary.</p>
                      <div className="selfreg-step-four-outcome-list">
                        {stepFourSelectedIdeas.map((idea, index) => (
                          <div className="selfreg-step-four-outcome-row" key={idea.id}>
                            <span>{idea.title}</span>
                            <label className="sr-only" htmlFor={`step-four-outcome-${idea.id}`}>Outcome for idea {index + 1}: {idea.title}</label>
                            <select
                              id={`step-four-outcome-${idea.id}`}
                              className="selfreg-step-four-outcome"
                              value={stepFourIdeaOutcomes[idea.id] ?? "not-tested"}
                              onChange={(event) => setStepFourIdeaOutcomes((current) => ({
                                ...current,
                                [idea.id]: event.target.value as StrategyOutcome,
                              }))}
                              data-testid={`select-step-four-outcome-${idea.id}`}
                            >
                              {strategyOutcomes.map((outcome) => <option key={outcome.id} value={outcome.id}>{outcome.label}</option>)}
                            </select>
                          </div>
                        ))}
                      </div>
                    </fieldset>
                  ) : (
                    <p className="selfreg-step-four-no-ideas">No ideas selected yet. You can still write a personal reflection.</p>
                  )}
                  <p className="selfreg-step-four-privacy">
                    This saves Steps 1–3, their ideas and sources, each selected idea’s outcome, and this note in My diary. Signed-in users save to their account; others save in this browser. Your Step 4 note is not sent to AI.
                  </p>
                  <label className="sr-ai-consent sr-diary-ai-choice">
                    <input type="checkbox" checked={includeAiReflection}
                      onChange={(event) => {
                        setIncludeAiReflection(event.target.checked);
                        setDiarySaveError("");
                        if (event.target.checked) {
                          aiReflectionRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
                        }
                      }}
                      data-testid="checkbox-diary-include-ai" />
                    <span>Want to include an AI response first? <ArrowDown size={20} aria-hidden="true" /></span>
                  </label>
                  <p className="selfreg-step-four-privacy">Leave unchecked to save without the separate AI reflection. Checking this does not send anything to AI; give consent and request a reply below.</p>
                  <p className="selfreg-step-four-privacy" aria-live="polite">{diarySaveHint}</p>
                  {diarySaveError && <p className="selfreg-step-four-error" role="alert" data-testid="status-step-four-diary-error">{diarySaveError}</p>}
                  {diarySaveMessage && <p className="selfreg-step-four-success" role="status" data-testid="status-step-four-diary-saved">{diarySaveMessage}</p>}
                  <div className="selfreg-step-four-actions">
                    <span>You can leave this blank and go back.</span>
                    <button className="selfreg-primary-button" type="button" disabled={cannotSaveDiary} onClick={() => void saveStepFourDiaryEntry()} data-testid="button-add-step-four-diary">
                      <BookOpen size={16} /> {diarySaving ? "Saving…" : "Add to Diary"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="selfreg-ideas-open">
                <div className="selfreg-panel-heading ideas-heading">
                  <div>
                    <span className="selfreg-step">03 <span>·</span> Explore ideas</span>
                    <h2 id="ideas-heading">{recommendedIdeaIds.size ? "Ideas that may fit" : "A few things you could try"}</h2>
                    <p>These optional ideas are ordered using your Step 1 and Step 2 answers on this page. Each recommended idea links to the professional guidance or study behind it.</p>
                  </div>
                  <div className="selfreg-ideas-heading-actions">
                    <button className="selfreg-step-back" type="button" onClick={goToStepTwo} data-testid="button-back-to-step-two">Back to Step 2</button>
                    <button className="selfreg-icon-button" type="button" onClick={startAgain} aria-label="Start a fresh check-in" data-testid="button-start-again">
                      <RotateCcw size={17} />
                    </button>
                  </div>
                </div>
                <StepThreeAiSummary
                  key={JSON.stringify([selectedMoments, feelings, trigger])}
                  selectedContexts={selectedMoments.map((id) => moments.find((moment) => moment.id === id)?.label ?? id)}
                  feelings={feelings}
                  trigger={trigger}
                  summary={stepThreeAiSummary}
                  onSummaryChange={setStepThreeAiSummary}
                  requestLimits={requestLimits}
                  requestLimitsError={requestLimitsError}
                  refreshRequestLimits={refreshRequestLimits}
                />
                {recommendedIdeaIds.size > 0 && (
                  <p className="selfreg-idea-match-note" data-testid="text-idea-match-note">
                    These ideas are matched on this page from your Step 1 choices and Step 2 words. This is a simple guide, not a diagnosis.
                  </p>
                )}
                <details className="selfreg-idea-evidence">
                  <summary>About these sources</summary>
                  <p>{copingSafety.sourceNote}</p>
                  <p>We checked the linked guidance when building this list. Step 3 ideas are matched on this page from your Step 1 choices and Step 2 answers. The optional AI summary does not choose or reorder them and does not browse source websites live. The separate AI reflection below is also optional. Stop if an idea feels worse. If difficulties continue or these ideas do not help, ask a health professional.</p>
                  <p>Sources reviewed 19 November 2026. These app steps are adaptations, not tested treatments. No option is guaranteed to help or be safe for everyone.</p>
                </details>
                {ideaGroups.map((group) => (
                  <section className="selfreg-idea-section" key={group.id} aria-labelledby={`step-three-${group.id}-heading`}>
                    <h3 id={`step-three-${group.id}-heading`} className="selfreg-idea-section-title">{group.label}</h3>
                    {group.id === "recommended" && !recommendedIdeaIds.size && (
                      <p className="selfreg-idea-section-note">These are general starting ideas, not matches to your answers.</p>
                    )}
                    {group.id === "alternatives" && (
                      <button
                        type="button"
                        className="selfreg-more-ideas"
                        aria-expanded={showAllIdeas}
                        aria-controls="step-three-alternatives-list"
                        onClick={() => {
                          if (showAllIdeas && !orderedIdeas.slice(0, 3).some((idea) => idea.id === chosenIdea)) setChosenIdea(null);
                          setShowAllIdeas((current) => !current);
                        }}
                        data-testid="button-more-coping-ideas"
                      >
                        {showAllIdeas ? "Hide alternative ideas" : `See ${group.items.length} more ideas`}
                      </button>
                    )}
                    <div id={`step-three-${group.id}-list`} className="selfreg-idea-list" hidden={group.id === "alternatives" && !showAllIdeas}>
                      {group.items.map((idea, index) => {
                        const Icon = idea.icon;
                        const selected = chosenIdea === idea.id;
                        const mayFit = recommendedIdeaIds.has(idea.id);
                        const detailsId = `step-three-details-${idea.id}`;
                        return (
                          <article className="selfreg-idea-card" key={idea.id} data-testid={`card-idea-${idea.id}`}>
                            <div className={`selfreg-idea${selected ? " is-chosen" : ""}`}>
                              <span className="selfreg-idea-number">{String(group.offset + index + 1).padStart(2, "0")}</span>
                              <span className="selfreg-idea-icon"><Icon size={18} strokeWidth={1.7} /></span>
                              <span className="selfreg-idea-copy">
                                <strong>{idea.title}</strong>
                                <small>{idea.summary}</small>
                                {group.id === "recommended" && idea.sources[0] && (
                                  <span className="selfreg-idea-source" data-testid={`source-idea-${idea.id}`}>
                                    <span>Source: </span>
                                    <a href={idea.sources[0].url} target="_blank" rel="noreferrer">
                                      {idea.sources[0].label}
                                    </a>
                                    {idea.sources.length > 1 && (
                                      <span> · {idea.sources.length - 1} more in details</span>
                                    )}
                                  </span>
                                )}
                                {mayFit && (
                                  <span className="selfreg-idea-match" data-testid={`badge-idea-match-${idea.id}`}>
                                    May fit your answers
                                  </span>
                                )}
                              </span>
                            </div>
                            <button
                              className="selfreg-idea-dropdown"
                              type="button"
                              aria-expanded={selected}
                              aria-controls={detailsId}
                              aria-label={`${selected ? "Hide" : "Show"} details for ${idea.title}`}
                              onClick={() => {
                                setChosenIdea(selected ? null : idea.id);
                                setIdeaDone(false);
                              }}
                              data-testid={`button-idea-${idea.id}`}
                            >
                              {selected ? "Hide details" : "Show steps and sources"}
                              <ChevronDown size={17} aria-hidden="true" />
                            </button>
                            <div id={detailsId} className="selfreg-idea-detail" hidden={!selected} data-testid={`detail-idea-${idea.id}`}>
                              {selected && (
                                <>
                              <div className="selfreg-detail-top">
                                <span>Optional self-help · not treatment</span>
                                <button type="button" onClick={() => { setChosenIdea(null); setIdeaDone(false); }} aria-label={`Close details for ${idea.title}`} data-testid="button-close-idea-details">
                                  <X size={16} />
                                </button>
                              </div>
                              <h3 className="selfreg-active-idea-title">{idea.title}</h3>
                              <CopingMethodDetails
                                idea={toReflectionIdea(idea)}
                                showPauseTimer={idea.id === "pause" || idea.id === "light"}
                              />
                              {idea.id === "pause" && <GuidedPause />}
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
                              <button
                                className={`selfreg-try-button${selectedIdeaIds.includes(idea.id) ? " is-done" : ""}`}
                                type="button"
                                aria-pressed={selectedIdeaIds.includes(idea.id)}
                                onClick={() => setSelectedIdeaIds((current) => current.includes(idea.id)
                                  ? current.filter((id) => id !== idea.id)
                                  : [...current, idea.id])}
                                data-testid={`button-toggle-ai-idea-${idea.id}`}
                              >
                                {selectedIdeaIds.includes(idea.id)
                                  ? "Remove from AI reflection"
                                  : "Include in AI reflection"}
                              </button>
                                </>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    {group.id === "recommended" && (
                      <p className="selfreg-reflection-prompt" data-testid="text-recommended-reflection-prompt">
                        <span>How did these go for you? Continue to Step 4 to add a private diary reflection.</span>
                        <ArrowDown size={24} strokeWidth={2} aria-hidden="true" />
                      </p>
                    )}
                  </section>
                ))}
                <div className="selfreg-step-three-footer">
                  <span>Choose an idea or go on to Step 4.</span>
                  <button className="selfreg-primary-button" type="button" onClick={goToStepFour} data-testid="button-next-step-four">
                    Next to Step 4 <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
        <div className="selfreg-separate-ai-reflection" ref={aiReflectionRef} hidden={!hasExplored}>
          <AiReflectionPanel
            key={checkinVersion}
            selectedContexts={selectedMoments.map((id) => moments.find((moment) => moment.id === id)?.label ?? id)}
            selectedIdeas={ideas
              .filter((idea) => selectedIdeaIds.includes(idea.id))
              .map(({ id, title }) => ({ id, title }))}
            otherDetails=""
            feelings={feelings}
            trigger={trigger}
            onOpenRecords={onOpenRecords}
            onDiarySnapshotChange={setAiDiarySnapshot}
            requestLimits={requestLimits}
            requestLimitsError={requestLimitsError}
            refreshRequestLimits={refreshRequestLimits}
            diarySaveControls={hasExplored && (
              <div className="sr-ai-diary-save">
                {!showStepFour ? (
                  <button className="selfreg-step-back" type="button" onClick={goToStepFour}>Go to Step 4 to add a diary note</button>
                ) : null}
                  <>
                    <p>{diarySaveHint}</p>
                    {!diaryReflection.trim() && <p>Write your Step 4 diary note above before saving.</p>}
                    {diarySaveError && <p role="alert">{diarySaveError}</p>}
                    <button className="selfreg-primary-button" type="button" disabled={cannotSaveDiary}
                      onClick={() => void saveStepFourDiaryEntry()} data-testid="button-add-diary-after-ai">
                      <BookOpen size={16} /> {diarySaving ? "Saving…" : "Add to Diary"}
                    </button>
                  </>
              </div>
            )}
          />
        </div>
        {entryAdded && (
          <DiarySavedDialog onOpenDiary={onOpenDiary} onStartAgain={() => {
            startAgain();
            window.scrollTo({ top: 0, behavior: "instant" });
          }} />
        )}

        <footer className="selfreg-footer" id="care-note" data-testid="text-care-note">
          <div className="selfreg-footer-mark" aria-hidden="true"><span /></div>
          <div className="selfreg-footer-copy">
            <strong>A note on care</strong>
            <p>
              This app is for learning and reflection. It cannot tell you if you have a health condition or provide treatment. It cannot replace care from a mental-health professional.
              It cannot tell you why something feels hard. Its ideas are optional.
              If you may be in danger now, contact emergency services or a crisis service in your area.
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

function DiaryView({
  onOpenCheckin,
  onOpenRecords,
  onOpenPrivacy,
  preferences,
  onPreferenceChange,
}: {
  onOpenCheckin: () => void;
  onOpenRecords: () => void;
  onOpenPrivacy: () => void;
  preferences: DisplayPreferences;
  onPreferenceChange: (preference: keyof DisplayPreferences, enabled: boolean) => void;
}) {
  const { user, isLoaded: authLoaded } = useUser();
  const accountId = user?.id ?? null;
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [strategyOutcomeByEntry, setStrategyOutcomeByEntry] = useState<Record<string, StrategyOutcome>>({});
  const [browserEntriesToSync, setBrowserEntriesToSync] = useState<DiaryEntry[]>([]);
  const [syncDismissed, setSyncDismissed] = useState(false);
  const [syncingBrowserEntries, setSyncingBrowserEntries] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);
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
  const [restoring, setRestoring] = useState(false);
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [pendingRestore, setPendingRestore] = useState<{ fileName: string; entries: DiaryEntry[] } | null>(null);

  useEffect(() => {
    if (!authLoaded) return;
    let active = true;
    setLoading(true);
    setReadError("");
    setSaveError("");
    setEntries([]);
    setBrowserEntriesToSync([]);
    setSyncDismissed(false);
    setSyncError("");
    setEditingId(null);
    setDate(localDateString());
    setNote("");
    setExperiences([]);
    setOtherExperience("");
    setStrategies([]);
    setDeleteId(null);
    void (async () => {
      try {
        if (accountId) {
          const accountEntries = await listAccountDiaryEntries();
          let localEntries: DiaryEntry[] = [];
          try {
            localEntries = loadDiaryEntries();
          } catch (error) {
            if (active) setSyncError(error instanceof Error ? error.message : "Browser-only entries could not be checked for syncing.");
          }
          if (!active) return;
          setEntries(accountEntries);
          setBrowserEntriesToSync(localEntries);
          try {
            const decisions = JSON.parse(window.localStorage.getItem(DIARY_SYNC_DECISIONS_KEY) ?? "{}") as Record<string, string>;
            setSyncDismissed(decisions[accountId] === JSON.stringify(localEntries.map((entry) => entry.id).sort()));
          } catch {
            setSyncDismissed(false);
          }
        } else {
          const localEntries = loadDiaryEntries();
          if (!active) return;
          setEntries(localEntries);
        }
      } catch (error) {
        if (active) {
          setReadError(error instanceof Error ? error.message : "Your saved diary could not be read. Your data has not been changed.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [accountId, authLoaded, reloadVersion]);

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

  const rememberLocalSyncDecision = (decision: boolean) => {
    if (!accountId) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(DIARY_SYNC_DECISIONS_KEY) ?? "{}") as Record<string, string>;
      const fingerprint = decision ? JSON.stringify(browserEntriesToSync.map((entry) => entry.id).sort()) : "";
      window.localStorage.setItem(DIARY_SYNC_DECISIONS_KEY, JSON.stringify({ ...saved, [accountId]: fingerprint }));
    } catch {
      // The decision still applies for this view if browser storage is unavailable.
    }
  };

  const keepBrowserDiarySeparate = () => {
    rememberLocalSyncDecision(true);
    setSyncDismissed(true);
    setSyncError("");
  };

  const syncBrowserDiaryToAccount = async () => {
    if (!accountId || syncingBrowserEntries || browserEntriesToSync.length === 0) return;
    setSyncingBrowserEntries(true);
    setSyncError("");
    try {
      const accountEntries = await syncAccountDiaryEntries(browserEntriesToSync, "merge");
      setEntries(accountEntries);
      rememberLocalSyncDecision(true);
      setSyncDismissed(true);
      try {
        saveDiaryEntries([]);
        setBrowserEntriesToSync([]);
        setSyncError("Your browser diary entries were added to this account.");
      } catch {
        setSyncError("Your entries were added to this account, but the browser copy could not be cleared. Keep using this account to avoid duplicate local copies.");
      }
    } catch (error) {
      setSyncError(error instanceof Error
        ? error.message
        : "The entries were not synced. Your browser diary is unchanged.");
    } finally {
      setSyncingBrowserEntries(false);
    }
  };

  const saveEntry = async (event: FormEvent<HTMLFormElement>) => {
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
    setSaving(true);
    try {
      const timestamp = new Date().toISOString();
      const draft: DiaryEntryDraft = {
        date,
        note: cleanNote,
        experiences,
        otherExperience: cleanOther,
        strategies: savedStrategies,
      };
      if (editingId) {
        const existing = entries.find((entry) => entry.id === editingId);
        if (!existing) {
          setSaveError("This entry is no longer available in the loaded diary. Reload the diary before saving.");
          return;
        }
        if (accountId) {
          const updated = await updateAccountDiaryEntry(editingId, {
            ...draft,
            checkinSummary: existing.checkinSummary,
          });
          setEntries((current) => [updated, ...current.filter((entry) => entry.id !== editingId)]
            .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)));
        } else {
          const nextEntries = entries.map((entry) => entry.id === editingId ? {
            ...entry,
            ...draft,
            updatedAt: timestamp,
          } : entry);
          nextEntries.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
          saveDiaryEntries(nextEntries);
          setEntries(nextEntries);
        }
      } else {
        if (accountId) {
          const created = await createAccountDiaryEntry(draft);
          setEntries((current) => [created, ...current]
            .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)));
        } else {
          const nextEntries = [{
            ...draft,
            id: createDiaryId(),
            createdAt: timestamp,
            updatedAt: timestamp,
          }, ...entries];
          nextEntries.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
          saveDiaryEntries(nextEntries);
          setEntries(nextEntries);
        }
      }
      clearForm();
    } catch (error) {
      setSaveError(error instanceof Error && error.message
        ? `Your entry was not saved. ${error.message}`
        : "Your entry was not saved. Your current changes are still here.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async (entryId: string) => {
    setSaveError("");
    setDeletingId(entryId);
    try {
      if (accountId) {
        await deleteAccountDiaryEntry(entryId);
      } else {
        const nextEntries = entries.filter((entry) => entry.id !== entryId);
        saveDiaryEntries(nextEntries);
        setEntries(nextEntries);
      }
      const nextEntries = entries.filter((entry) => entry.id !== entryId);
      setEntries(nextEntries);
      setDeleteId(null);
      if (editingId === entryId) clearForm();
    } catch (error) {
      setSaveError(error instanceof Error && error.message
        ? `The entry was not deleted. ${error.message}`
        : "The entry was not deleted. Your diary is unchanged.");
    } finally {
      setDeletingId(null);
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

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    if (readError && (restoreMode === "merge" || accountId)) {
      setRestoreError("Stillroom could not read your diary. You can replace it with this backup, but you cannot add the entries to it.");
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
    setRestoring(true);
    try {
      let savedEntries = nextEntries;
      if (accountId) {
        savedEntries = await syncAccountDiaryEntries(pendingRestore.entries, restoreMode);
      } else {
        saveDiaryEntries(nextEntries);
      }
      setEntries(savedEntries);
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
    } finally {
      setRestoring(false);
    }
  };

  const describeExperience = (id: string) => diaryExperiences.find((item) => item.id === id)?.label ?? id;
  const matchingBackupCount = pendingRestore
    ? pendingRestore.entries.filter((backupEntry) => entries.some((entry) => entry.id === backupEntry.id)).length
    : 0;

  return (
    <main className={displayPageClass(preferences)} data-testid="page-stillroom-diary">
      <div className="selfreg-shell">
        <header className="selfreg-header">
          <a className="selfreg-brand" href="#diary-top" aria-label="Stillroom diary" data-testid="link-stillroom-home">
            <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
            <span>stillroom</span>
          </a>
          <div className="selfreg-header-note"><span className="selfreg-dot" />Your diary</div>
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
            <AccountControl />
          </nav>
        </header>
        <DisplayPreferencesControl preferences={preferences} onChange={onPreferenceChange} />
        <CareNotice />

        <section className="selfreg-intro diary-intro" id="diary-top" aria-labelledby="diary-title">
          <div className="selfreg-overline"><span className="selfreg-overline-line" />My diary</div>
          <div className="diary-intro-row">
            <div>
              <h1 id="diary-title">My diary</h1>
              <p className="selfreg-intro-copy">Write what happened. Add what you noticed or tried.</p>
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
          <p>{accountId
            ? <><strong>Saved to your account.</strong> Entries sync after you add or save them, so you can open them on another device. Your diary is not sent to AI. People with access to Stillroom’s database may be able to see entries.</>
            : <><strong>Saved in this browser only.</strong> Entries are not sent to Stillroom’s server or AI. Anyone who can use this browser profile may read them. Sign in to save new entries to your account. Clearing browser data may erase local entries.</>}</p>
        </section>

        {accountId && browserEntriesToSync.length > 0 && !syncDismissed && (
          <section className="diary-privacy" aria-label="Sync browser diary entries" data-testid="panel-diary-sync-local">
            <ShieldCheck size={19} aria-hidden="true" />
            <div>
              <p><strong>This browser has {browserEntriesToSync.length} saved {browserEntriesToSync.length === 1 ? "entry" : "entries"}.</strong> Add them to this account so they can sync across devices. Stillroom will not send these entries to AI. After a successful sync, it clears the browser copy to keep it from being shared with another account on this device.</p>
              {syncError && <p role="status" data-testid="status-diary-sync">{syncError}</p>}
              <div className="diary-form-footer">
                <button type="button" className="diary-text-button" onClick={keepBrowserDiarySeparate} data-testid="button-keep-diary-local">Keep them in this browser</button>
                <button type="button" className="selfreg-primary-button" onClick={() => void syncBrowserDiaryToAccount()} disabled={syncingBrowserEntries} data-testid="button-sync-diary">
                  {syncingBrowserEntries ? "Syncing…" : `Sync ${browserEntriesToSync.length} ${browserEntriesToSync.length === 1 ? "entry" : "entries"} to account`}
                </button>
              </div>
            </div>
          </section>
        )}
        {accountId && syncError && (syncDismissed || browserEntriesToSync.length === 0) && (
          <p className="selfreg-step-four-success" role="status" data-testid="status-diary-sync">{syncError}</p>
        )}

        {(readError || saveError) && (
          <div className="diary-error" role="alert" data-testid="status-diary-error">
            <AlertTriangle size={17} />
            <p>{readError || saveError}</p>
            {readError && <button type="button" onClick={() => setReloadVersion((version) => version + 1)} data-testid="button-retry-diary-load">Try loading again</button>}
          </div>
        )}

        <div className="diary-layout">
          <section className="diary-editor-card" id="diary-editor" aria-labelledby="diary-editor-title">
            <div className="diary-section-heading">
              <div>
                <span className="selfreg-step">{editingId ? "Edit entry" : "New entry"}</span>
                <h2 id="diary-editor-title">{editingId ? "Edit this entry" : "Write a diary entry"}</h2>
                <p>Write how it went, what you noticed, or what you tried. You can leave any part blank. Signed-in entries sync after you save.</p>
              </div>
              {editingId && <button type="button" className="diary-text-button" onClick={clearForm} data-testid="button-cancel-edit">Cancel edit</button>}
            </div>
            <form onSubmit={saveEntry} data-testid="form-diary-entry">
              <label className="diary-field-label" htmlFor="diary-date">Date</label>
              <div className="diary-date-field">
                <CalendarDays size={16} aria-hidden="true" />
                <input id="diary-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required data-testid="input-diary-date" />
              </div>

              <label className="diary-field-label" htmlFor="diary-note">How did it go? <span>optional</span></label>
              <textarea id="diary-note" className="diary-note-input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Write a few words about what you noticed or tried. Share only what you want to keep." rows={6} data-testid="input-diary-note" />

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
                <label className="diary-field-label diary-detail-label" htmlFor="diary-other-experience">More detail <span>optional</span></label>
                <input id="diary-other-experience" className="diary-text-input" value={otherExperience} onChange={(event) => setOtherExperience(event.target.value)} placeholder="Anything else you’d like to add" data-testid="input-diary-experience-detail" />
              </fieldset>
              <CategorySources />

              <div className="diary-strategies-heading">
                <div>
                  <span className="diary-field-label">Ideas you tried <span>optional</span></span>
                  <p>Write what you tried. You can change how it went later.</p>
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
                <button type="submit" className="selfreg-primary-button diary-save-button" disabled={Boolean(readError || loading || saving)} data-testid="button-save-diary-entry">
                  <Save size={15} /> {saving ? "Saving…" : editingId ? "Save changes" : "Save entry"}
                </button>
              </div>
            </form>
          </section>

          <section className="diary-entries-section" aria-labelledby="entries-heading">
            <div className="diary-entries-heading">
              <div>
                <span className="selfreg-step">Your diary</span>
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
                <p>The backup file is saved to this device. Anyone who can use this device may be able to open it.</p>
                <span className="sr-only" role="status" aria-live="polite" data-testid="status-diary-export">{exportMessage}</span>
              </div>
            )}
            {!loading && (
              <div className="diary-restore-tools" data-testid="panel-diary-restore">
                <div className="diary-restore-heading">
                  <div>
                    <strong>Use a backup</strong>
                    <p>Choose a Stillroom backup file. Signed-in users can add it to their account; otherwise, it stays in this browser.</p>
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
                {readError && <p className="diary-restore-warning">Stillroom cannot read your current diary. You can replace it with a good backup, but you cannot merge entries.</p>}
                {restoreError && <p className="diary-restore-error" role="alert" data-testid="status-diary-restore-error">{restoreError}</p>}
                {pendingRestore && (
                  <div className="diary-restore-review" data-testid="panel-diary-restore-review">
                    <p><strong>{pendingRestore.fileName}</strong> contains {pendingRestore.entries.length} {pendingRestore.entries.length === 1 ? "entry" : "entries"}.</p>
                    <p>
                      {readError
                        ? "Stillroom cannot read your current diary."
                        : restoreMode === "replace"
                          ? `This will remove your ${entries.length} current ${entries.length === 1 ? "entry" : "entries"} and use only the backup.`
                          : matchingBackupCount > 0
                            ? `Merging keeps current entries and adds new ones from the backup. ${matchingBackupCount} ${matchingBackupCount === 1 ? "matching entry stays" : "matching entries stay"} as they are.`
                            : "Merging keeps current entries and adds new ones from the backup."}
                    </p>
                    <fieldset>
                      <legend>How should the backup be used?</legend>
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
                        Add new entries and keep the entries already here.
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
                        Replace this diary with the backup.
                      </label>
                    </fieldset>
                    <button
                      type="button"
                      className="diary-restore-confirm"
                      onClick={() => void confirmRestore()}
                      disabled={restoring}
                      data-testid="button-confirm-diary-restore"
                    >
                      {restoring ? "Restoring…" : restoreMode === "replace" ? "Replace diary" : "Merge entries"}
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
                      <strong>Your diary has not changed</strong>
                <p>Stillroom could not read your saved diary, so it did not change it. Try again before you edit or restore entries.</p>
              </div>
            ) : entries.length === 0 ? (
              <div className="diary-empty-state" data-testid="state-diary-empty">
                <div className="diary-empty-illustration" aria-hidden="true"><span /><span /><span /></div>
                <span className="selfreg-step">No entries yet</span>
                <h3>Start with a note.</h3>
                <p>Write a note, something you noticed, or an idea you want to remember.</p>
                <span className="diary-empty-rule" />
              </div>
            ) : (
              <div className="diary-entry-list" data-testid="list-diary-entries">
                {entries.map((entry) => {
                  const firstRecordedOutcome = strategyOutcomes.find((outcome) =>
                    entry.strategies.some((strategy) =>
                      strategy.outcome === outcome.id && strategy.text.trim().length > 0,
                    ),
                  )?.id ?? "worked";
                  const activeOutcome = strategyOutcomeByEntry[entry.id] ?? firstRecordedOutcome;
                  const activeOutcomeLabel = strategyOutcomes.find((outcome) => outcome.id === activeOutcome)?.label ?? "Worked for me";
                  const strategiesForOutcome = entry.strategies.filter((strategy) =>
                    strategy.outcome === activeOutcome && strategy.text.trim().length > 0,
                  );
                  return (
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
                        <span>Delete this entry? You cannot undo this.</span>
                        <button type="button" onClick={() => void confirmDelete(entry.id)} disabled={deletingId === entry.id} data-testid={`button-confirm-delete-${entry.id}`}>
                          {deletingId === entry.id ? "Deleting…" : "Delete"}
                        </button>
                        <button type="button" onClick={() => setDeleteId(null)} data-testid={`button-cancel-delete-${entry.id}`}>Keep it</button>
                      </div>
                    )}
                    {entry.note && <p className="diary-entry-note" data-testid={`text-entry-note-${entry.id}`}>{entry.note}</p>}
                    {entry.checkinSummary && (
                      <details className="sr-diary-checkin-summary" data-testid={`details-entry-checkin-${entry.id}`}>
                        <summary>Saved check-in and optional AI response</summary>
                        <div className="diary-checkin-content">
                          {parseDiaryCheckinSummary(entry.checkinSummary).map((section, sectionIndex) => (
                            <section className="diary-checkin-section" key={`${section.title}-${sectionIndex}`}>
                              <h4>{section.title}</h4>
                              <div className="diary-checkin-blocks">
                                {section.blocks.map((block, blockIndex) => {
                                  const key = `${sectionIndex}-${blockIndex}`;
                                  if (block.type === "source") {
                                    return block.href
                                      ? (
                                        <p className="diary-checkin-source" key={key}>
                                          <a
                                            href={block.href}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            data-testid={`link-diary-source-${entry.id}-${key}`}
                                          >
                                            {block.label}<span className="sr-only"> (opens in a new tab)</span>
                                          </a>
                                        </p>
                                      )
                                      : <p className="diary-checkin-source" key={key}>{block.label}</p>;
                                  }
                                  if (block.type === "field") {
                                    return <p className="diary-checkin-field" key={key}><strong>{block.label}:</strong> {block.text}</p>;
                                  }
                                  if (block.type === "note") {
                                    return <p className="diary-checkin-note" key={key}><strong>{block.label}:</strong> {block.text}</p>;
                                  }
                                  if (block.type === "bullet") {
                                    return <p className="diary-checkin-bullet" key={key}><span aria-hidden="true">•</span>{block.text}</p>;
                                  }
                                  return <p className="diary-checkin-paragraph" key={key}>{block.text}</p>;
                                })}
                              </div>
                            </section>
                          ))}
                        </div>
                      </details>
                    )}
                    {(entry.experiences.length > 0 || entry.otherExperience) && (
                      <div className="diary-entry-experiences" data-testid={`list-entry-experiences-${entry.id}`}>
                        {entry.experiences.map((id) => <span key={id}>{describeExperience(id)}</span>)}
                        {entry.otherExperience && <p>{entry.otherExperience}</p>}
                      </div>
                    )}
                    {entry.strategies.some((strategy) => strategy.text.trim().length > 0) && (
                      <div className="diary-entry-outcome-sections" data-testid={`sections-entry-strategies-${entry.id}`}>
                        <div className="diary-entry-outcome-tabs" role="group" aria-label={`Strategy outcome sections for ${displayDate(entry.date)}`}>
                          {strategyOutcomes.map((outcome) => {
                            const count = entry.strategies.filter((strategy) =>
                              strategy.outcome === outcome.id && strategy.text.trim().length > 0,
                            ).length;
                            const tabLabel = outcome.id === "worked"
                              ? "Worked"
                              : outcome.id === "did-not-work"
                                ? "Didn't work"
                                : "Not tested";
                            return (
                              <button
                                className="diary-entry-outcome-tab"
                                type="button"
                                aria-pressed={activeOutcome === outcome.id}
                                aria-controls={`entry-outcome-panel-${entry.id}`}
                                onClick={() => setStrategyOutcomeByEntry((current) => ({ ...current, [entry.id]: outcome.id }))}
                                key={outcome.id}
                                data-testid={`button-entry-outcome-${entry.id}-${outcome.id}`}
                              >
                                {tabLabel}<span>{count}</span>
                              </button>
                            );
                          })}
                        </div>
                        <section
                          className="diary-entry-outcome-content"
                          id={`entry-outcome-panel-${entry.id}`}
                          aria-label={activeOutcomeLabel}
                          data-testid={`panel-entry-outcome-${entry.id}-${activeOutcome}`}
                        >
                          <h4>{activeOutcomeLabel}</h4>
                          {strategiesForOutcome.length > 0 ? (
                            <ul className="diary-entry-strategies">
                              {strategiesForOutcome.map((strategy) => <li key={strategy.id}>{strategy.text}</li>)}
                            </ul>
                          ) : (
                            <p className="diary-entry-outcome-empty">
                              {activeOutcome === "not-tested"
                                ? "No strategies are marked as not tested yet."
                                : `No strategies are marked “${activeOutcomeLabel}” yet.`}
                            </p>
                          )}
                        </section>
                      </div>
                    )}
                    <span className="diary-updated">Updated {new Date(entry.updatedAt).toLocaleDateString()}</span>
                  </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <footer className="selfreg-footer" data-testid="text-care-note">
          <div className="selfreg-footer-mark" aria-hidden="true"><span /></div>
          <div className="selfreg-footer-copy">
            <strong>A note on care</strong>
            <p>This app is for learning and reflection. It cannot tell you if you have a health condition or provide treatment. It cannot replace care from a mental-health professional. If you may be in danger now, contact emergency services or a crisis service in your area.</p>
          </div>
          <span className="selfreg-footer-signoff">Go gently.</span>
        </footer>
      </div>
    </main>
  );
}

function RecordsView({
  onOpenCheckin,
  onOpenDiary,
  onOpenPrivacy,
  preferences,
  onPreferenceChange,
}: {
  onOpenCheckin: () => void;
  onOpenDiary: () => void;
  onOpenPrivacy: () => void;
  preferences: DisplayPreferences;
  onPreferenceChange: (preference: keyof DisplayPreferences, enabled: boolean) => void;
}) {
  const [records, setRecords] = useState<AiRecord[]>([]);
  const [recordRequestLimits, setRecordRequestLimits] = useState<RequestLimitCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recordToDelete, setRecordToDelete] = useState<number | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const { user, isLoaded: authLoaded } = useUser();
  const accountId = user?.id;

  useEffect(() => {
    if (!authLoaded) return;
    let active = true;
    setLoading(true);
    setError("");
    fetch("/api/stillroom/records", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("AI records could not be loaded. Please try again.");
        return response.json() as Promise<{
          records: AiRecord[];
          stepThreeRemainingRequests: number;
          reflectionRemainingRequests: number;
          hourlyLimitPerTool: number;
        }>;
      })
      .then((data) => {
        if (!active) return;
        setRecords(data.records);
        setRecordRequestLimits({
          stepThreeRemainingRequests: data.stepThreeRemainingRequests,
          reflectionRemainingRequests: data.reflectionRemainingRequests,
          hourlyLimitPerTool: data.hourlyLimitPerTool,
        });
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "AI records could not be loaded. Please try again.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [accountId, authLoaded, refreshVersion]);

  const deleteRecord = async (id: number) => {
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(`/api/stillroom/records/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error ?? "This AI record could not be deleted. Please try again.");
      }
      setRecordToDelete(null);
      setRefreshVersion((version) => version + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "This AI record could not be deleted. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  const deleteAllRecords = async () => {
    setDeleting(true);
    setError("");
    try {
      const response = await fetch("/api/stillroom/records", { method: "DELETE" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error ?? "Your AI records could not be deleted. Please try again.");
      }
      setConfirmDeleteAll(false);
      setRefreshVersion((version) => version + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Your AI records could not be deleted. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  const downloadAiRecords = async () => {
    setExporting(true);
    setError("");
    setExportMessage("");
    try {
      const response = await fetch("/api/stillroom/records/export", { cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error ?? "Your AI records could not be downloaded. Please try again.");
      }
      const file = await response.blob();
      const objectUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `stillroom-ai-records-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setExportMessage("Your AI records download has started.");
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Your AI records could not be downloaded. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  const readableInput = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as {
        narrative?: string;
        otherDetails?: string;
        feelings?: string;
        trigger?: string;
        contexts?: string[];
        purpose?: "step_three_suggestions" | "reflection";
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
        parsed.purpose === "step_three_suggestions"
          ? "Purpose: Step 3 AI summary"
          : parsed.purpose === "reflection" ? "Purpose: separate AI reflection" : "",
        parsed.narrative,
        parsed.otherDetails ? `Other things: ${parsed.otherDetails}` : "",
        parsed.feelings ? `Feelings: ${parsed.feelings}` : "",
        parsed.trigger ? `What may have started it: ${parsed.trigger}` : "",
        parsed.contexts?.length ? `Check-in themes: ${parsed.contexts.join(", ")}` : "",
        selectedStrategyLines.length ? `Step 3 ideas:\n${selectedStrategyLines.join("\n")}` : "",
      ].filter(Boolean).join("\n\n");
    } catch {
      return raw;
    }
  };

  return (
    <main className={displayPageClass(preferences)} data-testid="page-ai-records">
      <div className="selfreg-shell">
        <header className="selfreg-header">
          <a className="selfreg-brand" href="#records-top" aria-label="Stillroom AI records">
            <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
            <span>stillroom</span>
          </a>
          <div className="selfreg-header-note" data-testid="text-ai-request-limits">
            <span className="selfreg-dot" />
            {recordRequestLimits
              ? `Step 3: ${recordRequestLimits.stepThreeRemainingRequests} of ${recordRequestLimits.hourlyLimitPerTool} left · Reflection: ${recordRequestLimits.reflectionRemainingRequests} of ${recordRequestLimits.hourlyLimitPerTool} left this hour`
              : "Loading AI request limits…"}
          </div>
          <nav className="selfreg-header-actions" aria-label="Main navigation">
            <button className="selfreg-nav-button" type="button" onClick={onOpenCheckin} data-testid="nav-checkin"><span>Check-in</span></button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenDiary} data-testid="nav-diary"><BookOpen size={15} /><span>My diary</span></button>
            <button className="selfreg-nav-button" type="button" onClick={onOpenPrivacy} aria-haspopup="dialog" aria-label="Privacy and data information" title="Privacy & data" data-testid="nav-privacy">
              <ShieldCheck size={14} /><span>Privacy</span>
            </button>
            <AccountControl />
          </nav>
        </header>
        <DisplayPreferencesControl preferences={preferences} onChange={onPreferenceChange} />
        <CareNotice />
        <section className="selfreg-intro diary-intro" id="records-top">
          <div className="selfreg-overline"><span className="selfreg-overline-line" />AI records</div>
          <h1 id="records-title">Your AI records</h1>
          <p className="selfreg-intro-copy">{accountId
            ? "These records belong to your account. Sign in on another device to access them there."
            : "These records are from this browser. Sign in to connect this browser’s records to your account."}</p>
        </section>
        <section className="sr-ai-quota-summary" aria-label="AI turns left" data-testid="panel-ai-turn-counts">
          {recordRequestLimits ? (
            <>
              <div>
                <strong>Step 3 AI summary</strong>
                <span>{recordRequestLimits.stepThreeRemainingRequests}/{recordRequestLimits.hourlyLimitPerTool} turns left</span>
              </div>
              <div>
                <strong>AI reflection</strong>
                <span>{recordRequestLimits.reflectionRemainingRequests}/{recordRequestLimits.hourlyLimitPerTool} turns left</span>
              </div>
              <p>Each tool has a separate hourly limit. All five turns return when its timer ends.</p>
            </>
          ) : (
            <p>Loading AI turns…</p>
          )}
        </section>
        <section className="sr-records-privacy" role="note" data-testid="notice-records-privacy">
          <ShieldCheck size={18} />
          <p><strong>{accountId ? "These records are linked to your account." : "These records are linked to this browser."}</strong> Stillroom saves each AI request, reply, and date. {accountId
            ? "Only this signed-in account can load its records in the app. Delete one record or clear all account records here."
            : "When you sign in, this browser’s unclaimed records are linked to your account. Sign in to manage or delete account records."} Clearing browser cookies does not delete saved records. {accountId ? "Your diary is also saved to your account." : "Your diary stays in this browser until you choose to sync it to an account."}</p>
        </section>
        {accountId && (
          <section className="sr-records-bulk-delete" aria-label="Download or delete account AI records">
            <div className="sr-records-export">
              <button type="button" onClick={() => void downloadAiRecords()} disabled={exporting || deleting} data-testid="button-export-ai-records">
                <Download size={15} /> {exporting ? "Preparing download…" : "Download my AI records"}
              </button>
              <p>The JSON file includes your saved requests and replies and may contain sensitive information. Keep it somewhere private.</p>
            </div>
            {confirmDeleteAll ? (
              <div className="sr-records-delete-confirm" role="group" aria-label="Confirm deletion of all account AI records">
                <p>This permanently deletes all AI records linked to your account from Stillroom. Your diary is not affected.</p>
                <button type="button" onClick={deleteAllRecords} disabled={deleting} data-testid="button-confirm-delete-all-records">
                  {deleting ? "Deleting…" : "Delete all records"}
                </button>
                <button type="button" onClick={() => setConfirmDeleteAll(false)} disabled={deleting} data-testid="button-cancel-delete-all-records">Keep records</button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDeleteAll(true)} data-testid="button-delete-all-records">
                <Trash2 size={15} /> Delete all my AI records
              </button>
            )}
          </section>
        )}
        <span className="sr-only" role="status" aria-live="polite" data-testid="status-ai-records-export">{exportMessage}</span>
        {error && <div className="diary-error" role="alert" data-testid="status-records-error"><AlertTriangle size={17} /><p>{error}</p></div>}
        {loading ? (
          <div className="diary-loading" aria-label="Loading AI records"><span /><span /><span /></div>
        ) : records.length === 0 ? (
          <div className="sr-records-empty">No AI records yet. Your request and the AI reply will show here after you use AI.</div>
        ) : (
          <section className="sr-records-list" aria-labelledby="records-title" data-testid="list-ai-records">
            {records.map((record) => {
              const output = record.output;
              const reflection = "summary" in output ? output : null;
              const failure = "message" in output ? output.message : null;
              let isStepThreeSummary = false;
              try {
                isStepThreeSummary =
                  (JSON.parse(record.input) as { purpose?: unknown }).purpose === "step_three_suggestions";
              } catch {
                // Older or malformed record inputs are displayed as ordinary AI reflections.
              }
              return (
                <article className="sr-record-card" key={record.id} data-testid={`card-ai-record-${record.id}`}>
                  <div className="sr-record-topline">
                      <span className={record.isSample ? "sr-record-sample" : "sr-record-session"}>
                      {record.isSample ? "Made-up example" : `Your record · ${record.status}`}
                    </span>
                    <time dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString()}</time>
                    {accountId && !record.isSample && (
                      <button type="button" className="sr-record-delete" onClick={() => setRecordToDelete(recordToDelete === record.id ? null : record.id)} disabled={deleting} aria-label={`Delete AI record from ${new Date(record.createdAt).toLocaleString()}`} data-testid={`button-delete-ai-record-${record.id}`}>
                        <Trash2 size={15} /> Delete
                      </button>
                    )}
                  </div>
                  {recordToDelete === record.id && (
                    <div className="sr-record-delete-confirm" role="group" aria-label="Confirm AI record deletion" data-testid={`confirm-delete-ai-record-${record.id}`}>
                      <p>Delete this saved request and reply from Stillroom? This cannot be undone.</p>
                      <button type="button" onClick={() => void deleteRecord(record.id)} disabled={deleting} data-testid={`button-confirm-delete-ai-record-${record.id}`}>
                        {deleting ? "Deleting…" : "Delete record"}
                      </button>
                      <button type="button" onClick={() => setRecordToDelete(null)} disabled={deleting} data-testid={`button-cancel-delete-ai-record-${record.id}`}>Keep it</button>
                    </div>
                  )}
                  <div className="sr-record-section"><strong>You sent</strong><p>{readableInput(record.input)}</p></div>
                  <div className="sr-record-section">
                    <strong>AI reply</strong>
                    {reflection ? (
                      <>
                        <p>{isStepThreeSummary && !reflection.summary
                          ? "No summary was saved for this earlier request."
                          : reflection.summary}</p>
                        {reflection.ideas.map((idea, index) => (
                          <div className="sr-record-idea" key={`${idea.title}-${index}`}>
                            <b>{idea.title}</b>
                            <CopingMethodDetails idea={idea} />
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
          <div className="selfreg-footer-copy"><strong>About AI replies</strong><p>AI replies are drafts. This app cannot diagnose or treat health conditions or replace mental-health care.</p></div>
          <span className="selfreg-footer-signoff">Go gently.</span>
        </footer>
      </div>
    </main>
  );
}

function StillroomExperience() {
  const [view, setView] = useState<"checkin" | "diary" | "records">("checkin");
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [preferences, setPreferences] = useState<DisplayPreferences>(readDisplayPreferences);
  useEffect(() => {
    try {
      localStorage.setItem(DISPLAY_PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      // Keep the current selection for this visit when browser storage is unavailable.
    }
  }, [preferences]);
  const changePreference = (preference: keyof DisplayPreferences, enabled: boolean) => {
    setPreferences((current) => ({ ...current, [preference]: enabled }));
  };
  const openCheckin = () => setView("checkin");
  const openDiary = () => setView("diary");
  const openRecords = () => setView("records");
  const openPrivacy = () => setPrivacyOpen(true);
  return (
    <>
      {view === "records"
        ? <RecordsView onOpenCheckin={openCheckin} onOpenDiary={openDiary} onOpenPrivacy={openPrivacy} preferences={preferences} onPreferenceChange={changePreference} />
        : view === "checkin"
          ? <StillroomCheckin onOpenDiary={openDiary} onOpenRecords={openRecords} onOpenPrivacy={openPrivacy} preferences={preferences} onPreferenceChange={changePreference} />
          : <DiaryView onOpenCheckin={openCheckin} onOpenRecords={openRecords} onOpenPrivacy={openPrivacy} preferences={preferences} onPreferenceChange={changePreference} />}
      {privacyOpen && <PrivacyDataDialog onClose={() => setPrivacyOpen(false)} largerText={preferences.largerText} />}
    </>
  );
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "#315f50",
    colorForeground: "#243d38",
    colorMutedForeground: "#526b60",
    colorDanger: "#9a342b",
    colorBackground: "#fbfaf5",
    colorInput: "#ffffff",
    colorInputForeground: "#243d38",
    colorNeutral: "#243d38",
    fontFamily: '"DM Sans", sans-serif',
    borderRadius: "0.45rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-[#fbfaf5] rounded-xl w-[440px] max-w-full overflow-hidden",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-[#243d38] font-semibold",
    headerSubtitle: "text-[#526b60]",
    socialButtonsBlockButtonText: "text-[#243d38] font-medium",
    formFieldLabel: "text-[#243d38] font-medium",
    footerActionLink: "text-[#315f50] font-semibold",
    footerActionText: "text-[#526b60]",
    dividerText: "text-[#526b60]",
    identityPreviewEditButton: "text-[#315f50]",
    formFieldSuccessText: "text-[#315f50]",
    alertText: "text-[#762f25]",
    logoBox: "mb-2",
    logoImage: "max-h-9",
    socialButtonsBlockButton: "border-[#a5b2a7]",
    formButtonPrimary: "bg-[#315f50] hover:bg-[#284c41] text-white",
    formFieldInput: "border-[#a5b2a7] text-[#243d38]",
    footerAction: "text-[#526b60]",
    dividerLine: "bg-[#dedfd3]",
    alert: "border-[#a84331] bg-[#fff3ef]",
    otpCodeFieldInput: "border-[#7e8d80] text-[#243d38]",
    formFieldRow: "text-[#243d38]",
    main: "text-[#243d38]",
  },
};

function SignInPage() {
  return (
    <main className="sr-auth-page">
      <a className="selfreg-brand sr-auth-brand" href={basePath || "/"} aria-label="Stillroom home">
        <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
        <span>stillroom</span>
      </a>
      <h1>Sign in to see your AI records</h1>
      <p className="sr-auth-explainer">Sign in to save your diary and access your AI records on other devices.</p>
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} appearance={clerkAppearance} />
    </main>
  );
}

function SignUpPage() {
  return (
    <main className="sr-auth-page">
      <a className="selfreg-brand sr-auth-brand" href={basePath || "/"} aria-label="Stillroom home">
        <span className="selfreg-brand-mark" aria-hidden="true"><span /><span /><span /></span>
        <span>stillroom</span>
      </a>
      <h1>Create a Stillroom account</h1>
      <p className="sr-auth-explainer">Your diary and AI records can follow your account across devices.</p>
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} appearance={clerkAppearance} />
    </main>
  );
}

function PublicHomeRoute() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <StillroomExperience />;
  return isSignedIn ? <Redirect to="/user-portal" /> : <StillroomExperience />;
}

function UserPortalRoute() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <StillroomExperience />;
  return isSignedIn ? <StillroomExperience /> : <Redirect to="/" />;
}

function ClerkAppRouter() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "Welcome back",
            subtitle: "Sign in to access your AI records",
          },
        },
        signUp: {
          start: {
            title: "Create your account",
            subtitle: "Access your AI records across devices",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <Switch>
        <Route path="/" component={PublicHomeRoute} />
        <Route path="/user-portal" component={UserPortalRoute} />
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
      </Switch>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkAppRouter />
    </WouterRouter>
  );
}

export default App;
