'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"'`]/g, c => '&#' + c.charCodeAt(0) + ';');
const O = typeof METRO == 'object' ? METRO : null; // set when the page is built into another tool that brings its own data
const MAX_BYTES = 30e6, MAX_RUNS = 60000, DAY = 86400e3;

/* ---------- words ---------- */
/* Turkish "at" depends on the last number spoken: 13:34'te, 16:00'da. */
const da = t => { const [h, m] = t.slice(-5).split(/\D/).map(Number), n = m || h, d = n % 10; return t + "'" + (d ? ['', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'][d] : ['da', 'da', 'de', 'da', 'ta', 'de'][n / 10]); };
const WORDS = {
en: {
  own: 'See your own', sample: 'This is an invented example.', screens: ['Project', 'Map', 'Day', 'Week', 'Jobs'],
  yours: (n, d) => `Your file: ${n} runs over ${d} days. It stays in this tab.`, back: 'Back to the example',
  unknownProject: 'Unknown project', home: 'Home folder', temp: 'Temporary folder', noModel: 'model unknown', noTime: '(time unknown)',
  today: 'Today', yesterday: 'Yesterday', and: ' and ', close: 'Close', projects: 'Projects', days: 'Days',
  ran: s => `${s} ran out.`, took: s => ` ${s} took over.`, waited: ' Work waited for the reset.',
  modelOut: (a, b) => `The limit for ${a} ran out. Work went on with ${b}.`,
  clear: s => `${s} did not reach a limit.`, empty: 'No work on this day.',
  hit: t => `The limit was reached at ${t}.`, next: (s, d) => ` ${s} started ${d} later.`, again: t => ` Work started again at ${t}.`,
  nothing: ' Nothing else ran here that day.', sent: n => n == 1 ? ' One job was handed to another agent.' : ` ${n} jobs were handed to other agents.`,
  noneSent: ' Nothing was handed to another agent.', spent: (d, m) => `${d} of work with ${m}.`,
  otherSwitch: n => n == 1 ? ' The tool or model also changed once; the records do not say why.' : ` The tool or model also changed ${n} times; the records do not say why.`,
  limitRow: s => `${s} limit reached`, modelLimitRow: s => `${s}: one model's limit reached`, resets: t => `resets ${t}`, resetUnknown: 'reset time unknown',
  windows: {'5h': '5-hour limit', weekly: 'weekly limit', model: 'limit on one model'},
  switched: (a, b) => `Changed from ${a} to ${b}`, whyLimit: a => `because the ${a} limit was reached`, whyUnknown: 'reason unknown',
  called: s => `Sent to ${s}`, calledBy: s => `Sent by ${s}`, sub: n => n == 1 ? '1 subagent run' : `${n} subagent runs`, subRun: 'Subagent',
  subs: 'Subagents', subJobs: 'Jobs given to subagents',
  time: 'Time', length: 'Length', runs: 'Runs', tokens: 'Tokens', why: 'Why it changed here', work: 'What it worked on', commands: 'Commands it ran', result: 'Result',
  noSummary: 'The file does not include job names. The reader adds them only when you ask with --summaries.', noName: 'The records hold no name for this job.', more: n => `and ${n} more`,
  evidence: (s, t) => `${s} refused to work at ${t} because the limit was reached.`, noEvidence: 'The records show no limit before this change, so the reason stays unknown.',
  stopped: (t, r) => `The limit was reached at ${t}; ${r}.`,
  outcomes: {done: 'finished', interrupted: 'interrupted', limit: 'stopped by a limit', error: 'ended with an error'}, noEnd: 'The records do not say how it ended.',
  cmds: {git: 'git', github: 'GitHub', test: 'Tests', build: 'Builds', package: 'Package installs', script: 'Scripts', files: 'File commands', web: 'Web requests', agent: 'Other agents', other: 'Other'},
  dayHead: n => n == 1 ? 'Work on one project.' : `Work on ${n} projects.`, dayLimits: n => n == 1 ? 'One limit was reached' : `${n} limits were reached`, dayNoLimit: 'No limit was reached.',
  daySw: n => n == 1 ? ', and one change of tool or model followed from a limit.' : n ? `, and ${n} changes of tool or model followed from limits.` : '.', limitsN: n => n == 1 ? '1 limit' : `${n} limits`,
  weekHead: p => `Most of the time went to ${p}.`, weekLead: (n, l) => `${n} of agent work in these days. ${l ? (l == 1 ? 'One limit was reached' : `${l} limits were reached`) : 'No limit was reached'}. Longer bars mean more time; a red mark is a limit.`, weekNone: 'No work in these days.',
  earlier: 'Earlier', later: 'Later',
  jobsHead: n => n ? (n == 1 ? 'One job was handed over.' : `${n} jobs were handed over.`) : 'No jobs were handed over.', jobsLead: 'Work that one agent gave to another agent or to its own subagents.', jobsFound: n => n == 1 ? 'One job matches.' : `${n} jobs match.`,
  search: 'Search jobs, projects or models', all: 'All agents', subOnly: 'Subagents only', callOnly: 'Other agents only', limOnly: 'Stopped by a limit', older: 'Show older jobs', noMatch: 'Nothing matches your search.', noJobs: 'In these records no agent called another one. When one does, its jobs are listed here.',
  thread: n => `Thread ${n}`, threads: n => n == 1 ? '1 thread' : `${n} threads`, byThread: n => `Threads (${n})`, oneLine: 'One line', view: 'How to show the day', direct: s => `${s}, session unknown`,
  spentIn: (t, d, k) => `${t} of work${d > 1 ? ` over ${d} days` : ''}${k ? `, ${k} tokens` : ''}.`, gave: (c, n) => (c ? ` Sent ${c == 1 ? 'one job' : c + ' jobs'} to other agents.` : '') + (n ? ` Used subagents ${n == 1 ? 'once' : n + ' times'}.` : ''),
  went: s => `${s} picked the work up in another thread:`, came: s => `${s} ran out and this thread took the work over from:`, allThreads: n => `Show ${n} more threads`, busy: (n, m) => `The ${n} busiest of ${m} threads are on the tracks.`, busyMap: (n, m) => `The ${n} busiest of ${m} projects are on the map.`, allStations: n => `Show the whole line, ${n} more stations`, pick: 'Open a thread to see its stations.',
  play: 'Play', pause: 'Pause', seek: 'Time of day', zoomIn: 'Zoom in', zoomOut: 'Zoom out', whole: 'Show everything', hint: 'Every track is a thread. Play the day, or press a train to open its thread.', mapHint: 'Press a platform to open it.', cat: 'Meow.',
  evStart: (n, m) => `${n} starts with ${m}.`, evStop: (s, n) => `${s} runs out in ${n}.`, evTake: (s, n) => `${s} takes over in ${n}.`, evSent: (n, s) => `${n} sends a job to ${s}.`, evSub: n => `${n} calls a subagent.`,
  mapHead: (t, p) => `${t == 1 ? 'One thread' : t + ' threads'} at work in ${p == 1 ? 'one project' : p + ' projects'}.`, mapLead: 'Each platform is a project and each track on it is a thread. Trains move while their thread works; a red signal is a reached limit.', mapOne: (p, n) => `${p}: ${n == 1 ? 'one thread' : n + ' threads'}`, toMap: 'All projects', toProject: 'Open the project',
  foot: (a, b, c) => `${a} runs in this file: the project is known for ${b}, the model for ${c}.`, footBad: n => ` ${n} damaged lines were skipped.`,
  foot2: 'Only records on the computer where the reader ran are included; cloud sessions are not. Independent project, not affiliated with Anthropic or OpenAI.',
  ownHead: 'See your own line', ownLead: 'Your records are read on your computer. This page reads the small file in your browser and sends it nowhere.',
  s1: 'Get the reader', s1t: 'One Python file without dependencies. Needs Python 3.9 or newer.', download: 'Download quota_metro.py', copyCode: 'Copy the code', saveAs: 'Copied. Save it as quota_metro.py.', saved: 'Saved.', notSaved: 'The download did not start. Copy the code instead.',
  s2: 'Run it', s2t: 'It writes quota-metro.json to the folder you are in.', s2a: 'If you saved the reader somewhere else, change the path.', copy: 'Copy', copied: 'Copied', noCopy: 'Copying was refused. Select the text and copy it.',
  optDays: 'Days to read', optHide: 'Hide project names', optSum: 'Include job names', optSumNote: 'Keys, tokens, e-mail addresses and home paths are removed, but look through the file before you share it.', windows_: 'Windows',
  s3: 'Open the file here', dropT: 'Drop quota-metro.json here', dropS: 'or press to choose it', over: 'Drop it to see your line',
  errors: {
    big: ['This file is too large.', n => `It is ${n} MB; the page opens files up to 30 MB. Run the reader with fewer days.`],
    raw: ['This looks like a raw session record.', () => 'The page does not read those. Run the reader first and open the quota-metro.json it writes.'],
    empty: ['This file is empty.', () => 'Run the reader again and open the new file.'],
    json: ['This file cannot be read.', () => 'It is not complete JSON. It may have been cut off; run the reader again.'],
    other: ['This is not a quota-metro file.', () => 'Open the quota-metro.json that the reader wrote.'],
    version: ['This file is from a newer reader.', v => `It uses format version ${v} and this page knows version 1. Open the newest page.`],
    damaged: ['This file is damaged.', w => `The problem is at ${w}. Run the reader again.`],
    many: ['This file has too many runs.', n => `It has ${n}; the page shows up to 60,000. Run the reader with fewer days.`],
    none: ['There is no work in this file.', () => 'The reader found no sessions in those days. Try more days, for example --days 30.'],
    read: ['The browser could not open this file.', () => 'Choose it again. Folders cannot be opened.']},
},
tr: {
  own: 'Kendi verini gör', sample: 'Buradaki veriler uydurma bir örnek.', screens: ['Proje', 'Harita', 'Gün', 'Hafta', 'İşler'],
  yours: (n, d) => `Kendi dosyan: ${d} günde ${n} çalışma. Dosya bu sekmeden dışarı çıkmaz.`, back: 'Örneğe dön',
  unknownProject: 'Projesi bilinmiyor', home: 'Ana klasör', temp: 'Geçici klasör', noModel: 'model bilinmiyor', noTime: '(süresi bilinmiyor)',
  today: 'Bugün', yesterday: 'Dün', and: ' ve ', close: 'Kapat', projects: 'Projeler', days: 'Günler',
  ran: s => `${s} kotası bitti.`, took: s => ` İşe ${s} devam etti.`, waited: ' İş, kota yenilenene kadar bekledi.',
  modelOut: (a, b) => `${a} kotası bitti. İş ${b} ile sürdü.`,
  clear: s => `${s} gün boyu kotaya takılmadı.`, empty: 'Bu gün çalışma yok.',
  hit: t => `Kota ${da(t)} bitti.`, next: (s, d) => ` ${s} ${d} sonra başladı.`, again: t => ` Çalışma ${da(t)} yeniden başladı.`,
  nothing: ' O gün burada başka bir şey çalışmadı.', sent: n => ` Başka ajanlara ${n} iş gönderildi.`,
  noneSent: ' Başka bir ajana iş gönderilmedi.', spent: (d, m) => `${m} ile ${d} çalışıldı.`,
  otherSwitch: (n, m) => ` Araç ya da model ${n} kez ${m ? 'daha ' : ''}değişti ama nedeni kayıtlarda yok.`,
  limitRow: s => `${s} kotası bitti`, modelLimitRow: s => `${s}: tek bir modelin kotası bitti`, resets: t => `yenilenme ${t}`, resetUnknown: 'yenilenme saati bilinmiyor',
  windows: {'5h': '5 saatlik kota', weekly: 'haftalık kota', model: 'tek modelin kotası'},
  switched: (a, b) => `${a} yerine ${b} geçti`, whyLimit: a => `${a} kotası bittiği için`, whyUnknown: 'nedeni bilinmiyor',
  called: s => `${s} (gönderilen iş)`, calledBy: s => `İşi gönderen: ${s}`, sub: n => `${n} alt ajan çalışması`, subRun: 'Alt ajan',
  subs: 'Alt ajanlar', subJobs: 'Alt ajanlara verilen işler',
  time: 'Saat', length: 'Süre', runs: 'Çalışma', tokens: 'Token', why: 'Burada neden değişti', work: 'Ne üzerinde çalıştı', commands: 'Çalıştırdığı komutlar', result: 'Nasıl bitti',
  noSummary: 'Dosyada iş adları yok. Okuyucu bunları yalnız --summaries yazarsan ekler.', noName: 'Bu işin adı kayıtlarda yok.', more: n => `ve ${n} iş daha`,
  evidence: (s, t) => `${s} ${da(t)} kotası bittiği için durdu.`, noEvidence: 'Kayıtlarda bu değişiklikten önce biten bir kota görünmüyor, bu yüzden neden bilinmiyor.',
  stopped: (t, r) => `Kota ${da(t)} bitti, ${r}.`,
  outcomes: {done: 'tamamlandı', interrupted: 'yarıda kesildi', limit: 'kota bitince durdu', error: 'hatayla bitti'}, noEnd: 'Nasıl bittiği kayıtlarda yok.',
  cmds: {git: 'git', github: 'GitHub', test: 'Test', build: 'Build', package: 'Paket kurma', script: 'Betik', files: 'Dosya komutları', web: 'Web isteği', agent: 'Başka ajanlar', other: 'Diğer'},
  dayHead: n => `${n} projede çalışıldı.`, dayLimits: n => `Kota ${n} kez bitti`, dayNoLimit: 'Hiç kota bitmedi.',
  daySw: n => n ? ` ve bu yüzden araç ya da model ${n} kez değişti.` : '.', limitsN: n => `kota ${n} kez bitti`,
  weekHead: p => `En çok vakit alan proje: ${p}`, weekLead: (n, l) => `Bu günlerde ajanlar toplam ${n} çalıştı. ${l ? `Kota ${l} kez bitti` : 'Hiç kota bitmedi'}. Çubuk uzadıkça süre artar, kırmızı çizgi kotanın bittiği günü gösterir.`, weekNone: 'Bu günlerde çalışma yok.',
  earlier: 'Önceki', later: 'Sonraki',
  jobsHead: n => n ? `${n} iş başka ajanlara verildi.` : 'Başka ajana verilen iş yok.', jobsLead: 'Bir ajanın başka bir ajana ya da kendi alt ajanlarına verdiği işler.', jobsFound: n => `Aramana ${n} iş uyuyor.`,
  search: 'İş, proje ya da model ara', all: 'Bütün ajanlar', subOnly: 'Yalnız alt ajanlar', callOnly: 'Yalnız başka ajanlar', limOnly: 'Kota bitince duranlar', older: 'Daha eski işleri göster', noMatch: 'Aramana uyan iş yok.', noJobs: 'Bu kayıtlarda hiçbir ajan bir başkasını çağırmamış. Çağırdığında işler burada listelenir.',
  thread: n => `Thread ${n}`, threads: n => `${n} thread`, byThread: n => `Thread'ler (${n})`, oneLine: 'Tek hat', view: 'Günün gösterimi', direct: s => `${s}, oturumu bilinmiyor`,
  spentIn: (t, d, k) => `${d > 1 ? d + ' günde ' : ''}${t} çalıştı${k ? `, ${k} token kullandı` : ''}.`, gave: (c, n) => (c ? ` Başka ajanlara ${c} iş gönderdi.` : '') + (n ? ` Alt ajanları ${n} kez çalıştırdı.` : ''),
  went: s => `İşe ${s} başka bir thread'de devam etti:`, came: s => `${s} kotası bitince işi şu thread'den devraldı:`, allThreads: n => `${n} thread daha göster`, busy: (n, m) => `${m} thread'in en çok çalışan ${n} tanesi raylarda.`, busyMap: (n, m) => `${m} projenin en çok çalışan ${n} tanesi haritada.`, allStations: n => `Hattın tamamını göster, ${n} durak daha var`, pick: 'Duraklarını görmek için bir thread aç.',
  play: 'Oynat', pause: 'Duraklat', seek: 'Günün saati', zoomIn: 'Yakınlaştır', zoomOut: 'Uzaklaştır', whole: 'Tamamını göster', hint: 'Her ray bir thread. Günü oynat ya da bir trene basıp thread\'ini aç.', mapHint: 'Açmak istediğin perona bas.', cat: 'Miyav.',
  evStart: (n, m) => `${n}: ${m} ile başladı.`, evStop: (s, n) => `${n}: ${s} kotası bitti.`, evTake: (s, n) => `${n}: işi ${s} devraldı.`, evSent: (n, s) => `${n}: başka ajana iş gitti, ${s}.`, evSub: n => `${n}: alt ajan çağırdı.`,
  mapHead: (t, p) => `${p} projede ${t} thread çalıştı.`, mapLead: 'Her peron bir proje, üstündeki her ray bir thread. Thread çalışırken treni ilerler, kırmızı işaret kotanın bittiği yerdir.', mapOne: (p, n) => `${p}: ${n} thread`, toMap: 'Bütün projeler', toProject: 'Projeyi aç',
  foot: (a, b, c) => `Dosyadaki ${a} çalışmanın ${b} tanesinde proje, ${c} tanesinde model biliniyor.`, footBad: n => ` Bozuk ${n} satır atlandı.`,
  foot2: 'Yalnız okuyucunun çalıştığı bilgisayardaki kayıtlar görünür, buluttaki oturumlar görünmez. Bağımsız bir projedir; Anthropic ya da OpenAI ile bağlantısı yoktur.',
  ownHead: 'Kendi hattını gör', ownLead: 'Kayıtların kendi bilgisayarında okunur. Bu sayfa küçük dosyayı tarayıcında açar, hiçbir yere göndermez.',
  s1: 'Okuyucuyu al', s1t: 'Ek paket istemeyen tek bir Python dosyası. Python 3.9 ya da daha yenisi gerekir.', download: 'quota_metro.py dosyasını indir', copyCode: 'Kodu kopyala', saveAs: 'Kopyalandı. quota_metro.py adıyla kaydet.', saved: 'Kaydedildi.', notSaved: 'İndirme başlamadı. Bunun yerine kodu kopyala.',
  s2: 'Çalıştır', s2t: 'Bulunduğun klasöre quota-metro.json dosyasını yazar.', s2a: 'Okuyucuyu başka yere kaydettiysen yolu değiştir.', copy: 'Kopyala', copied: 'Kopyalandı', noCopy: 'Kopyalanamadı. Metni seçip kendin kopyala.',
  optDays: 'Okunacak gün', optHide: 'Proje adlarını gizle', optSum: 'İş adlarını ekle', optSumNote: 'Anahtarlar, token\'lar, e-posta adresleri ve ana klasör yolları silinir. Yine de dosyayı paylaşmadan önce gözden geçir.', windows_: 'Windows',
  s3: 'Dosyayı burada aç', dropT: 'quota-metro.json dosyasını buraya sürükle', dropS: 'ya da seçmek için bas', over: 'Hattını görmek için bırak',
  errors: {
    big: ['Dosya çok büyük.', n => `Dosya ${n} MB, sayfa en fazla 30 MB açıyor. Okuyucuyu daha az günle çalıştır.`],
    raw: ['Bu, ham bir oturum kaydına benziyor.', () => 'Sayfa ham kayıtları okumaz. Önce okuyucuyu çalıştır, sonra yazdığı quota-metro.json dosyasını aç.'],
    empty: ['Dosya boş.', () => 'Okuyucuyu yeniden çalıştırıp yeni dosyayı aç.'],
    json: ['Dosya okunamadı.', () => 'İçindeki JSON eksik, yarıda kesilmiş olabilir. Okuyucuyu yeniden çalıştır.'],
    other: ['Bu bir quota-metro dosyası değil.', () => 'Okuyucunun yazdığı quota-metro.json dosyasını aç.'],
    version: ['Dosyayı daha yeni bir okuyucu yazmış.', v => `Dosyanın biçimi ${v}. sürüm, bu sayfa yalnız 1. sürümü tanıyor. Sayfanın en yenisini aç.`],
    damaged: ['Dosya bozuk.', w => `Sorun şurada: ${w}. Okuyucuyu yeniden çalıştır.`],
    many: ['Dosyada çok fazla çalışma var.', n => `Dosyada ${n} çalışma var, sayfa en fazla 60.000 gösteriyor. Okuyucuyu daha az günle çalıştır.`],
    none: ['Dosyada hiç çalışma yok.', () => 'Okuyucu bu günlerde oturum bulamadı. Daha çok gün dene, örneğin --days 30.'],
    read: ['Tarayıcı dosyayı açamadı.', () => 'Yeniden seç. Klasör açılamaz.']},
}};

