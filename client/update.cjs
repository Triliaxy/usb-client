'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {pipeline} = require('node:stream/promises');
const {repo, offer} = require('./release.cjs');

async function download(response, dest, item) {
  if (!response.ok || !response.body) throw Error('Download unavailable');
  const hash=crypto.createHash('sha256');
  let length=0;
  await pipeline(response.body,async function* (chunks) {
    for await(const part of chunks) {
      length+=part.length;
      if (length>item.size) throw Error('Unexpected size');
      hash.update(part);
      yield part;
    }
  },fs.createWriteStream(dest,{flags:'wx',flush:true}));
  if (length!==item.size || hash.digest('hex')!==item.hash) throw Error('Integrity check failed');
}
function scheduleInstall(app,folder,item) {
  const script=path.join(folder,'apply.ps1');
  fs.copyFileSync(path.join(process.resourcesPath,'apply.ps1'),script,fs.constants.COPYFILE_EXCL);
  // The Windows helper must run after Electron releases the App directory.
  const execPath=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  fs.accessSync(execPath,fs.constants.X_OK);
  app.relaunch({
    execPath,
    args:['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-ExecutionPolicy','RemoteSigned',
      '-File',script,'-Expected',item.hash,'-Tag',item.tag,'-ParentProcess',String(process.pid)],
  });
}
async function check(win, current) {
  const {app,dialog,net}=require('electron');
  let item;
  try {
    const response=await net.fetch('https://api.github.com/repos/'+repo+'/releases/latest',{
      credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{Accept:'application/vnd.github+json'}
    });
    if (!response.ok) return;
    item=offer(await response.json(),current);
  } catch { return; } // Offline starts must work.
  if (!item || win.isDestroyed()) return;
  const consent=await dialog.showMessageBox(win,{type:'info',title:'USB Client',
    message:'Mise à jour disponible · '+item.tag,
    detail:'Version actuelle '+current+'. Le téléchargement remplacera App après confirmation. Data restera en place.',
    buttons:['Télécharger','Plus tard'],defaultId:0,cancelId:1});
  if (consent.response!==0 || win.isDestroyed()) return;
  const root=path.dirname(path.dirname(process.execPath));
  let folder,started=false;
  try {
    folder=fs.mkdtempSync(path.join(root,'.usb-update-'));
    const zip=path.join(folder,'release.zip');
    const response=await net.fetch(item.url,{credentials:'omit',signal:AbortSignal.timeout(900000)});
    await download(response,zip,item);
    if (win.isDestroyed()) return;
    const answer=await dialog.showMessageBox(win,{type:'info',title:'USB Client',
      message:'Archive vérifiée. Fermer et installer la mise à jour ?',
      detail:'Termine tes travaux avant de continuer. Garde la clé branchée jusqu’au redémarrage.',
      buttons:['Fermer et installer','Annuler'],defaultId:1,cancelId:1});
    if (answer.response!==0 || win.isDestroyed()) return;
    scheduleInstall(app,folder,item);
    started=true;
    app.quit();
  } catch {
    if (!win.isDestroyed()) await dialog.showMessageBox(win,{type:'error',message:'Mise à jour impossible. La version installée est conservée.'});
  } finally {
    if (folder && !started) fs.rmSync(folder,{force:true,recursive:true});
  }
}
function watch(current) {
  const {app}=require('electron');
  let checked=false;
  app.on('browser-window-created',(_,win)=>{
    win.webContents.once('did-finish-load',()=>{
      if (checked || win.isDestroyed() || !win.webContents.getURL().startsWith('t3code://app/')) return;
      checked=true;
      setTimeout(()=>check(win,current).catch(()=>{}),4000).unref();
    });
  });
}
module.exports={watch,download,scheduleInstall};
