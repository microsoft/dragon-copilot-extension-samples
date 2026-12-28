import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { DragonCopilotPreview } from '../DragonCopilotPreview';
import { buildDraftReportPreview } from '../../preview/draft-report-preview';

const example = JSON.parse(readFileSync(
  resolve(__dirname, '../../../../../../partner-initiated/samples/PreDraftReportGeneration-Ingest-Request-Example.json'),
  'utf-8',
));
const validResult = {
  status: 200,
  rawBody: example,
  draftReportPreview: example.draftReport.reportContent.structuredReport,
  validation: { valid: true },
};

function section(name: string, content: string, sectionOrder: number, aiGenerated = true, aiConfidence = 0.95) {
  return { name, content, sectionOrder, aiGenerated, aiConfidence };
}

/** A section's label and content, without its AI indicators. */
function sectionText(node: Element) {
  return (node.querySelector('.dc-ai-draft-section-title')?.textContent ?? '')
    + node.querySelector('.dc-ai-draft-content')!.textContent;
}

function resultWithSections(sections: unknown[], format = 'plain_text') {
  return { ...validResult, draftReportPreview: { format, sections } };
}

describe('PartnerInitiatedPreview', () => {
  it('shows an empty AI draft shell and instructions before receiving a report', () => {
    const { container } = render(<DragonCopilotPreview toolType="partnerInitiated" result={null} />);
    expect(screen.getByRole('heading', { name: 'AI draft' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'No draft report received yet. Click Run Test, then send a submission to the endpoint shown in the Setup tab.',
    );
    expect(container.querySelector('.dc-ai-draft-report')).toBeEmptyDOMElement();
    expect(container.querySelector('.dc-disclaimers')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Result source' })).toBeNull();
    expect(screen.queryByText(/Smart Impression/)).toBeNull();
  });

  it('asks only for a submission while the sandbox is listening', () => {
    render(<DragonCopilotPreview toolType="partnerInitiated" result={null} listening />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('No draft report received yet. Send a submission to the endpoint shown in the Setup tab.');
    expect(status).not.toHaveTextContent('Run Test');
  });

  it('renders the canonical raw draft report, not ingest metadata or JSON', () => {
    const { container } = render(<DragonCopilotPreview toolType="partnerInitiated" result={validResult} />);
    const draft = screen.getByRole('region', { name: 'AI draft' });
    expect(within(draft).getByText('TECHNIQUE:')).toBeVisible();
    expect(within(draft).getByText('CT scan performed with contrast enhancement')).toBeVisible();
    expect(within(draft).getByText('IMPRESSION:')).toBeVisible();
    expect(within(draft).getByText('No acute cardiopulmonary abnormality.')).toBeVisible();
    expect(within(draft).getAllByText('AI-generated')).toHaveLength(2);
    expect(within(draft).getByText('Confidence 95%')).toBeVisible();
    expect(within(draft).getByText('Confidence 100%')).toBeVisible();
    expect(within(draft).getByText('AI-generated content may be incorrect')).toBeVisible();
    expect(within(draft).getByText('Third-party generated content')).toBeVisible();
    expect(draft).not.toHaveTextContent(example.draftReport.identifier);
    expect(draft).not.toHaveTextContent(example.draftReport.imagingStudy.accessionNumber);
    expect(draft).not.toHaveTextContent(example.draftReport.imagingStudy.patientMrn);
    expect(container.querySelector('.dc-preview-json')).toBeNull();
  });

  it('renders the report the endpoint bound, not the raw body', () => {
    // Dragon Copilot binds the last of two draftReport properties that differ only in case.
    const bound = section('impression', 'Bound impression.', 1);
    const rawBody = {
      ...example,
      DRAFTREPORT: { ...example.draftReport, reportContent: { format: 'structured_report', structuredReport: { format: 'plain_text', sections: [bound] } } },
    };
    const { container } = render(
      <DragonCopilotPreview toolType="partnerInitiated" result={{ ...resultWithSections([bound]), rawBody }} />,
    );
    const draft = screen.getByRole('region', { name: 'AI draft' });
    expect(within(draft).getByText('Bound impression.')).toBeVisible();
    expect(draft).not.toHaveTextContent('No acute cardiopulmonary abnormality.');
    expect(draft).not.toHaveTextContent(example.manifestName);
    expect(container.querySelector('.dc-preview-json')).toBeNull();
  });

  it('orders sections without mutating the input, preserves ties and plain text, and does not infer missing sections', () => {
    const sections = [
      section('impression', 'Last section', 5),
      section('history', 'Line one\nLine two\n\n**Literal text**', 2),
      section('title', 'Example study', 1, false),
      section('custom_section', 'Custom content', 2),
    ];
    const before = JSON.stringify(sections);
    const { container } = render(
      <DragonCopilotPreview toolType="partnerInitiated" result={resultWithSections(sections)} />,
    );
    expect([...container.querySelectorAll('.dc-ai-draft-section')].map(sectionText)).toEqual([
      'Example study',
      'HISTORY:Line one\nLine two\n\n**Literal text**',
      'CUSTOM SECTION:Custom content',
      'IMPRESSION:Last section',
    ]);
    expect(JSON.stringify(sections)).toBe(before);
    expect(container.querySelector('strong')).toBeNull();
    expect(screen.queryByText('TITLE:')).toBeNull();
    expect(screen.queryByText('FINDINGS:')).toBeNull();
  });

  it('renders Markdown formatting without executing HTML or fetching external content', () => {
    const content = '**Bold** and *emphasis*\n\n- First\n- Second\n\n[Reference](https://example.com)\n\n'
      + '![Image description](https://example.com/image.png)\n\n'
      + '<img src="https://example.com/tracker" onerror="alert(1)">\n\n<script>alert(1)</script>\n\n'
      + '[Unsafe](javascript:alert%281%29)';
    const { container } = render(
      <DragonCopilotPreview toolType="partnerInitiated" result={resultWithSections([section('findings', content, 1)], 'markdown')} />,
    );
    const draft = screen.getByRole('region', { name: 'AI draft' });
    expect(draft.querySelector('strong')).toHaveTextContent('Bold');
    expect(draft.querySelector('em')).toHaveTextContent('emphasis');
    expect(within(draft).getAllByRole('listitem')).toHaveLength(2);
    expect(within(draft).getByText('Image description')).toBeVisible();
    expect(within(draft).getByText('Reference')).toBeVisible();
    expect(container.querySelector('img, script, iframe, a')).toBeNull();
    expect(draft.textContent).toContain('<script>alert(1)</script>');
  });

  it.each([
    { sections: [] },
    { sections: [section('findings', '', 1)] },
    { sections: [section('findings', ' \n ', 1)] },
  ])(
    'explicitly reports an empty draft without inventing clinical content ($sections)',
    ({ sections }) => {
      render(<DragonCopilotPreview toolType="partnerInitiated" result={resultWithSections(sections)} />);
      expect(screen.getByRole('status')).toHaveTextContent('contains no section text');
      expect(screen.queryByText('AI-generated content may be incorrect')).toBeNull();
    },
  );

  it('does not label non-AI sections as AI-generated', () => {
    render(<DragonCopilotPreview toolType="partnerInitiated" result={resultWithSections([section('history', 'Submitted history', 1, false)])} />);
    expect(screen.getByText('Third-party generated content')).toBeVisible();
    expect(screen.queryByText('AI-generated content may be incorrect')).toBeNull();
    expect(screen.getByText('Not AI-generated')).toBeVisible();
    expect(screen.queryByText('AI-generated')).toBeNull();
  });

  it("shows each section's AI-generated flag and confidence", () => {
    const { container } = render(
      <DragonCopilotPreview
        toolType="partnerInitiated"
        result={resultWithSections([
          section('title', 'Example study', 1, false, 1),
          section('technique', 'Inline technique', 2, true, 0.955),
          section('impression', 'Uncertain impression', 3, true, 0),
        ])}
      />,
    );
    const [title, technique, impression] = [...container.querySelectorAll<HTMLElement>('.dc-ai-draft-section')];
    expect(within(title).getByText('Not AI-generated')).toBeVisible();
    expect(within(title).getByText('Confidence 100%')).toHaveAttribute('title', 'aiConfidence: 1');
    expect(within(technique).getByText('AI-generated')).toBeVisible();
    expect(within(technique).getByText('Confidence 95.5%')).toHaveAttribute('title', 'aiConfidence: 0.955');
    expect(within(impression).getByText('AI-generated')).toBeVisible();
    expect(within(impression).getByText('Confidence 0%')).toBeVisible();
  });

  it.each([400, 413, 415, 422, 500])('does not display a rejected body for HTTP %s', (status) => {
    const { container } = render(
      <DragonCopilotPreview toolType="partnerInitiated" result={{ ...validResult, status }} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(`HTTP ${status}`);
    expect(container.querySelector('.dc-preview-frame')).toBeNull();
    expect(screen.queryByText('No acute cardiopulmonary abnormality.')).toBeNull();
  });

  it.each([undefined, { valid: false }])('requires successful schema validation (%j)', (validation) => {
    render(<DragonCopilotPreview toolType="partnerInitiated" result={{ ...validResult, validation }} />);
    expect(screen.getByRole('status')).toHaveTextContent('has not passed validation');
    expect(screen.queryByRole('region', { name: 'AI draft' })).toBeNull();
  });

  it.each([
    { ...validResult, draftReportPreview: undefined },
    { ...validResult, draftReportPreview: 'not a report' },
    { ...validResult, draftReportPreview: { format: 'plain_text' } },
    resultWithSections([section('findings', 'Unsupported encoding', 1)], 'html'),
    resultWithSections([{ name: 'findings', content: 'Missing order' }]),
    resultWithSections([section('findings', 'Invalid order', 0)]),
    resultWithSections([{ name: 'findings', content: 'Missing confidence', aiGenerated: true, sectionOrder: 1 }]),
    resultWithSections([section('findings', 'Confidence above 1', 1, true, 1.5)]),
    resultWithSections([section('findings', 'Negative confidence', 1, true, -0.1)]),
    resultWithSections([{ ...section('findings', 'Quoted confidence', 1), aiConfidence: '0.9' }]),
    resultWithSections([section('findings', 'Valid section', 1), null]),
  ])('does not display incomplete or unrecognized reports', (result) => {
    render(<DragonCopilotPreview toolType="partnerInitiated" result={result} />);
    expect(screen.getByRole('status')).toHaveTextContent('not a supported structured draft report');
    expect(screen.queryByRole('region', { name: 'AI draft' })).toBeNull();
  });

  it('surfaces listener errors and clears previous content when the next run starts', () => {
    const { rerender } = render(<DragonCopilotPreview toolType="partnerInitiated" result={validResult} />);
    expect(screen.getByText('No acute cardiopulmonary abnormality.')).toBeVisible();
    rerender(<DragonCopilotPreview toolType="partnerInitiated" result={null} executionError={{ message: 'Listener unavailable' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Listener unavailable');
    expect(screen.queryByRole('region', { name: 'AI draft' })).toBeNull();
    rerender(<DragonCopilotPreview toolType="partnerInitiated" result={null} />);
    expect(screen.getByRole('status')).toHaveTextContent('No draft report received yet');
    expect(screen.queryByText('No acute cardiopulmonary abnormality.')).toBeNull();
  });

  it('rejects malformed run results without throwing', () => {
    expect(buildDraftReportPreview('not a result')?.kind).toBe('error');
    expect(buildDraftReportPreview({ ...validResult, status: NaN })?.kind).toBe('error');
    expect(buildDraftReportPreview(undefined)).toBeNull();
  });
});
