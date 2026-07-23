export const ADAPTERS = [
  {
    id: 'github_pr',
    label: 'GitHub PR',
    pattern: /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/,
    extract(url) {
      const m = url.match(this.pattern);
      if (!m) return null;
      const [, owner, repo, number] = m;
      return `${owner}/${repo}#${number}`;
    },
  },
  {
    id: 'omnibpm',
    label: 'OmniBPM',
    pattern: /^https:\/\/omnibpm\.owlting\.com\/static\/index\.html#\/todo\?doc=([A-Za-z0-9]+)/,
    extract(url) {
      const m = url.match(this.pattern);
      return m ? m[1] : null;
    },
  },
];

export function matchUrl(url) {
  for (const adapter of ADAPTERS) {
    const identifier = adapter.extract(url);
    if (identifier) return { adapterId: adapter.id, identifier };
  }
  return null;
}

export function getAdapter(adapterId) {
  return ADAPTERS.find((a) => a.id === adapterId) ?? null;
}
