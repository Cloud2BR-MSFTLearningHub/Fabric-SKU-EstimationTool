'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const BADGE_START = '<!-- START BADGE -->';
const BADGE_END = '<!-- END BADGE -->';

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function buildBadgeBlock(totalViews, refreshDate) {
  return [
    BADGE_START,
    '<div align="center">',
    `  <img src="https://img.shields.io/badge/Total%20views-${encodeURIComponent(String(totalViews))}-limegreen" alt="Total views">`,
    `  <p>Refresh Date: ${refreshDate}</p>`,
    '</div>',
    BADGE_END,
  ].join('\n');
}

async function fetchTrafficViews(repo, token) {
  const response = await fetch(`https://api.github.com/repos/${repo}/traffic/views`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'repo-views-updater',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`GitHub traffic API request failed (${response.status}): ${errorText}`);
  }

  return response.json();
}

async function updateMetricsFile(metricsPath, views) {
  const metrics = [...views]
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
    .map((view) => ({
      date: view.timestamp.slice(0, 10),
      count: view.count,
      uniques: view.uniques,
    }));

  await fs.writeFile(metricsPath, `${JSON.stringify(metrics, null, 2)}\n`, 'utf8');
}

async function updateReadmeBadge(readmePath, totalViews, refreshDate) {
  const readme = await fs.readFile(readmePath, 'utf8');
  const badgePattern = new RegExp(`${BADGE_START}[\\s\\S]*?${BADGE_END}`);

  if (!badgePattern.test(readme)) {
    throw new Error('README badge markers were not found.');
  }

  const updatedReadme = readme.replace(badgePattern, buildBadgeBlock(totalViews, refreshDate));
  await fs.writeFile(readmePath, updatedReadme, 'utf8');
}

async function main() {
  const repo = getRequiredEnv('REPO');
  const token = getRequiredEnv('TRAFFIC_TOKEN');
  const repoRoot = path.resolve(__dirname, '..', '..');
  const readmePath = path.join(repoRoot, 'README.md');
  const metricsPath = path.join(repoRoot, 'metrics.json');

  const traffic = await fetchTrafficViews(repo, token);
  const views = Array.isArray(traffic.views) ? traffic.views : [];
  const totalViews = Number.isFinite(traffic.count)
    ? traffic.count
    : views.reduce((sum, view) => sum + (view.count || 0), 0);
  const refreshDate = new Date().toISOString().slice(0, 10);

  await Promise.all([
    updateMetricsFile(metricsPath, views),
    updateReadmeBadge(readmePath, totalViews, refreshDate),
  ]);

  console.log(`Updated metrics.json and README.md for ${repo}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});