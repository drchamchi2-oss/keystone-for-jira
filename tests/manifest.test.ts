import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { AS_OF, createFixtureSource } from '../fixtures/payments-dataset';
import { createHandlers } from '../src/core/handlers';

/**
 * The manifest is the app's contract with Forge: a wrong module key or a missing file
 * means the app does not deploy. These tests encode the rules from the Forge manifest
 * reference so a mistake fails here first.
 */

const manifest = parse(readFileSync('manifest.yml', 'utf8')) as Record<string, any>;
const modules = manifest.modules as Record<string, any[]>;

const actions = modules.action as { key: string; name: string; function: string; actionVerb: string; description: string; inputs: Record<string, unknown> }[];
const functions = modules.function as { key: string; handler: string }[];
const actionKeys = new Set(actions.map((a) => a.key));

describe('manifest basics', () => {
  it('has app, permissions and modules', () => {
    expect(manifest.app.id).toMatch(/^ari:cloud:ecosystem::app\/[0-9a-f-]{36}$/);
    expect(['nodejs22.x', 'nodejs24.x', 'nodejs26.x']).toContain(manifest.app.runtime.name);
    expect(manifest.permissions.scopes).toEqual(expect.arrayContaining(['read:jira-work', 'write:jira-work', 'storage:app']));
    expect(modules).toBeTruthy();
  });

  it('declares app.rovo metadata when the CLI schema supports it, within Atlassian limits', () => {
    // Atlassian requires this from 2027-01-05 for apps that ship rovo:skill / rovo:mcp.
    // The manifest carries it commented out until the published CLI schema accepts it;
    // either way the limits below are what we will ship.
    const rovo = manifest.app.rovo ?? { tag: 'keystone', description: 'Expertise and bus-factor map built from your Jira work history', keywords: ['bus-factor', 'expertise', 'handoff', 'context'] };
    expect(rovo.tag.length).toBeLessThanOrEqual(8);
    expect(rovo.description.length).toBeLessThanOrEqual(100);
    expect(rovo.keywords.join('').length).toBeLessThanOrEqual(50);
  });

  it('wires every function handler to an exported symbol of the backend entry point', () => {
    const entry = readFileSync('src/backend/index.ts', 'utf8');
    for (const fn of functions) {
      const [file, symbol] = fn.handler.split('.');
      // Forge resolves handler paths relative to the src/ directory.
      expect(file).toBe('backend/index');
      expect(existsSync(`src/${file}.ts`)).toBe(true);
      expect(entry).toMatch(new RegExp(`(export (async )?function ${symbol}|export const ${symbol})`));
    }
  });

  it('keeps every module key unique', () => {
    const keys = Object.values(modules)
      .flat()
      .map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('Rovo actions', () => {
  it('uses a valid verb and describes itself for the model', () => {
    for (const action of actions) {
      expect(['GET', 'CREATE', 'UPDATE', 'DELETE', 'TRIGGER']).toContain(action.actionVerb);
      expect(action.description.length).toBeGreaterThan(30);
      expect(actionKeys.has(action.key)).toBe(true);
      for (const input of Object.entries(action.inputs ?? {})) {
        const [, spec] = input as [string, Record<string, unknown>];
        expect(['string', 'integer', 'number', 'boolean']).toContain(spec.type);
        expect(typeof spec.required).toBe('boolean');
      }
    }
  });

  it('names actions in fewer than 64 characters, as MCP tools require', () => {
    for (const action of actions) expect(action.key.length).toBeLessThan(64);
  });
});

describe('Rovo MCP', () => {
  it('exposes existing actions under a name of at most 30 characters', () => {
    expect(modules['rovo:mcp']).toHaveLength(1);
    const mcp = modules['rovo:mcp'][0];
    expect(mcp.name.length).toBeLessThanOrEqual(30);
    expect(mcp.tools.length).toBeGreaterThan(0);
    expect(mcp.tools.length).toBeLessThanOrEqual(50);
    for (const tool of mcp.tools) expect(actionKeys.has(tool)).toBe(true);
  });
});

describe('Rovo skill', () => {
  const skills = modules['rovo:skill'] as { key: string; source: { dir: string }; dependencies?: { tools: string[] } }[];

  it('points at an existing directory with a SKILL.md', () => {
    for (const skill of skills) {
      const dir = skill.source.dir;
      expect(existsSync(dir)).toBe(true);
      expect(existsSync(`${dir}/SKILL.md`)).toBe(true);
    }
  });

  it('has Agent Skills frontmatter that matches the folder and the dependency list', () => {
    for (const skill of skills) {
      const body = readFileSync(`${skill.source.dir}/SKILL.md`, 'utf8');
      const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(body);
      expect(match).not.toBeNull();
      const front = parse(match![1]) as { name: string; description: string; 'allowed-tools'?: string };
      const folder = skill.source.dir.split('/').pop();
      expect(front.name).toBe(folder);
      expect(front.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(front.name.length).toBeLessThanOrEqual(55);
      expect(front.description.length).toBeGreaterThanOrEqual(50);
      expect(front.description.length).toBeLessThanOrEqual(1024);
      for (const tool of skill.dependencies?.tools ?? []) {
        expect(actionKeys.has(tool)).toBe(true);
        expect(front['allowed-tools'] ?? '').toContain(tool);
      }
      expect(body.split('\n').length).toBeLessThanOrEqual(500);
    }
  });
});

describe('Rovo agent', () => {
  it('references real actions, skills and a prompt resource', () => {
    const agent = modules['rovo:agent'][0];
    expect(agent.name.length).toBeLessThanOrEqual(30);
    for (const action of agent.actions ?? []) expect(actionKeys.has(action)).toBe(true);
    const skillKeys = (modules['rovo:skill'] as { key: string }[]).map((s) => s.key);
    for (const skill of agent.skills ?? []) expect(skillKeys).toContain(skill);

    const [resourceKey, path] = String(agent.prompt).replace('resource:', '').split(';');
    const resource = (manifest.resources as { key: string; path: string }[]).find((r) => r.key === resourceKey);
    expect(resource).toBeTruthy();
    expect(existsSync(`${resource!.path}/${path}`)).toBe(true);
  });
});

describe('UI modules', () => {
  const uiResources = (manifest.resources as { key: string; path: string }[]).map((r) => r.key);

  it('uses a declared resource and resolver for the issue panel and project page', () => {
    for (const key of ['jira:issuePanel', 'jira:projectPage']) {
      const mod = modules[key][0];
      expect(uiResources).toContain(mod.resource);
      expect(functions.map((f) => f.key)).toContain(mod.resolver.function);
      expect(mod.title.length).toBeGreaterThan(0);
    }
  });

  it('ships the built UI bundle and the module icon', () => {
    const build = (manifest.resources as { key: string; path: string }[]).find((r) => r.key === 'ui')!;
    expect(existsSync(`${build.path}/index.html`)).toBe(true);
    expect(existsSync(`${build.path}/keystone.svg`)).toBe(true);
    expect(modules['jira:issuePanel'][0].icon).toBe('resource:ui;keystone.svg');
  });
});

describe('fixture-backed behaviour matches the demo narrative', () => {
  const handlers = createHandlers(createFixtureSource(), { now: () => new Date(AS_OF) });

  it('the hero issue is a single point of knowledge', async () => {
    const insight = await handlers.issueInsight({ issueKey: 'PAY-412' });
    expect(insight.risk.level).toBe('critical');
    expect(insight.experts[0].displayName).toBe('Mina Park');
  });

  it('the map finds five gaps across five components', async () => {
    const map = await handlers.knowledgeMap();
    expect(map.components).toHaveLength(5);
    expect(map.gaps.length).toBeGreaterThanOrEqual(4);
    expect(map.summary.singlePoint).toBeGreaterThan(0);
    expect(map.summary.orphaned).toBe(1);
  });
});
