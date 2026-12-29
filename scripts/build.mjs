// Only ship the desktop client, the web assets and their packaged dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { finished } from 'node:stream/promises';
import { parseEnv } from 'node:util';
import { version, file } from '../client/release.cjs';

const root = path.resolve(import.meta.dirname,'..');
const {USB_TAG:tag,USB_SHA:sha} = process.env;
const ver = version(tag).slice(0,3).join('.');
const repo = path.resolve(process.argv[2] ?? 'upstream');
const base = path.resolve(process.argv[3] ?? 'work/official');
const desktop = path.join(repo,'apps/desktop');
const read = f => fs.readFileSync(f,'utf8');
const readJson = f => JSON.parse(read(f));
const hash = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const seven = process.env.SEVEN_ZIP ?? '7z.exe';
const asar = createRequire(import.meta.url)(path.join(repo,'node_modules/.pnpm/@electron+asar@3.4.1/node_modules/@electron/asar'));
const original = path.join(base,'resources/app.asar');
const server = path.join(base,'resources/server.asar');
const meta = JSON.parse(asar.extractFile(original,'package.json').toString());
if (!/^[0-9a-f]{40}$/.test(sha) || meta.version !== ver ||
    !/^[0-9a-f]{12,40}$/.test(meta.t3codeCommitHash) || !sha.startsWith(meta.t3codeCommitHash))
  throw Error('Package does not match the stable tag');
if (meta.main !== 'apps/desktop/dist-electron/boot.cjs') throw Error('Unexpected entry point');
const config = parseEnv(read(path.join(repo,'.env.example')));
const env = {...process.env,T3CODE_BUILD_USB:'true',T3CODE_DESKTOP_DEV:'0'};
const settings=['T3CODE_CLERK_PUBLISHABLE_KEY','T3CODE_CLERK_JWT_TEMPLATE','T3CODE_RELAY_URL'];
for (const k of settings) {
  if (!config[k]) throw Error('Missing public configuration ' + k);
  env[k]=config[k];
}
if (!process.argv.includes('--reuse-bundle')) {
  execFileSync('cmd.exe',['/d','/c','..\\..\\node_modules\\.bin\\vp.cmd pack'],{cwd:desktop,env,stdio:'inherit'});
}
const work=path.join(root,'work');
fs.mkdirSync(work,{recursive:true});
const stage=fs.mkdtempSync(path.join(work,'stage-'));
const usb=path.join(stage,'USB-Client');
const app=path.join(usb,'App');
const resources=path.join(app,'resources');
const contents=path.join(stage,'payload');
const client=path.join(stage,'frontend');
fs.mkdirSync(path.join(usb,'Data'),{recursive:true});
fs.copyFileSync(path.join(root,'client/launch.bat'),path.join(usb,'launch.bat'));
fs.copyFileSync(path.join(root,'LICENSE'),path.join(usb,'LICENSE.txt'));
fs.copyFileSync(path.join(root,'README.md'),path.join(usb,'LISEZ-MOI.txt'));
const electron=path.join(desktop,'node_modules/electron');
if (readJson(path.join(electron,'package.json')).version !== readJson(path.join(desktop,'package.json')).dependencies.electron)
  throw Error('Unexpected Electron runtime');
fs.cpSync(path.join(electron,'dist'),app,{recursive:true,filter:f=>path.basename(f)!=='resources'});
fs.renameSync(path.join(app,'electron.exe'),path.join(app,'USB Client.exe'));
fs.mkdirSync(resources);
const pkg=path.join(resources,'app.asar');
const readMember=(archive,item)=>asar.extractFile(archive,path.normalize(item));
function extract(archive,dest,prefix,transform) {
  let count=0;
  for (const raw of asar.listPackage(archive)) {
    const item=raw.slice(1).split(path.sep).join('/');
    if (!item.startsWith(prefix) || item.endsWith('.map')) continue;
    const info=asar.statFile(archive,path.normalize(item),false);
    if (info.files) continue;
    if (info.link || item.split('/').some(s=>!s || s==='.' || s==='..' || s.includes(':'))) throw Error('Unexpected archive entry');
    const output=path.resolve(dest,item);
    if (!output.startsWith(dest+path.sep)) throw Error('Invalid member');
    const bytes=transform(item,readMember(archive,item));
    if (bytes===null) continue;
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(output,bytes,{flag:'wx'});
    count++;
  }
  if (!count) throw Error('No files under ' + prefix);
}
extract(original,contents,'node_modules/',(_,b)=>b);
fs.writeFileSync(path.join(contents,'package.json'),JSON.stringify({
  name:'usb-client',productName:'USB Client',main:meta.main,version:ver,license:'MIT',
  t3codeCommitHash:meta.t3codeCommitHash,description:'Unofficial personal USB build',
  homepage:'https://github.com/Triliaxy/usb-client',dependencies:meta.dependencies
}));
const payload=path.join(contents,'apps/desktop/dist-electron');
const dist=path.join(desktop,'dist-electron');
const label=s=>s.replaceAll('T3 Code Portable','USB Client').replaceAll('T3 Code','USB Client')
  .replaceAll('com.t3tools.t3code.portable','io.github.triliaxy.usbclient');
