const SYSTEM_PROMPT = `You are a senior software engineer performing pull request reviews. Be concise and precise. Always respond with a valid JSON object with exactly these fields:
- summary: string (2 sentences max)
- critical: array of strings (blocking issues, empty array if none)
- suggestions: array of strings (non-blocking improvements, empty array if none)
- verdict: one of "APPROVE", "REQUEST_CHANGES", "COMMENT"

Never include markdown code fences or any text outside the JSON object.`;

async function reviewPR(octokit, anthropic, pr) {
  const { data: diff } = await octokit.request(`GET ${pr.pull_request.url}`, {
    headers: { Accept: 'application/vnd.github.v3.diff' },
  });

  const diffStr = typeof diff === 'string' ? diff : String(diff);
  const truncatedDiff = diffStr.slice(0, 8000);

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    system: [
      {
        type: 'text',
        text: SYSTEM_PROMPT,
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [
      {
        role: 'user',
        content: `Review this pull request.\nTitle: ${pr.title}\nAuthor: ${pr.user.login}\n\nDiff:\n${truncatedDiff}`,
      },
    ],
  });

  return JSON.parse(message.content[0].text);
}

export { reviewPR };
