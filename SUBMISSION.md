# Codegeist 2026 submission — state of play

Deadline: **2026-12-23 05:00 KST** (Dec 22, 12:00 PST). Judging Jan 5 – Feb 3, 2027.

## What is already done and verified here

| Item | State | Evidence |
| --- | --- | --- |
| Topic selection | Apps for Software Teams + Rovo agents + Atlassian MCP (3 of 4 bonus pools; Teamwork Graph and Marketplace not targeted) | see below |
| Forge app source | Complete: 2 UI modules, 5 actions, 1 skill, 1 agent, 1 MCP server | `manifest.yml` |
| Manifest validity | **0 errors, 0 warnings** from Atlassian's own validator (`@forge/manifest` 13.10.0, FULL mode) | `node scripts/validate-manifest.mjs` |
| Unit tests | **66 passed / 66** across 5 files | `npm test` |
| Type check | Clean | `npx tsc --noEmit` |
| UI build | 241 modules → `static/keystone/build` (index.html, 3 chunks, icon) | `npm run build:ui` |
| Local demo | Real bundle + real handler layer over seeded data, captured with Playwright | `demo/server.mjs`, `scripts/capture.py` |
| Screenshots | 7 PNG @2x in `downloads/codegeist2026_frames/` | — |
| Demo video | `downloads/codegeist2026_demo.mp4` (built from those frames, no voice-over) | — |
| README / architecture | Written | `README.md`, `ARCHITECTURE.md` |

## What still needs a human (cannot be done from this sandbox)

These steps need an authenticated Atlassian session and, for the last two, the user's name
on an external submission.

1. **Atlassian account + site** — sign in to <https://developer.atlassian.com/console/myapps/>
   with `drchamchi2@gmail.com` (free account, free Jira site). No developer site exists yet
   as far as this environment can tell: nothing has ever been registered under it.
2. **Forge login and registration**
   ```bash
   npm install -g @forge/cli
   forge login            # browser sign-in as drchamchi2@gmail.com
   forge register         # writes a real app.id into manifest.yml
   npm run build:ui
   forge deploy
   forge install          # pick the Jira site
   ```
3. **Installation link for judges** — developer console → the app → **Distribution** →
   Edit → **Sharing** → save → copy the installation link. (Not-sharing apps can only be
   installed by app contributors, so this step is mandatory for judging.)
4. **YouTube** — upload the demo video as **public** (unlisted will not satisfy the rules).
5. **Devpost** — join the hackathon with the Devpost account, then submit.

## Submission form fields

| Field | Value |
| --- | --- |
| Project name | Keystone for Jira — who actually knows the work |
| Elevator pitch | Keystone reads the comments, status moves and worklogs your team already leaves in Jira, scores them into an expertise map, and tells you who really knows each component, its bus factor, and what to hand over before that person is gone. |
| Category | **Apps for Software Teams** |
| Bonus: Best Agents — Rovo/Assignable agents | Yes — `rovo:agent` (Keystone agent) + `rovo:skill` (`handoff-briefer`) |
| Bonus: Best app with Atlassian MCP | Yes — `rovo:mcp` exposes 5 tools |
| Bonus: Teamwork Graph | No (not claimed) |
| Bonus: Marketplace published | No (not claimed) |
| Installation link | from step 3 |
| Demo video | YouTube URL, public, < 5 min |
| Repo | GitHub repo (see below) |
| Built with | Forge, Node.js 22, TypeScript, React 18, Vite, Rovo agents, Rovo skills, Rovo MCP, Jira REST API v3 |

The "Explanation" box should say, in one paragraph: the app is Forge-native (function +
Custom UI + 5 actions), reads only Jira REST data the user can already see, computes the
ranking deterministically (no LLM), and exposes the identical answers through the issue
panel, a Rovo agent, a reusable Rovo skill and an MCP server — the bonus-prize specifics are
the `rovo:agent`/`rovo:skill` modules and the `rovo:mcp` module with five tools.

## Deliberate non-claims

- **Teamwork Graph bonus** would need the TWG connector/API (`connectModules`/TWG EAP); it is
  a different data model and was out of scope for a 2-week build.
- **Marketplace bonus** requires submitting for listing, which is a legal commitment in the
  owner's Atlassian developer account (terms, review, revenue share). That is the owner's
  call, not something to do on their behalf. If they want the extra $1,500 pool, the same
  build can be submitted for listing as-is; no licensing is enabled in the manifest, which
  is compatible with the "submitted for listing" route.
- **`app.rovo` metadata**: Atlassian requires it from **2027-01-05** for apps that ship
  `rovo:skill`/`rovo:mcp`, but the published manifest schema (13.10.0, the one the Forge CLI
  validates against today) rejects it as an unknown property. The block is therefore present
  but commented out in `manifest.yml`, and re-added after the CLI ships the schema — the
  deploy for judging happens well before that date, and installed apps keep working.

## Eligibility check

Korea (Republic of) is **not** on the excluded list (only the DPRK is). The rules exclude
employees/agents of the promotion entities and anyone on U.S. sanctions lists. Registration
and submission are free.

## Demo video script (what the mp4 follows)

| Time | Beat |
| --- | --- |
| 0:00 | Title — "Keystone: who actually knows the work?" |
| 0:08 | The problem — Jira records who is assigned, not who knows |
| 0:20 | Issue panel — ranked knowers, 58% held by one person |
| 0:45 | Evidence — why the ranking is trustworthy |
| 1:05 | Handoff brief — the artifact you can send |
| 1:30 | Knowledge Map — 5 components, 5 gaps, who left |
| 2:00 | Rovo agent + MCP tools — same answers for any agent |
| 2:30 | Tests and manifest validation — what "working" means |
| 2:50 | Close — categories and one-line pitch |
