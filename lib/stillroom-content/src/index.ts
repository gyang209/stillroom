export type CopingIdeaId =
  | "input" | "pause" | "ground" | "support" | "one_task"
  | "sound" | "conversation" | "light" | "touch" | "smell" | "breath" | "journal";

export type ModelStrategyId =
  | "one_input" | "pause" | "grounding" | "ask_support" | "one_task"
  | "sound" | "conversation" | "light" | "touch" | "smell" | "breath" | "journal";

export type CopingIdea = {
  id: CopingIdeaId;
  modelId: ModelStrategyId;
  title: string;
  summary: string;
  steps: string[];
  safetyNote: string;
  evidenceLabel: string;
  evidenceNote: string;
  sources: { label: string; url: string }[];
  reviewedOn: string;
  legacy?: boolean;
};

const directToText = (url: string, text: string) => `${url}#:~:text=${encodeURIComponent(text)}`;
const sensoryStrategiesUrl = "https://www.inclusivespace.co.uk/autism/strategies-for-supporting-sensory-processing-needs/";
const sensoryHearingSource = {
  label: "Leicestershire Partnership NHS Trust: Hearing — reducing background noise",
  url: `${sensoryStrategiesUrl}#accordion-item-2`,
};
const sensoryVisionSource = {
  label: "Leicestershire Partnership NHS Trust: Vision — reducing bright lighting",
  url: `${sensoryStrategiesUrl}#accordion-item-1`,
};
const sensorySmellSource = {
  label: "Leicestershire Partnership NHS Trust: Smell — unscented products and ventilation",
  url: `${sensoryStrategiesUrl}#accordion-item-3`,
};
const sensoryTouchSource = {
  label: "Leicestershire Partnership NHS Trust: Touch — comfort and personal space",
  url: `${sensoryStrategiesUrl}#accordion-item-5`,
};
const rotherhamSoundSource = {
  label: "Rotherham NHS: Sound sensitivity — earplug guidance",
  url: directToText(
    "https://www.therotherhamft.nhs.uk/patients-and-visitors/patient-information/hyperacusis-sound-sensitivity",
    "wearing ear plugs or ear defenders in situations that are not industrially noisy",
  ),
};
const auditoryProcessingSource = {
  label: "NHS: APD — help with listening",
  url: "https://www.nhs.uk/conditions/auditory-processing-disorder/#self-care",
};
const whoGroundingSource = {
  label: "WHO: Grounding — refocus (PDF viewer p. 41; printed p. 39)",
  url: "https://cdn.who.int/media/docs/default-source/thailand/doing-what-matters-in-times-of-stress-eng.pdf?sfvrsn=d166ad74_1#page=41",
};
const whoBreathingSafetySource = {
  label: "WHO: Grounding — breathing too hard can feel panicky (PDF viewer p. 48; printed p. 46)",
  url: "https://cdn.who.int/media/docs/default-source/thailand/doing-what-matters-in-times-of-stress-eng.pdf?sfvrsn=d166ad74_1#page=48",
};
const stressUrl = "https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/stress/";
const stressSmallTargetsSource = {
  label: "NHS: Stress — set small, achievable targets",
  url: directToText(stressUrl, "set small targets you can easily achieve"),
};
const stressTalkSource = {
  label: "NHS: Stress — talk about your feelings",
  url: directToText(stressUrl, "try talking about your feelings to a friend"),
};
const nhsBreathingSource = {
  label: "NHS: Breathing — let your breath flow without forcing it",
  url: directToText(
    "https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/",
    "Let your breath flow as deep down into your belly as is comfortable, without forcing it",
  ),
};
const groundingEvidenceSource = {
  label: "WHO: Grounding — refocus (PDF viewer p. 41; printed p. 39)",
  url: whoGroundingSource.url,
};
const breathworkReviewSource = {
  label: "Scientific Reports: Breathwork meta-analysis — stress results and evidence limits",
  url: directToText(
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC9828383/",
    "small-to-medium mean effect size",
  ),
};
const microbreakReviewSource = {
  label: "PLOS ONE: Micro-break meta-analysis — abstract results",
  url: directToText(
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC9432722/",
    "micro-breaks in boosting vigor",
  ),
};
const sensoryEvidence = "Leicestershire Partnership NHS Trust’s Inclusive Space guidance, with examples across daily settings. It may not fit everyone. This is not proof of a treatment effect.";
const reviewedOn = "2026-11-19";

