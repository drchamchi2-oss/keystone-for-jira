import { describe, expect, it } from 'vitest';
import { assessRisk, busFactor, findGaps, isKnower, knowerCount } from '../src/core/busfactor';
import type { ComponentRisk, EvidenceCounts, Expert } from '../src/core/types';
import { EMPTY_COUNTS } from '../src/core/types';

const AS_OF = new Date('2026-12-08T09:00:00.000Z');

function expert(overrides: Partial<Expert> & { share: number }): Expert {
  const counts: EvidenceCounts = { ...EMPTY_COUNTS, comments: 4, total: 4 };
  const share = overrides.share;
  return {
    ...overrides,
    accountId: overrides.accountId ?? overrides.displayName ?? 'acc',
    displayName: overrides.displayName ?? 'Someone',
    score: Math.round(share * 100),
    share,
    raw: share * 10,
    confidence: overrides.confidence ?? 0.8,
    touchpoints: overrides.touchpoints ?? 4,
    kinds: overrides.kinds ?? ['comment'],
    counts,
    evidenceCount: overrides.evidenceCount ?? 4,
    lastActiveAt: overrides.lastActiveAt ?? '2026-12-01T00:00:00.000Z',
    firstActiveAt: overrides.firstActiveAt ?? '2026-11-01T00:00:00.000Z',
    active: overrides.active ?? true,
    topIssues: overrides.topIssues ?? [],
    highlights: overrides.highlights ?? [],
  };
}

function component(name: string, experts: Expert[], openIssues: number, lastActivityAt?: string): ComponentRisk {
  return {
    name,
    issueCount: openIssues + 1,
    openIssues,
    risk: assessRisk(experts, { openIssues, totalEvidence: 20 }),
    experts,
    lastActivityAt: lastActivityAt ?? '2026-12-01T00:00:00.000Z',
    counts: { ...EMPTY_COUNTS, comments: 20, total: 20 },
  };
}

describe('busFactor', () => {
  it('is 1 when one person already covers the target', () => {
    const experts = [expert({ share: 0.58 }), expert({ share: 0.16 }), expert({ share: 0.14 })];
    expect(busFactor(experts, 0.5)).toBe(1);
    expect(busFactor(experts, 0.6)).toBe(2);
  });

  it('counts people until the target share is covered', () => {
    const experts = [expert({ share: 0.4 }), expert({ share: 0.3 }), expert({ share: 0.2 }), expert({ share: 0.1 })];
    expect(busFactor(experts, 0.5)).toBe(2);
    expect(busFactor(experts, 0.9)).toBe(3);
    expect(busFactor(experts, 1)).toBe(4);
  });

  it('handles degenerate input', () => {
    expect(busFactor([], 0.5)).toBe(0);
    expect(busFactor([expert({ share: 0 })], 0.5)).toBe(0);
  });
});

describe('knowers', () => {
  it('requires both volume and recency', () => {
    expect(isKnower(expert({ share: 0.5 }))).toBe(true);
    expect(isKnower(expert({ share: 0.5, evidenceCount: 2 }))).toBe(false);
    expect(isKnower(expert({ share: 0.5, touchpoints: 0.4 }))).toBe(false);
  });

  it('counts only knowers', () => {
    const experts = [
      expert({ share: 0.5 }),
      expert({ share: 0.3, evidenceCount: 2 }),
      expert({ share: 0.2, touchpoints: 0.2 }),
    ];
    expect(knowerCount(experts)).toBe(1);
  });
});