if (O) O.words(WORDS);

/* ---------- reading and checking a file ---------- */
class Bad extends Error { constructor(code, detail) { super(code); this.code = code; this.detail = detail; } }

function parse(textIn) {
  const text = textIn.replace(/^﻿/, '').trim();
  if (!text) throw new Bad('empty');
  let value;
  try { value = JSON.parse(text); } catch {
    const first = text.slice(0, 1e6).split('\n')[0];
    try { const row = JSON.parse(first); if (row && typeof row == 'object' && text.length > first.length) throw new Bad('raw'); } catch (e) { if (e instanceof Bad) throw e; }
    throw new Bad('json');
  }
  if (value && typeof value == 'object' && typeof value.type == 'string' && (value.sessionId || value.payload)) throw new Bad('raw');
  return value;
}

/* Returns a compact copy that holds only known fields of the right type. Anything else is refused or dropped. */
function check(raw) {
  const obj = v => v && typeof v == 'object' && !Array.isArray(v);
  const bad = where => { throw new Bad('damaged', where); };
  if (!obj(raw) || raw.format !== 'quota-metro') throw new Bad('other');
  if (!Number.isInteger(raw.version) || raw.version < 1) bad('version');
  if (raw.version > 1) throw new Bad('version', raw.version);
  const list = k => Array.isArray(raw[k]) ? raw[k] : bad(k);
  const time = (v, where) => { const t = typeof v == 'string' && v.length < 40 ? Date.parse(v) : NaN; return t > 0 && t < 4e12 ? t : bad(where); };
  const maybe = (v, where) => v == null ? null : time(v, where);
  const str = (v, where, max = 200) => typeof v == 'string' ? v.slice(0, max) : bad(where);
  const maybeStr = (v, where, max) => v == null ? null : str(v, where, max);
  const num = (v, where) => v == null ? null : Number.isFinite(v) && v >= 0 ? v : bad(where);
  const table = (key, limit) => {
    const ids = new Map(), rows = list(key);
    if (rows.length > limit) bad(key);
    rows.forEach((r, i) => { if (!obj(r)) bad(`${key}[${i}]`); const id = str(r.id, `${key}[${i}].id`); if (ids.has(id)) bad(`${key}[${i}].id`); ids.set(id, i); });
    return [rows, ids];
  };
  const [sources, sid] = table('sources', 50), [projects, pid] = table('projects', 20000);
  const link = (map, v, where) => typeof v == 'string' && map.has(v) ? map.get(v) : bad(where);
  if (list('runs').length > MAX_RUNS) throw new Bad('many', raw.runs.length);
  const [rows, rid] = table('runs', MAX_RUNS);
  if (!rows.length) throw new Bad('none');
  const maybeRun = (v, where) => v == null ? null : link(rid, v, where);
  const one = (v, options, where) => v == null ? null : options.includes(v) ? v : bad(where);
  const runs = rows.map((r, i) => {
    const w = `runs[${i}].`, start = time(r.start, w + 'start'), commands = [];
    if (r.commands != null && !obj(r.commands)) bad(w + 'commands');
    for (const k of Object.keys(WORDS.en.cmds)) { const n = r.commands && Object.hasOwn(r.commands, k) ? num(r.commands[k], w + 'commands') : 0; if (n) commands.push([k, n]); }
    const end = maybe(r.end, w + 'end'); if (end != null && (end < start || end - start > 31 * 864e5)) bad(w + 'end');
    return {i, p: link(pid, r.project, w + 'project'), s: link(sid, r.source, w + 'source'), model: maybeStr(r.model, w + 'model', 120), b: start, end,
      e: Math.max(end ?? start, start + 60e3), d: end == null ? 0 : Math.max(1, end - start), kind: one(r.kind, ['main', 'subagent', 'called'], w + 'kind') || 'main', caller: maybeRun(r.caller, w + 'caller'), th: maybeStr(r.thread, w + 'thread'),
      tokens: num(r.tokens, w + 'tokens'), commands, outcome: one(r.outcome, ['done', 'interrupted', 'limit', 'error'], w + 'outcome'), summary: maybeStr(r.summary, w + 'summary', 200)};
  });
  const limits = list('limits').map((r, i) => { const w = `limits[${i}]`; if (!obj(r)) bad(w);
    return {i, s: link(sid, r.source, w + '.source'), p: link(pid, r.project, w + '.project'), t: time(r.at, w + '.at'), window: one(r.window, ['5h', 'weekly', 'model'], w + '.window'), resets: maybe(r.resets, w + '.resets'), run: maybeRun(r.run, w + '.run')}; });
  const switches = list('switches').map((r, i) => { const w = `switches[${i}]`; if (!obj(r) || !obj(r.from) || !obj(r.to)) bad(w);
    const side = (v, k) => ({s: link(sid, v.source, `${w}.${k}`), model: maybeStr(v.model, `${w}.${k}`, 120)});
    if (r.limit != null && !(Number.isSafeInteger(r.limit) && r.limit >= 0 && r.limit < limits.length)) bad(w + '.limit');
    return {p: link(pid, r.project, w + '.project'), t: time(r.at, w + '.at'), from: side(r.from, 'from'), to: side(r.to, 'to'), limit: r.reason === 'limit' && r.limit != null ? r.limit : null, run: link(rid, r.run, w + '.run')}; });
  let badLines = 0;
  if (Array.isArray(raw.coverage)) for (const c of raw.coverage) if (obj(c) && Number.isFinite(c.badLines)) badLines += c.badLines;
  return {sources: sources.map((r, i) => ({id: r.id, name: str(r.name, `sources[${i}].name`, 60)})), projects: projects.map((r, i) => maybeStr(r.name, `projects[${i}].name`, 120)),
    runs, limits, switches, badLines, summaries: obj(raw.options) && raw.options.summaries === true, days: obj(raw.options) && Number.isInteger(raw.options.days) ? raw.options.days : null, now: time(raw.generated, 'generated'), from: time(raw.from, 'from'), to: time(raw.to, 'to')};
}

