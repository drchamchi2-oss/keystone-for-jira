import type { Expert, KnowledgeGap, RiskLevel } from '../core/types';

export function RiskPill({ level, compact = false }: { level: RiskLevel; compact?: boolean }) {
  const label =
    level === 'critical' ? 'Critical' : level === 'high' ? 'High risk' : level === 'medium' ? 'Watch' : level === 'low' ? 'Healthy' : 'Unknown';
  return <span className={`pill pill-${level}${compact ? ' pill-compact' : ''}`}>{label}</span>;
}

const AVATAR_TONES = ['av-blue', 'av-teal', 'av-purple', 'av-orange', 'av-green', 'av-magenta'];

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) % 997;
  return h;
}

export function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span className={`avatar ${AVATAR_TONES[hash(name) % AVATAR_TONES.length]}${small ? ' avatar-small' : ''}`} aria-hidden>
      {initials || '?'}
    </span>
  );
}

export function Bar({ value, tone = 'primary' }: { value: number; tone?: 'primary' | 'muted' }) {
  return (
    <span className={`bar bar-${tone}`}>
      <span className="bar-fill" style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
    </span>
  );
}

export function Stat({ value, label, tone = '' }: { value: string | number; label: string; tone?: string }) {
  return (
    <div className={`stat ${tone}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function formatRelative(iso: string | undefined, nowIso?: string): string {
  if (!iso) return 'no activity';
  const now = nowIso ? new Date(nowIso).getTime() : Date.now();
  const days = Math.max(0, Math.round((now - new Date(iso).getTime()) / 86_400_000));
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months <= 1 ? '1 month ago' : `${months} months ago`;
}

const KIND_TEXT: Record<string, string> = {
  comment: 'comment',
  transition: 'status move',
  worklog: 'worklog',
  'doc-edit': 'doc edit',
  assignee: 'assignment',
  reporter: 'report',
  review: 'review',
};

export function evidenceLine(expert: Expert): string {
  const c = expert.counts;
  const parts: string[] = [];
  if (c.comments) parts.push(`${c.comments} comment${c.comments === 1 ? '' : 's'}`);
  if (c.transitions) parts.push(`${c.transitions} status move${c.transitions === 1 ? '' : 's'}`);
  if (c.worklogs) parts.push(`${c.worklogs} worklog${c.worklogs === 1 ? '' : 's'}`);
  if (c.docEdits) parts.push(`${c.docEdits} description edit${c.docEdits === 1 ? '' : 's'}`);
  if (c.reviews) parts.push(`${c.reviews} review${c.reviews === 1 ? '' : 's'}`);
  if (c.assignments) parts.push(`${c.assignments} assignment${c.assignments === 1 ? '' : 's'}`);
  if (c.reports) parts.push(`${c.reports} report${c.reports === 1 ? '' : 's'}`);
  if (parts.length === 0) return 'no signal';
  return parts.slice(0, 3).join(' · ');
}

export function signalCount(n: number): string {
  return `${n} signal${n === 1 ? '' : 's'}`;
}

export function ExpertRow({
  expert,
  rank,
  nowIso,
  expanded,
  onToggle,
}: {
  expert: Expert;
  rank: number;
  nowIso?: string;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  return (
    <div className={`expert${expanded ? ' expert-expanded' : ''}`} onClick={onToggle}>
      <div className="expert-main">
        <span className="rank">{rank}</span>
        <Avatar name={expert.displayName} />
        <div className="expert-ident">
          <div className="expert-name">
            {expert.displayName}
            {expert.active === false && <span className="tag tag-gone">inactive account</span>}
          </div>
          <div className="expert-meta">
            {evidenceLine(expert)} · last active {formatRelative(expert.lastActiveAt, nowIso)}
          </div>
        </div>
        <div className="expert-share">
          <span className="share-value">{Math.round(expert.share * 100)}%</span>
          <Bar value={Math.round(expert.share * 100)} tone={rank === 1 ? 'primary' : 'muted'} />
        </div>
      </div>
      {expanded && (
        <div className="expert-detail">
          <div className="expert-detail-label">
            Evidence · confidence {Math.round(expert.confidence * 100)}%
          </div>
          <ul className="evidence-list">
            {expert.highlights.length === 0 && <li>Only structural activity (assignment or report) — no substantive evidence.</li>}
            {expert.highlights.map((h, i) => (
              <li key={`${h.at}-${i}`}>
                <span className="evidence-kind">{KIND_TEXT[h.kind] ?? h.kind}</span>
                <span className="evidence-text">{h.detail}</span>
                <span className="evidence-issue">{h.issueKey}</span>
                <span className="evidence-time">{formatRelative(h.at, nowIso)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const GAP_LABEL: Record<KnowledgeGap['kind'], string> = {
  'single-point': 'Single point of knowledge',
  'no-known-expert': 'No known expert',
  'stale-knowledge': 'Stale knowledge',
  'unowned-work': 'Unowned work',
};

export function GapCard({ gap, onOpen }: { gap: KnowledgeGap; onOpen?: () => void }) {
  const tone = gap.severity >= 90 ? 'critical' : gap.severity >= 70 ? 'high' : 'medium';
  return (
    <button className={`gap gap-${tone}`} onClick={onOpen} type="button">
      <div className="gap-head">
        <span className="gap-kind">{GAP_LABEL[gap.kind]}</span>
        <span className="gap-component">{gap.component}</span>
      </div>
      <div className="gap-detail">{gap.detail}</div>
    </button>
  );
}
