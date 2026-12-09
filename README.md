# Keystone for Jira

**Who actually knows this work — and how much of it walks out of the door with them.**

Keystone is a Forge app for Jira that reads the work history your team already leaves
behind (comments, status moves, worklogs, description rewrites, assignment and reporter
history), scores it into an expertise map, and answers the question every handoff gets
wrong: *who really knows this?*

Built for **Codegeist 2026** — Apps for Software Teams, plus the Rovo agents and Atlassian
MCP bonus categories.

## Screenshots

| | |
| --- | --- |
| ![Issue panel](docs/screenshots/issue-panel.png) | ![Evidence](docs/screenshots/evidence.png) |
| The issue panel: ranked knowers, shares, risk headline | Every ranking opens up to its evidence |
| ![Handoff brief](docs/screenshots/handoff-brief.png) | ![Knowledge map](docs/screenshots/knowledge-map.png) |
| The handoff brief, ready to send or post as a comment | The project's Knowledge Map, ranked by bus factor |

A 2-minute demo video (no voice-over, captions only) walks the same flows and shows the
real test and manifest output: <https://youtu.be/oGAT3Z-6Y7s>. `node scripts/render_video.py`
regenerates it from the captured screens.

Repository: <https://github.com/drchamchi2-oss/keystone-for-jira>

---

## The problem

Jira records *who is assigned*, not *who knows*. So when the one person who has debugged a
component for two years is on holiday, leaving, or simply not on the ticket, the team finds
out the expensive way. The knowledge exists — it is in comments, status moves and worklogs
— but nobody can see its shape.

## What Keystone does

| Surface | What the team gets |
| --- | --- |
| **Issue panel** (`jira:issuePanel`) | Ranked knowers for the issue's component, each with the evidence behind the ranking, the risk level, and a one-click **handoff brief**. |
| **Knowledge Map** (`jira:projectPage`) | Every component by bus factor, top knower, knowledge share and last activity, with a ranked list of gaps to fix first (single point, no known expert, stale knowledge). |
| **Rovo agent** (`rovo:agent`) | "Who really knows PAY-412?", "Which components depend on one person?", "Draft a handoff brief for the settlement work." |
| **Rovo skill** (`rovo:skill`) | `handoff-briefer` — a packaged playbook other agents can reuse, with the tools it needs declared. |
| **MCP tools** (`rovo:mcp`) | `who-knows-issue`, `component-bus-factor`, `find-knowledge-gaps`, `draft-handoff-brief`, `share-handoff-brief` — usable from Rovo Studio custom agents and third-party MCP clients. |

## Why the numbers mean something

Every signal is weighted by **kind**, **recency** and **volume with diminishing returns**:

```
raw(person) = Σ  w(kind) · 2^(−age / 120 days) / (1 + 0.2 · i)      (i = rank of the signal)
```

- `w(kind)`: review 1.0 · comment 0.9 · description edit 0.6 · assignment 0.55 · worklog 0.45 ·
  report 0.4 · status move 0.35.
- Half-life of 120 days, so last week's debugging beats a 2019 comment.
- `1/(1+0.2i)` gives diminishing returns: forty drive-by comments do not outrank the person
  who actually fixed it twice.

From those scores Keystone derives:

- **share** — the part of the component's total evidence a person holds.
- **bus factor** — how many people must leave before **50%** of the knowledge is gone.
- **knowers** — people with at least 3 signals *and* 1.5 recency-corrected touches. Two old
  comments do not make an expert, even when nobody else has touched the component.
- **risk** — critical / high / medium / low / unknown, escalated when the top knower's
  account is deactivated (knowledge you cannot ask for).

All of this is plain TypeScript in `src/core/`, with no Atlassian SDK dependency, so it is
unit-tested directly and reused unchanged by the UI, the Rovo actions and the MCP tools.

## Try it without a Jira site

The same handler layer runs against a seeded Payments Platform dataset — the exact shape the
Jira source produces:

```bash
npm ci
npm run build:ui
node scripts/build-demo.mjs
node demo/server.mjs
# issue panel  ->  http://127.0.0.1:4100/?view=issue&issue=PAY-412
# knowledge map -> http://127.0.0.1:4100/?view=map
```

