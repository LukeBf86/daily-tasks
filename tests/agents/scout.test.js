import { describe, it, expect, vi } from 'vitest';
import { scoutPRs } from '../../src/agents/scout.js';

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

    const result = await scoutPRs(mockOctokit, {
      githubUsername: 'testuser',
      githubRepos: ['org/repo1', 'org/repo2'],
    });

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('feat: add login');
    expect(mockOctokit.rest.search.issuesAndPullRequests).toHaveBeenCalledWith({
      q: 'is:pr is:open review-requested:testuser repo:org/repo1 repo:org/repo2',
    });
  });

  it('returns empty array when no PRs found', async () => {
    const mockOctokit = {
      rest: {
        search: {
          issuesAndPullRequests: vi.fn().mockResolvedValue({ data: { items: [] } }),
        },
      },
    };

    const result = await scoutPRs(mockOctokit, {
      githubUsername: 'testuser',
      githubRepos: ['org/repo1'],
    });

    expect(result).toEqual([]);
  });
});
