interface DraftSection {
  name: string;
  content: string;
  sectionOrder: number;
  aiGenerated: boolean;
  aiConfidence: number;
}

type DraftReportPreview =
  | { kind: 'report'; format: 'plain_text' | 'markdown'; sections: DraftSection[] }
  | { kind: 'error'; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toDraftSection(value: unknown): DraftSection | null {
  if (!isRecord(value)) return null;
  const { aiConfidence, sectionOrder } = value;
  if (typeof value.name !== 'string' || !/^[a-z][a-z_]*$/.test(value.name)
    || typeof value.content !== 'string'
    || typeof value.aiGenerated !== 'boolean'
    || !isNumber(aiConfidence) || aiConfidence < 0 || aiConfidence > 1
    || !isNumber(sectionOrder) || !Number.isInteger(sectionOrder) || sectionOrder < 1) {
    return null;
  }
  return { name: value.name, content: value.content, sectionOrder, aiGenerated: value.aiGenerated, aiConfidence };
}

function isDraftSection(section: DraftSection | null): section is DraftSection {
  return section !== null;
}

/** Formats an `aiConfidence` between 0 and 1 as a percentage with at most one decimal place. */
export function formatConfidence(aiConfidence: number): string {
  return `${Math.round(aiConfidence * 1000) / 10}%`;
}

/** The server validates the full schema; these guards narrow only the display fields. */
export function buildDraftReportPreview(result: unknown): DraftReportPreview | null {
  if (result == null) return null;
  if (!isRecord(result)) {
    return { kind: 'error', message: 'The sandbox returned an invalid partner-initiated result.' };
  }
  if (typeof result.status === 'number' && (result.status < 200 || result.status >= 300)) {
    return {
      kind: 'error',
      message: `The incoming request was rejected (HTTP ${result.status}). No AI draft is available. See the Results tab for details.`,
    };
  }
  if (typeof result.status !== 'number' || !Number.isFinite(result.status)
    || !isRecord(result.validation) || result.validation.valid !== true) {
    return {
      kind: 'error',
      message: 'The incoming request has not passed validation. No AI draft is available. See the Results tab for details.',
    };
  }

  // The server's bound values, not the raw body: Dragon Copilot matches names ignoring case and keeps
  // the last of repeated properties, which reading the raw JSON here wouldn't.
  const report = result.draftReportPreview;
  const sections = isRecord(report) && Array.isArray(report.sections) ? report.sections.map(toDraftSection) : null;
  if (!isRecord(report) || (report.format !== 'plain_text' && report.format !== 'markdown')
    || sections === null || !sections.every(isDraftSection)) {
    return {
      kind: 'error',
      message: 'The incoming output is not a supported structured draft report. See the Outputs tab for the raw payload.',
    };
  }

  return {
    kind: 'report',
    format: report.format,
    sections: sections.sort((a, b) => a.sectionOrder - b.sectionOrder),
  };
}
