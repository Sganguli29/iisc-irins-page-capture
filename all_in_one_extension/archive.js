'use strict';
(() => {
const I=IRINS, require=I.require;
const MAX=150*1024*1024;
const CRC=Uint32Array.from({length:256},(_,n)=>{for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=CRC[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
async function unzip(file){
  require(file.size<=MAX,'ZIP larger than 150 MB');
  const b=new Uint8Array(await file.arrayBuffer()),d=new DataView(b.buffer),dec=new TextDecoder('utf-8',{fatal:true});
  const u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true);
  let end=-1;
  for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===b.length){end=i;break;}
  require(end>=0&&u16(end+4)===0&&u16(end+6)===0&&u16(end+8)===u16(end+10),'Invalid or multi-disk ZIP');
  let pos=u32(end+16),total=0,n=u16(end+10);require(n<=3000&&pos+u32(end+12)===end,'Invalid ZIP central directory');
  const out=new Map;
  for(let j=0;j<n;j++){
    require(pos+46<=end&&u32(pos)===0x02014b50,'Invalid ZIP entry');
    const flag=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),packed=u32(pos+20),size=u32(pos+24),nl=u16(pos+28),el=u16(pos+30),cl=u16(pos+32),offset=u32(pos+42);
    require(!(flag&1)&&[0,8].includes(method)&&pos+46+nl+el+cl<=end,'Unsupported ZIP entry');
    const name=dec.decode(b.subarray(pos+46,pos+46+nl)); pos+=46+nl+el+cl;
    require(/^[a-zA-Z0-9_/-]+(?:\.[a-zA-Z0-9]+)?\/?$/.test(name)&&!name.startsWith('/')&&!name.includes('//')&&!out.has(name),'Unsafe or duplicate ZIP path');
    require(offset+30<=end&&u32(offset)===0x04034b50,'Bad local ZIP header');
    const start=offset+30+u16(offset+26)+u16(offset+28);
    require(start+packed<=u32(end+16),'ZIP data out of bounds');
    require(dec.decode(b.subarray(offset+30,offset+30+u16(offset+26)))===name,'ZIP filename mismatch');
    total+=size;require(total<=MAX,'Uncompressed ZIP exceeds 150 MB');
    let data=b.subarray(start,start+packed);
    if(method===8){
      const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[];let len=0;
      try{while(true){const {done,value}=await reader.read();if(done)break;len+=value.length;require(len<=size,'ZIP expands beyond declared size');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
      data=new Uint8Array(len);let at=0;for(const chunk of chunks){data.set(chunk,at);at+=chunk.length;}
    }
    require(data.length===size&&crc32(data)===crc,'ZIP CRC or size mismatch: '+name);
    out.set(name,dec.decode(data));
  }
  require(pos===end,'ZIP central directory size mismatch');return out;
}
const count=s=>{const m=String(s??'').trim().match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\s+Profiles?)?$/i);return m?Number(m[1].replaceAll(',','')):null;};
const doc=s=>{require(typeof s==='string','Missing saved HTML');return new DOMParser().parseFromString(s,'text/html');};
function tiles(home){
  const found=new Map;
  for(const f of home.querySelectorAll('form.dept-card-form')){
    const id=Number(f.querySelector('input[name=department_id]')?.value),name=I.squash(f.querySelector('input[name=department_name]')?.value);
    let n=f,num=null;
    while(n&&n!==home.body){
      if(n.querySelectorAll('form.dept-card-form').length>1)break;
      const c=n.querySelector('.dept-num[data-count]');if(c){num=count(c.getAttribute('data-count'));break;}n=n.parentElement;
    }
    require(Number.isSafeInteger(id)&&id>0&&name&&num!==null,'Unreadable department tile');
    const old=found.get(id);require(!old||old.name===name&&old.num===num,'Conflicting tile');found.set(id,{name,num});
  }
  return found;
}
async function importZIP(file){
  const map=await unzip(file), manifests=[...map.keys()].filter(k=>k.endsWith('/manifest.json'));
  require(manifests.length===1,'Expected one capture manifest');
  const path=manifests[0],prefix=path.slice(0,-'manifest.json'.length),m=JSON.parse(map.get(path));
  require(prefix===`${m.institute}/${m.captured_at.slice(0,10)}/`||prefix===`${m.institute}/${m.captured_at.slice(0,10)}-INCOMPLETE/`,'Capture folder mismatch');
  const get=k=>map.get(prefix+k);
  const inventory=tiles(doc(get('home.html'))),rows=[],expertise={};
  require(Array.isArray(m.departments)&&inventory.size===m.departments.length,'Home and manifest inventories differ');
  const expectedFiles=new Set(['home.html','manifest.json','people.jsonl']);
  for(const d of m.departments){
    const t=inventory.get(d.department_id);
    require(t&&I.normalize(t.name)===I.normalize(d.department_name)&&t.num===d.count_on_home_page&&d.complete===true,'Incomplete department or home mismatch');
    expectedFiles.add(d.file);
    const page=doc(get(d.file));
    require([...page.querySelectorAll('h1')].some(x=>I.normalize(x.textContent)===I.normalize(d.department_name)),'Wrong department heading');
    const cards=[...page.querySelectorAll('div.fac-card')];
    require(count(page.querySelector('#facultyTotalCount')?.textContent)===t.num&&cards.length===t.num,'Department count mismatch');
    for(const c of cards){
      const links=c.querySelectorAll('a.fac-name[href]');require(links.length===1,'Ambiguous name link');
      const a=links[0],id=Number(a.getAttribute('href').match(/\/profile\/(\d+)(?:[/?#]|$)/)?.[1]),name=I.squash(a.getAttribute('title')||a.textContent);
      const orcid=c.querySelector('a.orcid-badge')?.getAttribute('href')?.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/)?.[0]||null;
      rows.push({institute:m.institute,department_id:d.department_id,department:d.department_name,irins_id:id,name,designation:I.squash(c.querySelector('.fac-desg')?.textContent)||null,profile_url:`https://vidwan.inflibnet.ac.in/profile/${id}`,orcid,vidwan_verified:!!c.querySelector('.vidwan-badge'),source_file:d.file});
      const tags=[...c.querySelectorAll('.expertise-tag-badge')].map(x=>I.squash((x.getAttribute('title')||x.textContent).replace(/^\s*Area of Expertise\s*:\s*/i,''))).filter(Boolean);
      expertise[id]=I.unique([...(expertise[id]||[]),...tags]);
    }
  }
  for(const name of map.keys())if(!name.endsWith('/'))require(name.startsWith(prefix)&&expectedFiles.has(name.slice(prefix.length)),'Unexpected capture file');
  const embedded=get('people.jsonl').split(/\r?\n/).filter(x=>x.trim()).map(JSON.parse);
  const idx=new Map(embedded.map(r=>[r.department_id+':'+r.irins_id,r]));
  require(embedded.length===rows.length&&idx.size===rows.length,'Faculty export count mismatch');
  for(const r of rows){const old=idx.get(r.department_id+':'+r.irins_id);require(old&&Object.keys(r).every(k=>r[k]===old[k]),'Faculty export differs from saved cards');}
  return I.validate({manifest:m,rows,expertise});
}
globalThis.IRINSArchive={unzip,importZIP};
})();
