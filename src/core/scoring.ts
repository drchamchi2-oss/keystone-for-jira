import type {
  EvidenceCounts,
  EvidenceEvent,
  EvidenceHighlight,
  EvidenceKind,
  Expert,
  IssueSnapshot,
  Person,
} from './types';
import { EMPTY_COUNTS } from './types';

/**
 * Keystone scoring model.
 *
 * raw(person) = sum over their evidence, sorted strongest first, of
 *
 *     w(kind) * 2^(-age/halfLife) / (1 + 0.2 * i)
 *
 * - w(kind) encodes how much deliberate knowledge a signal carries. A review of the
 *   change, or a comment explaining a decision, carries more than being the reporter.
 * - the half-life term stops a 2019 comment from outranking last week's debugging.
 * - the 1/(1+0.2i) term gives diminishing returns, so one person writing 40 comments
 *   does not simply win by volume: the second person with 10 substantive comments
 *   still shows up.
 *
 * Scores are then normalised within the scope so the strongest knower is 100.
 */

export const KIND_WEIGHTS: Record<EvidenceKind, number> = {
  review: 1.0,
  comment: 0.9,
  'doc-edit': 0.6,
  assignee: 0.55,
  worklog: 0.45,
  transition: 0.35,
  reporter: 0.4,
};

export const KIND_LABELS: Record<EvidenceKind, string> = {
  review: 'review',
  comment: 'comment',
  'doc-edit': 'doc edit',
  assignee: 'assignment',
  worklog: 'worklog',
  transition: 'status move',
  reporter: 'report',
};

export interface ScoreSettings {
  /** Compromise date used for the age of every event. */
  asOf: Date;
  /** Days after which a signal loses half of its weight. */
  halfLifeDays: number;
  /** Evidence considered per person before the diminishing-returns curve flattens. */
  maxEventsPerPerson: number;
}

export const DEFAULT_SCORE_SETTINGS: Omit<ScoreSettings, 'asOf'> = {
  halfLifeDays: 120,
  maxEventsPerPerson: 60,
};

const MS_PER_DAY = 86_400_000;

export function ageInDays(at: string | Date, asOf: Date): number {
  const when = typeof at === 'string' ? new Date(at) : at;
  return Math.max(0, (asOf.getTime() - when.getTime()) / MS_PER_DAY);
}

/** 0.5 ^ (age / halfLife). 1 today, 0.5 one half-life ago, never negative. */
export function decayFactor(at: string, asOf: Date, halfLifeDays: number): number {
  if (halfLifeDays <= 0) return 1;
  return Math.pow(0.5, ageInDays(at, asOf) / halfLifeDays);
}

/** Diminishing returns: the i-th strongest signal counts 1/(1+0.2i). */
export function diminishingWeight(rank: number): number {
  return 1 / (1 + 0.2 * rank);
}

export function eventWeight(event: EvidenceEvent, settings: ScoreSettings): number {
  const base = KIND_WEIGHTS[event.kind] ?? 0.3;
  return base * decayFactor(event.at, settings.asOf, settings.halfLifeDays);
}

/** Un-normalised knowledge score for one person's evidence. */
export function rawScore(events: EvidenceEvent[], settings: ScoreSettings): number {
  if (events.length === 0) return 0;
  const weighted = events
    .map((e) => eventWeight(e, settings))
    .sort((a, b) => b - a)
    .slice(0, settings.maxEventsPerPerson);
  return weighted.reduce((sum, w, i) => sum + w * diminishingWeight(i), 0);
}

export function countKinds(events: EvidenceEvent[]): EvidenceCounts {
  const counts: EvidenceCounts = { ...EMPTY_COUNTS };
  for (const e of events) {
    switch (e.kind) {
      case 'comment':
        counts.comments += 1;
        break;
      case 'transition':
        counts.transitions += 1;
        break;
      case 'worklog':
        counts.worklogs += 1;
        break;
      case 'review':
        counts.reviews += 1;
        break;
      case 'doc-edit':
        counts.docEdits += 1;
        break;
      case 'assignee':
        counts.assignments += 1;
        break;
      case 'reporter':
        counts.reports += 1;
        break;
    }
    counts.total += 1;
  }
  return counts;
}

export function addCounts(a: EvidenceCounts, b: EvidenceCounts): EvidenceCounts {
  return {
    comments: a.comments + b.comments,
    transitions: a.transitions + b.transitions,
    worklogs: a.worklogs + b.worklogs,
    reviews: a.reviews + b.reviews,
    docEdits: a.docEdits + b.docEdits,
    assignments: a.assignments + b.assignments,
    reports: a.reports + b.reports,
    total: a.total + b.total,
  };
}

