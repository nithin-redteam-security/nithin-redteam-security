import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set — skipping fetch. Cards will use sample data with a "Sample data" label.');
  process.exit(0);
}

const query = `
query($login: String!) {
  user(login: $login) {
    login
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays { date contributionCount }
        }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `${config.username}-profile-cards`,
  },
  body: JSON.stringify({ query, variables: { login: config.username } }),
});

if (!res.ok) {
  console.error(`GitHub GraphQL failed: HTTP ${res.status} ${await res.text()}`);
  process.exit(1);
}
const json = await res.json();
if (json.errors?.length) {
  console.error('GitHub GraphQL errors:', JSON.stringify(json.errors, null, 2));
  process.exit(1);
}

const user = json.data.user;
const days = user.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
let longest = { length: 0, start: null, end: null };
let run = { length: 0, start: null };
for (const d of days) {
  if (d.contributionCount > 0) {
    if (run.length === 0) run.start = d.date;
    run.length += 1;
    if (run.length > longest.length) longest = { length: run.length, start: run.start, end: d.date };
  } else {
    run = { length: 0, start: null };
  }
}
let current = { length: 0, start: null, end: null };
for (let i = days.length - 1; i >= 0; i -= 1) {
  // Allow today to be empty without breaking the streak.
  if (i === days.length - 1 && days[i].contributionCount === 0) continue;
  if (days[i].contributionCount > 0) {
    current.length += 1;
    current.start = days[i].date;
    current.end ??= days[i].date;
  } else break;
}

const langTotals = new Map();
let stars = 0;
for (const repo of user.repositories.nodes) {
  stars += repo.stargazerCount || 0;
  for (const edge of repo.languages?.edges || []) {
    const cur = langTotals.get(edge.node.name) || { name: edge.node.name, color: edge.node.color, size: 0 };
    cur.size += edge.size;
    langTotals.set(edge.node.name, cur);
  }
}
const totalLang = [...langTotals.values()].reduce((a, b) => a + b.size, 0) || 1;
const languages = [...langTotals.values()]
  .sort((a, b) => b.size - a.size)
  .slice(0, 6)
  .map((l) => ({ name: l.name, color: l.color, percent: Math.round((l.size / totalLang) * 1000) / 10 }));

const data = {
  fetchedAt: new Date().toISOString(),
  username: user.login,
  followers: user.followers.totalCount,
  stats: {
    commits: user.contributionsCollection.totalCommitContributions,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars,
    repos: user.repositories.totalCount,
  },
  languages,
  contributions: {
    total: user.contributionsCollection.contributionCalendar.totalContributions,
    days,
    currentStreak: current,
    longestStreak: longest,
  },
};

await mkdir(path.join(here, 'data'), { recursive: true });
await writeFile(path.join(here, 'data', 'github.json'), `${JSON.stringify(data, null, 2)}\n`);
console.log(`Fetched GitHub data for ${user.login}: ${data.contributions.total} contributions, ${data.stats.repos} repos.`);
