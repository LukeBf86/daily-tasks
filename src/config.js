function loadConfig() {
  const required = ['GITHUB_TOKEN', 'GITHUB_USERNAME', 'GITHUB_REPOS', 'ANTHROPIC_API_KEY', 'SLACK_WEBHOOK_URL'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing required env vars: ${missing.join(', ')}`);
  }

  return {
    githubToken: process.env.GITHUB_TOKEN,
    githubUsername: process.env.GITHUB_USERNAME,
    githubRepos: process.env.GITHUB_REPOS.split(',').map(r => r.trim()).filter(Boolean),
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL,
    runNow: process.env.RUN_NOW === 'true',
  };
}

export { loadConfig };
