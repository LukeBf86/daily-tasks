import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('loadConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = {
      ...originalEnv,
      GITHUB_TOKEN: 'ghp_test',
      GITHUB_USERNAME: 'testuser',
      GITHUB_REPOS: 'org/repo1, org/repo2',
      ANTHROPIC_API_KEY: 'sk-ant-test',
      SLACK_WEBHOOK_URL: 'https://hooks.slack.com/test',
      TELEGRAM_BOT_TOKEN: undefined,
      TELEGRAM_CHAT_ID: undefined,
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('parses repos into a trimmed array', async () => {
    const { loadConfig } = await import('../src/config.js');
    const config = loadConfig();
    expect(config.githubRepos).toEqual(['org/repo1', 'org/repo2']);
  });

  it('throws when a required env var is missing', async () => {
    delete process.env.GITHUB_TOKEN;
    const { loadConfig } = await import('../src/config.js');
    expect(() => loadConfig()).toThrow('Missing required env vars: GITHUB_TOKEN');
  });

  it('throws when no notification channel is configured', async () => {
    delete process.env.SLACK_WEBHOOK_URL;
    const { loadConfig } = await import('../src/config.js');
    expect(() => loadConfig()).toThrow('Missing notification channel');
  });

  it('uses telegram channel when TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'bot-token';
    process.env.TELEGRAM_CHAT_ID = '12345';
    delete process.env.SLACK_WEBHOOK_URL;
    const { loadConfig } = await import('../src/config.js');
    const config = loadConfig();
    expect(config.notificationChannel).toBe('telegram');
    expect(config.telegramBotToken).toBe('bot-token');
    expect(config.telegramChatId).toBe('12345');
  });

  it('uses slack channel when only SLACK_WEBHOOK_URL is set', async () => {
    const { loadConfig } = await import('../src/config.js');
    const config = loadConfig();
    expect(config.notificationChannel).toBe('slack');
    expect(config.slackWebhookUrl).toBe('https://hooks.slack.com/test');
  });

  it('prefers telegram over slack when both are set', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'bot-token';
    process.env.TELEGRAM_CHAT_ID = '12345';
    const { loadConfig } = await import('../src/config.js');
    const config = loadConfig();
    expect(config.notificationChannel).toBe('telegram');
  });

  it('defaults runNow to false', async () => {
    const { loadConfig } = await import('../src/config.js');
    const config = loadConfig();
    expect(config.runNow).toBe(false);
  });

  it('sets runNow to true when RUN_NOW=true', async () => {
    process.env.RUN_NOW = 'true';
    const { loadConfig } = await import('../src/config.js');
    const config = loadConfig();
    expect(config.runNow).toBe(true);
  });

  it('throws when GITHUB_REPOS contains only separators', async () => {
    process.env.GITHUB_REPOS = ',,,';
    const { loadConfig } = await import('../src/config.js');
    expect(() => loadConfig()).toThrow('GITHUB_REPOS must contain at least one valid repo entry');
  });

  it('defaults dashboardPort to 3000', async () => {
    const { loadConfig } = await import('../src/config.js');
    const config = loadConfig();
    expect(config.dashboardPort).toBe(3000);
  });
});
