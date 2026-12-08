import { assessRisk, findGaps } from './busfactor';
import { DEFAULT_SCORE_SETTINGS, countKinds, describeAge, evidenceSummary, openIssueCount, rankExperts } from './scoring';
import type {
  ComponentRisk,
  EvidenceBundle,
  Expert,
  HandoffBrief,
  IssueInsight,
  IssueSnapshot,
  KnowledgeMap,
  RiskAssessment,
  TimelineEntry,
} from './types';

export interface InsightOptions {
  asOf: Date;
  halfLifeDays?: number;
  coverage?: number;
}

function scoreSettings(options: InsightOptions) {
  return {
    asOf: options.asOf,
    halfLifeDays: options.halfLifeDays ?? DEFAULT_SCORE_SETTINGS.halfLifeDays,
    maxEventsPerPerson: DEFAULT_SCORE_SETTINGS.maxEventsPerPerson,
  };
}

function eventsFor(bundle: EvidenceBundle, issueKeys?: Set<string>) {
  return issueKeys ? bundle.events.filter((e) => issueKeys.has(e.issueKey)) : bundle.events;
}

function lastActivity(issues: IssueSnapshot[], experts: Expert[]): string | undefined {
  const candidates = [
    ...experts.map((e) => e.lastActiveAt),
    ...issues.map((i) => i.updatedAt),
  ].filter(Boolean) as string[];
  if (candidates.length === 0) return undefined;
  return candidates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
}

export function buildComponentRisk(bundle: EvidenceBundle, options: InsightOptions): ComponentRisk {
  const settings = scoreSettings(options);
  const experts = rankExperts(bundle.events, bundle.people, settings);
  const open = openIssueCount(bundle.issues);
  const risk = assessRisk(experts, {
    openIssues: open,
    totalEvidence: bundle.events.length,
    coverage: options.coverage,
  });
  return {
    name: bundle.component,
    issueCount: bundle.issues.length,
    openIssues: open,
    risk,
    experts,
    lastActivityAt: lastActivity(bundle.issues, experts),
    counts: countKinds(bundle.events),
  };
}

function buildTimeline(bundle: EvidenceBundle, limit = 8): TimelineEntry[] {
  const names = new Map(bundle.people.map((p) => [p.accountId, p.displayName]));
  const focus = bundle.focusIssueKey;
  const events = focus ? bundle.events.filter((e) => e.issueKey === focus) : bundle.events;
  return [...events]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, limit)
    .map((e) => ({
      accountId: e.accountId,
      displayName: names.get(e.accountId) ?? e.accountId,
      kind: e.kind,
      at: e.at,
      issueKey: e.issueKey,
      detail: e.detail ?? e.kind,
    }));
}

export function buildIssueInsight(bundle: EvidenceBundle, options: InsightOptions): IssueInsight {
  const focusKey = bundle.focusIssueKey;
  const issue = bundle.issues.find((i) => i.key === focusKey) ?? bundle.issues[0];
  if (!issue) throw new Error('Keystone: no issue in bundle');

  const settings = scoreSettings(options);
  // For an issue, weight evidence on the issue itself higher than the component-wide
  // history, but keep the component history because it is what makes a newcomer
  // dangerous. We do that by scoring the combined set; issue-level evidence is simply
  // the bulk of it for active issues.
  const componentEvents = eventsFor(bundle, new Set(bundle.issues.map((i) => i.key)));
  const experts = rankExperts(componentEvents, bundle.people, settings);
  const open = openIssueCount(bundle.issues);
  const risk = assessRisk(experts, {
    openIssues: open,
    totalEvidence: componentEvents.length,
    coverage: options.coverage,
  });

  const issueCounts = countKinds(bundle.events.filter((e) => e.issueKey === issue.key));

  return {
    issue,
    component: bundle.component,
    project: bundle.project,
    risk,
    experts,
    timeline: buildTimeline(bundle),
    counts: issueCounts,
    openIssues: open,
    lastActivityAt: lastActivity(bundle.issues, experts),
    generatedAt: options.asOf.toISOString(),
    source: bundle.source,
  };
}

