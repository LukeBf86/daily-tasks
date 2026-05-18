function repoName(repositoryUrl) {
  return repositoryUrl?.split('/').slice(-2).join('/') ?? 'unknown/repo';
}

function formatBriefing(prs, results, date = new Date()) {
  const dateStr = date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });

  const blocks = [
    {
      type: 'header',
      text: { type: 'plain_text', text: `🌅 Daily PR Briefing — ${dateStr}` },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `📌 *${prs.length} review${prs.length === 1 ? '' : 's'} requested*`,
      },
    },
    { type: 'divider' },
  ];

  const sorted = prs
    .map((pr, i) => ({ pr, result: results[i] }))
    .sort((a, b) => {
      const aCritical = a.result.status === 'fulfilled' && a.result.value.critical.length > 0;
      const bCritical = b.result.status === 'fulfilled' && b.result.value.critical.length > 0;
      const aFailed = a.result.status === 'rejected';
      const bFailed = b.result.status === 'rejected';
      if (aCritical && !bCritical) return -1;
      if (!aCritical && bCritical) return 1;
      if (aFailed && !bFailed) return 1;
      if (!aFailed && bFailed) return -1;
      return 0;
    });

  for (const { pr, result } of sorted) {
    const link = `<${pr.html_url}|${pr.title}>`;
    const meta = `${repoName(pr.repository_url)} · by: ${pr.user.login}`;

    if (result.status === 'rejected') {
      blocks.push({
        type: 'section',
        text: { type: 'mrkdwn', text: `⚠️ *${link}* — Review failed\n${meta}` },
      });
    } else {
      const { summary: reviewSummary, critical, verdict } = result.value;
      const icon = critical.length > 0 ? '🔴' : '🟡';
      const criticalLine = critical.length > 0 ? `\n*Critical:* ${critical.join(' · ')}` : '';
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `${icon} *${link}* → ${verdict}\n${meta}\n${reviewSummary}${criticalLine}`,
        },
      });
    }
  }

  const completed = results.filter(r => r.status === 'fulfilled').length;
  const failed = results.filter(r => r.status === 'rejected').length;
  const summary = `✅ ${completed} review${completed === 1 ? '' : 's'} completed${failed > 0 ? ` · ⚠️ ${failed} error${failed === 1 ? '' : 's'}` : ''}`;

  blocks.push({ type: 'divider' });
  blocks.push({ type: 'section', text: { type: 'mrkdwn', text: summary } });

  return blocks;
}

async function sendBriefing(webhookUrl, blocks) {
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blocks }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Slack webhook failed: ${response.status} ${body}`);
  }
}

function formatTelegramMessage(prs, results, date = new Date()) {
  const dateStr = date.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  const critical = results.filter(r => r.status === 'fulfilled' && r.value.critical.length > 0).length;
  const approved = results.filter(r => r.status === 'fulfilled' && r.value.verdict === 'APPROVE').length;
  const port = process.env.DASHBOARD_PORT ?? '3000';
  return `🔔 PR Review completata — ${dateStr}\n\n${prs.length} PR analizzate · ${critical} critiche · ${approved} approvate\n\n👉 http://localhost:${port}`;
}

async function sendTelegram(botToken, chatId, text) {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Telegram sendMessage failed: ${response.status} ${body}`);
  }
}

export { formatBriefing, sendBriefing, formatTelegramMessage, sendTelegram };