/* The example's times are read as local times, so it shows a working day everywhere. */
function localSample() {
  const move = v => Array.isArray(v) ? v.map(move) : v && typeof v == 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, move(x)])) :
    typeof v == 'string' && /^\d{4}-\d\d-\d\dT[\d:]+Z$/.test(v) ? new Date(v.slice(0, -1)).toISOString() : v;
  return move(SAMPLE);
}

/* ---------- state ---------- */
let lang = O ? 'tr' : 'en', W = WORDS.en, TH = [], mode = 'threads', openT = null, whole = false, everyone = false, focus = null, talk = [], D, own = false, page = 'project', project = 0, day = 0, week = 0, shown = 40, picked = [], cache = new Map(), DAYS = [], ORDER = [], byRun = new Map();
try { if (!O && localStorage.getItem('quota-metro-lang') === 'tr') lang = 'tr'; } catch {}

const loc = () => lang == 'tr' ? 'tr-TR' : 'en-GB';
const fmt = (o, t) => new Intl.DateTimeFormat(loc(), o).format(t);
const clock = t => fmt({hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}, t);
const count = n => n.toLocaleString(loc());
const midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const plus = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const date = t => fmt({weekday: 'long', day: 'numeric', month: 'long'}, t);
const when = (t, base) => midnight(t) == midnight(base) ? clock(t) : `${fmt({day: 'numeric', month: 'short'}, t)} ${clock(t)}`;
const length = ms => { const m = Math.max(1, Math.round(ms / 60e3)), h = Math.floor(m / 60), r = m % 60, [a, b] = lang == 'tr' ? ['sa', 'dk'] : ['h', 'min'];
  return m < 60 ? `${m} ${b}` : h >= 10 || !r ? `${count(Math.round(m / 60))} ${a}` : `${h} ${a} ${r} ${b}`; };
const known = ms => ms ? length(ms) : W.noTime;
const tokens = n => new Intl.NumberFormat(loc(), {notation: 'compact', compactDisplay: lang == 'tr' ? 'long' : 'short', maximumFractionDigits: 1}).format(n);
const join = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + W.and + a.at(-1);
const top = m => [...m].sort((a, b) => b[1] - a[1]);
const add = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const color = s => ({'claude-code': 0, codex: 1, ...(O && O.colors)})[D.sources[s].id] ?? 2 + s % 4;
const src = s => D.sources[s].name;
const pname = p => ({'(home folder)': W.home, '(temporary folder)': W.temp})[D.projects[p]] ?? D.projects[p] ?? W.unknownProject;
const mname = m => { if (!m) return W.noModel; let x = m.replace(/-\d{8}$/, ''); const c = /^claude-([a-z]+)-([\d-]+)$/.exec(x);
  if (c) return c[1][0].toUpperCase() + c[1].slice(1) + ' ' + c[2].replace('-', '.');
  return /^gpt-/.test(x) ? x.replace(/^gpt-([^-]+)-?(.*)$/, (_, v, n) => `GPT-${v}${n ? ' ' + n[0].toUpperCase() + n.slice(1) : ''}`) : x; };

