import type { EvidenceBundle, EvidenceKind, IssueSnapshot, Person, ProjectMeta } from '../src/core/types';
import type { KnowledgeSource } from '../src/core/handlers';

/**
 * A seeded Jira work history used by the tests, the local demo harness and the
 * "load demo data" path, so that the app can be evaluated on a fresh site (and recorded
 * for the submission video) without a real team's data.
 *
 * The shape is exactly what the Forge source produces from the Jira REST API:
 * comments, changelog entries, worklogs, assignee changes and reporter history.
 */

export const AS_OF = '2026-12-08T09:00:00.000Z';
const AS_OF_MS = Date.parse(AS_OF);
const DAY = 86_400_000;

/** ISO timestamp `daysAgo` days before the dataset's "now". */
function ago(daysAgo: number, hour = 10): string {
  return new Date(AS_OF_MS - daysAgo * DAY + (hour - 9) * 3_600_000).toISOString();
}

export const PROJECT: ProjectMeta = {
  key: 'PAY',
  name: 'Payments Platform',
  siteUrl: 'https://keystone-demo.atlassian.net',
};

export type AccountId =
  | 'acc-mina'
  | 'acc-ana'
  | 'acc-jonas'
  | 'acc-priya'
  | 'acc-tobias'
  | 'acc-sam'
  | 'acc-leah'
  | 'acc-diego';

export const PEOPLE: Person[] = [
  { accountId: 'acc-mina', displayName: 'Mina Park', email: 'mina.park@example.com', active: true },
  { accountId: 'acc-ana', displayName: 'Ana Ruiz', email: 'ana.ruiz@example.com', active: true },
  { accountId: 'acc-jonas', displayName: 'Jonas Weber', email: 'jonas.weber@example.com', active: true },
  { accountId: 'acc-priya', displayName: 'Priya Shah', email: 'priya.shah@example.com', active: true },
  { accountId: 'acc-tobias', displayName: 'Tobias Lang', email: 'tobias.lang@example.com', active: false },
  { accountId: 'acc-sam', displayName: 'Sam Okafor', email: 'sam.okafor@example.com', active: true },
  { accountId: 'acc-leah', displayName: 'Leah Kim', email: 'leah.kim@example.com', active: true },
  { accountId: 'acc-diego', displayName: 'Diego Santos', email: 'diego.santos@example.com', active: true },
];

interface SeedEvent {
  who: AccountId;
  kind: EvidenceKind;
  daysAgo: number;
  detail: string;
}

interface SeedIssue {
  key: string;
  summary: string;
  status: string;
  statusCategory: IssueSnapshot['statusCategory'];
  priority: string;
  components: string[];
  assignee?: AccountId;
  reporter: AccountId;
  createdAt: number;
  updatedAt: number;
  labels: string[];
  events: SeedEvent[];
}

