import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server.js';

const mockStorage = {
  loadLatestRun: vi.fn(),
  loadRun: vi.fn(),
  listRuns: vi.fn(),
};

const app = createApp(mockStorage);

const sampleRun = {
  date: '2026-05-18',
  generatedAt: '2026-05-18T08:00:00Z',
  prs: [{
    id: 1,
    title: 'feat: auth',
    html_url: 'https://github.com/org/repo/pull/1',
    author: 'mario',
    repo: 'org/repo',
    createdAt: '2026-05-18T10:00:00Z',
    review: {
      summary: 'Looks good.',
      verdict: 'APPROVE',
      critical: [],
      suggestions: [],
      files: [
        { filename: 'src/auth.js', comments: [{ line: 10, severity: 'suggestion', text: 'Consider caching' }] },
      ],
    },
  }],
};

describe('GET /', () => {
  beforeEach(() => {
    mockStorage.loadLatestRun.mockReturnValue(sampleRun);
    mockStorage.loadRun.mockReturnValue(null);
    mockStorage.listRuns.mockReturnValue(['2026-05-18']);
  });

  it('returns 200 with PR title in body', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('feat: auth');
  });

  it('shows empty message when no runs exist', async () => {
    mockStorage.loadLatestRun.mockReturnValue(null);
    mockStorage.listRuns.mockReturnValue([]);
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Nessuna review');
  });

  it('loads specific run when ?run= is provided', async () => {
    mockStorage.loadRun.mockReturnValue(sampleRun);
    const res = await request(app).get('/?run=2026-05-18');
    expect(res.status).toBe(200);
    expect(mockStorage.loadRun).toHaveBeenCalledWith('2026-05-18');
  });
});

describe('GET /pr/:date/:prId', () => {
  beforeEach(() => {
    mockStorage.loadRun.mockReturnValue(sampleRun);
  });

  it('returns 200 with PR title and filename', async () => {
    const res = await request(app).get('/pr/2026-05-18/1');
    expect(res.status).toBe(200);
    expect(res.text).toContain('feat: auth');
    expect(res.text).toContain('src/auth.js');
  });

  it('returns 404 when run does not exist', async () => {
    mockStorage.loadRun.mockReturnValue(null);
    const res = await request(app).get('/pr/2020-01-01/1');
    expect(res.status).toBe(404);
  });

  it('returns 404 when PR id is not in the run', async () => {
    const res = await request(app).get('/pr/2026-05-18/999');
    expect(res.status).toBe(404);
  });
});

describe('GET /api/runs', () => {
  it('returns JSON array of available run dates', async () => {
    mockStorage.listRuns.mockReturnValue(['2026-05-18', '2026-05-17']);
    const res = await request(app).get('/api/runs');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(['2026-05-18', '2026-05-17']);
  });
});
