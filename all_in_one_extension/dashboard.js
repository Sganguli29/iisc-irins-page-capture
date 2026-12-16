'use strict';
const I=IRINS, $=id=>document.getElementById(id);
let store={},snapshot=null,comparison=null,profiles=[],todo=[],page=0,busy=false,stopAsked=false,controller=null;
const label=s=>s.replaceAll('_',' ');
function say(message,bad=false){$('message').textContent=message;$('message').classList.toggle('error',bad);}
function el(tag,text,css){const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;}
function fillSelect(node,options,value){node.replaceChildren(...options.map(([v,l])=>{const o=el('option',l);o.value=v;return o;}));if(options.some(([v])=>v===value))node.value=value;}
function download(name,text,mime){const url=URL.createObjectURL(new Blob([text],{type:mime})),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function load(preferred){
  store=await chrome.storage.local.get(null);
  const institutes=Object.keys(store).filter(k=>k.startsWith('history:')&&store[k].length).map(k=>k.slice(8)).sort();
  fillSelect($('institute'),institutes.map(x=>[x,x.toUpperCase()]),preferred||$('institute').value||store.latestInstitute);
  selectInstitute();
}
function selectInstitute(){
  const list=store['history:'+$('institute').value]||[];
  fillSelect($('capture'),list.map((x,i)=>[String(i),x.manifest.captured_at]),'0');
  draw();
}
function draw(){
  const list=store['history:'+$('institute').value]||[],idx=Number($('capture').value||0);
  snapshot=list[idx]||null;
  $('results').hidden=!snapshot;$('empty').hidden=!!snapshot;
  if(!snapshot)return;
  const cache=store.orcidCache||{};
  ({profiles,todo}=I.enrich(snapshot,cache));
  comparison=I.compare(list.slice(idx+1).find(x=>Date.parse(x.manifest.captured_at)<Date.parse(snapshot.manifest.captured_at)),snapshot);
  const metrics=[['Departments',snapshot.manifest.departments.length],['Unique profiles',profiles.length],['Memberships',snapshot.rows.length],['Scopus IDs',profiles.filter(p=>p.scopus_id).length],['Web of Science IDs',profiles.filter(p=>p.wos_id).length],['Expertise recorded',profiles.filter(p=>p.expertise.length).length]];
  $('metrics').replaceChildren(...metrics.map(([k,v])=>{const d=el('div',undefined,'metric');d.append(el('span',k),el('strong',v));return d;}));
  $('baseline').textContent=comparison?'Compared with '+comparison.baseline:'No earlier capture stored for this institute.';
  $('changes').replaceChildren(...(comparison?[['New',comparison.added.length],['Not seen',comparison.notSeen.length],['Changed',comparison.changed.length],['Unchanged',comparison.unchanged]]:[]).map(([k,v])=>{const n=el('div',undefined,'change');n.append(el('span',k),el('strong',v));return n;}));
  $('changesDownload').disabled=!comparison;
  $('cacheInfo').textContent=`${Object.keys(cache).filter(k=>I.validCache(cache[k])).length} fresh cached records stored · ${todo.length} eligible missing or expired for this capture.`;
  const statuses={};for(const p of profiles)statuses[p.orcid_status]=(statuses[p.orcid_status]||0)+1;
  $('statuses').replaceChildren(...Object.keys(statuses).sort().map(k=>{const n=el('div',undefined,'status-item');n.append(el('span',label(k)),el('strong',statuses[k]));return n;}));
  fillSelect($('filter'),[['','All enrichment statuses'],...Object.keys(statuses).sort().map(k=>[k,label(k)])],$('filter').value);
  $('query').disabled=busy||!todo.length;
  const warnings=[...(snapshot.manifest.problems||[])];
  if(snapshot.manifest.total_active_researchers!==null&&snapshot.manifest.total_active_researchers!==snapshot.rows.length)warnings.push(`Homepage researchers (${snapshot.manifest.total_active_researchers}) differ from captured memberships (${snapshot.rows.length}); scope may differ.`);
  if(snapshot.rows.length!==profiles.length)warnings.push('Some researchers appear in more than one department.');
  $('warnings').replaceChildren(...(warnings.length?warnings:['No validation warnings reported.']).map(x=>el('li',x)));
  page=0;drawPeople();
}
function drawPeople(){
  const needle=$('search').value.toLowerCase().trim(),status=$('filter').value;
  const filtered=profiles.filter(p=>(!status||p.orcid_status===status)&&(!needle||JSON.stringify(p).toLowerCase().includes(needle))).sort((a,b)=>a.names[0].localeCompare(b.names[0]));
  const max=Math.max(0,Math.ceil(filtered.length/40)-1);page=Math.min(page,max);
  $('rowCount').textContent=`${filtered.length} of ${profiles.length} profiles`;
  $('people').replaceChildren(...filtered.slice(page*40,page*40+40).map(p=>{
    const tr=el('tr'),name=el('td',p.names.join(' / '));name.append(el('small','IRINS '+p.irins_id),el('small',p.designations.join(' / ')));
    const ids=el('td',p.scopus_id?'Scopus: '+p.scopus_id:'Scopus: —');ids.append(el('small',p.wos_id?'WoS: '+p.wos_id:'WoS: —'));
    tr.append(name,el('td',p.departments.map(x=>x.replace(/^\d+: /,'')).join('; ')),el('td',p.expertise.join('; ')),ids,el('td',label(p.orcid_status)));return tr;
  }));
  $('page').textContent=`Page ${page+1} of ${max+1}`;$('prev').disabled=page===0;$('next').disabled=page===max;
}
function setBusy(value,canStop=false){busy=value;for(const id of ['institute','capture','import','importCache','clearHistory','clearCache','query'])$(id).disabled=value;$('stop').disabled=!(value&&canStop);if(!value&&snapshot)$('query').disabled=!todo.length;}
async function withCacheLock(fn){if(!navigator.locks)throw Error('Browser locking unavailable; update Brave/Chrome before cache edits.');return navigator.locks.request('irins-orcid-cache',{ifAvailable:true},lock=>{if(!lock)throw Error('Another dashboard is changing the ORCID cache. Close it or wait.');return fn();});}
$('institute').onchange=selectInstitute;$('capture').onchange=draw;$('search').oninput=()=>{page=0;drawPeople();};$('filter').onchange=()=>{page=0;drawPeople();};$('prev').onclick=()=>{page--;drawPeople();};$('next').onclick=()=>{page++;drawPeople();};
$('import').onclick=()=>$('zipFile').click();
$('zipFile').onchange=async()=>{const file=$('zipFile').files[0];if(!file)return;setBusy(true);say('Reading and validating saved ZIP…');try{
  const s=await IRINSArchive.importZIP(file);
  const result=await chrome.runtime.sendMessage({type:'import',snapshot:s});if(!result?.ok)throw Error(result?.error||'Import failed');
  await load(s.manifest.institute);say('Capture imported and validated. No web requests made.');
}catch(e){say(e.message,true);}finally{$('zipFile').value='';setBusy(false);}};
$('importCache').onclick=()=>{if(confirm('Import only if you have appropriate rights to reuse these cached ORCID records. No requests will be made. Continue?'))$('cacheFile').click();};
$('cacheFile').onchange=async()=>{const file=$('cacheFile').files[0];if(!file)return;setBusy(true);try{
  I.require(file.size<=20*1024*1024,'Cache file too large');
  const imported=I.cleanCache(JSON.parse(await file.text()));
  await withCacheLock(async()=>{const {orcidCache={}}=await chrome.storage.local.get('orcidCache');for(const [k,v] of Object.entries(imported))if(!I.validCache(orcidCache[k])||Date.parse(v.fetched_at)>Date.parse(orcidCache[k].fetched_at))orcidCache[k]=v;await chrome.storage.local.set({orcidCache});});
  await load($('institute').value);say(`${Object.keys(imported).length} fresh cache entries read. No ORCID requests made.`);
}catch(e){say(e.message,true);}finally{$('cacheFile').value='';setBusy(false);}};
const fileBase=()=>`irins-${snapshot.manifest.institute}-${snapshot.manifest.captured_at.slice(0,19).replaceAll(':','')}`;
function joined(){const by=new Map(profiles.map(p=>[p.irins_id,p]));return snapshot.rows.map(r=>{const p=by.get(r.irins_id);return {...r,expertise:p.expertise,scopus_id:p.scopus_id,wos_id:p.wos_id,scopus_ids:p.scopus_ids,wos_ids:p.wos_ids,orcid_status:p.orcid_status,name_match_rule:p.name_match_rule};});}
$('csv').onclick=()=>download(fileBase()+'-faculty.csv',I.csv(joined()),'text/csv;charset=utf-8');
$('jsonl').onclick=()=>download(fileBase()+'-faculty.jsonl',joined().map(r=>JSON.stringify(r)).join('\n')+'\n','application/x-ndjson');
$('changesDownload').onclick=()=>{if(comparison)download(fileBase()+'-changes.json',JSON.stringify(comparison,null,2),'application/json');};
$('exportCache').onclick=()=>download('orcid_ids_v2.json',JSON.stringify(store.orcidCache||{},null,2),'application/json');
$('clearHistory').onclick=async()=>{const institute=$('institute').value;if(!confirm('Clear all saved captures for '+institute+' from extension storage? Original ZIPs remain.'))return;try{await chrome.storage.local.remove('history:'+institute);await load();say('Local capture history cleared.');}catch(e){say(e.message,true);}};
$('clearCache').onclick=async()=>{if(!confirm('Clear the extension’s local ORCID cache? This does not delete your original Python cache file.'))return;try{await withCacheLock(()=>chrome.storage.local.remove('orcidCache'));await load();say('Local ORCID cache cleared.');}catch(e){say(e.message,true);}};
async function ask(oid){
  controller=new AbortController();const timer=setTimeout(()=>controller.abort(),40000);
  try{
    const r=await fetch('https://pub.orcid.org/v3.0/'+oid+'/person',{headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
    const unavailable=state=>({state,names:[],scopus:[],wos:[],fetched_at:new Date().toISOString()});
    if([404,410].includes(r.status))return unavailable('not_found');
    if(r.status===409){
      const detail=await r.text();
      if(r.headers.has('Retry-After')||/rate[ _-]*limit|too many requests|quota|access denied|access forbidden|unauthori[sz]ed|invalid[ _-]*token|captcha|automated access/i.test(detail))throw Error('ORCID 409 with access/rate indication. Stop and review access.');
      return unavailable(/\brecord\s+is\s+locked\b/i.test(detail)?'record_locked':'record_conflict');
    }
    if(!r.ok)throw Error(`ORCID HTTP ${r.status}; requests stopped. Review access and rate limits.`);
    return I.parseORCID(await r.json());
  }finally{clearTimeout(timer);controller=null;}
}
$('query').onclick=async()=>{
  if(!snapshot||busy||!todo.length)return;
  if(!confirm('ORCID public API use is restricted. Confirm you have appropriate authorisation for this retrieval and intended use. Requests are sequential, sent only for missing or expired eligible ORCIDs. Proceed?'))return;
  try{
    const granted=await chrome.permissions.request({origins:['https://pub.orcid.org/*']});
    if(!granted){say('ORCID access not granted.');return;}
    setBusy(true,true);stopAsked=false;const current=snapshot;let done=0;
    await withCacheLock(async()=>{
      const {orcidCache={}}=await chrome.storage.local.get('orcidCache');
      const targets=I.enrich(current,orcidCache).todo;
      $('progress').hidden=false;$('progress').max=Math.max(1,targets.length);$('progress').value=0;
      let conflicts=0;
      for(const oid of targets){
        if(stopAsked)break;
        say(`ORCID: ${done}/${targets.length} completed. Keep this dashboard open.`);
        const rec=await ask(oid);orcidCache[oid]=rec;
        await chrome.storage.local.set({orcidCache});done++;$('progress').value=done;
        conflicts=rec.state==='record_conflict'?conflicts+1:0;
        if(conflicts>=2)throw Error('Repeated ORCID conflicts; stopped for access review.');
        if(done<targets.length)await new Promise(resolve=>setTimeout(resolve,1000));
      }
    });
    await load(current.manifest.institute);say(stopAsked?`Stopped after ${done} records; saved responses retained.`:`Finished ${done} new requests; cache saved.`);
  }catch(e){await load($('institute').value).catch(()=>{});say(stopAsked?'Stopped; completed responses remain cached.':e.message,true);}
  finally{setBusy(false);$('progress').hidden=true;}
};
$('stop').onclick=()=>{stopAsked=true;controller?.abort();say('Stopping…');};
load().catch(e=>say(e.message,true));
