import { useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Headphones,
  Leaf,
  MessageCircle,
  Minus,
  Pause,
  RotateCcw,
  Sun,
  Volume2,
  Wind,
  X,
} from "lucide-react";
import "./SelfRegulationCheckin.css";

type Moment = {
  id: string;
  label: string;
  note: string;
  icon: typeof Volume2;
};

type Idea = {
  id: string;
  title: string;
  summary: string;
  detail: string;
  icon: typeof Volume2;
  tag: string;
};

const moments: Moment[] = [
  {
    id: "noise",
    label: "A lot of sound",
    note: "Many voices, traffic, music, or alerts",
    icon: Volume2,
  },
  {
    id: "bright",
    label: "Bright or busy surroundings",
    note: "Strong light, movement, or visual clutter",
    icon: Sun,
  },
  {
    id: "social",
    label: "Lots of social time",
    note: "Conversation, company, or expectations",
    icon: MessageCircle,
  },
  {
    id: "switching",
    label: "Many things changing",
    note: "Plans, tasks, or attention shifting around",
    icon: ArrowDownRight,
  },
  {
    id: "body",
    label: "Hard to find a comfortable pace",
    note: "You might want a little room to pause",
    icon: Wind,
  },
];

const ideas: Idea[] = [
  {
    id: "input",
    title: "Turn down one thing",
    summary: "Choose a single source of input to soften, if you can.",
    detail:
      "You could lower a device's volume, step away from one screen, or move to a quieter spot. One small adjustment is enough; you can leave everything as it is, too.",
    icon: Headphones,
    tag: "A small environment shift",
  },
  {
    id: "pause",
    title: "Take a brief pause",
    summary: "Let the next minute be a little less full.",
    detail:
      "If it suits you, pause between tasks or sit somewhere comfortable for a moment. There is no need to count, breathe in a certain way, or make the pause look a particular way.",
    icon: Pause,
    tag: "Low effort",
  },
  {
    id: "ground",
    title: "Notice something neutral",
    summary: "Rest your attention on an ordinary detail nearby.",
    detail:
      "You might notice the shape of a table, a steady color, or the feeling of your feet supported by the floor. This is optional. If it does not feel comfortable, skip it and choose another idea.",
    icon: Leaf,
    tag: "Optional, at your pace",
  },
  {
    id: "support",
    title: "Reach out to someone you trust",
    summary: "A little company or practical help may be welcome.",
    detail:
      "If you want, send a simple message such as “Could you sit with me for a bit?” or “Can we make this quieter?” You do not need to explain more than feels right.",
    icon: MessageCircle,
    tag: "Connection",
  },
];

export default function SelfRegulationCheckin() {
  const [selectedMoments, setSelectedMoments] = useState<string[]>([]);
  const [hasExplored, setHasExplored] = useState(false);
  const [chosenIdea, setChosenIdea] = useState<string | null>(null);
  const [ideaDone, setIdeaDone] = useState(false);

  const toggleMoment = (id: string) => {
    setSelectedMoments((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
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
    setHasExplored(false);
    setChosenIdea(null);
    setIdeaDone(false);
  };

  const activeIdea = ideas.find((idea) => idea.id === chosenIdea);

  return (
    <main className="selfreg-page">
      <div className="selfreg-shell">
        <header className="selfreg-header">
          <a className="selfreg-brand" href="#check-in" aria-label="Stillroom home">
            <span className="selfreg-brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>stillroom</span>
          </a>
          <div className="selfreg-header-note">
            <span className="selfreg-dot" />
            A quiet moment, just for you
          </div>
          <button className="selfreg-help-link" type="button" onClick={() => document.getElementById("care-note")?.scrollIntoView({ behavior: "smooth" })}>
            <CircleHelp size={16} strokeWidth={1.7} />
            <span>About this tool</span>
          </button>
        </header>

        <section className="selfreg-intro" id="check-in" aria-labelledby="page-title">
          <div className="selfreg-overline">
            <span className="selfreg-overline-line" />
            A gentle check-in
          </div>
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

            <div className="selfreg-moment-list" role="group" aria-label="Everyday experiences and surroundings">
              {moments.map((moment) => {
                const Icon = moment.icon;
                const selected = selectedMoments.includes(moment.id);
                return (
                  <button
                    className={`selfreg-moment${selected ? " is-selected" : ""}`}
                    key={moment.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleMoment(moment.id)}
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

            <div className="selfreg-checkin-bottom">
              <span className="selfreg-selection-count" aria-live="polite">
                {selectedMoments.length
                  ? `${selectedMoments.length} ${selectedMoments.length === 1 ? "thing" : "things"} noticed`
                  : "You can also simply continue"}
              </span>
              <button className="selfreg-primary-button" type="button" onClick={exploreIdeas}>
                {hasExplored ? "See ideas again" : "Show me a few ideas"}
                <ArrowRight size={16} />
              </button>
            </div>
          </section>

          <section className={`selfreg-ideas-panel${hasExplored ? " is-open" : ""}`} aria-labelledby="ideas-heading" aria-live="polite">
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
                    <p>Just possibilities. Take what fits and leave the rest.</p>
                  </div>
                  <button className="selfreg-icon-button" type="button" onClick={startAgain} aria-label="Start a fresh check-in">
                    <RotateCcw size={17} />
                  </button>
                </div>
                <div className="selfreg-idea-list">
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
                  <div className="selfreg-idea-detail">
                    <div className="selfreg-detail-top">
                      <span>{activeIdea.tag}</span>
                      <button type="button" onClick={() => { setChosenIdea(null); setIdeaDone(false); }} aria-label="Close idea details">
                        <X size={16} />
                      </button>
                    </div>
                    <p>{activeIdea.detail}</p>
                    {activeIdea.id === "ground" && (
                      <div className="selfreg-skip-note">
                        <Minus size={14} />
                        Not for you? Skip it or choose another idea.
                      </div>
                    )}
                    <button className={`selfreg-try-button${ideaDone ? " is-done" : ""}`} type="button" onClick={() => setIdeaDone((done) => !done)}>
                      {ideaDone ? <><CheckCircle2 size={17} /> I’ve chosen this for now</> : <>This feels doable <ArrowRight size={16} /></>}
                    </button>
                  </div>
                )}
                {!activeIdea && (
                  <p className="selfreg-ideas-footnote">You can change your selections any time. Nothing is being measured.</p>
                )}
              </div>
            )}
          </section>
        </div>

        <footer className="selfreg-footer" id="care-note">
          <div className="selfreg-footer-mark"><span /></div>
          <div className="selfreg-footer-copy">
            <strong>A note on care</strong>
            <p>Stillroom is for general learning and reflection. It does not diagnose or treat, and is not a substitute for professional mental-health care. If you’re in immediate danger, contact local emergency services or a crisis support service where you are.</p>
          </div>
          <span className="selfreg-footer-signoff">Go gently.</span>
        </footer>
      </div>
    </main>
  );
}