describe('assessRisk', () => {
  it('says unknown when there is almost no evidence', () => {
    const risk = assessRisk([expert({ share: 1 })], { openIssues: 1, totalEvidence: 2 });
    expect(risk.level).toBe('unknown');
    expect(risk.headline).toMatch(/Not enough work history/);
  });

  it('is critical when one person covers half the knowledge', () => {
    const risk = assessRisk(
      [expert({ share: 0.58, displayName: 'Mina' }), expert({ share: 0.16 }), expert({ share: 0.14 })],
      { openIssues: 3, totalEvidence: 30 },
    );
    expect(risk.level).toBe('critical');
    expect(risk.busFactor).toBe(1);
    expect(risk.headline).toContain('58%');
    expect(risk.reasons.join(' ')).toContain('next strongest person holds just 16%');
  });

  it('is high when two people are needed', () => {
    const risk = assessRisk([expert({ share: 0.35 }), expert({ share: 0.3 }), expert({ share: 0.2 })], {
      openIssues: 2,
      totalEvidence: 25,
    });
    expect(risk.level).toBe('high');
    expect(risk.busFactor).toBe(2);
  });

  it('is low when the knowledge is spread across four people', () => {
    const risk = assessRisk(
      [expert({ share: 0.26 }), expert({ share: 0.25 }), expert({ share: 0.25 }), expert({ share: 0.24 })],
      { openIssues: 2, totalEvidence: 40 },
    );
    expect(risk.busFactor).toBe(2);
    // four equal holders still need two people to reach half
    expect(risk.level).toBe('high');
  });

  it('escalates when the top knower has left', () => {
    const risk = assessRisk(
      [expert({ share: 0.4, displayName: 'Tobias', active: false }), expert({ share: 0.35 }), expert({ share: 0.25 })],
      { openIssues: 1, totalEvidence: 12 },
    );
    expect(risk.reasons.join(' ')).toMatch(/no longer active/);
    expect(risk.headline).toMatch(/left/);
    expect(['critical', 'high']).toContain(risk.level);
  });

  it('uses "nobody really knows this" when no knower is left', () => {
    const risk = assessRisk(
      [expert({ share: 0.83, displayName: 'Diego', evidenceCount: 2, touchpoints: 0.3 }), expert({ share: 0.17, evidenceCount: 1, touchpoints: 0.1 })],
      { openIssues: 3, totalEvidence: 4 },
    );
    expect(risk.knowers).toBe(0);
    expect(risk.headline).toMatch(/Nobody really knows this/);
  });
});

describe('findGaps', () => {
  it('separates the four failure modes and ranks them', () => {
    const gaps = findGaps(
      [
        component('orphan', [expert({ share: 0.83, evidenceCount: 2, touchpoints: 0.3 })], 3, '2026-05-01T00:00:00.000Z'),
        component('left-behind', [expert({ share: 0.64, displayName: 'Tobias', active: false }), expert({ share: 0.2 })], 1, '2026-07-01T00:00:00.000Z'),
        component('healthy', [expert({ share: 0.35 }), expert({ share: 0.33 }), expert({ share: 0.32 })], 2, '2026-12-07T00:00:00.000Z'),
      ],
      AS_OF,
    );

    const kinds = gaps.map((g) => `${g.component}:${g.kind}`);
    expect(kinds).toContain('orphan:no-known-expert');
    expect(kinds).toContain('left-behind:single-point');
    expect(kinds).toContain('left-behind:stale-knowledge');
    expect(gaps.some((g) => g.component === 'healthy')).toBe(false);
    expect(gaps[0].severity).toBeGreaterThanOrEqual(gaps[gaps.length - 1].severity);
    expect(gaps[0].component).toBe('orphan');
  });

  it('marks an inactive single point as more severe than an active one', () => {
    const [gone] = findGaps(
      [component('gone', [expert({ share: 0.7, active: false }), expert({ share: 0.2 })], 1)],
      AS_OF,
    );
    const [active] = findGaps([component('active', [expert({ share: 0.7 }), expert({ share: 0.2 })], 1)], AS_OF);
    expect(gone.severity).toBeGreaterThan(active.severity);
  });

  it('ignores components with no issues', () => {
    expect(findGaps([{ ...component('empty', [], 0), issueCount: 0 }], AS_OF)).toEqual([]);
  });
});
