import 'dotenv/config';
import cron from 'node-cron';
import Anthropic from '@anthropic-ai/sdk';
import { Octokit } from '@octokit/rest';
import pLimit from 'p-limit';
import { loadConfig } from './config.js';
import { scoutPRs } from './agents/scout.js';
import { reviewPR } from './agents/reviewer.js';
import { formatTelegramMessage, sendTelegram, formatBriefing, sendBriefing } from './agents/briefing.js';
import { createApp, startServer } from './server.js';
import * as storage from './storage.js';

async function run(config) {
  const octokit = new Octokit({ auth: config.githubToken });
  console.log('🚀 Starting daily PR review...');

  let prs;
  try {
    prs = await scoutPRs(octokit, config);
  } catch (err) {
    console.error('Scout failed:', err.message);
    const errMsg = `⚠️ PR Review Agent — Scout failed\n${err.message}`;
    if (config.notificationChannel === 'telegram') {
      await sendTelegram(config.telegramBotToken, config.telegramChatId, errMsg)
        .catch(e => console.error('Telegram error:', e.message));
    } else {
      await sendBriefing(config.slackWebhookUrl, [
        { type: 'section', text: { type: 'mrkdwn', text: `⚠️ *PR Review Agent — Scout failed*\n${err.message}` } },
      ]).catch(e => console.error('Slack error:', e.message));
    }
    return;
  }

  if (prs.length === 0) {
    console.log('No PRs requiring review. Skipping.');
    return;
  }

  console.log(`Found ${prs.length} PR(s). Reviewing...`);
  const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });
  const limit = pLimit(5);
  const results = await Promise.allSettled(
    prs.map(pr => limit(async () => {
      const cached = storage.getCachedReview(pr.id, pr.updated_at);
      if (cached) {
        console.log(`Cache hit for "${pr.title}" (unchanged since ${pr.updated_at})`);
        return cached;
      }
      const review = await reviewPR(octokit, anthropic, pr);
      storage.setCachedReview(pr.id, pr.updated_at, review);
      return review;
    }))
  );

  const failedCount = results.filter(r => r.status === 'rejected').length;
  results.forEach((result, i) => {
    if (result.status === 'rejected') {
      console.error(`Review failed for "${prs[i].title}": ${result.reason?.message ?? result.reason}`);
    }
  });
  console.log(`Reviews: ${prs.length - failedCount} completed, ${failedCount} failed.`);

  try {
    storage.saveRun(prs, results);
    console.log('Run saved to data/');
  } catch (err) {
    console.error('Failed to save run:', err.message);
  }

  try {
    if (config.notificationChannel === 'telegram') {
      const text = formatTelegramMessage(prs, results);
      await sendTelegram(config.telegramBotToken, config.telegramChatId, text);
    } else {
      await sendBriefing(config.slackWebhookUrl, formatBriefing(prs, results));
    }
    console.log(`✅ Notification sent. Dashboard: http://localhost:${config.dashboardPort}`);
  } catch (err) {
    console.error(`Failed to send notification: ${err.message}${err.cause ? ` (cause: ${err.cause?.message ?? err.cause})` : ''}`);
  }
}

const config = loadConfig();
const app = createApp(storage);
startServer(app, config.dashboardPort);

if (config.runNow) {
  run(config).catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
} else {
  cron.schedule('0 8 * * 1-5', () => {
    run(config).catch(err => console.error('Cron job error:', err));
  });
  console.log(`PR Review Agent scheduled for 08:00 Mon–Fri. Dashboard: http://localhost:${config.dashboardPort}`);
}
