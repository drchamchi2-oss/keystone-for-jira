/**
 * Domain types for Keystone.
 *
 * The whole app is built around one idea: knowledge is evidence. Everything a person
 * leaves behind in Jira (a comment, a status move, a worklog, a review, an edit to the
 * linked doc) is a signal about what they know. Those signals are collected into an
 * EvidenceBundle for a scope (one component, or one issue plus its component) and then
 * scored by the pure functions in scoring.ts / busfactor.ts.
 */

/** The kinds of evidence Keystone can read from Jira. */
export type EvidenceKind =
  | 'comment'
  | 'transition'
  | 'worklog'
  | 'assignee'
  | 'reporter'
  | 'review'
  | 'doc-edit';

export interface Person {
  accountId: string;
  displayName: string;
  email?: string;
  /** False when the account is deactivated (e.g. the person left the company). */
  active?: boolean;
}

export interface IssueSnapshot {
  key: string;
  summary: string;
  status: string;
  statusCategory: 'todo' | 'in-progress' | 'done';
  priority: string;
  components: string[];
  assigneeId?: string;
  reporterId?: string;
  createdAt: string;
  updatedAt: string;
  labels: string[];
}

export interface EvidenceEvent {
  accountId: string;
  kind: EvidenceKind;
  /** ISO timestamp of the event. */
  at: string;
  issueKey: string;
  /** Short human-readable evidence line, e.g. "commented: retry backoff is per-merchant". */
  detail?: string;
}

export interface ComponentInfo {
  name: string;
  description?: string;
  leadAccountId?: string;
}

export interface ProjectMeta {
  key: string;
  name: string;
  siteUrl?: string;
}

/** Everything the scoring layer needs for one scope. */
export interface EvidenceBundle {
  project: ProjectMeta;
  component: string;
  issues: IssueSnapshot[];
  events: EvidenceEvent[];
  people: Person[];
  focusIssueKey?: string;
  fetchedAt: string;
  source: 'jira' | 'fixture';
}

/* ------------------------------------------------------------------ */
/* View models returned to the UI, the Rovo agent and MCP tools        */
/* ------------------------------------------------------------------ */

export interface EvidenceCounts {
  comments: number;
  transitions: number;
  worklogs: number;
  reviews: number;
  docEdits: number;
  assignments: number;
  reports: number;
  total: number;
}

export interface EvidenceHighlight {
  kind: EvidenceKind;
  at: string;
  issueKey: string;
  detail: string;
}

export interface Expert {
  accountId: string;
  displayName: string;
  /** 0-100, relative to the strongest knower in this scope. */
  score: number;
  /** Share of the scope's total knowledge, 0-1. */
  share: number;
  /** Un-normalised score, useful for debugging and for stable sorting. */
  raw: number;
  /** 0-1: how much evidence backs this ranking (breadth of kinds x volume). */
  confidence: number;
  /**
   * Recency-corrected number of touches (sum of decay factors). Unlike `score`, this is
   * absolute: two old comments stay a small number, so a barely-touched component cannot
   * look like deep knowledge just because there is nobody to compare against.
   */
  touchpoints: number;
  kinds: EvidenceKind[];
  counts: EvidenceCounts;
  evidenceCount: number;
  lastActiveAt: string;
  firstActiveAt: string;
  active: boolean;
  topIssues: { key: string; count: number }[];
  highlights: EvidenceHighlight[];
}

export type RiskLevel = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export interface RiskAssessment {
  level: RiskLevel;
  /** How many people must leave before <coverageTarget> of the knowledge is gone. */
  busFactor: number;
  coverageTarget: number;
  /** Top person's share of knowledge, 0-1. */
  topShare: number;
  /** People with a score of at least `knowerThreshold`. */
  knowers: number;
  headline: string;
  reasons: string[];
}

export interface TimelineEntry {
  accountId: string;
  displayName: string;
  kind: EvidenceKind;
  at: string;
  issueKey: string;
  detail: string;
}

export interface IssueInsight {
  issue: IssueSnapshot;
  component: string;
  project: ProjectMeta;
  risk: RiskAssessment;
  experts: Expert[];
  timeline: TimelineEntry[];
  counts: EvidenceCounts;
  openIssues: number;
  lastActivityAt?: string;
  generatedAt: string;
  source: 'jira' | 'fixture';
}

export interface ComponentRisk {
  name: string;
  description?: string;
  issueCount: number;
  openIssues: number;
  risk: RiskAssessment;
  experts: Expert[];
  lastActivityAt?: string;
  counts: EvidenceCounts;
}

export type GapKind = 'single-point' | 'no-known-expert' | 'stale-knowledge' | 'unowned-work';

export interface KnowledgeGap {
  component: string;
  kind: GapKind;
  severity: number;
  title: string;
  detail: string;
  busFactor: number;
  openIssues: number;
  lastActivityAt?: string;
  suggestedOwner?: string;
}

export interface KnowledgeMap {
  project: ProjectMeta;
  components: ComponentRisk[];
  gaps: KnowledgeGap[];
  summary: {
    components: number;
    atRisk: number;
    singlePoint: number;
    orphaned: number;
    stale: number;
    openIssues: number;
    people: number;
    evidence: number;
    riskiest: string;
  };
  generatedAt: string;
  source: 'jira' | 'fixture';
}

export interface HandoffBrief {
  issueKey: string;
  subject: string;
  markdown: string;
  risk: RiskAssessment;
  experts: Expert[];
  generatedAt: string;
}

export const EMPTY_COUNTS: EvidenceCounts = {
  comments: 0,
  transitions: 0,
  worklogs: 0,
  reviews: 0,
  docEdits: 0,
  assignments: 0,
  reports: 0,
  total: 0,
};
