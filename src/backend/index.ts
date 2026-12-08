import Resolver from '@forge/resolver';
import { createHandlers, normaliseIssueKey, formatWhoKnows, formatGaps } from '../core/handlers';
import { ForgeKnowledgeSource } from './jira-source';

/**
 * Forge entry point.
 *
 * - `handler` is the resolver behind the issue panel and the project page (Custom UI).
 * - The exported functions below are the Rovo actions, which are the same tools exposed
 *   through the `rovo:mcp` module. Both paths go through the identical handler layer,
 *   so an answer from the Rovo agent is the answer the panel shows.
 */

interface ForgeRequest<T> {
  payload?: T;
  context?: {
    extension?: { issue?: { key?: string }; project?: { key?: string } };
    accountId?: string;
  };
}

function projectKeyOf(req: { context?: ForgeRequest<unknown>['context'] }): string {
  return req.context?.extension?.project?.key ?? '';
}

function sourceFor(projectKey: string) {
  return new ForgeKnowledgeSource({ projectKey });
}

const resolver = new Resolver();

resolver.define('getIssueInsight', async (req: ForgeRequest<Record<string, unknown>>) => {
  const issueKey = (req.payload?.issueKey as string | undefined) ?? req.context?.extension?.issue?.key;
  const projectKey = projectKeyOf(req);
  const handlers = createHandlers(sourceFor(projectKey));
  return handlers.issueInsight({ issueKey: normaliseIssueKey(issueKey) });
});

resolver.define('getKnowledgeMap', async (req: ForgeRequest<Record<string, unknown>>) => {
  const handlers = createHandlers(sourceFor(projectKeyOf(req)));
  return handlers.knowledgeMap();
});

resolver.define('getHandoffBrief', async (req: ForgeRequest<Record<string, unknown>>) => {
  const issueKey = (req.payload?.issueKey as string | undefined) ?? req.context?.extension?.issue?.key;
  const handlers = createHandlers(sourceFor(projectKeyOf(req)));
  return handlers.expertBrief({ issueKey: normaliseIssueKey(issueKey) });
});

resolver.define('shareHandoffBrief', async (req: ForgeRequest<Record<string, unknown>>) => {
  const issueKey = (req.payload?.issueKey as string | undefined) ?? req.context?.extension?.issue?.key;
  const handlers = createHandlers(sourceFor(projectKeyOf(req)));
  return handlers.shareBrief({ issueKey: normaliseIssueKey(issueKey) });
});

resolver.define('getConfig', async () => ({
  appName: 'Keystone',
  docs: 'https://github.com/drchamchi2-oss/keystone-for-jira',
}));

export const handler = resolver.getDefinitions();

/* ------------------------------------------------------------------ */
/* Rovo actions + MCP tools                                            */
/* ------------------------------------------------------------------ */

interface ActionPayload {
  issueKey?: string;
  component?: string;
  projectKey?: string;
  context?: { jira?: { projectKey?: string; issueKey?: string } };
}

function actionProjectKey(payload: ActionPayload): string {
  return payload.projectKey ?? payload.context?.jira?.projectKey ?? '';
}

export async function whoKnowsIssue(payload: ActionPayload) {
  const issueKey = normaliseIssueKey(payload.issueKey ?? payload.context?.jira?.issueKey);
  const handlers = createHandlers(sourceFor(actionProjectKey(payload)));
  const insight = await handlers.issueInsight({ issueKey });
  return {
    text: formatWhoKnows(insight),
    issueKey,
    component: insight.component,
    risk: insight.risk,
    experts: insight.experts.slice(0, 5).map((e) => ({
      name: e.displayName,
      score: e.score,
      share: Math.round(e.share * 100) / 100,
      signals: e.evidenceCount,
      lastActiveAt: e.lastActiveAt,
      active: e.active,
      highlights: e.highlights.map((h) => h.detail),
    })),
  };
}

export async function componentBusFactor(payload: ActionPayload) {
  const component = String(payload.component ?? '').trim();
  if (!component) throw new Error('component is required');
  const handlers = createHandlers(sourceFor(actionProjectKey(payload)));
  const map = await handlers.knowledgeMap();
  const match = map.components.find((c) => c.name.toLowerCase() === component.toLowerCase());
  if (!match) {
    throw new Error(`Component "${component}" was not found in this project.`);
  }
  return {
    text: `${match.name}: bus factor ${match.risk.busFactor} (${match.risk.level}). ${match.risk.headline} Top: ${
      match.experts[0]?.displayName ?? 'nobody'
    } ${Math.round((match.experts[0]?.share ?? 0) * 100)}%. ${match.openIssues} open issues.`,
    component: match.name,
    risk: match.risk,
    experts: match.experts.slice(0, 5).map((e) => ({
      name: e.displayName,
      score: e.score,
      share: Math.round(e.share * 100) / 100,
      signals: e.evidenceCount,
      active: e.active,
    })),
    openIssues: match.openIssues,
    lastActivityAt: match.lastActivityAt,
  };
}

export async function findKnowledgeGaps(payload: ActionPayload) {
  const handlers = createHandlers(sourceFor(actionProjectKey(payload)));
  const { gaps } = await handlers.knowledgeGaps();
  return { text: formatGaps(gaps), gaps };
}

export async function draftHandoffBrief(payload: ActionPayload) {
  const issueKey = normaliseIssueKey(payload.issueKey ?? payload.context?.jira?.issueKey);
  const handlers = createHandlers(sourceFor(actionProjectKey(payload)));
  const brief = await handlers.expertBrief({ issueKey });
  return { text: brief.markdown, issueKey, risk: brief.risk };
}

export async function shareHandoffBrief(payload: ActionPayload) {
  const issueKey = normaliseIssueKey(payload.issueKey ?? payload.context?.jira?.issueKey);
  const handlers = createHandlers(sourceFor(actionProjectKey(payload)));
  const brief = await handlers.shareBrief({ issueKey });
  return {
    text: brief.posted
      ? `Posted the handoff brief as a comment on ${issueKey}.`
      : `Could not post the brief on ${issueKey} — check that you can comment on this issue.`,
    issueKey,
    posted: brief.posted,
  };
}
