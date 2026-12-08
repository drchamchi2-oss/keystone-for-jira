import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { validate } from '@forge/manifest';

/**
 * Runs Atlassian's own manifest validator (the package the Forge CLI uses) against
 * manifest.yml in the current directory, then prints what the manifest actually wires up.
 * This is the same schema check `forge lint` performs, without an authenticated CLI.
 *
 *   node scripts/validate-manifest.mjs
 */
const result = await validate(false);

const errors = result.errors ?? [];
const warnings = result.warnings ?? [];

console.log(`manifest.yml: ${errors.length} error(s), ${warnings.length} warning(s)`);
for (const e of errors) console.log('  ERROR', typeof e === 'string' ? e : JSON.stringify(e));
for (const w of warnings) console.log('  WARN ', typeof w === 'string' ? w : JSON.stringify(w));

const manifest = parse(readFileSync('manifest.yml', 'utf8'));
const modules = manifest.modules ?? {};
const rows = [
  ['jira:issuePanel', `${(modules['jira:issuePanel'] ?? []).length} module`],
  ['jira:projectPage', `${(modules['jira:projectPage'] ?? []).length} module`],
  ['function', `${(modules.function ?? []).length} handlers`],
  ['action', `${(modules.action ?? []).length} actions`],
  ['rovo:skill', `${(modules['rovo:skill'] ?? []).length} skill`],
  ['rovo:agent', `${(modules['rovo:agent'] ?? []).length} agent`],
  ['rovo:mcp', `${(modules['rovo:mcp'] ?? []).length} server · ${(modules['rovo:mcp']?.[0]?.tools ?? []).length} tools`],
];
console.log('');
for (const [name, value] of rows) console.log(`  ${name.padEnd(18)} ${value}`);

process.exit(errors.length === 0 ? 0 : 1);
