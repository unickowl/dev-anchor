import { matchUrl } from './adapters.js';

export function exportToMarkdown(memos, exportedAt = new Date().toISOString(), boundary = null) {
  const token = boundary || globalThis.crypto.randomUUID().replace(/-/g, '');
  const sep = `===${token}===`;

  const lines = ['# DevAnchor Export', `exported_at: ${exportedAt}`, `count: ${memos.length}`, `boundary: ${token}`, '', sep, ''];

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
      sep,
      ''
    );
  }
  return lines.join('\n');
}

export function parseMarkdown(text) {
  const memos = [];

  // Extract boundary token from header
  const boundaryMatch = text.match(/^boundary:\s*(\S+)/m);
  if (!boundaryMatch) {
    return [];
  }

  const token = boundaryMatch[1];
  const sep = `===${token}===`;

  // Split on the boundary separator
  const sections = text.split(sep);

  // First section is the header (before the first separator), skip it
  for (let i = 1; i < sections.length; i++) {
    const section = sections[i].trim();
    if (!section || !section.startsWith('##')) {
      continue;
    }

    const titleMatch = section.match(/^##\s+(.+)/);
    const metaMatch = section.match(/```meta\n([\s\S]*?)\n```/);
    if (!titleMatch || !metaMatch) continue;

    const meta = parseMetaBlock(metaMatch[1]);
    let content = section.slice(metaMatch.index + metaMatch[0].length);
    content = content.trim();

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