const SEED: SeedIssue[] = [
  /* ---------------- settlement-engine: true single point of knowledge ------------- */
  {
    key: 'PAY-412',
    summary: 'Settlement batch retries double-count merchant fees',
    status: 'In progress',
    statusCategory: 'in-progress',
    priority: 'Highest',
    components: ['settlement-engine'],
    assignee: 'acc-mina',
    reporter: 'acc-ana',
    createdAt: 21,
    updatedAt: 0,
    labels: ['incident-followup', 'billing'],
    events: [
      { who: 'acc-mina', kind: 'comment', daysAgo: 0, detail: 'Root cause: the retry job re-reads the fee ledger before the idempotency key is committed, so a retried batch writes the fee twice. Fix is to move the key write before the ledger read.' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 1, detail: 'Reproduced on staging with 3% packet loss against the acquirer sandbox. Only single-merchant batches are affected.' },
      { who: 'acc-mina', kind: 'transition', daysAgo: 2, detail: 'Moved to In progress' },
      { who: 'acc-mina', kind: 'worklog', daysAgo: 1, detail: '2h — traced the double write through settlement_ledger' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 3, detail: 'Pulled the last 90 days of batches: 41 duplicates, all from acquirer timeouts between 02:00 and 04:00 UTC.' },
      { who: 'acc-mina', kind: 'assignee', daysAgo: 6, detail: 'Assigned to Mina Park' },
      { who: 'acc-jonas', kind: 'comment', daysAgo: 5, detail: 'Can confirm the fee ledger is written by the settlement writer, not the billing writer.' },
      { who: 'acc-ana', kind: 'comment', daysAgo: 20, detail: 'Finance has a list of the affected merchants if you need a sample.' },
      { who: 'acc-ana', kind: 'reporter', daysAgo: 21, detail: 'Reported by Ana Ruiz' },
    ],
  },
  {
    key: 'PAY-398',
    summary: 'Reconcile acquirer payouts for JPY merchants',
    status: 'Done',
    statusCategory: 'done',
    priority: 'High',
    components: ['settlement-engine'],
    assignee: 'acc-mina',
    reporter: 'acc-ana',
    createdAt: 74,
    updatedAt: 40,
    labels: ['reconciliation'],
    events: [
      { who: 'acc-mina', kind: 'comment', daysAgo: 40, detail: 'Acquirer sends payout totals in yen with no minor units. The reconciliation table was assuming cents, which is why the daily break was 100x.' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 41, detail: 'Added a per-currency exponent map and backfilled 60 days. Break is 0 for the last 12 runs.' },
      { who: 'acc-mina', kind: 'transition', daysAgo: 42, detail: 'Moved to Done' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 43, detail: 'Worth noting for future: the acquirer file has a footer row we were treating as a transaction.' },
      { who: 'acc-mina', kind: 'worklog', daysAgo: 45, detail: '4h — currency exponent map and backfill' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 46, detail: 'Backfill of 60 days finished, break is zero on the last twelve runs.' },
      { who: 'acc-jonas', kind: 'comment', daysAgo: 42, detail: 'Nice catch. Reviewed the exponent map, only JPY and KRW are zero-decimal here.' },
      { who: 'acc-mina', kind: 'worklog', daysAgo: 44, detail: '6h — reconciliation backfill' },
    ],
  },
  {
    key: 'PAY-377',
    summary: 'Dead-letter queue replay drops settlement records',
    status: 'Done',
    statusCategory: 'done',
    priority: 'Highest',
    components: ['settlement-engine'],
    assignee: 'acc-mina',
    reporter: 'acc-jonas',
    createdAt: 96,
    updatedAt: 70,
    labels: ['reliability'],
    events: [
      { who: 'acc-mina', kind: 'comment', daysAgo: 70, detail: 'Replay reads the DLQ with a 30-second visibility timeout, so anything that takes longer than 30s is handed to a second consumer. That is the source of the "drops".' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 71, detail: 'Fixed by draining into a staging topic first, then replaying with a per-record ack. Documented the failure mode in the settlement runbook.' },
      { who: 'acc-mina', kind: 'doc-edit', daysAgo: 71, detail: 'Rewrote the issue description with the failure timeline' },
      { who: 'acc-sam', kind: 'comment', daysAgo: 70, detail: 'Read the runbook, this is the clearest postmortem we have.' },
      { who: 'acc-jonas', kind: 'reporter', daysAgo: 96, detail: 'Reported by Jonas Weber' },
    ],
  },
  {
    key: 'PAY-455',
    summary: 'Settlement runbook does not cover acquirer timeouts',
    status: 'To do',
    statusCategory: 'todo',
    priority: 'Medium',
    components: ['settlement-engine'],
    reporter: 'acc-priya',
    createdAt: 18,
    updatedAt: 9,
    labels: ['documentation'],
    events: [
      { who: 'acc-mina', kind: 'doc-edit', daysAgo: 9, detail: 'Added a "timeouts" section to the runbook draft' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 8, detail: 'Wrote the timeout section. Still missing the acquirer-specific contact path, that is with finance.' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 9, detail: 'I have the steps in my head, not in the page yet. Will write them up.' },
      { who: 'acc-priya', kind: 'reporter', daysAgo: 18, detail: 'Reported by Priya Shah' },
    ],
  },
  {
    key: 'PAY-461',
    summary: 'Add idempotency keys to the settlement API',
    status: 'In progress',
    statusCategory: 'in-progress',
    priority: 'High',
    components: ['settlement-engine'],
    assignee: 'acc-mina',
    reporter: 'acc-priya',
    createdAt: 12,
    updatedAt: 6,
    labels: ['api'],
    events: [
      { who: 'acc-mina', kind: 'comment', daysAgo: 6, detail: 'Key derived from batch id + merchant id + run date. Stored in the settlement table with a 7-day TTL.' },
      { who: 'acc-mina', kind: 'comment', daysAgo: 4, detail: 'Edge case: a batch retried after the TTL expires would get a new key. Keeping the TTL longer than the acquirer retry window avoids it.' },
      { who: 'acc-mina', kind: 'worklog', daysAgo: 5, detail: '3h — idempotency table and migration' },
      { who: 'acc-mina', kind: 'transition', daysAgo: 7, detail: 'Moved to In progress' },
      { who: 'acc-mina', kind: 'assignee', daysAgo: 8, detail: 'Assigned to Mina Park' },
      { who: 'acc-priya', kind: 'comment', daysAgo: 10, detail: 'Please keep the key stable across replays, the reconciliation job depends on it.' },
      { who: 'acc-priya', kind: 'reporter', daysAgo: 12, detail: 'Reported by Priya Shah' },
    ],
  },

  /* ---------------- ledger-api: healthy, three people --------------------------- */
  {
    key: 'PAY-320',
    summary: 'Ledger double-entry validation misses reversed entries',
    status: 'Done',
    statusCategory: 'done',
    priority: 'High',
    components: ['ledger-api'],
    assignee: 'acc-ana',
    reporter: 'acc-jonas',
    createdAt: 128,
    updatedAt: 98,
    labels: ['correctness'],
    events: [
      { who: 'acc-ana', kind: 'comment', daysAgo: 100, detail: 'Validation ran before the reversal was applied. Moving it after gives us the right invariant.' },
      { who: 'acc-jonas', kind: 'comment', daysAgo: 99, detail: 'Agreed. Also added a property test that generates random reversals.' },
      { who: 'acc-priya', kind: 'comment', daysAgo: 98, detail: 'Merged. The ledger invariant now holds for 1M generated entries.' },
      { who: 'acc-ana', kind: 'transition', daysAgo: 98, detail: 'Moved to Done' },
      { who: 'acc-jonas', kind: 'reporter', daysAgo: 128, detail: 'Reported by Jonas Weber' },
    ],
  },
  {
    key: 'PAY-356',
    summary: 'Ledger read replica lag spikes at month end',
    status: 'In progress',
    statusCategory: 'in-progress',
    priority: 'High',
    components: ['ledger-api'],
    assignee: 'acc-jonas',
    reporter: 'acc-ana',
    createdAt: 34,
    updatedAt: 8,
    labels: ['performance'],
    events: [
      { who: 'acc-jonas', kind: 'comment', daysAgo: 8, detail: 'Lag tracks the reporting query, not the write volume. Reporting hits the replica with a full scan every 5 minutes.' },
      { who: 'acc-priya', kind: 'comment', daysAgo: 10, detail: 'We can move that scan to the analytics replica, it has a 15-minute SLA anyway.' },
      { who: 'acc-jonas', kind: 'worklog', daysAgo: 9, detail: '3h — profiled replica queries' },
      { who: 'acc-jonas', kind: 'transition', daysAgo: 11, detail: 'Moved to In progress' },
      { who: 'acc-ana', kind: 'comment', daysAgo: 12, detail: 'Month-end is next week, so this is worth fixing now.' },
      { who: 'acc-ana', kind: 'reporter', daysAgo: 34, detail: 'Reported by Ana Ruiz' },
    ],
  },
  {
    key: 'PAY-401',
    summary: 'Backfill ledger partitions for 2025',
    status: 'Done',
    statusCategory: 'done',
    priority: 'Medium',
    components: ['ledger-api'],
    assignee: 'acc-priya',
    reporter: 'acc-ana',
    createdAt: 40,
    updatedAt: 30,
    labels: ['migration'],
    events: [
      { who: 'acc-priya', kind: 'comment', daysAgo: 30, detail: 'Backfill done in 4 chunks, 12 minutes total, no lock contention.' },
      { who: 'acc-ana', kind: 'comment', daysAgo: 31, detail: 'Checked row counts against the source, all partitions match.' },
      { who: 'acc-priya', kind: 'transition', daysAgo: 31, detail: 'Moved to Done' },
      { who: 'acc-jonas', kind: 'comment', daysAgo: 33, detail: 'Left the old partitions in place for a week, then dropped them.' },
      { who: 'acc-ana', kind: 'reporter', daysAgo: 40, detail: 'Reported by Ana Ruiz' },
    ],
  },
  {
    key: 'PAY-449',
    summary: 'Ledger API rate limits are undocumented',
    status: 'To do',
    statusCategory: 'todo',
    priority: 'Low',
    components: ['ledger-api'],
    reporter: 'acc-jonas',
    createdAt: 16,
    updatedAt: 12,
    labels: ['documentation'],
    events: [
      { who: 'acc-priya', kind: 'comment', daysAgo: 12, detail: 'Limits are 200 rps per client, burst 400. I will add them to the API page.' },
      { who: 'acc-ana', kind: 'comment', daysAgo: 14, detail: 'Also worth documenting the 429 backoff header.' },
      { who: 'acc-jonas', kind: 'reporter', daysAgo: 16, detail: 'Reported by Jonas Weber' },
    ],
  },

  /* ---------------- fraud-rules: knowledge left with the person who left ------- */
  {
    key: 'PAY-210',
    summary: 'Fraud rule regression blocks refunds over 30 days old',
    status: 'Done',
    statusCategory: 'done',
    priority: 'Highest',
    components: ['fraud-rules'],
    assignee: 'acc-tobias',
    reporter: 'acc-leah',
    createdAt: 200,
    updatedAt: 178,
    labels: ['regression'],
    events: [
      { who: 'acc-tobias', kind: 'comment', daysAgo: 180, detail: 'The refund window rule was copied from the chargeback rule and inherited its 30-day cut-off. Refunds need their own window.' },
      { who: 'acc-tobias', kind: 'comment', daysAgo: 181, detail: 'Split the rule set, deployed behind a flag, and ran it in shadow mode for two days before switching.' },
      { who: 'acc-tobias', kind: 'doc-edit', daysAgo: 181, detail: 'Documented the rule precedence order in the description' },
      { who: 'acc-leah', kind: 'comment', daysAgo: 179, detail: 'Shadow run showed zero disagreement on the last 10k refunds.' },
      { who: 'acc-tobias', kind: 'transition', daysAgo: 178, detail: 'Moved to Done' },
      { who: 'acc-leah', kind: 'reporter', daysAgo: 200, detail: 'Reported by Leah Kim' },
    ],
  },
  {
    key: 'PAY-266',
    summary: 'Velocity check times out for marketplaces with many sub-merchants',
    status: 'Done',
    statusCategory: 'done',
    priority: 'High',
    components: ['fraud-rules'],
    assignee: 'acc-tobias',
    reporter: 'acc-diego',
    createdAt: 170,
    updatedAt: 150,
    labels: ['performance'],
    events: [
      { who: 'acc-tobias', kind: 'comment', daysAgo: 150, detail: 'We were doing one lookup per sub-merchant inside the rule. Batching by marketplace brought p99 from 1.8s to 90ms.' },
      { who: 'acc-tobias', kind: 'worklog', daysAgo: 151, detail: '5h — batched velocity lookups' },
      { who: 'acc-leah', kind: 'comment', daysAgo: 149, detail: 'Confirmed on the marketplace test tenant.' },
      { who: 'acc-tobias', kind: 'transition', daysAgo: 149, detail: 'Moved to Done' },
      { who: 'acc-diego', kind: 'reporter', daysAgo: 170, detail: 'Reported by Diego Santos' },
    ],
  },
  {
    key: 'PAY-470',
    summary: '3DS decision path for marketplaces is not modelled',
    status: 'To do',
    statusCategory: 'todo',
    priority: 'High',
    components: ['fraud-rules'],
    reporter: 'acc-diego',
    createdAt: 14,
    updatedAt: 140,
    labels: ['fraud', '3ds'],
    events: [
      { who: 'acc-tobias', kind: 'comment', daysAgo: 141, detail: 'Marketplace 3DS has to be decided at the sub-merchant level, not the cart level. The current rule engine only sees the cart.' },
      { who: 'acc-tobias', kind: 'doc-edit', daysAgo: 140, detail: 'Wrote down the two options we discussed' },
    ],
  },

  /* ---------------- reporting-etl: nobody knows it ----------------------------- */
  {
    key: 'PAY-120',
    summary: 'Nightly ETL fails on NaN amounts from legacy import',
    status: 'To do',
    statusCategory: 'todo',
    priority: 'Medium',
    components: ['reporting-etl'],
    reporter: 'acc-ana',
    createdAt: 240,
    updatedAt: 240,
    labels: ['etl'],
    events: [],
  },
  {
    key: 'PAY-133',
    summary: 'ETL schema drift detector false-positives on nullable columns',
    status: 'To do',
    statusCategory: 'todo',
    priority: 'Low',
    components: ['reporting-etl'],
    assignee: 'acc-diego',
    reporter: 'acc-diego',
    createdAt: 220,
    updatedAt: 205,
    labels: ['etl'],
    events: [
      { who: 'acc-diego', kind: 'comment', daysAgo: 205, detail: 'I only touched the alert threshold, I do not know the schema comparison logic.' },
      { who: 'acc-diego', kind: 'reporter', daysAgo: 220, detail: 'Reported by Diego Santos' },
    ],
  },
  {
    key: 'PAY-141',
    summary: 'Dashboard refresh SLA is undefined',
    status: 'In progress',
    statusCategory: 'in-progress',
    priority: 'Low',
    components: ['reporting-etl'],
    assignee: 'acc-diego',
    reporter: 'acc-ana',
    createdAt: 215,
    updatedAt: 210,
    labels: ['sla'],
    events: [
      { who: 'acc-diego', kind: 'comment', daysAgo: 210, detail: 'Taking a first pass, but the refresh pipeline was built before I joined.' },
      { who: 'acc-ana', kind: 'reporter', daysAgo: 215, detail: 'Reported by Ana Ruiz' },
    ],
  },

  /* ---------------- checkout-ui: healthy, recently shared ---------------------- */
  {
    key: 'PAY-380',
    summary: 'Checkout card form fails WCAG focus order',
    status: 'Done',
    statusCategory: 'done',
    priority: 'Medium',
    components: ['checkout-ui'],
    assignee: 'acc-leah',
    reporter: 'acc-diego',
    createdAt: 70,
    updatedAt: 59,
    labels: ['accessibility'],
    events: [
      { who: 'acc-leah', kind: 'comment', daysAgo: 60, detail: 'Tab order followed visual order but skipped the saved-card radio group. Fixed with a roving tabindex.' },
      { who: 'acc-diego', kind: 'comment', daysAgo: 62, detail: 'Tested with VoiceOver, the card number field now announces the brand correctly.' },
      { who: 'acc-leah', kind: 'transition', daysAgo: 59, detail: 'Moved to Done' },
      { who: 'acc-diego', kind: 'reporter', daysAgo: 70, detail: 'Reported by Diego Santos' },
    ],
  },
  {
    key: 'PAY-420',
    summary: 'Apple Pay retry loses the merchant context',
    status: 'In progress',
    statusCategory: 'in-progress',
    priority: 'High',
    components: ['checkout-ui'],
    assignee: 'acc-diego',
    reporter: 'acc-sam',
    createdAt: 20,
    updatedAt: 3,
    labels: ['payments'],
    events: [
      { who: 'acc-diego', kind: 'comment', daysAgo: 4, detail: 'On retry the payment sheet is recreated from the token only, so merchant id and order id are dropped. Passing the original request through fixes it.' },
      { who: 'acc-leah', kind: 'comment', daysAgo: 6, detail: 'Same pattern as the Google Pay retry fix in March — worth extracting a shared helper.' },
      { who: 'acc-sam', kind: 'comment', daysAgo: 3, detail: 'I can write the shared helper if we agree on the shape.' },
      { who: 'acc-diego', kind: 'transition', daysAgo: 5, detail: 'Moved to In progress' },
      { who: 'acc-sam', kind: 'reporter', daysAgo: 20, detail: 'Reported by Sam Okafor' },
    ],
  },
  {
    key: 'PAY-431',
    summary: 'Address autocomplete sends partial queries to the provider',
    status: 'To do',
    statusCategory: 'todo',
    priority: 'Medium',
    components: ['checkout-ui'],
    reporter: 'acc-leah',
    createdAt: 26,
    updatedAt: 15,
    labels: ['privacy'],
    events: [
      { who: 'acc-sam', kind: 'comment', daysAgo: 15, detail: 'Debounce is 120ms, which is short enough that most users send 4-5 prefixes. 300ms cuts it to 1-2.' },
      { who: 'acc-leah', kind: 'comment', daysAgo: 16, detail: 'Agreed. Also check the billing per request — this may be cheaper too.' },
      { who: 'acc-leah', kind: 'reporter', daysAgo: 26, detail: 'Reported by Leah Kim' },
    ],
  },
];

