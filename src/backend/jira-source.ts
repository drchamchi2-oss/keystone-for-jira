import { asApp, asUser, route, storage, type Route } from '@forge/api';
import type { EvidenceBundle, EvidenceEvent, IssueSnapshot, Person } from '../core/types';
import type { KnowledgeSource } from '../core/handlers';
import { adfToText, cleanText, markdownToAdf } from './adf';

/**
 * Jira implementation of KnowledgeSource.
 *
 * Keystone deliberately only reads what Jira already records — comments, changelog
 * entries (status moves and description edits), worklogs, assignee changes and reporters.
 * Nothing has to be installed, tagged or written by the team for the map to work.
 */

const CACHE_TTL_HOURS = 6;
const MAX_ISSUES_PER_COMPONENT = 40;
const MAX_COMMENTS_PER_ISSUE = 60;

export interface ForgeContext {
  projectKey: string;
  siteUrl?: string;
}

interface JiraIssue {
  key: string;
  fields: {
    summary?: string;
    status?: { name?: string; statusCategory?: { key?: string } };
    priority?: { name?: string };
    components?: { name?: string }[];
    assignee?: { accountId?: string; displayName?: string };
    reporter?: { accountId?: string; displayName?: string };
    created?: string;
    updated?: string;
    labels?: string[];
  };
}

function statusCategoryOf(issue: JiraIssue): IssueSnapshot['statusCategory'] {
  const key = issue.fields.status?.statusCategory?.key ?? '';
  if (key === 'done') return 'done';
  if (key === 'indeterminate') return 'in-progress';
  return 'todo';
}

/**
 * Jira request that prefers the viewing user's identity and falls back to the app's own
 * identity. A site can refuse to mint a user token for an installed app (for example right
 * after the account's sign-in method changes), and the map must still render instead of
 * showing a consent loop, so a 401/403 on the user path is retried once as the app.
 */
let userIdentityAvailable: boolean | null = null;

async function jiraRequest(url: Route, init?: { method?: string; body?: unknown }) {
  const options = {
    method: init?.method ?? 'GET',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  };
  if (userIdentityAvailable !== false) {
    try {
      const res = await asUser().requestJira(url, options);
      if (res.status !== 401 && res.status !== 403) {
        userIdentityAvailable = true;
        return res;
      }
      userIdentityAvailable = false;
    } catch (error) {
      userIdentityAvailable = false;
      console.warn(`Keystone: user identity unavailable (${(error as Error)?.message ?? 'unknown'}), using the app identity`);
    }
  }
  return asApp().requestJira(url, options);
}

