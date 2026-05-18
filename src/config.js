function loadConfig() {
  const required = ['GITHUB_TOKEN', 'GITHUB_USERNAME', 'GITHUB_REPOS', 'ANTHROPIC_API_KEY'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing required env vars: ${missing.join(', ')}`);
  }

  const githubRepos = process.env.GITHUB_REPOS.split(',').map(r => r.trim()).filter(Boolean);
  if (githubRepos.length === 0) {
    throw new Error('GITHUB_REPOS must contain at least one valid repo entry (e.g. org/repo)');
  }

  const hasTelegram = process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID;
  const hasSlack = !!process.env.SLACK_WEBHOOK_URL;

  if (!hasTelegram && !hasSlack) {
    throw new Error('Missing notification channel: set TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID or SLACK_WEBHOOK_URL');
  }

  return {
    githubToken: process.env.GITHUB_TOKEN,
    githubUsername: process.env.GITHUB_USERNAME,
    githubRepos,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL ?? null,
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? null,
    telegramChatId: process.env.TELEGRAM_CHAT_ID ?? null,
    notificationChannel: hasTelegram ? 'telegram' : 'slack',
    runNow: process.env.RUN_NOW === 'true',
    dashboardPort: parseInt(process.env.DASHBOARD_PORT ?? '3000', 10),
  };
}

export { loadConfig };
