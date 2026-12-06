export type DiaryCheckinBlock =
  | { type: "paragraph"; text: string }
  | { type: "bullet"; text: string }
  | { type: "field"; label: string; text: string }
  | { type: "note"; label: "Safety" | "Evidence"; text: string }
  | { type: "source"; label: string; href?: string };

export interface DiaryCheckinSection {
  title: string;
  blocks: DiaryCheckinBlock[];
}

const SECTION_HEADING = /^(Step\s+\d+\s+[—–-]\s+.+|Optional AI reflection\s+[—–-]\s+.+)$/u;
const FIELD_LABELS = ["Feelings", "What may have started it"];

function safeSourceHref(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function parseDiaryCheckinSummary(summary: string): DiaryCheckinSection[] {
  const sections: DiaryCheckinSection[] = [];
  let currentSection: DiaryCheckinSection | undefined;
  const lines = summary.replace(/\r\n?/g, "\n").split("\n");

  const addBlock = (block: DiaryCheckinBlock) => {
    if (!currentSection) {
      currentSection = { title: "Saved check-in details", blocks: [] };
      sections.push(currentSection);
    }
    currentSection.blocks.push(block);
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? "";
    if (!line) continue;

    if (SECTION_HEADING.test(line)) {
      currentSection = { title: line, blocks: [] };
      sections.push(currentSection);
      continue;
    }

    if (line.startsWith("Source:")) {
      const sourceText = line.slice("Source:".length).trim();
      const embeddedUrl = sourceText.match(/^(.*?)\s+(https?:\/\/\S+)$/u);
      const sourceOnlyUrl = /^https?:\/\/\S+$/u.test(sourceText);
      const nextLine = lines[index + 1]?.trim() ?? "";
      const href = safeSourceHref(embeddedUrl?.[2] ?? (sourceOnlyUrl ? sourceText : nextLine));
      const label = (embeddedUrl?.[1] ?? (sourceOnlyUrl ? "Open source" : sourceText)) || "Open source";
      if (!embeddedUrl && /^[a-z][a-z\d+.-]*:/iu.test(nextLine)) index += 1;
      addBlock({ type: "source", label, href });
      continue;
    }

    if (/^https?:\/\//u.test(line)) {
      addBlock({ type: "source", label: "Open source", href: safeSourceHref(line) });
      continue;
    }

    const note = line.match(/^(Safety|Evidence):\s*(.*)$/u);
    if (note) {
      addBlock({ type: "note", label: note[1] as "Safety" | "Evidence", text: note[2] ?? "" });
      continue;
    }

    const field = FIELD_LABELS.find((label) => line.startsWith(`${label}:`));
    if (field) {
      addBlock({ type: "field", label: field, text: line.slice(field.length + 1).trim() });
      continue;
    }

    if (/^[a-z][a-z\d+.-]*:/iu.test(line)) {
      addBlock({ type: "source", label: "Open source", href: safeSourceHref(line) });
      continue;
    }

    if (line.startsWith("- ")) {
      addBlock({ type: "bullet", text: line.slice(2).trim() });
      continue;
    }

    addBlock({ type: "paragraph", text: line });
  }

  return sections.filter((section) => section.blocks.length > 0);
}