/** Expand the seed into the issue snapshots + evidence events the scoring layer reads. */
export function buildDataset(): { issues: IssueSnapshot[]; events: EvidenceBundle['events'] } {
  const issues: IssueSnapshot[] = [];
  const events: EvidenceBundle['events'] = [];

  for (const seed of SEED) {
    const lastEvent = seed.events.reduce((min, e) => Math.min(min, e.daysAgo), seed.updatedAt);
    issues.push({
      key: seed.key,
      summary: seed.summary,
      status: seed.status,
      statusCategory: seed.statusCategory,
      priority: seed.priority,
      components: seed.components,
      assigneeId: seed.assignee,
      reporterId: seed.reporter,
      createdAt: ago(seed.createdAt, 9),
      updatedAt: ago(Math.min(lastEvent, seed.updatedAt)),
      labels: seed.labels,
    });
    for (const e of seed.events) {
      events.push({
        accountId: e.who,
        kind: e.kind,
        at: ago(e.daysAgo),
        issueKey: seed.key,
        detail: e.detail,
      });
    }
  }

  return { issues, events };
}

export const DEMO_COMPONENTS = [
  { name: 'checkout-ui', description: 'Web checkout and payment sheet' },
  { name: 'fraud-rules', description: 'Risk scoring and rule engine' },
  { name: 'ledger-api', description: 'Double-entry ledger and read APIs' },
  { name: 'reporting-etl', description: 'Nightly ETL and dashboards' },
  { name: 'settlement-engine', description: 'Acquirer settlement, retries and reconciliation' },
];

