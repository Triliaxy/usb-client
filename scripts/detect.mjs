import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { compare, version } from '../client/release.cjs';

const upstream = 'pingdotgg/t3code';
const repo = 'Triliaxy/usb-client';

async function api(project, path, optional = false) {
  const response = await fetch('https://api.github.com/repos/' + project + '/' + path, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'usb-client-build',
      ...(process.env.GH_TOKEN && project === repo ? { Authorization: 'Bearer ' + process.env.GH_TOKEN } : {}) },
    signal: AbortSignal.timeout(30000), redirect: 'error',
  });
  if (optional && response.status === 404) return null;
  if (!response.ok) throw new Error(project + ' ' + path + ' HTTP ' + response.status);
  return response.json();
}

export function eligible(item) {
  return item.draft === false && item.prerelease === false && !!item.published_at &&
    /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(item.tag_name);
}
export function select(releases, current, rebuild) {
  const published = current ? version(current.tag_name) : null;
  const min = published ?? [0,1,18,0];
  const choices = releases.filter(eligible).map(r => ({
    release: r, parts: version('usb-' + r.tag_name + '-r1')
  })).filter(c => compare(c.parts, min) > 0).sort((a,b) => compare(a.parts,b.parts));
  if (choices.length) return {release: choices[0].release, rev: 1};
  if (rebuild && published) {
    const release = releases.find(r => eligible(r) && r.tag_name === 'v' + published.slice(0,3).join('.'));
    if (!release) throw new Error('Current upstream release not found');
    return {release,rev: published[3] + 1};
  }
}
async function run() {
  const current = await api(repo, 'releases/latest', true);
  const recent = [];
  for (let page=1; page<=10; page++) {
    const entries = await api(upstream,'releases?per_page=100&page='+page);
    recent.push(...entries);
    const floor = current ? current.tag_name.split('-')[1] : 'v0.1.18';
    if (entries.length < 100 || entries.some(r => r.tag_name === floor)) break;
    if (page === 10) throw new Error('Release history too long for automatic catch-up');
  }
  const task = select(recent, current, process.env.REBUILD === 'true');
  if (!task) return console.log('Already up to date');
  const {release,rev} = task;
  const tag = release.tag_name;
  const ver = tag.slice(1);
  const asset = release.assets.find(a => a.name === 'T3-Code-' + ver + '-x64.exe');
  if (!asset || asset.state !== 'uploaded' || !/^sha256:[a-f0-9]{64}$/.test(asset.digest))
    throw new Error('Missing Windows release or digest');
  const commit = await api(upstream,'commits/' + tag);
  if (!/^[a-f0-9]{40}$/.test(commit.sha)) throw new Error('Invalid commit');
  const result = {tag:'usb-' + tag + '-r' + rev,sha:commit.sha,setup:asset.digest.slice(7),version:ver};
  console.log(result);
  if (process.env.GITHUB_OUTPUT) for (const [k,v] of Object.entries(result))
    fs.appendFileSync(process.env.GITHUB_OUTPUT, k + '=' + v + '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