/* ---------- stations ---------- */
/* Main runs of one source that follow each other within 30 minutes are one station; so are jobs sent to one agent. */
function stations(p, d) {
  const key = p + '|' + d, end = plus(d, 1); if (!cache.has(key)) cache.set(key, group((RUNS.get(p) || []).filter(r => r.b < end && r.e > d), D.limits.filter(l => l.p == p && l.t >= d && l.t < end)));
  return cache.get(key);
}
function group(runs, dayLimits) {
  const out = [], last = new Map(), subs = [];
  const put = (r, kind) => {
    const k = kind + r.s, sw = (byRun.get(r.i) || []), cur = last.get(k);
    const stop = cur && D.limits.length && dayLimits.some(l => l.s == r.s && l.t >= cur.b && l.t <= r.b);
    if (cur && r.b <= cur.e + 30 * 60e3 && !sw.length && !stop) { cur.runs.push(r); cur.e = Math.max(cur.e, r.e); return cur; }
    const st = {kind, s: r.s, p: r.p, b: r.b, e: r.e, runs: [r], subs: [], sw}; last.set(k, st); out.push(st); return st;
  };
  for (const r of runs) r.kind == 'subagent' ? subs.push(r) : put(r, r.kind);
  for (const r of subs) {
    const host = out.find(s => s.kind == 'main' && s.s == r.s && r.b >= s.b - 60e3 && r.b <= s.e + 30 * 60e3);
    host ? host.subs.push(r) : put(r, 'main');
  }
  for (const l of dayLimits) out.push({kind: 'limit', s: l.s, p: l.p, b: l.t, e: l.t, l, runs: [], subs: [], sw: []});
  out.sort((a, b) => a.b - b.b || (a.kind == 'limit') - (b.kind == 'limit'));
  return out;
}
/* A thread is one session with everything it sent out. Runs that another agent started belong to the thread that sent them. */
function makeThreads() {
  const at = new Map(), owner = new Map(); TH = [];
  const root = r => { const seen = new Set(); while (r.caller != null && !seen.has(r.i)) { seen.add(r.i); r = D.byId.get(r.caller); } return r; };
  for (const r of D.runs) {
    const o = root(r), k = r.p + '|' + (o.th ?? 's' + o.s); let t = at.get(k);
    if (!t) { t = {k: TH.length, p: r.p, s: o.s, root: o, known: o.th != null, runs: [], limits: [], b: r.b, e: r.e}; at.set(k, t); TH.push(t); }
    t.runs.push(r); t.b = Math.min(t.b, r.b); t.e = Math.max(t.e, r.e); owner.set(r.i, t);
  }
  const n = new Map(); for (const t of TH) { add(n, t.p); t.n = n.get(t.p); t.title = t.known && (t.runs.find(r => r.kind == 'main' && r.summary) || t.root.summary && !(O && O.secret(D.projects[t.p])) && t.root || {}).summary; }
  for (const l of D.limits) { const t = owner.get(l.run); if (t && t.p == l.p) t.limits.push(l); }
  for (const t of TH) { t.to = []; t.from = []; }
  for (const w of D.switches) {
    const b = owner.get(w.run), l = D.limits[w.limit], old = l && l.run != null ? D.byId.get(l.run) : (RUNS.get(w.p) || []).filter(r => r.kind == 'main' && r.s == w.from.s && r.b < w.t).at(-1), a = old && owner.get(old.i);
    if (a && b && a != b && a.p == b.p) { const x = {a, b, w, t0: l ? l.t : Math.min(old.e, w.t)}; a.to.push(x); b.from.push(x); }
  }
}
const tname = t => t.title ? !own && lang == 'tr' && SAMPLE_TR[t.title] || t.title : t.known ? W.thread(t.n) : W.direct(src(t.s));
const threadsOn = (p, d) => { const end = plus(d, 1); return TH.filter(t => t.p == p && (t.b < end && t.e > d && t.runs.some(r => r.b < end && r.e > d) || t.limits.some(l => l.t >= d && l.t < end))).sort((a, b) => firstOn(a, d) - firstOn(b, d)); };
/* A busy day can hold hundreds of threads. Pictures and lists start with the ones that worked most, in the order they started. */
const workOn = (t, d) => t.runs.reduce((a, r) => a + (r.b < plus(d, 1) && r.e > d ? Math.max(r.d || 0, 1) * (r.kind == 'main' ? 1e3 : 1) : 0), 0) + (t.limits.some(l => l.t >= d && l.t < plus(d, 1)) ? 1e15 : 0);
const busiest = (ts, d, n, keep) => { if (ts.length <= n) return ts; const top = new Set([...ts].sort((a, b) => workOn(b, d) - workOn(a, d)).slice(0, n)); return ts.filter(t => top.has(t) || t.k === keep); };
const firstOn = (t, d) => Math.min(...t.runs.filter(r => r.e > d).map(r => Math.max(r.b, d)), ...t.limits.filter(l => l.t >= d).map(l => l.t));
const jobs = st => { const m = new Map(); for (const r of st) if (r.summary) add(m, !own && lang == 'tr' && SAMPLE_TR[r.summary] || r.summary); return [...m]; };
const models = rs => { const m = new Map(); for (const r of rs) add(m, r.model, r.e - r.b); return top(m).map(x => mname(x[0])); };
const commands = rs => { const m = new Map(); for (const r of rs) for (const [k, n] of r.commands) add(m, k, n); return top(m); };
const crossing = w => w.from.s != w.to.s;
const swName = w => crossing(w) ? [src(w.from.s), src(w.to.s)] : [mname(w.from.model), mname(w.to.model)];
const limitText = l => [l.window && W.windows[l.window], l.resets ? W.resets(when(l.resets, l.t)) : W.resetUnknown].filter(Boolean).join(', ');

/* ---------- load ---------- */
let RUNS = new Map();
const low = p => D.projects[p] == null || !!O && O.last(D.projects[p]);
function load(data, mine) {
  D = data; own = mine; cache = new Map(); RUNS = new Map(); byRun = new Map(); picked = []; shown = 40;
  D.runs.sort((a, b) => a.b - b.b);
  D.byId = new Map(D.runs.map(r => [r.i, r]));
  const act = new Map(), has = new Set(), near = new Set();
  for (const r of D.runs) {
    if (!RUNS.has(r.p)) RUNS.set(r.p, []); RUNS.get(r.p).push(r); if (r.kind != 'subagent') add(act, r.p, r.d); else add(act, r.p, 0);
    for (let t = midnight(r.b); t < r.e; t = plus(t, 1)) { has.add(t); has.add(r.p + '|' + t); }
  }
  for (const l of D.limits) { has.add(midnight(l.t)); has.add(l.p + '|' + midnight(l.t)); add(act, l.p, 0); }
  for (const w of D.switches) { if (!byRun.has(w.run)) byRun.set(w.run, []); byRun.get(w.run).push(w); }
  makeThreads(); openT = null; focus = null; if (O && O.decorate) O.decorate(D);
  D.has = has;
  const all = [...has].filter(x => typeof x == 'number').sort((a, b) => b - a); DAYS = [];
  for (let t = all[0]; t >= all.at(-1) && DAYS.length < 400; t = plus(t, -1)) DAYS.push(t);
  for (const t of DAYS) for (const p of act.keys()) if (has.has(p + '|' + t)) near.add(p);
  ORDER = top(act).filter(x => near.has(x[0])).sort((a, b) => low(a[0]) - low(b[0]) || b[1] - a[1]).map(x => x[0]);
  const story = D.switches.filter(w => w.limit != null && DAYS.includes(midnight(w.t))).sort((a, b) => crossing(b) - crossing(a) || b.t - a.t)[0]
    || D.limits.filter(l => DAYS.includes(midnight(l.t))).sort((a, b) => (b.window != null) - (a.window != null) || b.t - a.t)[0];
  const first = O ? ORDER.find(p => D.projects[p] == O.first) : null;
  project = first ?? (story ? story.p : ORDER[0]); day = story && first == null ? midnight(story.t) : DAYS.find(t => has.has(project + '|' + t)); week = 0;
}

/* ---------- drawing ---------- */
function draw() {
  const box = $('line'), svg = box && box.querySelector('svg'); if (!svg) return;
  const R = box.getBoundingClientRect(), used = [...new Set(picked.map(s => s.s))].sort((a, b) => a - b), gap = used.length > 3 ? 78 / (used.length - 1) : 42;
  const X = s => 22 + used.indexOf(s) * gap, C = s => `var(--l${color(s)})`;
  const N = picked.map((st, i) => ({st, x: X(st.s) + (st.kind == 'called' && caller(st) == st.s ? 18 : 0), y: box.querySelector(`[data-i="${i}"] .bx`).getBoundingClientRect().top - R.top + 21}));
  let o = ''; const path = (d, c, dash) => o += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${dash ? 2 : 6}" ${dash ? 'stroke-dasharray="2 5" ' : ''}stroke-linecap="${dash ? 'butt' : 'round'}"/>`;
  const last = new Map(); let end = new Map();
  N.forEach((n, i) => {
    const st = n.st; if (st.kind == 'called') return;
    const w = st.sw.find(crossing); let from = w && last.get(w.from.s);
    if (from) { const bend = Math.min(Math.abs(n.x - from.x), n.y - from.y - 4); path(`M${from.x} ${from.y}V${n.y - bend}`, C(w.from.s), w.limit != null); path(`M${from.x} ${n.y - bend}L${n.x} ${n.y}`, C(st.s)); }
    else if (from = last.get(st.s)) path(`M${from.x} ${from.y}V${n.y}`, C(st.s), from.st.kind == 'limit');
    last.set(st.s, n); end.set(st.s, n);
  });
  N.forEach((n, i) => { if (n.st.kind != 'called') return; const c = caller(n.st); if (c == null || !used.includes(c)) return; const x = X(c); if (!N.some((m, j) => j < i && m.st.s == c && m.st.kind != 'called')) return;
    path(`M${x} ${n.y - 30}L${n.x} ${n.y}`, C(n.st.s));
    const t = end.get(c); if (t && t.y < n.y) { path(`M${x} ${t.y}V${n.y - 30}`, C(c)); end.set(c, {x, y: n.y - 30, st: t.st}); } });
  for (const n of N) o += n.st.kind == 'limit' ? `<rect x="${n.x - 12}" y="${n.y - 3}" width="24" height="6" fill="var(--stop)" stroke="var(--bg)" stroke-width="4" paint-order="stroke"/>` :
    n.st.kind == 'called' ? `<circle cx="${n.x}" cy="${n.y}" r="5" fill="${C(n.st.s)}"/>` : `<circle cx="${n.x}" cy="${n.y}" r="7" fill="var(--bg)" stroke="${C(n.st.s)}" stroke-width="3"/>`;
  svg.innerHTML = o;
}
const caller = st => { const r = st.runs.find(r => r.caller != null); return r ? D.byId.get(r.caller).s : null; };
const key = ss => O ? O.key(ss.map(s => D.sources[s].id)) : `<div class="key">${ss.map(s => `<span><i class="b${color(s)}"></i>${esc(src(s))}</span>`).join('')}</div>`;

