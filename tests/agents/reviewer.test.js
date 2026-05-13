import { describe, it, expect, vi } from 'vitest';
import { reviewPR } from '../../src/agents/reviewer.js';

const mockPR = {
  title: 'feat: add login',
  user: { login: 'mario' },
  pull_request: { url: 'https://api.github.com/repos/org/repo/pulls/1' },
};

describe('reviewPR', () => {
  it('returns parsed review JSON from Claude', async () => {
    const review = {
      summary: 'Adds login flow.',
      critical: [],
      suggestions: ['Add unit tests'],
      verdict: 'APPROVE',
    };

    const mockOctokit = {
      request: vi.fn().mockResolvedValue({ data: 'diff --git a/auth.js b/auth.js\n+const login = () => {};' }),
    };
    const mockAnthropic = {
      messages: {
        create: vi.fn().mockResolvedValue({
          content: [{ text: JSON.stringify(review) }],
        }),
      },
    };

    const result = await reviewPR(mockOctokit, mockAnthropic, mockPR);

    expect(result).toEqual(review);
    expect(mockOctokit.request).toHaveBeenCalledWith(
      `GET ${mockPR.pull_request.url}`,
      { headers: { Accept: 'application/vnd.github.v3.diff' } }
    );
  });

  it('truncates diffs longer than 8000 chars before sending to Claude', async () => {
    const longDiff = 'a'.repeat(10000);
    const review = { summary: 'Big PR.', critical: ['Too large'], suggestions: [], verdict: 'REQUEST_CHANGES' };

    const mockOctokit = {
      request: vi.fn().mockResolvedValue({ data: longDiff }),
    };
    const mockAnthropic = {
      messages: {
        create: vi.fn().mockResolvedValue({ content: [{ text: JSON.stringify(review) }] }),
      },
    };

    await reviewPR(mockOctokit, mockAnthropic, mockPR);

    const sentContent = mockAnthropic.messages.create.mock.calls[0][0].messages[0].content;
    expect(sentContent).toContain('a'.repeat(8000));
    expect(sentContent).not.toContain('a'.repeat(8001));
  });

  it('sets cache_control ephemeral on the system prompt', async () => {
    const review = { summary: 'OK', critical: [], suggestions: [], verdict: 'APPROVE' };
    const mockOctokit = { request: vi.fn().mockResolvedValue({ data: 'small diff' }) };
    const mockAnthropic = {
      messages: {
        create: vi.fn().mockResolvedValue({ content: [{ text: JSON.stringify(review) }] }),
      },
    };

    await reviewPR(mockOctokit, mockAnthropic, mockPR);

    const call = mockAnthropic.messages.create.mock.calls[0][0];
    expect(call.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(call.model).toBe('claude-sonnet-4-6');
  });

  it('throws when Claude returns malformed JSON', async () => {
    const mockOctokit = { request: vi.fn().mockResolvedValue({ data: 'diff' }) };
    const mockAnthropic = {
      messages: {
        create: vi.fn().mockResolvedValue({ content: [{ text: 'not json' }] }),
      },
    };

    await expect(reviewPR(mockOctokit, mockAnthropic, mockPR)).rejects.toThrow();
  });
});