export function buildKnowledgeMap(
  project: EvidenceBundle['project'],
  components: EvidenceBundle[],
  options: InsightOptions,
): KnowledgeMap {
  const risks = components.map((c) => buildComponentRisk(c, options));
  const gaps = findGaps(risks, options.asOf);
  const people = new Set<string>();
  let evidence = 0;
  let openIssues = 0;
  for (const r of risks) {
    r.experts.forEach((e) => people.add(e.accountId));
    evidence += r.counts.total;
    openIssues += r.openIssues;
  }

  const atRisk = risks.filter((r) => r.risk.level === 'critical').length;
  const riskiest = [...risks].sort((a, b) => a.risk.busFactor - b.risk.busFactor || b.openIssues - a.openIssues)[0];

  return {
    project,
    components: risks.sort((a, b) => a.risk.busFactor - b.risk.busFactor || b.openIssues - a.openIssues),
    gaps,
    summary: {
      components: risks.length,
      atRisk,
      singlePoint: gaps.filter((g) => g.kind === 'single-point').length,
      orphaned: gaps.filter((g) => g.kind === 'no-known-expert').length,
      stale: gaps.filter((g) => g.kind === 'stale-knowledge').length,
      openIssues,
      people: people.size,
      evidence,
      riskiest: riskiest ? riskiest.name : '—',
    },
    generatedAt: options.asOf.toISOString(),
    source: components[0]?.source ?? 'jira',
  };
}

/**
 * The artifact the whole product exists to produce: a brief a person can actually send
 * on their way out the door.
 */
export function buildHandoffBrief(
  insight: IssueInsight,
  options: InsightOptions,
): HandoffBrief {
  const { issue, risk, experts } = insight;
  const top = experts[0];
  const second = experts[1];
  const asOf = options.asOf;

  const lines: string[] = [];
  lines.push(`## Handoff brief — ${issue.key}`);
  lines.push('');
  lines.push(`**${issue.summary}**`);
  lines.push('');
  lines.push(
    `Status ${issue.status} · ${issue.priority} priority · component \`${insight.component}\` · ${insight.openIssues} open issue${insight.openIssues === 1 ? '' : 's'} in this component.`,
  );
  lines.push('');

  if (!top) {
    lines.push('### Who knows this');
    lines.push('No one has left evidence on this work yet. Treat this as a cold start: pair with the component lead before committing to an approach.');
  } else {
    lines.push('### Who knows this');
    lines.push('');
    if (insight.counts.total === 0) {
      lines.push('_This issue itself has no activity yet. The people below know the surrounding component, which is what a new owner will need._');
      lines.push('');
    }
    lines.push(`1. **${top.displayName}** — ${top.score}/100, ${Math.round(top.share * 100)}% of the evidence (${evidenceSummary(top)}), last active ${describeAge(top.lastActiveAt, asOf)}.`);
    if (top.highlights[0]) lines.push(`   - ${top.highlights[0].detail} (\`${top.highlights[0].issueKey}\`)`);
    if (second) {
      lines.push(`2. **${second.displayName}** — ${second.score}/100, ${Math.round(second.share * 100)}% (${evidenceSummary(second)}), last active ${describeAge(second.lastActiveAt, asOf)}.`);
    } else {
      lines.push('2. *No second person has meaningful evidence. That is the risk below.*');
    }
    lines.push('');
    lines.push('### Where the knowledge sits');
    lines.push('');
    lines.push(`Bus factor **${risk.busFactor}** — ${risk.headline}`);
    for (const reason of risk.reasons) lines.push(`- ${reason}`);
  }

  lines.push('');
  lines.push('### Next step for the new owner');
  if (!top) {
    lines.push('- Book 30 minutes with the component lead and write down the first three decisions before changing anything.');
  } else if (risk.busFactor <= 1) {
    lines.push(`- Take a 15-minute walkthrough from ${top.displayName} and record it on this issue.`);
    lines.push(`- Bring ${second ? second.displayName : 'a second engineer'} into the next change here so the knowledge stops being a single point.`);
  } else {
    lines.push(`- Start with ${top.displayName}'s most recent work: ${top.topIssues.map((i) => `\`${i.key}\``).join(', ')}.`);
  }
  lines.push('');
  lines.push(`_Generated by Keystone from Jira work history on ${asOf.toISOString().slice(0, 10)}. Scores are relative to the strongest knower in \`${insight.component}\`._`);

  return {
    issueKey: issue.key,
    subject: `Handoff brief — ${issue.key} ${issue.summary}`,
    markdown: lines.join('\n'),
    risk,
    experts: experts.slice(0, 3),
    generatedAt: asOf.toISOString(),
  };
}

export function summariseRisk(risk: RiskAssessment): string {
  return `${risk.level} · bus factor ${risk.busFactor} · top share ${Math.round(risk.topShare * 100)}%`;
}
