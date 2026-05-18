import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const TEST_DIR = join(tmpdir(), `pr-review-storage-${Date.now()}`);

beforeEach(() => {
  process.env.DATA_DIR = TEST_DIR;
  mkdirSync(TEST_DIR, { recursive: true });
});

afterEach(() => {
  delete process.env.DATA_DIR;
  rmSync(TEST_DIR, { recursive: true, force: true });
});

function makePR(id) {
  return {
    id,
    title: `PR ${id}`,
    html_url: `https://github.com/org/repo/pull/${id}`,
    user: { login: 'mario' },
    repository_url: 'https://api.github.com/repos/org/repo',
    created_at: '2026-05-18T10:00:00Z',
  };
}

const okResult = {
  status: 'fulfilled',
  value: { summary: 'Looks good.', verdict: 'APPROVE', critical: [], suggestions: [], files: [] },
};

describe('saveRun', () => {
  it('writes a dated JSON file with mapped PR data', async () => {
    const { saveRun, loadLatestRun } = await import('../src/storage.js');
    saveRun([makePR(1)], [okResult]);
    const run = loadLatestRun();
    expect(run).not.toBeNull();
    expect(run.prs).toHaveLength(1);
    expect(run.prs[0].title).toBe('PR 1');
    expect(run.prs[0].author).toBe('mario');
    expect(run.prs[0].repo).toBe('org/repo');
    expect(run.prs[0].review.verdict).toBe('APPROVE');
  });

  it('stores null review for rejected results', async () => {
    const { saveRun, loadLatestRun } = await import('../src/storage.js');
    saveRun([makePR(2)], [{ status: 'rejected', reason: new Error('API error') }]);
    const run = loadLatestRun();
    expect(run.prs[0].review).toBeNull();
  });

  it('overwrites the file if called twice on the same day', async () => {
    const { saveRun, listRuns } = await import('../src/storage.js');
    saveRun([makePR(1)], [okResult]);
    saveRun([makePR(2)], [okResult]);
    expect(listRuns()).toHaveLength(1);
  });
});

describe('listRuns', () => {
  it('returns empty array when data dir has no run files', async () => {
    const { listRuns } = await import('../src/storage.js');
    expect(listRuns()).toEqual([]);
  });

  it('returns dates sorted descending', async () => {
    const { listRuns } = await import('../src/storage.js');
    writeFileSync(join(TEST_DIR, '2026-05-16.json'), '{}');
    writeFileSync(join(TEST_DIR, '2026-05-18.json'), '{}');
    writeFileSync(join(TEST_DIR, '2026-05-17.json'), '{}');
    expect(listRuns()).toEqual(['2026-05-18', '2026-05-17', '2026-05-16']);
  });
});

describe('loadRun', () => {
  it('returns null for a date with no file', async () => {
    const { loadRun } = await import('../src/storage.js');
    expect(loadRun('2020-01-01')).toBeNull();
  });
});

describe('loadLatestRun', () => {
  it('returns null when data dir is empty', async () => {
    const { loadLatestRun } = await import('../src/storage.js');
    expect(loadLatestRun()).toBeNull();
  });
});

describe('getCachedReview / setCachedReview', () => {
  it('returns null when no cache exists', async () => {
    const { getCachedReview } = await import('../src/storage.js');
    expect(getCachedReview(42, '2026-05-18T10:00:00Z')).toBeNull();
  });

  it('returns the stored review for a matching prId + updatedAt', async () => {
    const { getCachedReview, setCachedReview } = await import('../src/storage.js');
    const review = { verdict: 'APPROVE', summary: 'ok', critical: [], suggestions: [], files: [] };
    setCachedReview(42, '2026-05-18T10:00:00Z', review);
    expect(getCachedReview(42, '2026-05-18T10:00:00Z')).toEqual(review);
  });

  it('returns null when updatedAt does not match (PR was updated)', async () => {
    const { getCachedReview, setCachedReview } = await import('../src/storage.js');
    const review = { verdict: 'APPROVE', summary: 'ok', critical: [], suggestions: [], files: [] };
    setCachedReview(42, '2026-05-18T10:00:00Z', review);
    expect(getCachedReview(42, '2026-05-18T11:00:00Z')).toBeNull();
  });

  it('accumulates multiple PRs in the same cache file', async () => {
    const { getCachedReview, setCachedReview } = await import('../src/storage.js');
    const r1 = { verdict: 'APPROVE', summary: 'a', critical: [], suggestions: [], files: [] };
    const r2 = { verdict: 'REQUEST_CHANGES', summary: 'b', critical: ['issue'], suggestions: [], files: [] };
    setCachedReview(1, '2026-05-18T10:00:00Z', r1);
    setCachedReview(2, '2026-05-18T10:00:00Z', r2);
    expect(getCachedReview(1, '2026-05-18T10:00:00Z')).toEqual(r1);
    expect(getCachedReview(2, '2026-05-18T10:00:00Z')).toEqual(r2);
  });
});
