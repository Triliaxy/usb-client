import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eligible,select} from '../scripts/detect.mjs';
import {repo,file,offer} from '../client/release.cjs';
import {download} from '../client/update.cjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';

const stable=tag_name=>({tag_name,published_at:'2026-01-01',draft:false,prerelease:false});
const tag='usb-v0.1.19-r1',prev='usb-v0.1.18-r3';
const hash=createHash('sha256').update('abc').digest('hex');
const asset={name:file,digest:'sha256:'+hash,state:'uploaded',size:3,
  browser_download_url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+file};
const release={...stable(tag),immutable:true,assets:[asset]};
test('Only published stables in numeric order, with catch-up and explicit rebuild',()=>{
  const base=stable('v0.1.18');
  for(const item of [{...base,draft:true},{...base,prerelease:true},stable('nightly-v0.1.20'),stable('v0.2.0-beta.1'),stable('v0.2.0/evil')])
    assert.equal(eligible(item),false);
  assert.equal(select([stable('v0.1.20'),base,stable('v0.1.19')],stable(prev)).release.tag_name,'v0.1.19');
  assert.equal(select([base],stable(prev)),undefined);
  assert.equal(select([base],stable(prev),true).rev,4);
  assert.equal(select([base],undefined).rev,1);
});
test('Reject mutable, foreign, malformed, duplicate or older releases',()=>{
  assert.equal(offer(release,prev).hash,hash);
  for(const item of [{immutable:false},{draft:true},{prerelease:true},{assets:[asset,asset]},{assets:[]},
    ...[{digest:'sha256:00'},{browser_download_url:'https://example.com'},{size:-10},{state:'pending'}].map(change=>({assets:[{...asset,...change}]}))])
    assert.equal(offer({...release,...item},prev),undefined);
  assert.equal(offer(release,tag),undefined);
  assert.equal(offer(release,'usb-v0.1.20-r1'),undefined);
  assert.throws(()=>offer({...release,tag_name:'../App'},prev));
});
test('Reject a corrupted or truncated download before installation',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'usb-release-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const item=offer(release,prev);
  for (const data of ['abd','abcd','ab']) await assert.rejects(download(new Response(data),path.join(dir,data),item));
  const dest=path.join(dir,'abc');
  await download(new Response('abc'),dest,item);
  assert.equal(fs.readFileSync(dest,'utf8'),'abc');
});
