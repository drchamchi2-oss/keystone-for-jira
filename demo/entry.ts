import { createHandlers } from '../src/core/handlers';
import { AS_OF, createFixtureSource } from '../fixtures/payments-dataset';

/**
 * Local demo backend. It is deliberately the *same* handler layer the Forge function
 * uses; only the KnowledgeSource is swapped for the seeded dataset. That is also why the
 * screenshots and the video show the real rendering code, not a mock-up.
 */
const source = createFixtureSource();
const handlers = createHandlers(source, { now: () => new Date(AS_OF) });

export async function handle(name: string, payload: Record<string, unknown>) {
  switch (name) {
    case 'getIssueInsight':
      return handlers.issueInsight({ issueKey: String(payload.issueKey ?? '') });
    case 'getKnowledgeMap':
      return handlers.knowledgeMap();
    case 'getHandoffBrief':
      return handlers.expertBrief({ issueKey: String(payload.issueKey ?? '') });
    case 'shareHandoffBrief':
      return handlers.shareBrief({ issueKey: String(payload.issueKey ?? '') });
    default:
      throw new Error(`Unknown handler "${name}"`);
  }
}

/** Used by scripts/agent-demo.ts to show the MCP/Rovo tool responses. */
export const demoHandlers = handlers;