// Reviewed wording and source URLs belong to the app, never to model output.
export const copingIdeas: CopingIdea[] = [
  {
    id: "sound", modelId: "sound",
    title: "Change one optional sound",
    summary: "Lower a sound you control, or move farther away.",
    steps: [
      "If it is safe, turn down an optional device you control.",
      "Or move a little farther from the sound. You do not need to add music or another sound.",
    ],
    safetyNote: "Keep alarms, traffic and needed instructions available. Keep required hearing protection on. Do not force yourself to stay near a painful sound. This is not a sound-exposure plan.",
    evidenceLabel: "Professional guidance",
    evidenceNote: sensoryEvidence + " Advice about ongoing sound sensitivity needs individual assessment.",
    sources: [sensoryHearingSource, rotherhamSoundSource],
    reviewedOn,
  },
  {
    id: "conversation", modelId: "conversation",
    title: "Make one conversation easier",
    summary: "Ask for a rephrase or a written main point.",
    steps: [
      "If you want, ask one person to speak at a time.",
      "You could say: “Could you say that another way?” or “Could you write down the main point?”",
    ],
    safetyNote: "Only ask if it feels safe and useful. You do not need to explain a condition or share private information.",
    evidenceLabel: "Professional guidance",
    evidenceNote: "NHS advice is for auditory processing difficulties. The one-speaker example is an app adaptation, not a tested treatment for overload.",
    sources: [auditoryProcessingSource],
    reviewedOn,
  },
  {
    id: "light", modelId: "light",
    title: "Change one source of glare",
    summary: "Change seats, shade direct light, or pause the screen.",
    steps: [
      "If you can, change seats or shade a bright light.",
      "Or pause looking at the screen. Choose one change that feels comfortable.",
    ],
    safetyNote: "Keep enough light to see and move safely. Undo the change if seeing gets harder. New eye pain or changes in vision need medical advice, not an overload label.",
    evidenceLabel: "Professional guidance",
    evidenceNote: sensoryEvidence + " There is no required screen-break timer here.",
    sources: [sensoryVisionSource],
    reviewedOn,
  },
  {
    id: "touch", modelId: "touch",
    title: "Choose a more comfortable contact",
    summary: "Try a familiar fabric, or ask for more space.",
    steps: [
      "If possible, try a familiar softer garment or a different seam position.",
      "For unwanted contact, you could ask for more space or for someone to ask before touching you.",
    ],
    safetyNote: "No forced touch or tight pressure. Keep protective clothing on. Skip any change that feels worse or unsafe.",
    evidenceLabel: "Professional guidance",
    evidenceNote: sensoryEvidence + " The short scripts are app examples, not a tested therapy.",
    sources: [sensoryTouchSource],
    reviewedOn,
  },
  {
    id: "smell", modelId: "smell",
    title: "Choose a less-scented space",
    summary: "Move from an ordinary fragrance, if safe.",
    steps: [
      "If it is safe, move away from an ordinary smell that feels uncomfortable.",
      "You could ask to use an unscented product next time. You do not need to add another scent.",
    ],
    safetyNote: "Do not use this instead of responding to hazardous fumes or trouble breathing. Leave an unsafe place and seek appropriate help.",
    evidenceLabel: "Professional guidance",
    evidenceNote: sensoryEvidence + " This is not aromatherapy or an allergy treatment.",
    sources: [sensorySmellSource],
    reviewedOn,
  },
  {
    id: "ground", modelId: "grounding",
    title: "Notice one simple thing",
    summary: "Choose one neutral object or a steady surface.",
    steps: [
      "If you want, look at one ordinary object, or notice the chair supporting you.",
      "Choose just one thing. You do not have to use every sense.",
    ],
    safetyNote: "Skip sounds, lights or touch that feel uncomfortable. Stop if noticing sensations makes things harder. You can choose another idea.",
    evidenceLabel: "Adapted from professional guidance",
    evidenceNote: "WHO describes grounding for general stress. This one-object version is an app adaptation, not a tested sensory-overload method.",
    sources: [groundingEvidenceSource],
    reviewedOn,
  },
  {
    id: "breath", modelId: "breath",
    title: "Let your breath stay easy",
    summary: "Notice an ordinary breath, only if that feels okay.",
    steps: [
      "If it feels okay, notice an ordinary breath as it is.",
      "There is no need to make it bigger or hold it. You do not need to complete a timer.",
      "If focusing on breathing feels bad, choose a neutral object instead, or skip this.",
    ],
    safetyNote: "Stop the exercise if dizzy, panicky, short of breath or uncomfortable. Do not force deep or fast breaths. Severe or lasting symptoms need medical help.",
    evidenceLabel: "Guidance; research in other settings",
    evidenceNote: "NHS says not to force breathing. A review found average stress benefits across varied breathing programs, not proof for this short script or sensory overload. WHO notes that forceful breathing can feel worse.",
    sources: [nhsBreathingSource, whoBreathingSafetySource, breathworkReviewSource],
    reviewedOn,
  },
  {
    id: "one_task", modelId: "one_task",
    title: "Choose one small next step",
    summary: "Pick one task and make the next action small.",
    steps: [
      "Choose one thing that needs attention next.",
      "For example, open the document or write down one question. Leave the rest for later if that is practical.",
    ],
    safetyNote: "Do not put off an urgent safety or care need. Skip this if choosing a task adds pressure.",
    evidenceLabel: "Professional guidance",
    evidenceNote: "NHS suggests small, achievable targets for stress. This exact app prompt is an adaptation, not a tested treatment.",
    sources: [stressSmallTargetsSource],
    reviewedOn,
  },
  {
    id: "pause", modelId: "pause",
    title: "Take a short break",
    summary: "Pause one demanding task, if it is safe.",
    steps: [
      "If it is safe, put one demanding task down for a short break.",
      "Choose a comfortable pause. Then decide whether to return or ask for help.",
    ],
    safetyNote: "Skip this where pausing is unsafe or not practical. There is no ideal timer for everyone. Stop or change the pause if it feels worse.",
    evidenceLabel: "Research in a different setting",
    evidenceNote: "A review found small fatigue and energy benefits during work or study, but no clear overall performance benefit. It did not test treatment for acute sensory overload.",
    sources: [microbreakReviewSource],
    reviewedOn,
  },
  {
    id: "support", modelId: "ask_support",
    title: "Ask someone you trust for help",
    summary: "Ask for one small change. Share only what you want.",
    steps: [
      "If useful, ask someone you trust for one practical change.",
      "You could say: “Can we move somewhere quieter?” or “Please give me a moment.”",
    ],
    safetyNote: "Only contact someone you regard as safe. You do not have to disclose health or personal information. You can skip this.",
    evidenceLabel: "Professional guidance",
    evidenceNote: "NHS stress guidance suggests talking to someone. These practical request scripts are app examples, not tested interventions.",
    sources: [stressTalkSource],
    reviewedOn,
  },
  {
    id: "journal", modelId: "journal",
    title: "Write a brief optional note",
    summary: "Record what happened and what you want next.",
    steps: [
      "If writing feels useful, open My diary.",
      "You could note: What happened? What did I notice? What would I like to try or avoid next?",
    ],
    safetyNote: "No need to describe trauma or write every day. Stop if writing increases distress. My diary stays in this browser; you can delete an entry.",
    evidenceLabel: "Research in a different setting",
    evidenceNote: "A review studied structured journaling in clinical groups, with mixed-quality evidence. It does not show that this short diary prompt treats overload.",
    sources: [{
      label: "BMJ: Journaling review — abstract conclusion and evidence limits",
      url: directToText(
        "https://fmch.bmj.com/content/10/1/e001154",
        "high degrees of heterogeneity and methodological flaws limit our ability",
      ),
    }],
    reviewedOn,
  },
  {
    id: "input", modelId: "one_input", legacy: true,
    title: "Change one thing around you",
    summary: "Choose one small change, if safe.",
    steps: ["If safe, change one optional input, such as a device volume or glare. Keep needed sounds and information available."],
    safetyNote: "Keep protective equipment on. Stop or undo a change that feels worse or unsafe.",
    evidenceLabel: "Professional guidance",
    evidenceNote: sensoryEvidence,
    sources: [sensoryHearingSource],
    reviewedOn,
  },
];

