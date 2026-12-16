'use strict';
importScripts('core.js');
const I=IRINS;
// Keep local data unavailable to content scripts; captures must go through validation.
const storageReady=chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
storageReady.catch(()=>{});
const openDashboard=()=>chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html')});
chrome.action.onClicked.addListener(()=>openDashboard());
let queue=Promise.resolve();
async function save(snapshot){
  await storageReady;
  const s=I.validate(snapshot),key='history:'+s.manifest.institute;
  const data=await chrome.storage.local.get(key);
  const history=data[key]||[];
  // Same institute/timestamp with differing content is an ambiguous capture, not a new baseline.
  const old=history.find(x=>x.manifest.captured_at===s.manifest.captured_at);
  if(old){
    if(JSON.stringify(old.rows)!==JSON.stringify(s.rows)||JSON.stringify(old.expertise)!==JSON.stringify(s.expertise))throw Error('Different capture at same timestamp; preserve original ZIP and inspect manually.');
  }else{
    history.push(s);
    history.sort((a,b)=>Date.parse(b.manifest.captured_at)-Date.parse(a.manifest.captured_at));
    if(history.length>5)throw Error('Five captures already stored for this institute. Export or clear history before importing more.');
  }
  await chrome.storage.local.set({[key]:history,latestInstitute:s.manifest.institute});
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(!msg||!['capture','import','open'].includes(msg.type))return;
  const dashboard=sender.url===chrome.runtime.getURL('dashboard.html');
  const host=(()=>{try{return new URL(sender.url).hostname;}catch{return '';}})();
  if(msg.type==='import'&&!dashboard || msg.type==='capture'&&host!==msg.snapshot?.manifest?.institute+'.irins.org' || msg.type==='open'&&!host.endsWith('.irins.org')){respond({ok:false,error:'Invalid message origin'});return;}
  const task=async()=>{if(msg.type!=='open')await save(msg.snapshot);if(msg.type!=='import')await openDashboard();};
  queue=queue.catch(()=>{}).then(task);
  queue.then(()=>respond({ok:true}),e=>respond({ok:false,error:e.message}));
  return true;
});
