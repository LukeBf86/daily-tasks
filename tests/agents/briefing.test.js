import { describe, it, expect, vi, afterEach } from 'vitest';
import { formatBriefing, sendBriefing, formatTelegramMessage, sendTelegram } from '../../src/agents/briefing.js';

const mockPRs = [
  {
    title: 'feat: new auth',
    html_url: 'https://github.com/org/repo/pull/1',
    user: { login: 'mario' },
    repository_url: 'https://api.github.com/repos/org/repo1',
  },
  {
    title: 'fix: readme typo',
    html_url: 'https://github.com/org/repo/pull/2',
    user: { login: 'giulia' },
    repository_url: 'https://api.github.com/repos/org/repo2',
  },
];

const mockResults = [
  {
    status: 'fulfilled',
    value: { summary: 'Adds auth system.', critical: ['Token not validated'], suggestions: [], verdict: 'REQUEST_CHANGES' },
  },
  {
    status: 'fulfilled',
    value: { summary: 'Fixes a typo.', critical: [], suggestions: [], verdict: 'APPROVE' },
  },
];

describe('formatBriefing', () => {
  it('produces a Block Kit payload with header, PR blocks, and summary', () => {
    const blocks = formatBriefing(mockPRs, mockResults);

    expect(blocks[0].type).toBe('header');
    expect(blocks[0].text.text).toMatch(/Daily PR Briefing/);

    const allText = blocks.map(b => JSON.stringify(b)).join('');
    expect(allText).toContain('feat: new auth');
    expect(allText).toContain('fix: readme typo');
    expect(allText).toContain('2 reviews completed');
  });

  it('places critical PRs (🔴) before non-critical ones (🟡)', () => {
    // Deliberately put the non-critical PR first to verify sorting actually reorders
    const prsReversed = [mockPRs[1], mockPRs[0]];
    const resultsReversed = [mockResults[1], mockResults[0]];
    const blocks = formatBriefing(prsReversed, resultsReversed);
    const allText = blocks.map(b => JSON.stringify(b)).join('');
    const criticalIndex = allText.indexOf('🔴');
    const normalIndex = allText.indexOf('🟡');
    expect(criticalIndex).toBeLessThan(normalIndex);
  });

  it('marks rejected results with ⚠️ and shows error count in summary', () => {
    const resultsWithError = [
      { status: 'rejected', reason: new Error('diff download failed') },
      { status: 'fulfilled', value: { summary: 'OK', critical: [], suggestions: [], verdict: 'APPROVE' } },
    ];
    const blocks = formatBriefing(mockPRs, resultsWithError);
    const allText = blocks.map(b => JSON.stringify(b)).join('');
    expect(allText).toContain('⚠️');
    expect(allText).toContain('1 error');
    expect(allText).toContain('1 review');
  });

  it('PR titles are rendered as Slack links', () => {
    const blocks = formatBriefing(mockPRs, mockResults);
    const allText = blocks.map(b => JSON.stringify(b)).join('');
    expect(allText).toContain('<https://github.com/org/repo/pull/1|feat: new auth>');
  });
});

describe('formatTelegramMessage', () => {
  it('returns a single string with counts and dashboard link', () => {
    const text = formatTelegramMessage(mockPRs, mockResults, new Date('2026-05-18'));
    expect(typeof text).toBe('string');
    expect(text).toContain('PR Review completata');
    expect(text).toContain('2 PR analizzate');
    expect(text).toContain('1 critiche');
    expect(text).toContain('1 approvate');
    expect(text).toMatch(/http:\/\/localhost:\d+/);
  });

  it('counts zero criticals and zero approved when all results are rejected', () => {
    const failed = [
      { status: 'rejected', reason: new Error('err') },
      { status: 'rejected', reason: new Error('err') },
    ];
    const text = formatTelegramMessage(mockPRs, failed, new Date('2026-05-18'));
    expect(text).toContain('0 critiche');
    expect(text).toContain('0 approvate');
  });
});

describe('sendTelegram', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('POSTs to the Telegram Bot API with the correct payload', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', mockFetch);
    await sendTelegram('bot-token', '12345', 'Hello');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.telegram.org/botbot-token/sendMessage',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: '12345', text: 'Hello', parse_mode: 'HTML', disable_web_page_preview: true }),
      })
    );
  });

  it('throws when the Telegram API returns a non-OK status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 400, text: vi.fn().mockResolvedValue('bad request') });
    vi.stubGlobal('fetch', mockFetch);
    await expect(sendTelegram('bot-token', '12345', 'Hello')).rejects.toThrow('Telegram sendMessage failed: 400');
  });
});

describe('sendBriefing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('POSTs the blocks to the Slack webhook URL as JSON', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', mockFetch);

    await sendBriefing('https://hooks.slack.com/test', [{ type: 'section' }]);

    expect(mockFetch).toHaveBeenCalledWith(
      'https://hooks.slack.com/test',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocks: [{ type: 'section' }] }),
      })
    );
  });

  it('throws when the Slack webhook returns a non-OK status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 400, text: vi.fn().mockResolvedValue('invalid_payload') });
    vi.stubGlobal('fetch', mockFetch);

    await expect(sendBriefing('https://hooks.slack.com/test', [])).rejects.toThrow(
      'Slack webhook failed: 400 invalid_payload'
    );
  });
});
