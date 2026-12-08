import { createFixtureSource } from '../fixtures/payments-dataset';
import { createHandlers } from '../src/core/handlers';
import { AS_OF } from '../fixtures/payments-dataset';

const source = createFixtureSource();
const handlers = createHandlers(source, { now: () => new Date(AS_OF) });

const map = await handlers.knowledgeMap();
console.log('PROJECT', map.project.key, '| components', map.summary.components, '| evidence', map.summary.evidence);
for (const c of map.components) {
  console.log(
    `${c.name.padEnd(20)} bf=${c.risk.busFactor} risk=${c.risk.level.padEnd(8)} open=${c.openIssues} top=${
      c.experts[0]?.displayName ?? '-'
    } ${Math.round((c.experts[0]?.share ?? 0) * 100)}% knowers=${c.risk.knowers} evidence=${c.counts.total}`,
  );
}
console.log('\nGAPS');
for (const g of map.gaps) console.log(`- [${g.kind}] ${g.title} :: ${g.detail}`);

const insight = await handlers.issueInsight({ issueKey: 'PAY-412' });
console.log('\nISSUE', insight.issue.key, insight.risk.level, insight.risk.busFactor, insight.risk.headline);
for (const e of insight.experts) {
  console.log(`  ${e.displayName.padEnd(14)} ${String(e.score).padStart(3)}/100 share=${Math.round(e.share * 100)}% conf=${e.confidence} n=${e.evidenceCount} last=${e.lastActiveAt.slice(0, 10)}`);
}

const brief = await handlers.expertBrief({ issueKey: 'PAY-412' });
console.log('\n' + brief.markdown);
