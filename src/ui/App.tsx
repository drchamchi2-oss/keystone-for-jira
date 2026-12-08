import { useCallback, useEffect, useMemo, useState } from 'react';
import type { HandoffBrief, IssueInsight, KnowledgeMap } from '../core/types';
import {
  Avatar,
  Bar,
  ExpertRow,
  GapCard,
  RiskPill,
  Stat,
  evidenceLine,
  formatRelative,
  signalCount,
} from './components';
import { api, getViewContext, type ViewContext } from './api';

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M12 3 3 8v8l9 5 9-5V8l-9-5Z" />
          <path d="M12 3v18M3 8l9 5 9-5" />
        </svg>
      </span>
      <span className="brand-text">Keystone</span>
      {subtitle && <span className="brand-sub">{subtitle}</span>}
    </div>
  );
}

function InlineMarkdown({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
        if (part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

function MarkdownBlock({ markdown }: { markdown: string }) {
  const lines = markdown.split('\n');
  return (
    <div className="doc">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="doc-space" />;
        if (trimmed.startsWith('### ')) return <h4 key={i}>{trimmed.slice(4)}</h4>;
        if (trimmed.startsWith('## ')) return <h3 key={i}>{trimmed.slice(3)}</h3>;
        if (/^[-*]\s+/.test(trimmed)) {
          return (
            <div key={i} className="doc-li">
              <span className="doc-bullet">•</span>
              <span>
                <InlineMarkdown text={trimmed.replace(/^[-*]\s+/, '')} />
              </span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const [num] = trimmed.split('.');
          return (
            <div key={i} className="doc-li doc-num">
              <span className="doc-bullet">{num}</span>
              <span>
                <InlineMarkdown text={trimmed.replace(/^\d+\.\s+/, '')} />
              </span>
            </div>
          );
        }
        return (
          <p key={i} className={trimmed.startsWith('_') ? 'doc-foot' : ''}>
            <InlineMarkdown text={trimmed.replace(/^_|_$/g, '')} />
          </p>
        );
      })}
    </div>
  );
}

function BriefModal({
  brief,
  onClose,
  onShare,
  sharing,
  shareResult,
}: {
  brief: HandoffBrief;
  onClose: () => void;
  onShare: () => void;
  sharing: boolean;
  shareResult: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(brief.markdown);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="modal-title">{brief.subject}</div>
            <div className="modal-sub">
              <RiskPill level={brief.risk.level} compact /> Bus factor {brief.risk.busFactor} · ready to send
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="modal-body">
          <MarkdownBlock markdown={brief.markdown} />
        </div>
        <div className="modal-foot">
          <button className="btn btn-secondary" onClick={copy}>
            {copied ? 'Copied' : 'Copy Markdown'}
          </button>
          <button className="btn btn-primary" onClick={onShare} disabled={sharing}>
            {sharing ? 'Posting…' : 'Post as comment'}
          </button>
          {shareResult && <span className="modal-result">{shareResult}</span>}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Issue panel                                                         */
/* ------------------------------------------------------------------ */

function IssuePanel({ insight, demo }: { insight: IssueInsight; demo: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(insight.experts[1]?.accountId ?? null);
  const [brief, setBrief] = useState<HandoffBrief | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareResult, setShareResult] = useState<string | null>(null);

  const top = insight.experts[0];
  const others = insight.experts.slice(1);

  const openBrief = async () => {
    setLoadingBrief(true);
    try {
      const result = await api.handoffBrief(insight.issue.key);
      setBrief(result);
    } finally {
      setLoadingBrief(false);
    }
  };

  const share = async () => {
    setSharing(true);
    try {
      const result = await api.shareBrief(insight.issue.key);
      setShareResult(result.posted ? 'Posted to the issue.' : 'Could not post — check comment permission.');
    } catch {
      setShareResult('Could not post — check comment permission.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <Brand subtitle={demo ? 'demo data' : undefined} />
        <RiskPill level={insight.risk.level} />
      </div>

      <div className="issue-line">
        <span className="issue-key">{insight.issue.key}</span>
        <span className="issue-status">{insight.issue.status}</span>
        <span className="issue-dot">·</span>
        <span className="issue-component">{insight.component}</span>
        <span className="issue-dot">·</span>
        <span>{insight.openIssues} open</span>
      </div>
      <h1 className="panel-title">{insight.issue.summary}</h1>

      {top ? (
        <div className={`hero hero-${insight.risk.level}`}>
          <Avatar name={top.displayName} />
          <div className="hero-ident">
            <div className="hero-name">
              {top.displayName}
              {top.active === false && <span className="tag tag-gone">inactive</span>}
            </div>
            <div className="hero-meta">
              {signalCount(top.evidenceCount)} · {evidenceLine(top)} · last active{' '}
              {formatRelative(top.lastActiveAt, insight.generatedAt)}
            </div>
          </div>
          <div className="hero-share">
            <div className="hero-share-value">{Math.round(top.share * 100)}%</div>
            <div className="hero-share-label">of the knowledge</div>
          </div>
        </div>
      ) : (
        <div className="empty">No one has left evidence on this component yet.</div>
      )}

      <div className={`callout callout-${insight.risk.level}`}>
        <div className="callout-head">{insight.risk.headline}</div>
        <ul className="callout-list">
          {insight.risk.reasons.slice(0, 3).map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </div>

      {others.length > 0 && (
        <div className="section">
          <div className="section-head">
            Others who know it
            <span className="section-count">{others.length}</span>
          </div>
          <div className="experts">
            {others.map((e, i) => (
              <ExpertRow
                key={e.accountId}
                expert={e}
                rank={i + 2}
                nowIso={insight.generatedAt}
                expanded={expanded === e.accountId}
                onToggle={() => setExpanded(expanded === e.accountId ? null : e.accountId)}
              />
            ))}
          </div>
        </div>
      )}

      <div className="section">
        <div className="section-head">Recent evidence</div>
        <ul className="timeline">
          {insight.timeline.slice(0, 4).map((t, i) => (
            <li key={i}>
              <Avatar name={t.displayName} small />
              <span className="timeline-who">{t.displayName}</span>
              <span className="timeline-detail">{t.detail}</span>
              <span className="timeline-time">{formatRelative(t.at, insight.generatedAt)}</span>
            </li>
          ))}
          {insight.timeline.length === 0 && <li className="timeline-empty">No activity on this issue yet.</li>}
        </ul>
      </div>

      <div className="actions">
        <button className="btn btn-primary" onClick={openBrief} disabled={loadingBrief}>
          {loadingBrief ? 'Drafting…' : 'Handoff brief'}
        </button>
        <button className="btn btn-secondary" onClick={share} disabled={sharing}>
          {sharing ? 'Posting…' : 'Post as comment'}
        </button>
      </div>
      <div className="footnote">
        {insight.counts.total} signals on this issue · {insight.experts.length} people with evidence · built from Jira activity only
      </div>

      {brief && (
        <BriefModal
          brief={brief}
          onClose={() => {
            setBrief(null);
            setShareResult(null);
          }}
          onShare={share}
          sharing={sharing}
          shareResult={shareResult}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Knowledge map                                                       */
/* ------------------------------------------------------------------ */

function KnowledgeMapView({ map, demo }: { map: KnowledgeMap; demo: boolean }) {
  const [selected, setSelected] = useState<string | null>(map.components[0]?.name ?? null);
  const selectedComponent = useMemo(
    () => map.components.find((c) => c.name === selected) ?? null,
    [map.components, selected],
  );

  return (
    <div className="map">
      <div className="panel-head">
        <Brand subtitle={demo ? 'demo data' : undefined} />
        <div className="map-project">
          {map.project.name} <span className="map-project-key">{map.project.key}</span>
        </div>
      </div>

      <h1 className="map-title">Knowledge Map</h1>
      <p className="map-lede">
        Where the team&apos;s knowledge actually lives, read from {map.summary.evidence} comments, status moves and worklogs
        across {map.summary.components} components.
      </p>

      <div className="stats">
        <Stat value={map.summary.atRisk} label="components at risk" tone={map.summary.atRisk > 0 ? 'tone-critical' : ''} />
        <Stat value={map.summary.singlePoint} label="single point of knowledge" tone={map.summary.singlePoint > 0 ? 'tone-high' : ''} />
        <Stat value={map.summary.orphaned} label="no known expert" tone={map.summary.orphaned > 0 ? 'tone-critical' : ''} />
        <Stat value={`${map.summary.openIssues}`} label="open issues in scope" />
        <Stat value={`${map.summary.people}`} label="people with evidence" />
      </div>

      {map.gaps.length > 0 && (
        <div className="section">
          <div className="section-head">
            Fix these first
            <span className="section-count">{map.gaps.length}</span>
          </div>
          <div className="gaps">
            {map.gaps.slice(0, 4).map((g, i) => (
              <GapCard key={`${g.component}-${g.kind}-${i}`} gap={g} onOpen={() => setSelected(g.component)} />
            ))}
          </div>
        </div>
      )}

      <div className="section">
        <div className="section-head">Components</div>
        <div className="table">
          <div className="table-row table-head-row">
            <span>Component</span>
            <span className="num">Open</span>
            <span className="num">Bus factor</span>
            <span>Top knower</span>
            <span className="num">Share</span>
            <span>Last activity</span>
            <span>Risk</span>
          </div>
          {map.components.map((c) => (
            <div key={c.name}>
              <button
                type="button"
                className={`table-row table-body-row${selected === c.name ? ' row-selected' : ''}`}
                onClick={() => setSelected(selected === c.name ? null : c.name)}
              >
                <span className="cell-component">
                  {c.name}
                  {c.issueCount === 0 && <span className="muted"> (no issues)</span>}
                </span>
                <span className="num">{c.openIssues}</span>
                <span className="num">
                  <span className={`bf bf-${c.risk.busFactor <= 1 ? 'one' : c.risk.busFactor === 2 ? 'two' : 'many'}`}>
                    {c.risk.busFactor || '—'}
                  </span>
                </span>
                <span className="cell-expert">
                  {c.experts[0] ? (
                    <>
                      <Avatar name={c.experts[0].displayName} small />
                      {c.experts[0].displayName}
                      {c.experts[0].active === false && <span className="tag tag-gone">inactive</span>}
                    </>
                  ) : (
                    <span className="muted">nobody</span>
                  )}
                </span>
                <span className="num">{c.experts[0] ? `${Math.round(c.experts[0].share * 100)}%` : '—'}</span>
                <span className="cell-time">{formatRelative(c.lastActivityAt, map.generatedAt)}</span>
                <span>
                  <RiskPill level={c.risk.level} compact />
                </span>
              </button>
              {selected === c.name && selectedComponent && (
                <div className="row-detail">
                  <div className="row-detail-head">{selectedComponent.risk.headline}</div>
                  {selectedComponent.experts.slice(0, 4).map((e, i) => (
                    <div key={e.accountId} className="detail-expert">
                      <span className="rank">{i + 1}</span>
                      <Avatar name={e.displayName} small />
                      <span className="detail-name">{e.displayName}</span>
                      <span className="detail-meta">
                        {signalCount(e.evidenceCount)} · {evidenceLine(e)} · {formatRelative(e.lastActiveAt, map.generatedAt)}
                      </span>
                      <span className="detail-bar">
                        <Bar value={Math.round(e.share * 100)} tone={i === 0 ? 'primary' : 'muted'} />
                      </span>
                      <span className="detail-share">{Math.round(e.share * 100)}%</span>
                    </div>
                  ))}
                  {selectedComponent.experts.length === 0 && (
                    <div className="muted">No evidence at all in this component.</div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="footnote">
        Bus factor = people who must leave before 50% of the knowledge is gone. Share is the part of this component&apos;s
        evidence held by one person. Generated {new Date(map.generatedAt).toISOString().slice(0, 10)}.
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export function App() {
  const [ctx, setCtx] = useState<ViewContext | null>(null);
  const [insight, setInsight] = useState<IssueInsight | null>(null);
  const [map, setMap] = useState<KnowledgeMap | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const context = await getViewContext();
      setCtx(context);
      if (context.view === 'map') {
        setMap(await api.knowledgeMap());
      } else if (context.issueKey) {
        setInsight(await api.issueInsight(context.issueKey));
      } else {
        setError('Open this panel from a Jira issue to see who knows the work.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Keystone could not read this project.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <div className="panel">
        <Brand />
        <div className="error-box">
          <div className="error-title">Keystone could not load</div>
          <div className="error-body">{error}</div>
          <button className="btn btn-secondary" onClick={() => void load()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!ctx || (!insight && !map)) {
    return (
      <div className="panel">
        <Brand />
        <div className="skeleton">
          <div className="sk sk-line sk-short" />
          <div className="sk sk-hero" />
          <div className="sk sk-line" />
          <div className="sk sk-line" />
        </div>
        <div className="footnote">Reading Jira activity…</div>
      </div>
    );
  }

  if (map) return <KnowledgeMapView map={map} demo={ctx.demo} />;
  return <IssuePanel insight={insight as IssueInsight} demo={ctx.demo} />;
}
