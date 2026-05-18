import { describe, it, expect, vi } from 'vitest';
import { scoutPRs, twoMonthsAgoDate } from '../../src/agents/scout.js';

describe('twoMonthsAgoDate', () => {
  it('returns a YYYY-MM-DD string exactly 2 months before today', () => {
    const result = twoMonthsAgoDate();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const expected = new Date();
    expected.setMonth(expected.getMonth() - 2);
    expect(result).toBe(expected.toISOString().slice(0, 10));
  });
});

describe('scoutPRs', () => {
  it('returns PR items from the search result', async () => {
    const mockOctokit = {
      rest: {
        search: {
          issuesAndPullRequests: vi.fn().mockResolvedValue({
            data: {
              items: [
                {
                  id: 1,
                  title: 'feat: add login',
                  html_url: 'https://github.com/org/repo/pull/1',
                  user: { login: 'mario' },
                  pull_request: { url: 'https://api.github.com/repos/org/repo/pulls/1' },
                  repository_url: 'https://api.github.com/repos/org/repo1',
                },
              ],
            },
          }),
        },
      },
    };

    const result = await scoutPRs(mockOctokit, { githubRepos: ['org/repo1', 'org/repo2'] });

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('feat: add login');

    const calledWith = mockOctokit.rest.search.issuesAndPullRequests.mock.calls[0][0];
    expect(calledWith.q).toContain('is:pr is:open');
    expect(calledWith.q).toContain('-review:approved');
    expect(calledWith.q).toContain('repo:org/repo1');
    expect(calledWith.q).toContain('repo:org/repo2');
    expect(calledWith.q).toMatch(/created:>=\d{4}-\d{2}-\d{2}/);
    expect(calledWith.sort).toBe('created');
    expect(calledWith.order).toBe('desc');
  });

  it('returns empty array when no PRs found', async () => {
    const mockOctokit = {
      rest: {
        search: {
          issuesAndPullRequests: vi.fn().mockResolvedValue({ data: { items: [] } }),
        },
      },
    };

    const result = await scoutPRs(mockOctokit, { githubRepos: ['org/repo1'] });
    expect(result).toEqual([]);
  });

  it('filters out PRs created by bots', async () => {
    const mockOctokit = {
      rest: {
        search: {
          issuesAndPullRequests: vi.fn().mockResolvedValue({
            data: {
              items: [
                { id: 1, title: 'chore: bump deps', user: { login: 'dependabot[bot]', type: 'Bot' } },
                { id: 2, title: 'feat: real feature', user: { login: 'mario', type: 'User' } },
                { id: 3, title: 'fix: copilot fix', user: { login: 'copilot[bot]', type: 'Bot' } },
              ],
            },
          }),
        },
      },
    };

    const result = await scoutPRs(mockOctokit, { githubRepos: ['org/repo1'] });
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('feat: real feature');
  });
});
