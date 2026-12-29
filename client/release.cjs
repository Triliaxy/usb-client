'use strict';
const repo = 'Triliaxy/usb-client';
const file = 'USB-Client-win-x64.zip';
function version(tag) {
  const m = /^usb-v(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})-r([1-9]\d{0,7})$/.exec(tag);
  if (!m) throw Error('Invalid version');
  return m.slice(1).map(Number);
}
function compare(a,b) {
  for (let i=0; i<4; i++) if (a[i] !== b[i]) return a[i]-b[i];
  return 0;
}
function offer(release,current) {
  if (!release || release.draft !== false || release.prerelease !== false || release.immutable !== true) return;
  const tag = release.tag_name;
  if (compare(version(tag),version(current)) <= 0) return;
  const assets = release.assets.filter(x => x.name === file);
  const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + file;
  if (assets.length !== 1) return;
  const asset = assets[0];
  if (asset.browser_download_url !== url || asset.state !== 'uploaded' ||
      !/^sha256:[0-9a-f]{64}$/.test(asset.digest) ||
      !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > 1073741824) return;
  return {tag,url,size:asset.size,hash:asset.digest.slice(7)};
}
module.exports = {repo,file,version,compare,offer};
