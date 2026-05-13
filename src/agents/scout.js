async function scoutPRs(octokit, { githubUsername, githubRepos }) {
  const repoFilter = githubRepos.map(r => `repo:${r}`).join(' ');
  const query = `is:pr is:open review-requested:${githubUsername} ${repoFilter}`;

  const { data } = await octokit.rest.search.issuesAndPullRequests({ q: query });
  return data.items;
}

export { scoutPRs };
