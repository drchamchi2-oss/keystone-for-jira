import { AS_OF, createFixtureSource } from '../fixtures/payments-dataset';
import { createHandlers, formatGaps, formatWhoKnows } from '../src/core/handlers';

/**
 * Prints what the Rovo actions / MCP tools return for the seeded project, using the same
 * formatter functions the Forge function uses. Captured as a terminal frame in the video.
 */
const handlers = createHandlers(createFixtureSource(), { now: () => new Date(AS_OF) });

const insight = await handlers.issueInsight({ issueKey: 'PAY-412' });
const map = await handlers.knowledgeMap();

console.log('tool: who-knows-issue   {"issueKey": "PAY-412"}');
console.log('--------------------------------------------------------');
console.log(formatWhoKnows(insight));
console.log('');
console.log('tool: component-bus-factor   {"component": "fraud-rules"}');
console.log('--------------------------------------------------------');
const fraud = map.components.find((c) => c.name === 'fraud-rules')!;
console.log(
  JSON.stringify(
    {
      component: fraud.name,
      busFactor: fraud.risk.busFactor,
      level: fraud.risk.level,
      topKnower: fraud.experts[0]?.displayName,
      topShare: Math.round((fraud.experts[0]?.share ?? 0) * 100) / 100,
      active: fraud.experts[0]?.active,
      openIssues: fraud.openIssues,
      lastActivityAt: fraud.lastActivityAt,
    },
    null,
    2,
  ),
);
console.log('');
console.log('tool: find-knowledge-gaps   {"projectKey": "PAY"}');
console.log('--------------------------------------------------------');
console.log(formatGaps(map.gaps));
