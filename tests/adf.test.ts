import { describe, expect, it } from 'vitest';
import { adfToText, cleanText, markdownToAdf } from '../src/backend/adf';

describe('adfToText', () => {
  it('flattens a document into readable text', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'The retry job ' },
            { type: 'text', text: 're-reads', marks: [{ type: 'strong' }] },
            { type: 'text', text: ' the ledger.' },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second line.' }] },
      ],
    };
    const text = adfToText(doc);
    expect(text).toContain('The retry job re-reads the ledger.');
    expect(text).toContain('Second line.');
  });

  it('handles missing or odd nodes without throwing', () => {
    expect(adfToText(undefined)).toBe('');
    expect(adfToText(null)).toBe('');
    expect(adfToText({ type: 'text', text: 'plain' })).toBe('plain');
    expect(adfToText({ type: 'doc' })).toBe('');
  });
});

describe('cleanText', () => {
  it('collapses whitespace and truncates with an ellipsis', () => {
    expect(cleanText('a\n\n  b\tc')).toBe('a b c');
    const long = 'x'.repeat(30);
    const short = cleanText(long, 10);
    expect(short.length).toBeLessThanOrEqual(10);
    expect(short.endsWith('…')).toBe(true);
  });
});

describe('markdownToAdf', () => {
  const adf = markdownToAdf(
    ['## Title', '', 'A paragraph with **bold** text.', '', '### Next', '', '- first', '- second', '', '1. numbered', '2. again'].join('\n'),
  );

  it('creates a valid document shell', () => {
    expect(adf.type).toBe('doc');
    // ADF puts the version at the document level; attrs.version is rejected by Jira with INVALID_INPUT.
    expect(adf.version).toBe(1);
    expect(adf.attrs?.version).toBeUndefined();
  });

  it('maps headings, paragraphs and lists', () => {
    const types = (adf.content ?? []).map((n) => n.type);
    expect(types).toContain('heading');
    expect(types).toContain('paragraph');
    expect(types).toContain('bulletList');

    const heading = (adf.content ?? []).find((n) => n.type === 'heading');
    expect(heading?.attrs?.level).toBe(2);
    expect(heading?.content?.[0].text).toBe('Title');

    const list = (adf.content ?? []).find((n) => n.type === 'bulletList');
    expect(list?.content).toHaveLength(2);
  });

  it('never emits an empty text node', () => {
    const walk = (node: { type?: string; text?: string; content?: unknown[] }) => {
      if (node.type === 'text') expect((node.text ?? '').length).toBeGreaterThan(0);
      for (const child of (node.content ?? []) as { type?: string; text?: string; content?: unknown[] }[]) {
        walk(child);
      }
    };
    walk(adf as { type?: string; content?: unknown[] });
  });
});
