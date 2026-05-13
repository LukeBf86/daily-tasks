import 'dotenv/config';
import cron from 'node-cron';
import Anthropic from '@anthropic-ai/sdk';
import { Octokit } from '@octokit/rest';
import { loadConfig } from './config.js';
import { scoutPRs } from './agents/scout.js';
import { reviewPR } from './agents/reviewer.js';
import { formatBriefing, sendBriefing } from './agents/briefing.js';

async function run(config) {
  const octokit = new Octokit({ auth: config.githubToken });
  const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

  console.log('🚀 Starting daily PR briefing...');

  const prs = await scoutPRs(octokit, config);

  if (prs.length === 0) {
    console.log('No PRs requiring review. Skipping briefing.');
    return;
  }

  console.log(`Found ${prs.length} PR(s). Reviewing in parallel...`);

  const results = await Promise.allSettled(
    prs.map(pr => reviewPR(octokit, anthropic, pr))
  );

  const blocks = formatBriefing(prs, results);
  await sendBriefing(config.slackWebhookUrl, blocks);

  const failed = results.filter(r => r.status === 'rejected').length;
  console.log(`✅ Briefing sent. ${prs.length - failed} review(s) completed, ${failed} failed.`);
}

const config = loadConfig();

if (config.runNow) {
  run(config).catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
} else {
  cron.schedule('0 8 * * 1-5', () => {
    run(config).catch(err => console.error('Cron job error:', err));
  });
  console.log('PR Review Agent scheduled for 08:00 Mon–Fri. Waiting...');
}
