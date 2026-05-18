import { describe, it, expect, vi } from 'vitest';
import { reviewPR } from '../../src/agents/reviewer.js';

const mockPR = {
  id: 42,
  title: 'feat: add login',
  user: { login: 'mario' },
  pull_request: { url: 'https://api.github.com/repos/org/repo/pulls/42' },
};

const mockFiles = [
  { filename: 'src/auth.js', status: 'modified', additions: 10, deletions: 3, patch: '@@ -1,3 +1,10 @@\n-old\n+new' },
  { filename: 'src/utils.js', status: 'added', additions: 5, deletions: 0, patch: '@@ -0,0 +1,5 @@\n+added' },
];

const validReview = {
  summary: 'Looks good.',
  verdict: 'APPROVE',
  critical: [],
  suggestions: ['Add a test'],
  files: [
    { filename: 'src/auth.js', comments: [{ line: 5, severity: 'suggestion', text: 'Extract this' }] },
    { filename: 'src/utils.js', comments: [] },
  ],
};

function makeOctokit(files = mockFiles) {
  return { rest: { pulls: { listFiles: vi.fn().mockResolvedValue({ data: files }) } } };
}

function makeAnthropic(review = validReview) {
  return {
    messages: {
      create: vi.fn().mockResolvedValue({ content: [{ type: 'text', text: JSON.stringify(review) }] }),
    },
  };
}

describe('reviewPR', () => {
  it('calls listFiles with correct owner/repo/pull_number', async () => {
    const octokit = makeOctokit();
    await reviewPR(octokit, makeAnthropic(), mockPR);
    expect(octokit.rest.pulls.listFiles).toHaveBeenCalledWith({
      owner: 'org', repo: 'repo', pull_number: 42, per_page: 100,
    });
  });

  it('includes all filenames and patches in the Claude prompt', async () => {
    const anthropic = makeAnthropic();
    await reviewPR(makeOctokit(), anthropic, mockPR);
    const prompt = anthropic.messages.create.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain('src/auth.js');
    expect(prompt).toContain('src/utils.js');
    expect(prompt).toContain('@@ -1,3 +1,10 @@');
  });

  it('returns parsed review with files array', async () => {
    const result = await reviewPR(makeOctokit(), makeAnthropic(), mockPR);
    expect(result.verdict).toBe('APPROVE');
    expect(result.files).toHaveLength(2);
    expect(result.files[0].filename).toBe('src/auth.js');
    expect(result.files[0].comments[0].severity).toBe('suggestion');
  });

  it('sets cache_control ephemeral on the system prompt', async () => {
    const anthropic = makeAnthropic();
    await reviewPR(makeOctokit(), anthropic, mockPR);
    const call = anthropic.messages.create.mock.calls[0][0];
    expect(call.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(call.model).toBe('claude-sonnet-4-6');
  });

  it('truncates patches longer than 6000 chars', async () => {
    const longFiles = [{ filename: 'big.js', status: 'modified', additions: 100, deletions: 0, patch: 'x'.repeat(7000) }];
    const anthropic = makeAnthropic({ ...validReview, files: [{ filename: 'big.js', comments: [] }] });
    await reviewPR(makeOctokit(longFiles), anthropic, mockPR);
    const prompt = anthropic.messages.create.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain('[patch truncated]');
  });

  it('handles files with no patch (binary files)', async () => {
    const binaryFiles = [{ filename: 'image.png', status: 'added', additions: 0, deletions: 0, patch: undefined }];
    const anthropic = makeAnthropic({ ...validReview, files: [{ filename: 'image.png', comments: [] }] });
    await reviewPR(makeOctokit(binaryFiles), anthropic, mockPR);
    const prompt = anthropic.messages.create.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain('binary or empty file');
  });

  it('throws when Claude returns malformed JSON', async () => {
    const anthropic = { messages: { create: vi.fn().mockResolvedValue({ content: [{ type: 'text', text: 'not json' }] }) } };
    await expect(reviewPR(makeOctokit(), anthropic, mockPR)).rejects.toThrow('unparseable JSON');
  });

  it('parses valid JSON wrapped in markdown code fences', async () => {
    const fenced = `\`\`\`json\n${JSON.stringify(validReview)}\n\`\`\``;
    const anthropic = { messages: { create: vi.fn().mockResolvedValue({ content: [{ type: 'text', text: fenced }] }) } };
    const result = await reviewPR(makeOctokit(), anthropic, mockPR);
    expect(result.verdict).toBe('APPROVE');
    expect(result.files).toHaveLength(2);
  });

  it('throws when review shape is missing files array', async () => {
    const bad = { summary: 'ok', verdict: 'APPROVE', critical: [], suggestions: [] };
    const anthropic = makeAnthropic(bad);
    await expect(reviewPR(makeOctokit(), anthropic, mockPR)).rejects.toThrow('invalid review shape');
  });

  it('throws when Claude returns unexpected content type', async () => {
    const anthropic = { messages: { create: vi.fn().mockResolvedValue({ content: [{ type: 'tool_use', id: 'x' }] }) } };
    await expect(reviewPR(makeOctokit(), anthropic, mockPR)).rejects.toThrow('Unexpected response content type');
  });
});
