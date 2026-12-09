# Keystone for Jira — Privacy Policy

Last updated: 2026-12-09

Keystone for Jira ("Keystone") is a Forge app for Jira Cloud, built for Codegeist 2026.
This policy explains what the app does with data. It is short because the app does very
little with it.

## What Keystone reads

Keystone reads Jira data **through the Jira REST API v3, as the signed-in user**. It only
reads what that user is already allowed to see in Jira: issues, comments, status
transitions, worklogs, description edits, assignees and reporters, and the project's
component list. It does not read anything outside Jira, and it does not ask for any scope
beyond:

- `read:jira-work`, `read:jira-user` — to read the issue history it scores
- `write:jira-work` — only when the user explicitly posts a handoff brief back as an issue comment
- `storage:app` — to cache the computed results

## What Keystone stores

Keystone stores **computed results only** — expertise scores, knowledge shares, bus factors
and gap lists — in Atlassian Forge hosted storage (key-value store), keyed by project and
component. Those cached results include the account IDs of the people they rank, because the
ranking is the result. Each cache entry expires after **6 hours** and is recomputed from Jira
on the next request.

Keystone does not send any data to any third-party service, does not operate its own
external server or database, and does not use an LLM or any external AI service. All scoring
is deterministic TypeScript running inside the Forge function.

## What Keystone does not do

- No analytics, tracking, or advertising identifiers.
- No outbound egress to any domain other than the Atlassian Jira APIs.
- No cross-site or cross-tenant sharing. Data never leaves the Atlassian cloud that hosts
  the app.

## Retention and deletion

Cached scores expire after 6 hours. Uninstalling the app removes its Forge storage. A Jira
administrator can also clear the app's stored data by uninstalling and reinstalling the app.

## Contact

Questions or deletion requests: open an issue at
<https://github.com/drchamchi2-oss/keystone-for-jira/issues>.

## Changes

If this policy changes, the updated version is published at this URL with a new date.