function details(st) {
  const rs = st.runs, d = [], job = rs.length ? jobs(rs) : [], sub = jobs(st.subs), cm = commands([...rs, ...st.subs]), max = cm.length ? cm[0][1] : 1, body = O && O.body && O.body(rs, esc, clock);
  if (st.kind == 'limit') return `<h2>${esc((st.l.window == 'model' ? W.modelLimitRow : W.limitRow)(src(st.s)))}</h2><p>${esc(pname(st.p))}</p><p class="note">${esc(W.stopped(clock(st.b), limitText(st.l)))}</p>`;
  const spent = rs.reduce((a, r) => a + (r.tokens || 0), 0) + st.subs.reduce((a, r) => a + (r.tokens || 0), 0), known = rs.some(r => r.end != null);
  const li = (a, n) => `<ul>${a.slice(0, n).map(([t, c]) => `<li>${esc(t)}${c > 1 ? ` <b>×${c}</b>` : ''}</li>`).join('')}${a.length > n ? `<li>${W.more(a.length - n)}</li>` : ''}</ul>`;
  const out = new Map(); for (const r of rs) if (r.outcome) add(out, r.outcome);
  const by = st.kind == 'called' ? caller(st) : null;
  return `<h2>${esc(src(st.s))}</h2><p>${esc(join(models(rs)))}</p>
  <dl><div><dt>${W.time}</dt><dd>${when(st.b, day)}${known ? ' – ' + when(st.e, st.b) : ''}</dd></div>${known ? `<div><dt>${W.length}</dt><dd>${length(st.e - st.b)}</dd></div>` : ''}<div><dt>${W.runs}</dt><dd>${count(rs.length + st.subs.length)}</dd></div>${spent ? `<div><dt>${W.tokens}</dt><dd>${tokens(spent)}</dd></div>` : ''}</dl>
  ${by != null ? `<p class="note q">${esc(W.calledBy(src(by)))}</p>` : ''}
  ${st.sw.length ? `<h3>${W.why}</h3>` + st.sw.map(w => { const [a, b] = swName(w), l = D.limits[w.limit];
    return `<p class="note ${l ? '' : 'q'}"><b>${esc(W.switched(a, b))}.</b> ${esc(l ? W.evidence(crossing(w) ? src(l.s) : mname(w.from.model), when(l.t, w.t)) + (l.resets ? ' ' + cap(limitText(l)) + '.' : '') : w.note || W.noEvidence)}</p>`; }).join('') : ''}
  <h3>${W.work}</h3>${body || (job.length ? li(job, 8) : `<p>${rs[0] && rs[0].note ? esc(rs[0].note) : D.summaries ? W.noName : W.noSummary}</p>`)}
  ${st.subs.length ? `<h3>${W.subs}</h3><p>${W.sub(st.subs.length)}, ${esc(join(models(st.subs)))}</p>${O && O.body && O.body(st.subs, esc, clock) || (sub.length ? li(sub, 6) : '')}` : ''}
  ${cm.length ? `<h3>${W.commands}</h3><div class="bars">${cm.slice(0, 8).map(([k, n]) => `<span>${W.cmds[k]}</span><u><i class="b${color(st.s)}" style="width:${Math.max(3, n / max * 100)}%"></i></u><b>${count(n)}</b>`).join('')}</div>` : ''}
  <h3>${W.result}</h3><p>${out.size ? cap(join(top(out).map(([k, n]) => (rs.length > 1 ? count(n) + ' ' : '') + W.outcomes[k]))) + '.' : W.noEnd}</p>`;
}
const cap = s => s && s[0].toLocaleUpperCase(loc()) + s.slice(1);

function select(i, open) {
  const st = picked[i]; if (!st) return;
  $('side').innerHTML = `<button class="x shut" aria-label="${W.close}">×</button>` + details(st); $('side').scrollTop = 0;
  document.querySelectorAll('[data-i]').forEach(b => b.classList.toggle('sel', b.dataset.i == i));
  if (open) { document.body.classList.add('open'); if (innerWidth < 1000) $('side').querySelector('.shut').focus(); }
}

const dayName = t => { const n = midnight(Date.now()); return t == n ? W.today : t == plus(n, -1) ? W.yesterday : fmt({weekday: 'short', day: 'numeric', month: 'short'}, t); };
const dayChips = ok => { $('days').innerHTML = DAYS.map(t => `<button data-d="${t}" aria-pressed="${t == day}" ${ok(t) ? '' : 'disabled'}>${esc(dayName(t))}</button>`).join(''); $('days').setAttribute('aria-label', W.days); };

function story(list) {
  const lim = list.filter(s => s.kind == 'limit'), main = list.filter(s => s.kind == 'main'), sent = list.filter(s => s.kind == 'called').reduce((a, s) => a + s.runs.length, 0);
  if (!list.length) return [W.empty, ''];
  const sws = list.flatMap(s => s.sw.filter(w => w.t >= day)), hit = sws.filter(w => w.limit != null).sort((a, b) => crossing(b) - crossing(a) || b.t - a.t)[0], rest = sws.filter(w => w.limit == null && !w.why).length;
  const tail = (sent ? W.sent(sent) : W.noneSent) + (rest ? W.otherSwitch(rest, !!hit) : '');
  if (hit) { const l = D.limits[hit.limit], [a, b] = swName(hit); return [crossing(hit) ? W.ran(a) + W.took(b) : W.modelOut(a, b), W.hit(when(l.t, day)) + W.next(b, length(hit.t - l.t)) + tail]; }
  if (lim.length) { const l = lim.at(-1), next = main.find(s => s.b > l.b); return [W.ran(src(l.s)) + (next && next.s == l.s ? W.waited : ''), W.hit(clock(l.b)) + (next ? next.s == l.s ? W.again(clock(next.b)) : '' : list.some(s => s.kind != 'limit' && s.s != l.s && s.e > l.b) ? '' : W.nothing) + tail]; }
  const rs = main.flatMap(s => s.runs), use = rs.length ? rs : list.flatMap(s => s.runs), m = new Map(); for (const r of use) add(m, r.s, r.d);
  return [W.clear(join(top(m).map(x => src(x[0])))), W.spent(known(use.reduce((a, r) => a + r.d, 0)), join(models(use).slice(0, 3))) + tail];
}

