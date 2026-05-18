# GitHub PR Review Agent — Context

## Goal
A Node.js multi-agent system that every morning:
1. Checks all GitHub PRs that require my review
2. Automatically reviews them using the Claude API
3. Sends a daily briefing with a prioritized task list (Telegram / Email / Slack)

---

## Architecture: 3 agents in a pipeline

```
Cron Scheduler (08:00 Mon-Fri)
        ↓
Agent 1 — PR Scout
  - GitHub API (REST or GraphQL)
  - Finds: PRs with review requested, PRs with pending comments
  - Output: structured list of PRs with metadata
        ↓
Agent 2 — Code Reviewer
  - Downloads diff via GitHub API
  - Sends diff + context to Claude API (claude-sonnet-4-20250514)
  - Receives structured review: summary, critical issues, suggestions, verdict
  - Optional: posts comments directly on GitHub via API
        ↓
Agent 3 — Daily Briefing
  - Aggregates all reviews
  - Produces prioritized task list (🔴 critical, 🟡 suggestions)
  - Sends via Telegram bot / Email (SMTP or SendGrid) / Slack webhook
```

---

## Tech stack
- **Runtime**: Node.js
- **GitHub SDK**: `@octokit/rest`
- **AI**: `@anthropic-ai/sdk` — model `claude-sonnet-4-20250514`
- **Scheduler**: `node-cron`
- **Notifications**: Telegram bot API / Slack webhook / SMTP

---

## Skeleton code

### agent1-scout.js
```js
import { Octokit } from "@octokit/rest";

const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

async function scoutPRs(username) {
  // PRs that require your review
  const { data } = await octokit.rest.search.issuesAndPullRequests({
    q: `is:pr is:open review-requested:${username}`,
  });

  // PRs in your repos with pending comments
  const { data: mentioned } = await octokit.rest.search.issuesAndPullRequests({
    q: `is:pr is:open mentions:${username} involves:${username}`,
  });

  return { reviewRequested: data.items, mentioned: mentioned.items };
}

export { scoutPRs };
```

### agent2-reviewer.js
```js
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from env

async function reviewPR(pr, octokit) {
  // Download the diff
  const { data: diff } = await octokit.request("GET " + pr.pull_request.url, {
    headers: { Accept: "application/vnd.github.v3.diff" },
  });

  const review = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 2000,
    messages: [{
      role: "user",
      content: `Review this pull request.
Title: ${pr.title}
Author: ${pr.user.login}

Diff:
${diff.slice(0, 8000)}

Reply with:
1. SUMMARY (2 lines)
2. CRITICAL ISSUES (blockers)
3. SUGGESTIONS (non-blocking)
4. VERDICT: APPROVE / REQUEST_CHANGES / COMMENT`
    }]
  });

  return review.content[0].text;
}

export { reviewPR };
```

### agent3-briefing.js (with scheduler)
```js
import cron from "node-cron";
import { scoutPRs } from "./agent1-scout.js";
import { reviewPR } from "./agent2-reviewer.js";
import { Octokit } from "@octokit/rest";

const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
const GITHUB_USERNAME = process.env.GITHUB_USERNAME;

// Every morning at 8:00, Monday-Friday
cron.schedule("0 8 * * 1-5", async () => {
  console.log("🚀 Starting daily PR briefing...");

  const prs = await scoutPRs(GITHUB_USERNAME);

  const reviews = await Promise.all(
    prs.reviewRequested.map(pr => reviewPR(pr, octokit))
  );

  const briefing = formatBriefing(prs, reviews);
  console.log(briefing);

  // TODO: choose notification channel
  // await sendTelegram(briefing);
  // await sendSlack(briefing);
  // await sendEmail(briefing);
});

function formatBriefing(prs, reviews) {
  const lines = [`🌅 *Daily PR Briefing*\n`];

  lines.push(`📌 *${prs.reviewRequested.length} reviews requested*`);
  prs.reviewRequested.forEach((pr, i) => {
    const firstLine = reviews[i]?.split('\n')[0] ?? '';
    lines.push(`• [${pr.title}](${pr.html_url})\n  ${firstLine}`);
  });

  lines.push(`\n📋 *Prioritized task list*`);
  reviews.forEach((r, i) => {
    const isCritical = r.includes('CRITICAL ISSUES') && !r.includes('None');
    const icon = isCritical ? '🔴' : '🟡';
    lines.push(`${icon} ${prs.reviewRequested[i].title}`);
  });

  return lines.join('\n');
}

export { formatBriefing };
```

---

## Required environment variables
```env
GITHUB_TOKEN=ghp_...
GITHUB_USERNAME=your-username
ANTHROPIC_API_KEY=sk-ant-...
TELEGRAM_BOT_TOKEN=...      # optional
TELEGRAM_CHAT_ID=...        # optional
SLACK_WEBHOOK_URL=...       # optional
```

---

## Important implementation notes

- **GitHub API rate limiting**: 5000 req/hour with an authenticated token. For many PRs, prefer GraphQL (1 query vs N REST calls).
- **Claude API cost**: ~$0.01 per review (diff ~3KB). With 10 PRs/day = ~$0.10/day.
- **Dry-run mode recommended**: start without auto-posting on GitHub, validate review quality first.
- **Infra-free alternative**: GitHub Actions with a `schedule:` trigger instead of a local cron.
- **Large diffs**: truncate to 8000 chars or split by file and review in chunks.

---

## Suggested next steps
1. Implement `agent1-scout.js` fully with error handling
2. Test Claude review quality on real PRs (dry-run)
3. Choose and implement a notification channel (Telegram recommended)
4. Decide whether to enable automatic review posting on GitHub
5. Optional: GraphQL version for efficiency across many repos