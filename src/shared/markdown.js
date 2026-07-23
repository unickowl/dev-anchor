import { matchUrl } from './adapters.js';

export function exportToMarkdown(memos, exportedAt = new Date().toISOString()) {
  const lines = ['# DevAnchor Export', `exported_at: ${exportedAt}`, `count: ${memos.length}`, '', '---', ''];
  for (const memo of memos) {
    lines.push(`## ${memo.title}`, '', '```meta', `id: ${memo.id}`, `status: ${memo.status}`, 'links:');
    for (const link of memo.links) {
      lines.push(`  - ${link.adapterId}: ${link.url}`);
    }
    lines.push(
      `created_at: ${new Date(memo.createdAt).toISOString()}`,
      `updated_at: ${new Date(memo.updatedAt).toISOString()}`,
      '```',
      '',
      memo.content,
      '',
      '---',
      ''
    );
  }
  return lines.join('\n');
}

export function parseMarkdown(text) {
  const memos = [];

  if (!text.trim()) return memos;

  // Find all ## heading lines using regex; each marks the start of a memo section
  const headingRegex = /^## .+$/gm;
  const headings = [];
  let match;
  while ((match = headingRegex.exec(text)) !== null) {
    headings.push({ index: match.index, text: match[0] });
  }

  // If no headings found, return empty
  if (headings.length === 0) return memos;

  // For each heading, extract the section from that heading to the next heading (or EOF)
  for (let i = 0; i < headings.length; i++) {
    const startIdx = headings[i].index;
    const endIdx = i < headings.length - 1 ? headings[i + 1].index : text.length;

    const section = text.substring(startIdx, endIdx);

    const titleMatch = section.match(/^##\s+(.+)/);
    const metaMatch = section.match(/```meta\n([\s\S]*?)\n```/);
    if (!titleMatch || !metaMatch) continue;

    const meta = parseMetaBlock(metaMatch[1]);
    let content = section.slice(metaMatch.index + metaMatch[0].length).trim();

    // Strip trailing separator run (only the --- that sits at the very end of this section)
    content = content.replace(/\n+---\s*$/, '').trim();

    memos.push({
      id: meta.id,
      title: titleMatch[1].trim(),
      content,
      status: meta.status,
      links: meta.links,
      createdAt: Date.parse(meta.created_at),
      updatedAt: Date.parse(meta.updated_at),
    });
  }
  return memos;
}

function parseMetaBlock(block) {
  const meta = { links: [] };
  let inLinks = false;
  for (const rawLine of block.split('\n')) {
    const line = rawLine.trimEnd();
    if (line.startsWith('links:')) {
      inLinks = true;
      continue;
    }
    if (inLinks && /^\s+-\s+/.test(line)) {
      const m = line.match(/^\s+-\s+([a-zA-Z0-9_]+):\s*(.+)$/);
      if (m) {
        const url = m[2].trim();
        const detected = matchUrl(url);
        if (detected) meta.links.push({ adapterId: detected.adapterId, identifier: detected.identifier, url });
      }
      continue;
    }
    inLinks = false;
    const m = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  return meta;
}