/**
 * Confidence in a ranking. One comment is weak evidence; twelve comments, a review and
 * a worklog across three issues is strong. Grows quickly then saturates.
 */
export function confidenceFor(kinds: number, evidenceCount: number): number {
  if (evidenceCount === 0) return 0;
  const raw = 0.6 * kinds + 0.15 * Math.min(evidenceCount, 20);
  return Math.round((1 - Math.exp(-raw)) * 100) / 100;
}

function daysBetween(a: string, asOf: Date): string {
  const d = Math.round(ageInDays(a, asOf));
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  if (d < 60) return `${Math.round(d / 30)} month ago`;
  return `${Math.round(d / 30)} months ago`;
}

export function describeAge(at: string, asOf: Date): string {
  return daysBetween(at, asOf);
}

/** Build the ranked expert list for one bundle of evidence. */
export function rankExperts(
  events: EvidenceEvent[],
  people: Person[],
  settings: ScoreSettings,
): Expert[] {
  const byPerson = new Map<string, EvidenceEvent[]>();
  for (const e of events) {
    const list = byPerson.get(e.accountId);
    if (list) list.push(e);
    else byPerson.set(e.accountId, [e]);
  }

  const peopleById = new Map(people.map((p) => [p.accountId, p]));
  const raws: { accountId: string; raw: number; events: EvidenceEvent[] }[] = [];
  for (const [accountId, list] of byPerson) {
    raws.push({ accountId, raw: rawScore(list, settings), events: list });
  }
  raws.sort((a, b) => b.raw - a.raw || a.accountId.localeCompare(b.accountId));

  const max = raws.length > 0 ? raws[0].raw : 0;
  const total = raws.reduce((s, r) => s + r.raw, 0);

  return raws.map(({ accountId, raw, events: list }) => {
    const sorted = [...list].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    const kinds = [...new Set(sorted.map((e) => e.kind))];
    const perIssue = new Map<string, number>();
    for (const e of sorted) perIssue.set(e.issueKey, (perIssue.get(e.issueKey) ?? 0) + 1);
    const topIssues = [...perIssue.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([key, count]) => ({ key, count }));

    const highlights: EvidenceHighlight[] = sorted
      .filter((e) => e.kind !== 'assignee' && e.kind !== 'reporter')
      .slice(0, 3)
      .map((e) => ({
        kind: e.kind,
        at: e.at,
        issueKey: e.issueKey,
        detail: e.detail ?? `${KIND_LABELS[e.kind]} on ${e.issueKey}`,
      }));

    const person = peopleById.get(accountId);
    const touchpoints = sorted.reduce(
      (sum, e) => sum + decayFactor(e.at, settings.asOf, settings.halfLifeDays),
      0,
    );
    return {
      accountId,
      displayName: person?.displayName ?? accountId,
      score: max > 0 ? Math.round((raw / max) * 100) : 0,
      share: total > 0 ? Math.round((raw / total) * 1000) / 1000 : 0,
      raw: Math.round(raw * 1000) / 1000,
      confidence: confidenceFor(kinds.length, sorted.length),
      touchpoints: Math.round(touchpoints * 100) / 100,
      kinds,
      counts: countKinds(sorted),
      evidenceCount: sorted.length,
      lastActiveAt: sorted[0].at,
      firstActiveAt: sorted[sorted.length - 1].at,
      active: person?.active !== false,
      topIssues,
      highlights,
    };
  });
}

/** Convenience: the human sentence for a person's evidence. */
export function evidenceSummary(expert: Expert): string {
  const parts: string[] = [];
  if (expert.counts.comments) parts.push(`${expert.counts.comments} comment${expert.counts.comments === 1 ? '' : 's'}`);
  if (expert.counts.reviews) parts.push(`${expert.counts.reviews} review${expert.counts.reviews === 1 ? '' : 's'}`);
  if (expert.counts.transitions) parts.push(`${expert.counts.transitions} status move${expert.counts.transitions === 1 ? '' : 's'}`);
  if (expert.counts.worklogs) parts.push(`${expert.counts.worklogs} worklog${expert.counts.worklogs === 1 ? '' : 's'}`);
  if (expert.counts.docEdits) parts.push(`${expert.counts.docEdits} doc edit${expert.counts.docEdits === 1 ? '' : 's'}`);
  if (expert.counts.assignments) parts.push(`${expert.counts.assignments} assignment${expert.counts.assignments === 1 ? '' : 's'}`);
  if (expert.counts.reports) parts.push(`${expert.counts.reports} report${expert.counts.reports === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

export function openIssueCount(issues: IssueSnapshot[]): number {
  return issues.filter((i) => i.statusCategory !== 'done').length;
}
