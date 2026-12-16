'use strict';
(() => {
const require = (test,message) => {if (!test) throw Error(message);};
const squash = s => String(s??'').replace(/\s+/g,' ').trim();
const unique = a => [...new Set(a)].sort();
const int = n => Number.isSafeInteger(n) && n>0;
const normalize = s => squash(s).toLowerCase().replace(/\s*[-–—]\s*irins$/,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/^department of /,'');
const orcid = raw => {
  const s=squash(raw).replace(/^https?:\/\/(?:www\.)?orcid\.org\//i,'').replace(/\/$/,'').toUpperCase();
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(s)) return null;
  const d=s.replaceAll('-',''); let sum=0;
  for (const v of d.slice(0,15)) sum=(sum+Number(v))*2;
  const check=(12-sum%11)%11;
  return d[15]===(check===10?'X':String(check))?s:null;
};
function tokens(s) {
  const arr=(String(s??'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').match(/\p{L}+/gu)||[]);
  while (['dr','prof','professor','mr','mrs','ms','shri'].includes(arr[0])) arr.shift();
  return arr;
}
function matchName(name,aliases) {
  const rules=['unverified','review','initials_expanded','reordered','exact']; let best=0;
  const x=tokens(name), full=a=>a.filter(t=>t.length>=2).length>=2&&a.some(t=>t.length>=3);
  for(const alias of aliases) {
    const y=tokens(alias); if(x.length<2||y.length<2)continue;
    if(JSON.stringify([...x].sort())===JSON.stringify([...y].sort())&&full(x)) {
      best=Math.max(best,JSON.stringify(x)===JSON.stringify(y)?4:3);continue;
    }
    const l=[...x],r=[...y],anchors=[];
    for(let i=l.length-1;i>=0;i--){let j=r.indexOf(l[i]);if(j>=0){if(l[i].length>=2)anchors.push(l[i]); l.splice(i,1);r.splice(j,1);}}
    if(!anchors.some(t=>t.length>=3))continue;
    const n=new Set(anchors).size;
    const fits=(a,b)=>a.length===1&&b.length>1&&b.startsWith(a)||b.length===1&&a.length>1&&a.startsWith(b);
    function ways(i,rest){if(i===l.length)return 1;let total=0;for(let j=0;j<rest.length;j++){if(fits(l[i],rest[j]))total+=ways(i+1,rest.filter((_,k)=>j!==k));if(total>=2)return 2;}return total;}
    if(l.length===r.length&&l.length<=8&&ways(0,r)===1){best=Math.max(best,l.length&&n>=2?2:1);continue;}
    if(n>=2&&(!l.length||!r.length))best=Math.max(best,1);
  }
  return rules[best];
}
function validCache(rec,now=Date.now()){
  if(!rec||!['ok','not_found','record_locked','record_conflict'].includes(rec.state))return false;
  if(!['names','scopus','wos'].every(k=>Array.isArray(rec[k])&&rec[k].every(v=>typeof v==='string')))return false;
  if(!rec.scopus.every(x=>/^\d{6,}$/.test(x))||!rec.wos.every(x=>/^[A-Z]{1,3}-\d{4}-\d{4}$/.test(x)))return false;
  const age=now-Date.parse(rec.fetched_at);
  return Number.isFinite(age)&&age>=0&&age<(rec.state==='ok'?30:7)*86400000;
}
function cleanCache(data){
  require(data && typeof data==='object'&&!Array.isArray(data),'Expected an orcid_ids_v2.json cache object');
  const out={};
  for(const [key,rec] of Object.entries(data)){
    if(orcid(key)===key&&validCache(rec))out[key]={state:rec.state,names:unique(rec.names),scopus:unique(rec.scopus),wos:unique(rec.wos),fetched_at:rec.fetched_at};
  }
  return out;
}
function validate(s){
  const m=s?.manifest; require(m&&typeof m.institute==='string'&&/^[a-z0-9-]+$/.test(m.institute),'Invalid institute');
  require(m.irins_url===`https://${m.institute}.irins.org/`,'Institute URL mismatch');
  require(typeof m.captured_at==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(m.captured_at)&&Number.isFinite(Date.parse(m.captured_at)),'Missing capture timestamp');
  require(Array.isArray(m.departments)&&m.departments.length&&m.departments.length<=2000,'Invalid departments');
  const ds=new Map;
  for(const d of m.departments){
    require(int(d.department_id)&&typeof d.department_name==='string'&&d.department_name.trim()&&d.complete===true&&!ds.has(d.department_id),'Incomplete or duplicate department');
    require(Number.isSafeInteger(d.cards_saved)&&d.cards_saved>=0&&d.cards_saved===d.count_on_home_page&&d.cards_saved===d.count_on_department_page,'Department count mismatch');
    require(typeof d.file==='string'&&new RegExp('^departments/'+d.department_id+'-[a-z0-9-]+\\.html$').test(d.file),'Invalid department file');
    ds.set(d.department_id,{name:d.department_name,file:d.file,count:d.cards_saved,seen:new Set});
  }
  require(Array.isArray(s.rows)&&s.rows.length>0&&s.rows.length<=100000,'Invalid faculty rows');
  const ids=new Set;
  for(const r of s.rows){
    const d=ds.get(r.department_id);
    require(r.institute===m.institute&&d&&r.department===d.name&&r.source_file===d.file&&int(r.irins_id)&&typeof r.name==='string'&&r.name.trim()&&typeof r.vidwan_verified==='boolean'&&!d.seen.has(r.irins_id),'Invalid or duplicate faculty membership');
    require(r.designation===null||typeof r.designation==='string','Invalid designation');
    require(r.orcid===null||typeof r.orcid==='string','Invalid ORCID field');
    require(r.profile_url===`https://vidwan.inflibnet.ac.in/profile/${r.irins_id}`,'Profile URL mismatch');
    d.seen.add(r.irins_id);ids.add(r.irins_id);
  }
  for(const d of ds.values())require(d.count===d.seen.size,'Department row count mismatch');
  require(s.expertise&&typeof s.expertise==='object'&&!Array.isArray(s.expertise),'Missing expertise');
  for(const [id,tags] of Object.entries(s.expertise))require(ids.has(Number(id))&&Array.isArray(tags)&&tags.every(t=>typeof t==='string'),'Invalid expertise');
  return {manifest:m,rows:s.rows,expertise:Object.fromEntries(Object.entries(s.expertise).map(([id,tags])=>[id,unique(tags)]))};
}
function group(s){
  const out=new Map;
  for(const r of s.rows){
    if(!out.has(r.irins_id))out.set(r.irins_id,{irins_id:r.irins_id,names:[],designations:[],departments:[],orcids:[],bad_orcid:false,vidwan:[],expertise:unique(s.expertise[r.irins_id]||[])});
    const p=out.get(r.irins_id);p.names.push(r.name);if(r.designation)p.designations.push(r.designation);
    p.departments.push(r.department_id+': '+r.department); p.vidwan.push(String(r.vidwan_verified));
    if(r.orcid){ const o=orcid(r.orcid);if(o)p.orcids.push(o);else p.bad_orcid=true; }
  }
  for(const p of out.values())for(const k of ['names','designations','departments','orcids','vidwan'])p[k]=unique(p[k]);
  return out;
}
function enrich(s,cache={}){
  const people=group(s), counts={};
  for(const p of people.values())for(const o of p.orcids)counts[o]=(counts[o]||0)+1;
  const profiles=[],todo=[];
  for(const p of people.values()){
    const o=p.orcids[0],rec=cache[o];let status,rule=null,scopus=[],wos=[];
    if(p.bad_orcid)status='invalid_orcid';
    else if(p.orcids.length>1)status='conflicting_orcid';
    else if(!o)status='no_orcid';
    else if(counts[o]>1)status='shared_orcid';
    else if(!validCache(rec)){status='not_cached_or_expired';todo.push(o);}
    else if(rec.state!=='ok')status={not_found:'orcid_not_found',record_locked:'orcid_record_locked',record_conflict:'orcid_record_conflict'}[rec.state];
    else {
      const rank=['unverified','review','initials_expanded','reordered','exact'];
      rule=rank[Math.min(...p.names.map(n=>rank.indexOf(matchName(n,rec.names))))];
      if(rule==='unverified'||rule==='review')status=rule==='review'?'name_review_required':'name_unverified';
      else {scopus=unique(rec.scopus);wos=unique(rec.wos);status=Math.max(scopus.length,wos.length)>1?'multiple_ids_review':scopus.length||wos.length?'name_matched':'no_external_ids';}
    }
    profiles.push({...p,orcid_status:status,name_match_rule:rule,scopus_ids:scopus,wos_ids:wos,scopus_id:scopus.length===1?scopus[0]:null,wos_id:wos.length===1?wos[0]:null});
  }
  return {profiles,todo:unique(todo)};
}
function compare(previous,current){
  if(!previous)return null;
  const a=group(previous),b=group(current),added=[],notSeen=[],changed=[];let unchanged=0;
  for(const [id,p] of b){
    if(!a.has(id)){added.push(p);continue;}
    const old=a.get(id),fields={};
    for(const k of Object.keys(p))if(JSON.stringify(old[k])!==JSON.stringify(p[k]))fields[k]={before:old[k],after:p[k]};
    if(Object.keys(fields).length)changed.push({irins_id:id,names:p.names,fields});else unchanged++;
  }
  for(const [id,p] of a)if(!b.has(id))notSeen.push(p);
  return {baseline:previous.manifest.captured_at,added,notSeen,changed,unchanged};
}
function csv(rows){
  if(!rows.length)return '';
  const fields=Object.keys(rows[0]);
  const quote=v=>{let s=v==null?'':typeof v==='object'?JSON.stringify(v):String(v);if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  return '\ufeff'+[fields.map(quote).join(','),...rows.map(r=>fields.map(k=>quote(r[k])).join(','))].join('\r\n');
}
function parseORCID(data){
  require(data&&Object.hasOwn(data,'name')&&Object.hasOwn(data,'external-identifiers'),'Unexpected ORCID response');
  const n=data.name||{},val=k=>squash(n[k]?.value),given=val('given-names'),family=val('family-name'),credit=val('credit-name');
  const names=unique([given&&family?given+' '+family:'',credit].filter(Boolean)),scopus=[],wos=[];
  for(const x of data['external-identifiers']?.['external-identifier']||[]){
    const k=squash(x['external-id-type']).toLowerCase(),v=squash(x['external-id-value']);
    if(['scopus','scopus author id','scopus author identifier'].includes(k)&&/^\d{6,}$/.test(v))scopus.push(v);
    if(['researcherid','researcher id','web of science','web of science researcherid','wos researcherid'].includes(k)&&/^[A-Z]{1,3}-\d{4}-\d{4}$/.test(v.toUpperCase()))wos.push(v.toUpperCase());
  }
  return {state:'ok',names,scopus:unique(scopus),wos:unique(wos),fetched_at:new Date().toISOString()};
}
globalThis.IRINS={require,squash,unique,normalize,orcid,matchName,validCache,cleanCache,validate,group,enrich,compare,csv,parseORCID};
})();
