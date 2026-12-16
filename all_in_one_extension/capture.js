(function () {
  'use strict';

  const PAUSE_MS = 4000;      // wait between page loads (a person's pace)
  const TIMEOUT_MS = 45000;   // longest wait for one department to be complete
  const STABLE_MS = 1000;     // a page must stay unchanged this long
  const WIN = 'irins_capture';

  if (window.name === WIN || isCheck(window) || document.getElementById('irins-capture-panel')) return;
  const onHome = location.pathname === '/' && !document.querySelector('#facultyTotalCount');
  if (!onHome) return;

  // ---------- helpers ----------
  const squash = s => (s || '').replace(/\s+/g, ' ').trim();
  const number = s => {       // "1,050 Profiles" -> 1050; anything unclear -> null
    const m = squash(s).match(/^(\d[\d,]*)(?!\S)/);
    return m ? Number(m[1].replace(/,/g, '')) : null;
  };
  const nameKey = s => squash(s).toLowerCase().replace(/\s*-\s*irins$/, '').replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^department of /, '');
  const cardId = card => {
    const links = [...card.querySelectorAll('a.fac-name[href]'), ...card.querySelectorAll('a[href]')];
    for (const a of links) { const m = a.getAttribute('href').match(/\/profile\/(\d+)/); if (m) return m[1]; }
    return null;
  };
  function isCheck(w) { return /^(just a moment|attention required|verify you are human)/i.test(w.document.title) || !!w._cf_chl_opt || !!w.document.querySelector('form#challenge-form'); }
  function localIso(d) {
    const p = n => String(n).padStart(2, '0'), o = -d.getTimezoneOffset(), a = Math.abs(o);
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` +
      `${o < 0 ? '-' : '+'}${p(Math.floor(a / 60))}:${p(a % 60)}`;
  }
  // Use ordinary browser timers; keep the capture window visible.
  const sleep = ms => new Promise(done => setTimeout(done, ms));
  const slug = s => s.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'department';
  const cleanCopy = doc => {
    const copy = doc.documentElement.cloneNode(true);
    copy.querySelectorAll('#irins-capture-panel').forEach(n => n.remove());
    return copy;
  };
  const toHtml = (doc, copy) => (doc.doctype ? `<!DOCTYPE ${doc.doctype.name}>\n` : '') + copy.outerHTML;

  // ---------- data read from a saved page ----------
  function readPeople(root) {
    return [...root.querySelectorAll('div.fac-card')].map(card => {
      const a = card.querySelector('a.fac-name'), desg = card.querySelector('.fac-desg'), orcid = card.querySelector('a.orcid-badge');
      const id = cardId(card), m = orcid && (orcid.getAttribute('href') || '').match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/);
      return { irins_id: id ? Number(id) : null, name: a ? squash(a.getAttribute('title') || a.textContent) : '',
        designation: desg ? squash(desg.textContent) || null : null, orcid: m ? m[0] : null,
        vidwan_verified: !!card.querySelector('.vidwan-badge'), badOrcid: !!orcid && !m };
    });
  }
  function readHeadline(root) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      let n = walk.currentNode.parentElement;
      if (!n || /^(SCRIPT|STYLE)$/.test(n.tagName) || !/total\s+active\s+researchers/i.test(walk.currentNode.data)) continue;
      for (let i = 0; i < 4 && n && !n.querySelector('form.dept-card-form'); i++, n = n.parentElement) {
        let found = new Set([...n.querySelectorAll('[data-count]')].map(x => number(x.getAttribute('data-count'))).filter(x => x !== null));
        if (!found.size) found = new Set((n.textContent.match(/\d[\d,]*/g) || []).map(x => Number(x.replace(/,/g, ''))));
        if (found.size === 1) return [...found][0];
        if (found.size) break;
      }
    }
    return null;
  }

  // ---------- a small ZIP writer (files are stored, not compressed) ----------
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function zip(files, when) {
    const enc = new TextEncoder(), parts = [], index = [];
    const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1;
    const date = (when.getFullYear() - 1980) << 9 | (when.getMonth() + 1) << 5 | when.getDate();
    const pack = fields => {
      const v = new DataView(new ArrayBuffer(fields.reduce((a, f) => a + f[0], 0))); let at = 0;
      for (const [size, value] of fields) { size === 2 ? v.setUint16(at, value, true) : v.setUint32(at, value, true); at += size; }
      return new Uint8Array(v.buffer);
    };
    let offset = 0, indexSize = 0;
    for (const [path, text] of files) {
      const name = enc.encode(path), body = enc.encode(text);
      let c = 0xFFFFFFFF; for (const b of body) c = CRC[(c ^ b) & 255] ^ (c >>> 8); c = (c ^ 0xFFFFFFFF) >>> 0;
      const common = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, c], [4, body.length], [4, body.length], [2, name.length], [2, 0]];
      const head = pack([[4, 0x04034B50], ...common]);
      const entry = pack([[4, 0x02014B50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]);
      parts.push(head, name, body); index.push(entry, name);
      offset += head.length + name.length + body.length; indexSize += entry.length + name.length;
    }
    const n = files.length;
    return new Blob([...parts, ...index, pack([[4, 0x06054B50], [2, 0], [2, 0], [2, n], [2, n], [4, indexSize], [4, offset], [2, 0]])], { type: 'application/zip' });
  }

  // ---------- department list from the home page ----------
  function tileCount(form) {
    let n = form;
    while (n && n !== document.body) {
      if (n.querySelectorAll('form.dept-card-form').length > 1) return null;
      const c = n.querySelector('.dept-num[data-count]');
      if (c) return number(c.getAttribute('data-count'));
      n = n.parentElement;
    }
    return null;
  }
  function readTiles() {
    const tiles = new Map();
    for (const form of document.querySelectorAll('form.dept-card-form')) {
      const val = k => squash((form.querySelector(`input[name="${k}"]`) || {}).value);
      const t = { id: val('department_id'), name: val('department_name'), count: tileCount(form), form };
      if (!/^\d+$/.test(t.id) || !t.name || t.count === null)
        throw new Error(`A department tile is missing its id, name or count (id "${t.id}", name "${t.name}").`);
      const old = tiles.get(t.id);
      if (old && (old.name !== t.name || old.count !== t.count)) throw new Error(`Department id ${t.id} appears twice with different details.`);
      if (!old) tiles.set(t.id, t);
    }
    if (!tiles.size) throw new Error('No department tiles found.');
    return [...tiles.values()];
  }

  // ---------- panel (no innerHTML or style tags, so a strict page policy cannot break it) ----------
  const el = (tag, css, text) => { const n = document.createElement(tag); Object.assign(n.style, css); if (text) n.textContent = text; return n; };
  const panel = el('div', { position: 'fixed', right: '16px', bottom: '16px', width: '330px', zIndex: 2147483647, background: '#fff',
    color: '#1b1b1b', border: '1px solid #888', borderRadius: '8px', padding: '12px', font: '14px/1.4 system-ui,sans-serif', boxShadow: '0 4px 18px rgba(0,0,0,.25)' });
  panel.id = 'irins-capture-panel';
  const title = el('div', { fontWeight: '600' }, 'IRINS Capture Manager');
  const msg = el('div', { margin: '6px 0' }); msg.setAttribute('role', 'status'); msg.dataset.part = 'msg';
  const list = el('div', { maxHeight: '190px', overflowY: 'auto', fontSize: '12px', margin: '6px 0' });
  const bCss = { padding: '6px 10px', marginRight: '6px', border: '1px solid #555', borderRadius: '5px', cursor: 'pointer', background: '#f1f1f1', color: '#1b1b1b', font: 'inherit' };
  const dashboard = el('button', bCss, 'Dashboard');
  dashboard.onclick = () => chrome.runtime.sendMessage({type:'open'}).catch(e => say(e.message,true));
  const go = el('button', { ...bCss, background: '#0b57d0', color: '#fff' }, 'Capture'); go.dataset.part = 'go';
  const stop = el('button', bCss, 'Stop'); stop.dataset.part = 'stop';
  const save = el('button', bCss, 'Download'); save.dataset.part = 'save';
  const chkRow = el('label', { display: 'block', fontSize: '12px', marginTop: '8px' }, 'Browser checks you passed: ');
  const checks = el('input', { width: '48px', font: 'inherit' }); checks.type = 'number'; checks.min = '0'; checks.value = '0'; checks.dataset.part = 'checks';
  chkRow.append(checks); panel.append(title, msg, list, go, stop, save, dashboard, chkRow); document.body.append(panel);
  const say = (text, bad) => { msg.textContent = text; msg.style.color = bad ? '#b3261e' : '#1b1b1b'; };
  const show = (n, on) => { n.style.display = on ? '' : 'none'; };

  // ---------- state ----------
  let tiles, run = null, win = null, running = false, stopAsked = false, viaHome = false, sawCheck = false;
  const okCount = () => tiles.filter(t => run.pages[t.id] && run.pages[t.id].ok).length;
  function draw() {
    // Outlines as in version 0.6: green = saved and checked, yellow = still to do. Added after home.html is saved.
    if (run) for (const t of tiles) {
      const p = run.pages[t.id];
      t.form.style.outline = `3px solid ${p ? (p.ok ? '#16a34a' : '#b3261e') : '#f59e0b'}`;
    }
    list.replaceChildren(...(run ? tiles : []).map(t => {
      const p = run.pages[t.id], s = p ? (p.ok ? `OK ${t.count}` : `INCOMPLETE: ${p.note}`) : 'waiting';
      return el('div', { color: p && !p.ok ? '#b3261e' : p ? '#146c2e' : '#555' }, `${t.name}: ${s}`);
    }));
    show(go, !running && !(run && okCount() === tiles.length)); show(stop, running);
    show(save, !running && run && Object.keys(run.pages).length > 0);
    if (run) { save.textContent = okCount() === tiles.length ? 'Download again' : 'Download partial'; }
  }

  class Pause extends Error {}
  const lost = () => { sawCheck = true; return new Pause('A browser check appeared, or the capture window was closed. Pass the check in that window, close it, then click Continue here.'); };

  // Waits for a NEW document in the capture window and hands it to test() until test() returns a value.
  async function waitPage(test, onTimeout) {
    const end = Date.now() + TIMEOUT_MS;
    let why = null;
    while (Date.now() < end) {
      await sleep(250);
      if (stopAsked) throw new Pause('Stopped. Click Continue to carry on.');
      let d;
      try { if (win.closed) throw 0; d = win.document; void d.title; } catch (e) { throw lost(); }
      if (d.__irinsOld || d.readyState !== 'complete' || d.URL === 'about:blank') continue;
      if (isCheck(win)) throw lost();
      const nav = win.performance.getEntriesByType('navigation')[0], status = (nav && nav.responseStatus) || 200;
      if (status >= 400 && status !== 419)
        throw new Pause(`IRINS answered with an error (${status}). Nothing was retried. Wait a while before you click Continue.`);
      const r = test(d, status);
      if (r.done !== undefined) return r.done;
      why = r.why;
    }
    return onTimeout(why);
  }
  const markOld = () => { try { win.document.__irinsOld = true; } catch (e) { throw lost(); } };

  async function submit(tile) {
    let form = tile.form;
    if (viaHome) {            // the session token is single-use: take a fresh one from a newly loaded home page
      markOld(); win.location.href = location.origin + '/';
      form = await waitPage(d => {
        const f = [...d.querySelectorAll('form.dept-card-form')].find(x => (x.querySelector('input[name="department_id"]') || {}).value === tile.id);
        return f ? { done: f } : { why: 'tile not found' };
      }, () => { throw new Pause(`The home page did not show ${tile.name}. The site layout may have changed.`); });
      await sleep(PAUSE_MS);
    }
    markOld();
    const before = form.getAttribute('target');
    form.setAttribute('target', WIN);
    HTMLFormElement.prototype.submit.call(form);
    if (before === null) form.removeAttribute('target'); else form.setAttribute('target', before);
  }

  const keep = (d, ok, note) => {
    const copy = cleanCopy(d);
    const expertise = {};
    for (const card of copy.querySelectorAll("div.fac-card")) {
      const id = cardId(card);
      if (id) expertise[id] = [...card.querySelectorAll(".expertise-tag-badge")].map(x=>squash((x.getAttribute("title")||x.textContent).replace(/^\s*Area of Expertise\s*:\s*/i,""))).filter(Boolean);
    }
    return { ok, note, expertise, shown: number((copy.querySelector('#facultyTotalCount') || {}).textContent), people: readPeople(copy), html: toHtml(d, copy) };
  };

  async function capture(tile) {
    await submit(tile);
    let last = '', since = 0, html = null;
    return waitPage((d, status) => {
      const heads = [...d.querySelectorAll('h1')].map(h => h.textContent);
      if (status === 419 || d.querySelector('form.dept-card-form') && !d.querySelector('#facultyTotalCount')) return { done: 'token' };
      if (!heads.some(h => nameKey(h) === nameKey(tile.name))) return { why: 'heading' };
      const cards = [...d.querySelectorAll('div.fac-card')], ids = cards.map(cardId);
      const shown = number((d.querySelector('#facultyTotalCount') || {}).textContent);
      const named = cards.filter(c => { const a = c.querySelector('a.fac-name'); return a && squash(a.getAttribute('title') || a.textContent); }).length;
      const uniq = new Set(ids.filter(Boolean)).size;
      html = d;
      const now = [cards.length, shown, named, uniq].join();
      if (now !== last) { last = now; since = Date.now(); }
      const good = cards.length === tile.count && shown === tile.count && named === cards.length && uniq === cards.length;
      if (good && Date.now() - since >= STABLE_MS) return { done: keep(d, true, null) };
      return { why: `tile says ${tile.count}, page says ${shown}, ${cards.length} cards, ${uniq} different ids, ${named} names` };
    }, why => {
      if (why === 'heading' || !html) throw new Pause(`The window did not show ${tile.name}. The site layout may have changed.`);
      return keep(html, false, why);
    });
  }

  async function start() {
    if (running) return;
    stopAsked = false;
    if (sawCheck) { sawCheck = false; } // Only the operator records checks actually passed.
    win = window.open('', WIN, 'width=900,height=650,left=40,top=40');   // must come first: needs your click
    if (!win) { say('Brave blocked the capture window. Allow pop-ups for this site, then click again.', true); return; }
    if (!run) {
      const copy = cleanCopy(document), now = new Date();
      run = { now, at: localIso(now), home: toHtml(document, copy), headline: readHeadline(copy), pages: {} };
    }
    running = true; draw();
    try {
      const todo = tiles.filter(t => !(run.pages[t.id] && run.pages[t.id].ok));
      for (const [i, t] of todo.entries()) {
        say(`${okCount()} of ${tiles.length} saved. Reading ${t.name}...`);
        await sleep(PAUSE_MS);
        if (stopAsked) throw new Pause('Stopped. Click Continue to carry on.');
        let r = await capture(t);
        if (r === 'token' && !viaHome) { viaHome = true; await sleep(PAUSE_MS); r = await capture(t); }
        if (r === 'token') throw new Pause(`IRINS would not open ${t.name}. Reload this page and start again.`);
        run.pages[t.id] = r; draw();
      }
      win.close();
      running = false;
      const bad = tiles.length - okCount();
      if (bad) { go.textContent = `Retry ${bad} incomplete`; say(`${okCount()} of ${tiles.length} complete. ${bad} did not match the IRINS count.`, true); }
      else {
        say(`All ${tiles.length} departments saved. Preparing ZIP and local dashboard…`);
        download();
        try {
          const result = await chrome.runtime.sendMessage({type:'capture', snapshot: snapshot()});
          if (!result?.ok) throw new Error(result?.error || 'Dashboard save did not complete');
          say(`All ${tiles.length} departments saved. ZIP downloaded; dashboard stored locally.`);
        } catch (e) {
          say('ZIP downloaded, but dashboard could not be saved: '+e.message+'. Import the ZIP from the dashboard.',true);
        }
      }
    } catch (e) {
      running = false; go.textContent = 'Continue';
      say(`${okCount()} of ${tiles.length} saved. ${e instanceof Pause ? e.message : 'Unexpected error: ' + e.message}`, true);
    }
    draw();
  }

  function buildFiles() {
    const institute = location.hostname.split('.')[0], problems = [], departments = [], rows = [], pages = [];
    if (run.headline === null) problems.push("Could not read 'Total Active Researchers' on the home page");
    for (const t of tiles) {
      const p = run.pages[t.id], file = `departments/${t.id}-${slug(t.name)}.html`;
      departments.push({ department_id: Number(t.id), department_name: t.name, file: p ? file : null, count_on_home_page: t.count,
        count_on_department_page: p ? p.shown : null, cards_saved: p ? p.people.length : 0, complete: !!p && p.ok });
      if (!p) { problems.push(`${t.name}: page is missing`); continue; }
      if (!p.ok) problems.push(`${t.name}: ${p.note}`);
      const bad = p.people.filter(x => x.badOrcid).length;
      if (bad) problems.push(`${t.name}: ${bad} ORCID links could not be read`);
      pages.push([file, p.html]);
      for (const x of p.people) rows.push({ institute, department_id: Number(t.id), department: t.name, irins_id: x.irins_id, name: x.name,
        designation: x.designation, profile_url: x.irins_id ? `https://vidwan.inflibnet.ac.in/profile/${x.irins_id}` : null,
        orcid: x.orcid, vidwan_verified: x.vidwan_verified, source_file: file });
    }
    if (rows.length && !rows.some(x => x.designation)) problems.push('No card has a designation. The site layout may have changed');
    const manifest = { institute, irins_url: `https://${location.hostname}/`, captured_at: run.at, method: 'browser-extension-one-click',
      human_checks_passed: Number(checks.value) || 0, total_active_researchers: run.headline, departments, problems };
    const folder = `${institute}/${run.at.slice(0, 10)}${problems.length ? '-INCOMPLETE' : ''}/`;
    return [['home.html', run.home], ...pages, ['manifest.json', JSON.stringify(manifest, null, 2) + '\n'],
      ['people.jsonl', rows.map(x => JSON.stringify(x) + '\n').join('')]].map(([path, text]) => [folder + path, text]);
  }

  function snapshot() {
    const files = buildFiles();
    const manifest = JSON.parse(files.find(([name]) => name.endsWith('/manifest.json'))[1]);
    const rows = files.find(([name]) => name.endsWith('/people.jsonl'))[1].trim().split('\n').map(x=>JSON.parse(x));
    const expertise = {};
    for (const t of tiles) {
      for (const [id,tags] of Object.entries(run.pages[t.id].expertise)) {
        expertise[id] = [...new Set([...(expertise[id]||[]),...tags])];
      }
    }
    return {manifest,rows,expertise};
  }

  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(zip(buildFiles(), run.now));
    a.download = `irins-${location.hostname.split('.')[0]}-${run.at.slice(0, 19).replace(/[-:]/g, '')}.zip`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  go.onclick = start; save.onclick = download;
  stop.onclick = () => { stopAsked = true; say('Stopping...'); };
  window.addEventListener('beforeunload', e => { if (running) e.preventDefault(); });

  try {
    tiles = readTiles();
    say(`${tiles.length} departments, ${tiles.reduce((a, t) => a + t.count, 0)} people listed. Click Capture and leave this tab open.`);
    draw();
  } catch (e) { say(`Cannot capture: ${e.message} The site layout may have changed.`, true); [go, stop, save].forEach(b => show(b, false)); }
})();