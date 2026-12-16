// Optional check in a real browser. Needs playwright or playwright-core and Chrome:
//   python3 build.py && node tests/browser.mjs [your-quota-metro.json]
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
const need = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url);
let pw; try { pw = need('playwright-core'); } catch { pw = need('playwright'); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), url = pathToFileURL(join(root, 'dist/index.html')).href;
const sample = JSON.parse(readFileSync(join(root, 'page/sample.json'), 'utf8')), dir = mkdtempSync(join(tmpdir(), 'metro-')), copy = () => structuredClone(sample);
const file = (name, text) => { const p = join(dir, name); writeFileSync(p, text); return p; };
const evil = copy(), X = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>"\'`';
evil.projects[0].name = X; evil.sources[0].name = X; evil.runs.forEach(r => { r.summary = X; r.model = X; }); evil.runs[0].id = X; evil.runs.forEach(r => { if (r.caller == sample.runs[0].id) r.caller = X; });
evil.limits.concat(evil.switches).forEach(r => { if (r.run == sample.runs[0].id) r.run = X; });
const broken = (change) => { const d = copy(); change(d); return JSON.stringify(d); };
const cases = [['empty.json', '', 'empty'], ['cut.json', JSON.stringify(sample).slice(0, 900), 'cannot be read'], ['list.json', '[1,2]', 'not a quota-metro'], ['null.json', 'null', 'not a quota-metro'],
  ['raw.jsonl', '{"type":"user","sessionId":"x"}\n{"type":"assistant","sessionId":"x"}\n', 'raw session'], ['one.jsonl', '{"type":"session_meta","payload":{}}', 'raw session'], ['new.json', broken(d => d.version = 2), 'newer reader'],
  ['time.json', broken(d => d.runs[3].start = 'yesterday'), 'runs[3].start'], ['link.json', broken(d => d.runs[2].project = 'p99'), 'runs[2].project'], ['proto.json', broken(d => d.runs[2].commands = {git: '<b>'}), 'runs[2].commands'],
  ['long.json', broken(d => d.runs[1].end = '2095-01-01T00:00:00Z'), 'runs[1].end'], ['limit.json', broken(d => d.switches[0].limit = 'length'), 'switches[0].limit'],
  ['none.json', broken(d => d.runs = []), 'no work'], ['many.json', broken(d => d.runs = Array(60001).fill(0)), 'too many runs'], ['big.json', ' '.repeat(30e6 + 1), 'too large']];
let failed = 0; const ok = (name, good, more = '') => { if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, more); };
const browser = await pw.chromium.launch({channel: 'chrome'});
for (const width of [360, 390, 1440]) for (const colorScheme of ['light', 'dark']) for (const lang of ['en', 'tr']) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme}), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() == 'error' && errors.push(m.text())); page.on('request', r => /^(http|ws)/.test(r.url()) && errors.push('network: ' + r.url()));
  await page.goto(url); await page.click('#' + lang);
  for (const path of [null, file('evil.json', JSON.stringify(evil)), process.argv[2]]) {
    if (path === undefined) continue;
    if (path) { await page.click('#own'); await page.setInputFiles('#file', path); await page.waitForFunction(() => !document.getElementById('dlg').open); }
    for (const screen of ['project', 'map', 'day', 'week', 'jobs']) {
      await page.click(`[data-e=${screen}]`); await page.waitForTimeout(60);
      const r = await page.evaluate(() => ({wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, full: document.getElementById('view').innerText.length > 20, junk: /undefined|NaN|\[object/.test(document.body.innerText), hacked: !!window.hacked || !!document.querySelector('#view img,#side img,#proj img')}));
      if (r.wide > 0 || !r.full || r.junk || r.hacked) ok(`${width} ${colorScheme} ${lang} ${screen} ${path ? 'file' : 'sample'}`, false, JSON.stringify(r));
    }
  }
  ok(`${width} ${colorScheme} ${lang}`, !errors.length, errors.slice(0, 3).join(' | ')); await page.close();
}
const page = await browser.newPage(); await page.goto(url);
for (const [name, text, expected] of cases) { if (!await page.evaluate(() => document.getElementById('dlg').open)) await page.click('#own'); await page.setInputFiles('#file', file(name, text)); await page.waitForTimeout(text.length > 1e6 ? 900 : 120); const got = await page.evaluate(() => document.querySelector('.err')?.innerText || ''); ok(name, got.includes(expected), got.replace(/\n/g, ' ')); }
const old = copy(), third = old.projects.at(-1).id; old.limits = []; old.switches = []; old.runs = old.runs.slice(0, 2).map((r, i) => ({...r, caller: null, project: i ? third : old.projects[0].id, start: i ? '2026-03-10T01:00:00Z' : '2024-01-01T01:00:00Z', end: i ? null : '2024-01-01T03:00:00Z'}));
await page.setInputFiles('#file', file('old.json', JSON.stringify(old))); await page.waitForTimeout(200); await page.click('[data-e=project]'); ok('old project', await page.evaluate(() => !!document.querySelector('#view .st')));
await page.click('[data-e=week]'); ok('no end, no duration', (await page.innerText('#lead')).includes('time unknown')); await page.click('#own');
await page.evaluate(text => { const d = new DataTransfer(); d.items.add(new File([text], 'quota-metro.json')); for (const n of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(n, {dataTransfer: d, bubbles: true, cancelable: true})); }, JSON.stringify(sample));
await page.waitForTimeout(200); ok('drop', await page.evaluate(() => !document.getElementById('dlg').open && document.getElementById('from').innerText.includes('Your file')));
await page.reload(); await page.click('[data-e=project]');
const at = () => page.evaluate(() => +document.getElementById('seek').value); await page.click('#play'); await page.waitForTimeout(700); const a = await at(); await page.waitForTimeout(500); ok('replay moves', await at() > a); await page.click('#play');
await page.click('.ln'); ok('follow the takeover', (await page.innerText('.th.on h2')).includes('handover note')); await page.click('.th.on .pr'); ok('close a thread', await page.evaluate(() => !document.querySelector('.th.on') && !document.querySelector('#view .st')));
await page.click('[data-m=line]'); ok('one line', await page.locator('#view .st').count() > 5);
await page.click('[data-e=map]'); await page.click('#view [data-f]'); await page.waitForTimeout(1500); ok('open a platform', (await page.innerText('#head')).includes('paper-boats'));
await page.locator('#scene').scrollIntoViewIfNeeded(); const box = await page.locator('#scene').boundingBox(); let hit = false; for (let n = 0; n < 90 && !hit; n++) { const y = .1 + (n % 30) * .028; await page.mouse.move(box.x + box.width * (.3 + Math.floor(n / 30) * .15), box.y + box.height * y); hit = await page.evaluate(() => !document.getElementById('tip').hidden && document.getElementById('tip').innerText.includes('Claude')); if (hit) { await page.mouse.down(); await page.mouse.up(); } }
ok('press a train', hit && await page.evaluate(() => location.hash == '#project' && !!document.querySelector('.th.on')));
const bare = copy(); bare.runs.forEach(r => delete r.thread); await page.click('#own'); await page.setInputFiles('#file', file('bare.json', JSON.stringify(bare))); await page.waitForTimeout(300); ok('file without threads', (await page.innerText('#view')).includes('session unknown'));
await browser.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
