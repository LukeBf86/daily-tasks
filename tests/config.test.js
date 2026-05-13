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
});
