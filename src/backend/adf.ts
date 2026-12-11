/**
 * Minimal Atlassian Document Format (ADF) helpers.
 *
 * Jira Cloud stores rich text as ADF. Keystone only needs two things: flatten ADF
 * bodies into plain text for evidence scoring, and turn a Markdown handoff brief back
 * into ADF so it can be posted as a comment.
 */

export interface AdfNode {
  type?: string;
  version?: number;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
  marks?: { type: string }[];
}

const BLOCK_TYPES = new Set(['paragraph', 'heading', 'blockquote', 'listItem', 'codeBlock', 'panel']);

export function adfToText(node: unknown, depth = 0): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map((n) => adfToText(n, depth)).join('');
  const n = node as AdfNode;
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'hardBreak') return '\n';
  const inner = (n.content ?? []).map((c) => adfToText(c, depth + 1)).join('');
  if (BLOCK_TYPES.has(n.type ?? '')) return `${inner}\n`;
  return inner;
}

export function cleanText(text: string, maxLength = 400): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLength) return flat;
  return `${flat.slice(0, maxLength - 1).trimEnd()}…`;
}

function paragraph(text: string, marks?: { type: string }[]): AdfNode {
  return {
    type: 'paragraph',
    content: text.trim() ? [{ type: 'text', text, ...(marks ? { marks } : {}) }] : [],
  };
}

function heading(text: string, level: number): AdfNode {
  return {
    type: 'heading',
    attrs: { level },
    content: [{ type: 'text', text }],
  };
}

/**
 * Enough Markdown for Keystone's own briefs: headings, bullets, numbered lists and
 * paragraphs. Inline markdown stays literal text, which is preferable to a half-parsed
 * render in a comment.
 */
export function markdownToAdf(markdown: string): AdfNode {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const content: AdfNode[] = [];
  let bullets: AdfNode[] = [];

  const flushBullets = () => {
    if (bullets.length > 0) {
      content.push({ type: 'bulletList', content: bullets });
      bullets = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushBullets();
      continue;
    }
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      flushBullets();
      content.push(heading(headingMatch[2].replace(/\*\*/g, ''), Math.min(6, headingMatch[1].length)));
      continue;
    }
    const bulletMatch = /^(\s*)[-*]\s+(.*)$/.exec(line);
    if (bulletMatch) {
      bullets.push({ type: 'listItem', content: [paragraph(bulletMatch[2].replace(/\*\*/g, ''))] });
      continue;
    }
    if (/^---+$/.test(line)) {
      flushBullets();
      content.push({ type: 'rule' });
      continue;
    }
    flushBullets();
    content.push(paragraph(line.replace(/\*\*/g, '')));
  }
  flushBullets();

  return { type: 'doc', version: 1, content: content.filter((n) => n.type !== 'paragraph' || (n.content ?? []).length > 0) };
}
