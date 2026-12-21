import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // `next dev` would write an AGENTS.md at the root (agent rules, upgrade reminders); this repo's
  // instructions for agents are CLAUDE.md and .claude/
  agentRules: false,
  experimental: { agentUpgrade: false },
  // /groceries/ with its slash, as the folders were served before
  trailingSlash: true,
  // The old addresses of the pages keep answering with the page, as when the site was a folder of
  // HTML files: something outside links to them. A rewrite, not a redirect, and the query string
  // goes along (/groceries/index.html?embed=1). Vercel does it in its routing: no function.
  async rewrites() {
    return [
      { source: '/index.html', destination: '/' },
      { source: '/groceries/index.html', destination: '/groceries/' },
    ];
  },
};

export default nextConfig;