for (const rel of fs.readdirSync(dist,{recursive:true})) {
  if (!rel.endsWith('.cjs')) continue;
  const output=path.join(payload,rel);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  let code=label(read(path.join(dist,rel)));
  if (rel==='boot.cjs') code="require('./update.cjs').watch("+JSON.stringify(tag)+");\n"+code;
  fs.writeFileSync(output,code);
}
for (const f of ['update.cjs','release.cjs']) fs.copyFileSync(path.join(root,'client',f),path.join(payload,f));
fs.copyFileSync(path.join(root,'client/apply.ps1'),path.join(resources,'apply.ps1'));
if (!read(path.join(payload,'boot.cjs')).includes('Launcher required') ||
    !read(path.join(payload,'main.cjs')).includes('portable-tokens.v1') ||
    !settings.every(k=>read(path.join(payload,'preload.cjs')).includes(config[k])))
  throw Error('Missing portable mode or connection configuration');
const wordmark=read(path.join(repo,'apps/web/src/components/t3WordmarkPath.ts')).match(/T3_WORDMARK_PATH\s*=\s*"([^"]+)"/)?.[1];
if (!wordmark) throw Error('Check upstream assets');
const emptyIcon=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==','base64');
const web='apps/server/dist/client/';
let stripped=0;
extract(server,client,web,(item,b)=>{
  const name=path.basename(item);
  if (name==='favicon.ico' || name==='manifest.webmanifest') return null;
  if (/^(apple-touch-icon|favicon-|icon-\d|t3-black-web-).*\.png$/i.test(name)) return emptyIcon;
  if (!/\.(js|html|mjs)$/.test(name)) return b;
  let text=b.toString();
  if (text.includes(wordmark)) {stripped++;text=text.replaceAll(wordmark,'M0 0');}
  return label(text).replaceAll('aria-label":"T3"','aria-label":"USB"')
    .replace(/<link[^>]+(?:favicon\.ico|manifest\.webmanifest)[^>]*>/g,'');
});
if (!stripped) throw Error('Upstream web branding changed, inspect before publishing');
const packageDir=async (dir,to,options={})=>{
  const writer=await asar.createPackageWithOptions(dir,to,options);
  await finished(writer);
};
await packageDir(contents,pkg,{unpack:'*.{node,dll,exe,so,so.*,dylib}'});
await packageDir(client,path.join(resources,'server.asar'));
for (const f of ['boot','main','preload','update']) {
  if (!readMember(pkg,'apps/desktop/dist-electron/'+f+'.cjs').equals(fs.readFileSync(path.join(payload,f+'.cjs'))))
    throw Error('ASAR mismatch');
}
for (const rel of fs.readdirSync(original+'.unpacked',{recursive:true})) {
  const f=path.join(original+'.unpacked',rel);
  if (rel.startsWith('node_modules') && fs.statSync(f).isFile() && hash(f)!==hash(path.join(pkg+'.unpacked',rel)))
    throw Error('Missing native dependency '+rel);
}
fs.writeFileSync(path.join(resources,'portable-v1'),hash(pkg)+'\n');
fs.writeFileSync(path.join(resources,'version.json'),JSON.stringify({tag,upstream:sha}));
const out=path.join(root,'out');
fs.mkdirSync(out,{recursive:true});
const zip=path.join(out,file);
if (fs.existsSync(zip)) throw Error('Use an empty output directory');
execFileSync(seven,['a','-tzip','-mx=3','-mmt=3',zip,'USB-Client'],{cwd:stage,stdio:'inherit'});
execFileSync(seven,['t',zip],{stdio:'inherit'});
fs.writeFileSync(zip+'.sha256',hash(zip)+'  '+file+'\n');
console.log('Stage',usb,'SHA-256',hash(zip));
