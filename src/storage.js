import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const DEFAULT_DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

function getDataDir() {
  return process.env.DATA_DIR ?? DEFAULT_DATA_DIR;
}

function ensureDataDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function repoName(repositoryUrl) {
  return repositoryUrl?.split('/').slice(-2).join('/') ?? 'unknown/repo';
}

function saveRun(prs, results) {
  const dir = getDataDir();
  ensureDataDir(dir);
  const date = new Date().toISOString().slice(0, 10);
  const run = {
    date,
    generatedAt: new Date().toISOString(),
    prs: prs.map((pr, i) => ({
      id: pr.id,
      title: pr.title,
      html_url: pr.html_url,
      author: pr.user.login,
      repo: repoName(pr.repository_url),
      createdAt: pr.created_at,
      review: results[i].status === 'fulfilled' ? results[i].value : null,
    })),
  };
  writeFileSync(join(dir, `${date}.json`), JSON.stringify(run, null, 2));
  return run;
}

function listRuns() {
  const dir = getDataDir();
  ensureDataDir(dir);
  return readdirSync(dir)
    .filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map(f => f.replace('.json', ''))
    .sort()
    .reverse();
}

function loadRun(date) {
  const dir = getDataDir();
  const path = join(dir, `${date}.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function loadLatestRun() {
  const runs = listRuns();
  if (runs.length === 0) return null;
  return loadRun(runs[0]);
}

function getCachePath() {
  return join(getDataDir(), 'review-cache.json');
}

function loadCache() {
  const path = getCachePath();
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return {};
  }
}

function getCachedReview(prId, updatedAt) {
  return loadCache()[`${prId}:${updatedAt}`] ?? null;
}

function setCachedReview(prId, updatedAt, review) {
  const dir = getDataDir();
  ensureDataDir(dir);
  const cache = loadCache();
  cache[`${prId}:${updatedAt}`] = review;
  writeFileSync(getCachePath(), JSON.stringify(cache, null, 2));
}

export { saveRun, loadLatestRun, loadRun, listRuns, getCachedReview, setCachedReview };
