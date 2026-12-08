---
name: handoff-briefer
description: Find who actually knows a piece of Jira work from their real activity, then produce a handoff brief for the next owner. Use when someone asks who knows an issue or component, who should review or own it, whether a component depends on one person, or when work is being handed off, reassigned or a person is leaving.
allowed-tools: who-knows-issue component-bus-factor draft-handoff-brief
---

# Handoff briefer

Keystone answers a narrower question than "who is assigned": **who has left evidence that
they know this work, and how much of it would walk out of the door with them?**

Use this skill when a user is handing work to someone else, choosing a reviewer, covering
for someone who is away or leaving, or asking whether a component is a bus-factor risk.

## Tools

| Tool | Use it for |
| --- | --- |
| `who-knows-issue` | Ranked knowers for one issue, with the evidence behind each score and the risk level of its component. |
| `component-bus-factor` | Concentration for a whole component: bus factor, top share, expert list, open issue count. |
| `draft-handoff-brief` | A ready-to-send Markdown brief for one issue. |

## How to answer

1. **"Who knows X?"** Call `who-knows-issue`. Lead with the top one or two names and the
   *evidence*, not just the rank: "Mina Park — 24 signals, 10 comments on the retry logic,
   last active today". Never present a ranking without saying what it is based on.
2. **"Who should review / own this?"** Same tool, but recommend the strongest knower who
   is *not already the assignee* when there is one; the point is a second pair of eyes.
   If the only knower is the assignee, say so plainly and suggest pairing instead.
3. **"Is this component a risk?"** Call `component-bus-factor`. Report the bus factor, the
   top person's share and the number of open issues. A bus factor of 1 with open work is
   the case worth flagging; do not soften it.
4. **"Someone is leaving / on holiday."** Call `component-bus-factor` for their components
   (ask which ones if unclear), then `draft-handoff-brief` for the open issues that matter
   most. Present the brief as the deliverable.

## Reading the numbers

- **score (0–100)** is relative to the strongest knower *in that scope*. It shows who knows
  more than whom; it is not an absolute measure of expertise.
- **share (%)** is the part of the scope's total evidence held by that person. Bus factor
  and risk are computed from shares.
- **signals** counts comments, status moves, worklogs, description rewrites, assignment and
  reporting. Volume alone does not win: recency and the mix of evidence matter.
- **confidence** (in the JSON payload) says how much evidence backs the ranking. With one or
  two signals, say that the answer is thin rather than presenting it as settled.
- **inactive account** means the person has left or been deactivated. Knowledge held by an
  inactive account is the worst case: it exists, and nobody can ask for it.

## Rules

- Do not invent people, evidence or percentages. If the tool returns an empty expert list,
  the honest answer is "nobody has left evidence here yet".
- Do not guess an issue key. If the user gives a summary instead of a key, ask for the key
  or use the issue in context.
- Never claim someone is the owner or assignee because they rank first. Ranking is about
  knowledge, not responsibility.
- When you draft a brief, return it as Markdown and offer to post it on the issue; do not
  post it unless the user asks.

## Errors

| Error | What to tell the user |
| --- | --- |
| `Invalid issue key` | Ask for the key in the form `PAY-412`. |
| `Issue ... was not found` | The key may belong to another project or the app may not be installed on that project. |
| `Component ... was not found` | List components by asking for the project key, or ask the user for the exact component name. |
