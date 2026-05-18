function twoMonthsAgoDate() {
  const d = new Date();
  d.setMonth(d.getMonth() - 2);
  return d.toISOString().slice(0, 10);
}

async function scoutPRs(octokit, { githubRepos }) {
  const repoFilter = githubRepos.map(r => `repo:${r}`).join(' ');
  const since = twoMonthsAgoDate();
  const query = `is:pr is:open -review:approved created:>=${since} ${repoFilter}`;

  const { data } = await octokit.rest.search.issuesAndPullRequests({ q: query, sort: 'created', order: 'desc', per_page: 100 });
  return data.items.filter(pr => pr.user.type !== 'Bot');
}

export { scoutPRs, twoMonthsAgoDate };
