import { assessRisk } from './busfactor';
import { buildHandoffBrief, buildIssueInsight, buildKnowledgeMap } from './insight';
import { describeAge, evidenceSummary } from './scoring';
import type {
  ComponentInfo,
  EvidenceBundle,
  HandoffBrief,
  IssueInsight,
  KnowledgeGap,
  KnowledgeMap,
  ProjectMeta,
} from './types';

/**
 * The only thing the handlers know about the outside world. Both the Forge function
 * (src/backend) and the local demo harness implement this, so every view, agent action
 * and MCP tool runs the *same* code path in both.
 */
export interface KnowledgeSource {
  kind: 'jira' | 'fixture';
  describeProject(): Promise<ProjectMeta>;
  listComponents(): Promise<ComponentInfo[]>;
  loadComponent(component: string): Promise<EvidenceBundle>;
  loadIssue(issueKey: string): Promise<EvidenceBundle>;
  commentOnIssue?(issueKey: string, body: string): Promise<{ ok: boolean; url?: string }>;
}

export interface HandlerOptions {
  now?: () => Date;
  coverage?: number;
  halfLifeDays?: number;
}

const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;

export function normaliseIssueKey(raw: unknown): string {
  const value = String(raw ?? '').trim().toUpperCase();
  if (!ISSUE_KEY_RE.test(value)) {
    throw new Error(`Invalid issue key "${String(raw ?? '')}". Expected something like PAY-412.`);
  }
  return value;
}

export function normaliseComponent(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value || value.length > 120) {
    throw new Error('A component name is required.');
  }
  return value;
}

export function createHandlers(source: KnowledgeSource, options: HandlerOptions = {}) {
  const now = options.now ?? (() => new Date());
  const insightOptions = () => ({
    asOf: now(),
    coverage: options.coverage,
    halfLifeDays: options.halfLifeDays,
  });

  async function issueInsight(payload: { issueKey?: string } = {}): Promise<IssueInsight> {
    const issueKey = normaliseIssueKey(payload.issueKey ?? '');
    const bundle = await source.loadIssue(issueKey);
    return buildIssueInsight(bundle, insightOptions());
  }

  async function knowledgeMap(): Promise<KnowledgeMap> {
    const project = await source.describeProject();
    const components = await source.listComponents();
    const bundles: EvidenceBundle[] = [];
    for (const component of components) {
      try {
        bundles.push(await source.loadComponent(component.name));
      } catch {
        // A component with no readable issues must not break the whole map.
      }
    }
    return buildKnowledgeMap(project, bundles, insightOptions());
  }

  async function knowledgeGaps(): Promise<{ gaps: KnowledgeGap[]; generatedAt: string }> {
    const map = await knowledgeMap();
    return { gaps: map.gaps, generatedAt: map.generatedAt };
  }

  async function expertBrief(payload: { issueKey?: string } = {}): Promise<HandoffBrief> {
    const insight = await issueInsight(payload);
    return buildHandoffBrief(insight, insightOptions());
  }

  async function shareBrief(payload: { issueKey?: string } = {}) {
    const brief = await expertBrief(payload);
    if (!source.commentOnIssue) {
      throw new Error('This installation cannot post comments.');
    }
    const result = await source.commentOnIssue(brief.issueKey, brief.markdown);
    return { ...brief, posted: result.ok, url: result.url };
  }

  return { issueInsight, knowledgeMap, knowledgeGaps, expertBrief, shareBrief };
}

export type KeystoneHandlers = ReturnType<typeof createHandlers>;

/* ------------------------------------------------------------------ */
/* Text formatting for Rovo actions and MCP tools                      */
/* ------------------------------------------------------------------ */

export function formatWhoKnows(insight: IssueInsight): string {
  const lines: string[] = [];
  lines.push(`${insight.issue.key} · ${insight.issue.summary}`);
  lines.push(`Component: ${insight.component} · ${insight.issue.status} · ${insight.issue.priority}`);
  lines.push(`Risk: ${insight.risk.level.toUpperCase()} — ${insight.risk.headline}`);
  lines.push('');
  if (insight.experts.length === 0) {
    lines.push('No one has left evidence on this component yet.');
  } else {
    lines.push('Who knows this (score / share / last active):');
    insight.experts.slice(0, 5).forEach((e, i) => {
      lines.push(
        `${i + 1}. ${e.displayName} — ${e.score}/100, ${Math.round(e.share * 100)}% of the evidence, ${e.evidenceCount} signal${e.evidenceCount === 1 ? '' : 's'} (${evidenceSummary(e)}), last active ${describeAge(e.lastActiveAt, new Date(insight.generatedAt))}${e.active ? '' : ' [inactive account]'}`,
      );
      for (const h of e.highlights.slice(0, 2)) lines.push(`   · ${h.detail} (${h.issueKey})`);
    });
  }
  lines.push('');
  lines.push(`Bus factor ${insight.risk.busFactor} at ${Math.round(insight.risk.coverageTarget * 100)}% coverage · ${insight.openIssues} open issues in ${insight.component}.`);
  for (const r of insight.risk.reasons) lines.push(`- ${r}`);
  return lines.join('\n');
}

export function formatRisk(brief: HandoffBrief): string {
  return `${brief.issueKey}: ${brief.risk.level} risk, bus factor ${brief.risk.busFactor}.`;
}

export function formatGaps(gaps: KnowledgeGap[]): string {
  if (gaps.length === 0) return 'No knowledge gaps found in this project.';
  const lines = [`${gaps.length} knowledge gap${gaps.length === 1 ? '' : 's'} found:`];
  for (const g of gaps.slice(0, 12)) {
    lines.push(`- [${g.kind}] ${g.title} — ${g.detail}`);
  }
  return lines.join('\n');
}

export { assessRisk };
