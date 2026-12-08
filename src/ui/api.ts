import type {
  HandoffBrief,
  IssueInsight,
  KnowledgeMap,
} from '../core/types';

/**
 * The one place that knows whether we are inside Forge or running in the local demo.
 *
 * In Forge we use the Custom UI bridge (invoke -> resolver). In the demo harness the same
 * calls are posted to the local server, which runs the identical handler layer over the
 * seeded dataset. Nothing above this file branches on the environment.
 */

type Invoke = <T>(name: string, payload?: unknown) => Promise<T>;

interface DemoBridge {
  invoke: Invoke;
  context: { moduleKey: string; issueKey?: string; projectKey: string };
}

declare global {
  interface Window {
    __KEYSTONE_DEMO__?: DemoBridge;
  }
}

let forgeInvoke: Invoke | null = null;

async function resolveInvoke(): Promise<Invoke> {
  if (window.__KEYSTONE_DEMO__) return window.__KEYSTONE_DEMO__.invoke;
  if (!forgeInvoke) {
    const bridge = await import('@forge/bridge');
    forgeInvoke = ((name: string, payload?: unknown) =>
      bridge.invoke(name, (payload ?? {}) as Record<string, unknown>)) as Invoke;
  }
  return forgeInvoke;
}

export async function invoke<T>(name: string, payload?: unknown): Promise<T> {
  const fn = await resolveInvoke();
  return fn<T>(name, payload);
}

export interface ViewContext {
  view: 'issue' | 'map';
  issueKey?: string;
  projectKey?: string;
  demo: boolean;
}

export async function getViewContext(): Promise<ViewContext> {
  if (window.__KEYSTONE_DEMO__) {
    const ctx = window.__KEYSTONE_DEMO__.context;
    return {
      view: ctx.moduleKey.includes('project') || ctx.moduleKey.includes('knowledge-map') ? 'map' : 'issue',
      issueKey: ctx.issueKey,
      projectKey: ctx.projectKey,
      demo: true,
    };
  }
  const { view } = await import('@forge/bridge');
  const ctx = (await view.getContext()) as unknown as {
    moduleKey?: string;
    extension?: { issue?: { key?: string }; project?: { key?: string } };
  };
  const moduleKey = ctx.moduleKey ?? '';
  return {
    view: moduleKey.includes('project') || moduleKey.includes('knowledge-map') ? 'map' : 'issue',
    issueKey: ctx.extension?.issue?.key,
    projectKey: ctx.extension?.project?.key,
    demo: false,
  };
}

export const api = {
  issueInsight: (issueKey: string) => invoke<IssueInsight>('getIssueInsight', { issueKey }),
  knowledgeMap: () => invoke<KnowledgeMap>('getKnowledgeMap'),
  handoffBrief: (issueKey: string) => invoke<HandoffBrief>('getHandoffBrief', { issueKey }),
  shareBrief: (issueKey: string) => invoke<HandoffBrief & { posted: boolean }>('shareHandoffBrief', { issueKey }),
};