const VIEWS = {
project() {
  const list = stations(project, day), ts = threadsOn(project, day); const [h, l] = story(list);
  $('proj').innerHTML = projChips(project); $('proj').setAttribute('aria-label', W.projects); dayChips(t => D.has.has(project + '|' + t));
  $('head').innerHTML = h.split(/(?<=\.) /).map(x => `<span>${esc(x)}</span>`).join(' '); $('lead').textContent = l;
  if (openT == null || !ts.some(t => t.k == openT)) { const hot = ts.filter(t => t.to.some(x => x.w.limit != null && x.t0 >= day && x.t0 < plus(day, 1)))[0] || ts.find(t => t.limits.some(x => x.t >= day && x.t < plus(day, 1))), work = t => t.runs.reduce((a, r) => a + (r.kind == 'main' && r.b < plus(day, 1) && r.e > day ? r.d : 0), 0); openT = ts.length ? (hot || [...ts].sort((a, b) => work(b) - work(a))[0]).k : null; whole = false; }
  yard([project], false); body();
  center();
},
map() {
  const ps = ORDER.filter(p => D.has.has(p + '|' + day)), all = ps.map(p => threadsOn(p, day)), n = all.reduce((a, x) => a + x.length, 0); if (!ps.includes(focus)) focus = null;
  dayChips(t => D.has.has(t)); $('proj').innerHTML = ps.length ? `<button data-f="" aria-pressed="${focus == null}">${W.toMap}</button>` + ps.map(p => `<button data-f="${p}" aria-pressed="${p == focus}">${esc(pname(p))}</button>`).join('') : ''; $('proj').setAttribute('aria-label', W.projects);
  $('head').textContent = n ? W.mapHead(n, ps.length) : W.empty; $('lead').textContent = n ? W.mapLead : '';
  yard(ps, true); crew(); center(); if (focus != null) $('head').textContent = W.mapOne(pname(focus), threadsOn(focus, day).length);
},
day() {
  const rows = ORDER.map(p => [p, D.has.has(p + '|' + day) ? stations(p, day) : []]).filter(r => r[1].length), lim = rows.flatMap(r => r[1]).filter(s => s.kind == 'limit').length, sw = rows.flatMap(r => r[1]).flatMap(s => s.sw).filter(w => w.limit != null && w.t >= day).length;
  dayChips(t => D.has.has(t)); $('head').textContent = rows.length ? W.dayHead(rows.length) : W.empty; $('lead').textContent = rows.length ? lim ? W.dayLimits(lim) + W.daySw(sw) : W.dayNoLimit : '';
  const all = rows.flatMap(r => r[1]), end = plus(day, 1), H = 36e5, a = Math.max(day, Math.floor(Math.min(...all.map(s => s.b)) / H) * H), b = Math.min(end, Math.ceil(Math.max(...all.map(s => s.e)) / H) * H), at = t => Math.min(100, Math.max(0, (t - a) / (b - a) * 100));
  $('view').innerHTML = rows.length ? key([...new Set(all.map(s => s.s))].sort((x, y) => x - y)) + `<div class="hrs" aria-hidden="true"><span><i>${clock(a)}</i><i>${clock((a + b) / 2)}</i><i>${clock(b)}</i></span></div>` + rows.map(([p, l]) => {
    const m = new Map(); for (const s of l) for (const r of s.runs) add(m, r.s, r.d); const n = l.filter(s => s.kind == 'limit').length;
    return `<button class="pr" data-p="${p}" data-d="${day}"><h2>${esc(pname(p))}</h2><span class="mini" aria-hidden="true">${l.filter(s => s.kind != 'limit').map(s => `<i class="b${color(s.s)}" style="left:min(${at(s.b)}%,100% - 8px);width:${at(s.e) - at(s.b)}%;${s.kind == 'called' ? 'height:6px;top:15px' : ''}"></i>`).join('')}${l.filter(s => s.kind == 'limit').map(s => `<u style="left:${at(s.b)}%"></u>`).join('')}</span><p>${top(m).map(([s, t]) => esc(src(s)) + ' ' + known(t)).join(', ')}${n ? `${m.size ? ', ' : ''}<b>${W.limitsN(n)}</b>` : ''}</p></button>`;
  }).join('') : `<p class="none">${W.empty}</p>`;
},
week() {
  const ds = DAYS.slice(week * 7, week * 7 + 7).reverse(), lo = ds[0], hi = plus(ds.at(-1), 1), time = new Map(), cell = new Map(); let all = 0;
  for (const r of D.runs) { if (r.kind == 'subagent') continue; for (let t = midnight(r.b); t < r.e; t = plus(t, 1)) { if (t < lo || t >= hi) continue; const n = r.d && Math.min(r.e, plus(t, 1)) - Math.max(r.b, t), k = r.p + '|' + t; if (!cell.has(k)) cell.set(k, new Map()); add(cell.get(k), r.s, n); add(time, r.p, n); all += n; } }
  const lim = D.limits.filter(l => l.t >= lo && l.t < hi), max = Math.max(1, ...[...cell.values()].map(m => [...m.values()].reduce((a, b) => a + b, 0))), hot = new Set(lim.map(l => l.p + '|' + midnight(l.t))); for (const l of lim) add(time, l.p, 0);
  const ps = top(time).map(x => x[0]).sort((a, b) => O ? low(a) - low(b) : 0), span = fmt({day: 'numeric', month: 'long'}, lo) + ' – ' + fmt({day: 'numeric', month: 'long'}, ds.at(-1));
  $('kick').textContent = span; $('head').textContent = ps.length ? W.weekHead(pname(ps[0])) : W.weekNone; $('lead').textContent = ps.length ? W.weekLead(known(all), lim.length) : '';
  $('view').innerHTML = (DAYS.length > 7 ? `<div class="pg"><button class="btn lt" id="wb" ${(week + 1) * 7 < DAYS.length ? '' : 'disabled'}>${W.earlier}</button><button class="btn lt" id="wf" ${week ? '' : 'disabled'}>${W.later}</button></div>` : '') +
  (ps.length ? key([...new Set([...cell.values()].flatMap(m => [...m.keys()]))].sort((a, b) => a - b)) + `<table><thead><tr><th></th>${ds.map(t => `<th>${fmt({weekday: 'short'}, t)}<br>${new Date(t).getDate()}</th>`).join('')}</tr></thead><tbody>${ps.map(p => `<tr><th>${esc(pname(p))}</th>${ds.map(t => { const k = p + '|' + t, m = cell.get(k), h = hot.has(k); if (!m && !h) return '<td></td>';
    const label = `${pname(p)}, ${date(t)}: ${m ? top(m).map(([s, n]) => src(s) + ' ' + known(n)).join(', ') : ''}${h ? '. ' + W.limitsN(lim.filter(l => l.p == p && midnight(l.t) == t).length) : ''}`;
    return `<td><button data-p="${p}" data-d="${t}" aria-label="${esc(label)}" title="${esc(label)}">${m ? [...m].sort((a, b) => a[0] - b[0]).map(([s, n]) => `<i class="b${color(s)}" style="width:${n / max * 100}%"></i>`).join('') : ''}${h ? '<u></u>' : ''}</button></td>`; }).join('')}</tr>`).join('')}</tbody></table>` : '');
},
jobs() {
  const q = $('q').value.toLocaleLowerCase(loc()).trim(), f = $('flt').value, rows = [], last = new Map();
  const every = D.runs.filter(r => r.kind != 'main');
  for (const r of every) { const k = [r.p, r.s, r.kind, r.caller, r.outcome == 'limit'].join('|'), c = last.get(k); if (c && r.b <= c.e + 30 * 60e3 && midnight(r.b) == midnight(c.b)) { c.runs.push(r); c.e = Math.max(c.e, r.e); } else { const s = {kind: r.kind, s: r.s, p: r.p, b: r.b, e: r.e, runs: [r], subs: [], sw: []}; last.set(k, s); rows.push(s); } }
  const hit = rows.reverse().filter(s => (!f || (f == 'sub' ? s.kind == 'subagent' : f == 'call' ? s.kind == 'called' : s.runs.some(r => r.outcome == 'limit'))) && (!q || [pname(s.p), src(s.s), ...models(s.runs), ...jobs(s.runs).map(x => x[0]), ...(O && O.text ? s.runs.map(O.text) : [])].join(' ').toLocaleLowerCase(loc()).includes(q)));
  picked = hit; const n = hit.reduce((a, s) => a + s.runs.length, 0);
  $('kick').textContent = own ? `${fmt({day: 'numeric', month: 'long'}, D.from)} – ${fmt({day: 'numeric', month: 'long'}, D.to)}` : ''; $('head').textContent = W.jobsHead(every.length); $('lead').textContent = (q || f) ? W.jobsFound(n) : W.jobsLead;
  let d0 = 0; $('view').innerHTML = hit.slice(0, shown).map((s, i) => { const d = midnight(s.b), head = d != d0; d0 = d; const j = jobs(s.runs), m = join(models(s.runs)), who = s.kind == 'subagent' ? W.subRun + ', ' + src(s.s) : src(s.s);
    return `${head ? `<h2 class="dh">${esc(date(d))}</h2>` : ''}<button class="jb" data-i="${i}"><time>${clock(s.b)}</time><i class="b${color(s.s)}"></i><span><b>${esc(j.length ? j[0][0] + (j.length > 1 ? ` (${W.more(j.length - 1)})` : '') : who + (s.runs.length > 1 ? ` ×${s.runs.length}` : ''))}</b><span>${esc([pname(s.p), j.length ? who : '', m].filter(Boolean).join(', '))}</span>${s.runs.some(r => r.outcome == 'limit') ? `<span class="why">${cap(W.outcomes.limit)}</span>` : ''}</span></button>`; }).join('') + (hit.length > shown ? `<button class="btn" id="more">${W.older}</button>` : '') || `<p class="none">${every.length ? W.noMatch : W.noJobs}</p>`;
  if (hit.length) { day = midnight(hit[0].b); select(0); } else $('side').innerHTML = '';
}};
const NAMES = Object.keys(VIEWS);
const projChips = now => ORDER.map(p => `<button data-p="${p}" aria-pressed="${p == now}">${esc(pname(p))}</button>`).join('');
const center = () => { for (const id of ['proj', 'days']) { const b = $(id).querySelector('[aria-pressed=true]'); if (b) $(id).scrollLeft = b.offsetLeft - $(id).offsetLeft - ($(id).clientWidth - b.offsetWidth) / 2; } };

/* One station on a vertical line. Threads can run for days, so a new day gets its own heading. */
function stationRow(s, i) {
  const w = s.sw[0]; let title, lines = [];
  if (s.kind == 'limit') { title = (s.l.window == 'model' ? W.modelLimitRow : W.limitRow)(src(s.s)); lines = [limitText(s.l)]; }
  else { title = s.kind == 'called' ? W.called(src(s.s)) : src(s.s); const own1 = mode == 'threads' && openT != null ? tname(TH[openT]) : null, j = jobs(s.runs).filter(x => x[0] != own1);
    lines = [join(models(s.runs)) + (s.runs.some(r => r.end != null) ? ', ' + length(s.e - s.b) : ''), j.length ? j[0][0] + (j.length > 1 ? ` (${W.more(j.length - 1)})` : '') : s.runs[0].note || (s.runs.length > 1 ? `${count(s.runs.length)} ${W.runs.toLocaleLowerCase(loc())}` : ''), s.subs.length ? W.sub(s.subs.length) : '']; }
  const why = w ? `<span class="${w.limit != null ? 'why' : ''}">${esc(cap(w.limit != null ? W.whyLimit(swName(w)[0]) : W.switched(...swName(w)) + ', ' + (w.why || W.whyUnknown)))}</span>` : '';
  return `<button class="st ${s.kind == 'limit' ? 'lim' : ''}" data-i="${i}"><time>${clock(mode == 'line' ? Math.max(s.b, day) : s.b)}</time><span class="bx"><b>${esc(title)}</b>${why}${lines.filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</span></button>`;
}
function lineOf(list) {
  const ss = [...new Set(list.map(s => s.s))], days = new Set(list.map(s => midnight(s.b))), head = mode == 'threads' && (days.size > 1 || !days.has(day)); let d0 = 0;
  return `<div id="line" style="--w:${Math.max(62, 44 + (ss.length - 1) * (ss.length > 3 ? 26 : 42))}px"><svg aria-hidden="true"></svg>` + list.map((s, i) => { const d = midnight(s.b), h = head && d != d0 ? `<h3 class="dd">${esc(date(d))}</h3>` : ''; d0 = d; return h + stationRow(s, i); }).join('') + '</div>';
}
/* The day's hours, shared by the small lines in a list and by the model railway. */
function hours(list) { const H = 36e5, end = plus(day, 1), a = Math.max(day, Math.floor(Math.min(...list.map(s => s.b)) / H) * H), b = Math.min(end, Math.ceil(Math.max(...list.map(s => s.e)) / H) * H); return [a, Math.max(b, a + H)]; }
const axis = (a, b) => `<div class="hrs" aria-hidden="true"><span><i>${clock(a)}</i><i>${clock((a + b) / 2)}</i><i>${clock(b)}</i></span></div>`;
const today = t => { const end = plus(day, 1); return group(t.runs.filter(r => r.b < end && r.e > day), t.limits.filter(l => l.t >= day && l.t < end)); };
function threadRow(t, a, b, open) {
  const l = today(t), at = x => Math.min(100, Math.max(0, (x - a) / (b - a) * 100)), m = new Map(), n = l.filter(s => s.kind == 'limit').length; for (const s of l) for (const r of s.runs) add(m, r.s, r.d);
  const subs = l.reduce((x, s) => x + s.subs.length, 0);
  return `<button class="pr tr" data-t="${t.k}" ${open == null ? '' : `aria-expanded="${open}"`}><h2>${esc(tname(t))}</h2><span class="mini" aria-hidden="true">${l.filter(s => s.kind != 'limit').map(s => `<i class="b${color(s.s)}" style="left:min(${at(s.b)}%,100% - 8px);width:${at(s.e) - at(s.b)}%;${s.kind == 'called' ? 'height:4px;top:17px' : ''}"></i>`).join('')}${l.filter(s => s.kind == 'limit').map(s => `<u style="left:${at(s.b)}%"></u>`).join('')}</span><p>${top(m).map(([s, d]) => esc(src(s)) + ' ' + known(d)).join(', ')}${subs ? ', ' + W.sub(subs) : ''}${n ? `${m.size ? ', ' : ''}<b>${W.limitsN(n)}</b>` : ''}</p></button>`;
}
function threadFold(t) {
  const line = group(t.runs, t.limits), cut = whole ? 0 : Math.max(0, line.length - 40), todayAt = line.findIndex(s => s.e > day); picked = cut && todayAt < cut ? line.slice(todayAt, todayAt + 40) : line.slice(cut);
  const main = t.runs.filter(r => r.kind == 'main'), days = new Set(main.map(r => midnight(r.b))).size, spent = t.runs.reduce((a, r) => a + (r.tokens || 0), 0), called = t.runs.filter(r => r.kind == 'called').length, subs = t.runs.filter(r => r.kind == 'subagent').length;
  const link = (text, x) => `<p>${esc(text)} <button class="ln" data-t="${x.k}">${esc(tname(x))}</button></p>`, uniq = (a, k) => [...new Map(a.map(x => [x[k].k, x])).values()].slice(0, 3);
  return `<div class="sum"><p>${esc(W.spentIn(known(main.reduce((a, r) => a + r.d, 0) || t.runs.reduce((a, r) => a + r.d, 0)), days, spent ? tokens(spent) : '') + W.gave(called, subs))}</p>${uniq(t.to.filter(x => x.w.limit != null), 'b').map(x => link(W.went(src(x.w.to.s)), x.b)).join('')}${uniq(t.from.filter(x => x.w.limit != null), 'a').map(x => link(W.came(src(x.w.from.s)), x.a)).join('')}</div>${line.length > picked.length ? `<button class="btn lt" id="allst">${W.allStations(line.length - picked.length)}</button>` : ''}${lineOf(picked)}`;
}
/* What lies under the model railway on the project screen: the threads, or the whole day on one line. */
function body(animate) {
  const ts = threadsOn(project, day), list = stations(project, day); if (!list.length) { picked = []; $('view').innerHTML = `<p class="none">${W.empty}</p>`; $('side').innerHTML = ''; return; }
  const tabs = `<div class="tabs" role="group" aria-label="${W.view}"><button data-m="threads" aria-pressed="${mode == 'threads'}">${W.byThread(ts.length)}</button><button data-m="line" aria-pressed="${mode == 'line'}">${W.oneLine}</button></div>`;
  if (mode == 'line') { picked = list; $('view').innerHTML = tabs + lineOf(list); }
  else { const [a, b] = hours(list); picked = []; $('view').innerHTML = tabs + axis(a, b) + busiest(ts, day, everyone ? 1e9 : 20, openT).map(t => { const on = t.k == openT; return `<div class="th ${on ? 'on' : ''}">${threadRow(t, a, b, on)}${on ? `<div class="fold ${animate ? '' : 'out'}"><div>${threadFold(t)}</div></div>` : ''}</div>`; }).join('') + rest(ts); }
  if (animate) { const f = document.querySelector('.fold'); if (f) { f.offsetHeight; f.classList.add('out'); } }
  draw(); if (!picked.length) { $('side').innerHTML = `<p class="none">${W.pick}</p>`; return; }
  let i = picked.findIndex(s => s.b >= day && s.sw.some(w => w.limit != null)); if (i < 0) i = picked.findIndex(s => s.kind == 'limit' && s.b >= day && s.b < plus(day, 1)); if (i < 0) i = picked.findIndex(s => s.e > day); select(Math.max(0, i));
}
const rest = ts => { const n = ts.length - busiest(ts, day, everyone ? 1e9 : 20).length; return n ? `<button class="btn lt" id="allth">${W.allThreads(n)}</button>` : ''; };
/* Under the map: the projects of the day, or the threads of the one that is open. */
function crew() {
  if (focus == null) { const ps = ORDER.filter(p => D.has.has(p + '|' + day)), all = ps.flatMap(p => stations(p, day)); if (!all.length) { $('view').innerHTML = `<p class="none">${W.empty}</p>`; return; }
    $('view').innerHTML = key([...new Set(all.map(s => s.s))].sort((x, y) => x - y)) + ps.map(p => { const ts = threadsOn(p, day), n = stations(p, day).filter(s => s.kind == 'limit').length; return `<button class="pr tr" data-f="${p}"><h2>${esc(pname(p))}</h2><p>${esc([W.threads(ts.length), ...new Set(ts.map(t => src(t.s)))].join(', '))}${n ? `, <b>${W.limitsN(n)}</b>` : ''}</p></button>`; }).join(''); return; }
  const ts = threadsOn(focus, day), [a, b] = hours(stations(focus, day));
  $('view').innerHTML = `<div class="crewh">${key([...new Set(stations(focus, day).map(s => s.s))].sort((x, y) => x - y))}<button class="btn lt" data-p="${focus}" data-d="${day}">${W.toProject}</button></div>` + axis(a, b) + busiest(ts, day, everyone ? 1e9 : 20).map(t => threadRow(t, a, b, null)).join('') + rest(ts);
}