export function findCopingIdea(id: string) {
  return copingIdeas.find((idea) => idea.id === id);
}

export function findModelStrategy(id: string) {
  return copingIdeas.find((idea) => idea.modelId === id);
}

export const stepThreeIdeaOrder: CopingIdeaId[] = [
  "pause", "ground", "support", "sound", "conversation", "light",
  "touch", "smell", "breath", "one_task", "journal",
];

export const copingSafety = {
  reviewNote: "These are ideas, not instructions or medical advice. Skip anything that feels unsafe or unhelpful.",
  sourceNote: "These ideas draw on public NHS and WHO guidance and peer-reviewed studies. Some advice was written for autistic people, clinical groups, or work and study settings. It does not mean you have a condition, and it may not fit you. Each idea explains its evidence limits.",
};

export function excludeUnhelpfulStrategies(
  ids: readonly ModelStrategyId[],
  selections: readonly { ideaId: CopingIdeaId; outcome: string }[],
): ModelStrategyId[] {
  const excluded = new Set(selections.filter((s) => s.outcome === "did_not_help")
    .map((s) => findCopingIdea(s.ideaId)?.modelId));
  const specificInputs = ["sound", "light", "touch", "smell"] as const;
  if (excluded.has("one_input")) {
    // A failed broad adjustment also excludes its narrower forms.
    for (const id of specificInputs) excluded.add(id);
  } else if (specificInputs.some((id) => excluded.has(id))) {
    // A failed specific adjustment excludes its broad alias, but not its siblings.
    excluded.add("one_input");
  }
  return ids.filter((id) => !excluded.has(id));
}

export function toReflectionIdea(idea: CopingIdea) {
  return {
    title: idea.title,
    suggestion: idea.steps.join(" "),
    fitNote: "These are optional self-help ideas, not treatment. You can skip them.",
    steps: idea.steps,
    safetyNote: idea.safetyNote,
    evidenceLabel: idea.evidenceLabel,
    evidenceNote: idea.evidenceNote,
    reviewedOn: idea.reviewedOn,
    sources: idea.sources,
  };
}