/** Local, in-memory implementation of KnowledgeSource over the seeded dataset. */
export function createFixtureSource(asOfIso = AS_OF): KnowledgeSource {
  const dataset = buildDataset();
  const comments: { issueKey: string; body: string }[] = [];

  const bundleFor = (component: string, focusIssueKey?: string): EvidenceBundle => {
    const issues = dataset.issues.filter((i) => i.components.includes(component));
    const keys = new Set(issues.map((i) => i.key));
    return {
      project: PROJECT,
      component,
      issues,
      events: dataset.events.filter((e) => keys.has(e.issueKey)),
      people: PEOPLE,
      focusIssueKey,
      fetchedAt: asOfIso,
      source: 'fixture',
    };
  };

  return {
    kind: 'fixture',
    async describeProject() {
      return PROJECT;
    },
    async listComponents() {
      return DEMO_COMPONENTS;
    },
    async loadComponent(component: string) {
      if (!DEMO_COMPONENTS.some((c) => c.name === component)) {
        throw new Error(`Unknown component "${component}"`);
      }
      return bundleFor(component);
    },
    async loadIssue(issueKey: string) {
      const issue = dataset.issues.find((i) => i.key === issueKey);
      if (!issue) throw new Error(`Issue ${issueKey} was not found in this project.`);
      return bundleFor(issue.components[0], issue.key);
    },
    async commentOnIssue(issueKey: string, body: string) {
      comments.push({ issueKey, body });
      return { ok: true, url: `${PROJECT.siteUrl}/browse/${issueKey}` };
    },
  };
}