The screenshots and the demo video in this repo were captured from that build with
Playwright (`python3 scripts/capture.py`), not from mock-ups.

## Deploy to a Jira site

```bash
npm install -g @forge/cli        # Forge CLI (free)
forge login                      # your Atlassian account
forge register                   # creates the app and writes a real app.id into manifest.yml
npm run build:ui                 # Custom UI bundle -> static/keystone/build
forge deploy
forge install                    # choose a Jira site
```

Requirements: Jira Cloud site, Forge CLI 16, Node.js 22.23.4+.

`manifest.yml` already carries the registered app id
(`ari:cloud:ecosystem::app/9faba130-e1fd-4eb5-8f64-af886a8a8405`), so `forge register` is not
needed again — running it would issue a new app id and cut the app off from its existing
deployment and storage. Deploy to **production** (`forge deploy -e production`); the sharing
installation link points at the production environment. If a site already has the app
installed, bump `version` in `package.json` before `forge deploy`.

Note for the bundler: `tsconfig.json` must not set `noEmit: true`, or `forge deploy` fails
with "TypeScript emitted no output". Typechecking still runs with `npm run typecheck`
(`tsc --noEmit`).

## Install it (Codegeist 2026 judges)

Keystone is deployed to the **production** Forge environment with sharing enabled, so it can
be installed from a link with no configuration step:

- **Installation link:** <https://tinyurl.com/243d6mte> — a shortened redirect to the signed
  Atlassian installation URL (the signed URL is 1,452 characters, longer than Devpost's
  255-character link field; the full URL is in [`docs/install.html`](docs/install.html)).
- **App id:** `ari:cloud:ecosystem::app/9faba130-e1fd-4eb5-8f64-af886a8a8405`
- **Deployed version:** 2.0.0, production environment (eligible for Runs on Atlassian)
- **Devpost submission:** <https://devpost.com/software/keystone-for-jira-who-actually-knows-the-work>
- **Demo video:** <https://youtu.be/oGAT3Z-6Y7s>

Sign in to a Jira Cloud site as an admin, open the installation link, pick the site and
install. Then open any issue → **Apps** → **Keystone · who knows this**, and any project →
**Apps** → **Knowledge Map**.

## Scopes

| Scope | Why |
| --- | --- |
| `read:jira-work` | Issues, comments, changelog, worklogs, components |
| `read:jira-user` | Display names of the people behind the evidence |
| `write:jira-work` | Optional: posting a handoff brief as an issue comment |
| `storage:app` | Six-hour cache of component evidence |

No data leaves Atlassian. Keystone does not call any LLM; the Rovo agent supplies the
language, Keystone supplies the facts.

## Tests

```bash
npm test        # 66 unit tests: scoring, bus factor, gaps, handlers, ADF, manifest contract
npm run typecheck
```

The manifest test file re-checks the Forge contract itself: unique module keys, every
`rovo:mcp` tool and `rovo:skill` dependency pointing at a real action, `app.rovo` limits,
`SKILL.md` frontmatter rules (name = folder, description length, allowed-tools covering the
declared dependencies), and the built UI bundle actually existing where the manifest says.

`npm run validate:manifest` runs Atlassian's own manifest validator (the package the Forge
CLI uses) against `manifest.yml` — currently 0 errors, 0 warnings.

## Repository layout

```
manifest.yml              Forge modules: issue panel, project page, 5 actions, skill, agent, MCP
src/core/                 scoring, bus factor, gaps, insight builders, handler layer (pure)
src/backend/              Forge function: Jira REST source, cache, ADF, resolver + actions
src/ui/                   Custom UI (React) — issue panel and knowledge map
skills/handoff-briefer/   rovo:skill package (SKILL.md playbook)
resources/agent/          Rovo agent prompt
fixtures/                 Seeded Payments Platform dataset used by tests and the demo
demo/                     Local harness that serves the real bundle over the seeded data
tests/                    66 unit tests
scripts/                  build-demo, capture (Playwright), inspect
```

## Licence

MIT. The seeded dataset is fictional.
