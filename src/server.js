import express from 'express';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const VIEWS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'views');

function readView(name) {
  return readFileSync(join(VIEWS_DIR, name), 'utf8');
}

function render(template, vars) {
  return Object.entries(vars).reduce(
    (html, [k, v]) => html.replaceAll(`{{${k}}}`, v),
    template
  );
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function verdictBadge(verdict) {
  if (!verdict) return '<span class="badge badge-error">N/A</span>';
  return `<span class="badge badge-${verdict}">${verdict}</span>`;
}

function fileIndicatorHtml(comments) {
  if (!comments || comments.length === 0) return '<div class="file-indicator ind-ok">✓ ok</div>';
  const critCount = comments.filter(c => c.severity === 'critical').length;
  if (critCount > 0) return `<div class="file-indicator ind-critical">● ${critCount} critico</div>`;
  return `<div class="file-indicator ind-suggestion">● ${comments.length} suggerimento</div>`;
}

function renderDashboard(storage, runDate) {
  const template = readView('dashboard.html');
  const run = runDate ? storage.loadRun(runDate) : storage.loadLatestRun();
  const runs = storage.listRuns();

  const currentDate = run?.date ?? runs[0] ?? '';
  const runOptions = runs.length === 0
    ? '<option value="">Nessuna run</option>'
    : runs.map(d => `<option value="${d}"${d === currentDate ? ' selected' : ''}>${d}</option>`).join('');

  let content;
  if (!run || run.prs.length === 0) {
    content = '<div class="empty">Nessuna review disponibile.</div>';
  } else {
    content = run.prs.map(pr => {
      const verdict = pr.review?.verdict ?? null;
      const summary = pr.review?.summary ?? 'Review non disponibile.';
      const critical = pr.review?.critical ?? [];
      const critHtml = critical.length > 0
        ? `<div class="pr-critical">⚠ ${critical.map(c => escapeHtml(c)).join(' · ')}</div>`
        : '<div class="pr-ok">✓ Nessun problema critico</div>';
      return `<a class="pr-card" href="/pr/${run.date}/${pr.id}">
        <div class="pr-card-top"><span class="pr-title">${escapeHtml(pr.title)}</span>${verdictBadge(verdict)}</div>
        <div class="pr-meta">${escapeHtml(pr.author)} · ${escapeHtml(pr.repo)} · ${new Date(pr.createdAt).toLocaleDateString('it-IT')}</div>
        <div class="pr-summary">${escapeHtml(summary)}</div>
        ${critHtml}
      </a>`;
    }).join('');
  }

  return render(template, { RUN_OPTIONS: runOptions, CONTENT: content });
}

function renderPrDetail(storage, date, prId) {
  const run = storage.loadRun(date);
  if (!run) return null;
  const pr = run.prs.find(p => String(p.id) === String(prId));
  if (!pr) return null;

  const template = readView('pr-detail.html');
  const review = pr.review;
  const files = review?.files ?? [];

  const criticalHtml = review?.critical?.length > 0
    ? `<ul class="critical-list">${review.critical.map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul>`
    : '';

  const fileSidebar = files.map((f, i) => {
    const hasCritical = f.comments.some(c => c.severity === 'critical');
    return `<div class="file-item" data-idx="${i}" data-has-critical="${hasCritical}" onclick="selectFile(${i})">
      <div class="file-name">${escapeHtml(f.filename)}</div>
      ${fileIndicatorHtml(f.comments)}
    </div>`;
  }).join('') || '<div class="sidebar-label">Nessun file</div>';

  const filePanels = files.map((f, i) => {
    const commentsHtml = f.comments.length === 0
      ? '<div class="no-comments">Nessun problema rilevato in questo file.</div>'
      : f.comments.map(c => `<div class="comment ${c.severity}">
          <div class="comment-line">riga ${c.line}</div>
          <div class="comment-severity sev-${c.severity}">${c.severity === 'critical' ? 'Critico' : 'Suggerimento'}</div>
          <div class="comment-text">${escapeHtml(c.text)}</div>
        </div>`).join('');
    return `<div class="file-panel" id="panel-${i}"><div class="panel-title">${escapeHtml(f.filename)}</div>${commentsHtml}</div>`;
  }).join('') || '<div class="no-comments">Nessun file analizzato.</div>';

  return render(template, {
    PR_TITLE: escapeHtml(pr.title),
    PR_AUTHOR: escapeHtml(pr.author),
    PR_DATE: new Date(pr.createdAt).toLocaleDateString('it-IT'),
    PR_URL: pr.html_url,
    VERDICT: review?.verdict ?? 'NA',
    PR_SUMMARY: escapeHtml(review?.summary ?? 'Review non disponibile.'),
    CRITICAL_HTML: criticalHtml,
    FILE_COUNT: String(files.length),
    FILE_SIDEBAR: fileSidebar,
    FILE_PANELS: filePanels,
    RUN_DATE: date,
  });
}

function createApp(storage) {
  const app = express();

  app.get('/', (req, res) => {
    res.send(renderDashboard(storage, req.query.run ?? null));
  });

  app.get('/pr/:date/:prId', (req, res) => {
    const html = renderPrDetail(storage, req.params.date, req.params.prId);
    if (!html) return res.status(404).send('<h1>404 — PR non trovata</h1><br><a href="/">← Dashboard</a>');
    res.send(html);
  });

  app.get('/api/runs', (req, res) => {
    res.json(storage.listRuns());
  });

  return app;
}

function startServer(app, port) {
  return app.listen(port, () => {
    console.log(`Dashboard: http://localhost:${port}`);
  });
}

export { createApp, startServer };