/* ---------- the model railway ---------- */
const TRACKS = 14, PLATFORMS = 12;
let more = '', scene = null, marked = null, shownFirst = false;
function slabOf(p, map) {
  const end = plus(day, 1), every = threadsOn(p, day), ts = busiest(every, day, TRACKS, openT), at = new Map(ts.map((t, i) => [t, i])), clip = t => Math.min(end, Math.max(day, t)), kinds = {main: 'main', subagent: 'sub', called: 'called'}, where = map ? pname(p) + ', ' : '';
  const lanes = ts.map(t => {
    const rs = t.runs.filter(r => r.b < end && r.e > day), segs = [], last = {}; for (const r of rs) { let k = kinds[r.kind]; if (!rs.some(x => x.kind == 'main')) k = 'main'; const c = last[k + r.s]; if (c && r.b <= c.e + 12e4) { c.e = Math.max(c.e, clip(r.e)); continue; } const g = {b: clip(r.b), e: clip(r.e), c: color(r.s), s: r.s, kind: k, m: r.model}; last[k + r.s] = g; segs.push(g); }
    const stops = t.limits.filter(l => l.t >= day && l.t < end).map(l => l.t), name = where + '“' + tname(t) + '”', took = t.from.filter(x => x.w.limit != null && x.w.t >= day && x.w.t < end), f = segs.find(g => g.kind == 'main');
    if (f && !took.some(x => Math.abs(x.w.t - f.b) < 6e4)) talk.push([f.b, W.evStart(name, f.m ? mname(f.m) : src(f.s))]); for (const x of took) talk.push([x.w.t, W.evTake(src(x.w.to.s), name)]); for (const l of t.limits) if (l.t >= day && l.t < end) talk.push([l.t, W.evStop(src(l.s), name)]);
    for (const g of segs) if (g.kind != 'main') talk.push([g.b, g.kind == 'sub' ? W.evSub(name) : W.evSent(name, src(g.s))]);
    return {id: t.k, name: tname(t), c: color(t.s), segs, stops};
  });
  const links = ts.flatMap(t => t.to.filter(x => x.w.t >= day && x.w.t < end && x.t0 >= day && at.has(x.b)).map(x => ({from: at.get(t), to: at.get(x.b), t0: x.t0, t1: x.w.t, c: color(x.w.to.s)})));
  return {id: p, name: pname(p), note: W.threads(every.length), lanes, links};
}
function yard(ps, map) {
  let cut = ''; if (map && ps.length > PLATFORMS) { const work = p => threadsOn(p, day).reduce((a, t) => a + Math.min(workOn(t, day), 1e14), 0), top = new Set([...ps].sort((a, b) => work(b) - work(a)).slice(0, PLATFORMS)), n = ps.length; ps = ps.filter(p => top.has(p) || p === focus); cut = ' ' + W.busyMap(ps.length, n); }
  if (!map && ps.length) { const n = threadsOn(ps[0], day).length; if (n > TRACKS) cut = ' ' + W.busy(TRACKS, n); } more = cut;
  $('yard').hidden = $('drive').hidden = !ps.length || !D.has.has(map ? day : ps[0] + '|' + day); if ($('yard').hidden) { if (scene) scene.stop(); return; }
  scene ??= new Scene($('scene'), {clock, hour: t => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; }, arrange: h => { $('yard').style.height = h ? h + 'px' : ''; }, hover: tip, pick, cat: () => say(W.cat), tick: (t, on) => { $('seek').value = t; if (!on) $('play').textContent = W.play; tell(); }});
  talk = []; marked = null; $('yard').classList.toggle('map', map); const [a, b] = hours(ps.flatMap(p => stations(p, day)));
  scene.set(ps.map(p => slabOf(p, map)), {a, b, one: !map, focus: map ? focus : null}); talk.sort((x, y) => x[0] - y[0]);
  $('scene').setAttribute('aria-label', `${$('head').textContent} ${$('lead').textContent}`); $('seek').min = a; $('seek').max = scene.b; $('seek').value = scene.b; $('seek').setAttribute('aria-label', W.seek); $('play').textContent = W.play; tip(null); tell();
  for (const [id, t] of [['zin', W.zoomIn], ['zout', W.zoomOut], ['zall', W.whole]]) { $(id).setAttribute('aria-label', t); $(id).title = t; }
  if (!shownFirst) { shownFirst = true; if (!scene.still.matches) setTimeout(() => { if (scene.T == scene.b && !scene.playing) start(8); }, 900); }
}
const say = t => { $('say').textContent = t; };
function tell() { const t = scene.T, x = talk.filter(e => e[0] <= t).at(-1), end = t >= scene.b; $('tick').textContent = clock(t); $('seek').setAttribute('aria-valuetext', clock(t)); say(end ? page == 'map' && focus == null ? W.mapHint + more : W.hint + (page == 'map' ? '' : more) : x ? `${clock(x[0])}  ${x[1]}` : ''); }
const start = n => { scene.play(n); $('play').textContent = W.pause; };
function tip(hit, at) {
  const el = $('tip'); el.hidden = !hit || hit.cat || !(hit.lane && (page == 'project' || hit.slab.u > .6) || page == 'map'); if (el.hidden) return;
  const far = page == 'map' && hit.slab.u < .6, g = hit.seg; el.innerHTML = far ? `<b>${esc(hit.slab.name)}</b>${esc(hit.slab.note)}` : `<b>${esc(hit.lane.name)}</b>${g ? esc(`${src(g.s)}${g.m ? ', ' + mname(g.m) : ''}, ${clock(g.b)} – ${clock(g.e)}`) : ''}`;
  el.style.left = Math.min(Math.max(8, at[0] + 14), $('yard').clientWidth - el.offsetWidth - 8) + 'px'; el.style.top = Math.max(4, at[1] - el.offsetHeight - 12) + 'px';
}
function pick(hit) {
  if (page == 'map' && hit.slab.id !== focus) return aim(hit.slab.id);
  if (!hit.lane) return; if (page == 'map') return visit(hit.lane.id);
  if (marked === hit.lane.id) { marked = scene.mark = null; return scene.wake(); } unfold(hit.lane.id, true);
}
function aim(p) { focus = p; everyone = false; if (p != null && !scene.slabs.some(s => s.id === p)) return render(); setTimeout(tell); const ps = ORDER.filter(q => D.has.has(q + '|' + day)); $('head').textContent = p == null ? W.mapHead(ps.reduce((a, q) => a + threadsOn(q, day).length, 0), ps.length) : W.mapOne(pname(p), threadsOn(p, day).length); document.querySelectorAll('#proj [data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === (p == null ? '' : String(p)))); scene.aim(p); crew(); tip(null); center(); }
function visit(k) { const t = TH[k]; project = t.p; if (!threadsOn(t.p, day).includes(t)) day = midnight(t.runs.at(-1).b); openT = k; whole = false; mode = 'threads'; go('project'); marked = scene.mark = k; scene.wake(); }
function unfold(k, seen) { openT = k; whole = false; mode = 'threads'; marked = scene.mark = k; scene.wake(); body(true); if (k != null && seen) { const el = document.querySelector('.th.on'); if (el) el.scrollIntoView({block: 'nearest', behavior: scene.still.matches ? 'auto' : 'smooth'}); } }

function render() {
  everyone = false;
  W = WORDS[lang]; document.documentElement.lang = lang; document.body.classList.remove('open');
  for (const l of ['en', 'tr']) $(l).setAttribute('aria-pressed', l == lang);
  $('own').textContent = W.own;
  $('from').innerHTML = O ? esc(O.from(when)) : own ? `${esc(W.yours(count(D.runs.length), D.days ?? DAYS.length))} <button id="back">${W.back}</button>` : W.sample;
  document.querySelectorAll('#nav button').forEach((b, i) => { b.textContent = W.screens[i]; b.dataset.e == page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  const rails = page == 'project' || page == 'map'; $('proj').hidden = !rails; $('days').hidden = !rails && page != 'day'; if (!rails) { $('yard').hidden = $('drive').hidden = true; if (scene) scene.stop(); } for (const id of ['gh', 'own', 'langs']) $(id).hidden = !!O; if (O) $('name').textContent = O.name; $('find').hidden = page != 'jobs'; $('kick').hidden = page != 'week' && !(page == 'jobs' && own); const alone = ['day', 'week', 'map'].includes(page); $('side').hidden = alone; $('main').classList.toggle('one', alone);
  $('q').placeholder = W.search; $('q').setAttribute('aria-label', W.search); const f = $('flt').value; $('flt').setAttribute('aria-label', W.all); $('flt').innerHTML = [['', W.all], ['call', W.callOnly], ['sub', W.subOnly], ['lim', W.limOnly]].map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); $('flt').value = f;
  $('view').innerHTML = $('side').innerHTML = ''; VIEWS[page]();
  const known = D.runs.filter(r => D.projects[r.p] != null).length, mk = D.runs.filter(r => r.model).length;
  $('foot').innerHTML = `<p>${W.foot(count(D.runs.length), count(known), count(mk))}${D.badLines ? W.footBad(count(D.badLines)) : ''}</p><p>${O ? esc(O.foot) : W.foot2}</p>`;
}
const go = x => { page = x; if (location.hash.slice(1) != x) try { history.replaceState(null, '', '#' + x); } catch {} render(); scrollTo(0, 0); };

/* ---------- own data ---------- */
let saver = null, opt = {days: 8, hide: false, sum: false, win: /Win/.test(navigator.platform || '')};
const command = () => (opt.win ? 'py "$HOME\\Downloads\\quota_metro.py"' : 'python3 ~/Downloads/quota_metro.py') + (opt.days != 8 ? ` --days ${opt.days}` : '') + (opt.hide ? ' --hide-projects' : '') + (opt.sum ? ' --summaries' : '');
function dialog(error) {
  $('dx').setAttribute('aria-label', W.close); $('dlg').setAttribute('aria-label', W.ownHead);
  $('dlgb').innerHTML = `<h2>${W.ownHead}</h2><p>${W.ownLead}</p>${error ? `<div class="err" role="alert"><b>${esc(error[0])}</b>${esc(error[1])}</div>` : ''}
  <ol><li><h3>${W.s1}</h3><p>${W.s1t}</p><div class="row">${saver ? `<button class="btn" id="dl">${W.download}</button>` : ''}<button class="btn ${saver ? 'lt' : ''}" id="cc">${W.copyCode}</button></div><p id="m1" role="status"></p></li>
  <li><h3>${W.s2}</h3><p>${W.s2t}</p><div class="cmd"><code id="cmd"></code><button class="btn" id="cp">${W.copy}</button></div><p id="m2" role="status"></p>
  <div class="row"><label class="opt">${W.optDays} <select id="od">${[1, 3, 8, 14, 30].map(n => `<option ${n == opt.days ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="opt"><input type="checkbox" id="oh" ${opt.hide ? 'checked' : ''}>${W.optHide}</label><label class="opt"><input type="checkbox" id="os" ${opt.sum ? 'checked' : ''}>${W.optSum}</label><label class="opt"><input type="checkbox" id="ow" ${opt.win ? 'checked' : ''}>${W.windows_}</label></div><p id="sn" ${opt.sum ? '' : 'hidden'}>${W.optSumNote}</p><p>${W.s2a}</p></li>
  <li><h3>${W.s3}</h3><label class="drop"><input type="file" id="file" accept=".json,application/json"><b>${W.dropT}</b>${W.dropS}</label></li></ol>`;
  $('cmd').textContent = command(); if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0;
}
const copy = async (text, id, ok) => { let msg = ok; try { await navigator.clipboard.writeText(text); } catch {
  const a = document.createElement('textarea'); a.value = text; $('dlg').append(a); a.select(); let done = false; try { done = document.execCommand('copy'); } catch {} a.remove(); if (!done) msg = W.noCopy; } $(id).textContent = msg; };
async function open(file) {
  try {
    if (!file) throw new Bad('read');
    if (file.size > MAX_BYTES) throw new Bad(/\.jsonl$/i.test(file.name) ? 'raw' : 'big', Math.ceil(file.size / 1e6));
    let text; try { text = await file.text(); } catch { throw new Bad('read'); }
    const data = check(parse(text)); load(data, true); page = 'project'; $('q').value = ''; $('dlg').close(); go('project');
  } catch (e) {
    const x = e instanceof Bad ? e : new Bad('damaged', '?'), [a, b] = W.errors[x.code]; if (!(e instanceof Bad)) console.warn(e);
    if (!own) { load(check(localSample()), false); render(); } dialog([a, b(x.detail)]);
  }
}

/* ---------- events ---------- */
document.addEventListener('click', v => {
  const b = v.target.closest('button'); if (v.target.id == 'veil' || b && b.classList.contains('shut')) return document.body.classList.remove('open'); if (!b || b.disabled) return;
  const d = b.dataset;
  switch (b.id) {
    case 'en': case 'tr': lang = b.id; try { localStorage.setItem('quota-metro-lang', lang); } catch {} return render();
    case 'own': return dialog(); case 'dx': return $('dlg').close();
    case 'back': load(check(localSample()), false); return go('project');
    case 'play': if (scene.playing) { scene.stop(); b.textContent = W.play; } else start(page == 'map' ? 16 : 12); return;
    case 'zin': return scene.zoomAt(1.5, undefined, undefined, true); case 'zout': return scene.zoomAt(1 / 1.5, undefined, undefined, true); case 'zall': if (page == 'map' && focus != null) return aim(null); return scene.fit();
    case 'allth': everyone = true; return page == 'map' ? crew() : body();
    case 'allst': whole = true; return body();
    case 'wb': week++; return render(); case 'wf': week--; return render(); case 'more': shown += 40; return VIEWS.jobs();
    case 'dl': saver.save({filename: 'quota_metro.py', data: READER}).then(() => $('m1').textContent = W.saved, () => $('m1').textContent = W.notSaved); return;
    case 'cc': return copy(READER, 'm1', W.saveAs); case 'cp': return copy(command(), 'm2', W.copied);
  }
  if (d.e) { if (['project', 'day', 'map'].includes(d.e)) { if (!D.has.has(d.e != 'project' ? day : project + '|' + day)) day = DAYS.find(t => D.has.has(d.e != 'project' ? t : project + '|' + t)) ?? DAYS[0]; } return go(d.e); }
  if (d.i) return select(+d.i, true);
  if (d.m) { mode = d.m; return body(); }
  if (d.f != null) { aim(d.f === '' ? null : +d.f); if (b.closest('#view') && $('yard').getBoundingClientRect().top < 0) $('yard').scrollIntoView({block: 'start', behavior: scene.still.matches ? 'auto' : 'smooth'}); return; }
  if (d.t) { const k = +d.t; if (page != 'project') return visit(k); if (b.classList.contains('ln') && !threadsOn(project, day).includes(TH[k])) return visit(k); return unfold(openT === k && !b.classList.contains('ln') ? null : k, b.classList.contains('ln')); }
  if (d.p) { project = +d.p; if (d.d) day = +d.d; else if (!D.has.has(project + '|' + day)) day = DAYS.find(t => D.has.has(project + '|' + t)); return page == 'project' ? render() : go('project'); }
  if (d.d) { day = +d.d; render(); }
});
document.addEventListener('change', v => { const t = v.target;
  if (t.id == 'file') { if (t.files[0]) open(t.files[0]); t.value = ''; }
  else if (['od', 'oh', 'os', 'ow'].includes(t.id)) { opt = {days: +$('od').value, hide: $('oh').checked, sum: $('os').checked, win: $('ow').checked}; $('cmd').textContent = command(); $('sn').hidden = !opt.sum; } });
$('seek').oninput = v => { scene.stop(); $('play').textContent = W.play; scene.seek(+v.target.value); tell(); };
$('q').oninput = $('flt').onchange = () => { shown = 40; VIEWS.jobs(); };
document.addEventListener('keydown', v => { if (v.key == 'Escape') document.body.classList.remove('open'); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (NAMES.includes(h) && h != page) go(h); });
let depth = 0; const files = v => !O && v.dataTransfer && [...v.dataTransfer.types].includes('Files');
const veil = on => { $('over').hidden = !on; $('over').textContent = W.over; if (!on) depth = 0; else if ($('dlg').open) $('dlg').append($('over')); else document.body.append($('over')); };
addEventListener('dragenter', v => { if (files(v)) { v.preventDefault(); depth++; veil(true); } });
addEventListener('dragover', v => { if (files(v)) v.preventDefault(); });
addEventListener('dragleave', v => { if (files(v) && --depth <= 0) veil(false); });
addEventListener('drop', v => { if (files(v)) { v.preventDefault(); veil(false); open(v.dataTransfer.files[0]); } });
const ro = new ResizeObserver(() => { if (page == 'project') { draw(); } }); ro.observe($('view')); if (document.fonts) document.fonts.ready.then(() => { if (page == 'project') draw(); });

load(check(O ? O.raw : localSample()), !!O); if (NAMES.includes(location.hash.slice(1))) page = location.hash.slice(1); render();
if (!O && window.claude && window.claude.use) window.claude.use('downloads').then(x => { saver = x; if (x && $('dlg').open) dialog(); }, () => {});
}
