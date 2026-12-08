import type { ComponentRisk, Expert, KnowledgeGap, RiskAssessment, RiskLevel } from './types';

/**
 * Bus factor: how many people have to disappear before <coverage> of the knowledge in
 * this scope is gone. Computed from the share each person holds.
 *
 *   shares [0.55, 0.16, 0.14, 0.10], coverage 0.6  -> 2
 *   shares [0.78, 0.14, 0.08],       coverage 0.6  -> 1  (one person already covers 78%)
 */
export function busFactor(experts: Expert[], coverage = 0.5): number {
  if (experts.length === 0) return 0;
  const shares = [...experts].map((e) => e.share).sort((a, b) => b - a);
  const total = shares.reduce((s, v) => s + v, 0);
  if (total <= 0) return 0;
  let acc = 0;
  for (let i = 0; i < shares.length; i += 1) {
    acc += shares[i];
    if (acc >= coverage - 1e-9) return i + 1;
  }
  return shares.length;
}

/**
 * A "knower" is someone with enough, recent enough, evidence to be worth asking:
 * at least three signals and at least 1.5 recency-corrected touches. A component where
 * the only person has two old comments has *no* known expert, even though their relative
 * score is 100 (there is nobody to compare against).
 */
export const KNOWER_MIN_EVIDENCE = 3;
export const KNOWER_MIN_TOUCHPOINTS = 1.5;

export function isKnower(expert: Expert): boolean {
  return expert.evidenceCount >= KNOWER_MIN_EVIDENCE && expert.touchpoints >= KNOWER_MIN_TOUCHPOINTS;
}

export function knowerCount(experts: Expert[]): number {
  return experts.filter(isKnower).length;
}

const RISK_ORDER: RiskLevel[] = ['unknown', 'low', 'medium', 'high', 'critical'];

function bump(level: RiskLevel, steps: number): RiskLevel {
  const i = RISK_ORDER.indexOf(level);
  return RISK_ORDER[Math.min(RISK_ORDER.length - 1, Math.max(0, i + steps))];
}

export interface RiskOptions {
  openIssues: number;
  totalEvidence: number;
  coverage?: number;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function peopleCount(n: number): string {
  return n === 1 ? '1 person' : `${n} people`;
}

export function assessRisk(experts: Expert[], options: RiskOptions): RiskAssessment {
  const coverage = options.coverage ?? 0.5;
  const bf = busFactor(experts, coverage);
  const top = experts[0];
  const topShare = top ? top.share : 0;
  const knowers = knowerCount(experts);
  const reasons: string[] = [];
  const pct = Math.round(topShare * 100);

  if (options.totalEvidence < 3 || !top) {
    return {
      level: 'unknown',
      busFactor: bf,
      coverageTarget: coverage,
      topShare,
      knowers,
      headline: 'Not enough work history yet to say who knows this.',
      reasons: ['Fewer than three pieces of evidence in this scope.'],
    };
  }

  let level: RiskLevel;
  if (bf <= 1) level = 'critical';
  else if (bf === 2) level = 'high';
  else if (bf === 3) level = 'medium';
  else level = 'low';

  if (topShare >= 0.7 && level !== 'critical') level = bump(level, 1);
  if (knowers <= 1 && level !== 'critical') level = bump(level, 1);

  const topIsGone = top.active === false;
  if (topIsGone) {
    level = bump(level, 1);
    reasons.push(`${top.displayName} is no longer active on this site — the strongest source of knowledge is gone.`);
  }

  let headline: string;
  if (topIsGone) {
    headline = `${top.displayName} left, and held ${pct}% of what the team knows here.`;
  } else if (knowers === 0) {
    headline = `Nobody really knows this — ${top.displayName} has only a passing touch.`;
  } else if (knowers <= 1) {
    headline = `Only ${top.displayName} really knows this — nobody else has more than a passing touch.`;
  } else if (bf <= 1) {
    headline = `${pct}% of the knowledge sits with one person.`;
  } else {
    headline = `${peopleCount(bf)} hold ${Math.round(coverage * 100)}% of the knowledge here.`;
  }

  if (bf <= 1) {
    const second = experts[1];
    reasons.push(
      second
        ? `If ${top.displayName} is out, the next strongest person holds just ${Math.round(second.share * 100)}%.`
        : 'No one else has left any evidence here at all.',
    );
  } else reasons.push(`${peopleCount(bf)} carry ${Math.round(coverage * 100)}% of it — ${top.displayName} alone holds ${pct}%.`);
  if (knowers <= 1) reasons.push('Nobody else reaches a meaningful knowledge score (3+ signals, recent activity).');
  if (options.openIssues > 0) reasons.push(`${plural(options.openIssues, 'open issue')} still depend on this knowledge.`);

  return {
    level,
    busFactor: bf,
    coverageTarget: coverage,
    topShare,
    knowers,
    headline,
    reasons,
  };
}

const STALE_DAYS = 90;

export function daysSince(iso: string | undefined, asOf: Date): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  return Math.max(0, (asOf.getTime() - new Date(iso).getTime()) / 86_400_000);
}

/**
 * Turn component risk into a ranked, human-readable worklist. This is what the
 * Knowledge Map leads with, and what the `find-knowledge-gaps` MCP tool returns.
 */
export function findGaps(components: ComponentRisk[], asOf: Date): KnowledgeGap[] {
  const gaps: KnowledgeGap[] = [];

  for (const c of components) {
    if (c.issueCount === 0) continue;
    const top = c.experts[0];
    const staleDays = daysSince(c.lastActivityAt, asOf);
    const stale = staleDays > STALE_DAYS;

    if (c.openIssues > 0 && c.risk.knowers === 0) {
      gaps.push({
        component: c.name,
        kind: 'no-known-expert',
        severity: 100,
        title: `${c.name}: no known expert`,
        detail: `${plural(c.openIssues, 'open issue')} and no one with a meaningful knowledge score. Whoever picks this up starts from zero context.`,
        busFactor: c.risk.busFactor,
        openIssues: c.openIssues,
        lastActivityAt: c.lastActivityAt,
      });
    } else if (c.risk.busFactor === 1 && top) {
      const gone = top.active === false;
      gaps.push({
        component: c.name,
        kind: 'single-point',
        severity: gone ? 95 : 80,
        title: `${c.name}: single point of knowledge`,
        detail: gone
          ? `${top.displayName} (inactive) held ${Math.round(top.share * 100)}% of the evidence. ${plural(c.openIssues, 'open issue')} ${c.openIssues === 1 ? 'remains' : 'remain'}.`
          : `${top.displayName} holds ${Math.round(top.share * 100)}% of the evidence for ${plural(c.openIssues, 'open issue')}.`,
        busFactor: c.risk.busFactor,
        openIssues: c.openIssues,
        lastActivityAt: c.lastActivityAt,
        suggestedOwner: top.displayName,
      });
    }

    if (stale && c.openIssues > 0) {
      gaps.push({
        component: c.name,
        kind: 'stale-knowledge',
        severity: 60,
        title: `${c.name}: knowledge has gone stale`,
        detail: `No evidence in ${Math.round(staleDays)} days, but ${plural(c.openIssues, 'open issue')} ${c.openIssues === 1 ? 'is' : 'are'} still open. Whoever picks it up is guessing.`,
        busFactor: c.risk.busFactor,
        openIssues: c.openIssues,
        lastActivityAt: c.lastActivityAt,
      });
    }
  }

  return gaps.sort((a, b) => b.severity - a.severity || a.component.localeCompare(b.component));
}
