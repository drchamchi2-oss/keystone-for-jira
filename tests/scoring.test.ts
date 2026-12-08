import { describe, expect, it } from 'vitest';
import {
  KIND_WEIGHTS,
  countKinds,
  decayFactor,
  diminishingWeight,
  evidenceSummary,
  rankExperts,
  rawScore,
} from '../src/core/scoring';
import type { EvidenceEvent, Person } from '../src/core/types';

const AS_OF = new Date('2026-12-08T09:00:00.000Z');

const settings = { asOf: AS_OF, halfLifeDays: 120, maxEventsPerPerson: 60 };

function event(person: string, daysAgo: number, kind: EvidenceEvent['kind'] = 'comment'): EvidenceEvent {
  return {
    accountId: person,
    kind,
    at: new Date(AS_OF.getTime() - daysAgo * 86_400_000).toISOString(),
    issueKey: 'PAY-1',
    detail: 'x',
  };
}

const people: Person[] = [
  { accountId: 'a', displayName: 'Ada' },
  { accountId: 'b', displayName: 'Bo' },
  { accountId: 'c', displayName: 'Cy' },
];

describe('decay', () => {
  it('is 1 today and 0.5 after one half-life', () => {
    const now = new Date('2026-12-08T09:00:00Z').toISOString();
    expect(decayFactor(now, AS_OF, 120)).toBeCloseTo(1, 5);
    const halfLifeAgo = new Date(AS_OF.getTime() - 120 * 86_400_000).toISOString();
    expect(decayFactor(halfLifeAgo, AS_OF, 120)).toBeCloseTo(0.5, 5);
  });

  it('never goes negative for future timestamps', () => {
    const future = new Date(AS_OF.getTime() + 10 * 86_400_000).toISOString();
    expect(decayFactor(future, AS_OF, 120)).toBe(1);
  });

  it('ignores half-life when it is zero or negative', () => {
    expect(decayFactor(event('a', 400).at, AS_OF, 0)).toBe(1);
    expect(decayFactor(event('a', 400).at, AS_OF, -5)).toBe(1);
  });
});

describe('diminishing returns', () => {
  it('counts each further signal for less', () => {
    expect(diminishingWeight(0)).toBe(1);
    expect(diminishingWeight(1)).toBeCloseTo(1 / 1.2, 6);
    expect(diminishingWeight(4)).toBeLessThan(diminishingWeight(1));
  });

  it('stops one person winning on volume alone', () => {
    // 8 comments today vs 4 comments today by someone else
    const noisy = Array.from({ length: 8 }, () => event('a', 0));
    const focused = Array.from({ length: 4 }, () => event('b', 0));
    const ratio = rawScore(noisy, settings) / rawScore(focused, settings);
    expect(ratio).toBeLessThan(2.2);
  });

  it('rewards stronger kinds of evidence over weak ones', () => {
    const comments = [event('a', 0, 'comment'), event('a', 1, 'comment'), event('a', 2, 'comment')];
    const weaker = [event('a', 0, 'transition'), event('a', 1, 'transition'), event('a', 2, 'worklog')];
    expect(rawScore(comments, settings)).toBeGreaterThan(rawScore(weaker, settings));

    const withReview = [event('a', 0, 'review'), event('a', 1, 'comment'), event('a', 2, 'comment')];
    const withoutReview = [event('a', 0, 'comment'), event('a', 1, 'comment'), event('a', 2, 'comment')];
    expect(rawScore(withReview, settings)).toBeGreaterThan(rawScore(withoutReview, settings));
  });

  it('prefers recent evidence to old evidence', () => {
    expect(rawScore([event('a', 2)], settings)).toBeGreaterThan(rawScore([event('a', 200)], settings));
  });

  it('weighs kinds by how much knowledge they imply', () => {
    expect(KIND_WEIGHTS.review).toBeGreaterThan(KIND_WEIGHTS.comment);
    expect(KIND_WEIGHTS.comment).toBeGreaterThan(KIND_WEIGHTS.worklog);
    expect(KIND_WEIGHTS.worklog).toBeGreaterThan(KIND_WEIGHTS.transition);
  });
});

describe('rankExperts', () => {
  const events = [
    ...Array.from({ length: 6 }, (_, i) => event('a', i)),
    event('b', 3),
    event('b', 90, 'transition'),
    event('c', 400),
  ];
  const ranked = rankExperts(events, people, settings);

  it('orders by score and normalises the leader to 100', () => {
    expect(ranked.map((e) => e.displayName)).toEqual(['Ada', 'Bo', 'Cy']);
    expect(ranked[0].score).toBe(100);
    expect(ranked[1].score).toBeLessThan(100);
    expect(ranked[2].score).toBeGreaterThan(0);
  });

  it('shares sum to 1', () => {
    const total = ranked.reduce((s, e) => s + e.share, 0);
    expect(total).toBeCloseTo(1, 2);
  });

  it('reports counts, kinds, activity window and trust', () => {
    expect(ranked[0].counts.comments).toBe(6);
    expect(ranked[0].kinds).toEqual(['comment']);
    expect(ranked[0].touchpoints).toBeGreaterThan(5);
    expect(ranked[0].confidence).toBeGreaterThan(ranked[2].confidence);
    expect(ranked[0].lastActiveAt).toBe(events[0].at);
  });

  it('keeps the most recent three substantive highlights and skips structural ones', () => {
    const withStructural = [
      ...events,
      { ...event('c', 0, 'assignee'), issueKey: 'PAY-9', detail: 'Assigned to Cy' },
      { ...event('c', 1, 'reporter'), issueKey: 'PAY-9', detail: 'Reported by Cy' },
    ];
    const ranked2 = rankExperts(withStructural, people, settings);
    const cy = ranked2.find((e) => e.accountId === 'c');
    expect(cy?.highlights.every((h) => h.kind !== 'assignee' && h.kind !== 'reporter')).toBe(true);
  });

  it('returns an empty list when there is no evidence', () => {
    expect(rankExperts([], people, settings)).toEqual([]);
  });

  it('flags an inactive account', () => {
    const ranked4 = rankExperts(events, [...people, { accountId: 'a', displayName: 'Ada', active: false }], settings);
    expect(ranked4.find((e) => e.accountId === 'a')?.active).toBe(false);
    expect(ranked4.find((e) => e.accountId === 'b')?.active).toBe(true);
  });
});

describe('counts', () => {
  it('counts every kind', () => {
    const counts = countKinds([
      event('a', 1, 'comment'),
      event('a', 1, 'comment'),
      event('a', 1, 'transition'),
      event('a', 1, 'worklog'),
      event('a', 1, 'doc-edit'),
      event('a', 1, 'assignee'),
      event('a', 1, 'reporter'),
    ]);
    expect(counts).toMatchObject({
      comments: 2,
      transitions: 1,
      worklogs: 1,
      docEdits: 1,
      assignments: 1,
      reports: 1,
      total: 7,
    });
  });

  it('summarises evidence for humans', () => {
    const [expert] = rankExperts([event('a', 1), event('a', 2)], people, settings);
    expect(evidenceSummary(expert)).toBe('2 comments');
  });
});
