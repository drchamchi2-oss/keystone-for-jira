import { describe, expect, it } from 'vitest';
import { AS_OF, createFixtureSource } from '../fixtures/payments-dataset';
import { createHandlers, formatGaps, formatWhoKnows, normaliseComponent, normaliseIssueKey } from '../src/core/handlers';
import { buildKnowledgeMap, buildIssueInsight } from '../src/core/insight';

const source = createFixtureSource();
const handlers = createHandlers(source, { now: () => new Date(AS_OF) });

describe('issue insight', () => {
  it('puts the person who actually did the work first, with their evidence', async () => {
    const insight = await handlers.issueInsight({ issueKey: 'PAY-412' });
    expect(insight.issue.key).toBe('PAY-412');
    expect(insight.component).toBe('settlement-engine');
    expect(insight.experts[0].displayName).toBe('Mina Park');
    expect(insight.experts[0].share).toBeGreaterThan(0.5);
    expect(insight.experts[0].highlights.length).toBeGreaterThan(0);
    expect(insight.experts[0].highlights[0].detail).toMatch(/retry|ledger/);
    expect(insight.timeline[0].issueKey).toBe('PAY-412');
    expect(insight.source).toBe('fixture');
  });

  it('scores a single person carrying the work as critical', async () => {
    const insight = await handlers.issueInsight({ issueKey: 'PAY-412' });
    expect(insight.risk.level).toBe('critical');
    expect(insight.risk.busFactor).toBe(1);
    expect(insight.risk.reasons.length).toBeGreaterThan(1);
  });

  it('says nobody knows the component when only passing touches exist', async () => {
    const insight = await handlers.issueInsight({ issueKey: 'PAY-133' });
    expect(insight.component).toBe('reporting-etl');
    expect(insight.risk.knowers).toBe(0);
    expect(insight.risk.headline).toMatch(/Nobody really knows this/);
  });

  it('is case-insensitive about the issue key', async () => {
    const insight = await handlers.issueInsight({ issueKey: 'pay-412' });
    expect(insight.issue.key).toBe('PAY-412');
  });

  it('rejects an invalid key and an unknown issue', async () => {
    await expect(handlers.issueInsight({ issueKey: 'nope' })).rejects.toThrow(/Invalid issue key/);
    await expect(handlers.issueInsight({ issueKey: 'PAY-999999' })).rejects.toThrow(/was not found/);
  });
});

describe('knowledge map', () => {
  it('covers every component with a bus factor and a top knower', async () => {
    const map = await handlers.knowledgeMap();
    expect(map.components).toHaveLength(5);
    expect(map.summary.components).toBe(5);
    expect(map.summary.people).toBeGreaterThan(5);
    expect(map.components.every((c) => c.experts.length >= 0 && typeof c.risk.busFactor === 'number')).toBe(true);
    const settlement = map.components.find((c) => c.name === 'settlement-engine');
    expect(settlement?.experts[0].displayName).toBe('Mina Park');
  });

  it('finds the right gaps: a departed expert, an orphan component, stale knowledge', async () => {
    const map = await handlers.knowledgeMap();
    const kinds = map.gaps.map((g) => `${g.component}:${g.kind}`);
    expect(kinds).toContain('fraud-rules:single-point');
    expect(kinds).toContain('reporting-etl:no-known-expert');
    expect(kinds).toContain('fraud-rules:stale-knowledge');
    const fraud = map.gaps.find((g) => g.component === 'fraud-rules' && g.kind === 'single-point');
    expect(fraud?.detail).toContain('Tobias Lang');
    expect(fraud?.detail).toMatch(/inactive/i);
  });

  it('orders components by risk', async () => {
    const map = await handlers.knowledgeMap();
    const busFactors = map.components.map((c) => c.risk.busFactor);
    expect(busFactors).toEqual([...busFactors].sort((a, b) => a - b));
  });
});

describe('handoff brief', () => {
  it('produces a sendable brief with evidence and a next step', async () => {
    const brief = await handlers.expertBrief({ issueKey: 'PAY-412' });
    expect(brief.markdown).toContain('## Handoff brief — PAY-412');
    expect(brief.markdown).toContain('Mina Park');
    expect(brief.markdown).toContain('Bus factor **1**');
    expect(brief.markdown).toContain('### Next step for the new owner');
    expect(brief.markdown).not.toContain('undefined');
    expect(brief.markdown).not.toMatch(/NaN/);
  });

  it('degrades honestly for an issue nobody has touched', async () => {
    const brief = await handlers.expertBrief({ issueKey: 'PAY-120' });
    expect(brief.markdown).toContain('no activity yet');
    expect(brief.markdown).toContain('Diego Santos');
    expect(brief.markdown).not.toContain('undefined');
  });

  it('posts the brief when asked to share it', async () => {
    const result = await handlers.shareBrief({ issueKey: 'PAY-412' });
    expect(result.posted).toBe(true);
    expect(result.url).toContain('PAY-412');
  });
});

describe('formatting for agents', () => {
  it('renders a compact answer with the evidence trail', async () => {
    const insight = await handlers.issueInsight({ issueKey: 'PAY-412' });
    const text = formatWhoKnows(insight);
    expect(text).toContain('PAY-412');
    expect(text).toContain('Mina Park — 100/100');
    expect(text).toContain('Bus factor 1');
  });

  it('lists gaps or says there are none', () => {
    expect(formatGaps([])).toMatch(/No knowledge gaps/);
    expect(formatGaps([
      {
        component: 'x',
        kind: 'single-point',
        severity: 80,
        title: 'x: single point of knowledge',
        detail: 'one person',
        busFactor: 1,
        openIssues: 2,
      },
    ])).toContain('[single-point]');
  });
});

describe('input validation', () => {
  it('normalises and validates keys', () => {
    expect(normaliseIssueKey(' pay-412 ')).toBe('PAY-412');
    expect(() => normaliseIssueKey('PAY412')).toThrow();
    expect(() => normaliseIssueKey('')).toThrow();
    expect(() => normaliseIssueKey(undefined)).toThrow();
  });

  it('validates component names', () => {
    expect(normaliseComponent('ledger-api')).toBe('ledger-api');
    expect(() => normaliseComponent('  ')).toThrow();
    expect(() => normaliseComponent('x'.repeat(200))).toThrow();
  });
});

describe('pure builders', () => {
  it('builds the map and the insight from a bundle without the handler layer', async () => {
    const bundle = await source.loadComponent('ledger-api');
    const map = buildKnowledgeMap(bundle.project, [bundle], { asOf: new Date(AS_OF) });
    expect(map.components).toHaveLength(1);
    const issueBundle = await source.loadIssue('PAY-356');
    const insight = buildIssueInsight(issueBundle, { asOf: new Date(AS_OF) });
    expect(insight.component).toBe('ledger-api');
    expect(insight.issue.key).toBe('PAY-356');
  });
});
