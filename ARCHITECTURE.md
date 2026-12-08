# Architecture

## One idea, three surfaces

```
                     ┌──────────────────────────────┐
   Jira issue view ──▶ │  Custom UI (src/ui)          │
   Jira project page ─▶│  issue panel · knowledge map │
                     └───────────────┬──────────────┘
                                     │ invoke()
                     ┌───────────────▼──────────────┐
   Rovo agent  ──────▶ │  Handler layer (src/core/     │
   Rovo skill  ──────▶ │  handlers.ts)                │
   MCP clients ──────▶ │  issueInsight · knowledgeMap │
                     │  knowledgeGaps · handoffBrief │
                     └───────────────┬──────────────┘
                                     │ KnowledgeSource
                     ┌───────────────▼──────────────┐
                     │  Jira REST (backend/jira-source)│
                     │  comments · changelog · worklogs│
                     └──────────────────────────────┘
```

Everything the product shows comes from one place: `createHandlers(source)` in
`src/core/handlers.ts`. The Forge function builds it with `ForgeKnowledgeSource` (real
Jira), the tests and the local demo build it with `createFixtureSource()` (seeded data).
The UI, the Rovo actions and the five MCP tools all call the same four handler methods, so
the panel, the agent and Claude/Cursor see identical numbers.

## Layers

### `src/core/` — pure logic, no Atlassian imports

| File | Responsibility |
| --- | --- |
| `types.ts` | Evidence, issue, bundle and view-model types shared by every surface. |
| `scoring.ts` | Kind weights, 120-day half-life decay, diminishing returns, shares, confidence, `rankExperts`. |
| `busfactor.ts` | Bus factor at 50% coverage, knower definition, risk assessment, gap detection. |
| `insight.ts` | Builders: issue insight, knowledge map, handoff brief (the Markdown artifact). |
| `handlers.ts` | `KnowledgeSource` interface, input validation, handler factory, agent-facing text. |

Because this layer has no Forge dependency it is unit-tested directly (66 tests) and can be
reasoned about without a Jira site.

### `src/backend/` — the Forge function

- `jira-source.ts` implements `KnowledgeSource` over the Jira Cloud REST API:
  `/rest/api/3/search/jql` for component issues, then comments, changelog and worklogs per
  issue. Changelog entries are split into **status moves** (`field == status`) and
  **description rewrites** (`field == description`), which is how "doc edits" are detected
  without any Confluence dependency. Responses are cached in Forge storage for six hours,
  with the cache treated as best-effort so a storage failure never fails a request.
- `adf.ts` converts Jira's ADF rich text to plain text for evidence summaries, and turns
  the generated Markdown brief back into ADF for the "post as comment" action.
- `index.ts` defines the resolver for the two UI modules and the five exported action
  functions. Action inputs are validated (`normaliseIssueKey`) before any API call; the
  user's `accountId` is read from the Forge context, never from model input.

### `src/ui/` — Custom UI

React 18, built by Vite to `static/keystone/build`. `api.ts` is the only file that knows
whether it runs inside Forge (`@forge/bridge` `view.getContext()` + `invoke`) or in the demo
harness (`window.__KEYSTONE_DEMO__`), so the components are identical in both.

Two views: `IssuePanel` (hero knower, risk callout, ranked experts with expandable evidence,
recent activity, handoff brief modal) and `KnowledgeMapView` (summary stats, ranked gaps,
component table with inline detail).

### Rovo integration

| Module | What it contributes |
| --- | --- |
| `rovo:agent` | "Keystone" agent: prompt in `resources/agent/prompts/`, conversation starters, the four read tools, and the `handoff-briefer` skill. |
| `rovo:skill` | `skills/handoff-briefer/SKILL.md` — a reusable playbook with `allowed-tools: who-knows-issue component-bus-factor draft-handoff-brief` and matching `dependencies.tools`. |
| `rovo:mcp` | Exposes the five actions as MCP tools for Rovo Studio agents and third-party MCP clients (`https://mcp.atlassian.com/forge/<appId>`). |

The skill exists because the hard part is not fetching numbers, it is *interpreting* them:
the difference between a relative score and an absolute share, why an inactive account
matters, and when to say "the evidence is thin".

## Data flow for one screenshot

1. UI calls `invoke('getIssueInsight', { issueKey: 'PAY-412' })`.
2. Resolver reads `context.extension.issue.key` for validation and the project key.
3. `ForgeKnowledgeSource.loadIssue` fetches the issue, resolves its component, then loads
   the component bundle (search + comments + changelog + worklogs, cached for 6h).
4. `buildIssueInsight` ranks the people by weighted, decayed evidence, then calls
   `assessRisk` for bus factor and level.
5. The view model goes back to the UI, which renders shares, evidence lines and the risk
   callout. The same call from the agent returns `formatWhoKnows(...)` plus structured JSON.

## Design decisions worth defending

- **Relative score vs absolute share.** Score (0–100) answers "who knows more than whom in
  this component"; share answers "how much of the knowledge is at risk". Mixing them is how
  expertise tools mislead, so both are shown and only share feeds the bus factor.
- **A knower needs volume *and* recency.** Otherwise a component where one person left two
  old comments looks "fully covered" simply because there is nobody to compare against. The
  `knowers` count catches that and produces the `no-known-expert` gap.
- **Inactive accounts escalate risk.** Knowledge held by a deactivated account cannot be
  asked for; that is the case the product exists to surface.
- **No LLM in the loop.** The scoring is deterministic and reproducible. Rovo supplies
  language; Keystone supplies facts, which is also why the same answer works over MCP.