async function jiraJson<T>(url: Route, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await jiraRequest(url, init);
  if (res.status === 429) {
    // One retry, honouring the server's hint. Forge functions are short-lived, so we do
    // not loop.
    const wait = Number(res.headers.get('retry-after') ?? '1');
    await new Promise((r) => setTimeout(r, Math.min(wait, 5) * 1000));
    return jiraJson<T>(url, init);
  }
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Jira request failed: ${res.status} ${cleanText(body, 200)}`);
  }
  return (await res.json()) as T;
}

function toSnapshot(issue: JiraIssue): IssueSnapshot {
  return {
    key: issue.key,
    summary: issue.fields.summary ?? '(no summary)',
    status: issue.fields.status?.name ?? 'Unknown',
    statusCategory: statusCategoryOf(issue),
    priority: issue.fields.priority?.name ?? 'None',
    components: (issue.fields.components ?? []).map((c) => c.name ?? '').filter(Boolean),
    assigneeId: issue.fields.assignee?.accountId,
    reporterId: issue.fields.reporter?.accountId,
    createdAt: issue.fields.created ?? new Date().toISOString(),
    updatedAt: issue.fields.updated ?? new Date().toISOString(),
    labels: issue.fields.labels ?? [],
  };
}

const FIELDS = 'summary,status,priority,components,assignee,reporter,created,updated,labels';

async function collectIssueEvidence(
  issue: JiraIssue,
  people: Map<string, Person>,
  events: EvidenceEvent[],
): Promise<void> {
  const key = issue.key;
  const snapshot = toSnapshot(issue);
  const remember = (id?: string, name?: string) => {
    if (id && !people.has(id)) people.set(id, { accountId: id, displayName: name ?? id, active: true });
  };
  remember(snapshot.assigneeId, issue.fields.assignee?.displayName);
  remember(snapshot.reporterId, issue.fields.reporter?.displayName);
  if (snapshot.assigneeId) {
    events.push({
      accountId: snapshot.assigneeId,
      kind: 'assignee',
      at: issue.fields.updated ?? snapshot.createdAt,
      issueKey: key,
      detail: `Assigned to ${issue.fields.assignee?.displayName ?? 'someone'}`,
    });
  }
  if (snapshot.reporterId) {
    events.push({
      accountId: snapshot.reporterId,
      kind: 'reporter',
      at: snapshot.createdAt,
      issueKey: key,
      detail: `Reported the issue`,
    });
  }

  const [comments, changelog, worklogs] = await Promise.all([
    jiraJson<{ comments?: { author?: { accountId?: string; displayName?: string }; created?: string; body?: unknown }[] }>(
      route`/rest/api/3/issue/${key}/comment?maxResults=${MAX_COMMENTS_PER_ISSUE}`,
    ).catch(() => ({ comments: [] })),
    jiraJson<{ values?: { author?: { accountId?: string; displayName?: string }; created?: string; items?: { field?: string; fieldId?: string; toString?: string }[] }[] }>(
      route`/rest/api/3/issue/${key}/changelog?maxResults=100`,
    ).catch(() => ({ values: [] })),
    jiraJson<{ worklogs?: { author?: { accountId?: string; displayName?: string }; started?: string; timeSpent?: string }[] }>(
      route`/rest/api/3/issue/${key}/worklog?maxResults=50`,
    ).catch(() => ({ worklogs: [] })),
  ]);

  for (const c of comments.comments ?? []) {
    const id = c.author?.accountId;
    if (!id || !c.created) continue;
    remember(id, c.author?.displayName);
    events.push({
      accountId: id,
      kind: 'comment',
      at: c.created,
      issueKey: key,
      detail: cleanText(adfToText(c.body), 220),
    });
  }

  for (const entry of changelog.values ?? []) {
    const id = entry.author?.accountId;
    if (!id || !entry.created) continue;
    remember(id, entry.author?.displayName);
    for (const item of entry.items ?? []) {
      const field = (item.field ?? '').toLowerCase();
      if (field === 'status') {
        events.push({
          accountId: id,
          kind: 'transition',
          at: entry.created,
          issueKey: key,
          detail: `Moved to ${item.toString ?? 'a new status'}`,
        });
      } else if (field === 'description') {
        events.push({
          accountId: id,
          kind: 'doc-edit',
          at: entry.created,
          issueKey: key,
          detail: 'Rewrote the issue description',
        });
      }
    }
  }

  for (const w of worklogs.worklogs ?? []) {
    const id = w.author?.accountId;
    if (!id || !w.started) continue;
    remember(id, w.author?.displayName);
    events.push({
      accountId: id,
      kind: 'worklog',
      at: w.started,
      issueKey: key,
      detail: `Logged ${w.timeSpent ?? 'time'}`,
    });
  }
}

export class ForgeKnowledgeSource implements KnowledgeSource {
  kind = 'jira' as const;

  constructor(private readonly context: ForgeContext) {}

  private async cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
    const cacheKey = `keystone:v2:${this.context.projectKey}:${key}`;
    try {
      const hit = (await storage.get(cacheKey)) as { exp?: number; v?: T } | undefined;
      if (hit && typeof hit.exp === 'number' && hit.exp > Date.now() && hit.v !== undefined) {
        return hit.v;
      }
    } catch {
      // Storage is best-effort: a cache miss must never fail a request.
    }
    const value = await loader();
    try {
      await storage.set(cacheKey, { exp: Date.now() + CACHE_TTL_HOURS * 3_600_000, v: value } as unknown as never);
    } catch {
      // ignore
    }
    return value;
  }

  async describeProject() {
    return this.cached('project', async () => {
      const project = await jiraJson<{ key: string; name: string; self?: string }>(
        route`/rest/api/3/project/${this.context.projectKey}`,
      );
      return { key: project.key, name: project.name, siteUrl: this.context.siteUrl };
    });
  }

  async listComponents() {
    return this.cached('components', async () => {
      const components = await jiraJson<{ name: string; description?: string; lead?: { accountId?: string } }[]>(
        route`/rest/api/3/project/${this.context.projectKey}/components`,
      );
      return components.map((c) => ({
        name: c.name,
        description: c.description,
        leadAccountId: c.lead?.accountId,
      }));
    });
  }

  async loadComponent(component: string): Promise<EvidenceBundle> {
    return this.cached(`component:${component}`, async () => {
      const jql = `project = "${this.context.projectKey}" AND component = "${component.replace(/"/g, '\\"')}" ORDER BY updated DESC`;
      const search = await jiraJson<{ issues?: JiraIssue[] }>(route`/rest/api/3/search/jql`, {
        method: 'POST',
        body: { jql, maxResults: MAX_ISSUES_PER_COMPONENT, fields: FIELDS.split(',') },
      });
      const issues = (search.issues ?? []).slice(0, MAX_ISSUES_PER_COMPONENT);
      const people = new Map<string, Person>();
      const events: EvidenceEvent[] = [];
      for (const issue of issues) {
        await collectIssueEvidence(issue, people, events);
      }
      const project = await this.describeProject();
      return {
        project,
        component,
        issues: issues.map(toSnapshot),
        events,
        people: [...people.values()],
        fetchedAt: new Date().toISOString(),
        source: 'jira',
      };
    });
  }

  async loadIssue(issueKey: string): Promise<EvidenceBundle> {
    const issue = await jiraJson<JiraIssue>(route`/rest/api/3/issue/${issueKey}?fields=${FIELDS}`);
    const component = issue.fields.components?.[0]?.name;
    if (!component) {
      const people = new Map<string, Person>();
      const events: EvidenceEvent[] = [];
      await collectIssueEvidence(issue, people, events);
      return {
        project: await this.describeProject(),
        component: 'No component',
        issues: [toSnapshot(issue)],
        events,
        people: [...people.values()],
        focusIssueKey: issueKey,
        fetchedAt: new Date().toISOString(),
        source: 'jira',
      };
    }
    const bundle = await this.loadComponent(component);
    return { ...bundle, focusIssueKey: issueKey };
  }

  async commentOnIssue(issueKey: string, markdown: string) {
    const res = await jiraRequest(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      body: { body: markdownToAdf(markdown) },
    });
    if (!res.ok) {
      const detail = await res.text();
      console.error(`Keystone: comment post failed ${res.status} ${cleanText(detail, 300)}`);
      return { ok: false };
    }
    const body = (await res.json()) as { self?: string };
    return { ok: true, url: body.self };
  }
}
