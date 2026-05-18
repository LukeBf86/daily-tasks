const SYSTEM_PROMPT = `You are a senior software engineer performing pull request reviews. Review each changed file carefully. Always respond with a valid JSON object with exactly these fields:
- summary: string (2 sentences max)
- critical: array of strings (blocking issues, empty array if none)
- suggestions: array of strings (non-blocking improvements, empty array if none)
- verdict: one of "APPROVE", "REQUEST_CHANGES", "COMMENT"
- files: array of objects, one per file in the PR, each with:
  - filename: string (exact filename from the PR)
  - comments: array of objects (empty array if no issues), each with:
    - line: number (approximate line number in the diff, 0 if unknown)
    - severity: "critical" or "suggestion"
    - text: string

Never include markdown code fences or any text outside the JSON object.`;

const MAX_PATCH_CHARS = 6000;

function parsePullUrl(pullUrl) {
  const match = pullUrl.match(/repos\/([^/]+)\/([^/]+)\/pulls\/(\d+)/);
  if (!match) throw new Error(`Cannot parse pull request URL: ${pullUrl}`);
  return { owner: match[1], repo: match[2], pull_number: parseInt(match[3], 10) };
}

async function reviewPR(octokit, anthropic, pr) {
  const { owner, repo, pull_number } = parsePullUrl(pr.pull_request.url);

  const { data: files } = await octokit.rest.pulls.listFiles({ owner, repo, pull_number, per_page: 100 });

  const fileBlocks = files.map(f => {
    const patch = f.patch == null
      ? '[binary or empty file — no patch available]'
      : f.patch.length > MAX_PATCH_CHARS
        ? f.patch.slice(0, MAX_PATCH_CHARS) + '\n[patch truncated]'
        : f.patch;
    return `[FILE: ${f.filename} — ${f.status}, +${f.additions} -${f.deletions}]\n<patch>\n${patch}\n</patch>`;
  }).join('\n\n');

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4096,
    system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [{
      role: 'user',
      content: `Review this pull request.\nTitle: ${pr.title}\nAuthor: ${pr.user.login}\n\n${fileBlocks}`,
    }],
  });

  const block = message.content[0];
  if (!block || block.type !== 'text') {
    throw new Error(`Unexpected response content type from Claude for PR "${pr.title}"`);
  }

  let parsed;
  try {
    const raw = block.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Claude returned unparseable JSON for PR "${pr.title}": ${block.text.slice(0, 200)}`);
  }

  if (
    typeof parsed.summary !== 'string' ||
    !Array.isArray(parsed.critical) ||
    !Array.isArray(parsed.suggestions) ||
    !['APPROVE', 'REQUEST_CHANGES', 'COMMENT'].includes(parsed.verdict) ||
    !Array.isArray(parsed.files)
  ) {
    throw new Error(`Claude returned an invalid review shape for PR "${pr.title}": ${JSON.stringify(parsed).slice(0, 200)}`);
  }

  return parsed;
}

export { reviewPR };
